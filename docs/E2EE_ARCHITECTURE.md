# MyVault — End-to-End Encryption Architecture

Status: **design proposal, not implemented.** Date: 2026-05-12 · Crypto suite version: `MV1`
Companion documents: `docs/THREAT_MODEL.md`, `docs/KEY_LIFECYCLE.md`, `docs/E2EE_IMPLEMENTATION_PLAN.md`

Nothing in this document is deployed, and no server-side behaviour described here exists yet. The
Worker today stores opaque blobs (`wrapped_key`, `*_cipher`, `ciphertext`, `content_*` columns) but no
client has ever produced them: the SPA is mock-only (`docs/SECURITY_AUDIT.md`, O-01/B-01). This
document specifies what the client must do so that the sentence "MyVault is end-to-end encrypted"
becomes true, and what the Worker must stop doing so that it stays true.

## 1. Scope and non-claims

In scope:

- Key derivation from a Master Password, a random Vault Encryption Key (VEK), per-file Data Keys
  (FDK), key wrapping, recovery keys, and rotation.
- AEAD encryption for every user payload the Worker persists: file bodies, file/folder names, file
  metadata, password-vault items, TOTP secrets, notes, QR history, share manifests and share key
  handoff.
- The metadata budget: exactly which plaintext fields remain server-visible, and why.
- The client module boundary and the memory-handling rules for key material.

Out of scope for `MV1` (see §10 for the decisions that gate them):

- Public-key recipient sharing (X25519 identity keys), password-authenticated key exchange
  (OPAQUE/SRP), server-side searchable encryption, encrypted thumbnails.
- Native apps, team/shared vaults, zero-knowledge billing identifiers.

Non-claims that must survive review:

- "The server cannot decrypt" is a claim about *keys*, not about *metadata*. Sizes, counts, timestamps,
  item types and access patterns stay visible — §7 lists them exhaustively.
- Encrypting in the browser does **not** protect against a hostile server that serves modified
  JavaScript. A server that can change the client can capture the Master Password. This is inherent to
  browser-delivered E2EE and is treated as a named residual risk (`docs/THREAT_MODEL.md`, R-01).
- "Zero-knowledge" is not used in any user-facing copy.

## 2. Cryptographic primitives

No algorithm in this design is invented here. Every primitive is either a WebCrypto operation or an
existing dependency (`hash-wasm`, already used by the Worker for Argon2id credential hashing).

| Purpose | Primitive | Parameters | Implementation |
| --- | --- | --- | --- |
| Password KDF | Argon2id v1.3 | `m = 65536 KiB`, `t = 3`, `p = 1`, out 32 B | `hash-wasm` `argon2id()` (WASM) |
| Password KDF (low-memory profile) | Argon2id v1.3 | `m = 32768 KiB`, `t = 4`, `p = 1` | same |
| Subkey separation | HKDF-SHA256 (RFC 5869) | 32-byte output, per-purpose `info` | `crypto.subtle.deriveBits` |
| AEAD | AES-256-GCM | 96-bit random nonce, 128-bit tag | `crypto.subtle.encrypt/decrypt` |
| Integrity of the recovery verifier | SHA-256 | — | `crypto.subtle.digest` |
| Randomness | CSPRNG | — | `crypto.getRandomValues` only |
| Encodings | base64 (records), base64url (URL fragment), Crockford Base32 (recovery code) | — | `MV1` helpers |

Why `hash-wasm` and not a second Argon2 implementation:

- It is the only Argon2 implementation already in the dependency tree (`worker/lib/crypto.ts`,
  `scripts/generate-seed.ts`), so the browser and the Worker share one implementation and one test
  vector set.
- The `hash-wasm` package sets `sideEffects: false`, its ESM build is tree-shakeable, and the WASM is inlined
  as base64 — nothing is fetched at runtime, so the PWA still works offline and a strict
  `script-src 'self'` CSP holds.
- Cost, measured: the Argon2 section of `hash-wasm/dist/index.esm.js` is ~253 KB (base64 WASM included), so
  expect roughly +60–80 KB gzipped in the app bundle. Phase 0 records the exact number; the import is
  lazy-loaded on the unlock screen so it never blocks first paint.

Verified on this machine while writing this document (Node 26, `hash-wasm` 4.13.0):

