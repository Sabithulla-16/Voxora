# Voxora Flutter Migration Worklog

Append a dated entry after each implementation batch. Record scope, verification,
and carry-forward work; keep this log factual and distinguish partial behavior
from parity-complete behavior.

## 2026-12-19

### Implemented

- Copied Expo brand assets (`icon.png`, `splash-icon.png`, adaptive icon
  layers, `logo.svg`) into `flutter_app/assets/` and registered `assets/` in
  `pubspec.yaml`.
- Generated Android launcher mipmap icons (`mdpi`–`xxxhdpi`), adaptive icon XML
  (`mipmap-anydpi-v26/ic_launcher.xml`), `#101114` splash color, and centered
  `splash_icon.png` in `launch_background.xml`.
- Updated `AndroidManifest.xml` label to `Voxora` and added `INTERNET` (critical
  for release builds) and `CAMERA` permissions alongside `RECORD_AUDIO`.
- Updated `StartupScreen` to render `assets/splash-icon.png` on `#101114`
  background during session restoration.

### Verification

- `flutter pub get` — passed.
- `flutter analyze` — passed with no issues.
- `flutter test` — all 101 tests passed.
- `flutter build apk --release` — succeeded:
  `flutter_app/build/app/outputs/flutter-apk/app-release.apk` (`77.4 MB`,
  `81,205,740` bytes).
- Note: the release APK is signed with debug keys in `build.gradle.kts` and
  still uses dev `applicationId` `com.voxora.voxora` (Expo uses `com.voxora.com`
  on Android and `com.voxora.app` on iOS). Not store-release ready.

### Carry forward

- Install and test `app-release.apk` on a physical Android device against the
  live backend.
- Configure production signing keystore, confirm final Android `applicationId`
  / iOS `bundleIdentifier`, complete iOS build/icons/splash on macOS, and finish
  Phase 6 WebRTC/push device spikes before retiring Expo.

## 2026-12-19

### Implemented

- Added the remaining 9 root/layout/redirect route mappings in `VoxoraApp`
  (`/`, `/splash`, `/tabs`, `/onboarding`, `/onboarding/splash`, `/chats/index`,
  `/contacts/index`, `/settings/index`, and root shell/layout comments).
- Bridged `CallSignalingClient` into `WebSocketMessageTransport` via
  `callEvents`, `sendRawEvent`, and `isAuthenticated`, and passed live
  connection state into `CallTroubleshootScreen`.
- Added `VoxoraApi.checkHealth()` (`GET /health`) matching
  `voxora-backend/src/routes/health.ts`.
- Confirmed both Expo and Flutter use the same default backend URL
  (`https://voxora-backend-cblo.onrender.com`, overrideable with
  `--dart-define=VOXORA_API_URL=...`).
- Route coverage is now **45/45 partial, 0 untouched, and none fully
  parity-verified**.

### Verification

- `dart format` — passed for changed Dart source and tests.
- `flutter analyze` — passed with no issues.
- `flutter test` — all 101 tests passed, including `backend_and_routing_test.dart`.
- `flutter build apk --debug` — passed.
- Live backend reachability check: `GET https://voxora-backend-cblo.onrender.com/health`
  responded HTTP `429 Too Many Requests` (reachable, rate-limited at test time).
- No iOS build, real-device test, or authenticated live-backend E2E test was run.

### Carry forward

- Execute real-device Android/iOS QA against the live backend once rate limits
  clear, including WebRTC media and FCM/APNs push spikes (Phase 6).
- Confirm production application/bundle IDs, signing, and Expo SQLite upgrade
  continuity before release (Phase 8).

## 2026-12-19

### Implemented

- Added `AppLockGate` (wrapping `ChatTabShell` in `VoxoraApp`) to lock the app
  on launch and on resume after the configured `autoLockTimeout` using the
  SHA-256 hashed 4-digit PIN.
- Added `CallSignalingClient` matching the Expo `call.*` WebSocket event
  protocol (`call.invite`/`accept`/`decline`/`cancel`/`end`/`signal`/`state` and
  incoming events) with per-call buffering up to 30 signals.
- Added `/v1/devices/push-token` API methods (`hasPushToken`, `updatePushToken`,
  `deletePushToken`) to `VoxoraApi` / `HttpVoxoraApi`.
