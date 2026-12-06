# MyVault — E2EE Implementation Plan

Status: **plan, nothing implemented.** Date: 2026-05-12 · Crypto suite `MV1`
Design source: `docs/E2EE_ARCHITECTURE.md`, `docs/THREAT_MODEL.md`, `docs/KEY_LIFECYCLE.md`

This plan turns the design into independently testable phases. Each phase has an exit criterion that is a
command whose output can be pasted into a review, not a feeling. No phase requires a deploy, a Cloudflare
resource change, or a production configuration change.

## 1. Principles and constraints

1. **One phase, one blast radius.** Each phase leaves `npm run lint`, `npm run build:api`, `npm test` and
   `npm run build` green. A phase never leaves the repository in an unshippable state.
2. **Encryption lands with its tests.** A phase that adds a cryptographic operation also adds the
   known-answer test, the round-trip test and the tamper test for it. No "tests later".
3. **No new crypto code outside `src/crypto/`.** Worker code validates and stores; it never derives,
   wraps or unwraps.
4. **Additive API changes only.** No endpoint is renamed and no existing response field is removed;
   new fields are optional or additive, so the mock UI keeps working while the real client is built.
5. **Fail closed.** Unknown suite versions, weak KDF parameters, missing AAD and failed unwraps are hard
   errors with generic messages.
6. **Everything stays inside the existing stack**: React 19 + Vite + TypeScript on the frontend, Hono on
   Workers, D1, R2, Zod for validation, Vitest for tests, oxlint for lint. The only additions proposed are
   `@playwright/test` (D-12) and nothing at runtime (`hash-wasm` is already a dependency).
7. **No claim before the test.** `README.md` keeps saying encryption is not implemented until Phase 6's
   exit criteria are met (`docs/E2EE_ARCHITECTURE.md` §11).

## 2. Phase overview

| Phase | Name | Ships | Depends on | Owner decisions |
| --- | --- | --- | --- | --- |
| 0 | Crypto core and vectors | `src/crypto/*`, unit tests | — | D-02 |
| 1 | Key hierarchy, recovery codes, vault session | `keys.ts`, `recovery.ts`, `session.ts` | 0 | D-01, D-09 |
| 2 | Schema + API contract for `MV1` | migration `0004`, shared schemas, Worker validation, seed | 1 | D-04, D-13 |
| 3 | Real auth and unlock UI | login/register/recover/unlock wired to the Worker | 2 | D-12 |
| 4 | Encrypted files end to end | upload/download/preview, quotas | 3 | D-03 |
| 5 | Vault items, TOTP, client-side search | passwords, notes, authenticator, QR history | 4 | D-05, D-06 |
| 6 | Sharing | link/password shares, public share page, hardening | 5 | D-07, D-08 |
| 7 | Rotation and audit hardening | key ring, VEK rotation, bundle hashes, final review | 6 | D-10, D-11 |

Sequencing rule: phases 0–2 are backend+library work that can be reviewed without touching the UI; 3–6 are
one vertical slice each; 7 is the audit pass. A phase may start before the previous one is *polished*, but
not before its exit criterion is green.

## 3. Phase 0 — crypto core and known-answer vectors

Goal: a small, dependency-light crypto layer with no UI and no API, proven against published vectors.

Files to create:

- `src/crypto/suite.ts` — `CRYPTO_SUITE = 1`, `FILE_CHUNK_BYTES = 4 MiB`, `KDF_PROFILES`
  (`default: m=65536,t=3,p=1`; `lowMemory: m=32768,t=4,p=1`), minimums, every AAD builder as a pure
  function returning a branded `AadString`.
- `src/crypto/encoding.ts` — `utf8`, `b64encode/decode`, `b64urlEncode/decode`, Crockford Base32
  encode/decode with alias handling, `concatBytes`, `timingSafeEqual`, `zeroize`.
- `src/crypto/random.ts` — `randomBytes(n)` with length and availability checks.
- `src/crypto/argon2.ts` — thin `hash-wasm` wrapper: `deriveArgon2id(password, salt, profile)` returning a
  `Uint8Array`, with a progress callback and an abort flag for the unlock UI.
- `src/crypto/hkdf.ts` — `hkdfSha256(ikm, salt, info, length)` over `crypto.subtle.deriveBits`.
- `src/crypto/aesgcm.ts` — `seal(key, plaintext, aad)` / `open(key, envelope, aad)`; enforces 12-byte IVs,
  32-byte keys, mandatory AAD, and maps every failure to a single generic error.
- `src/crypto/index.ts` — the module surface the app is allowed to import.

Files to modify:

- `vite.config.ts` — nothing functional; add a comment that `hash-wasm` is loaded lazily by the unlock
  route (manual `import()` in `argon2.ts`), so it never lands in the initial chunk.
- `package.json` — no dependency change. If a script is added, it is `test:crypto` →
  `vitest run src/crypto`.