```
argon2id m=64MiB t=3 p=1        -> 251 ms, 32-byte output
crypto.subtle HKDF-SHA256       -> 32-byte output
crypto.subtle AES-256-GCM       -> ciphertext || 16-byte tag (WebCrypto appends the tag)
```

`PBKDF2-SHA256` stays readable for legacy rows (`kdf_algorithm = 'PBKDF2-SHA256'`) but is not used for
new vaults: at equivalent unlock time it is the weaker function against GPU/ASIC attackers.

One verified constraint shapes the design: `hash-wasm` `argon2id()` accepts `password`, `salt`,
`secret`, `iterations`, `parallelism`, `memorySize`, `hashLength`, `outputType` — it has **no**
associated-data (AD) parameter, so the RFC 9106 vectors that carry AD cannot be reproduced with it.
Consequence: **Argon2 is never relied on for domain separation**. All domain separation happens in HKDF
`info` strings and AES-GCM AAD, both fully supported. The Argon2 known-answer test therefore uses the
AD-free reference vectors (`docs/E2EE_IMPLEMENTATION_PLAN.md` §13.1).

## 3. Trust boundary and data inventory

The browser is the only place plaintext and key material ever exist. The Worker, D1, R2, the
observability pipeline and any Cloudflare-side operator sit outside the trust boundary.

| Data | Stored where | Encrypted? | Key | Server sees |
| --- | --- | --- | --- | --- |
| Master Password | never stored, never transmitted | n/a | n/a | nothing |
| Master Key (MK) | browser memory only | n/a | n/a | nothing |
| `authHash` | sent on login/register; Worker stores `Argon2id(authHash)` in `users.password_hash` | one-way derived | HKDF(MK) | the derivation, not the password |
| KEK | browser memory only | n/a | HKDF(MK) | nothing |
| VEK | D1 `vaults.wrapped_key` (wrapped) | AES-256-GCM under KEK | KEK | ciphertext + IV |
| FDK (per file) | inside the encrypted file manifest | AES-256-GCM under VEK | VEK | ciphertext inside ciphertext |
| File body | R2 object `u/<uid>/<fileId>` | AES-256-GCM per 4 MiB chunk under FDK | FDK | length only |
| File/folder name + real MIME | D1 `name_cipher` / `name_iv` | AES-256-GCM under VEK | VEK | length only |
| Password items, notes, TOTP secrets | D1 `vault_items.ciphertext` | AES-256-GCM under VEK | VEK | item type, timestamps |
| QR history | D1 `qr_history.ciphertext` | AES-256-GCM under VEK | VEK | kind, timestamps |
| Share manifest (name, MIME, chunking) | D1 `shares.name_cipher` | AES-256-GCM under the share key | SK | length only |
| Share link key (SK) | URL fragment, never sent to the server | n/a | SK | nothing |
| Share password (mode B) | never stored, never transmitted | n/a | n/a | Argon2id salt + params only |
| Recovery key | paper/user password manager | n/a | RK | verifier hash only |
| Session token | bearer token in the SPA, `sessions.token_hash` in D1 | hashed with pepper | — | token hash |

## 4. Key hierarchy

```
                    Master Password  (user input, never stored)
                             │
                             │  Argon2id(m=65536 KiB, t=3, p=1, salt=saltAuth, out=32)
                             ▼
                        MK  (32 B, memory only)
                        │              │
     HKDF-SHA256        │              │        HKDF-SHA256
     info="myvault:auth:v1"            │        info="myvault:kek:v1"
     salt=saltKek                      │        salt=saltKek
                        ▼              │                         ▼
                   authHash (32 B)     │                    KEK (32 B, memory only)
                        │              │                         │ AES-256-GCM wrap
                        │ sent to API  │                         ▼
                        │              │            wrappedVEK (D1 vaults.wrapped_key)
                        │       random(32) ────────────►  VEK (32 B, memory only)
                        │                                        │
                        │                       ┌────────────────┴─────────────────┐
                        │                       │ AES-256-GCM wrap (one per file)  │
                        │                       ▼                                  ▼
                        │                  FDK (32 B, one per file)         payload AEAD
                        │                       │                          (names, items,
                        │                       │ AES-256-GCM per chunk     manifests, QR)
                        │                       ▼
                        │                  R2 ciphertext
                        │
                        ▼
              Argon2id(authHash)  ──►  users.password_hash (server-side, own random salt)
```

Exact derivations (`MV1`); all `info`/AAD strings are UTF-8, `‖` means byte concatenation:

