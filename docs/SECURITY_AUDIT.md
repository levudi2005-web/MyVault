# MyVault — Security & Production-Readiness Audit

Date: 2026-05-12
Scope: `worker/` (Hono on Cloudflare Workers + D1 + R2), `shared/` (schemas, constants),
`database/` (schema, migrations, seed), `src/` (React/Vite SPA), `wrangler.jsonc`, build scripts.
Mode: read-only review plus **fail-closed** hardening in the same architecture. No Cloudflare
resource was created, modified or deployed during this audit.

## 1. Method

1. Full read of every security-relevant file: worker entrypoint, `app.ts`, `env.ts`, all `lib/`
   helpers, `middleware/`, all `modules/`, all migrations, the seed script, shared schemas and
   constants, the integration suite, and the SPA router/services.
2. Threat-model walkthrough per trust boundary: browser → API, public share link → API,
   API → D1, API → R2, admin → API.
3. Adversarial review of every authorisation decision (who may read/write which row) and of every
   "development convenience" default that could survive into production.
4. Fixes were applied only where the correct behaviour is unambiguous and backwards compatible.
   Anything that needs a product decision is listed in §5 and left untouched.

## 2. Severity scale

| Level | Meaning |
| --- | --- |
| Critical | Direct compromise of stored data or of all accounts, with no preconditions. |
| High | Compromise limited to one tenant, a token/session forgery path, or a control that silently does nothing in production. |
| Medium | Abuse of quota/limits, privilege drift, misleading state, defence-in-depth gap. |
| Low | Hardening, hygiene, observability. |

## 3. Findings summary

| ID | Severity | Area | Status |
| --- | --- | --- | --- |
| F-01 | Critical | Public dev pepper accepted in production (`TOKEN_PEPPER`) | **Fixed** |
| F-02 | High | `ENVIRONMENT !== 'production'` silently enabled permissive modes | **Fixed** |
| F-03 | High | CORS reflected any `Origin` outside production | **Fixed** |
| F-04 | High | `wrangler.jsonc` shipped `ENVIRONMENT=development` + public pepper (deploy-time fail-open) | **Fixed** |
| F-05 | High | Public share links kept working after the owner was suspended/deleted | **Fixed** |
| F-06 | High | View-only share links allowed direct download | **Fixed** |
| F-07 | High | Upload buffered the whole ciphertext in the isolate (memory exhaustion, hard 128 MiB wall) | **Fixed** |
| F-08 | High | Suspended account could still complete recovery and mint a session | **Fixed** |
| F-09 | Medium | `roles.write` holder could rewrite its own role / grant permissions it did not hold | **Fixed** |
| F-10 | Medium | Revoke → restore never re-claimed a quota slot (counter drift, share-limit bypass) | **Fixed** |
| F-11 | Medium | Changing the account e-mail kept `email_verified = 1` | **Fixed** |
| F-12 | Low | `.gitignore` did not cover `.dev.vars` / `.env*` / `.wrangler` | **Fixed** |
| O-01 | Critical (product) | No client-side encryption and no E2EE: the SPA is demo/mock-only, files sit in IndexedDB in clear | Open — decision required |
| O-02 | High | Turnstile fails open when the setting demands it but no secret is configured | Open |
| O-03 | High | The SPA is not wired to the API; no browser-level end-to-end test exists | Open |
| O-04 | Medium | `clientIp()` trusts `cf-connecting-ip` / `x-forwarded-for` (rate-limit and IP-hash keys are spoofable off-Cloudflare) | Open — deployment invariant |
| O-05 | Medium | Every request writes a `rate_limits` row in D1 (hot write path, cost/latency at scale) | Open |
| O-06 | Medium | Audit immutability enforced by SQLite triggers only; no off-system WORM copy | Open |
| O-07 | Medium | No e-mail verification, no reset-by-email, no MFA, no notification on recovery-key use | Open — product gap |
| O-08 | Medium | No CSP/HSTS/Referrer-Policy for the SPA itself (only Hono defaults on API responses) | Open |
| O-09 | Low | A `view` share link has no preview route, so it is metadata-only | Open — product gap |
| O-10 | Low | Bearer sessions with no IP/UA binding and no per-request rotation | Accepted risk |
| O-11 | Low | `database/seed.sql` ships fixed Argon2id credentials for `super_admin`/`admin`/demo users | Open — deployment invariant |

## 4. Fixed findings

### F-01 — Public dev pepper accepted in production — Critical

`worker/lib/crypto.ts` → `tokenPepper()` fell back to `'dev-only-pepper-change-me'`. Session and
share tokens are persisted as `SHA-256(pepper : token)`; with a publicly known pepper a database
leak is equivalent to storing bearer tokens in clear text — and the value was committed in
`wrangler.jsonc`.
**Fix:** outside `development`/`test` the function rejects a missing pepper, a pepper shorter than
16 characters, or the published dev value, logs `token_pepper_not_configured` and throws
`ApiError` (`500 INTERNAL_ERROR`). Covered by "fails closed when token hashing would use a public
pepper in production".