APIs affected: none. Database: none. Frontend screens: none.

Unit tests (`src/crypto/__tests__/`, Node environment — `crypto.subtle` and `hash-wasm` both work there):

- `argon2.test.ts` — reference vectors for the AD-free Argon2id case, plus a pinned regression vector for
  the exact `MV1` profile and salt used in production (record the expected hex in the test, not in the
  docs). Explicitly assert the `hash-wasm` option surface so a library upgrade that changes defaults fails
  loudly.
- `hkdf.test.ts` — RFC 5869 test cases 1–3.
- `aesgcm.test.ts` — NIST AES-256-GCM vectors (ciphertext **and** tag), wrong-key rejection, wrong-AAD
  rejection, tampered-tag rejection, ciphertext length = plaintext + 16.
- `encoding.test.ts` — base64/base64url round trips, Crockford decode aliases (`I/L→1`, `O→0`), invalid
  checksum rejection, UTF-8 edge cases.
- `suite.test.ts` — AAD builders produce the exact documented strings; changing a builder breaks the test
  on purpose.

Security tests specific to this phase:

- Assert `open()` throws the *same* error object shape for tampered ciphertext, wrong key and wrong AAD
  (no oracle).
- Assert `zeroize()` actually zeroes a `Uint8Array` and that no API returns an internal buffer by reference.

Exit criteria:

```
npx vitest run src/crypto        # all green, vectors recorded in the test files
npm run build                    # bundle builds; record the delta in bundle size
```

## 4. Phase 1 — key hierarchy, recovery codes, vault session

Goal: registration-time key material can be produced and re-opened entirely offline, with recovery.

Files to create:

- `src/crypto/keys.ts` — `deriveMasterKeys(password, {saltAuth, saltKek, profile})` →
  `{authHash, kek}`; `newVaultKey()`; `wrapVek/unwrapVek`; `newFileKey()`; `wrapFileKey/unwrapFileKey`;
  `assertKdfFloor(params)`; `assertPasswordPolicy(password)` enforcing `MIN_MASTER_PASSWORD_LENGTH`
  (declared in `shared/constants.ts` but unused today — this is where it starts being enforced).
- `src/crypto/recovery.ts` — `generateRecoveryCode()` (160-bit, Crockford + checksum), `normaliseCode()`,
  `deriveRecoveryKey()`, `recoveryVerifier()`, `wrapVekForRecovery/unwrapVekFromRecovery`.
- `src/crypto/session.ts` — `VaultSession`: `unlock(password, vaultMaterial)`, `lock()`, `isUnlocked()`,
  `withVaultKey(fn)`, auto-lock timer, `visibilitychange` hook, zeroize on lock.

Files to modify: `src/crypto/index.ts` only.

APIs affected: none yet — the tests build fixtures shaped like the API's `VaultMaterial`.

Database: none.

Frontend: none (no screen imports `session.ts` until Phase 3).

Unit tests:

- `keys.test.ts` — round trip; wrong password fails; `authHash` and `kek` are different for the same
  password; the same password + salts is deterministic; changing `saltKek` changes only `kek` (not
  `authHash`); `keyVersion` in the AAD means a version bump breaks an old wrap.
- `recovery.test.ts` — code round trip, checksum rejects single-character typos (property test over
  mutations), `verifier` differs from `RK`, unwrap restores the identical VEK, revoking a code means the
  old wrap is useless.
- `session.test.ts` — unlock/lock lifecycle; buffers zeroized after lock; `withVaultKey` throws when
  locked; auto-lock fires after the configured idle period (fake timers); unlock with parameters below the
  floor throws; `assertPasswordPolicy` rejects a 9-character password.

Integration tests: none required at this phase; the fixtures become the seeds for Phase 2's API tests.

Security tests:

- Assert that no function in `keys.ts`/`recovery.ts` accepts `authHash` as an input for deriving a key
  (invariant I-2), enforced with a targeted grep-style test that inspects the module's exports/docs and a
  review note.
- Assert `unwrapVek` returns `null`/throws without leaking which part failed.

Exit criteria: `npx vitest run src/crypto` green, including the recovery-code property test.

## 5. Phase 2 — schema and API contract for `MV1`

Goal: the database and the API can store and describe `MV1` material, and the existing regression suite
still passes with the new fixtures. No UI yet.

Database migrations (draft SQL in §11):

- `database/migrations/0004_e2ee.sql` — KDF v2 columns on `vaults` and `recovery_records`
  (`kdf_v2`, `kdf_memory_kib`, `kdf_parallelism`), a rebuild of those two tables to relax the
  `kdf_algorithm = 'PBKDF2-SHA256'` CHECK, and the extended `shares.kdf_*` set. `vault_keys` is **not**
  created here (it lands in Phase 7 as `0005`).
