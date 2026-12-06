# MyVault — Threat Model

Status: **design-time threat model for the E2EE implementation** (`MV1`). Date: 2026-05-12
Companion documents: `docs/E2EE_ARCHITECTURE.md`, `docs/KEY_LIFECYCLE.md`, `docs/E2EE_IMPLEMENTATION_PLAN.md`

This model describes the system **as designed**. It exists to stop us from printing claims we cannot
defend. Every residual risk below has an owner decision, a test, or an explicit "accepted" marker.

## 1. Method and scope

- Method: asset-based, adversary-capability driven (STRIDE-style prompts, applied to the data flows in
  `docs/E2EE_ARCHITECTURE.md` §3–§6). Each entry states the attacker's capability, what they gain, what
  they cannot gain, and what we do about it.
- In scope: the browser SPA, the Hono Worker, D1, R2, the share links, the recovery flow, the build and
  release pipeline.
- Out of scope: Cloudflare's internal control plane beyond "the operator can read D1/R2 and serve the
  Worker"; physical theft of an unlocked device; coercion of the user; cryptocurrency-grade adversaries.

## 2. Assets

| # | Asset | Confidentiality requirement | Integrity requirement |
| --- | --- | --- | --- |
| A-1 | File contents | Absolute — never readable by the service | Tamper-evident |
| A-2 | File and folder names, file MIME types | Absolute | Tamper-evident |
| A-3 | Password-vault items (titles, usernames, passwords, URLs, notes) | Absolute | Tamper-evident |
| A-4 | TOTP secrets | Absolute | Tamper-evident |
| A-5 | Vault Encryption Key (VEK), per-file keys (FDK) | Absolute | Tamper-evident |
| A-6 | Master Password, Master Key, KEK | Absolute | n/a |
| A-7 | Recovery code and the recovery-wrapped VEK | Absolute | Tamper-evident |
| A-8 | Share link key (SK) and share password | Absolute | Tamper-evident |
| A-9 | Session tokens | Must not be usable after revocation | Server-enforced |
| A-10 | Account identity, quotas, plan, audit trail | PII; minimum necessary | Server-enforced |
| A-11 | Availability of the user's data | — | Server-enforced + re-upload path |

Note what is *not* an asset: file sizes, item counts, timestamps, `item_type`, access logs. They are
treated as public-to-the-server by design (`docs/E2EE_ARCHITECTURE.md` §7). Pretending otherwise would
make this model dishonest.

## 3. Adversaries and trust boundaries

```
┌─────────────────────────────┐          ┌──────────────────────────────────────────┐
│ Browser (trusted for keys)  │  HTTPS   │ Cloudflare edge → Worker → D1 / R2       │
│  MK, KEK, VEK, FDK, SK      │ ───────► │  session, email, sizes, counts, hashes   │
│  plaintext in memory only   │          │  ciphertext, wrapped keys, salts, params │
└─────────────────────────────┘          └──────────────────────────────────────────┘
        ▲        ▲                                   ▲              ▲
        │        │                                   │              │
   XSS/extension  shoulder-surfing           operator / subpoena   DB or bucket leak
        │        │                                   │              │
   A-1..A-8 in the clear                     A-10 public-to-server  A-1..A-5 ciphertext only
```

| Adversary | Capability assumed |
| --- | --- |
| E-1 Network attacker | Full control of the wire (TLS-stripping, replay, reordering). TLS 1.2+ with HSTS on the host is assumed, so this reduces to "can break TLS". |
| E-2 Curious or coerced operator / subpoena | Can read D1 and R2, run SQL, change `vars`, and serve a modified Worker or SPA. |
| E-3 Database thief | Read-only copy of D1 (backups, Time Travel exports, an SQL injection elsewhere). |
| E-4 Object-store thief | Read-only copy of R2 objects. |
| E-5 Session thief | A live bearer token (malware on the device, a leaky log, a shared computer). |
| E-6 Device thief / compromised endpoint | Code execution on the user's device while the vault is unlocked, or an unlocked browser. |
| E-7 Malicious share recipient | Holds a valid share link and can modify requests, replay them, and script downloads. |
| E-8 Insufficiently random client | Broken CSPRNG, or a client with a hostile extension. |
| E-9 Abuse/DoS | Unauthenticated traffic aimed at `/auth/*`, `/s/*`, or a specific account. |

