# Voxora Flutter Migration Plan

## Implementation status

- The parallel Flutter project is scaffolded in `flutter_app/` for Android and
  iOS; the Expo client and backend remain unchanged.
- Flutter has partial onboarding, account-scoped session restore and database
  migrations, a four-tab shell, searchable local Chats and Contacts lists, and
  local contact verification/add/profile editing. The local-contact picker
  starts conversations and reuses an existing thread by normalized number;
  contact profiles also have a Message action. Conversation history and text
  send/receive use the existing WebSocket protocol and local pending outbox.
- Read receipts are partially migrated: the persisted privacy toggle defaults
  on, gates receipts sent on conversation entry and while the conversation is
  active, and hides incoming read-status updates while disabled. Settings now
  has a minimal Privacy route. Conversation message search and message details
  are implemented; typing indicators and active-chat presence use the existing
  WebSocket protocol. Typing privacy preferences synchronize with the existing
  server API, retain pending/error state, and retry after authentication or
  reconnect. Blocking is locally persisted and synchronized with the existing
  block API; blocked contacts can be managed from Settings, and locally blocked
  recipients are guarded from new sends and outbox replay. These are partial
  implementations and have not received live backend end-to-end verification.
  Text messages can be forwarded to recent chats or saved contacts; the
  forwarded flag is retained locally and blocked recipients are unavailable.
  The Shared Media flow lists local photos and documents, opens local photos in
  a swipeable/zoomable viewer, and previews supported local text files up to
  1 MB and local PDFs up to 10 MB. Link previews can be enabled in Privacy.
  When enabled, the sender fetches metadata for the first HTTPS link only;
  fetching is skipped for blocked recipients, redirects must remain HTTPS,
  responses and embedded images are bounded, and metadata is cached locally.
  Receivers render only embedded data images and never fetch the linked page;
  opening a link requires an explicit tap. Voice-message recording, playback,
  permissions, and encrypted `audio/m4a` upload are partially implemented with
  fake-backend unit and widget tests, pending real-device and live-backend
  verification.
  Photo and document transfer has partial signed-URL upload/download, local
  persistence, retry, and downloaded-attachment forwarding with fresh
  encryption keys. Address-book import is not implemented in the Expo source
  and is not counted as migration parity. The Expo client and backend remain
  unchanged.
- Route coverage is **45 of 45 partially implemented, 0 untouched, and none
  fully verified at parity**. `flutter analyze` passes, all 101 Flutter tests
  pass, and an Android debug APK builds with the PDF viewer and audio plugins. No
  device or live-backend test was performed; an iOS build cannot be run from
  this Windows environment.
- Track phase-by-phase status in [flutter-migration-phases.md](./flutter-migration-phases.md)
  and dated implementation sessions in
  [flutter-migration-worklog.md](./flutter-migration-worklog.md).
- No Expo source files were changed as part of the Flutter migration.
- The scaffold currently uses the development application identifier
  `com.voxora.voxora`. Do not use it for a store release; verify signing and
  existing store identifiers before configuring production upgrade IDs.

## 1. Goal and boundaries

Replace the Expo/React Native mobile client with a Flutter client that reaches
feature parity across the current app. Keep the existing backend, REST APIs,
WebSocket event protocol, account system, and deployed services unchanged unless
a separately approved change is required.

### Planning assumptions

- Android and iOS are in scope. The current Expo configuration includes both.
- Web is not included in the initial Flutter migration. Confirm whether web
  support is required before implementation.
- Build the Flutter client beside the current client; do not remove or overwrite
  the Expo app until the Flutter release has passed parity and migration gates.
- Preserve existing account and message behavior. Do not silently change
  protocol semantics, privacy behavior, or security claims during the port.
- Flutter plugin and SDK versions are provisional. Validate maintenance,
  platform support, and compatibility in the technical spike before adopting
  them.

## 2. Current app inventory

There are 45 `.tsx` route/layout files under `app/`. The routes below are the
screen-parity checklist; layouts and redirects also need equivalent behavior.
`[~]` means a partial Flutter slice exists but is not at parity; `[x]` is
reserved for a route whose functional and visual parity has been verified.

### App shell and navigation