- Added `ActiveCallScreen`, `IncomingCallScreen`, and `VideoCallScreen` UI
  shells, wired at `/calls/active`, `/calls/incoming`, and `/calls/video`.
- Route coverage is now 36/45 partial, 9 untouched (all root/layout/redirect
  entries), and none fully parity-verified.

### Verification

- `dart format` — passed for changed Dart source and tests.
- `flutter analyze` — passed with no issues.
- `flutter test` — all 99 tests passed, including `CallSignalingClient`,
  `AppLockGate`, `ActiveCallScreen`, `IncomingCallScreen`, and
  `VideoCallScreen`.
- No iOS build, real-device test, WebRTC media test, or live-backend end-to-end
  verification was run for this batch.

### Carry forward

- Begin real-device WebRTC media and FCM/APNs push notification spikes
  (Phase 6) and wire `CallSignalingClient` to `WebSocketMessageTransport`.
- Validate existing features end to end on Android and iOS devices against the
  live backend.
- Keep overall status at 36/45 routes partially implemented, 9 untouched, and
  none fully parity-verified.

## 2026-12-19

### Implemented

- Added `SecurityPreferences` (SHA-256 hashed 4-digit PIN, App Lock toggle,
  auto-lock timeout, screen security, incognito keyboard) and
  `SecuritySettingsScreen`, wired at `/settings/security`.
- Added onboarding `PermissionsScreen` (non-blocking notifications, microphone,
  and camera permission education/requests), wired at `/onboarding/permissions`.
- Added `CallsRepository` backed by the existing Drift `calls` table,
  `CallsScreen` (filters and search, replacing the placeholder Calls tab), and
  `CallDetailsScreen` (contact call history, Message shortcut, Clear History).
- Added revoked-session / signed-in-elsewhere dialog handling in `ChatTabShell`
  for `MessageConnectionPhase.sessionRevoked` (WS close codes `4002`/`4003`),
  signing out locally while preserving local data and returning to `/welcome`.
- Route coverage is now 33/45 partial, 12 untouched, and none fully
  parity-verified.

### Verification

- `dart format` — passed for changed Dart source and tests.
- `flutter analyze` — passed with no issues.
- `flutter test` — all 96 tests passed, including `CallsRepository`,
  `CallsScreen`, `CallDetailsScreen`, `SecurityPreferences`,
  `SecuritySettingsScreen`, `PermissionsScreen`, and `ChatTabShell`
  session-revocation handling.
- No iOS build, real-device test, or live-backend end-to-end verification was
  run for this batch.

### Carry forward

- Begin real-device WebRTC and push/local notification spikes (Phase 6), plus
  app-lock enforcement on app resume and platform screen-security enforcement.
- Validate existing features end to end on Android and iOS devices against the
  live backend.
- Keep overall status at 33/45 routes partially implemented, 12 untouched, and
  none fully parity-verified.

## 2026-12-19

### Implemented

- Added `VoxoraApi.changePassword` (`PUT /v1/auth/password`) and Change Password
  validation/dialog in `AccountScreen`.
- Added `AppPreferencesRepository` (persisted in `local_settings`) and wired
  `AppearanceSettingsScreen` (`ThemeMode.system`/`light`/`dark`) to live
  `VoxoraApp` theme state.
- Added `StorageSettingsScreen` (SQLite DB/media/cache size inspection, cache and
  downloaded media cleanup dialogs, and auto-download preferences).
- Added `NotificationSettingsScreen` (alerts, sound, vibration, and preview mode
  preferences) and `CallingSettingsScreen` + `CallTroubleshootScreen` (low-data,
  always-relay, video speaker-default, signaling status, and mic/camera checks).
- Wired `/settings/appearance`, `/settings/notifications`, `/settings/storage`,
  `/settings/calling`, and `/settings/call-troubleshoot` in `SettingsScreen` and
  `VoxoraApp`. Route coverage is now 29/45 partial, 16 untouched, and none
  fully parity-verified.

### Verification

- `dart format` — passed for changed Dart source and tests.
- `flutter analyze` — passed with no issues.
- `flutter test` — all 90 tests passed, including `AppPreferencesRepository`,
  `AppearanceSettingsScreen`, `StorageSettingsScreen`,
  `NotificationSettingsScreen`, `CallingSettingsScreen`,
  `CallTroubleshootScreen`, and `AccountScreen` password change.
