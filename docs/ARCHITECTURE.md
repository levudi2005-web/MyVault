# MyVault Architecture

MyVault is a React SPA built with Vite and TypeScript. It uses React Router for navigation and a centralized REST API service layer.

## API boundary

- UI components call feature services.
- Current feature services are mock/local implementations under `src/services/mock/`.
- The REST client lives at `src/services/api/client.ts`.
- API paths are versioned through `src/services/api/endpoints.ts` with `/api/v1/`.
- Mock/local service modules can be replaced with API-backed implementations.
- Components must not import mock data directly.

## Local demo persistence

- File metadata, QR history, language choice, and settings use local storage.
- Uploaded file blobs use IndexedDB in the current browser.
- Password entries are kept in module memory and are cleared on reload.
- Authenticator secrets are neither requested nor stored. OTP values are simulated.
- Share links are fake local demo values and do not provide public access.

## Planned backend

The future backend will use Node.js, Fastify, MariaDB, and Cloudflare R2. The browser will communicate only with the REST API. Private encryption keys must remain in the client.