- [~] `app/_layout.tsx` - root `VoxoraApp` router, theme notifier, `AppLockGate`, and shell
- [~] `app/index.tsx` - `/` redirects to `/startup`
- [~] `app/splash.tsx` - `/splash` redirects to `/startup`
- [~] `app/(tabs)/_layout.tsx` - primary tab navigation
- [~] `app/(tabs)/index.tsx` - `/tabs` redirects to `/chats`
- [~] `app/(tabs)/chats.tsx` - searchable, local conversation dashboard
- [~] `app/(tabs)/contacts.tsx` - searchable local contacts directory
- [~] `app/(tabs)/calls.tsx` - local call history list with All/Missed/
      Incoming/Outgoing filters and search; live calling remains pending
- [~] `app/(tabs)/settings.tsx` - minimal settings hub linking to Privacy

### Onboarding and account access

- [~] `app/onboarding/_layout.tsx` - onboarding route group (`/onboarding` redirects to `/welcome`)
- [~] `app/onboarding/splash.tsx` - `/onboarding/splash` redirects to `/startup`
- [~] `app/onboarding/welcome.tsx` - welcome and entry choices
- [~] `app/onboarding/login.tsx` - sign in
- [~] `app/onboarding/number-selection.tsx` - Voxora number selection
- [~] `app/onboarding/profile-setup.tsx` - profile setup and avatar
- [~] `app/onboarding/registration-success.tsx` - registration completion
- [~] `app/onboarding/permissions.tsx` - permission education and requests
      for notifications, microphone, and camera (non-blocking)

### Chats and media

- [~] `app/chats/_layout.tsx` - chat route group (`/chats/index` redirects to `/chats`)
- [~] `app/chats/new-message.tsx` - searchable saved-contact picker and
      authenticated Voxora number lookup; verified results can be messaged or
      saved, and existing threads are reused
- [~] `app/chats/[number].tsx` - paginated local history, date grouping, and
      local unread clearing and text send/receive/retry; preference-gated
      read receipts, typing/presence, and opt-in sender-side HTTPS previews;
      long-press forwarding, partial photo/document transfer, and partial voice
      recording/playback; remaining in-chat actions and full parity remain
      pending
- [~] `app/chats/[number]/info.tsx` - local message details and delivery/read
      status; full parity and end-to-end verification remain pending
- [~] `app/chats/[number]/search.tsx` - debounced, paginated local message
      search and result navigation; full parity remains pending
- [~] `app/chats/forward.tsx` - select a recent chat or saved contact and
      forward text and locally downloaded media with fresh encryption;
      undownloaded media remains unavailable
- [~] `app/chats/shared-media.tsx` - local photo/document listing and photo
      viewing and supported text/PDF previews, with partial photo/document
      transfer; selection/deletion and full parity remain pending
- [~] `app/chats/media-viewer.tsx` - local photo gallery with swipe and zoom;
      remote media and full parity remain pending
- [~] `app/chats/document-preview.tsx` - bounded local text and PDF preview;
      sharing and full parity remain pending

### Contacts

- [~] `app/contacts/_layout.tsx` - contacts route group (`/contacts/index` redirects to `/contacts`)
- [~] `app/contacts/add.tsx` - self-number-safe registry lookup and local save
- [~] `app/contacts/[number].tsx` - local contact profile, edit, remove, and
      server profile refresh (preserving local nickname); Message shortcut and
      server-synchronized block/unblock; calls remain pending

### Calling

- [~] `app/calls/active.tsx` - active voice-call UI shell (status/timer, mute,
      speaker, end); WebRTC media remains pending Phase 6
- [~] `app/calls/incoming.tsx` - incoming-call UI shell (caller info,
      voice/video label, accept/decline); WebRTC/push wake remains pending
- [~] `app/calls/video.tsx` - video-call UI shell (local/remote surfaces,
      mute, camera toggle/switch, speaker, end); WebRTC media remains pending
- [~] `app/calls/[id].tsx` - local call details, contact call history,
      Message shortcut, and Clear Call History confirmation

### Settings and account management

- [~] `app/settings/_layout.tsx` - settings route group (`/settings/index` redirects to `/settings`)
- [~] `app/settings/profile.tsx` - own profile view synced with
      `GET /v1/profile/me` and local `local_settings` storage
- [~] `app/settings/edit-profile.tsx` - edit display name, about, and avatar
      descriptor (`PUT /v1/profile`) with unsaved-changes confirmation; photo
      avatar upload/crop remains pending
