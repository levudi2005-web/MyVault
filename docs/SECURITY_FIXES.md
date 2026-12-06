# MyVault — Security Hardening Change Log

Every change below is inside the existing architecture (Hono on Workers, D1, R2, Zod, Vitest,
oxlint). No dependency was added, no endpoint was renamed, no response shape that the client relies on
changed, and nothing was deployed. Finding IDs match `docs/SECURITY_AUDIT.md`.

## 1. Changed files at a glance

| File | Change |
| --- | --- |
| `worker/lib/environment.ts` | **New.** `isDevEnvironment()` — the only place that decides "relaxed mode". |
| `worker/lib/crypto.ts` | `tokenPepper()` fails closed outside dev/test. |
| `worker/app.ts` | CORS allowlist via `isDevEnvironment()` (localhost dev origins only in dev/test); error detail gated the same way. |
| `worker/lib/turnstile.ts` | Unchanged behaviour, now documents the fail-open state it has. |
| `worker/modules/shares.ts` | Owner-status join → `410`; `view` links cannot download; restore claims a quota slot atomically. |
| `worker/modules/auth.ts` | `/auth/recover` rejects suspended accounts. |
| `worker/modules/account.ts` | E-mail change clears `email_verified`; richer audit metadata. |
| `worker/modules/admin.ts` | Role-permission edits: no self-targeting, no granting permissions you lack. |
| `worker/modules/files.ts` | Upload streams into R2; size verified from object metadata; hard `MAX_ENCRYPTED_FILE_BYTES` guard; rollback releases quota + deletes object. |
| `worker/__tests__/api.integration.test.ts` | New `security regressions` suite (8 tests) + isolation fixes. |
| `wrangler.jsonc` | Production-safe `vars`, secret-based pepper, deploy notes. |
| `.dev.vars.example` | **New.** Local overrides, including the dev pepper. |
| `.gitignore` | `.dev.vars`, `.dev.vars*`, `.env*`, `.wrangler` (with `!.dev.vars.example`). |
| `README.md` | Corrected security claims and secret provisioning instructions. |

## 2. Fail-closed environment model (F-01, F-02, F-03)

```ts
// worker/lib/environment.ts
export function isDevEnvironment(env: Pick<Env, 'ENVIRONMENT'>): boolean {
  const value = (env.ENVIRONMENT ?? '').trim().toLowerCase()
  return value === 'development' || value === 'test'
}
```

Rationale: the previous model was "permissive unless the environment *looks like* production", which
is the wrong default — a typo, a missing binding or a staging deployment silently turned off CORS
enforcement and turned on the public pepper. The new model is "strict unless the environment is
explicitly development or test".

Consequences for callers:

- `resolveOrigin()` always honours the explicit allowlist (`APP_ORIGIN`, the origin of
  `SHARE_LINK_BASE`). The localhost dev defaults (`:5173`, `:4173`) are allowlisted **only** in
  dev/test, and unknown origins are only echoed in dev/test, so a legitimate new front-end origin must
  be configured, not hoped for.
- `onError` returns the exception message and stack only in dev/test; production returns the standard
  `INTERNAL_ERROR` envelope with the `requestId` (keep using the request id to correlate with logs).
- `tokenPepper()` (below) rejects weak/missing peppers in production.

## 3. Token pepper (F-01)

`tokenPepper()` now:

1. reads `TOKEN_PEPPER` from the Worker secret,
2. in production: rejects `undefined`, strings shorter than 16 characters, and the published
   `dev-only-pepper-change-me`,
3. logs `token_pepper_not_configured` (without the value) and throws
   `new ApiError(500, 'INTERNAL_ERROR', 'Server configuration error')`.

Affected paths: `hashToken` (session tokens, share-link tokens) on `/auth/login`, `/auth/register`,
`/auth/recover`, session resolution middleware and every `/shares` route. Local development and tests
continue to fall back to the dev pepper so the suite runs without secrets.

## 4. Public shares (F-05, F-06, F-10, O-09)

`loadShareByToken()` — the single lookup used by every `/s/:token` route — now selects the owner's
`status` through a `JOIN users`. `resolvePublicShare()` therefore answers:

| Condition | Response |
| --- | --- |
| token unknown | `404 NOT_FOUND` (unchanged) |
| owner `status != 'active'` | `410 SHARE_REVOKED` (**new**, evaluated first) |
| share revoked / expired | `410 SHARE_REVOKED` / `410 SHARE_EXPIRED` (unchanged) |
| `max_downloads` reached | `410 SHARE_EXHAUSTED` (unchanged, atomic claim) |
| `permission != 'download'` on `/download` | `403 FORBIDDEN` (**new**) |

Revoke → restore: `PATCH /shares/:id/restore` used to only assert the limit. It now claims the slot
inside the batch:

```sql
UPDATE user_quotas
   SET share_count = share_count + 1, updated_at = ?
 WHERE user_id = ? AND share_count < ?
```

`assertCanShare()` still runs first for the fast `413 QUOTA_EXCEEDED`, but the conditional `UPDATE` is
the authoritative check: zero rows affected → `413 QUOTA_EXCEEDED` and the share stays revoked. If
`DB.batch()` throws, the slot is released with a best-effort compensating `MAX(0, share_count - 1)`
update, so the counter cannot drift upwards either.