- No iOS build, real-device test, or live-backend end-to-end verification was
  run for this batch.

### Carry forward

- Verify password change, storage cleanup, theme persistence, profile sync,
  voice, media, and link previews on real Android and iOS devices with the live
  backend.
- Continue Security/App Lock, onboarding permissions, calling/notification Phase
  6 spikes, and release parity.
- Keep overall status at 29/45 routes partially implemented, 16 untouched, and
  none fully parity-verified.

## 2026-12-19

### Implemented

- Added `ProfileRepository` (persisted in `local_settings` and synchronized
  with `GET /v1/profile/me` and `PUT /v1/profile`), `MyProfileScreen`, and
  `EditProfileScreen` (display name, about, initial/preset avatar selection,
  and unsaved-changes confirmation).
- Added `AccountScreen` (`GET /v1/accounts/me`, logout with keep-or-erase local
  data choice, and two-step account deletion via `DELETE /v1/accounts/me`),
  plus `AccountBootstrap.logout` and `AccountBootstrap.deleteAccount`.
- Added server profile refresh to `ContactProfileScreen` and
  `ContactsRepository.updateContactProfile` (preserving local nicknames while
  updating server `about` and avatar fields).
- Wired `/settings/profile`, `/settings/edit-profile`, and `/settings/account`
  in `SettingsScreen` and `VoxoraApp`. Route coverage is now 24/45 partial,
  21 untouched, and none fully parity-verified.

### Verification

- `dart format` — passed for changed Dart source and tests.
- `flutter analyze` — passed with no issues.
- `flutter test` — all 85 tests passed, including `ProfileRepository`,
  `AccountBootstrap` logout/delete local cleanup, `ContactProfileScreen`
  server refresh, `MyProfileScreen`, `EditProfileScreen`, and `AccountScreen`.
- No iOS build, real-device test, or live-backend end-to-end verification was
  run for this batch.

### Carry forward

- Verify profile sync, contact refresh, account deletion, voice, link previews,
  PDF rendering, and media transfer on real Android and iOS devices with the
  live backend.
- Continue remaining settings (appearance, notifications, security/app lock,
  storage, calling), password change, permissions, calls, and release parity.
- Keep overall status at 24/45 routes partially implemented, 21 untouched, and
  none fully parity-verified.

## 2026-12-19

### Implemented

- Added voice-message recording (`VoiceRecorderService` with `record`),
  waveform metering/resampling (`waveform_utils.dart`), and microphone
  permission handling (`permission_handler`), including a settings prompt for
  permanently denied permissions, 1-second minimum discard, pause/resume,
  background pause, and 5-minute hard cap with 30-second countdown.
- Added voice-message playback (`VoicePlayerService` with `just_audio`) and
  `VoiceMessageBubble` with a 48-bar waveform scrubber, seek, 1x/1.5x/2x
  playback speed cycling, unplayed dot, `isListened` persistence, and
  upload/download/retry/expired states.
- Extended `MediaTransferService` to support encrypted `kind: 'voice'`
  (`audio/m4a`, 2 MB limit) uploads and retries with `durationMs` and
  `waveform` metadata, and configured Android `RECORD_AUDIO` and iOS
  `NSMicrophoneUsageDescription`.
- Route coverage remains 21/45 partial, 24 untouched, and none fully
  parity-verified.

### Verification

- `dart format` — passed for changed Dart source and tests.
- `flutter analyze` — passed with no issues.
- `flutter test` — all 81 tests passed, including unit tests for waveform
  utilities, `VoiceRecorderService`, `VoicePlayerService`, `MediaTransferService`
  voice upload/limit checks, and `ConversationScreen` voice UI/permission flows.
- `flutter build apk --debug` — passed with `record`, `just_audio`, and
  `permission_handler`.
- No iOS build, real-device audio/permission test, or live-backend end-to-end
  verification was run.

### Carry forward

- Verify voice recording, playback, permissions, link previews, PDF rendering,
  and media transfer on real Android and iOS devices with the live backend.
- Continue remaining account, settings, contacts, calls, notifications, and
  release parity work.
- Keep overall status at 21/45 routes partially implemented, 24 untouched, and
  none fully parity-verified.