- [~] `app/settings/account.tsx` - account details (`GET /v1/accounts/me`),
      password change (`PUT /v1/auth/password`), logout with keep/erase local
      data, and two-step account deletion (`DELETE /v1/accounts/me`)
- [~] `app/settings/appearance.tsx` - persisted light/dark/system theme mode
      wired to `VoxoraApp`
- [~] `app/settings/notifications.tsx` - persisted notification, sound,
      vibration, and preview-mode preferences; push/local delivery remains
      pending Phase 6
- [~] `app/settings/privacy.tsx` - locally persisted read-receipt preference
      and server-synchronized typing-indicator preference with reconnect retry;
      other privacy preferences remain pending
- [~] `app/settings/security.tsx` - App Lock toggle with SHA-256 hashed
      4-digit PIN setup/verify/change, auto-lock timeout, screen security, and
      incognito keyboard preferences; resume lock gate and OS flag enforcement
      remain pending
- [~] `app/settings/blocked.tsx` - locally persisted and server-synchronized
      blocked contacts with unblock actions; full backend behavior remains
      unverified
- [~] `app/settings/storage.tsx` - DB/media/cache size inspection, cache and
      media cleanup, and auto-download preferences
- [~] `app/settings/calling.tsx` - persisted low-data, always-relay, and
      video speaker-default preferences; WebRTC integration remains pending
- [~] `app/settings/call-troubleshoot.tsx` - signaling state, mic/camera
      permission checks, Open Settings shortcut, and troubleshooting tips

## 3. Functional parity scope

Treat these as end-to-end capabilities, not just visible screens. Each must
continue to work across navigation, app restarts, network changes, and relevant
OS permission/lifecycle events.

### Shared app foundations

- Recreate the Voxora visual system, responsive layouts, typography, icons,
  light/dark/system theme behavior, avatars, reusable controls, dialogs, toasts,
  loading/empty/error states, offline banners, and haptics.
- Reuse brand assets from `assets/`; verify fonts, SVGs, splash, launcher icons,
  notification icons, and notification sound on both platforms.
- Match route guards, deep links, back behavior, tab state, keyboard handling,
  safe areas, status/navigation bars, and app resume behavior.
- Port structured error handling, server wake/health feedback, and user-facing
  recovery paths.

### Identity, sessions, and contacts

- Sign in, registration, Voxora number validation/formatting and selection,
  profile creation/editing, avatar selection, secure session storage, refresh,
  logout, account deletion, and revoked/signed-in-elsewhere handling.
- Contacts list, contact lookup/verification, add contact, profile, presence
  visibility, and blocking/unblocking.
- Preserve shared validation rules currently in `packages/shared`; port them
  into Dart with shared test vectors rather than maintaining divergent rules.

### Messaging and local data

- Conversation list and detail; send/receive, offline queue/retry, sync and
  acknowledgement, delivery/read receipts, typing indicators, and live presence.
- Text search, message info, forwarding, shared media, document preview, link
  previews, image/document attachments, file transfer progress/failure/retry,
  voice recording/playback, and playback controls.
- SQLite persistence and migrations for contacts, blocked numbers, conversations,
  messages, pending messages, settings, attachments, calls, and link previews.
- Per-account database selection, account switching/cleanup, indexes, data
  retention, and synchronization after reinstall or lost local state.

### Calling and notifications

- Voice/video call signaling and WebRTC media; incoming/outgoing/ringing/
  accepted/declined/cancelled/ended/failed paths; ICE candidate exchange;
  mute, speaker route, camera enable/disable, camera flip, and remote/local
  rendering.
- Preserve relay-only and lower-data call preferences, TURN credential
  retrieval, call history, call diagnostics, and call quality/error reporting.
- Push and local notifications, notification permissions/preferences, incoming
  call presentation, notification tap routing, and background/resume behavior.
- Validate Android foreground-service/audio/camera behavior and iOS background,
  audio-session, and incoming-call requirements separately.

### Settings and privacy

- Profile, appearance, notifications, privacy, security/app lock, blocked
  contacts, storage/data cleanup, call/network settings, account lifecycle, and
  troubleshooting.
- Preserve server privacy semantics, especially blocked-user behavior, presence
  visibility, last-seen hiding, and anti-enumeration behavior.

