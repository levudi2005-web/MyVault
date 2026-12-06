# MyVault

Self-hosted, end-to-end encrypted personal vault: a React SPA (React 19 + Vite + Tailwind) talking to
a Hono API backed by SQLite. Files, vault items, QR history and share links are encrypted in the
browser with WebCrypto (`MV1` envelope format) — every route only ever sees ciphertext plus wrapped
keys.

## Layout

| Path | Purpose |
| --- | --- |
| `src/` | SPA: pages, layout, `src/services/vault/*` (typed API clients + WebCrypto helpers) |
| `worker/` | Hono API shared by both runtimes: `worker/app.ts` routes, `worker/modules/*` handlers |
| `server/` | Node adapter: `node:sqlite` + filesystem blobs + `server/bootstrap.ts` |
| `database/` | `schema.sql`, `reference.sql` (roles, permissions, plans, settings), `seed.sql` (demo data only) |
| `deploy/` | `Dockerfile.api`, `Dockerfile.web` (Caddy), `Caddyfile` |
| `docs/` | API contract, threat model, E2EE design, readiness reports |

The same `worker/` app runs in two places: Cloudflare Workers (D1 + R2) through `wrangler.jsonc`, or
the Node server (`server/main.ts`) used by the Docker image. `server/bootstrap.ts` creates the
database from `database/schema.sql` when it is empty and re-applies `database/reference.sql` on every
boot, so a fresh volume always has the roles, permissions and plans registration depends on.

## Run locally

```bash
npm install
npm run dev        # SPA on http://localhost:5173 (proxies /api to the API)
npm run dev:api    # wrangler dev on the local D1/R2 emulation
```

To run the Node API instead of wrangler:

```bash
npm run build:server
DATA_DIR=./data PORT=8787 TOKEN_PEPPER=local-dev-pepper-min-16-chars npm run start:server
```

Point the SPA at it with `VITE_API_BASE_URL=http://127.0.0.1:8787` in `.env.local` when you are not
using the Vite proxy.

## Validation

```bash
npm run lint       # oxlint
npm test           # every Vitest suite (SPA + Worker API integration)
npm run test:api   # Worker API integration suite only
npm run build:api  # typecheck the Worker (tsc -p worker/tsconfig.json)
npm run build      # tsc -b + vite build
```

`worker/__tests__/api.integration.test.ts` boots the real Hono app against `database/schema.sql` and
`database/seed.sql` with `node:sqlite` and an in-memory R2 shim. `wrangler.jsonc` ships
production-safe defaults (`ENVIRONMENT=production`, no pepper in `vars`); local development reads
`.dev.vars` instead. Provision the real secret with `wrangler secret put TOKEN_PEPPER` — the Worker
refuses to hash session/share tokens with a public or missing pepper outside development/test.

`database/seed.sql` is a fixture for local/dev databases only (it contains published test accounts and
must never be applied to a public deployment). The VPS bootstrap applies `database/schema.sql` only.

### Verify a live deployment

`scripts/verify-live.mjs` drives the public API the same way the browser does — PBKDF2 credentials,
AES-GCM envelopes, HKDF file keys and the share-link fragment — against a real deployment:

```bash
node scripts/verify-live.mjs https://usad.duckdns.org
```

It registers a throw-away account and asserts register → folder → encrypted upload/download →
password entry → TOTP secret → QR history → public share (metadata + download + decrypt) → quota →
master-password rotation (old password rejected, data still readable) → recovery with the recovery
code → share revoke (410) → file delete with quota release. It prints PASS per step and exits non-zero
on the first failure.

## Deploy with Docker

```bash
cp .env.example .env          # set TOKEN_PEPPER (>= 16 random chars) first
docker compose up -d --build  # api (Node + SQLite) + web (Caddy + TLS)
```

| Variable | Default | Notes |
| --- | --- | --- |
| `TOKEN_PEPPER` | — (required) | >= 16 random chars, never reuse the dev value |
| `SITE_ADDRESS` | `usad.duckdns.org` | Hostname Caddy requests a Let's Encrypt certificate for |
| `APP_ORIGIN` | `https://usad.duckdns.org` | Must match `SITE_ADDRESS`; enforced CORS origin |
| `SHARE_LINK_BASE` | `https://usad.duckdns.org` | Base URL printed for public share links |

Public TLS only works when the DNS record points at this host **and** router ports 80 (ACME
challenge) and 443 are forwarded to it. For a local end-to-end check of the same stack:

```bash
SITE_ADDRESS=localhost APP_ORIGIN=https://localhost SHARE_LINK_BASE=https://localhost \
  docker compose up -d
curl -k https://localhost/health   # Caddy then uses its own internal CA
```

Data lives in the `myvault-data` volume (`/data/myvault.sqlite` + `/data/blobs`), Caddy state in
`caddy-data`. Apply `database/seed.sql` **only** to throw-away environments: it contains demo
accounts with published passwords.

## Deploy to the shared VPS

`vps-usbi4z` (180.93.48.125, `usad.duckdns.org`) already serves other projects through nginx on
ports 80/443, so MyVault does not run its own TLS terminator there:

- nginx terminates TLS for `usad.duckdns.org` and serves the SPA from `/var/www/myvault`
- nginx proxies `/api/*` and `/health` to the API container published on `127.0.0.1:8788`
- the API container (SQLite + blobs in the `myvault-data` volume) is defined in
  `deploy/docker-compose.vps.yml`

Redeploy after a code change:

```bash
deploy/deploy-vps.sh            # builds the SPA, rsyncs, rebuilds the container, checks /health
deploy/deploy-vps.sh root@host  # any other ssh target
```

Every run records the deployed revision in `dist/version.json`, served at
`https://usad.duckdns.org/version.json` (`{"commit":"bc3e6ca","builtAt":"…"}`), so the live site can be
matched against a commit in this repository.

One-time setup on the host:

```bash
mkdir -p /srv/myvault /var/www/myvault
printf 'TOKEN_PEPPER=%s\nAPP_ORIGIN=https://usad.duckdns.org\nSHARE_LINK_BASE=https://usad.duckdns.org\n' \
  "$(openssl rand -hex 32)" > /srv/myvault/.env && chmod 600 /srv/myvault/.env
install -m 644 deploy/nginx/myvault-headers.conf /etc/nginx/snippets/myvault-headers.conf
install -m 644 deploy/nginx/usad.duckdns.org.conf /etc/nginx/sites-available/usad.duckdns.org
ln -sf /etc/nginx/sites-available/usad.duckdns.org /etc/nginx/sites-enabled/usad.duckdns.org
nginx -t && systemctl reload nginx
certbot --nginx -d usad.duckdns.org --redirect   # adds the TLS block + auto-renewal
```

The API binds to loopback only, so the public entry point stays nginx; `/api/v1/...` paths are
forwarded unchanged (no prefix stripping) and `/health` answers on the same origin as the SPA.
`deploy/nginx/myvault-headers.conf` carries the shared security headers (CSP, HSTS, `X-Frame-Options`,
Permissions-Policy); after editing it, reinstall both files under `/etc/nginx` and reload nginx.

## Appearance themes

The interface is drawn on warm paper with an ink line — "paper & ink" rather than glass and gradients.
It is built from runtime design tokens, so a single attribute change reskins the whole SPA without
shipping a second stylesheet:

- `src/index.css` defines the palette as CSS custom properties (`--mv-*`) and maps them into Tailwind
  with `@theme` (`--color-vault-surface`, `--color-vault-accent`, …). `bg-vault-accent` is the solid
  fill used by primary buttons, `text-vault-primary` is the text-safe accent ink, and
  `bg-vault-primary-soft` / `-tint` are `color-mix()` tints derived from the active surface.
- Headings use a system serif stack (`--font-display`, Iowan Old Style → Georgia), meta labels use a
  monospace stack at 10–11px, and body copy stays sans. Nothing is fetched, so the type renders offline.
- Reusable classes live in `@layer components`, so utilities always win: `.btn` / `.btn-ghost` (ink
  border + hard offset shadow that collapses when pressed), `.icon-btn`, `.card` / `.surface-card`,
  `.surface-glass` (flat paper header), `.field`, `.polaroid`, `.tape`, `.note`, `.dotted`, `.eyebrow`,
  `.display`, `.sketch` (wavy accent underline) and `.link-quiet`.
- `src/theme/appearance.ts` owns the accent list (Indigo, Violet, Teal, Emerald, Amber, Rose, Slate —
  muted paint-chip tones, each with a light and a dark reading colour) and the Light / Dark / Auto mode.
  `src/hooks/useAppearance.tsx` applies them as `data-accent` and `data-mode` on `<html>`, follows
  `prefers-color-scheme` in Auto, updates `<meta name="theme-color">` to the paper colour and persists
  the choice in `localStorage` under `myvault-appearance`.
