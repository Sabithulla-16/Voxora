# Voxora

A local-first, private messaging and calling app for Android and iOS.

Voxora pairs an **Expo / React Native** client (offline-first SQLite storage, end-to-end media pipeline, WebRTC voice & video calls) with a **Fastify + PostgreSQL** backend that handles account onboarding, Voxora number reservation, authentication, offline message queueing, real-time WebSockets, push wake-ups, and encrypted media relay.

> **Security honesty note:** the protocol treats message and media payloads as opaque ciphertext and the server never parses or logs them, but the client-side `messageCrypto` layer is currently a Base64 envelope, **not** true end-to-end encryption. Real E2EE (Signal-style prekeys / Double Ratchet) is planned. Do not advertise the app as end-to-end encrypted until that lands.

---

## Table of Contents

- [Features](#features)
- [Repository Structure](#repository-structure)
- [Tech Stack](#tech-stack)
- [Prerequisites](#prerequisites)
- [Quick Start](#quick-start)
  - [1. Backend](#1-backend)
  - [2. Mobile App](#2-mobile-app)
- [Configuration](#configuration)
  - [Client](#client)
  - [Backend](#backend)
- [Scripts](#scripts)
- [Testing & CI](#testing--ci)
- [Deployment](#deployment)
- [Documentation](#documentation)
- [Project Status & Limitations](#project-status--limitations)
- [License](#license)

---

## Features

**Onboarding & Account**
- Choose and reserve a Voxora number from server-suggested or user-picked candidates (10-minute reservation window)
- Register with a profile and password (Argon2id hashed on the backend)
- Login, refresh-token rotation with family reuse detection, logout (keep or erase local data), password change, and two-step account deletion
- Single-session enforcement: signing in elsewhere terminates old sessions with a dedicated WebSocket close code

**Messaging**
- Local-first conversation and message history stored in per-account SQLite databases
- Real-time text messaging over WebSockets with offline queue, acks, delivery/read receipts, and retry
- Typing indicators and active-chat presence (privacy-aware)
- Link previews: opt-in, sender-side, HTTPS-only, bounded, and cached locally
- Message search, message details, forwarding (up to 5 chats), and share sheets

**Media & Voice**
- Encrypted photo and document attachments via Supabase signed upload/download URLs with SHA-256 ciphertext verification
- In-app media viewer (swipe/zoom), bounded local text preview (1 MB), local PDF rendering
- Voice messages: AAC `.m4a` recording with pause/resume, waveform metering, playback with seek and 1× / 1.5× / 2× speed

**Contacts & Privacy**
- Contact lookup by Voxora number, local nicknames, profile refresh
- Server-synced blocked contacts with guards on sends and preview fetches
- Privacy controls for discoverable status, last seen, online, typing, and profile visibility; read-receipt preference

**Calling**
- One-to-one WebRTC voice and video calls with a server-side call signaling state machine (`call.invite`, `call.ringing`, `call.accept`, `call.decline`, `call.end`, ICE exchange)
- STUN/TURN credentials served by the backend (Cloudflare TURN supported)
- Call history, call details, diagnostics, and network/calling settings
- Incoming call ringing while backgrounded/killed via FCM data wake + full-screen intent

**Notifications & Security**
- Push notifications via Firebase Cloud Messaging (optional, disabled by default)
- App Lock with a hashed 4-digit PIN, auto-lock timeout, and screen-security preference
- Light / dark / system theming and full settings hub (Appearance, Notifications, Storage & Data, Privacy, Security, Calling)

---

## Repository Structure

```text
voxora/
├── app/                    # Expo Router routes (screens + layouts)
│   ├── (tabs)/             # Chats, Contacts, Calls, Settings tabs
│   ├── onboarding/         # Welcome, number selection, profile setup, login
│   ├── chats/              # Conversations, media viewer, document preview, forwarding
│   ├── calls/              # Active, incoming, video, call details
│   ├── contacts/           # Add contact, contact profile
│   └── settings/           # Account, privacy, security, storage, calling, etc.
├── src/
│   ├── components/         # Shared UI primitives and dialog/confirm helpers
│   ├── contexts/           # App-wide React context
│   ├── database/           # SQLite setup + repositories (messages, contacts, calls, …)
│   ├── services/           # API client, crypto, websocket, calling, media, notifications
│   ├── theme/              # Design tokens and brand theme
│   ├── types/              # Shared client types
│   └── utils/
├── packages/
│   ├── protocol/           # @voxora/protocol — Zod schemas for the WS protocol
│   └── shared/             # @voxora/shared — shared auth/number/profile helpers
├── voxora-backend/         # Fastify API + WebSocket server
│   ├── src/routes/         # auth, numbers, profile, privacy, blocks, media, calls, ws, …
│   ├── src/services/       # auth, queue, call, turn, storage, cleanup, FCM, lockout
│   ├── src/db/migrations/  # 7 ordered SQL migrations
│   ├── src/ws/             # Connection manager + message handler
│   └── tests/              # Vitest suites
├── plugins/                # Expo config plugins (notification icons)
├── scripts/                # Asset generation and tooling
├── tests/                  # Client-side unit tests
├── docs/                   # Protocol spec, error-handling audit, Flutter migration trackers
├── assets/                 # Icons, splash, sounds, brand assets
├── flutter_app/            # Experimental parallel Flutter client (gitignored)
├── app.json                # Expo configuration
├── docker-compose.yml      # Self-host backend + optional Postgres profile
├── render.yaml             # Render Blueprint (free web service tier)
└── .github/workflows/ci.yml
```

---

## Tech Stack

| Layer | Technologies |
|---|---|
| Mobile client | Expo SDK 58, React Native 0.88, React 19.3, Expo Router, TypeScript 6 |
| Storage (client) | `expo-sqlite` (per-account), `expo-secure-store` for session tokens |
| Media & audio | `expo-image-picker`, `expo-file-system`, `expo-audio`, `expo-crypto` (AES-GCM), `expo-media-library` |
| Calling | `react-native-webrtc`, `@config-plugins/react-native-webrtc`, STUN/TURN |
| Notifications | `expo-notifications`, Firebase Cloud Messaging, `react-native-notify-kit` |
| Backend | Node.js ≥ 20, Fastify 5, `@fastify/websocket`, `@fastify/rate-limit`, Zod, Argon2id, JWT, `pg` |
| Backend storage | PostgreSQL (Supabase pooler or self-hosted), Supabase Storage for encrypted blobs |
| Backend extras | `firebase-admin` (FCM push), Cloudflare TURN, optional Wit.ai transcription |
| Tooling | ESLint (Expo config), Vitest, tsx, Docker, PM2/Caddy (VM deploy), GitHub Actions |

---

## Prerequisites

- **Node.js ≥ 20** and npm
- **Android Studio** (Android SDK + emulator) and/or **Xcode on macOS** (iOS)
- **PostgreSQL** database (Supabase, local Docker, or another host) for the backend
- Optional: Expo Go will **not** work — `react-native-webrtc` and other native modules require a development build (`npx expo run:android|ios` or EAS Build)

---

## Quick Start

> This is an npm project (no Bun lockfile). Use `npx` / `npm`.

### 1. Backend

```bash
cd voxora-backend
cp .env.example .env              # fill in DATABASE_URL, JWT_SECRET, Supabase keys
npm install
npm run migrate                   # runs the 7 SQL migrations in order
npm run dev                       # tsx watch on http://localhost:3000
```

Verify it's alive:

```bash
curl http://localhost:3000/health
curl http://localhost:3000/health/deep
```

> Leaving `DATABASE_URL` empty runs the backend with an in-memory simulation for local dev/testing only.
> On Supabase's free tier you **must** use the connection pooler string (port `6543`), because direct connections are IPv6-only.

### 2. Mobile App

From the repository root:

```bash
npm install
# Build workspace packages if needed
npm run build --prefix packages/shared
npm run build --prefix packages/protocol

# Point the app at your backend
export EXPO_PUBLIC_API_URL=http://<your-lan-ip>:3000

# Run a development build (not Expo Go)
npm run android
# or, on macOS:
npm run ios
```

Development defaults: web on `http://localhost:3000`, devices on a LAN IP if `EXPO_PUBLIC_API_URL` is not set; release builds default to the HTTPS production domain.

---

## Configuration

### Client

| Variable | Required | Description |
|---|---|---|
| `EXPO_PUBLIC_API_URL` | No | Backend base URL (no trailing slash). Read at build time by `src/services/api/client.ts`. |

### Backend

See `voxora-backend/.env.example` and `voxora-backend/README.md` for the full reference and rate-limit details.

| Variable | Required | Default | Description |
|---|---|---|---|
| `NODE_ENV` | Yes (prod) | `production` | Runtime mode |
| `PORT` | No | `3000` (`10000` on Render) | Listen port |
| `HOST` | No | `0.0.0.0` | Bind interface |
| `CORS_ORIGIN` | No | `*` | Allowed CORS origin |
| `DATABASE_URL` | Yes (prod) | — | PostgreSQL connection string (use pooler on Supabase) |
| `SUPABASE_URL` | Yes | — | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | — | Service-role key for media storage |
| `SUPABASE_MEDIA_BUCKET` | No | `media` | Storage bucket name |
| `MEDIA_ADMIN_SECRET` | Yes | — | Secret for admin media pruning |
| `JWT_SECRET` | Yes | — | Signing secret (≥ 32 chars, e.g. `openssl rand -hex 32`) |
| `JWT_ACCESS_EXPIRATION` | No | `15m` | Access token lifetime |
| `REFRESH_TOKEN_EXPIRATION_DAYS` | No | `30` | Refresh token lifetime |
| `RESERVATION_DURATION_MINUTES` | No | `10` | Number reservation window |
| `ENABLE_FCM_PUSH` | No | `false` | Enable FCM push wake-ups |
| `FIREBASE_SERVICE_ACCOUNT` | No | — | Path to or base64-encoded Firebase service account JSON |
| `CF_TURN_KEY_ID` / `CF_TURN_API_TOKEN` | No | — | Cloudflare TURN credentials for WebRTC relay |
| `WIT_AI_TOKEN` | No | — | Optional speech-to-text provider for `/v1/transcribe` |

**Never commit** `.env`, `google-services.json`, or `firebase-service-account.json` — they are already gitignored.

---

## Scripts

### Root

| Command | Description |
|---|---|
| `npm start` | Start Expo dev server |
| `npm run android` | Build and run on Android (`expo run:android`) |
| `npm run ios` | Build and run on iOS (`expo run:ios`) |
| `npm run web` | Start Expo web |
| `npm run lint` | Run ESLint (`expo lint`) |
| `npm run typecheck` | TypeScript check (`tsc --noEmit`) |
| `npm test` | Client unit tests + backend Vitest suite |
| `npm run generate-assets` | Regenerate brand/icon assets |

### Backend (`voxora-backend/`)

| Command | Description |
|---|---|
| `npm run dev` | Watch-mode dev server (`tsx watch src/server.ts`) |
| `npm run build` | Build workspace packages, compile TypeScript, copy migrations to `dist/` |
| `npm start` | Run compiled server (`node dist/server.js`) |
| `npm test` | Run Vitest suites |
| `npm run migrate` | Run pending SQL migrations |
| `npm run migrate:prod` | Run compiled migrations |
| `npm run db:wipe` | Wipe legacy test data |

---

## Testing & CI

- **Client:** `npx tsc --noEmit` and `npx tsx tests/appError.test.ts`
- **Backend:** `npm test --prefix voxora-backend` (Vitest: auth, numbers, lookup, messaging, media, privacy/presence, calls, devices, notifications, profile, trust-proxy rate limiting)
- **CI:** `.github/workflows/ci.yml` runs install → shared package build → typecheck → app tests → backend install/build/tests on every push and PR to `main`/`master`.

---

## Deployment

- **Render (free tier):** `render.yaml` is a ready Blueprint targeting `voxora-backend`, region Singapore, health check `/health`. Migrations are intentionally **not** run during deploy — run `npm run migrate` locally against the production `DATABASE_URL`.
- **Docker Compose:** `docker compose up -d` builds and runs the backend; add `--profile with-db` to also start a self-hosted PostgreSQL 16 container.
- **VM:** See `voxora-backend/VM_DEPLOY.md` and `voxora-backend/deploy/` (Docker, PM2, Caddy, systemd).

For the API endpoint reference, environment table, migration order, and post-deploy smoke tests, see [`voxora-backend/README.md`](./voxora-backend/README.md).

---

## Documentation

| Document | Contents |
|---|---|
| [`docs/protocol.md`](./docs/protocol.md) | WebSocket messaging protocol: handshake, close codes, events, receipts, queue sync, call signaling |
| [`docs/feedback.md`](./docs/feedback.md) | Error handling, dialog/confirm system, and destructive-action audit |
| [`voxora-backend/README.md`](./voxora-backend/README.md) | Backend deployment, env vars, migrations, API table, smoke tests |
| [`docs/flutter-migration-status.md`](./docs/flutter-migration-status.md) | Parallel Flutter client progress and remaining gates |
| [`docs/flutter-migration-plan.md`](./docs/flutter-migration-plan.md) | Flutter parity route checklist and phase plan |
| [`docs/flutter-migration-phases.md`](./docs/flutter-migration-phases.md) | Phase-by-phase status table |
| [`docs/flutter-migration-worklog.md`](./docs/flutter-migration-worklog.md) | Dated implementation and verification log |
| [`flutter_app/MIGRATION.md`](./flutter_app/MIGRATION.md) | Flutter migration notes |

---

## Project Status & Limitations

- **Encryption:** message payloads are opaque to the server, but true E2EE is not yet implemented (see note at top).
- **Flutter client (`flutter_app/`):** experimental parallel implementation. It is **gitignored**, has partial route coverage (45/45 routes partially ported, 0 fully verified), passes `flutter analyze` and ~101 tests, and builds Android debug APKs, but live WebRTC media, notifications, iOS builds, and real-device/live-backend parity remain unverified. The Expo client is the working app.
- **Media size:** Base64-before-encryption expands payloads, so ciphertext can hit backend object limits before the advertised source file cap.
- **Address-book import** is not implemented.
- **Native folders (`ios/`, `android/`)** are generated artifacts (Continuous Native Generation) — configure native behavior via `app.json` and config plugins, not by hand.

---

## License

MIT — see [`LICENSE`](./LICENSE). Note that the current `LICENSE` file is the unmodified Expo template; update the copyright holder before distributing.