## 4. Target architecture and compatibility rules

Proposed Flutter structure:

```text
flutter_app/
  lib/
    app/                 # bootstrap, router, app-level providers
    core/                # theme, errors, networking, secure storage, utilities
    features/
      auth/
      chats/
      contacts/
      calls/
      settings/
    data/                # API, WebSocket, SQLite, repositories
  test/
  integration_test/
```

Use feature-oriented Dart modules with explicit repository/service boundaries.
Choose routing, state management, and persistence libraries during the spike;
possible starting points are `go_router`, Riverpod, and SQLite-backed storage.
The exact packages are not approved until Android/iOS plugin support and
maintenance are checked.

Compatibility requirements:

1. Keep REST endpoints, authentication lifecycle, JSON fields, WebSocket event
   names, limits, queue semantics, and call signaling unchanged. `docs/protocol.md`
   and `packages/protocol/src/index.ts` are the primary protocol references.
2. Port the client/server shared validation rules and protocol schemas as Dart
   validators with golden test vectors. Keep the existing TypeScript package
   authoritative for the backend unless a coordinated contract change is
   approved.
3. Keep the existing SQLite schema/file/account naming compatible where
   possible. Prove an in-place upgrade can read existing user data before
   promising database continuity. If it cannot, use a deliberate migration or
   server resync strategy with user-safe rollback.
4. The current `src/services/crypto/messageCrypto.ts` explicitly describes its
   Base64 serialization as a placeholder, not end-to-end encryption. Do not
   claim the Flutter port provides E2EE. Preserve wire compatibility if needed;
   any real cryptography design is a separate security project with its own
   protocol, key lifecycle, threat model, and rollout plan.
5. Keep account identifiers, Android application ID, iOS bundle ID, signing,
   push credentials, deep-link scheme, and backend configuration stable where
   required for store upgrades and data continuity. Validate this before release.

## 5. Migration phases and exit gates

### Phase 0 - Baseline and decisions

- Freeze the route/capability inventory in sections 2 and 3.
- Record current Android and iOS behavior, screenshots, permissions, deep links,
  network failure cases, and representative database state.
- Capture API/WebSocket fixtures and run existing backend/protocol/app tests.
- Decide whether web is in scope, whether old local data must survive an app
  upgrade, supported OS/device versions, and the intended visual-parity level.

**Exit gate:** each listed screen and capability has an owner/test case, and the
release/data migration constraints are documented.

### Phase 1 - Flutter feasibility spikes (highest risk first)

- Build a minimal Flutter app on both platforms using the intended application
  identifiers and signing setup.
- Prove audio-only and video WebRTC calls, TURN/relay mode, route changes,
  camera controls, and interruption recovery on real devices.
- Prove foreground/background incoming-call and message notification behavior,
  tap routing, permissions, and current Firebase/native configuration.
- Inspect the installed app's SQLite files and account-scoped database names;
  test opening and upgrading a copy from Flutter.
- Prove secure token storage, WebSocket reconnect/heartbeat, and payload
  compatibility using existing protocol fixtures.

**Exit gate:** written compatibility results, plugin decisions, known platform
limitations, and a tested data-continuity strategy. Stop and revise scope if
calling or upgrade continuity cannot meet requirements.

### Phase 2 - Flutter foundation

- Create `flutter_app/` without changing the existing Expo client.
- Add app bootstrap, navigation, theme/design tokens, shared components,
  error/loading/empty states, logging, state management, API client, secure
  storage, and test fixtures.
- Set up Android/iOS CI builds, static analysis, formatting, unit tests, and
  smoke-test launch.

**Exit gate:** both platforms build from CI; theme, navigation, session bootstrap,
deep links, API failure states, and a representative screen work.

### Phase 3 - Onboarding and account

- Port splash, welcome, login, number selection, profile setup, registration
  success, and permissions.
- Implement session refresh, account switching, secure logout, account deletion,
  revoked session, and signed-in-elsewhere paths.
- Port profile and contact number validation using shared test vectors.

**Exit gate:** a new account and existing account can complete onboarding and
reach the correct authenticated route; session recovery works after restart.

### Phase 4 - Local data and core messaging

- Port database schema, repositories, migrations, account-scoped database
  lifecycle, and pending queue.
