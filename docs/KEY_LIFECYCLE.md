# MyVault — Key Lifecycle

Status: **design proposal for `MV1`, not implemented.** Date: 2026-05-12
Companion documents: `docs/E2EE_ARCHITECTURE.md` (key hierarchy, formats), `docs/THREAT_MODEL.md`
(failure modes), `docs/E2EE_IMPLEMENTATION_PLAN.md` (phases and tests)

Every transition below names the key material involved, the API calls, the database writes, and the
invariants that must still hold afterwards. If a transition is not on this page, it is not designed yet.

## 1. Lifecycle overview

| # | Transition | Master Password | Recovery code | VEK | Data re-encrypted? | Sessions |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Registration | created | created and shown once | created | n/a | 1 new session |
| 2 | First vault use | — | — | used | no | — |
| 3 | Login on a new device | entered | — | unwrapped | no | 1 new session |
| 4 | Unlock / lock (same session) | re-entered on unlock | — | re-unwrapped | no | unchanged |
| 5 | Password change | changed | **reissued** | re-wrapped, same key | no | others revoked |
| 6 | Recovery | reset | consumed → reissued | recovered from the recovery wrap | no | all revoked |
| 7 | Device revocation | — | — | untouched | no | revoked per device |
| 8 | Session expiration | — | — | evicted from memory | no | expired |
| 9 | Account deletion | destroyed with the account | destroyed | destroyed | data deleted | all revoked |
| 10 | VEK rotation | — | **reissued** (new wrap) | replaced, `keyVersion + 1` | FDKs re-wrapped, payloads re-encrypted lazily, **bodies untouched** | unchanged |
| 11 | Recovery-code rotation | — | replaced | re-wrapped | no | unchanged |
| 12 | Crypto-suite upgrade | — | — | possibly re-wrapped | per upgrade | — |

The important structural fact: **the VEK is the centre of gravity**. Password changes, recovery and
recovery-code rotation only re-wrap it. Only a VEK rotation (10) changes the encryption key, and even then
file *bodies* do not move because they are encrypted under per-file keys that get re-wrapped.

## 2. Initial account registration

Trigger: `POST /api/v1/auth/register` (client-side work happens first, then one request).

Client steps:

1. Validate the Master Password (≥ 10 characters, strength meter, breach check). The password never
   leaves memory.
2. `saltAuth = random(16)`, `saltKek = random(16)`; `MK = Argon2id(NFKC(password), saltAuth, m, t, p)`.
3. `authHash = HKDF(MK, "myvault:auth:v1")`; `KEK = HKDF(MK, "myvault:kek:v1")`.
4. `VEK = random(32)`; `wrapped_key = AES-GCM(KEK, AAD="myvault:vek:v1|saltKek|1", VEK)`.
5. `code = random160 → Crockford Base32 + checksum`; `RK = Argon2id(code, recoverySalt)`;
   `wrapped_key_r = AES-GCM(RK, AAD="myvault:rek:v1|recoverySalt|1", VEK)`;
   `verifier = HKDF(RK, "myvault:recovery-verifier:v1")`.
6. Send `{email, displayName, authHash, vault:{kdf params, saltAuth, saltKek, wrappedKey},
   recovery:{kdfSalt, kdf params, wrappedKey, verifier}, device}`.
7. On `201`: keep `MK`/`KEK`/`VEK` in memory, **show the recovery code once** with a confirmation step,
   then zeroize `MK` (only `KEK`/`VEK` are needed afterwards) and start the session.

Server steps (`worker/modules/auth.ts`, mostly unchanged):

- `users.password_hash = Argon2id(authHash)` with a server-side salt (Argon2 params from env).
- `recovery_records.verifier_hash = SHA-256(verifier)` — **new** (D-09); the raw verifier must never be
  stored.
- Inserts `vaults`, `recovery_records`, `subscriptions`, `user_quotas`, `user_settings`, `devices`, and the
  audit row in one `DB.batch()`, exactly as today.
- Validates the KDF parameters server-side: `algorithm ∈ {ARGON2ID, PBKDF2-SHA256}`,
  `memory_kib ≥ 32768`, `t ∈ [3, 10]`, `p ∈ [1, 4]`, salts 16–64 base64 chars. Anything else is
  `422 VALIDATION_ERROR`.

Post-conditions:

- The server holds no value from which the VEK can be derived (verify with the marker test in
  `docs/THREAT_MODEL.md` §8).
- The user has been shown exactly one recovery code and confirmed it.

Failure handling: if the client cannot complete the recovery-code confirmation (tab closed, crash), the
account exists but the code was never seen. The unlock screen offers "regenerate recovery code", which
is really "authenticate, unwrap the VEK, issue a new code and recovery record" — the same code path as
transition 11.

## 3. First vault initialization