- `npm run db:schema` regenerates `database/schema.sql` (the test fixture) from the migrations, in the same
  commit.

Files to modify:

- `shared/constants.ts` — `CRYPTO_SUITE`, `KDF_PROFILES`, `MIN_KDF_MEMORY_KIB`, `FILE_CHUNK_BYTES`.
- `shared/types.ts` — `KdfParamsV2 { algorithm: 'ARGON2ID'; memoryKiB; iterations; parallelism; saltAuth;
  saltKek; version }`; `VaultMaterial` and `RecoveryMaterial` gain `kdf`; `ShareKdf` gains
  `algorithm`/`memoryKiB`/`parallelism`. All additive; legacy flat fields kept.
- `shared/schemas.ts` — `kdfSchema` becomes a discriminated union (`PBKDF2-SHA256` legacy | `ARGON2ID`) with
  ranges `memoryKiB ∈ [32768, 1048576]`, `iterations ∈ [3, 10]`, `parallelism ∈ [1, 4]`;
  `recoveryMaterialSchema` accepts the same union; `shareCreateSchema.kdf` gains the algorithm fields;
  `shareUpdateSchema` gains `wrappedFileKey` (needed for D-08).
- `worker/lib/presenters.ts` — `vaultMaterial()` emits the `kdf` object and keeps the flat fields.
- `worker/modules/auth.ts` — accept both KDF shapes on `register`/`recover`/`change-password`, write the v2
  columns, **store `SHA-256(verifier)`** (P2-5, D-09), and include the KDF (plus recovery KDF) parameters
  in the `prelogin` response.
- `worker/modules/shares.ts` — persist `kdf_v2`/memory/parallelism on create; require a fresh
  `wrappedFileKey` when `permission` changes or a share is restored (P2-7, D-08); on revoke, write the
  random `wrappedFileKey` the client sends.
- `worker/modules/vault.ts` — accept optional `clientId` validated with `idSchema` (P2-3, D-04); stop
  advertising `?category=` filtering (the parameter keeps working but is ignored during the transition).
- `worker/modules/files.ts` — accept optional `clientId` on `/files/init`; keep `mime_type` as supplied.
- `scripts/generate-seed.ts` — derive demo material with the `MV1` suite (Argon2id + HKDF, recovery codes,
  encrypted demo items, demo manifests) so `database/seed.sql` matches the code (D-13).
- `worker/__tests__/api.integration.test.ts` — fixtures switched to `MV1` plus the new assertions below.

APIs affected: `POST /auth/register`, `POST /auth/prelogin`, `POST /auth/recover`,
`POST /users/me/password`, `POST /shares`, `PATCH /shares/:id`, `POST /files/init`, `POST /vault/items`.
All additive.

Frontend changes: none yet.

Integration tests (extending the existing 39 API tests):

- Register with `MV1` material → `201`, and `vault` in the response carries the same `kdf` object.
- Register with `memoryKiB = 4096` → `422 VALIDATION_ERROR`; unknown algorithm → `422`.
- Recovery verifier semantics: the correct verifier succeeds; the exact string stored in
  `recovery_records.verifier_hash` does **not** (replay test).
- `PATCH /shares/:id` changing `permission` without `wrappedFileKey` → `422`; with one → `200` and the
  stored blob changes.
- Revoke → `wrapped_file_key` differs from the creation value and `GET /s/:token` returns
  `410 SHARE_REVOKED`.
- `clientId` is accepted and used as the primary key; malformed → `422`; duplicate → `409` (document the
  choice in the route comment).

Security tests specific to this phase:

- The D1 dump after `register` must not contain the demo password, the `authHash` preimage, the VEK or the
  recovery code (marker grep).
- The `recovery_records` row must not contain the verifier the client sent.

Exit criteria:

```
npm run build:api && npx vitest run worker/__tests__/api.integration.test.ts   # green
npm run db:schema                                                              # schema.sql regenerated
```

## 6. Phase 3 — real authentication and the unlock screen

Goal: the SPA talks to the Worker for real — register, login, unlock, lock, recover, logout.

Files to create:

- `src/services/api/auth.service.ts` — typed `prelogin`/`register`/`login`/`recover`/`logout`/`me` calls,
  mapping `ApiClientError` to user-facing messages.
- `src/app/auth-provider.tsx` — React context with `{user, quota, settings, sessionState}`. It **never**
  holds key material; it asks `src/crypto/session.ts`.
- `src/features/auth/UnlockDialog.tsx`, `RecoveryCodeDialog.tsx`, `RegisterFlow.tsx` — including the
  show-once recovery-code confirmation.
- `src/lib/api-token.ts` — in-memory bearer token (`let token: string | null`), with a comment forbidding
  persistence.

Files to modify:

- `src/app/router.tsx`, `src/app/providers.tsx` — gate `/app/*` behind `useAuth()`, add `/unlock`, keep the
  public routes working.
