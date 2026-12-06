# MyVault — Database Portability Review (D1/SQLite → PostgreSQL)

Date: 2026-05-12
Question answered: *how tightly is the persistence layer coupled to Cloudflare D1/SQLite, and what
would a move to PostgreSQL actually cost?*

## 1. Verdict

Coupling is **moderate and well contained**. The data model is plain relational (22 tables, 32
indexes, 6 triggers, 3 views, no denormalised blobs, no SQLite-only storage tricks). There is a
single dialect seam — `worker/lib/db.ts` plus the `D1Database`/`D1PreparedStatement` interfaces in
`worker/env.ts` — and the test suite already proves the Worker runs on a *different* SQLite driver
(`node:sqlite` through `worker/__tests__/d1-sqlite.ts`). A PostgreSQL port is a mechanical translation
of ~140 prepared statements, one schema file and one test adapter; it is not a rewrite of the business
logic.

Not portable as-is: `STRICT` tables (SQLite-only syntax), `RAISE(ABORT)` triggers, `json_valid` CHECKs,
scalar `MAX(0, x)`, `group_concat`, D1's `batch()` transaction semantics, and SQLite's
case-insensitive ASCII `LIKE`.

## 2. Layers and where the coupling lives

| Layer | File(s) | Portability |
| --- | --- | --- |
| Driver / binding | `worker/env.ts` (`D1Database`, `D1PreparedStatement`, `D1Result`) | Abstract interfaces; re-implemented for a PG client. |
| Access helpers | `worker/lib/db.ts` (`all`, `first`, `run`, `count`, `placeholders`, `chunk`, `toBool`, `fromBool`) | Portable by design — the only place that knows about `?` placeholders and result metadata. |
| SQL text | `worker/modules/*.ts` (140 `prepare(...)`, 11 `DB.batch(...)`) | ~95 % portable SQL; exceptions listed in §3. |
| Schema | `database/schema.sql`, `database/migrations/0001_init.sql` | Needs a real translation (§3). |
| Seed | `database/seed.sql` | Portable after the `RAISE(ABORT)` bodies and boolean literals are handled. |
| Test harness | `worker/__tests__/d1-sqlite.ts` (`SqliteD1`, `MemoryR2`) | Already an adapter; a PG adapter has the same shape. |

Note: `docs/ARCHITECTURE.md` still describes the original plan (Node/Fastify + MariaDB); the shipped
implementation is Workers + D1 + R2. This document describes the code that exists, not that plan.

## 3. Dialect inventory

Counts are from `database/schema.sql` plus `worker/` (tests excluded).

| Construct | Count | Where | PostgreSQL equivalent | Risk |
| --- | --- | --- | --- | --- |
| `STRICT` table option | 22 (every table) | `schema.sql`, `0001_init.sql` | Nothing — use real column types (`text`, `integer`, `bigint`, `boolean`). `CHECK`s survive as-is. | Mechanical. |
| `strftime('%Y-%m-%dT%H:%M:%fZ','now')` defaults | 22 | column defaults | Drop the SQL defaults: the Worker already sends `nowIso()` on every write. Otherwise `to_char(now() AT TIME ZONE 'utc', …)`. | Low. |
| ISO-8601 `TEXT` timestamps compared as strings (`expires_at > ?`) | every session/share/auth query | all modules | Keep `TEXT` (zero code change) **or** migrate to `timestamptz` (touches ~40 comparisons and every serializer). Recommendation: keep `TEXT`. | Low (keep) / Medium (convert). |
| `?` positional placeholders | 140 statements | all modules | `pg` needs numbered `$n`; rewrite in the adapter (regex over `prepare()`), not in 140 call sites. | Mechanical, must be tested. |
| `INSERT ... ON CONFLICT (...) DO UPDATE ... excluded.x` | 4 | `rate-limit.ts`, `settings.ts`, `account.ts`, `admin.ts` | Identical syntax (`EXCLUDED`). | None. |
| `RETURNING` | 1 | `rate-limit.ts` | Identical. | None. |
| Scalar `MAX(0, x)` | 7 occurrences in 5 statements | `files.ts` (quota refund), `shares.ts` (revoke/restore) | `GREATEST(0, x)` — in PG `MAX()` is an aggregate. | Low, but a silent wrong-answer trap. |
| `group_concat(x)` | 3 | `lib/auth.ts`, `modules/auth.ts`, `modules/admin.ts` (permission list) | `string_agg(x, ',')`. | Low. |
| `LIKE` (ASCII case-insensitive in SQLite) | 3 | `admin.ts` user/audit search | `ILIKE`, otherwise search becomes case-sensitive. | Low, user-visible. |
| Partial unique indexes (`... WHERE ...`) | 2 (`ux_devices_fingerprint`, `ux_subscriptions_active`) | `schema.sql` | Identical syntax. | None. |
| `CREATE TRIGGER ... SELECT RAISE(ABORT, '…')` (append-only audit) | 2 in schema (+2 duplicated in seed) | `schema.sql`, `seed.sql` | `plpgsql` function + `BEFORE UPDATE/DELETE ... EXECUTE FUNCTION`. | Medium (hand-written, different error text). |
| `AFTER UPDATE ... WHERE OLD.updated_at = NEW.updated_at` touch triggers (`trg_users_touch`, `trg_files_touch`, `trg_folders_touch`, `trg_vault_items_touch`) | 4 | `schema.sql` | Same `plpgsql` pattern, or drop them and let the Worker set `updated_at` (it already sends it on most updates). | Low. |
| Views (`v_admin_overview` used by admin stats; `v_user_storage` and `v_active_shares` not referenced by code) | 3 | `schema.sql` | Portable (`JOIN`, `CASE`, `ROUND`, `SUM`) — only `ROUND(numeric, 2)` typing differs slightly. | None. |
| `CHECK (… json_valid(metadata))` | 2 | `audit_logs.metadata`, settings | Use `jsonb`, or `CHECK (metadata IS NULL OR (metadata)::jsonb IS NOT NULL)`. | Low. |
| `DB.batch([...])` implicit transaction | 11 call sites | `files.ts`, `shares.ts`, `admin.ts`, `auth.ts` | Explicit `BEGIN`/`COMMIT` helper around the same statements. | **Medium** — batching is load-bearing for quota correctness. |
| `D1Result.meta.changes` | `lib/db.ts` → `run()` | every `run()` caller | `rowCount`. | Low. |
| Multi-statement `exec()` | 7 | migration/seed tooling and tests | `client.query(text)` with the simple protocol. | Low. |
| Booleans stored as `INTEGER` + `CHECK (x IN (0,1))` | throughout | `schema.sql`, all modules | Keep integers (zero code change) or switch to `boolean` and update `toBool`/`fromBool` and every read site. Recommendation: keep integers. | Low. |
| Sequences / `AUTOINCREMENT` assumptions | 0 — every id is an application-generated `TEXT` (`createId()`) | `lib/ids.ts` | Nothing to port. | None. |
| `WITHOUT ROWID`, `GLOB`, `julianday`, `date()`, window functions | 0 | — | — | None. |