### F-02 — Non-`production` environments behaved permissively — High

The original guards read `env.ENVIRONMENT !== 'production'`, so `staging`, `prod`, `Production `
(with a space) or an **unset** variable all took the development path: any CORS origin reflected,
raw exception text returned to clients, dev pepper accepted.
**Fix:** `worker/lib/environment.ts` → `isDevEnvironment()` is now the single source of truth; only
`development` and `test` are permissive, everything else — including unset — is production.
`app.ts` (`resolveOrigin`, `onError`) and `crypto.ts` use it.

### F-03 — CORS reflected any origin outside production — High

`resolveOrigin()` returned the caller's `Origin` whenever the environment was not exactly
`production`. With F-02 this could reflect `https://attacker.example` and, once cookie auth is
enabled, let any site drive an authenticated session.
**Fix:** explicit allowlist entries (`APP_ORIGIN`, the origin of `SHARE_LINK_BASE`) always win; the
localhost dev defaults are allowlisted — and any other origin is echoed — only in dev/test. Covered by
"does not echo arbitrary origins in production CORS responses" (configured and unknown origins are
both asserted).

### F-04 — Deploy-time fail-open in `wrangler.jsonc` — High

The committed config carried `"ENVIRONMENT": "development"` and
`"TOKEN_PEPPER": "dev-only-pepper-change-me"`, so `npm run deploy` would publish a Worker that
accepts any CORS origin and hashes tokens with a public pepper — silently.
**Fix:** `vars.ENVIRONMENT` is now `production`, the pepper is gone from `vars` (provision with
`wrangler secret put TOKEN_PEPPER`), origins are explicit placeholders, and local development reads
the new gitignored `.dev.vars` (template: `.dev.vars.example`). A deploy that forgets the secret now
fails closed on the first token-hashing request instead of running insecurely.

### F-05 — Share links outlived the owner's account state — High

`loadShareByToken()` matched only `shares.token_hash`, so a suspended or soft-deleted owner's public
link kept serving files.
**Fix:** the lookup joins `users` and returns `owner_status`; `resolvePublicShare()` answers `410
SHARE_REVOKED` unless the owner is `active`. Covered by "stops serving a public link once the owner
is suspended".

### F-06 — `view` share links were downloadable — High

The public download route never checked `shares.permission`, so a view-only link could pull the file
and only the UI decided otherwise.
**Fix:** `/s/:token/download` rejects `permission !== 'download'` with `403 FORBIDDEN` before the
download is counted or R2 is touched. Covered by "refuses to download a file through a view-only
share link".

### F-07 — Whole-file buffering on upload — High

`PUT /files/:id/content` called `c.req.arrayBuffer()`, materialising the entire ciphertext in the
isolate. Workers cap isolate memory at 128 MiB while `MAX_ENCRYPTED_FILE_BYTES` allows 200 MiB, so
large uploads could kill the isolate and the documented limit was unreachable.
**Fix:** the request body stream is piped directly into `BUCKET.put()`; the authoritative size check
compares the stored R2 object metadata against the reserved size, and any mismatch rolls back the
object, the quota reservation and the `encrypted_files` row. A `content-length` above
`MAX_ENCRYPTED_FILE_BYTES` (or unequal to the reserved size) is rejected with `422` before any body is
read. Covered by the existing upload/download/delete lifecycle tests (bytes are compared after the
round trip).

### F-08 — Suspended account could complete recovery — High

`POST /auth/recover` verified the recovery key, rotated the credentials and minted a session for a
`suspended` user; login was blocked, recovery was not.
**Fix:** `403 ACCOUNT_SUSPENDED`, mirroring `/auth/login`. Covered by "refuses account recovery for
a suspended account".

### F-09 — Privilege escalation through `roles.write` — Medium

`PUT /admin/roles/:slug/permissions` let any holder of `roles.write` rewrite **any** role,
including its own, and attach permissions it did not itself hold — a single request from
`roles.write` to super-admin power.
**Fix:** non-`super_admin` actors cannot target their own role and cannot grant a permission they do
not hold (`403 FORBIDDEN`). Covered by "stops a delegated roles.write admin from widening its own
role".

### F-10 — Share quota drift on revoke/restore — Medium

Revoking decremented `user_quotas.share_count`; restoring only asserted the limit and never
re-incremented, so revoke/restore cycles drove the counter to zero while the account accumulated
live links — a `maxShares` bypass.
**Fix:** restore now atomically claims a slot (`UPDATE user_quotas SET share_count = share_count + 1
WHERE user_id = ? AND share_count < ?`) inside the batch and compensates if the batch fails. Covered
by "keeps the active share counter aligned across revoke and restore cycles", which also
cross-checks the counter against `COUNT(*)` of live shares.