- `src/pages/auth/LoginPage.tsx`, `RegisterPage.tsx`, `ForgotPasswordPage.tsx` — wire to the crypto layer and
  the new service; remove the "demo" labels only once the calls are real.
- `src/components/layout/DemoAuthPage.tsx` — retained behind `VITE_AUTH_MODE=demo|api` (§15).
- `src/services/api/client.ts` — attach `Authorization: Bearer`, central `401` → lock and redirect, request
  timeout.

APIs affected: `POST /auth/prelogin|register|login|recover|logout`, `GET /users/me` (no shape change).

Database: none.

Unit tests (jsdom, mocked `fetch`):

- Login derives, calls, unwraps, and only then marks the session unlocked.
- A `401` from `login` shows the generic message and leaves nothing unlocked.
- A `200` whose `wrapped_key` does not decrypt shows the tamper message and creates no session.
- Auto-lock after the idle timeout hides the UI and zeroizes the session (spy on `session.lock`).
- The recovery flow rejects a mistyped code before any network call.

E2E (Playwright, D-12):

- Register → the recovery code is shown once → reload → it is not retrievable.
- A second browser context logs in with only the Master Password.
- Recovery: the old password fails afterwards, the old code fails, the new code works, and the first
  context is logged out.

Security tests:

- The token is never written to `localStorage`/`sessionStorage`/`IndexedDB` (assert storage is empty after
  login).
- No key material appears in `console.*` during any flow (capture console output in the E2E run).
- Parameters below the floor (mocked `m=8192` response) produce a hard error, not a weaker vault.

Exit criteria:

```
npm run lint && npm run build && npm test   # green, including the new unit tests
npx playwright test                         # auth + recovery flows green
```

## 7. Phase 4 — encrypted files end to end

Goal: upload, list, download and delete files whose bytes and names never reach the server in the clear.

Files to create:

- `src/crypto/file.ts` — manifest `seal/open`, `encryptFileStream(file, fdk, aad)`,
  `decryptStream(response.body, fdk, manifest)`.
- `src/services/api/files.service.ts` — `init`, `upload` (streamed `PUT` with `duplex: 'half'` and a
  `Blob` fallback), `list`, `get`, `download`, `patch`, `remove`, with quota errors mapped to messages.

Files to modify:

- `src/features/files/FilesPage.tsx` and helpers — replace the mock service with the real one; show the
  decrypted name, size and MIME; keep the existing UI conventions.
- `src/services/mock/files.service.ts` — kept for `VITE_AUTH_MODE=demo`; no longer the default.
- `src/features/dashboard/OverviewPage.tsx` — quota and recent files from `GET /files` + `GET /users/me`.

APIs affected: `POST /files/init`, `PUT /files/:id/content`, `GET /files`, `GET /files/:id`,
`GET /files/:id/download`, `PATCH /files/:id`, `DELETE /files/:id` (unchanged shapes; `clientId` added).

Database: none beyond Phase 2 (manifest lives in `name_cipher`).

Unit tests:

- Manifest round trip; wrong VEK or wrong `fileId` fails; MIME and name survive.
- Chunk round trip at 0, 1, 1000, 4 MiB−1, 4 MiB, 4 MiB+1, 12 MiB (synthetic buffers, not real files).
- Tamper matrix: flip a byte in the nonce, the ciphertext and the tag of chunk `k` → all fail; swap chunks
  `0` and `1` → fail; drop the last chunk → fail; append an extra chunk → fail.
- `fileSalt` reuse across versions fails (rollback test).
- Encrypting the same plaintext twice produces different ciphertexts (nonce freshness sanity).

Integration tests (extend `worker/__tests__/api.integration.test.ts`):

- `init` → `PUT` → `GET /files` returns an opaque `name_cipher`; `GET /files/:id/download` returns bytes
  whose length equals the reserved size.
- Quota accounting matches ciphertext bytes; a failed `PUT` releases the reservation (existing regression
  tests keep passing).
- A `PUT` larger than the reserved size is rejected and the object is rolled back (existing behaviour,
  re-asserted with encrypted payloads).

Security tests:

- **The marker test**: upload a buffer containing `MYVAULT-PLAINTEXT-MARKER-<uuid>`; assert the string is
  absent from the R2 object, the D1 row, and the audit log metadata.
- The ciphertext length overhead equals `28 × ceil(size / 4 MiB)` exactly.
- Downloading with a different user's VEK fails to decrypt (cross-account test).

Exit criteria:

```
npx vitest run src/crypto worker/__tests__/api.integration.test.ts   # green
npx playwright test                                                  # upload + download round trip
```

## 8. Phase 5 — vault items, TOTP, client-side search

Goal: passwords, notes, authenticator entries and QR history are encrypted payloads; search and filtering
move to the client.

Files to create:

- `src/crypto/items.ts` — per-type payload schemas (Zod, mirrored client-side), encode/decode, AAD binding
  (`itemId`, `itemType`).
