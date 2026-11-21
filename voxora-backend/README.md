# Voxora Backend (Onboarding & Real-Time Messaging Service)

Local-first private WhatsApp-style messaging and calling app backend. Coordinates account onboarding, on-demand number reservation, cryptographic secret verification, offline queueing, real-time WebSockets, push wake notifications, and encrypted media relay.

---

## 🚀 Deploy to Render (Free Web Service Tier)

The repository includes a ready-to-use Render Blueprint (`render.yaml`) configured for Render's free web service tier.

### Render Dashboard Settings

When setting up via the Render Dashboard manually (or using the Blueprint):

| Setting | Value |
|---|---|
| **Service Type** | Web Service |
| **Name** | `voxora-backend` |
| **Region** | `Singapore` (closest to target users) |
| **Branch** | `main` |
| **Root Directory** | `voxora-backend` |
| **Runtime** | `Node` |
| **Build Command** | `npm install && (cd ../packages/protocol && npm install && npm run build) && (cd ../packages/shared && npm install && npm run build) && npm run build` |
| **Start Command** | `node dist/server.js` |
| **Health Check Path** | `/health` |
| **Plan** | `Free` |

---

## 🔑 Environment Variables Reference

Configure these in the **Render Dashboard > Environment** tab:

| Variable | Required | Default / Format | Description |
|---|---|---|---|
| `NODE_ENV` | Yes | `production` | Runtime mode. Enables strict security and pooler checks. |
| `PORT` | Auto | `10000` (set by Render) | Listening port. Fastify automatically binds to `0.0.0.0`. |
| `HOST` | No | `0.0.0.0` | Bound host interface. |
| `CORS_ORIGIN` | No | `*` | Permissive CORS origin for mobile app API requests. |
| `DATABASE_URL` | Yes (in prod) | `postgresql://postgres.[ref]:[pw]@aws-0-[region].pooler.supabase.com:6543/postgres` | **MUST use Supabase Connection Pooler** (see database note below). |
| `SUPABASE_URL` | Yes | `https://[ref].supabase.co` | Supabase project API URL for Storage. |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | `<secret-key>` | Supabase service-role key for encrypted media storage. |
| `SUPABASE_MEDIA_BUCKET` | No | `media` | Name of the Supabase storage bucket. |
| `MEDIA_ADMIN_SECRET` | Yes | `<64-hex-random>` | High-entropy secret for administrative media pruning. |
| `JWT_SECRET` | Yes | `<at-least-32-chars>` | Cryptographic secret for signing access tokens (`openssl rand -hex 32`). |
| `JWT_ACCESS_EXPIRATION` | No | `15m` | Lifetime of access tokens. |
| `REFRESH_TOKEN_EXPIRATION_DAYS` | No | `30` | Lifetime of refresh tokens. |
| `RESERVATION_DURATION_MINUTES` | No | `10` | Temporary reservation window for candidate numbers. |
| `ENABLE_FCM_PUSH` | No | `false` | Set to `true` when FCM service account is provided. |
| `FIREBASE_SERVICE_ACCOUNT` | No | Base64 string of JSON | Base64-encoded `serviceAccountKey.json` (`base64 -w 0 serviceAccountKey.json`). |

---

## 🗄️ Database Migrations (Run from Local Machine)

Database migrations are **NOT** executed automatically during Render deployment to prevent cold-start timeouts and migration lock contention.

> [!IMPORTANT]
> **Supabase Access Method & Connection Pooler Note:**
> Voxora connects to PostgreSQL directly using `pg.Pool` for atomic SQL operations (`SELECT ... FOR UPDATE SKIP LOCKED`), and connects to Supabase Storage via the Supabase HTTP API (`@supabase/supabase-js`).
> On Supabase's free tier, direct database connections (`db.[ref].supabase.co:5432`) are IPv6-only. Render's free tier does not support IPv6 outbound.
> **Therefore, you MUST use the Supabase Connection POOLER string** (host `aws-0-[region].pooler.supabase.com`, port `6543` / `5432` Session or Transaction mode).

### Migration Order

Run the 7 SQL migrations in alphabetical/numerical order:

1. `001_initial_onboarding.sql` — Initializes `vox_numbers` and `refresh_tokens` tables.
2. `002_messaging.sql` — Initializes `message_queue` and `blocks` tables.
3. `003_account_privacy.sql` — Adds `discoverable` status and privacy columns.
4. `004_on_demand_number_reservations.sql` — Adds reservation tokens and IP rate limiting columns.
5. `005_privacy_settings.sql` — Creates `privacy_settings` table (typing, presence, last seen).
6. `006_media_blobs.sql` — Creates `media_blobs` table for encrypted multimedia messages.
7. `007_auth_passwords_and_profiles.sql` — Migrates to Argon2id password hash, public profiles, and profile visibility.

### Wipe Legacy Test Data Command:
Existing test accounts have no password. To wipe them completely:
```bash
DATABASE_URL="postgresql://postgres.[YOUR-REF]:[YOUR-PASSWORD]@aws-0-[REGION].pooler.supabase.com:6543/postgres" npm run db:wipe
```
Or directly in Postgres SQL console:
```sql
TRUNCATE TABLE refresh_tokens, message_queue, blocks, media_blobs, privacy_settings, vox_numbers CASCADE;
```