### F-11 — E-mail change preserved verification — Medium

`PATCH /users/me` changed the address without clearing `email_verified`, leaving an unverified
address marked as verified.
**Fix:** verification is reset when the address actually changes, and the audit event records
`emailChanged` / `displayNameChanged`. Covered by "resets email verification when the address
changes".

### F-12 — Secret files were not ignored — Low

`.gitignore` did not exclude `.dev.vars`, `.env*` or `.wrangler/`. **Fix:** added, together with the
`.dev.vars.example` template (with an explicit `!.dev.vars.example` negation).

## 5. Open findings (need an owner decision — deliberately not changed)

### O-01 — No end-to-end encryption, and the SPA is a demo — Critical (product claim)

Evidence:
- Every page imports from `src/services/mock/*` (`FilesPage`, `SharesPage`, `PasswordsPage`,
  `SettingsPage`, `OverviewPage`, `AuthenticatorPage`, `QrPage`); `src/services/api/*` is written but
  unused.
- Files are kept in IndexedDB by `files.service` with no WebCrypto step; vault items live in memory;
  OTP values are simulated. `docs/ARCHITECTURE.md` phrases client-side key custody as a *requirement*
  ("Private encryption keys must remain in the client") rather than as implemented behaviour, and
  `README.md` states plainly that no encryption is implemented.
- The Worker is envelope-shaped: it only stores ciphertext plus wrapped keys (`shared/schemas.ts`:
  `nameCipher`, `wrappedFileKey`, `kdf`), so the API contract is ready for a zero-knowledge client —
  that client does not exist yet.

Risk: the repository must not be described as "encrypted" or "zero-knowledge" in user-facing material
until a real client implements PBKDF2/Argon2 → AES-GCM wrapping on upload/download. README §"Demo and
security boundaries" says so, and the landing page copy ("files stay in this browser during this
demo") is accurate — keep both that way.

Decision required: (a) ship explicitly as a demo, or (b) implement client-side crypto and wire the
API before accepting any real data.

### O-02 — Turnstile fails open — High

`worker/lib/turnstile.ts`: when the `turnstile_required` system setting is on but `TURNSTILE_SECRET`
is missing, the function logs a warning and returns, so the request is allowed. An operator who flips
the setting without provisioning the secret believes bot protection is active when it is not.
Recommendation: fail closed (throw `ApiError`/`503`) in that state — a one-line change, withheld
because it can lock out a deployment that has no Turnstile account yet.

### O-03 — No browser-level end-to-end tests — High

The integration suite exercises the Worker only. Since the SPA never calls the API, nothing covers
CORS + bearer handling + the upload/download round trip from a browser. Same workstream as O-01.

### O-04 — IP-derived keys are spoofable off-Cloudflare — Medium (deployment invariant)

`clientIp()` prefers `cf-connecting-ip` and falls back to the first `x-forwarded-for` hop. Through the
Cloudflare edge those headers are trustworthy; behind any other proxy both the rate-limit buckets and
`share_access_logs.ip_hash` are attacker-controlled.
Invariant to enforce and document: the Worker is reachable **only** through the Cloudflare proxy.

### O-05 — Rate limiting writes to D1 on every request — Medium

`consumeRateLimit()` performs an UPSERT per request (fixed window). Correct and consistent across
isolates, but it puts a write on the hot path of every call and makes D1 the load bottleneck.
Recommendation: Cloudflare Rate Limiting rules or a Durable Object for public routes; keep D1 for
authenticated per-user quotas.

### O-06 — Audit immutability depends on the database owner — Medium

`trg_audit_logs_no_update` / `trg_audit_logs_no_delete` (`database/schema.sql`) make the table
append-only for the application, but anyone with D1 or dashboard credentials can drop the triggers or
`DELETE` rows. Recommendation: stream audit events to an R2 bucket with object-lock/retention (or a
SIEM) on a schedule.

### O-07 — Account lifecycle gaps — Medium

No e-mail verification, no reset-by-email, no MFA, and no notification when a recovery key is used
(`auth.recover` is audited, but nobody is told). The recovery key is a single long-lived factor.
Recommendation: at minimum notify on `auth.recover`, `admin.user_status` and `session.revoke`.

### O-08 — No security headers for the SPA — Medium

`secureHeaders()` (Hono defaults, which include a CSP) applies to **API** responses only. The static
SPA served by Pages/CDN gets no CSP, HSTS, `Referrer-Policy` or `Permissions-Policy` from this
repository. Recommendation: ship `public/_headers` with CSP, `Strict-Transport-Security`,
`Referrer-Policy: no-referrer`, `X-Frame-Options: DENY` and a `Permissions-Policy` that allows the
camera only for the QR scanner.