- `src/crypto/totp.ts` — RFC 6238 over `crypto.subtle` HMAC (SHA-1/256/512), Base32 decode, drift handling.
- `src/services/api/vault.service.ts` — items CRUD + QR history.
- `src/features/passwords/PasswordsPage.tsx` wiring, `src/features/authenticator/AuthenticatorPage.tsx`
  wiring, `src/hooks/useVaultSearch.ts`.

Files to modify:

- `src/services/mock/passwords.service.ts`, `authenticator.service.ts`, `qr.service.ts` — kept for demo
  mode only.
- `src/features/qr/QrPage.tsx` — history opt-in (default off) and encrypted writes only.
- `src/hooks/useLanguage.tsx` — no change; UI copy for "encrypted" claims added only where true.

APIs affected: `GET/POST/PATCH/DELETE /vault/items`, `GET/POST/DELETE /vault/qr-history` (unchanged).

Database: none (`category` stays a legacy column, no longer filtered server-side).

Unit tests:

- Each item type round trips; wrong `itemType` in the AAD fails; a payload from another row fails.
- TOTP: RFC 6238 test vectors for SHA-1/256/512 at fixed timestamps; ±1 step tolerance; Base32 aliases.
- Search: a client-side filter over decrypted titles matches case-insensitively without a network call.

Integration tests:

- Create an item with a marker in the title → `GET /vault/items` returns ciphertext without the marker.
- `?type=totp` still filters (plaintext column) while `?category=` no longer affects results.
- Updating an item rewrites the payload; `key_version` is preserved unless a rotation is in progress.

Security tests:

- Marker grep over the D1 dump for item titles, usernames, passwords, TOTP secrets and QR payloads.
- TOTP codes are generated locally: assert no request is made when a code is displayed (network spy).
- The QR history endpoint is never called when the opt-in is off.

Exit criteria:

```
npm run lint && npm test && npm run build
npx playwright test    # create password + TOTP item, reload, still decrypts
```

## 9. Phase 6 — sharing

Goal: link and password shares that a recipient can open without the Worker ever holding a usable key.

Files to create:

- `src/crypto/share.ts` — share manifest seal/open, SK generation, password KDF, fragment encode/decode,
  permission-bound AAD.
- `src/services/api/shares.service.ts` — create/list/patch/delete, public resolve, content fetch.
- `src/pages/SharePage.tsx` (route `/s/:token`) — standalone layout, fragment handling, password prompt,
  preview via a sandboxed `blob:` iframe, download for `download` permission.
- `public/_headers` — `Referrer-Policy`, `X-Robots-Tag`, CSP for the static host.

Files to modify:

- `index.html` — `<meta name="referrer" content="no-referrer">`, `<meta name="robots" content="noindex">`
  only on the share shell (a separate entry point or a runtime injection in `SharePage`).
- `worker/modules/shares.ts` — add `GET /s/:token/content` (preview stream that also claims an access slot)
  and keep `/download` gated on `permission === 'download'`.
- `worker/app.ts` — `Referrer-Policy`/`X-Robots-Tag` for `/s/*`, `Cache-Control: no-store` for the share
  shell.
- `src/features/shares/SharesPage.tsx` — real creation flow, including the "the link is the key" warning,
  passphrase generation, expiry and access limits.
- `src/app/router.tsx` — mount `/s/:token` outside the app shell.

APIs affected: `POST /shares`, `GET /shares`, `PATCH /shares/:id`, `DELETE /shares/:id`,
`GET /s/:token`, **new** `GET /s/:token/content`, `GET /s/:token/download`.

Database: none beyond Phase 2.

Unit tests:

- Share manifest and FDK wrap round trip; wrong SK fails; `permission` change invalidates the old blobs.
- Fragment encode/decode round trip; a malformed fragment is rejected without crashing.
- Password KDF is Argon2id with the recorded parameters and produces the same SK for the same password+salt.

Integration tests:

- Create a share → `GET /s/:token` returns the manifest and `wrappedFileKey`, never the FDK or the name.
- Password share: wrong password cannot unwrap (client-side assertion in the E2E test); server never sees
  the password.
- Access cap: the `N+1`th content fetch returns `410 SHARE_EXHAUSTED`; expiry returns `410 SHARE_EXPIRED`;
  revoke returns `410 SHARE_REVOKED`; owner suspension returns `410`.
- `view` share: `/download` returns `403`, `/content` works.

Security tests:

- The link key never appears in any request: assert the recorded request URLs/bodies during an E2E share
  open contain no `k=` value.
- `Referer` leakage: from the share page, click an outbound link in a test harness and assert no
  `Referer` header is sent (Playwright route interception).
- The share page renders no third-party scripts (CSP violation listener reports zero).
- Revoke → `wrapped_file_key` in D1 is random; a `PATCH` restore without new key material → `422`.