Trust boundaries and who sits on each side:

1. **Browser process** — inside. All plaintext, all keys.
2. **TLS edge / Worker / D1 / R2** — outside. Ciphertext, wrapped keys, salts, metadata.
3. **Third-party origins** — outside and, by policy, unused (`docs/E2EE_ARCHITECTURE.md` §6.7).
4. **Build pipeline and dependency tree** — outside until pinned and reviewed; a compromised dependency
   ships code that runs inside the browser boundary (E-2 via supply chain).

## 4. What the server can and cannot see

### 4.1 Visible (full table in `docs/E2EE_ARCHITECTURE.md` §7)

Account e-mail, display name, role, status; counts of users/files/folders/items/shares; ciphertext
lengths; `item_type`; `is_starred`; created/updated timestamps; share expiry, download counts, IP hashes
and user agents; session and device metadata; audit events.

### 4.2 Not visible

Master Password, MK, KEK, VEK, FDK, SK, recovery code, file contents, file and folder names, real MIME
types, item titles/usernames/passwords/URLs/notes, TOTP secrets, share passwords, share recipients.

Two honest caveats:

- **The `authHash` transits the server** at register/login/recover/change-password. It is not the
  password and cannot be turned into the KEK, but an attacker who can watch that traffic (E-2 serving a
  modified client, or E-5 with a keylogger) holds a value derived from the password and can mount an
  offline guessing campaign at Argon2id cost per guess (R-02).
- **Metadata is not protected at all.** A subpoena can establish "this account uploaded a 12 MB file on
  Tuesday and shared a link that was opened 3 times from one IP". That is a real disclosure and is
  accepted in order to keep the product simple (D-05).

## 5. Compromise scenarios

Each scenario answers four questions: what the attacker gains, what stays protected, what they can still
*break* (integrity/availability), and what we do about it. The distinction between "read" and "break" is
the one most product claims blur.

### 5.1 D1 is compromised (E-3)

Attacker has a full copy of the database.

| Gains | Stays protected | Can still break |
| --- | --- | --- |
| Every e-mail, display name, role, plan, quota, session and device record, share metadata, audit trail | File contents, names, MIME; item payloads; TOTP secrets; VEK; FDK; SK | Nothing directly — reads are the goal |

Specifically on key material, a D1 dump contains `vaults.wrapped_key`, `wrapped_key_iv`,
`kdf_salt_auth`, `kdf_salt_kek`, `kdf_memory_kib`, `kdf_iterations`, `users.password_hash`,
`recovery_records.*`, `shares.wrapped_file_key`, `shares.kdf_salt`, and the ciphertext columns. To reach
plaintext the attacker must:

1. Guess the Master Password, run the client Argon2id to get `MK`, HKDF to get `KEK`, and unwrap the VEK
   (`R-02`); **or**
2. Guess the recovery code (`R-03`, 160 bits — infeasible); **or**
3. Guess a share password and unwrap that one FDK (`R-05`, feasible for weak passwords).

Concrete gains that are worth stating: `users.password_hash` is `Argon2id_server(authHash)`, so even after
the client KDF is inverted the attacker must also invert the server Argon2id; and
`sessions.token_hash` is `SHA-256("<pepper>:token:<token>")`, so sessions cannot be replayed from a DB dump
(this is why `TOKEN_PEPPER` is a required secret — `docs/PRODUCTION_READINESS.md` §3).

**Accepted exposure:** the attacker learns who uses MyVault, how much they store, and when.