```
saltAuth = random(16)                                  stored, public
saltKek  = random(16)                                  stored, public
MP       = NFKC(masterPassword)                        normalised before hashing
MK       = Argon2id(MP, saltAuth, m=65536, t=3, p=1)   → 32 B
authHash = HKDF-SHA256(ikm=MK, salt=saltKek, info="myvault:auth:v1", L=32)
KEK      = HKDF-SHA256(ikm=MK, salt=saltKek, info="myvault:kek:v1",  L=32)
VEK      = random(32)
wrappedVEK = AES-256-GCM(KEK, nonce=random(12),
             AAD="myvault:vek:v1|" ‖ b64(saltKek) ‖ "|" ‖ keyVersion, VEK)
```

Properties this buys, stated as testable invariants (`docs/KEY_LIFECYCLE.md` §14):

1. `authHash` is one-way from `MK`: holding `authHash` does not yield `MK`, `KEK` or `VEK`. This is the
   Bitwarden-style split that lets the server authenticate a user without ever holding an input to the
   encryption key.
2. Two domain-separated outputs of one expensive Argon2id run instead of two runs. Measured unlock cost
   ≈ 250 ms on a laptop, ≈ 0.6–1.5 s on a mid-range phone. The alternative (`KEK = Argon2id(MP,
   saltKek)`, two runs — what `scripts/generate-seed.ts` does today with PBKDF2) is equally sound and
   doubles unlock time, so it is offered as decision D-01.
3. Because `authHash` is not derived from `KEK` and `KEK` is not derived from `authHash`, compromising
   either alone does not move an attacker towards the other.
4. `keyVersion` is in the AAD, so a rolled-back `wrapped_key` from an older epoch fails to decrypt
   instead of silently downgrading.

The Worker re-hashes `authHash` with its own Argon2id parameters and a server-side random salt before
storing it, exactly as `worker/modules/auth.ts` does today. A D1 leak therefore yields
`Argon2id_server(authHash)`, and an attacker must still invert the *client* KDF to guess the Master
Password — see `docs/THREAT_MODEL.md` §5.1.

## 5. Record formats

### 5.1 Envelope

Every encrypted field is a JSON envelope, which is already the wire and D1 shape (`CipherBlob` in
`shared/types.ts`, `cipherBlobSchema` in `shared/schemas.ts`):

```json
{ "ciphertext": "<base64(GCM ciphertext ‖ 16-byte tag)>", "iv": "<base64(12-byte nonce)>" }
```

`ciphertext` is exactly what WebCrypto returns, so no re-encoding step can corrupt the tag. `iv` is
always 12 bytes; the client rejects any other length on decrypt.

### 5.2 Additional authenticated data (AAD)

AAD binds a ciphertext to the row it belongs to. Without it, a server that can write to D1 could swap
ciphertexts between rows (move a harmless item's payload into a "bank" item, or a file manifest from one
file to another) and the client would decrypt it happily.

| AAD string | Protects | Bound inputs |
| --- | --- | --- |
| `myvault:vek:v1\|<b64 saltKek>\|<kv>` | wrapped VEK | KDF epoch + version |
| `myvault:rek:v1\|<b64 recoverySalt>\|<kv>` | VEK wrapped by the recovery key | recovery epoch + version |
| `myvault:folder:v1\|<uid>\|<folderId>\|<kv>` | folder name | owner, row, version |
| `myvault:file:v1\|<uid>\|<fileId>\|<kv>` | file manifest (name, MIME, FDK, chunking) | owner, row, version |
| `myvault:chunk:v1\|<uid>\|<fileId>\|<b64 fileSalt>\|<index>\|<count>` | one ciphertext chunk | order, truncation, rollback |
| `myvault:item:v1\|<uid>\|<itemId>\|<itemType>\|<kv>` | vault item payload | owner, row, type, version |
| `myvault:qr:v1\|<uid>\|<qrId>` | QR history entry | owner, row |
| `myvault:share-manifest:v1\|<permission>` | share manifest | granted permission |
| `myvault:share-fdk:v1\|<permission>` | FDK wrapped for a share | granted permission |

Two of these need an identifier the client does not have before the row exists (`folderId`, `fileId`,
`itemId`, `qrId`). Decision D-04 offers the two ways out: client-generated ids (recommended, keeps
per-row binding) or entity-level AAD (no per-row binding). This document is written for client-generated
ids; the implementation plan flags the fallback.