- A fixed, pointer-transparent SVG noise layer (`body::after`) adds just enough paper grain to keep the
  flat cream from looking like a default template; it costs no request and is multiplied/screened per mode.
- The API still receives `theme: 'light'`; the appearance choice is deliberately per-browser because
  the server never stores personal display state, and dark mode is a pure CSS switch.
- Users pick a palette from the palette button in the landing, auth and app headers, or from
  **Settings → Appearance** (mode segmented control, labelled accent chips, live preview).

To add a palette, add an `AccentId` to `ACCENTS` with a swatch, then mirror the two `:root[data-accent="…"]`
blocks (light + `[data-mode="dark"]`) in `src/index.css` and add a `accentX` label to each dictionary in
`src/hooks/useLanguage.tsx`.

The mascot ("Snowy") lives in `src/components/shared/VaultMascot.tsx` + `.css`: three snowballs, long
two-jointed twig arms, a scarf that uses the active accent and a beanie. Idle motion (bob, head tilt,
blink, pointer-tracked gaze, arm sway and a periodic wave) is pure CSS and falls back to a static pose
under `prefers-reduced-motion`. The `mood` prop swaps the pose: `password-focus` hides the eyes behind
mittens while a master password is typed, `password-weak` looks worried, `password-strong` smiles and
`success` jumps with sparkles. Sizes are `sm | md | lg | xl`.

## Routes

- `/` — landing page
- `/login`, `/register`, `/forgot-password` — authentication, recovery-code enrolment and reset
- `/s/:token` — public share page: decrypts the shared file with the key in the URL fragment
- `/app` — overview (live quota, recent items, recent activity)
- `/app/files` — folder/file manager: content is encrypted in the browser before upload
- `/app/qr` — QR generator, camera scanner, encrypted history
- `/app/passwords` — encrypted password vault and generator
- `/app/authenticator` — real TOTP codes (RFC 6238, 6 digits / 30 s) stored as encrypted vault items
- `/app/shares` — public share links with expiry, download caps, optional password
- `/app/settings` — profile, appearance, security (master-password rotation, recovery code, auto-lock),
  storage and device settings

Everything under `/app` is guarded by `src/components/layout/RequireVault.tsx`: it restores the
session from `sessionStorage`, asks for the master password to unlock the vault key, locks the vault
again after the idle timeout configured in Settings, and signs out through the API on request.

## Security boundaries

- The master password never leaves the browser. `PBKDF2`-derived auth and KEK values are sent to the
  API; the vault key is wrapped with the KEK and unwrapped only in memory after unlock.
- File contents, names, vault items and QR history are `AES-GCM` ciphertext on the server; the API
  validates envelopes and enforces quota but cannot decrypt anything.
- Share links carry a wrapped file key in the URL fragment, so the server sees neither the key nor
  the plaintext when serving a public download.
- Sessions are bearer tokens hashed with `TOKEN_PEPPER`; logout, device revoke and lockout policies
  are enforced server-side (`max_login_attempts`, `lockout_minutes` system settings).
- Responses ship `Content-Security-Policy: default-src 'self' … frame-ancestors 'none'`, HSTS,
  `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` and a camera-only Permissions-Policy.
- The demo accounts in `database/seed.sql` use published passwords — never ship them to production
  (finding O-11 in `docs/SECURITY_AUDIT.md`). `npm run deploy` deliberately does not seed.

## Security and readiness docs

- `docs/API_CONTRACT.md` — request/response envelopes, error codes, auth flow
- `docs/E2EE_ARCHITECTURE.md` — key hierarchy, record formats, sharing (`MV1`)
- `docs/KEY_LIFECYCLE.md` — registration, unlock, password change, recovery, rotation, deletion
- `docs/THREAT_MODEL.md` — adversaries, compromise scenarios and the residual risk register
- `docs/SECURITY_AUDIT.md` — findings with severity, evidence and residual risk
- `docs/SECURITY_FIXES.md` — what changed in each hardening pass and how it was verified
- `docs/PRODUCTION_READINESS.md` — go/no-go checklist and open product decisions
- `docs/DATABASE_PORTABILITY.md` — D1/SQLite coupling and a PostgreSQL migration outline
- `docs/E2EE_IMPLEMENTATION_PLAN.md` — phased build plan with tests and exit criteria
