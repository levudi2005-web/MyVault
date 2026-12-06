# MyVault — Production Readiness Review

Date: 2026-05-12 · Companion to `docs/SECURITY_AUDIT.md` and `docs/SECURITY_FIXES.md`

## 1. Verdict

| Target | Decision | Reason |
| --- | --- | --- |
| Public demo (no real user data) | **GO** — after the §3 config checklist | All high/critical *code* findings are fixed and covered by tests. |
| Production with real user data | **NO-GO** until B-01 and B-02 close | The encrypted-vault promise is not implemented client-side (B-01) and there is no browser-level end-to-end verification of the API (B-02). |

The backend is production-shaped (auth, RBAC, quotas, audit, streaming storage). The gap is the
client, not the API. Publishing this repository as an "encrypted vault" today would be a false claim.

## 2. Blocking items

| ID | Blocker | Owner decision needed |
| --- | --- | --- |
| B-01 | Client-side encryption does not exist; the SPA is mock-only (audit O-01). | Design is complete (`docs/E2EE_ARCHITECTURE.md`, `docs/THREAT_MODEL.md`, `docs/KEY_LIFECYCLE.md`, `docs/E2EE_IMPLEMENTATION_PLAN.md`); the blocker stands until Phases 0–6 of that plan are implemented and tested. Owner approval needed for decisions D-01, D-02, D-07, D-12 in `docs/E2EE_ARCHITECTURE.md` §10. |
| B-02 | No browser/API end-to-end tests — CORS, bearer handling and the upload round trip are unverified from a real client (audit O-03). | Same workstream as B-01; a Playwright smoke suite closes it. |
| B-03 | Turnstile fails open when required but unconfigured (audit O-02). | Provision `TURNSTILE_SECRET`, or accept the change to fail closed. |
| B-04 | Account recovery is a single long-lived key with no notification (audit O-07). | Accept, or add notification e-mail on `auth.recover`. |

## 3. Configuration checklist (must pass before any deploy)

- [ ] `wrangler secret put TOKEN_PEPPER` executed with ≥ 16 random characters. Verify:
      `wrangler secret list` shows `TOKEN_PEPPER`, and `curl -s https://<api>/health` then
      `POST /auth/login` returns a normal `401`/`200` — a `500 INTERNAL_ERROR` with
      `token_pepper_not_configured` in the logs means the secret is missing.
- [ ] `vars.ENVIRONMENT` is `production` and no `.dev.vars` is present in the deployment directory.
- [ ] `vars.APP_ORIGIN` and `vars.SHARE_LINK_BASE` point at the real front-end origin (otherwise
      browsers will send `Origin` that the API no longer echoes).
- [ ] `d1_databases[0].database_id` replaced with the real D1 id; `r2_buckets[0].bucket_name` created.
- [ ] `wrangler d1 migrations apply myvault-db --remote` (or `database/schema.sql`) applied; **the seed
      is never applied remotely** — `database/seed.sql` creates `super_admin`/`admin`/demo accounts with
      published passwords (audit O-11). `npm run deploy` must not gain a seed step.
- [ ] `TURNSTILE_SITE_KEY`/`TURNSTILE_SECRET` both set, or the `turnstile_required` setting left off.
- [ ] `ARGON2_MEMORY_KIB` / `ARGON2_ITERATIONS` match the parameters you document publicly (raising
      them later invalidates existing hashes unless you add a rehash-on-login path).
- [ ] `.gitignore` prevents `.dev.vars`, `.env*`, `.wrangler/` from being committed; check
      `git log -p -- .dev.vars .env` once the repository has history.
- [ ] `grep -ri "dev-only-pepper\|TOKEN_PEPPER" dist/` returns nothing.

## 4. Runtime and operational checklist