**Mitigations already in place or planned:** Argon2id on both sides, pepper-gated token hashing,
`verifier` stored as `SHA-256(verifier)` (D-09) so the recovery path is not replayable, per-share salts,
and the append-only audit trail.

### 5.2 R2 is compromised (E-4)

Attacker has every stored object.

| Gains | Stays protected | Can still break |
| --- | --- | --- |
| Ciphertext blobs and their exact sizes/number | File contents (AES-256-GCM under per-file FDKs the attacker does not have) | Can delete or replace objects (integrity/availability, see below) |

There is no plaintext header, filename, MIME or extension in the object: the key is `u/<uid>/<fileId>`
and the body is `nonce ‖ ciphertext ‖ tag` chunks. Guessing "is this a PDF" from a 4 MiB-aligned size is
the only signal available.

Because chunk AAD binds `fileId`, `fileSalt`, `index` and `count`, a replaced or reordered object fails to
decrypt loudly rather than yielding corrupted plaintext. A missing object surfaces as a download error,
not as a silent data loss.

**Accepted exposure:** object sizes and counts (`docs/E2EE_ARCHITECTURE.md` §7).

### 5.3 A session token is stolen (E-5)

Attacker has a live bearer token but no Master Password.

| Gains | Stays protected | Can still break |
| --- | --- | --- |
| Everything the API exposes to an authenticated user: lists, ciphertext, metadata, quotas, settings | All plaintext — the VEK exists only in the victim's browser session | Deleting files and items; creating junk uploads that consume the victim's quota; creating shares of files they cannot decrypt (the wrapped FDK they create is useless to them, but the link consumes a share slot and could confuse the victim); changing display name/e-mail; revoking sessions; deleting the account |

This is the scenario where the E2EE design changes the answer in the user's favour: an attacker with a
token holds a library of unreadable blobs. It is not a benign outcome, though — it is destructive — so the
mitigations are still real:

- Password change and account deletion are already gated on `currentAuthHash`, which the thief does not
  have (`worker/modules/account.ts` → `changePasswordSchema`).
- Sessions expire (`SESSION_TTL_SECONDS`, 7 days) and are revocable per device; suspension revokes all
  sessions in one batch (`PATCH /api/v1/admin/users/:id` with `status: "suspended"`).
- Every destructive action is audited, so the victim and staff can see what happened.
- The SPA should surface "new device signed in" and offer a one-click revoke (Phase 3 work item).

**Residual:** a stolen token can still delete data. Tamper-evidence protects against silent modification
but does not prevent deletion; only backups do (`docs/PRODUCTION_READINESS.md` §4, D1 Time Travel).

### 5.4 The device is compromised while unlocked (E-6)

Attacker has code execution in the browser context, or physical access to an unlocked session.

| Gains | Stays protected | Can still break |
| --- | --- | --- |
| Everything: Master Password if it was typed while the attacker was listening, VEK, plaintext, plaintext after the fact | Nothing at that moment | Everything |

This is a total compromise and no client-side design can prevent it. What the design *can* do is shrink
the window and the blast radius:

- Auto-lock (`auto_lock_seconds`, default 300 s) and lock on `visibilitychange`, so the VEK is not resident
  in memory for hours.
- Master Password re-prompt for sensitive operations (Phase 5/6 UX item).
- Keys are held in module-private buffers, never in React state, never in `localStorage`, so a passive DOM
  scraper or a React devtools session does not find them; only code execution does.
- Zeroization on lock reduces (does not eliminate) the time window for a memory dump.

**Explicit non-claim:** "keys are wiped from memory on lock" is best-effort. JavaScript engines may copy
buffers during GC, and browsers may swap or core-dump. This is documented rather than marketed.

### 5.5 The Master Password is lost, but the recovery key exists

| User experience | Stays protected | Operational notes |
| --- | --- | --- |
| Unlock is impossible with the password; the recovery flow with the printed code restores access; a **new** Master Password and a **new** recovery code are issued | Everything, because the VEK is unwrapped with the recovery key and re-wrapped under the new KEK | All other sessions are revoked, `recovery_records.used_at` is stamped, the old code stops working, and the audit trail records `auth.recover` |