Exit criteria:

```
npm test && npx playwright test   # share creation, open, password, expiry, revoke, content route
```

## 10. Phase 7 — rotation, audit hardening, and the claim

Goal: the remaining lifecycle transitions exist, and the repository can honestly say "client-side
encryption implemented".

Files to create:

- `database/migrations/0005_vault_keys.sql` — the key ring (`vault_keys`) described in
  `docs/KEY_LIFECYCLE.md` §11.
- `src/crypto/rotation.ts` — VEK rotation, FDK re-wrap, payload re-encryption, resumable progress.
- `worker/modules/account.ts` additions — `POST /users/me/recovery` (recovery-code rotation).
- `scripts/bundle-hash.ts` — emits SHA-256 of the built assets for publication (`docs/THREAT_MODEL.md`
  R-01 mitigation).
- `.github/workflows/ci.yml` (or the equivalent runner config) — lint, typecheck, unit, API integration,
  Playwright, marker scans.

Files to modify:

- `src/crypto/session.ts` — detect `key_version` mismatches on unlock and offer rotation.
- `worker/modules/vault.ts` / `files.ts` — honour `key_version` on writes.
- `README.md`, `docs/PRODUCTION_READINESS.md` — update claims **only** after the exit criteria pass.
- `AI_RULES.md` — the current rules still say "do not add backend code" and "do not store real passwords or
  TOTP secrets"; with E2EE the second becomes "never store plaintext secrets, and never claim a demo is a
  product". Update it in the same change so the rules stop contradicting the code.

APIs affected: `POST /users/me/recovery` (new), `GET /users/me` (adds `keyVersion`).

Database: `0005_vault_keys.sql`; `vaults.wrapped_key` becomes the "current" pointer while `vault_keys`
holds history.

Unit tests:

- Rotation re-wraps FDKs without touching bodies (assert the R2 object bytes are unchanged).
- A half-rotated vault (some rows at `kv=1`, some at `kv=2`) unlocks and reads correctly.
- An old key is never retired while a row still references it.
- Resuming an interrupted rotation is idempotent.

Integration tests:

- Rotate on a vault with 3 files and 5 items → all rows readable, `key_version` monotonic, audit row
  written, old wrapped key retained until no references remain.
- Recovery-code rotation invalidates the previous code.

Security tests:

- Post-rotation marker grep still clean.
- The old VEK cannot decrypt new rows (negative test).
- Bundle-hash publication matches the deployed asset hashes.

Exit criteria (this is the "claim" gate):

```
npm run lint && npm run build:api && npm test && npm run build
npx playwright test
grep -ri "PLAINTEXT-MARKER" dist/ || echo "clean"
```

## 11. Migration inventory (draft SQL)

`0004_e2ee.sql` — additive where possible, rebuild only where a CHECK must change.

```sql
-- 1) KDF v2 descriptors. v2 columns are authoritative when kdf_v2 IS NOT NULL;
--    kdf_algorithm/kdf_iterations stay readable for legacy rows.
ALTER TABLE vaults ADD COLUMN kdf_v2 TEXT;
ALTER TABLE vaults ADD COLUMN kdf_memory_kib INTEGER;
ALTER TABLE vaults ADD COLUMN kdf_parallelism INTEGER;
ALTER TABLE vaults ADD COLUMN kdf_version INTEGER;

ALTER TABLE recovery_records ADD COLUMN kdf_v2 TEXT;
ALTER TABLE recovery_records ADD COLUMN kdf_memory_kib INTEGER;
ALTER TABLE recovery_records ADD COLUMN kdf_parallelism INTEGER;

-- 2) shares: password-protected links need their own Argon2 parameters.
ALTER TABLE shares ADD COLUMN kdf_v2 TEXT;
ALTER TABLE shares ADD COLUMN kdf_memory_kib INTEGER;
ALTER TABLE shares ADD COLUMN kdf_parallelism INTEGER;
```

Why `vaults` and `recovery_records` are **rebuilt** while `shares` is only altered:

- `vaults.kdf_algorithm` has `CHECK (kdf_algorithm = 'PBKDF2-SHA256')` and
  `recovery_records.kdf_iterations` has `CHECK (kdf_iterations BETWEEN 100000 AND 2000000)`. SQLite cannot
  relax a CHECK with `ALTER TABLE`, so a rebuild is required. Neither table has children (no FK references
  them), so the 12-step rebuild is safe:
  `CREATE TABLE vaults_new (…); INSERT INTO vaults_new SELECT …; DROP TABLE vaults; ALTER TABLE vaults_new
  RENAME TO vaults;` plus index recreation for `recovery_records`.
- `shares` **has** a child (`share_access_logs.share_id REFERENCES shares(id) ON DELETE CASCADE`). Dropping
  it would cascade-delete the access log, so `shares` gets additive columns only and no CHECK change. Its
  `kdf_iterations` column has no CHECK, so Argon2 parameters can live alongside it.

