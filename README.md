# MyVault

A lightweight, responsive React SPA for a personal digital vault. The UI includes a dashboard, local file manager, QR generation/scanning, demo password vault, simulated authenticator, share management, and settings in English, Vietnamese, and Chinese.

## Run locally

```bash
npm install
npm run dev
```

## Validation

```bash
npm run lint
npm test          # all Vitest suites (frontend + Worker API)
npm run test:api  # Worker API integration suite only
npm run build:api # typecheck the Worker (tsc -p worker/tsconfig.json)
npm run build
```

## Worker API

The `worker/` folder contains a Hono API on Cloudflare Workers with D1 (SQLite) storage, R2 for
ciphertext and Argon2id-hashed credentials. The API only ever stores ciphertext envelopes plus
wrapped keys — no route decrypts a payload. Client-side encryption is not implemented in the
current single-page app yet; see `docs/SECURITY_AUDIT.md` (finding O-01).

```bash
cp .dev.vars.example .dev.vars   # local ENVIRONMENT/pepper overrides (gitignored)
npm run dev:api           # wrangler dev on the local D1/R2 emulation
npm run db:reset:local    # apply database/schema.sql + database/seed.sql locally
npm run test:api          # end-to-end tests using node:sqlite + an in-memory R2 shim
```

`worker/__tests__/api.integration.test.ts` boots the real Hono app against `database/schema.sql`
and `database/seed.sql` (run it from the repository root). `wrangler.jsonc` ships production-safe
defaults on purpose (`ENVIRONMENT=production`, no pepper in `vars`); local development reads
`.dev.vars` instead. Provision the real secret with `wrangler secret put TOKEN_PEPPER` — the Worker
refuses to hash session/share tokens with a public or missing pepper outside development/test.

## Security and readiness docs

- `docs/SECURITY_AUDIT.md` — findings with severity, evidence and residual risk
- `docs/SECURITY_FIXES.md` — what changed in this hardening pass and how it was verified
- `docs/PRODUCTION_READINESS.md` — go/no-go checklist and open product decisions
- `docs/DATABASE_PORTABILITY.md` — D1/SQLite coupling and a PostgreSQL migration outline
- `docs/E2EE_ARCHITECTURE.md` — end-to-end encryption design (`MV1`): key hierarchy, record formats, sharing
- `docs/THREAT_MODEL.md` — adversaries, compromise scenarios and the residual risk register
- `docs/KEY_LIFECYCLE.md` — registration, unlock, password change, recovery, rotation, deletion
- `docs/E2EE_IMPLEMENTATION_PLAN.md` — phased build plan with tests and exit criteria

These four documents are a **design proposal**: nothing in them is implemented yet, and the SPA still
produces no ciphertext.

## Routes

- `/` — landing page
- `/login`, `/register`, `/forgot-password` — demo authentication UI
- `/app` — overview
- `/app/files` — IndexedDB-backed local file manager
- `/app/qr` — QR generator, camera scanner, and local history
- `/app/passwords` — in-memory demo password vault and generator
- `/app/authenticator` — simulated OTP codes
- `/app/shares` — simulated share links
- `/app/settings` — general, account, appearance, security, storage, and device settings

## Demo and security boundaries

- The SPA is not wired to the Worker API: there is no real authentication in the UI and app routes are openly accessible previews.
- Uploaded file contents stay in browser IndexedDB; metadata and preferences use local storage.
- Password entries are held in memory only. Do not enter real passwords.
- Authenticator codes and shared links are simulations, not security controls or public links.
- Camera access is requested only after starting QR scanning.
- No encryption or end-to-end encryption is implemented.
- `database/seed.sql` contains fixed demo accounts (Argon2id hashes of published passwords). Never apply it to a remote D1 database — see finding O-11 in `docs/SECURITY_AUDIT.md`. `npm run deploy` deliberately does not seed.