Binding `permission` into the share AAD makes a server-side `view → download` promotion fail to decrypt
at the recipient, which is why §6.6 requires re-wrapping when permission changes.

### 5.3 Vault item payloads

`vault_items.ciphertext` is a JSON document encrypted under the VEK:

```jsonc
// item_type = "password"
{ "v": 1, "title": "GitHub", "username": "ada", "password": "…", "url": "https://github.com",
  "notes": "…", "category": "work" }

// item_type = "totp"
{ "v": 1, "issuer": "AWS", "account": "ada@example.com", "secret": "JBSWY3DPEHPK3PXP",
  "algorithm": "SHA1", "digits": 6, "period": 30, "category": "work" }

// item_type = "note" | "generic"
{ "v": 1, "title": "Wi-Fi", "body": "…", "fields": [{ "label": "SSID", "value": "…" }],
  "category": "personal" }
```

`item_type` stays a plaintext column because the UI filters on it and it is the minimum needed to render
a list without decrypting everything; it is also inside the AAD, so the server cannot reclassify a
stored item. `category` moves *inside* the payload: the column stays for schema compatibility but the
API stops offering `?category=` filtering (§7, D-05/D-06).

TOTP secrets are ordinary item fields — no separate secret store, no server-side OTP generation, and no
`otpauth://` URL sent to the server. Codes are generated in the browser over WebCrypto HMAC (RFC 6238:
`T = floor((now - T0) / period)`, `HS = HMAC(secret, T)`), honouring the stored
`algorithm`/`digits`/`period`, with a 30-second step by default.

### 5.4 File manifest and chunk format

A file is one encrypted manifest (small, in D1) plus a stream of independent AEAD chunks (R2). The
manifest lives in the existing `encrypted_files.name_cipher` column, so no column has to be added:

```jsonc
{ "v": 1,
  "name": "passport-scan.pdf",
  "mime": "application/pdf",          // real MIME, hidden from the server
  "size": 12345678,                    // plaintext length
  "chunkBytes": 4194304,               // fixed by MV1, recorded for forward compatibility
  "fileSalt": "<base64 16 B>",         // per-file, per-upload, feeds the chunk AAD
  "fdk": "<base64 32 B>" }             // the file data key, wrapped by the VEK
```

R2 object layout (no plaintext header, nothing to fingerprint):

```
chunk_0 = nonce(12 B) ‖ AES-256-GCM(FDK, nonce, AAD="myvault:chunk:v1|…|0|<count>", plaintext[0..4MiB])
chunk_1 = nonce(12 B) ‖ …
```

- Chunk plaintext length is `FILE_CHUNK_BYTES = 4 MiB`; only the last chunk may be shorter. On the wire a
  chunk is `12 + len + 16` bytes, so the object is self-delimiting and streamable both ways.
- Because the AAD carries `index` **and** `count`, a server cannot reorder chunks, drop the tail, or
  duplicate a chunk: decryption fails. Because the AAD also carries `fileSalt` (regenerated on every
  upload) and the manifest is authenticated under the VEK with the `fileId` bound, a server cannot swap
  in chunks from a previous version of the same file.
- The manifest carries the plaintext size, so a truncated object is detected before the user sees a
  partial file.
- Ciphertext size (`encrypted_files.size_bytes`) is `plaintext + 28 B per chunk`; quota accounting stays
  in ciphertext bytes, which is what R2 stores and what `head().size` reports — the existing
  authoritative check in `worker/modules/files.ts` is unchanged.
- `mime_type` is written as `application/octet-stream`; `content_iv` and `checksum` stay `NULL` for
  `MV1` uploads (they exist for legacy rows). No whole-file digest is stored: per-chunk GCM tags plus
  AAD-bound `index`/`count` already give integrity and truncation resistance, and a redundant SHA-256
  would only create a second thing to get wrong.

Streaming, without buffering the file:

- Upload: loop `blob.slice(offset, offset + 4 MiB).arrayBuffer()` → `subtle.encrypt` → enqueue into a
  `ReadableStream` passed as `fetch(uploadUrl, { method: 'PUT', body: stream, duplex: 'half' })`. Peak
  memory is one chunk. Fallback for engines without request streams: assemble the ciphertext in a
  `Blob` (the browser spills it to disk) and `PUT` that.