`database/schema.sql` is generated by `npm run db:schema`; never hand-edit it, or the test fixture and the
migrations drift.

## 12. API contract delta (all additive)

| Endpoint | Change |
| --- | --- |
| `POST /auth/prelogin` | `vault.kdf` object added (algorithm, memory, iterations, parallelism, salts, version); `recovery.kdf` added (salt + params only — no key material) |
| `POST /auth/register` | accepts `vault.kdf` and `recovery.kdf` (legacy flat fields still accepted); validates parameter floors |
| `POST /auth/recover` | accepts `recovery.kdf`; verifier compared against `SHA-256(verifier)` |
| `POST /users/me/password` | accepts `vault.kdf` + `recovery.kdf` |
| `POST /users/me/recovery` | **new** — rotate the recovery code |
| `GET /users/me` | adds `keyVersion` |
| `POST /files/init` | accepts `clientId`; `mimeType` from the client is stored verbatim |
| `POST /vault/items` | accepts `clientId` |
| `PATCH /shares/:id` | accepts `wrappedFileKey`; required when `permission` changes or a revoke is undone |
| `GET /s/:token/content` | **new** — preview stream, claims an access slot, `Content-Type: application/octet-stream` |
| Headers | `Referrer-Policy: no-referrer` on `/api/*` and `/s/*`; `X-Robots-Tag` and `Cache-Control: no-store` on `/s/*` |

Everything else keeps its current shape, which is what lets the mock UI keep working during phases 0–2.

## 13. Test strategy

Four layers, each with an owner and a run command.

### 13.1 Known-answer tests (KAT)

Purpose: prove the primitives are used exactly as documented, and that a dependency upgrade cannot silently
change behaviour.

| Primitive | Vector source | Notes |
| --- | --- | --- |
| Argon2id | `phc-winner-argon2` reference vectors (no secret/AD) | `hash-wasm` has no AD parameter (`docs/E2EE_ARCHITECTURE.md` §2), so RFC 9106's AD vectors cannot be used; the reference vectors plus a locally pinned `MV1` profile vector cover it |
| HKDF-SHA256 | RFC 5869 test cases 1–3 | Also assert `info` separation: changing `info` changes the output |
| AES-256-GCM | NIST SP 800-38D / GCM specification vectors | Assert WebCrypto appends a 16-byte tag and that the tag is verified |
| TOTP | RFC 6238 Appendix B | Fixed timestamps, SHA-1/256/512 |
| Crockford Base32 | Round trip + checksum + alias table | Property test over mutations |

Vectors are recorded **in the test files**, never in prose documents, so a failing test is unambiguous.

### 13.2 Property and fuzz tests

- Round trip: arbitrary keys/nonces/plaintexts (bounded sizes) encrypt then decrypt to the original.
- Failure matrix: for a small ciphertext, flip each byte in turn and assert every mutation fails to
  decrypt; same for nonce and tag separately.
- AAD matrix: correct AAD succeeds; every single-character change fails.
- Layout tests: chunk count/boundaries at `0, 1, chunk−1, chunk, chunk+1, 3·chunk`; overhead is exactly
  `28 B` per chunk.

### 13.3 Integration tests (Worker)

Existing suite: `worker/__tests__/api.integration.test.ts` (39 API tests) against real SQLite plus an
in-memory R2 shim. New assertions are listed per phase; the invariant they protect is always "the Worker
stores and returns opaque material and metadata only".

The **marker technique** is the backbone: every test that claims "the server cannot read this" uploads a
unique string, then scans the D1 dump, the R2 object and the audit log metadata for it.

### 13.4 End-to-end tests (browser)

`@playwright/test` (D-12) against `wrangler dev` + `vite preview`, real WebCrypto and real `hash-wasm`:

| Scenario | Asserts |
| --- | --- |
| Register → recovery code shown once | The code cannot be retrieved later; storage is empty |
| Upload → download | Bytes match; no plaintext in the network payload |
| Second device login | Only the Master Password is needed |
| Recovery | Old password and old code fail; data intact; other sessions revoked |
| Share (link and password) | Recipient decrypts; the key never appears in a request; no `Referer` |
| Lock/auto-lock | UI hides and the session is zeroized |
| Rotation (Phase 7) | Data readable before and after; `key_version` incremented |

### 13.5 Regression gates for every phase

```
npm run lint          # 0 warnings
npm run build:api     # tsc over worker/
npm test              # vitest: unit + API integration + frontend
npm run build         # tsc -b && vite build
npx playwright test   # from Phase 3 onwards
```

## 14. Review checklist (applies to every PR in this workstream)