What this flow deliberately does *not* do: it does not let the server reset the vault. There is no
"forgot password" that returns access to the *data* without the recovery key — only to the account, which
would be a fresh, empty vault (see 5.6).

### 5.6 Both the Master Password and the recovery key are lost

| Loss | Consequence |
| --- | --- |
| Data | **Unrecoverable.** The VEK is wrapped under two keys, both derived from secrets only the user holds. No operator, no D1 restore, no support ticket can produce it. |
| Account | Recoverable only as a *new, empty* account with the same e-mail. The old ciphertext stays undecryptable forever. |

This is the single most important product consequence of E2EE and must be stated in the UI before the
vault is created, not in a FAQ. It also has a support-process consequence: there is no "restore my files"
ticket that can be honoured, so support must not promise one.

UX requirements that follow from this section:

- The recovery code is shown once, with an explicit "I have written it down" confirmation and a copy
  button; it cannot be viewed again.
- A one-time nudge at first upload ("you have not confirmed your recovery code").
- An in-app "what happens if I lose both" explainer that says, in plain words, "your data is gone".

### 5.7 The operator is malicious (E-2)

The operator can read D1/R2 (5.1, 5.2) and can also serve a modified Worker or a modified SPA.

| Attack | Result | Mitigation |
| --- | --- | --- |
| Read stored data | Ciphertext only | E2EE |
| Modify the SPA to capture the Master Password or exfiltrate the VEK | Full compromise | **Not preventable by cryptography.** Mitigations: strict CSP, no third-party scripts, pinned lockfile, reviewed dependency set, published bundle hashes (Phase 7), and the option of a packaged client later. Named residual risk R-01. |
| Serve a modified Worker that swaps ciphertexts | Fails to decrypt (AAD binding) | Integrity from AAD (`docs/E2EE_ARCHITECTURE.md` §5.2) |
| Rewrite `permission` from `view` to `download` | Manifest and FDK fail to decrypt because `permission` is in the AAD | AAD binding + the `PATCH` re-wrap rule |
| Delete data | Succeeds | Backups, audit trail, exit plan |
| Return a *different user's* salts | Login fails (wrong KEK → unwrap failure) | The client verifies `wrapped_key` decrypts before accepting a session |

R-01 is the honest boundary of browser-delivered E2EE: a user who does not trust the operator is trusting
the delivered JavaScript. The correct product answer is transparency (reproducible builds, published
hashes), not a stronger cryptographic claim.

### 5.8 A share link leaks (E-7)

| Leak channel | Result | Mitigation |
| --- | --- | --- |
| Link pasted to an untrusted party | They can decrypt the file — that is the feature | Expiry, access caps, per-link revoke |
| Link with fragment captured from the address bar (screenshot, screen share) | Same as above | Fragment stripped after use (`history.replaceState`); UI warns that the link is the key |
| Link appears in a `Referer` header | The fragment never travels in `Referer`; the token alone is useless without the key | `Referrer-Policy: no-referrer` (`docs/E2EE_ARCHITECTURE.md` §6.5) |
| Link ends up in logs or analytics | Only the token, never the key | No third-party scripts; `no-store`, `noindex` |
| Recipient exceeds the access cap | Blocked server-side by the atomic claim | Existing implementation |
| Owner revokes, attacker restores the row in D1 | Fails: key material was destroyed on revoke | D-08 |
| Attacker brute-forces a password share | Feasible for weak passwords | Argon2id, generated passphrases, R-05 |

### 5.9 Additional scenarios worth naming

- **Replay of a recovery request from a D1 dump** — closed by storing `SHA-256(verifier)` instead of the
  verifier (D-09). Without that change this scenario allows account takeover for *future* data; past data
  stays protected because the attacker still cannot unwrap the old VEK.