- Download: `response.body.getReader()`, accumulate `12 + chunkLen + 16` bytes per chunk, decrypt, and
  hand plaintext chunks to a `Blob`/`File` for saving — or, for a `view` share, a short-lived `blob:`
  URL that is revoked on unload.

### 5.5 Recovery record

```
code         = 160 random bits → Crockford Base32 (32 chars) + 3-char checksum = 35 chars, 7 groups of 5
RK           = Argon2id(NFKC(normalised code), recoverySalt, m=65536, t=3, p=1) → 32 B
wrappedVEK_r = AES-256-GCM(RK, nonce, AAD="myvault:rek:v1|" ‖ b64(recoverySalt) ‖ "|" ‖ keyVersion, VEK)
verifier     = HKDF-SHA256(ikm=RK, salt=recoverySalt, info="myvault:recovery-verifier:v1", L=32) → hex(64)
```

`verifier` proves possession of the code without revealing the wrapping key: it is an independent HKDF
output of `RK`, not `RK` itself.

The Worker stores **`SHA-256(verifier)`** in `recovery_records.verifier_hash` and compares in constant
time. Storing the raw verifier — what `worker/modules/auth.ts` does today — would let anyone who reads
D1 replay a recovery request, because they would learn the exact string the client must send. Hashing a
value derived from 160 bits of recovery-key entropy closes that replay path with no new column:
`SHA-256(verifier)` is already 64 hex characters and satisfies the existing `length(verifier_hash) = 64`
CHECK. This is a required change (implementation-plan item P2-5, decision D-09).

A `recovery_records` row is single-use: `used_at` is set on success and a fresh code is issued during the
same recovery flow. Old rows keep their (now useless) wrapped key so the audit trail stays intact.

## 6. Sharing architecture

Goal: a recipient decrypts exactly one file, and the Worker never holds a key that can decrypt
anything. That forces per-file data keys — a share can never hand out the VEK.

### 6.1 What a share is made of

| Piece | Encrypted under | Content | Where it lives |
| --- | --- | --- | --- |
| Share manifest | SK | `{v, name, mime, size, chunkBytes, fileSalt}` | D1 `shares.name_cipher` |
| Wrapped FDK | SK | the 32-byte FDK of the file | D1 `shares.wrapped_file_key` |
| Link key SK | — | `random(32)`, or `Argon2id(password, shareSalt)` | URL fragment (mode A) / never stored (mode B) |
| Body | FDK | unchanged file chunks | R2 |

The owner obtains the FDK by decrypting the file manifest (one small `GET /files/:id`), then encrypts a
*share* manifest under SK. Nothing about the vault key is copied into the share.

### 6.2 Mode A — link key in the URL fragment

```
SK  = random(32)
URL = https://<app-origin>/s/<token>#k=<base64url(SK)>
```

- The fragment is never sent in an HTTP request and never appears in `Referer`, so the Worker, its logs
  and any reverse proxy see only `<token>`.
- The client reads `location.hash`, imports SK, decrypts the manifest and the FDK, then immediately calls
  `history.replaceState({}, '', '/s/' + token)` so the key does not linger in the address bar or in
  session-restore history.
- Nothing about the fragment is written to `localStorage`, `IndexedDB` or the service-worker cache; a
  `blob:` URL created for previews is revoked on unload.
- Anyone who holds the link holds the key — that is the point of a link share, and the UI states it.

### 6.3 Mode B — password-protected

```
SK = Argon2id(NFKC(password), shareSalt, m=65536, t=3, p=1) → 32 B
```

- The server keeps `shareSalt`, the Argon2 parameters and `is_password_protected = 1`; the password and
  SK never leave the browser.
- The password travels out of band (chat, spoken). The URL carries only the token.
- Residual risk, stated plainly: the server stores the wrapped FDK and the KDF salt, so it can mount an
  **offline** dictionary attack against the share password. Rate limiting does not help there; only
  Argon2id cost and password strength do. The UI generates a five-word passphrase by default and the
  threat model records this as R-05.

### 6.4 Download limits, expiry, revocation

- Expiry and download caps are server-enforced (already implemented, including the atomic
  `UPDATE … WHERE download_count < max_downloads` claim in `worker/modules/shares.ts`).
- Every byte-serving request claims a slot, whether it is `GET /s/:token/content` (preview) or
  `GET /s/:token/download` (attachment). The UI labels the field "access limit" so the semantics stay
  honest: a `view` recipient can always save bytes they previewed with developer tools, so the
  permission field is a *policy* signal, not a cryptographic control.