### O-09 — A `view` link has nothing to view — Low

After F-06 a `view` link can only return metadata; there is no inline preview endpoint, so it is
effectively a "this file exists" link. Either add a streamed preview route (`Content-Disposition:
inline`, strict `Content-Type`, no R2 metadata leakage) or drop `view` from the product until it
exists. Withheld — product decision.

### O-10 — Session model — Low (accepted)

Bearer tokens (`__Host-myvault_session` is defined in `shared/constants.ts`, while the API itself
accepts `Authorization: Bearer`), 7-day TTL, `last_used_at` written at most once a minute, revoked on
suspend / password change / recovery. No IP or UA binding, no per-request rotation. Acceptable for a
first release; document it in the security whitepaper.

### O-11 — Demo credentials in the seed — Low (deployment invariant)

`database/seed.sql` inserts three fixed Argon2id hashes (`admin@myvault.local`,
`moderator@myvault.local`, `demo@myvault.local`) whose plaintext passwords are part of the demo
documentation. Running the seed against a production database creates three accounts with known
credentials, one of them `super_admin`.
Invariant: `database/seed.sql` is applied to local/emulated D1 only. The readiness checklist and launch
sequence in `docs/PRODUCTION_READINESS.md` reflect this; do not add a `db:seed` step to `deploy`.
Optional hardening: gate the seed behind a `--local` check in `scripts/`.

## 6. Controls verified as working

- **Ownership scoping** on files, folders, shares and vault items: every query is filtered by
  `user_id`/`owner_id` and cross-tenant access returns `404` ("hides files that belong to another
  account").
- **Session resolution** re-reads the user row and its role permissions on every request
  (`worker/lib/auth.ts` → `resolveSession`), so suspension and role changes take effect immediately;
  non-`active` users are rejected in `middleware/auth.ts`.
- **Credentials**: the master password never leaves the browser; the API stores an Argon2id hash of
  the client-derived auth hash (`crypto.ts` → `hashAuthHash`), login failures are counted and locked
  out, and recovery verifiers are compared with a constant-time comparison.
- **Tokens at rest**: sessions and share links are stored as `SHA-256(pepper : token)`; the raw share
  token is returned once at creation and never persisted.
- **Quotas** are enforced with a conditional `UPDATE` inside the same `DB.batch()` as the row write
  (`files.ts`, `shares.ts`), so the limit itself has no check-then-act race.
- **Share download limits** are claimed with an atomic conditional `UPDATE` before the R2 read, so
  concurrent requests cannot exceed `max_downloads`.
- **Audit trail** is written for auth, admin, file, share and vault mutations with `requestId`, actor
  role and IP hash, and is append-only at the SQL layer.
- **Error handling** never returns stack traces outside dev/test (`app.ts` → `onError`); unknown routes
  return a structured `404` plus a request id.
- **Admin surface**: `requirePermission` gates every route, self-role change and self-deletion are
  rejected, an `admin` cannot mutate a `super_admin`, and suspending a user revokes all their sessions
  in one batch.
- **Input validation**: every body/query is parsed by a Zod schema from `shared/schemas.ts` with
  bounded sizes; IDs are pattern-checked; all SQL uses bound parameters (sort/filter columns come from
  fixed allowlists).
- **No secrets in the browser bundle**: `dist/` contains no pepper, no Argon2 hash and no seed
  identifiers, and the SPA reads no `import.meta.env` secrets.
- **Version control**: the working copy has no `.git` directory, so there is no history to leak from
  yet — re-check once the repository is initialised (`git log -p -- .dev.vars .env`).

## 7. Out of scope

Cloudflare account configuration (WAF, Access, bot fight mode), TLS/DNS, payment or billing
integration (plans exist only as D1 rows), translation quality, and penetration testing of browser
crypto that does not exist yet (O-01).

## 8. How this was verified

```bash
npm run build:api   # tsc -p worker/tsconfig.json
npm run lint        # oxlint
npm run test:api    # or: npx vitest run
npm run build       # tsc -b && vite build
```

The eight new regression tests live in the `security regressions` suite of
`worker/__tests__/api.integration.test.ts`; each one fails against the pre-hardening code. Last run on
2026-05-12: `npm run lint` → 0 warnings / 0 errors (71 files), `npm run build:api` → clean,
`npm test` → 42 passed (39 API + 3 front-end), `npm run build` → clean, `grep -r "dev-only-pepper\|TOKEN_PEPPER" dist/` →
no matches. Changes and their test mapping are listed in `docs/SECURITY_FIXES.md`; the release decision
is in `docs/PRODUCTION_READINESS.md`.
