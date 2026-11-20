# Voxora Backend (Onboarding Service)

Local-first private WhatsApp-style messaging and calling app backend. Coordinates account creation, number reservation, cryptographic secret verification, and push notification tokens for the onboarding flow.

---

## 🚀 Run Commands

All commands are executed inside the `voxora-backend` directory:

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.example .env

# 3. Apply SQL migrations to Supabase Postgres (optional if using DATABASE_URL)
npm run migrate

# 4. Run test suite (Vitest)
npm test

# 5. Start development server (with tsx hot-reloading)
npm run dev

# 6. Build and start production single-node process
npm run build
npm start
```

> **Note:** If `DATABASE_URL` is omitted in `.env`, the backend automatically runs in high-fidelity **In-Memory Simulation mode**, supporting the exact same atomic concurrency controls and test fixtures without requiring external services.

---

## 📡 Endpoints Table

All endpoints are prefixed with `/v1` (except `/health`). All payloads and parameters are validated using **Zod**.

| Method | Endpoint | Auth | Headers | Request / Query | Success Response | Error Codes | Description |
|---|---|---|---|---|---|---|---|
| `GET` | `/health` | None | None | None | `200 OK`<br>`{ "status": "ok", "service": "voxora-backend", "timestamp": "..." }` | - | Liveness and health check |
| `GET` | `/v1/numbers/available` | None | None | `?count=6` (1-20, default 6) | `200 OK`<br>`{ "numbers": ["+91 8400 123456", ...], "reservedUntil": "...", "items": [...] }` | `400 Bad Request`<br>`429 Rate Limit` | Atomically selects and reserves available (or expired) numbers for 10 minutes using `FOR UPDATE SKIP LOCKED`. Concurrent requests never receive the same numbers. |
| `POST` | `/v1/auth/register` | None | `Content-Type: application/json` | `{ "number": "+91 8400 123456", "secret": "<64-char-hex-secret>" }` | `201 Created`<br>`{ "number": "...", "accessToken": "...", "refreshToken": "..." }` | `400 Bad Request` (expired/unreserved)<br>`409 Conflict` (already taken)<br>`429 Rate Limit` | Registers the number with device-generated high-entropy random secret. Argon2id hashed. Issues 15m access token and 30d refresh token. |
| `POST` | `/v1/auth/login` | None | `Content-Type: application/json` | `{ "number": "+91 8400 123456", "secret": "<64-char-hex-secret>" }` | `200 OK`<br>`{ "number": "...", "accessToken": "...", "refreshToken": "..." }` | `401 Unauthorized` (generic error to prevent enumeration)<br>`429 Rate Limit` | Authenticates number using Argon2id. Uses timing-safe dummy hash comparison to prevent timing side-channel attacks on invalid numbers. |
| `POST` | `/v1/auth/refresh` | None | `Content-Type: application/json` | `{ "refreshToken": "<raw-token>" }` | `200 OK`<br>`{ "accessToken": "...", "refreshToken": "<new-raw-token>" }` | `401 Unauthorized`<br>`429 Rate Limit` | Rotates refresh token. Replay/reuse detection revokes the entire token family if a spent or revoked token is presented. |
| `PUT` | `/v1/devices/push-token` | Bearer JWT | `Authorization: Bearer <accessToken>`<br>`Content-Type: application/json` | `{ "fcmToken": "<device-fcm-token>" }` | `200 OK`<br>`{ "success": true }` | `401 Unauthorized`<br>`404 Not Found` | Updates device FCM push token for push notifications (collected on the Permissions screen). |
| `GET` | `/v1/numbers/:number` | Bearer JWT | `Authorization: Bearer <accessToken>` | None | `200 OK`<br>`{ "exists": true }` | `400 Bad Request`<br>`401 Unauthorized`<br>`429 Too Many Requests` | Cryptographic number lookup on Voxora registry. Returns `{ exists: boolean }` only; never leaks secrets, FCM tokens, or timestamps. |

---

## 🔒 Security Architecture

1. **No Passwords**: The mobile app generates a high-entropy cryptographically secure random secret directly on the device.
2. **Argon2id**: Secrets are hashed with Argon2id (`memoryCost: 64MB, timeCost: 3, parallelism: 4`). Raw secrets and hashes are never logged.
3. **Timing-Safe Login**: When an invalid or non-existent number attempts login, verification runs against a pre-computed dummy hash so response times remain indistinguishable, preventing account enumeration.
4. **Postgres Concurrency**: Available numbers are selected and reserved atomically using `SELECT ... FOR UPDATE SKIP LOCKED` inside a single `UPDATE ... RETURNING` transaction.
5. **Token Rotation & Family Reuse Detection**: Refresh tokens are stored as SHA-256 hashes with UUID `family_id` tracking. Reusing any already-spent token instantly revokes all tokens within that family.
6. **Rate Limiting**: In-memory rate limiting via `@fastify/rate-limit` protects against brute-force and number-hoarding attacks.
7. **Zero-Leak Logging**: FCM tokens, raw secrets, access tokens, and refresh tokens are excluded from all server logs.

---

## 🧪 Tests

The Vitest test suite runs 16 tests covering all edge cases:

- **Reservation Conflict**: Concurrent requests never receive the same numbers.
- **Expired Reservation Reuse**: Numbers whose 10-minute hold has elapsed are automatically reclaimed and made available.
- **Registration**: Successfully registers reserved numbers, verifies Argon2id hashing, and rejects expired reservations.
- **Duplicate Number**: Prevents re-registration of numbers with `409 Conflict`.
- **Login Success & Timing Safety**: Tests valid secret verification, generic 401 on bad secrets, and dummy hash timing mitigation on unknown numbers.
- **Refresh Rotation & Reuse Detection**: Tests rotating token exchange and verifies that reusing spent tokens revokes the entire family.
- **Device Push Token**: Validates Bearer token authorization and updates device FCM push token.