- Revocation additionally **destroys the key material**: on revoke the client sends a `wrappedFileKey`
  of the same shape filled with random bytes, so a later D1 restore of `revoked_at = NULL` cannot
  resurrect a working link. Restoring a share therefore requires a fresh wrap (new SK, new manifest
  encryption). Decision D-08.
- Deleting a share removes the row and `share_access_logs` cascades; revoke-then-delete keeps the audit
  trail longer, so the UI offers both (already the case).

### 6.5 Browser-history and referrer leakage

- `Referrer-Policy: no-referrer` is sent by the Worker for `/api/*` and `/s/*`, and the SPA ships a
  `<meta name="referrer" content="no-referrer">` plus a `public/_headers` entry so the static host
  enforces it too. With `no-referrer`, a share URL cannot leak through an outbound link.
- The share page is its own route with no app chrome: no navigation back into the vault, no
  `history.pushState` that keeps the fragment, `<meta name="robots" content="noindex">` and
  `X-Robots-Tag: noindex, nofollow`.
- `Cache-Control: no-store` on `/s/:token*` responses (already true for the content route) and on the SPA
  HTML shell for `/s/*`.

### 6.6 Permission changes

Because `permission` is inside the share AAD (§5.2), `PATCH /shares/:id` must include a freshly wrapped
`wrappedFileKey` (and a new `name` blob if the manifest is re-encrypted) whenever it changes
`permission` or restores a revoked share. The Worker rejects a permission change without new key
material with `422 VALIDATION_ERROR`. That is the price of preventing a server-side `view → download`
promotion, and it is a deliberate API rule, not an accident (decision D-08).

### 6.7 No third-party scripts on sensitive pages

The SPA ships its own bundle: no analytics, no font CDN, no tag manager, no third-party iframes. The
share route additionally enforces, via CSP:

```
default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';
img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self' https://<api-origin>;
frame-ancestors 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'
```

`blob:` is allowed for previews of decrypted bytes, `data:` for inline icons. Any future third-party
script is a design decision that must be re-reviewed against this section.

### 6.8 Recipient handoff (not in MV1)

True "share with a specific person" needs an asymmetric identity layer: an X25519 key pair per user, a
public-key directory, TOFU/pinning with a verification code, and multi-device identity-key sync. That is
a separate workstream (`@noble/curves` or `@noble/ciphers` are the vetted candidates) and is explicitly
out of scope for `MV1` (decision D-07). Link and password shares cover the current use cases without
inventing a PKI.

## 7. Metadata budget — what the server still sees

Being explicit here is what makes the architecture auditable. Everything below is visible to the Worker,
D1, R2 and anyone with a database dump.

| Visible | Not visible |
| --- | --- |
| Account email, display name, role, status, timestamps | Master Password, MK, KEK, VEK, FDK, SK, recovery code |
| Number of files, folders, items, shares, and their byte sizes | File names, folder names, real MIME types |
| `vault_items.item_type` (`password`/`totp`/`note`/`generic`) | Item titles, usernames, passwords, URLs, notes, TOTP secrets |
| Item/file timestamps, `is_starred` | Which items belong to which category |
| Share counts, expiry, download counts, IP hashes, user agents | Shared file names, share passwords, recipients |
| Access patterns (which row was read, when) | File contents |
| `encrypted_files.size_bytes` (ciphertext length) | Plaintext length beyond a 4 MiB quantisation |
| Session and device metadata (IP, UA, fingerprint hash) | Anything typed into the vault |

Consequences the implementation plan must handle:

- **Server-side search is impossible.** `GET /files?search=`, `GET /vault/items?search=` and
  `?category=` cannot work on ciphertext (neither search is implemented server-side today, and `category`
  is the only filter that exists). The UI moves to client-side filtering over the decrypted list
  (D-05/D-06). Blind indexes (an HMAC of normalised tokens) are the alternative and are rejected for
  `MV1`: they leak equality and frequency across the whole corpus.
- **No server-side thumbnails or previews.** Previews are decrypted client-side into `blob:` URLs.
- **Admin tooling loses nothing it legitimately had**: `files.metadata.read` never included names, and
  the admin dashboard only aggregates counts and bytes.
- **Size is a hint.** `size_bytes` reveals approximate plaintext size (±28 B per 4 MiB). Padding is not
  worth the complexity for a personal vault and is not implemented.