- Port conversation list/detail, message send/receive, retries, sync/acknowledge,
  receipts, typing, presence, and search.
- Current partial implementation: the existing schema/migrations, local
  conversation list/search, paginated history, and local unread clearing are
  ported. Flutter now authenticates to `/v1/ws`, sends text using the existing
  Base64 JSON payload contract, persists outgoing messages and outbox entries
  before sending, processes acceptance/failure/delivery/read status events,
  retries queued text after reconnect, and persists incoming text before
  sending delivery receipts or queue acknowledgements. Incoming media remains
  unacknowledged and queued for a later migration slice. The composer exposes
  text send and retry. Conversation search is debounced, paginated, scoped to
  the active thread, and treats SQL wildcard characters literally. Selecting a
  result loads nearby messages and highlights the target; message details show
  local timestamps, delivery/read state, and the read-receipt preference.
- Partially ported: persisted read-receipt preference defaults to enabled.
  Conversation entry sends receipts for up to 20 recent incoming messages and
  active incoming text sends a read receipt after persistence; both are gated
  by the preference. Incoming read-status updates are ignored while disabled.
- Typing starts/stops use the existing WebSocket events, are throttled, stop on
  idle or conversation exit, and respect the locally persisted typing toggle.
  Presence subscribes to the active chat, resubscribes after authentication,
  and displays only fields supplied by the server; omitted privacy-sensitive
  fields are not treated as an offline signal.
- Partially ported: photo/document picker, signed media upload/download,
  checksum verification, local attachment persistence, retry, and forwarding
  downloaded media after re-encrypting it with a fresh key. Live server
  interoperability and queue/restart recovery are unverified.
- Sender-side link previews are opt-in, HTTPS-only, skipped for blocked
  recipients, bounded and cached on the sender. Receivers validate and render
  embedded data images without fetching the linked page or remote images;
  opening an HTTPS link requires a user tap.
- Not yet ported: background notification delivery and calling.
- Voice messaging is partially ported (AAC `.m4a` recording, pause/resume,
  1s minimum/5m cap, 48-bar waveform, microphone permissions, encrypted upload,
  and playback with seek/speed/listened state) but has not been tested on real
  devices or against the live backend.
- The shared-media flow opens local photos in a swipeable/zoomable viewer and
  previews supported local text files up to 1 MB. Photos/documents can be
  selected, uploaded, downloaded, retried, and forwarded when locally
  available. Forwarding creates a new encrypted upload. PDFs are rendered from
  downloaded local files with a 10 MB preview limit; unsupported document
  previews remain unavailable.
- Focused codec, WebSocket frame, incoming persistence, outbox, and widget tests
  cover the implemented text slice; end-to-end server interoperability and
  Android/iOS device behavior remain unverified. The full Flutter suite and
  Android debug build pass; iOS build validation requires macOS.

**Exit gate:** messages remain consistent across online/offline transitions,
restarts, and queue resync; old database data is either verified as preserved or
the approved migration fallback is demonstrated.

### Phase 5 - Contacts, profile, and media

- Port contact list/add/profile, blocking, shared media, link previews,
  attachments, document/PDF preview, forwarding, image selection/sharing, and
  voice recording/playback.
- Current partial implementation: Contacts tab local listing/search, registry
  lookup and save for one Voxora number at a time, and local contact profile
  display/edit/remove. The searchable local-contact picker starts a conversation
  and reuses an existing thread by normalized phone number. New Message also
  verifies typed Voxora numbers using the authenticated lookup API; verified
  results can be messaged directly or saved locally, and self-number lookup is
  blocked. Profiles expose a Message shortcut. Block/unblock synchronization,
  phone-book permissions/import, profile refresh, and call shortcuts remain
  pending. Shared media has local photo viewing and bounded text/PDF previews,
  plus partial photo/document upload, download, retry, and forwarding of
  downloaded attachments using fresh encryption. Sender-side link previews are
  opt-in and partially ported. Voice recording/playback is partially ported;
  real-device audio/permissions and full media lifecycle parity remain
  outstanding.
- Verify file permissions, storage cleanup, transfer cancellation/retry, and
  large-file behavior on Android and iOS.

**Exit gate:** each media type completes send, receive, persistence, view/share,
and failure recovery on both platforms.

### Phase 6 - Calling and notification parity