## 4. What is already portable (no change needed)

- Application-generated string ids — no sequence/serial semantics to port.
- A single baseline migration, so a PG baseline can be generated fresh instead of replayed.
- Every query is parameterised; no user input is concatenated into SQL (sort/filter columns come from
  fixed allowlists).
- Pagination already uses `LIMIT ? OFFSET ?` plus `COUNT(*)`; both portable.
- All timestamps are produced in JS (`nowIso()`, `isoInSeconds()`) on the write path — the SQL defaults
  are a convenience, not a dependency.
- Aggregations are simple (`COUNT`, `SUM`, conditional `UPDATE`), no dialect-specific analytics.
- The integration suite already runs against a real SQLite engine through an adapter, so the "does the
  SQL actually work" contract is adapter-shaped rather than driver-shaped.

## 5. Migration outline (if/when it is needed)

1. **Freeze the SQL surface.** Review rule: no new SQLite-only function, no `MAX(0, …)`, no reliance on
   `LIKE` case folding, and every multi-statement write goes through the batch helper.
2. **Introduce `worker/lib/db-adapter.ts`** exporting a `Database` interface (`prepare`, `bind`, `first`,
   `all`, `run`, `batch`, `exec`). `D1Database` already matches it, so module call sites stay untouched.
3. **Write the PG adapter** (`pg` or `postgres.js`): rewrite `?` → `$n`, map `meta.changes` →
   `rowCount`, and translate `GREATEST` / `string_agg` / `ILIKE` at the module level for clarity.
4. **Generate the PG schema from the data model, not by translating text**: keep `text` ids, ISO
   timestamps and integer booleans; drop `STRICT`; replace the two audit triggers with `plpgsql`
   functions (and either port or retire the four `_touch` triggers); replace `json_valid` with `jsonb`.
5. **Port the seed** — the idempotent `DELETE`-then-`INSERT` pattern is portable; only the trigger
   bodies differ.
6. **Add a second test adapter** and run the same integration suite against PG in CI (pglite for speed,
   real PG nightly).
7. **Dual-run for one release**: D1 stays authoritative, writes are mirrored to PG, and
   `COUNT(*)`/checksums of `files`, `shares`, `user_quotas` and `audit_logs` are compared.
8. **Cut over behind a binding switch** (`DB_BACKEND=d1|pg`) so rollback is a configuration change.

Estimated effort on the current codebase: **2–4 engineering days** for the adapter, schema and second
test adapter, plus **1–2 days** for dual-run verification and a cutover rehearsal. The work is
mechanical; risk concentrates in (a) batch-transaction semantics for the quota updates and (b)
case-sensitivity of the admin search.

## 6. Cheap guardrails to keep the option open

- Replace `MAX(0, x)` with `CASE WHEN x > 0 THEN x ELSE 0 END` (portable everywhere) — a five-line
  change that removes the most likely silent breakage.
- Centralise search fragments so the `LIKE`/`ILIKE` decision lives in one helper instead of three
  inline concatenations.
- Keep every multi-statement write inside `DB.batch()` and never depend on implicit autocommit order.
- Keep trigger logic confined to the two audit-immutability triggers plus the four `updated_at` touch
  triggers, so a PG port has a small, known set of functions to write.
- Keep `metadata` as JSON *text* serialised by the Worker (`JSON.stringify`), so the column can become
  `jsonb` without touching callers.

## 7. Why not move now

Porting delivers no user-visible benefit today, and D1's constraints are exactly what makes this
deployment cheap to run (no connection pool, no VPC, no server to patch). This document exists so the
decision can be taken later on evidence: the `lib/db.ts` seam, the inventory in §3, and a test adapter
that already proves the SQL is not D1-specific beyond the listed items.