## 8. Client module layout and memory handling

```
src/crypto/
  suite.ts        MV1 constants: versions, chunk size, KDF profiles, every AAD builder
  encoding.ts     base64 / base64url / Crockford Base32, UTF-8, concat, constant-time compare, zeroize
  random.ts       randomBytes() over crypto.getRandomValues with length checks
  argon2.ts       hash-wasm wrapper: deriveMasterKey() with progress + abort for the unlock UI
  hkdf.ts         hkdfSha256(ikm, salt, info, length) via crypto.subtle
  aesgcm.ts       seal()/open() returning the {ciphertext, iv} envelope; AAD is mandatory
  keys.ts         masterKeys(), wrapVek()/unwrapVek(), newFileKey(), wrapFileKey()/unwrapFileKey()
  recovery.ts     generateRecoveryCode(), normaliseRecoveryCode(), deriveRecoveryKey(), verifier()
  items.ts        per-type payload encode/decode + validation
  file.ts         manifest seal/open, chunked encrypt/decrypt streams
  totp.ts         RFC 6238 code generation over WebCrypto HMAC
  share.ts        share manifest, SK generation, password KDF, fragment encode/decode
  session.ts      in-memory VaultSession: unlock, lock, auto-lock timer, zeroize on lock
  index.ts        the only module the rest of the app imports
```

Rules the implementation must keep (the implementation plan checks them in review):

1. Key material lives in `Uint8Array`s owned by `session.ts`. It is never placed in React state, never
   logged, never put in a URL, never written to storage.
2. `aesgcm.seal`/`open` take AAD as a required argument of a branded type, so a forgotten AAD is a
   compile error rather than a silent regression.
3. Every decrypt failure surfaces as one generic error ("wrong key or damaged data"), never as a
   distinguishable tag-versus-padding message.
4. Locking (manual, idle `autoLockSeconds`, `visibilitychange`, `401`, logout) zeroizes the session
   buffers and drops derived key handles. JavaScript cannot guarantee erasure (GC copies, crash dumps),
   so this is best-effort defence in depth and is documented as such in the threat model.
5. The suite version and every KDF parameter come from the server (`prelogin`/`register`), never from a
   client-side default, so a parameter upgrade is a server-side rollout.

## 9. Alternatives considered

| Alternative | Why rejected |
| --- | --- |
| Server-side encryption with a Worker-held key | Trivially breakable by the operator, a subpoena, or any D1/R2 leak. It is what "encrypted" would mean if we shipped today. |
| VEK derived deterministically from the Master Password (no random VEK) | A password change would re-encrypt every byte, and a password leak would decrypt everything with no rotation path. |
| Putting SK or the VEK in the share URL as a path/query segment | Leaks the key to the server, to access logs and to `Referer`. Fragments exist for exactly this. |
| Storing the VEK in `localStorage` "wrapped by a device key" | The device key would also be in `localStorage`, so it is obfuscation. Real device binding needs WebAuthn PRF (R-06, D-11). |
| `crypto.subtle` PBKDF2 with 600k iterations instead of Argon2id | Weaker per unit of unlock time against GPUs; Argon2id is already in the tree. |
| Per-item random keys instead of one VEK | N× the wrapping overhead with no security gain: the compromise boundary is the session, not the item. |
| Searchable encryption / blind indexes in `MV1` | Leaks equality and frequency patterns; attack surface disproportionate to the benefit. |

## 10. Design decisions requiring owner approval

Each decision is a real fork in the road, not a formality. "Recommendation" is what this document
assumes; the implementation plan is written against the recommendations.