- Implement incoming/outgoing voice and video calls, signaling state machine,
  media controls, TURN/relay/low-data settings, call history, and diagnostics.
- Implement notification registration/preferences, incoming call presentation,
  navigation from notifications, background/foreground transitions, and sound.

**Exit gate:** real-device call matrix passes on supported devices/networks,
including permissions denied/re-enabled, app backgrounded, network switching,
and call interruption/recovery.

### Phase 7 - Settings and full screen parity

- Port every settings route and remaining app-shell, empty, loading, error,
  confirmation, and accessibility states.
- Perform visual review and interaction review against the Expo baseline.

**Exit gate:** all 45 route/layout entries in section 2 are checked off; no
critical flow is Expo-only.

### Phase 8 - Release, migration, and retirement

- Run end-to-end, regression, accessibility, performance, security, and store
  release checks; beta with internal users before wider rollout.
- Ship staged rollout with crash/ANR, login, message delivery, call setup, and
  notification metrics; keep a rollback path and support playbook.
- Retire the Expo client only after adoption, data continuity, and production
  stability criteria are met.

**Exit gate:** release owner approves parity, store upgrade/data strategy,
monitoring, rollback, and support readiness.

## 6. Required test strategy

- **Unit:** number/password/profile validation, formatting, state machines,
  repositories, migration logic, queue retry/deduplication, call state handling,
  and error mapping.
- **Contract:** REST request/response fixtures and every client/server
  WebSocket event in `docs/protocol.md`; test unknown fields, missing fields,
  size limits, reconnect, close codes, and queue acknowledgement.
- **Database:** fresh install, each supported schema upgrade, account switching,
  interrupted migration, duplicate records, cleanup, and restore/resync.
- **Integration:** onboarding, message send/receive/receipts, offline recovery,
  contact block/privacy, attachment lifecycle, voice notes, calls, push routing,
  logout/revocation, and app restart.
- **Platform/device:** Android and iOS permissions, audio routes, camera, media
  picker, notifications, background execution, keyboard/safe area, and supported
  OS versions. Use physical devices for WebRTC and push acceptance.
- **Parity:** route-by-route comparison with baseline screenshots and recorded
  interaction steps; test light/dark themes, text scaling, empty/error/loading
  states, and slow/offline network conditions.

## 7. Main risks and mitigations

| Risk | Mitigation |
|---|---|
| Flutter WebRTC/plugin behavior differs by OS/device | Spike first on real devices; test call state, audio routing, TURN, interruptions, and background cases before building the full UI. |
| Existing local data is lost on app replacement | Verify bundle/application IDs, signing, paths, database names, and schema upgrade with a copy; define rollback and server-resync fallback. |
| Subtle WebSocket differences break message queues or calls | Use the existing protocol document and TypeScript schemas as contract fixtures; do not change backend and client simultaneously. |
| Push behavior is OS- and lifecycle-dependent | Validate FCM/APNs credentials, permissions, payload shape, call presentation, and notification tap routing on both platforms. |
| Similar-looking screens hide behavior gaps | Use the route checklist and capability-based acceptance tests, not screenshot parity alone. |
| Crypto naming creates false security expectations | Keep the current placeholder accurately labeled; assess real E2EE separately rather than presenting Base64 as encryption. |
| A cutover makes rollback or support difficult | Run the clients in parallel during development; stage release, monitor key metrics, and retain a tested rollback/support plan. |

## 8. Decisions to confirm before implementation

1. Is web support required, or is the target Android and iOS only?
2. Must existing on-device data survive an in-place store upgrade, or is
   authenticated server resync acceptable?
3. Is the goal functional parity or close visual parity as well?
4. What minimum Android/iOS versions and device matrix must be supported?
5. Is real end-to-end encryption part of this migration, or a separate future
   project? The current client code labels its message transformation as a
   placeholder.
6. Who owns Flutter implementation, native plugin maintenance, and release
   signing/push credentials?

## 9. Current source references

- Screen routes: `app/`
- Shared components and theme: `src/components/`, `src/theme/`
- Database and repositories: `src/database/`
- REST, WebSocket, media, audio, calling, notifications, and session services:
  `src/services/`
- Realtime contract: `docs/protocol.md`, `packages/protocol/src/index.ts`
- Shared validation: `packages/shared/src/`
- Brand and notification assets: `assets/`