| Area | Status | Notes / action |
| --- | --- | --- |
| D1 migrations | Ready | Sequential files in `database/migrations`, applied with Wrangler; keep `schema.sql` in sync (it is the test fixture). |
| D1 backups | **Action** | Enable D1 Time Travel / scheduled export; document the restore drill. |
| R2 durability | Ready | Ciphertext only; enable lifecycle rules if you want automatic cleanup of `pending` uploads (today a failed upload is rolled back by the Worker, an abandoned init leaves a zero-byte object until the next cleanup). |
| Rate limiting | Partial | D1-backed and correct, but D1 becomes the hot write path (O-05). Add a Cloudflare Rate Limiting rule for `/auth/*` and `/s/*` before launch traffic. |
| Observability | Partial | `observability.enabled: true`; structured `console.error` on failures. **Action:** add alerts on `token_pepper_not_configured`, `5xx` rate, `INTERNAL_ERROR` count and D1 write latency. |
| Audit trail | Partial | Append-only by trigger; no off-system copy (O-06). **Action:** scheduled export to R2 with object lock. |
| Secrets rotation | Partial | Rotating `TOKEN_PEPPER` invalidates every session and every live share link (tokens are `SHA-256(pepper : token)`). Document it as an incident-response lever, not a routine rotation. |
| Incident response | **Action** | Write the runbook: suspend the account (`PATCH /api/v1/admin/users/:id` with `status: "suspended"` — this revokes every session in one batch), rotate `TOKEN_PEPPER` (invalidates all sessions *and* all live share links), force re-login, rotate Turnstile keys. There is no admin "revoke one session" endpoint yet: users revoke their own via `DELETE /api/v1/users/me/sessions[/:id]`, staff act through suspension. |
| Abuse handling | Partial | Quotas + download caps + lockout exist. No per-IP ban list; rely on Cloudflare. |
| Maintenance mode | Ready | `maintenance_mode` setting, exercised by tests; admin routes stay available. |
| Multi-region / HA | N/A | Single-region D1 by design; acceptable at this scale. |

## 5. Performance sanity

- Upload: streamed, bounded memory, one `PUT` + one `HEAD` + one `UPDATE` — scales with file size only
  on the R2 side.
- Download (authenticated): one `SELECT` + `BUCKET.get`. Public share download: one `SELECT` + one
  atomic `UPDATE` + `BUCKET.get`.
- Read paths avoid N+1: permissions are aggregated with `group_concat` in the session query; admin
  lists use a single filtered query with `LIMIT/OFFSET`.
- Watch: `GET /api/v1/admin/stats` aggregates several tables, and `audit_logs` grows monotonically —
  review indexes and add archival (O-06) after roughly a million rows.

## 6. Launch sequence (demo target)

1. `npm ci && npm run lint && npm test && npm run build` — all green.
2. `wrangler d1 create myvault-db` → paste the id into `wrangler.jsonc`; `wrangler d1 migrations apply
   myvault-db --remote`.
3. `wrangler r2 bucket create myvault-files`.
4. `wrangler secret put TOKEN_PEPPER` (and optionally `TURNSTILE_SECRET`).
5. Set `APP_ORIGIN` / `SHARE_LINK_BASE` to the deployed front-end origin.
6. `wrangler deploy`, then smoke-test: `GET /health` → `{status:"ok"}`; register → login → upload
   init → `PUT` content → `GET` content → share → public `GET` → delete. Every `/auth/*` request must
   succeed, not `500`.
7. Confirm no `dev-only-pepper` string in the bundle: `grep -r "dev-only-pepper" dist/ || echo clean`.
8. Tag the release and record the deployed pepper version (never the pepper itself) in the ops log.

## 7. Rollback plan

| Failure | Rollback |
| --- | --- |
| API deploy regression | `wrangler rollback` to the previous version; D1 migrations in this release are additive only. |
| Bad `TOKEN_PEPPER` value | Re-`put` the correct secret: **all sessions and share links are invalidated** and users must sign in again. |
| Bad CORS origin config | Fix `APP_ORIGIN` and redeploy; no data impact. |
| Upload rollout causes failures | Roll back the Worker; `pending` files created during the window must be re-initialised — the rollback path deletes the R2 object and releases quota, so no orphan bytes remain. |

## 8. Sign-off

| Gate | Evidence | Status |
| --- | --- | --- |
| Static checks | `npm run lint` → 0 warnings, 0 errors (71 files) | Pass |
| Worker types | `npm run build:api` (`tsc -p worker/tsconfig.json`) | Pass |
| Integration suite | `npm test` (`npx vitest run`) → 42 tests: 39 API integration incl. 8 security regressions, 3 front-end | Pass |
| Production build | `npm run build` (`tsc -b && vite build`) | Pass |
| Bundle secret scan | peppers, hashes, seed identifiers absent from `dist/` | Pass |
| Real-user-data launch | B-01 … B-04 closed | **Blocked** |

Recorded decision: **GO for the demo deployment, NO-GO for real user data** until the client-side
encryption workstream (B-01/B-02) and the Turnstile/recovery decisions (B-03/B-04) are resolved.