- **Rollback of a file to an older version** — closed because `fileSalt` (carried in the authenticated
  manifest) is regenerated on every upload and is inside the chunk AAD.
- **Cross-account ciphertext swap** — closed because `uid` is in every AAD string.
- **Downgrade of the KDF parameters** — parameters come from the server, so a malicious server could hand
  out `m=8 KiB`. The client enforces a floor (`m ≥ 32768`, `t ≥ 3`) and refuses to unlock with weaker
  parameters than it supports, surfacing a warning instead of silently weakening the vault.
- **Downgrade of the crypto suite** — the suite version is stored with the record; unknown or lower
  versions are rejected rather than accepted for compatibility.

## 6. Residual risk register

Severity: C = critical, H = high, M = medium, L = low. "Status" is what is true today.

| ID | Risk | Sev | Status | Owner action |
| --- | --- | --- | --- | --- |
| R-01 | A malicious or compromised operator can serve JavaScript that captures the Master Password or the VEK. Browser-delivered E2EE cannot prevent this. | H | Accepted (inherent) | Publish bundle hashes (Phase 7); state the limit on the security page. |
| R-02 | Offline dictionary attack on the Master Password by anyone holding `authHash` + `wrapped_key` (D1 dump, or a compromised client). Argon2id makes each guess expensive; it cannot make a weak password safe. | H | Partially mitigated | Argon2id `m=64 MiB, t=3`. `MIN_MASTER_PASSWORD_LENGTH = 10` exists in `shared/constants.ts` but is **not enforced anywhere today** — Phase 1 must enforce it in the derivation path and Phase 3 in the register UI, with a strength meter and breach check. |
| R-03 | Recovery code loss → permanent data loss (5.6). | H | Accepted (design) | Explicit UI warnings; verified code-confirmation step. |
| R-04 | Metadata (sizes, counts, timestamps, item types, access patterns) is fully visible to the operator. | M | Accepted (D-05) | Documented on the privacy page; no padding implemented. |
| R-05 | Password-protected share passwords can be brute-forced offline by whoever holds `wrapped_file_key` + `kdf_salt`. | M | Partially mitigated | Argon2id for share passwords; generated passphrases; strength gate. |
| R-06 | No "remember this device": every new device requires the Master Password. Without WebAuthn PRF there is no safe way to cache the VEK. | M | Accepted (D-11) | Decide before launch whether to build PRF-based device unlock. |
| R-07 | No recipient-verified sharing (no PKI): anyone with the link decrypts, and there is no "this file is from Ada" proof. | M | Accepted (D-07) | Future X25519 workstream. |
| R-08 | XSS in the app defeats E2EE while the vault is unlocked. | H | Mitigated by construction | Strict CSP, no `dangerouslySetInnerHTML` on decrypted content, no third-party scripts, previews isolated in a sandboxed `iframe` over a `blob:` URL (Phase 6). |
| R-09 | A stolen session token enables destructive actions (delete, junk upload) even though it cannot decrypt. | M | Partially mitigated | Short TTL, device revoke, audit, new-device notice (Phase 3). |
| R-10 | Client bugs (nonce reuse, wrong AAD, missing chunk index) would silently weaken the design. | H | Mitigated by tests | KAT + property + tamper tests, cross-implementation tests, review checklist (`docs/E2EE_IMPLEMENTATION_PLAN.md` §13–§14). |
| R-11 | Dependency compromise (`hash-wasm`, future `@playwright/test`) executes inside the browser boundary. | M | Partially mitigated | Pinned lockfile, `npm audit` in CI, no new post-install scripts, review of any new dependency. |
| R-12 | Data loss on device failure before sync, or on R2 object deletion. | M | Out of cryptographic scope | D1 Time Travel + R2 lifecycle; documented backup drill. |
| R-13 | Denial of service against `/s/*` or `/auth/*` burns rate-limit writes and can lock out a user. | L | Partially mitigated | D1 rate limiting plus a Cloudflare rule in front of `/auth/*` and `/s/*`. |