- [ ] No new runtime dependency; any new dev dependency is approved under D-12 and pinned.
- [ ] All new crypto lives in `src/crypto/` and uses only WebCrypto plus `hash-wasm`.
- [ ] Every `subtle.encrypt` call passes a non-empty AAD from `suite.ts`; no literal AAD strings elsewhere.
- [ ] No nonce reuse: no constant IVs, no counters starting at zero across sessions.
- [ ] No key material in `console`, React state, URLs, storage, error messages or analytics.
- [ ] Decryption errors are generic (no oracle) and never reveal whether the key or the data was wrong.
- [ ] Unknown suite/KDF versions and parameters below the floor fail closed with a clear user message.
- [ ] Any new endpoint returning ciphertext is covered by a marker test.
- [ ] Any behaviour change to `PATCH /shares/:id` or the share routes is reflected in
      `docs/SECURITY_FIXES.md` and the integration suite.
- [ ] Docs updated in the same commit: `E2EE_ARCHITECTURE`, `THREAT_MODEL`, `KEY_LIFECYCLE`,
      `E2EE_IMPLEMENTATION_PLAN`, plus `README.md` claims if the phase changes them.

## 15. Rollout, flags and rollback

- `VITE_AUTH_MODE=demo|api` selects mock versus real services. The default stays `demo` until Phase 3 lands,
  then flips to `api` with `demo` retained for the public preview build.
- No feature flag is needed for the crypto layer itself: it is either wired into a route or it is not.
- Rollback for phases 0–2 is a code revert, keeping the additive migration. Additive columns and a rebuilt
  table with identical data remain compatible with the previous code, which simply ignores the new columns.
  The `0004` rebuild must be rehearsed by applying it to a copy of a `0003` database before merging.
- Rollback for phases 3–6 is flipping `VITE_AUTH_MODE=demo`. Data written by the real client is not readable
  by the demo, which is acceptable because the demo never touches the API.
- No phase requires a deploy; nothing in this plan touches `wrangler.jsonc` or any Cloudflare resource.

## 16. Effort and sequencing

| Phase | Rough size | Can be parallelised with | Main risk |
| --- | --- | --- | --- |
| 0 | Small (2–3 days) | — | Sourcing Argon2id vectors that avoid the unsupported AD parameter |
| 1 | Small (3–4 days) | Phase 2 design review | Recovery-code format bikeshedding — settle it in D-09 |
| 2 | Medium (4–6 days) | Phase 0/1 | The `vaults` rebuild must be rehearsed on real SQLite |
| 3 | Medium (5–8 days) | Phase 4 crypto (`file.ts`) | Playwright availability (D-12) |
| 4 | Large (8–12 days) | Phase 5 crypto | Streaming upload support in the target browsers |
| 5 | Medium (5–7 days) | Phase 6 crypto (`share.ts`) | TOTP vector correctness; search UX on large vaults |
| 6 | Large (8–12 days) | — | Public share route plus CSP/referrer headers on the static host |
| 7 | Medium (5–8 days) | Documentation | Rotation resumability edge cases |

Total: roughly 6–8 weeks for one experienced engineer, or 3–4 calendar weeks for two engineers splitting
frontend and backend after Phases 0–1 land.

## 17. What the owner must decide before Phase 0 starts

Blocking decisions (`docs/E2EE_ARCHITECTURE.md` §10): **D-01** (KDF shape), **D-02** (Argon2id cost
profile), **D-07** (sharing model), **D-12** (Playwright). Everything else has a recommended default and
can be confirmed as the phase that needs it begins.

If D-01 or D-02 change after any real account exists, every vault would need a KDF migration plus a
re-wrap, so they are the two that must be settled first.

## 18. Definition of done for the whole workstream

1. Phases 0–7 merged, every exit criterion green in CI, and the evidence pasted into
   `docs/PRODUCTION_READINESS.md` §8.
2. `docs/THREAT_MODEL.md` §6 re-scored with implementation evidence; R-10 moves to "Mitigated".
3. `README.md`, `docs/ARCHITECTURE.md` (which still describes the abandoned Node/Fastify plan and says the
   app is mock-only) and `AI_RULES.md` updated so no document contradicts the code.
4. `docs/SECURITY_FIXES.md` gains an E2EE section with file-level changes.
5. The §14 checklist signed off on the final PR by someone who did not write the code.
6. `npm run deploy` still does not seed, and no Cloudflare resource was created or modified by this
   workstream.

## 19. Status board (update as phases land)

| Phase | Status | Evidence |
| --- | --- | --- |
| 0 Crypto core | Not started | — |
| 1 Key hierarchy | Not started | — |
| 2 Schema + API contract | Not started | — |
| 3 Auth + unlock UI | Not started | — |
| 4 Encrypted files | Not started | — |
| 5 Items, TOTP, search | Not started | — |
| 6 Sharing | Not started | — |
| 7 Rotation + audit | Not started | — |

Keep this table honest. A phase marked "done" without a command output behind it is a defect in the
document, not an optimistic status.