The owner-status check runs before the revoked/expired/download-limit checks, so a suspended owner's
link reports `SHARE_REVOKED` rather than leaking the share's lifecycle state.


## 5. Upload path (F-07)

Before: `const buffer = await c.req.arrayBuffer()` → `BUCKET.put(key, buffer)`. A 200 MiB file (the
plan maximum) could never fit in a 128 MiB isolate.

After:

1. `content-length`, when present, must equal the size reserved at `/files/:id/content` init and must not
   exceed `MAX_ENCRYPTED_FILE_BYTES` (200 MiB); violations return `422 VALIDATION_ERROR` before any body
   is read.
2. `BUCKET.put(key, c.req.raw.body, { httpMetadata })` streams the ciphertext straight through — memory
   stays bounded by the runtime's stream buffers instead of the file size.
3. The authoritative size check reads `head(key).size` and compares it with the reserved size; a
   mismatch (truncated upload, aborted client) triggers the rollback path:
   `BUCKET.delete` → `UPDATE user_quotas ... MAX(0, ...)` → `DELETE FROM encrypted_files` → `422`
   (`500 INTERNAL_ERROR` if the object could not be written at all).
4. `files.status` only becomes `active` after the object exists and the size matches, so a failed
   upload never leaves a downloadable row.

Callers are unaffected: the same `PUT /files/:id/content` request with a raw body works, and the
download route still returns the exact bytes.

## 6. Account and admin fixes (F-08, F-09, F-11)

- `POST /auth/recover`: a `suspended` user gets `403 ACCOUNT_SUSPENDED` **before** the recovery key is
  verified, so a suspended account cannot re-enter the system through recovery.
- `PATCH /users/me`: when the address changes, `email_verified` is set to `0` in the same update and
  the audit row records `emailChanged` and `displayNameChanged` booleans (no PII added).
- `PUT /admin/roles/:slug/permissions`: for actors whose role is not `super_admin`, the request is
  rejected with `403 FORBIDDEN` if the target is their own role, or if the submitted permission set
  contains any permission the actor does not hold. Super admins keep full control.

## 7. Configuration and secrets (F-04, F-12)

`wrangler.jsonc` now contains, in `vars`:

```jsonc
"ENVIRONMENT": "production",
"APP_ORIGIN": "https://vault.example.com",
"SHARE_LINK_BASE": "https://vault.example.com"
```

and **no** `TOKEN_PEPPER`. Local development copies `.dev.vars.example` → `.dev.vars`, which Wrangler
gives precedence over `vars` during `wrangler dev`, so the dev pepper and localhost origins stay out of
the deployed configuration.

Deployment runbook (execute once, before the first `wrangler deploy`):

```bash
wrangler secret put TOKEN_PEPPER        # >= 16 random chars, e.g. openssl rand -base64 48
wrangler secret put TURNSTILE_SECRET    # optional, only if Turnstile is enabled
```

Then replace the placeholder D1 `database_id`, `APP_ORIGIN` and `SHARE_LINK_BASE` with real values.
`.gitignore` now blocks `.dev.vars`, `.dev.vars*` and `.env*` from being committed.

## 8. Regression tests

`worker/__tests__/api.integration.test.ts` → `describe('security regressions')`. Each test fails on the
pre-hardening code and passes now (run with `npm run test:api`).

| Test | Guards |
| --- | --- |
| fails closed when token hashing would use a public pepper in production | F-01 |
| does not echo arbitrary origins in production CORS responses | F-02, F-03 |
| refuses to download a file through a view-only share link | F-06 |
| keeps the active share counter aligned across revoke and restore cycles | F-10 |
| stops serving a public link once the owner is suspended | F-05 |
| stops a delegated roles.write admin from widening its own role | F-09 |
| refuses account recovery for a suspended account | F-08 |
| resets email verification when the address changes | F-11 |

Test-isolation fixes made alongside: the share tests look the share id up from the API instead of
depending on insertion order, and the suspend/revoke tests re-authenticate afterwards so later tests
do not inherit a suspended session.

## 9. Authoritative commands

```bash
npm run build:api     # tsc -p worker/tsconfig.json (types only, no emit)
npm run lint          # oxlint
npm run test:api      # vitest run – worker integration suite
npm run build         # tsc -b && vite build
```

If `npm run test:api` is unavailable in your environment, `npx vitest run` runs the same suite.

## 10. Known behaviour changes (release notes)

1. A Worker deployed without `TOKEN_PEPPER` now returns `500 INTERNAL_ERROR` on any token-hashing
   route instead of silently using the public dev pepper.
2. Non-allowlisted origins no longer receive `access-control-allow-origin` outside dev/test.
3. `view` share links no longer download the file; only `download` links do.
4. Suspended owners' public links return `410`; suspended users cannot recover an account.
5. Restoring a share can return `413 QUOTA_EXCEEDED`; the counter is now exact, so cycles are limited
   by the plan rather than by counter drift.
6. E-mail changes force re-verification (`emailVerified: false` in `GET /users/me`).
7. Uploads are streamed: when `content-length` is sent it must equal the reserved size, and the R2
   object size is the final authority — a mismatch returns `422` and the reservation is rolled back.
8. Localhost dev origins (`:5173`, `:4173`) are no longer allowlisted outside dev/test; set
   `APP_ORIGIN` for any deployed front end.