Trigger: first successful unlock on a fresh vault (no items, no files).

1. Unlock as in §4 to obtain the VEK in memory.
2. Create the default folder set by encrypting folder names under the VEK
   (`myvault:folder:v1|uid|folderId|kv`).
3. Nothing else is written. There is no server-side "vault created" flag: an empty vault and an
   uninitialized vault are the same state.

Post-condition: the vault is usable; the VEK is unchanged from registration.

## 4. Login on a new device

Trigger: `POST /api/v1/auth/prelogin` → `POST /api/v1/auth/login`.

1. `prelogin` returns the vault material: KDF algorithm, memory/iterations/parallelism, `saltAuth`,
   `saltKek`, `wrappedKey`, `keyVersion`. (Currently it returns `vault: null` for unknown or inactive
   accounts — that behaviour stays.)
2. Client validates the returned parameters against its floor (`m ≥ 32768`, `t ≥ 3`, known suite). A
   weaker profile is refused with an explicit error rather than silently accepted.
3. `MK`, `authHash`, `KEK` are derived exactly as at registration; `login` sends only `authHash` plus the
   device descriptor.
4. On `200`, the client unwraps `wrappedKey` with `KEK`. **Unwrapping is the real authentication check**:
   a wrong password yields either a `401` or an AEAD failure, and both are shown as "email or master
   password is incorrect" (no oracle).
5. Only after the unwrap succeeds does the client mark the session unlocked and mount the vault UI.

Post-conditions:

- The new device is registered as a `devices` row (already implemented, `trust_level = 'trusted'` for the
  first device, `untrusted` otherwise).
- No key material is transferred between devices. Nothing is stored locally.

Failure handling:

- `401` → generic message, attempt counter in the Worker already handles lockout.
- `wrappedKey` fails to decrypt with a *correct* password → the row was tampered with or the KDF
  parameters changed underneath. The client shows "your vault could not be unlocked; do not continue" and
  logs a client-side diagnostic without key material. This is the tamper-detection path from
  `docs/THREAT_MODEL.md` §5.7.

## 5. Unlock, lock, and session lifetime

| Event | Effect on keys | Effect on the session |
| --- | --- | --- |
| Successful login | KEK + VEK in memory; MK zeroized | Bearer token stored in memory only (never `localStorage`) |
| Manual lock | VEK, KEK, FDK cache zeroized | Token kept, UI gated behind the unlock prompt |
| Idle `autoLockSeconds` | same | same |
| `visibilitychange` to hidden (configurable) | same | same |
| Unlock prompt | password → `MK` → `KEK` → `VEK`; MK zeroized again | token reused |
| `401` from any call | all key material zeroized | token discarded, redirect to login |
| Logout (`POST /auth/logout`) | all key material zeroized | server revokes the session |

Auto-lock defaults to 300 s (`user_settings.auto_lock_seconds`), which is already enforced server-side as
a *preference*; the client is the only place it can actually be enforced, so Phase 3 must implement it.

## 6. Password change

Trigger: `POST /api/v1/users/me/password` (existing endpoint, `changePasswordSchema`).

Preconditions: the vault is unlocked **and** the user re-enters the current Master Password, because the
request needs `currentAuthHash` (already required by the schema).

Client steps:

1. Derive `currentAuthHash` from the entered password and the *current* salts; it must equal the value
   used at login (otherwise the server returns `401`).
2. Fresh `saltAuth'`, `saltKek'`; `MK'`, `authHash'`, `KEK'` from the new password.
3. `wrapped_key' = AES-GCM(KEK', AAD="myvault:vek:v1|saltKek'|kv", VEK)` — **the same VEK**, re-wrapped.
4. New recovery code (recommended, and required by the current API shape): `RK'`, `wrapped_key_r'`,
   `verifier'`.
5. `POST {currentAuthHash, authHash', vault, recovery}`.

Server steps: verify `currentAuthHash`, replace `users.password_hash`, the `vaults` KDF fields and
`wrapped_key`, insert a new `recovery_records` row (mark the previous one `revoked_at`), revoke all other
sessions, write `auth.password_change` to the audit log.

Post-conditions:

- **No ciphertext is rewritten.** Items, files, names and shares keep decrypting because the VEK did not
  change.
- The old password no longer derives a KEK that unwraps anything.
- The old recovery code stops working; the new one is shown once.

Edge cases:

- A password change while a *share* is live is safe: share keys never derive from the Master Password.
- If the user changes the password on device A while device B is unlocked, device B keeps working until
  its session is revoked (it is) and then must unlock with the new password.
- If the client crashes between step 3 and the request, nothing was written: the change is atomic from the
  user's perspective (one request).

## 7. Recovery

Trigger: `POST /api/v1/auth/recover` with `{email, recoveryVerifier, authHash, vault, recovery}`.