| ID | Decision | Recommendation | Alternative and trade-off |
| --- | --- | --- | --- |
| D-01 | KDF shape: one Argon2id run + HKDF, or two independent KDF runs | One run + HKDF (Bitwarden-style) | Two runs (`KEK = Argon2id(MP, saltKek)`) is what the seed script does today: simpler to explain, ~2× unlock latency on phones. |
| D-02 | Argon2id cost profile for the browser | `m=64 MiB, t=3, p=1`, stored per vault, with a 32 MiB profile for low-memory devices | Higher (128 MiB/t=4) improves offline-guessing resistance but pushes low-end phones past 3 s. Must be chosen before launch because it is stored per vault. |
| D-03 | Where the encrypted file manifest lives | Reuse `name_cipher` (no schema change) | New `manifest_cipher`/`manifest_iv` columns are more self-documenting but add a migration and a second field to keep consistent. |
| D-04 | Client-generated ids, needed for per-row AAD | Add optional `clientId` to create requests for files/folders/items | Entity-level AAD (`myvault:item:v1\|<uid>\|<type>`) needs no API change but loses protection against row-to-row swaps inside one vault. |
| D-05 | Metadata minimisation | Hide MIME and category; keep `item_type`, sizes, timestamps | Hiding `item_type` too would force decrypting every row to render a list — a real UX cost for little gain. |
| D-06 | Search and filtering | Client-side only for `MV1` | Blind indexes restore server-side search but leak keyword equality across the corpus. |
| D-07 | Sharing model | Symmetric link + optional password, SK in the fragment | X25519 recipient shares need an identity PKI, key directory, TOFU and multi-device sync — a separate workstream. |
| D-08 | Revoke destroys key material; permission change requires a re-wrap | Yes, both | Keeping `wrapped_file_key` lets a DB writer re-enable a revoked link; skipping the re-wrap rule lets the server promote `view` to `download`. Both change `PATCH /shares/:id` behaviour. |
| D-09 | Recovery verifier storage | Store `SHA-256(verifier)` (kills replay of a recovery request from a D1 dump) | Storing the raw verifier (current code) is simpler but replayable by anyone with a D1 dump. |
| D-10 | VEK rotation scope | Re-wrap FDKs and re-encrypt small payloads; never re-encrypt file bodies | Full re-encryption of every object is cryptographically cleaner but costs a complete re-upload of the user's data. |
| D-11 | "Remember this device" (opt-in) | Deferred; if built, a WebAuthn PRF-wrapped VEK in IndexedDB | Any non-PRF option is obfuscation, and PRF support is not universal. |
| D-12 | New tooling | Add `@playwright/test` (devDependency) for browser E2E from Phase 3 | Without browser tests every encryption claim is unverified from a real client — which is exactly what keeps B-02 open today. `hash-wasm` is already a dependency and needs no approval. |
| D-13 | Demo data | Regenerate `database/seed.sql` with the `MV1` suite and a published demo password; still never applied remotely | Leaving the seed on PBKDF2 keeps it working as-is but makes the demo inconsistent with the documented suite. |

D-01, D-02, D-07 and D-12 are blocking: they change the data written to D1, the unlock latency users
feel, the product's sharing story, or the test strategy — and all four are expensive to reverse once real
accounts exist. The remaining decisions have a recommended default that can ship and be revisited.

## 11. What "implemented" will mean

The claim in `README.md` may only move from "no encryption is implemented" to "client-side encryption
implemented" when all of the following hold, verified by CI output rather than by assertion:

1. `docs/E2EE_IMPLEMENTATION_PLAN.md` Phases 0–6 are merged and their exit criteria are met.
2. A Vitest run proves: known-answer tests for Argon2id/HKDF/AES-GCM; round-trip and tamper tests for
   every payload type; chunk-boundary tests; cross-implementation (Node ↔ Chromium) decrypt tests.
3. An integration test uploads a file containing a unique marker, then greps the D1 dump and the R2
   object for that marker and finds nothing — the same technique already used for the `dist/` secret scan
   in `docs/PRODUCTION_READINESS.md` §8.
4. A Playwright run registers, uploads, downloads, unlocks on a second device, recovers with the recovery
   code, and opens a share link in a fresh browser context — all end to end.
5. `docs/THREAT_MODEL.md` §6 residual risks are re-scored with implementation evidence, and
   `docs/PRODUCTION_READINESS.md` §1 records the new verdict.

Until then the honest status is: **the backend stores ciphertext envelopes; the client does not produce
them.**

## 12. References

- Argon2: RFC 9106 (with the §2 caveat about associated data and `hash-wasm`).
- HKDF: RFC 5869. HMAC-based OTP: RFC 4226, RFC 6238.
- AES-GCM: NIST SP 800-38D (96-bit nonce guidance, 2³² message limit per key).
- WebCrypto: W3C Web Cryptography API Level 2.
- Project documents: `docs/THREAT_MODEL.md`, `docs/KEY_LIFECYCLE.md`,
  `docs/E2EE_IMPLEMENTATION_PLAN.md`, `docs/SECURITY_AUDIT.md`, `docs/PRODUCTION_READINESS.md`,
  `docs/DATABASE_PORTABILITY.md`.