Rules for using this register:

- A risk may only be marked "Mitigated" when a named test or code path backs it.
- R-01, R-03 and R-04 cannot be mitigated away; they must be **communicated** to users. Marketing copy
  that contradicts them is a defect.
- This register is re-scored at the end of every phase in `docs/E2EE_IMPLEMENTATION_PLAN.md`.

## 7. What we still trust

Naming the remaining trust makes the model auditable:

1. **Cloudflare's platform integrity** — the Worker runs the code we deployed, D1/R2 store what we wrote,
   and TLS terminates correctly.
2. **The browser's CSPRNG and WebCrypto** — `crypto.getRandomValues` and `crypto.subtle` behave as
   specified.
3. **The `hash-wasm` Argon2id implementation** — pinned, lockfile-verified, exercised against reference
   vectors, and identical on both sides of the wire.
4. **The delivered JavaScript** (R-01) — the unavoidable trust in any browser-based E2EE.
5. **The user's device hygiene** — no keylogger, no hostile extension, OS not compromised (E-6).
6. **The user's handling of the recovery code** — printed, stored offline, not e-mailed to themselves.
7. **Time** — TOTP correctness depends on a roughly correct clock; the UI shows a warning beyond ±30 s.

We do **not** trust: the network, the database, the object store, the operator's curiosity, other
recipients of a share link, or any third-party script (none are loaded).

## 8. How each claim gets validated

Each row maps a threat-model statement to the artefact that proves it. Untested claims stay unclaimed.

| Claim | Validation |
| --- | --- |
| The client uses vetted primitives correctly | Known-answer tests: Argon2id reference vectors, HKDF RFC 5869 cases, AES-256-GCM NIST vectors (`docs/E2EE_IMPLEMENTATION_PLAN.md` §13.1) |
| Ciphertext cannot be read by the server | Integration test: upload a marker string, then grep the D1 dump and the R2 object for it and find nothing (`docs/E2EE_IMPLEMENTATION_PLAN.md` §13.3) |
| AAD prevents row swaps and permission promotion | Unit tests that swap ciphertexts between rows and flip `permission`, expecting decryption failure |
| Chunking is correct at boundaries | Round-trip tests at 0, 1, 4 MiB−1, 4 MiB, 4 MiB+1, 12 MiB, plus a tamper/truncate matrix (`docs/E2EE_IMPLEMENTATION_PLAN.md` §13.2) |
| The unlock KDF is the documented one | A test pinning the derived `authHash`/`KEK` for fixed salt+password (regression vector), so a silent parameter change fails CI |
| New-device login needs only the Master Password | Playwright: a second browser context unlocks the same vault (`docs/KEY_LIFECYCLE.md` §4) |
| Recovery works and invalidates the old code | Playwright + API test: recover, then assert the old verifier is rejected and sessions are revoked |
| Session theft cannot decrypt | API test: reuse a token from another context to read `/files`; the response is ciphertext that fails to decrypt without the VEK |
| Revoked shares stay dead | API test: revoke, then assert `wrapped_file_key` is random and the public route returns `410 SHARE_REVOKED` |
| No plaintext leaks into bundles or logs | `grep -ri` scans of `dist/` and of captured console output during the E2E run |

## 9. Threat model maintenance

- Re-run this analysis when: the crypto suite version changes, a new client surface is added (extension,
  native app, CLI), a third-party script is proposed, a new backend consumer of ciphertext appears
  (analytics, AI features), or a sharing mode is added.
- Every entry in §6 stays in the register even after mitigation; severity changes require an owner
  decision recorded in `docs/E2EE_IMPLEMENTATION_PLAN.md` §17.
- This document is the reference for `docs/PRODUCTION_READINESS.md` §1: the verdict may only move to GO
  for real user data when R-01/R-03/R-04 are *communicated in-product* and the §8 validation table is
  green in CI.