Client steps:

1. `prelogin` for the *recovery* parameters: `kdf_salt` and the KDF params from `recovery_records`
   (exposed through the `prelogin` response — see `docs/E2EE_IMPLEMENTATION_PLAN.md` §12).
2. Normalise the typed code (strip spaces/dashes, uppercase, Crockford aliases `I/L→1`, `O→0`), verify the
   checksum locally, then `RK = Argon2id(code, kdf_salt, kdf params)`.
3. `verifier = HKDF(RK, "myvault:recovery-verifier:v1")`; this is what the server will `SHA-256` and
   compare.
4. Unwrap `wrapped_key_r` → **VEK**. If this fails, the code is wrong (or the record is damaged); stop.
5. Ask for a new Master Password, derive `saltAuth'`, `saltKek'`, `authHash'`, `KEK'`, re-wrap the VEK, and
   generate a fresh recovery code and recovery record.
6. Send the recovery request containing the verifier and the new material.

Server steps: `SHA-256(verifier)` must match the live row; reject suspended/deleted accounts (already
implemented); apply all new material in one batch; stamp `used_at` on the consumed row and insert the new
one; revoke **all** sessions; audit `auth.recover`; (recommended, B-04) send a notification e-mail.

Post-conditions:

- Same VEK, so all data is readable again.
- The consumed recovery code is dead; the old password no longer unlocks.
- Every device must sign in again.
- The user has seen the new recovery code.

Replay resistance: because the stored value is `SHA-256(verifier)` and the verifier is derived from 160
bits of recovery entropy, a D1 dump does not let an attacker pass this check (D-09,
`docs/THREAT_MODEL.md` §5.9).

Abuse limits: `recover` stays behind the `auth` rate-limit bucket and Turnstile, and it is the noisiest
thing a user can do, so it must always produce an audit event and (recommended) an e-mail.

## 8. Device revocation

Trigger: `DELETE /api/v1/users/me/sessions/:id`, `DELETE /api/v1/users/me/devices/:id`, or admin
suspension.

Key effects: **none** — the VEK never leaves the browser, so there is nothing to revoke server-side beyond
the session token.

What revocation actually achieves:

- The device's bearer token stops working, so it cannot fetch new or existing ciphertext.
- Whatever the device already decrypted stays decrypted on that device. Revocation cannot reach into a
  device; only a VEK rotation (10) makes already-copied ciphertext useless.
- Attackers who already hold plaintext keep it. The UI must say so.

Post-condition: the revoked device is forced to `GET /prelogin` + `login` again, which requires the Master
Password.

## 9. Session expiration

`SESSION_TTL_SECONDS = 7 days`, `MAX_SESSION_TTL_SECONDS = 30 days` (`shared/constants.ts`).

- The server rejects an expired token with `401 UNAUTHORIZED`; `resolveSession` already does this.
- The client treats any `401` as "lock immediately": zeroize keys, drop the token, show the login screen.
- An expired session is *not* a key event: the VEK is unaffected, and re-unlocking requires the Master
  Password. There is no silent refresh that keeps keys resident.

## 10. Account deletion

Trigger: `DELETE /api/v1/users/me` (soft delete: `status = 'deleted'`) or an admin action.

1. Client: confirm with the Master Password (existing behaviour), then zeroize all key material after the
   server confirms.
2. Server: revoke all sessions, mark the user `deleted`, cascade-delete rows through the existing foreign
   keys (vaults, items, files, shares, devices, quotas, settings). R2 objects are removed by the existing
   cleanup path.
3. The VEK, KEK and recovery records are destroyed **server-side** as rows and **client-side** as memory.

Consequences worth documenting for support:

- The user cannot be "un-deleted" with data intact: the wrapped VEK is gone. Even a restored database
  backup from before the deletion holds only ciphertext plus a wrap the client cannot re-derive without the
  user's password.
- Audit rows survive by design (no FK, `actor_email` snapshot) — an existing privacy trade-off that E2EE
  does not change.
- A **hard** delete (purge) must also delete R2 objects; abandoned `pending` uploads are already garbage
  collected.

## 11. Vault key rotation (VEK)

When to rotate: suspicion of VEK compromise (memory dump from a compromised device, a debug log that should
never have existed), an owner-chosen interval, or before weakening a security setting.

Why rotation is cheap here: file bodies are encrypted under per-file keys (FDK), and each FDK is wrapped
under the VEK **inside that file's manifest**. Rotating the VEK therefore re-wraps small manifests instead
of re-uploading file bytes.

Procedure (key ring):

1. Add `vault_keys(id, user_id, key_version, wrapped_key, wrapped_key_iv, kdf_epoch, created_at,
   retired_at)` (migration `0005`).