## 2026-12-19

### Implemented

- Added opt-in sender-side HTTPS link previews with local caching, HTML
  metadata parsing, bounded response/image sizes, HTTPS-only redirects, and a
  guard against fetching previews for blocked recipients. The default remains
  off, matching the Expo privacy setting. The receiver continues to render only
  validated embedded data images and never fetches the remote page.
- Added a Privacy setting for link previews and carried preview metadata through
  the existing text send/outbox protocol.
- Added local PDF rendering for downloaded documents using `pdfrx 2.2.24`, with
  a 10 MB preview limit and the existing 1 MB bound for local text previews.
- Created `flutter-migration-status.md` as a consolidated summary of completed,
  partial, and remaining migration work.
- Route coverage remains 21/45 partial, 24 untouched, and none fully
  parity-verified.

### Verification

- `dart format` — passed for changed Dart source and tests.
- `flutter analyze` — passed with no issues.
- `flutter test` — all 73 tests passed, including sender preview opt-in/cache/
  blocked-recipient/redirect cases, conversation send integration, and PDF
  viewer/size-limit cases.
- `flutter build apk --debug` — passed with the PDF viewer dependency.
- No iOS build, device test, or live-backend end-to-end verification was run.

### Carry forward

- Verify link previews, PDF rendering, and media transfer on iOS and Android
  devices with the live backend, including permission, lifecycle, and failure
  behavior.
- Implement voice messaging and continue remaining account, settings, contacts,
  calls, notifications, and release parity work.
- Keep overall status at 21/45 routes partially implemented, 24 untouched, and
  none fully parity-verified.

## 2026-12-19

### Implemented

- Added photo/document selection, encrypted signed-URL uploads and downloads,
  checksum verification, local persistence, transfer retry, and incoming media
  handling in the existing WebSocket/outbox flow.
- Added forwarding for locally downloaded photo/document attachments. Forwarding
  re-encrypts the local file and creates a fresh media upload/key.
- Added media kind size validation and automatic access-token refresh/retry for
  authenticated media API requests. Configured the iOS photo-library usage
  description.
- The Expo-compatible Base64-before-encryption format expands payloads, so
  ciphertext can hit backend object limits before the source file reaches its
  advertised size cap.
- Replaced `file_picker` with Flutter's `file_selector`: the current
  `file_picker` release requires iOS 14, while Voxora targets iOS 13; an older
  release could not resolve with the existing secure-storage dependency.
- Updated the migration plan and phase tracker. Route coverage remains 21/45
  partial, 24 untouched, and none fully parity-verified.

### Verification

- `dart format` — passed for changed Dart source and tests.
- `flutter analyze` — passed with no issues.
- `flutter test` — all 67 tests passed, including media size-limit and
  expired-token refresh/retry cases.
- `flutter build apk --debug` — passed.
- `flutter build web` could not run because the Flutter project has no web
  platform scaffold; web remains outside the documented Android/iOS migration
  scope. iOS build, device tests, and live-backend end-to-end verification
  remain outstanding.

### Carry forward

- Validate photo/document transfers and forwarding against the live backend on
  Android and iOS, including process restart, permission, retry, and storage
  lifecycle cases.
- Implement voice messaging, sender-side link-preview generation, and PDF
  preview; downloaded-media forwarding remains partial pending end-to-end
  verification.
- Keep overall status at 21/45 routes partially implemented, 24 untouched, and
  none fully parity-verified.

## 2026-12-19

### Implemented

- Added receipt and rendering of validated HTTPS link-preview metadata on
  incoming text messages. The receiver uses only embedded data images and does
  not fetch the linked page or remote images; opening a link is an explicit
  user action.
- Added a swipeable, zoomable viewer for locally available photos and wired it
  from Shared Media.
- Added bounded local text-document previews (maximum 1 MB); PDFs and other
  unsupported types are reported clearly. Added the corresponding routes and
  Shared Media navigation.
- Updated the migration plan and phase tracker. Overall route coverage is now
  21/45 partial, 24 untouched, and none fully parity-verified.

### Verification

- `dart format` — passed for changed Flutter source and test files.
- `flutter analyze` — passed with no issues.
- `flutter test` — all 60 tests passed.
- No Android/iOS native build, real-device test, or live backend end-to-end
  test was run. Native plugin integration and platform behavior remain
  unverified.

