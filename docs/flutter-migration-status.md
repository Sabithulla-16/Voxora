# Voxora Flutter Migration Status

**Last updated:** 2026-12-19  
**Scope:** Android and iOS Flutter client; the existing Expo client and backend
remain in place.

## Current snapshot

- **Route inventory:** 45 of 45 routes have a partial Flutter implementation;
  0 routes remain untouched.
- **Parity:** No route has completed visual and functional parity verification.
  Partial implementation and passing tests are not release readiness.
- **Verification:** `flutter analyze` passes, all 101 Flutter tests pass,
  `flutter build apk --debug` succeeds, and `flutter build apk --release`
  succeeds (`77.4 MB`, currently debug-signed).
- **Branding & Android manifest:** Expo brand icons and splash assets are
  copied into `flutter_app/assets/`, configured as Android adaptive launcher
  icons and `#101114` native splash screen, shown on `StartupScreen`, with
  `INTERNET`, `RECORD_AUDIO`, and `CAMERA` permissions and label `Voxora`.
- **Not verified:** iOS build, Android/iOS device behavior, real-backend
  interoperability, production data continuity, and store release readiness.
- **Web:** Not part of the current Android/iOS migration scope; the Flutter
  project has no web platform scaffold.

## Implemented or partially ported

### Flutter foundation and account

- Flutter application shell, GoRouter navigation, Voxora light/dark themes,
  secure session storage, API access, and account-scoped Drift database.
- Partial welcome, sign-in, Voxora number selection/reservation, registration,
  session restore/refresh, registration completion, onboarding permissions
  education/request, password change, logout (keep or erase local data),
  two-step account deletion, and revoked/signed-in-elsewhere session dialogs.
- Partial My Profile and Edit Profile screens synced with `GET /v1/profile/me`
  and `PUT /v1/profile`, plus local `local_settings` persistence.
- Local Chats and Contacts navigation and searchable lists.

### Messaging and conversations

- Local conversation/message history, paginated loading, text send/receive,
  WebSocket transport, offline outbox/retry, and delivery/read status.
- Read-receipt preference, message search/details, typing indicators, and
  active-chat presence. Typing privacy is locally persisted and synchronized
  with reconnect retry.
- Text forwarding to contacts/recent conversations.
- Opt-in sender-side HTTPS link previews. Preview fetching is skipped for
  blocked recipients; responses and embedded images are bounded, redirects
  remain HTTPS, and metadata is cached locally. Receivers render validated
  metadata and embedded images without contacting the linked website.

### Contacts and privacy

- Local contact search/add, authenticated number lookup, contact profile
  editing/removal, server profile refresh (preserving local nicknames), and
  conversation start.
- Local-first blocked-contact management with server synchronization and
  guards on messages and preview fetching.
- Partial Privacy settings for read receipts, typing indicators, and link
  previews; server sync exists for typing privacy.
- Partial Appearance (light/dark/system theme mode), Notifications (alerts,
  sound, vibrate, preview mode), Storage & Data (DB/media/cache sizes, cache and
  media cleanup, auto-download preferences), Calling & Network / Call Diagnostics
  settings, and Security (App Lock with SHA-256 hashed 4-digit PIN, launch and
  resume PIN gate via `AppLockGate`, auto-lock timeout, screen security and
  incognito keyboard preferences).
- Local call history (`CallsScreen` with filters/search), `CallDetailsScreen`,
  `ActiveCallScreen`, `IncomingCallScreen`, and `VideoCallScreen` UI shells;
  `CallSignalingClient` bridged to `WebSocketMessageTransport` (`callEvents` and
  `sendRawEvent`); `GET /health` check on `VoxoraApi`; and
  `/v1/devices/push-token` REST API methods. Live WebRTC media and push/local
  notification delivery remain pending Phase 6 device spikes.
- Root/layout/redirect routes (`/`, `/splash`, `/tabs`, `/onboarding`,
  `/onboarding/splash`, `/chats/index`, `/contacts/index`, `/settings/index`)
  are mapped in `VoxoraApp` GoRouter.
- Live backend URL matches Expo (`https://voxora-backend-cblo.onrender.com`,
  overridable with `--dart-define=VOXORA_API_URL=...`). A live ping to `/health`
  returned HTTP `429 Too Many Requests` (reachable, rate-limited at test time).

### Attachments and document viewing

- Partial photo/document selection, encrypted signed-URL transfers, checksum
  checks, local attachment persistence, retry, and incoming media handling.
- Forwarding downloaded photo/document attachments with a fresh encryption key
  and upload.
- Local photo viewing with swipe/zoom, bounded local text previews (1 MB), and
  local PDF rendering (10 MB).
- Unsupported document types remain unavailable for in-app preview.
- Partial voice messaging: microphone permission handling (including Open Settings
  for permanent denial), AAC `.m4a` recording with pause/resume, 1s minimum
  discard, 5m hard cap, 48-bar waveform metering, encrypted `audio/m4a` upload
  (2 MB limit), and `VoiceMessageBubble` playback with seek, 1x/1.5x/2x speed,
  and listened-state persistence. Real-device audio hardware, permissions, and
  live-backend voice interoperability remain unverified.

## Remaining work

### Feature parity

- Remaining onboarding/account flows: account switching and complete
  startup/navigation parity.
- Remaining contact/profile behavior, including call shortcuts. Address-book
  import is absent from the Expo source and is not counted as migration parity.
- Calling and notification phases have not started: voice/video calls, call
  history, signaling and controls, push/local notifications, and background
  behavior.
- Complete remaining privacy semantics, OS screen-security flag enforcement,
  accessibility, and all loading/empty/error/confirmation states.
- Complete route-by-route visual and functional comparison against Expo.

### Verification and release gates

- Test current media, voice-message, link-preview, and PDF behavior on real
  Android and iOS devices with the live backend; cover offline/restart,
  permissions, failures, and storage cleanup.
- Build and validate iOS on macOS, including plugin integration and the iOS 13
  deployment target.
- Confirm message queue recovery, database upgrade/data continuity, production
  bundle identifiers/signing, and store upgrade strategy.
- Run full regression, accessibility, performance, security, and release QA;
  prepare staged rollout and rollback before retiring Expo.

## Known limitations and cautions

- Link previews are disabled by default, matching the Expo privacy setting.
- The Expo-compatible Base64-before-encryption media format expands payloads;
  ciphertext can hit backend object limits before the source file reaches its
  advertised size cap.
- The development application identifier is `com.voxora.voxora`; do not use it
  for a store release without confirming the existing production identifier.
- The passing analyzer, tests, and Android debug build validate only the
  covered code paths. They do not prove complete behavior, visual parity, or
  production readiness.

## Detailed tracking

- Route checklist and phase gates: [flutter-migration-plan.md](./flutter-migration-plan.md)
- Phase summary: [flutter-migration-phases.md](./flutter-migration-phases.md)
- Dated implementation and verification log: [flutter-migration-worklog.md](./flutter-migration-worklog.md)
