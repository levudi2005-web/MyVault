# API Contract

The frontend uses versioned `/api/v1/` paths and explicit request/response types. Current UI operations are local demos; no backend requests are made.

- `POST /api/v1/auth/login`
- `POST /api/v1/auth/register`
- `POST /api/v1/auth/recover`
- `GET /api/v1/files`
- `POST /api/v1/qr`
- `GET /api/v1/passwords`
- `GET /api/v1/authenticator`
- `GET /api/v1/shares`
- `GET /api/v1/settings`

Response payloads use `ApiResponse<T>` while API errors use `ApiErrorBody`.
