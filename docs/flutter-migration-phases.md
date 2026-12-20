# Voxora Flutter Migration Phases

This tracker complements the detailed [migration plan](./flutter-migration-plan.md)
and route checklist. Update this file and the
[worklog](./flutter-migration-worklog.md) after each migration batch.

## Overall progress

- **Route inventory:** 45 of 45 routes have a partial Flutter implementation;
  0 remain untouched. No route has passed full visual and functional parity
  verification.
- **Phase gates:** 0 of 9 phase exit gates are fully closed; 7 phases have
  partial work and 2 have not started.
- **Verification:** `flutter analyze` passes; all 101 Flutter tests pass,
  including backend-wiring, health check, app-lock gate, call signaling
  protocol, call UI shells, calls history, security, permissions,
  session-revocation, settings preferences, profile/account, voice-message,
  media, link-preview, and PDF tests. The Android debug APK builds. iOS native
  build, real-device tests, and live-backend end-to-end parity remain unverified.
- **Scope:** Android and iOS only. Flutter Web is out of scope. The Expo app and
  backend remain unchanged and must not be retired before release gates pass.

The route ratio is coverage, not a completion percentage: partial routes do
not yet demonstrate full behavior or design parity.

## Phase status

| Phase | Status | Done so far | Remaining to close the phase |
|---|---|---|---|
| 0. Baseline and decisions | In progress | 45-route inventory, parity scope, mobile-only decision, protocol/database constraints, and known risks are documented. | Capture baseline screen states, representative API/WebSocket fixtures, device behavior, and a route/capability verification matrix. |
| 1. Feasibility spikes | In progress | Flutter project and protocol/database/session foundations exist; unit/widget tests cover portions of auth, SQLite, and WebSocket behavior. | Build and test on supported Android and iOS devices; prove calls, notifications, permissions, upgrade continuity, and lifecycle recovery. |
| 2. Flutter foundation | In progress | Flutter app scaffold, routing, themes, secure session storage, API access, Drift database, shared shell, analysis, and tests are in place. | Verify native builds and CI, deep links, app lifecycle, accessibility foundations, and complete loading/error/offline patterns. |
| 3. Onboarding and account | In progress | Welcome, number selection/reservation, registration, login, session restore/refresh, account-scoped database opening, onboarding permissions, password change, logout (keep/erase local data), account deletion, and revoked/signed-in-elsewhere dialogs are partially ported. | Port account switching and verify restart and live-backend behavior. |
| 4. Local data and core messaging | In progress | Local conversations/history, text transport, outbox/retry, receipts, message search/details, typing indicators, active-chat presence, server-backed typing-privacy sync with reconnect retry, text forwarding, opt-in and bounded sender-side link previews, safe preview rendering, and local shared-media/photo/text-document viewing have partial implementations. Photo/document transfer, forwarding of downloaded attachments, and voice-message recording/playback/upload are also partially implemented. Locally blocked recipients are guarded from new sends and preview fetches. | Verify voice, media queue/restart recovery, and end-to-end interoperability on real devices and live backend. |
| 5. Contacts, profile, and media | In progress | Local contacts, registry lookup/add, contact profile edit/remove/server refresh, conversation start, direct Voxora-number lookup, server-synced blocking, own profile/edit profile sync, local photo gallery, bounded local text/PDF preview, photo/document upload and download, retry, forwarding of downloaded media with fresh encryption, and partial voice recording/playback are partially ported. | Test block, profile sync, voice, permission, and media lifecycle behavior on real devices against the live backend. Address-book import is not present in the Expo source and is not counted as migration parity. |
| 6. Calling and notifications | In progress | Local call history (`CallsScreen`), `CallDetailsScreen`, `ActiveCallScreen`, `IncomingCallScreen`, and `VideoCallScreen` UI shells; `CallSignalingClient` matching the Expo `call.*` protocol; `/v1/devices/push-token` REST methods; and calling/notification preference screens exist. Live WebRTC media and push/local notification delivery have not started. | Implement and device-test WebRTC media, TURN/relay, push/local notifications, permissions, and background behavior. |
| 7. Settings and full screen parity | In progress | Settings shell, My Profile, Edit Profile, Account (details, password change, logout, delete account), Appearance, Notifications, Storage & Data, Calling & Network, Call Diagnostics, Security (App Lock/PIN + `AppLockGate`), Privacy (read receipts, link previews, server-synced typing indicators), and Blocked Contacts exist. | Complete OS screen-security flag enforcement, remaining privacy semantics, accessibility, and remaining error/empty/confirmation states. |
| 8. Release, migration, and retirement | Not started | Expo remains the working app; Flutter has not been declared release-ready. | Validate identifiers/signing, data upgrade strategy, store upgrade path, full device/QA matrix, staged release and rollback; retire Expo only after approval. |

## Completion criteria

A phase is only marked **Complete** when its exit gate in the main migration
plan is met with recorded evidence. A screen counts as fully migrated only
after visual and functional parity, error and lifecycle cases, and relevant
platform behavior have been checked. Unit tests or a successful analyzer run
alone do not close a phase or prove route parity.

## Next recommended work

1. Verify voice-message, link-preview, media behavior, and queue recovery
   against the live backend on real Android and iOS devices.
2. Expand contacts/profile parity with server profile refresh and end-to-end
   block behavior. Treat address-book import as a separate
   feature proposal, since it is absent from the current Expo app.
3. Begin calling and notification feasibility on real Android/iOS devices
   before choosing production plugins or claiming compatibility.