2. Client: `VEK' = random(32)`, wrapped under the current KEK with `keyVersion + 1`; insert a new
   `vault_keys` row; move the previous wrap into `vault_keys` as retired but still readable.
3. Re-wrap: for every file, decrypt the manifest with the old VEK and re-encrypt it (same FDK) under `VEK'`;
   for every item, folder and QR row, decrypt and re-encrypt under `VEK'`. The work is proportional to the
   number of *rows*, not bytes.
4. Mark the old key retired. Once no row references `key_version − 1`, the old wrapped key is deleted.
5. Reissue the recovery record so the recovery wrap points at `VEK'` (new code, new row).
6. Audit `vault.key_rotate` with `{fromVersion, toVersion, items, files}`.

Interrupted rotations are recoverable: rows carry `key_version`, so a half-rotated vault is readable while
both keys exist in `vault_keys`. The client resumes on the next unlock and never deletes an old key while a
row still references it (`COUNT(*) WHERE key_version = ?` before retirement).

What rotation does **not** fix: ciphertext already copied by an attacker. Rotation protects future writes
and re-encrypted rows; anything already exfiltrated under the old VEK stays readable to whoever also has
that VEK.

## 12. Recovery-code rotation

Trigger: user-initiated "regenerate recovery code", automatically after a recovery (§7), or after a
password change (§6).

1. Unlock (or recover) to obtain the VEK.
2. `code' = random160`; `RK' = Argon2id(code', newSalt)`; re-wrap the VEK; compute `verifier'`.
3. `POST /api/v1/users/me/recovery` (new endpoint, `docs/E2EE_IMPLEMENTATION_PLAN.md` §12): insert a new
   `recovery_records` row and set `revoked_at` on the previous one.
4. Show `code'` once.

Old codes stop working immediately, because a revoked row is ignored by the recovery lookup.

## 13. Crypto-suite upgrade

When `MV1` is superseded by `MV2` (raised Argon2 parameters, a new AEAD):

- `vaults.kdf_*`, `recovery_records.kdf_*` and the per-record `v`/`suite` fields select the algorithm per
  record, so old data stays readable.
- The upgrade path is: unlock with the old suite → derive with the new suite → write new wrappings (vault
  key under a new KEK, recovery record, manifests on next write) → retire old material.
- A read path for the previous suite must stay in the client for at least one full rotation cycle.
  Removing it is a breaking change that needs an announcement, not a silent deploy.
- The client refuses unknown suite versions instead of guessing (fail closed).

## 14. Invariants (the tests that keep this document honest)

| # | Invariant | Checked by |
| --- | --- | --- |
| I-1 | The server never receives the Master Password, VEK, FDK, SK or recovery code | Marker grep over D1/R2 dumps plus captured request bodies in tests |
| I-2 | `authHash` cannot be turned into `KEK` | Unit test: HKDF outputs are independent, and no code path derives the KEK from `authHash` |
| I-3 | A password change never rewrites ciphertext | Test: an item encrypted before the change still decrypts after it |
| I-4 | A recovery restores the same VEK | Test: compare the unwrapped VEK before and after recovery |
| I-5 | A used or revoked recovery code is rejected | API test with `used_at`/`revoked_at` rows |
| I-6 | A revoked share cannot be resurrected | API test: key material destroyed, public route returns `410 SHARE_REVOKED` |
| I-7 | A wrong password fails closed (no plaintext, no partial state) | Unit + E2E tests |
| I-8 | `key_version` never decreases for a row | DB assertion inside the rotation test |
| I-9 | Losing both secrets means losing the data | Documented and enforced by the absence of any escrow path (code review) |
| I-10 | Locking zeroizes rather than hides | Unit test asserts buffers are zero-filled and handles dropped |

These invariants are the acceptance criteria for `docs/E2EE_IMPLEMENTATION_PLAN.md` Phases 1–7.

## 15. Offline runbook: what support may and may not say

| Situation | Correct answer |
| --- | --- |
| "I forgot my password but have my recovery code" | Guide them through the recovery flow; it works, and their data is intact. |
| "I forgot my password and lost my code" | Their data cannot be recovered by anyone, including us. Offer a new empty account. Do not promise escalation. |
| "I think someone had my session token" | Have them change the password (all sessions revoked) and review the audit log. Explain that the attacker saw ciphertext, not contents, but may have deleted or added files. |
| "I shared a file by mistake" | Revoke the share immediately; explain that anyone who already downloaded or previewed it keeps their copy. |
| "Can you restore a file I deleted?" | Only from backup if the object still exists; the ciphertext is useless without their key, which they hold. |
| "Is my data encrypted?" | Yes: encrypted in the browser before it reaches us, and we never hold the key. Then name the two limits: metadata is visible, and a compromised device or a malicious page we serve would defeat it. |