---

## 📡 API Endpoint Reference Table

| Method | Path | Auth | Rate Limit | Description |
|---|---|---|---|---|
| `GET` | `/health` | Public | None | Fast liveness probe (< 50ms) |
| `GET` | `/health/deep` | Public | None | PostgreSQL connection check |
| `GET` | `/v1/numbers/suggest` | Public | 60/min | Suggest & reserve random available Voxora numbers |
| `POST` | `/v1/numbers/reserve` | Public | 10/min, 20/day/IP | Atomically reserve a user-chosen candidate number |
| `DELETE` | `/v1/numbers/reservation` | Public | 60/min | Release candidate number reservation |
| `GET` | `/v1/numbers/:number` | Bearer | 30/min, 100/day | Lookup number existence & public profile (if allowed) |
| `POST` | `/v1/auth/register` | Public | 20/min | Register number with password, profile & reservation token |
| `POST` | `/v1/auth/login` | Public | 30/min, Lockout | Argon2id login (revokes old sessions, terminates old WS with 4003) |
| `POST` | `/v1/auth/refresh` | Public | 60/min | Refresh token rotation with family reuse revocation |
| `POST` | `/v1/auth/logout` | Bearer/Body | None | Revoke refresh token & delete FCM token in same call |
| `PUT` | `/v1/auth/password` | Bearer | None | Change account password (revokes other sessions) |
| `GET` | `/v1/profile/me` | Bearer | None | Retrieve authenticated user's public profile |
| `PUT` | `/v1/profile` | Bearer | 10/hour | Update display name, about, and avatar descriptor |
| `GET` | `/v1/privacy` | Bearer | None | Fetch privacy & presence settings |
| `PUT` | `/v1/privacy` | Bearer | None | Update discoverable, last seen, online, typing, profile visibility |
| `PUT` | `/v1/devices/push-token` | Bearer | None | Register or update FCM push wake token |
| `GET` | `/v1/accounts/me` | Bearer | None | Fetch account info (registration timestamp, discoverable) |
| `DELETE` | `/v1/accounts/me` | Bearer | None | Permanently delete account, retire number, and wipe profile |
| `GET` | `/v1/blocks` | Bearer | None | List blocked numbers |
| `PUT` | `/v1/blocks/:number` | Bearer | None | Block target number |
| `DELETE` | `/v1/blocks/:number` | Bearer | None | Unblock target number |
| `POST` | `/v1/media/uploads` | Bearer | 30/day | Request signed upload URL for encrypted media |
| `POST` | `/v1/media/:id/complete` | Bearer | None | Finalize media upload with ciphertext SHA-256 |
| `GET` | `/v1/media/:id/download` | Bearer | None | Get temporary signed download URL for encrypted media |
| `GET` | `/v1/ws` | Token in WS | 30 msg/10s | Real-time WebSocket connection |

### Run Command from Developer Machine:

```bash
# Execute from within the voxora-backend directory
DATABASE_URL="postgresql://postgres.[YOUR-REF]:[YOUR-PASSWORD]@aws-0-[REGION].pooler.supabase.com:6543/postgres" npm run migrate
```

---

## 🧪 Post-Deploy Smoke Test (via curl)

Once your Render web service is live (`https://voxora-backend.onrender.com`), verify each layer:

### 1. Fast Liveness Check
```bash
curl -i https://voxora-backend.onrender.com/health
```
**Expected response (`200 OK` in < 50ms):**
```json
{"status":"ok"}
```

### 2. Deep Database Diagnostics Check
```bash
curl -i https://voxora-backend.onrender.com/health/deep
```
**Expected response (`200 OK`):**
```json
{"status":"ok","database":"connected","timestamp":"2026-11-20T..."}
```

### 3. Number Reservation & Suggestion API
```bash
curl -i https://voxora-backend.onrender.com/v1/numbers/suggest?count=3
```
**Expected response (`200 OK`):**
```json
{
  "numbers": ["+91 8400 123456", ...],
  "items": [
    { "number": "+91 8400 123456", "reservationToken": "...", "reservedUntil": "..." }
  ]
}
```

### 4. WebSocket Echo / Health Check
```bash
# Using websocat or wscat
wscat -c wss://voxora-backend.onrender.com/v1/ws
```
**Expected:** Socket connects immediately. If no `connection.authenticate` message is received within 5 seconds, server gracefully closes with code `4001` (Auth Timeout).

---

## 🔒 Security & Secrets Audit

- **No committed secrets**: Neither `.env` nor `firebase-service-account.json` has ever been committed to this repository. Git history verification confirmed zero leaked credentials.
- **Trust Proxy enabled**: Fastify runs with `trustProxy: true`, ensuring rate-limiting keys on real client IPs behind Render's reverse proxy (`X-Forwarded-For`).
- **Safe logging**: Server logs contain exclusively request method, path, HTTP status, and duration (`[HTTP] GET /health 200 (1ms)`). All secrets, tokens, FCM credentials, phone numbers, and message payloads are strictly excluded from output.