### Carry forward

- Implement sender-side link-preview generation, media transfer, attachment
  forwarding, voice messaging, and PDF preview as separate parity slices.
- Validate the mobile UI and message interoperability against the live backend
  before considering these routes complete.

## 2026-12-19

### Implemented

- Added conversation-scoped, debounced and paginated message search; escaped
  literal `%`, `_`, and backslash search characters; added local context loading
  and result highlighting.
- Added message details for message text/type, recorded timestamps, delivery/read
  state, and the local read-receipt preference.
- Added outgoing typing start/stop handling with throttling and idle/exit stops;
  added incoming typing timeout, active-conversation presence subscribe/unsubscribe,
  reconnect subscription, and live header updates.
- Added a locally persisted typing-indicator preference. Synchronization and
  retry with the server privacy API are not implemented yet.
- Updated the migration plan, route checklist, and phase tracker.

### Verification

- `flutter analyze` — passed with no issues.
- `flutter test` — all 42 tests passed.
- Focused repository and transport tests — 5 tests passed, including wildcard
  escaping, context lookup, presence/typing frames, preference gating, and
  subscription cleanup.
- No Android/iOS native build, real-device test, or server end-to-end test was
  run.

### Carry forward

- Continue with server-backed typing privacy synchronization and the remaining
  conversation/media actions.
- Continue contacts/profile parity, then call and notification feasibility.
- Keep the overall status at 16/45 routes partially implemented, 29 untouched,
  and none fully parity-verified until the route checklist and exit evidence
  support a change.

## 2026-12-19

### Implemented

- Added authenticated API support for reading/updating the typing-indicator
  privacy preference and listing/adding/removing blocked numbers.
- Added persisted pending/error state and reconnect retry for typing-preference
  synchronization, with retry/status feedback in Privacy settings.
- Added local-first contact blocking with server synchronization, a Blocked
  Contacts screen reachable from Settings, and profile block/unblock actions.
- Guarded new sends and outbox replay for locally blocked recipients; failed
  online operations retain local state for subsequent synchronization.
- Updated the migration plan and phase tracker. Address-book import remains
  excluded from parity because no such implementation exists in the Expo app.

### Verification

- `dart format test\message_transport_test.dart` — passed.
- `flutter analyze` — passed with no issues.
- `flutter test` — all 47 tests passed, including a regression case ensuring
  that a failed initial preference fetch does not overwrite the server setting
  on retry.
- `flutter test test\message_transport_test.dart` — all 4 transport tests
  passed, including the locally blocked-recipient send guard.
- No Android/iOS native build, real-device test, or live backend end-to-end
  test was run.

### Carry forward

- Continue with media, forwarding, shared media, link previews, and voice
  messaging; verify transport and block behavior against the live backend.
- Complete profile synchronization and remaining settings, then investigate
  calling/notification feasibility on Android and iOS devices.
- Overall status is 17/45 routes partially implemented, 28 untouched, and none
  fully parity-verified.

## 2026-12-19

### Implemented

- Added a conversation-scoped shared-media view with local photo and document
  lists, attachment totals/status, photo viewing, and explicit document-preview
  placeholder messaging.
- Added text forwarding from a conversation message's long-press action to
  recent chats or saved contacts. Blocked recipients are disabled, the
  forwarded state is stored locally, and queued forwards use the existing
  outbox.
- Added the attachment query repository and wired both new routes into the
  Flutter router. Media forwarding and document preview remain pending.
- Updated the migration plan and phase tracker. Overall route coverage is now
  19/45 partial, 26 untouched, and none fully parity-verified.

### Verification

- `dart format` — passed for the changed Flutter source and test files.
- `flutter analyze` — passed with no issues.
- `flutter test` — all 52 tests passed.
- Focused forwarding, shared-media, conversation-action, and transport tests
  passed, including blocked-recipient filtering and persisted forwarded state.
- No Android/iOS native build, real-device test, or live backend end-to-end
  test was run.

### Carry forward

- Continue with privacy-safe link previews, media send/receive and attachment
  forwarding, then document preview and voice messaging.
- Validate the mobile UI and message interoperability against the live backend
  before considering these routes complete.
