# Voxora Flutter Migration Discovery

## Status and scope

**Step 0: discovery complete. Flutter implementation is now underway by user
direction.** The feasibility Android build was stopped at the user's request;
no APK build or device compatibility claim is made.

The Flutter project already exists in `flutter_app/` from earlier work. It now
contains the onboarding/login and startup account bootstrap, plus the first
Chats and Contacts tab slices, local contact registry lookup/add, and contact
profile edit/remove flows. The current Expo application and backend remain
unchanged.

## Current implementation progress

- Welcome CTA routes to a Flutter number-selection screen.
- Number suggestions, custom-number reservations, reservation refresh/release,
  expiry re-check, and registration use the existing backend routes and payload
  contract.
- Voxora number validation/formatting rules are ported from
  `packages/shared/src/numberRules.ts`.
- Profile setup currently supports password/name/about and initial-avatar color
  selection. Registration saves access/refresh tokens using platform secure
  storage under the existing `session.<accountId>.*` key names and updates
  `vox_accounts_index`; account IDs use the existing SHA-256/truncated-number
  derivation. Registration reaches a number-copy success screen.
- Login uses `/v1/auth/login`, prefills the last active number, preserves the
  generic invalid-credentials message and 429 lockout countdown, and saves
  tokens with the same account-scoped storage behavior. Successful login and
  registration open the account database before routing into Chats.
- Startup restores the last active account, opens its `voxora_<accountId>.db`
  in the existing `SQLite/` documents directory, applies migration IDs 1–9 in
  their existing order, then refreshes tokens. Network/timeouts retain the
  local session; other refresh failures clear only that account's tokens and
  preserve its local database.
- The database migration runner is implemented in Drift using the source SQL
  and migration registry. The Chats shell now has local conversation listing
  and search, contact nickname/avatar joins, unread counts, message previews,
  delivery ticks, and loading/error/empty states. The Contacts tab lists and
  locally searches saved contacts; contacts can be verified against the
  authenticated number registry, saved locally, viewed, renamed, and removed
  without deleting conversation history. Calls remain visibly pending; Settings
  now has a minimal Privacy screen. The conversation screen displays paginated local
  message history and clears the local unread count on entry. The searchable
  local-contact picker reuses conversations by normalized phone number or opens
  a new conversation with the transport-compatible ID. New Message also looks
  up typed Voxora numbers with the authenticated API; verified accounts can be
  messaged directly or saved locally, and the active account's own number is
  rejected. Contact profiles also expose a Message action. Text send/receive
  uses the existing `/v1/ws`
  protocol: the transport authenticates, stores
  outgoing text and pending queue rows before sending, handles accepted/failed/
  delivered/read status updates, retries pending text after reconnect, and
  persists incoming text before sending delivery receipts/queue acknowledgments.
  A local privacy setting defaults read receipts on, persists to the existing
  `local_settings` table, and gates receipts on conversation entry and active
  incoming text; incoming read-status updates are ignored while it is off. A
  minimal Settings/Privacy surface exposes read-receipt and typing-indicator
  toggles. Conversation message search is debounced, paginated, scoped to the
  active thread, and escapes SQL wildcard characters; selecting a match opens
  nearby context and briefly highlights it. Message details show locally
  recorded timestamps and delivery/read status. Typing uses the existing
  WebSocket events and local preference, while presence subscribes to the active
  conversation and is restored after authentication/reconnect. Missing
  privacy-sensitive presence fields are not inferred. Server synchronization
  for the typing preference remains pending. Incoming media is intentionally
  not acknowledged yet; media, profile sync, push notifications, permissions,
  and the remaining privacy controls remain pending.
- Contact blocking/server synchronization, address-book permission/import,
  profile refresh for unsaved numbers, and contact call shortcuts are not
  migrated yet.
- The Chats list intentionally omits the source UI's encryption lock badge:
  current Base64 message serialization is not E2EE, so that badge would make
  an unsupported security claim.
- No APK/native plugin build was run. Android/iOS hardware, push, and call
  compatibility remain unverified.

These decisions from the migration brief supersede open decisions in
`docs/flutter-migration-plan.md`:

- Android and iOS only; no web target.
- Full visual and functional parity is the target.
- Keep using the generated Flutter application identifier for now; production
  store IDs/signing are out of scope.
- Reproduce the current SQLite schema and migration order; do not add
  upgrade-continuity or rollback tooling.
- Keep the REST and WebSocket backend contract frozen.
- Port current Base64 message serialization byte-for-byte; this is not E2EE.
- Use the pinned Flutter stack below unless a spike demonstrates a reason to
  deviate and that reason is recorded.

## Discovery results and mismatches

- The route checklist in `docs/flutter-migration-plan.md` matches the current
  inventory: **45 `.tsx` files** under `app/`, including redirects, layouts,
  and screens.
- Expo Router groups such as `(tabs)` are organizational and do not appear in
  user-facing route paths. Internal navigations still use references such as
  `/(tabs)/chats`.
- The existing chat stack uses slide-from-right transitions for most routes,
  slide-from-bottom for new-message/forward, and a full-screen bottom-up media
  viewer. The tab navigator is lazy and pops each tab to its root on blur.
- There are **nine ordered SQLite migrations**, covering ten tables and
  account-scoped database selection.
- Every app/component icon import found uses `Ionicons`; no other
  `@expo/vector-icons` family was found. There are 112 statically named glyphs
  in the source; see the icon section.
- The Expo project is Continuous Native Generation: there is no checked-in
  root `ios/` project to inspect. Android manifest/config and the notification
  config plugin are present.
- **Parity conflict resolved by the migration brief:** `app/calls/active.tsx`
  and `app/calls/video.tsx` render “E2EE” labels, while
  `src/services/crypto/messageCrypto.ts` only Base64-encodes JSON and explicitly
  says not to describe the app as end-to-end encrypted. The Flutter version
  must not repeat the false E2EE claim. This is a deliberate text-level
  exception to literal UI-copy parity; preserve the design and replace the
  wording with an accurate description.
- No explicit CallKit integration was found in the reviewed app source or Expo
  plugin list. The Flutter spike must establish the iOS incoming-call approach.
- The backend, REST APIs, WebSocket events, and close-code behavior are frozen.
  Do not add endpoints or event types to solve client-side gaps.

## A. Screen inventory

`Params` lists typed Expo Router search parameters. `Data/services` lists the
principal imported repositories/services/types; `UI` lists Voxora shared
components imported by the screen. Every screen also uses React Native
layout/input/list primitives and, where applicable, the Ionicons family.

| File / public route | Renders | Params | Data/services | Voxora UI |
|---|---|---|---|---|
| `app/_layout.tsx` / root | Providers, root stack, startup wiring and app-lock overlay | — | `serverHealth`, `notificationService`, `wsClient`, `accountLifecycle`; `AuthProvider` | `GlobalErrorBoundary`, `FeedbackProvider`, `AppLockOverlay` |
| `app/index.tsx` / `/` | Redirect to onboarding splash | — | — | — |
| `app/splash.tsx` / `/splash` | Redirect to onboarding splash | — | — | — |
| `app/(tabs)/_layout.tsx` / tab shell | Chats, Calls, Contacts, Settings tabs; lazy scenes; tap haptics; pop-to-root on blur | — | `hapticFeedback`, `useTheme` | `Ionicons` tab glyphs |
| `app/(tabs)/index.tsx` / hidden tab index | Redirect to Chats | — | — | — |
| `app/(tabs)/chats.tsx` / `/chats` | Searchable conversation list, latest-message preview, typing/presence, unread badge and delivery ticks | — | `conversationsRepository`, `presenceService`, `SecureStorage` | `Screen`, `AppText`, `Avatar`, `BrandHeader` |
| `app/(tabs)/calls.tsx` / `/calls` | Search/filter call history, contact names/avatars and call actions | — | `callsRepository`, `contactsRepository`, `callManager`; call/contact types | `Screen`, `AppText`, `Avatar`, `BrandHeader` |
| `app/(tabs)/contacts.tsx` / `/contacts` | Searchable, sectioned contacts list and add-contact actions | — | `contactsRepository`, feedback `showDialog` | `Screen`, `AppText`, `Avatar`, `BrandHeader` |
| `app/(tabs)/settings.tsx` / `/settings` | Settings hub, profile card, preferences and account actions | — | `settingsRepository`, `SecureSession` | `Screen`, `VoxoraLogo`, `Avatar`, `BrandHeader` |
| `app/onboarding/_layout.tsx` | Onboarding stack and transition configuration | — | `useTheme` | — |
| `app/onboarding/splash.tsx` / `/onboarding/splash` | Animated brand splash, session/profile bootstrap and server wake state | — | `SecureSession`, `AuthApi`, `DevicesApi`, `accountLifecycle`, `serverHealth` | `Screen`, `AppText`, `VoxoraLogo` |
| `app/onboarding/welcome.tsx` / `/onboarding/welcome` | Brand/connection illustration, animated sound bars, server-waking indicator; create-number and login entry points | — | `serverHealth`, `useServerWakeState` | `Screen`, `AppText` |
| `app/onboarding/login.tsx` / `/onboarding/login` | Number/password login, validation, lockout countdown and revoked-session notice | `reason?`, `number?` | `AuthApi`, `accountScope`, `accountLifecycle`, `notificationService`, `DevicesApi`; shared number formatting | `Screen`, `AppText`, `AppInput`, `AppButton`, `Header` |
| `app/onboarding/number-selection.tsx` / `/onboarding/number-selection` | Number entry, validation, suggestions, number reservation and availability/errors | — | shared number rules; `NumbersApi`, `AuthApi`, `SecureSession`, `serverHealth` | `Screen`, `AppText`; feedback `showDialog` |
| `app/onboarding/profile-setup.tsx` / `/onboarding/profile-setup` | Registration password/profile, avatar color/preset/photo selection and validation | `number?`, `reservationToken?` | `AuthApi`, `accountLifecycle`, `accountScope`; shared password/profile/avatar rules | `Screen`, `AppText`, `AppInput`, `AppButton`, `Header`, `Avatar`; feedback `showDialog` |
| `app/onboarding/registration-success.tsx` / `/onboarding/registration-success` | Registration confirmation and Voxora number display/copy | `number?` | `SecureSession` | `Screen`, `AppText` |
| `app/onboarding/permissions.tsx` / `/onboarding/permissions` | Notification/contacts permission education and opt-ins; continue to Chats | — | `DevicesApi`, `notificationService` | `Screen`, `AppText`, `Avatar` |
| `app/chats/_layout.tsx` | Chat stack and route-specific animations | — | `useTheme` | — |
| `app/chats/new-message.tsx` / `/chats/new-message` | Contact/number search and selection to start a conversation | — | `contactsRepository`, `NumbersApi` | `Screen`, `AppText`, `Avatar` |
| `app/chats/[number].tsx` / `/chats/:number` | Conversation timeline/composer; text/media/voice send; delivery states; menus, presence, attachments, and call actions | `number`, `highlightMessageId?`, `fromNotification?` | contacts, blocked, settings, messages, conversations and attachments repositories; `voiceRecorder`, `voicePlayer`, `mediaTransport`, `wsTransport`, `presenceService`, `linkPreviewService`, `securityService`, `accountScope`, `callManager`, API client/numbers, haptics | `Screen`, `AppText`, `Avatar`, `VoiceMessageBubble`; feedback dialogs/confirm |
| `app/chats/[number]/info.tsx` / `/chats/:number/info` | Message delivery/read details and sender/contact metadata | `number`, `messageId` | `messagesRepository`, `contactsRepository` | — |
| `app/chats/[number]/search.tsx` / `/chats/:number/search` | Search messages in one conversation and highlight matching snippets | `number` | `messagesRepository`, `getConversationId`, `contactsRepository` | — |
| `app/chats/forward.tsx` / `/chats/forward` | Recipient selection and forwarding of messages or attachments | `messageIds?`, `attachmentId?`, `fromNumber?` | conversations, contacts, messages, blocked and attachments repositories; `mediaTransport`, `wsTransport` | Feedback dialogs/confirm |
| `app/chats/shared-media.tsx` / `/chats/shared-media` | Conversation photos/documents and open/select/share/delete actions | `number?`, `conversationId?` | attachments, contacts, messages repositories; `getConversationId` | Feedback confirm |
| `app/chats/media-viewer.tsx` / `/chats/media-viewer` | Full-screen media viewer with share/download and preview/privacy settings | `attachmentId?`, `messageId?`, `conversationId?` | attachments, messages, contacts and settings repositories | Feedback `showDialog` |
| `app/chats/document-preview.tsx` / `/chats/document-preview` | Document/image/PDF preview, open/share/download actions | `attachmentId?`, `messageId?` | attachments, messages, contacts repositories; PDF parser | Feedback `showDialog` |
| `app/contacts/_layout.tsx` | Contacts stack and theme-backed route surface | — | `useTheme` | — |
| `app/contacts/add.tsx` / `/contacts/add` | Verify a Voxora number, preview profile, add contact | `initialNumber?` | `contactsRepository`, `NumbersApi`, `SecureSession` | `Screen`, `AppText` |
| `app/contacts/[number].tsx` / `/contacts/:number` | Contact information, block state, message/voice/video actions | `number` | contacts and blocked repositories; `callManager`, `NumbersApi` | `Screen`, `AppText`, `Avatar` |
| `app/calls/active.tsx` / `/calls/active` | Active voice-call identity, elapsed/status, mute/audio route/keypad/end controls | `startCallNumber?`, `kind?` | `callManager`, call types | `Screen`, `AppText`, `Avatar` |
| `app/calls/incoming.tsx` / `/calls/incoming` | Incoming voice/video caller, accept/decline, voice-only answer and message reply | — (call state is in `callManager`) | `callManager`, call types | `Screen`, `AppText`, `Avatar` |
| `app/calls/video.tsx` / `/calls/video` | Local/remote WebRTC video, camera/mute/speaker/flip/end controls and call status | — (call state is in `callManager`) | `callManager`, `webrtcClient`, call types | `AppText`, `Avatar` |
| `app/calls/[id].tsx` / `/calls/:id` | Call record details, contact context and delete/history actions | `id` | `callsRepository`, `contactsRepository`, `callManager`, call types | `Screen`, `Header`, `AppText` |
| `app/settings/_layout.tsx` | Settings stack and theme-backed route surface | — | `useTheme` | — |
| `app/settings/profile.tsx` / `/settings/profile` | Own profile and links to edit profile, contacts, storage | — | `settingsRepository` | `Screen`, `Avatar` |
| `app/settings/edit-profile.tsx` / `/settings/edit-profile` | Edit display name/about/avatar/photo and save server/local profile | — | `settingsRepository`, `AuthApi`, `accountScope`; shared profile/avatar rules | `Screen`, `AppText`, `AppInput`, `AppButton`, `Avatar`; feedback |
| `app/settings/account.tsx` / `/settings/account` | Account details, change password, logout/delete/local account data | — | `SecureSession`, `AuthApi`, `accountLifecycle`, `AccountApi`; shared password rules | `Screen`, `AppText`, `AppInput`, `AppButton`; feedback/strong confirm |
| `app/settings/appearance.tsx` / `/settings/appearance` | System/light/dark appearance selection | — | theme provider/tokens | `Screen`, `VoxoraLogo` |
| `app/settings/notifications.tsx` / `/settings/notifications` | Notification enablement, preview privacy, sound/vibration and troubleshoot entry | — | `settingsRepository`, `notificationService` | `Screen`; switches/icons |
| `app/settings/privacy.tsx` / `/settings/privacy` | Presence/last-seen/typing/read-receipt privacy preferences | — | `settingsRepository` | `Screen` |
| `app/settings/security.tsx` / `/settings/security` | App lock, PIN and auto-lock timeout settings | — | `settingsRepository`, `securityService`, haptics | `Screen` |
| `app/settings/blocked.tsx` / `/settings/blocked` | Blocked contacts list and unblock confirmation | — | `blockedRepository` | `Screen`, `VoxoraLogo`; feedback dialog |
| `app/settings/storage.tsx` / `/settings/storage` | Database/cache/media usage, clear storage/data and media preferences | — | database, `settingsRepository`, `notificationService` | `Screen`; feedback/confirm/strong confirm |
| `app/settings/calling.tsx` / `/settings/calling` | Calling quality, data use, relay and call configuration | — | `settingsRepository`, `wsClient` | `Screen` |
| `app/settings/call-troubleshoot.tsx` / `/settings/call-troubleshoot` | Device/platform/permission diagnostics and guidance for notification, battery and call setup | — | notification permission status | `Screen` |

### Navigation, parameters, and routes

- Root startup `/` and `/splash` redirect to `/onboarding/splash`; the onboarding
  splash checks stored session/account state and routes to the relevant flow.
- Tab routes are `/chats`, `/calls`, `/contacts`, and `/settings`. The hidden
  `(tabs)/index` redirects to Chats.
- Dynamic route parameters are listed in the table; notification navigation
  additionally passes `fromNotification=1` to an individual chat.
- The existing scheme is `voxora://`, declared in `app.json`.
- Tab bar height is 60 px with 8 px top/bottom padding, themed selected/unselected
  colors, and caption-size labels. Tab presses invoke navigation haptics.
- Root and nested stacks hide native headers and set scene backgrounds from the
  current theme. Chat stack has the route-specific transition behavior listed
  above; the Flutter router must reproduce these and support notification taps.

## B. Component inventory

| Component file | Current responsibility / parity notes |
|---|---|
| `src/components/AppButton.tsx` | Primary/secondary/outline/ghost buttons; sm/md/lg sizing; spinner, optional leading/trailing icon, disabled/loading opacity, full width; uses `radii.chamfer`. |
| `src/components/AppInput.tsx` | Labelled themed text field with focused/error border, helper/error text, leading/trailing icons and typing haptics. |
| `src/components/AppText.tsx` | Design-token text variants, named/custom color, weight, alignment, uppercase and letter spacing. |
| `src/components/Avatar.tsx` | Avatar image, initials/color descriptors and eight preset icons; optional online badge; supports named or numeric sizes. |
| `src/components/BrandHeader.tsx` | Sound-wave brand emblem/wordmark, optional right-side actions. |
| `src/components/Divider.tsx` | Token-aware width, thickness, color and margins. |
| `src/components/Header.tsx` | Back/title/subtitle/action header with navigation haptic and border toggle. |
| `src/components/ListItem.tsx` | Reusable left/title/subtitle/right row, optional press/disabled state and divider. |
| `src/components/Screen.tsx` | Safe areas, themed background/status bar, optional scrolling and keyboard avoidance. |
| `src/components/VoxoraLogo.tsx` | SVG-like logo with five individually delayed/pulsing acoustic bars. |
| `src/components/VoiceMessageBubble.tsx` | Voice attachment player UI: playback/progress/seeking/speed, waveform, duration/size, upload/download/error/retry/cancel states and delivery ticks. |
| `src/components/AppLockOverlay.tsx` | Global four-digit PIN overlay; security settings subscription, lock/unlock feedback/shake, coordinates with active calls. |
| `src/components/index.ts` | Barrel exports the shared UI components and feedback group. |
| `src/components/feedback/AppDialog.tsx` | Dismissible/mandatory themed modal with one to three actions and Android back handling. |
| `src/components/feedback/ConfirmDialog.tsx` | Convenience exports for promise-based `confirm` and `strongConfirm`. |
| `src/components/feedback/FeedbackContext.tsx` | Global dialog queue, promise-based confirm, typed toast, strong confirm, imperative delegates and normalized-error presentation. |
| `src/components/feedback/FullScreenError.tsx` | Full-page failure message/icon with optional retry/back. |
| `src/components/feedback/GlobalErrorBoundary.tsx` | Catches render errors and shows restart UI; dev logging and unhandled rejection hook. |
| `src/components/feedback/InlineError.tsx` | Inline error state with optional retry action. |
| `src/components/feedback/OfflineBanner.tsx` | Global connection banner driven by WebSocket/server-wake status; 2.5 s launch grace period and slide animation. |
| `src/components/feedback/ServerWakingState.tsx` | Loading card explaining server wake with spinner and optional messages. |
| `src/components/feedback/StrongConfirmModal.tsx` | Destructive confirmation requiring user to type a confirmation word; keyboard-aware. |
| `src/components/feedback/Toast.tsx` | Animated info/success/error toast, optional action, auto-dismiss timer. |
| `src/components/feedback/index.ts` | Barrel exports feedback components/context. |

Implementation target: port these as shared Flutter widgets/providers before
screen slices, including semantics/accessibility and all loading, empty, retry,
disabled and error states.

## C. Service, data, and contract inventory

### REST/API services

| Source | Current responsibility and contract surface |
|---|---|
| `src/services/api/client.ts` | Selects development/production base URL, JSON/error mapping, bearer token injection, request timeout and single-flight refresh-token rotation/retry. |
| `src/services/api/auth.ts` | Register, login, logout, change password, refresh, profile read/update and queued offline logout. |
| `src/services/api/numbers.ts` | Number suggestions, reservation, reservation release and public number/profile lookup. |
| `src/services/api/account.ts` | Current account details, account deletion and logout coordination. |
| `src/services/api/devices.ts` | Push-token upload/removal/status, with pending-token handling. |
| `src/services/api/privacy.ts` | Read/update server-side privacy settings. |
| `src/services/api/serverHealth.ts` | `/health` warm-up/polling, waking/awake/error state and subscriber hook. |
| `src/services/api/types.ts` | Typed request/response payloads for all above services. |

Observed REST paths include `/health`, `/v1/auth/register`, `/v1/auth/login`,
`/v1/auth/logout`, `/v1/auth/password`, `/v1/auth/refresh`, `/v1/profile/me`,
`/v1/profile`, `/v1/numbers/suggest`, `/v1/numbers/reserve`,
`/v1/numbers/reservation`, `/v1/numbers/:number`, `/v1/accounts/me`,
`/v1/devices/push-token`, `/v1/privacy`, `/v1/blocks`, `/v1/blocks/:number`,
`/v1/calls/ice-servers`, and `/v1/calls/:callId`. Use actual RN service and
backend implementations as authority; this list is not permission to invent
or change routes.

### Realtime, messaging, calling

| Source | Current responsibility and behavior |
|---|---|
| `src/services/websocket/client.ts` | `/v1/ws` connect/authenticate, connection states, 5-second auth watchdog, foreground/background reconnect policy, queue sync after auth, access-token refresh for 4001, signed-in-elsewhere 4003 and revoked-session 4002 callbacks, and reconnect backoff/server-restart handling. |
| `src/services/messaging/wsTransport.ts` | Outgoing/incoming message transport; persists messages, pending queue, delivery/read updates, offline queue processing, call-event queue records, notification creation and read receipts. |
| `src/services/presence/presenceService.ts` | Per-number online/last-seen/typing state, subscription events and last-seen formatting; must preserve privacy/block semantics. |
| `src/services/crypto/messageCrypto.ts` | JSON payload UTF-8 bytes encoded as Base64; decodes payload and falls back to `{text: ciphertext}` for invalid/plain text. It is not encryption/E2EE. Dart tests must match UTF-8/surrogate/padding/fallback wire behavior. |
| `src/services/calling/signalingClient.ts` | Translates `call.*` WebSocket events/callbacks, buffers up to 30 early signals per call and sends invite/accept/decline/cancel/end/signal/state frames. |
| `src/services/calling/webrtcClient.ts` | Peer connection and media capture, ICE setup/queued candidates, remote/local tracks, video bitrate constraints, audio mode, camera and media controls. |
| `src/services/calling/callManager.ts` | Call lifecycle/state machine; permissions; TURN credentials; incoming/outgoing call coordination; call timers, route state, mute/speaker/Bluetooth/camera; ongoing/missed-call notification; records and quality/error information. |
| `src/services/calling/types.ts` | Call kinds, active call state/info, client interfaces, callbacks and quality data. |

The contract in `docs/protocol.md` and `packages/protocol/src/index.ts` defines
connection authentication; `message.send/accepted/failed/received/delivered/read`;
`queue.sync/items/acknowledge`; typing and presence events; and call
invite/accept/decline/cancel/end/signal/state plus incoming/ringing/accepted/
declined/cancelled/ended/failed server events. Important documented limits
include 5-second authentication, 30-second ping/pong, 30 message events per
10 seconds, typing limit 15 per 5 seconds and max 20 presence subscriptions.
Preserve close code 4001 auth, 4002 revoked, 4003 signed in elsewhere, 1008
policy/rate limit, and 1012 server restart handling exactly as documented and
implemented.

### Media, audio, security, accounts, errors

| Source | Current responsibility and parity notes |
|---|---|
| `src/services/media/mediaTransport.ts` | Image/document preparation and transfer; size/progress/stall timeout, upload/download cancellation/retry, local/remote attachment states and thumbnail metadata. Constants include 1600 px image edge, JPEG quality 0.7, 1.5 MiB image max, 10 MiB document max, 30 s stall timeout. |
| `src/services/audio/voiceRecorder.ts` | Permissions, recording lifecycle, lock hands-free gesture, progress polling, duration hard cap 300 s and discard under 1 s. |
| `src/services/audio/voicePlayer.ts` | Single active player state, playback controls, progress, seek and speed cycling. |
| `src/services/audio/waveformUtils.ts` | 48-bar waveform; dB normalization to 0..255 with minimum visible amplitude; linear resampling; mm:ss format. |
| `src/services/preview/linkPreviewService.ts` | Fetches/creates HTTPS link preview metadata for messages, subject to current behavior and media policy. |
| `src/services/security/securityService.ts` | PIN storage/verification, device fingerprint, app lifecycle lock, auto-lock timeout and lock observers. |
| `src/services/storage/secureSession.ts` | Per-account access/refresh/FCM/PIN keys, session and pending-push-token handling, legacy session-key migration helpers. Never stores password. |
| `src/services/accounts/accountScope.ts` | Stable account ID derivation, database name, per-account secure keys, last-active account index and active scope. |
| `src/services/accounts/accountLifecycle.ts` | Open/close/switch account; database/profile/session initialization; logout/retry queue; notification/cache reset and optional local erase. |
| `src/services/errors/appError.ts` | Error taxonomy, normalization, retryability, user messages/presentation, presenter registration and centralized error handling. |
| `src/services/haptics.ts` | Navigation/typing/impact/notification haptic wrappers. |
| `src/services/index.ts`, `src/services/storage/index.ts`, `src/services/calling/index.ts`, `src/services/api/index.ts` | Barrel exports, not independent feature services. |

### SQLite and repositories

`src/database/db.ts` applies the migrations below in order. Preserve existing
table/column names and migration sequence in Drift. Migration 6 is an additive
column guard; later additive changes are listed separately.

| ID | Name | Change |
|---:|---|---|
| 1 | `001_initial_schema` | Contacts, blocked, conversations, messages, pending_messages and indexes. |
| 2 | `002_message_timestamps_and_forwarding` | Message sent/delivered/read timestamps and `isForwarded`. |
| 3 | `003_local_settings` | Key/value local settings. |
| 4 | `004_link_previews` | Message `linkPreview` and link previews table. |
| 5 | `005_attachments` | Attachments table and message/conversation indexes. |
| 6 | `006_attachment_error_reason` | Attachment `errorReason`. |
| 7 | `007_voice_attachments` | Voice duration/waveform/listened metadata. |
| 8 | `008_profile_metadata` | Contact profile/about/avatar metadata and conversation avatar metadata. |
| 9 | `009_calls_history` | Calls history table and lookup indexes. |

Tables: `migrations`, `contacts`, `blocked`, `conversations`, `messages`,
`pending_messages`, `local_settings`, `link_previews`, `attachments`, `calls`.
The original columns are detailed in `src/database/db.ts`; include all nullable,
default, unique and index properties rather than relying only on this summary.

| Repository source / singleton | Responsibilities |
|---|---|
| `src/database/repositories/settingsRepository.ts` / `settingsRepository` | Theme, profile, notification/privacy/security/calling/media preferences; server privacy synchronization; subscriptions. Theme is persisted under `local_settings.key = appearance.theme` with default `system`. |
| `src/database/repositories/messagesRepository.ts` / `messagesRepository` | Message CRUD, query/search/around-message and status updates; conversation ID helper. |
| `src/database/repositories/conversationsRepository.ts` / `conversationsRepository` | Conversation list/search, read state, latest message, delivery state and avatar updates. |
| `src/database/repositories/contactsRepository.ts` / `contactsRepository` | Contact CRUD, lookup by number, search and profile metadata. |
| `src/database/repositories/blockedRepository.ts` / `blockedRepository` | Block/unblock/list/check and server synchronization. |
| `src/database/repositories/attachmentsRepository.ts` / `attachmentsRepository` | Attachment CRUD, progress, subscription and recovery of stuck transfers. |
| `src/database/repositories/callsRepository.ts` / `callsRepository` | Add/query/update/delete calls and clear history globally or per contact. |

### Pinned Flutter stack for the feasibility spike

This is the requested stack, not yet validated or installed:

| Concern | Target |
|---|---|
| Routing | `go_router`; preserve the route tree, `voxora://` deep links, and notification-tap navigation. |
| State | Riverpod for auth/theme/feedback and feature state. |
| Database | Drift/SQLite; one repository corresponding to each existing RN repository. |
| REST | Dio; preserve token refresh and error mapping from `api/client.ts` and `errors/appError.ts`. |
| WebSocket | `web_socket_channel`; preserve protocol, lifecycle and reconnect semantics. |
| Models/validation | Dart with Freezed and `json_serializable`; port protocol/shared validation and test against TS golden vectors. |
| Secure storage | `flutter_secure_storage`; preserve per-account key names from `secureSession.ts`. |
| Calling | `flutter_webrtc`, `flutter_callkit_incoming`, Android full-screen/foreground service behavior. |
| Notifications | `firebase_messaging`, `flutter_local_notifications`, plus appropriate native action/background support. |
| Audio | `record`, `just_audio` or equivalent; match waveform algorithm and recorder/player behavior. |
| Media/native | `image_picker`, `file_picker`, `gal` or `photo_manager`, `share_plus`, `path_provider`, PDF viewer/parser equivalent, `flutter_svg`, `wakelock_plus`, built-in `HapticFeedback` and clipboard. |
| Icons | Bundle the same Ionicons font/glyph map. Do not substitute lookalike Material icons. |
| Code layers | `lib/app`, `lib/core`, `lib/data`, `lib/features/<feature>`, `lib/shared/widgets`. |

## D. Design-token sheet

Source of truth: `src/theme/tokens.ts`, `src/theme/ThemeProvider.tsx`,
`src/theme/nativeTheme.ts`, and `settingsRepository.ts`.

### Colors

| Token | Light | Dark |
|---|---|---|
| `bg` | `#F6F5F1` | `#101114` |
| `surface` | `#FFFFFF` | `#1A1B20` |
| `text` | `#202124` | `#F5F5F5` |
| `secondary` | `#85847F` | `#92939B` |
| `accent` | `#D97757` | `#E58B6D` |
| `border` | `#E8E6E0` | `#292A30` |
| `error` | `#BA1A1A` | `#FFB4AB` |
| `success` | `#1B873F` | `#62DD9E` |
| `statusBar` | `#202124` | `#F5F5F5` |
| `glow` | `rgba(217, 119, 87, 0)` | `rgba(229, 139, 109, 0.18)` |
| `subtle` | `rgba(32, 33, 36, 0.05)` | `rgba(245, 245, 245, 0.06)` |
| `overlay` | `rgba(0, 0, 0, 0.4)` | `rgba(0, 0, 0, 0.65)` |

### Spacing, radii, typography

- Spacing: `none=0`, `xs=4`, `sm=8`, `md=12`, `lg=16`, `xl=20`, `xxl=24`,
  `xxxl=32`, `huge=48`, `massive=64`.
- Radii: `none=0`, `xs=4`, `sm=8`, `md=12`, `lg=16`, `xl=20`, `xxl=24`,
  `chamfer=22`, `full=9999`.
- Font sizes: `caption=12`, `subhead=13`, `bodySm=14`, `body=15`,
  `bodyLg=16`, `title=18`, `headline=22`, `display=28`, `hero=36`.
- Weights: regular 400, medium 500, semibold 600, bold 700.
- Line heights: caption 16, subhead 18, bodySm 20, body 22, bodyLg 24,
  title 24, headline 28, display 34, hero 42.
- Letter spacing: tight -1.0, snug -0.5, normal 0, wide 0.5, wider 1.5,
  tagline 3.2.
- There is no shared shadow-token map. Shadows/elevation/glows are
  component/screen-specific and must be inventoried/ported from each
  `StyleSheet`; examples include button shadows, dialog elevation, toast shadow,
  call animation glows and logo/card elevation.

### Theme behavior

- Modes are `system`, `light`, `dark`; default is `system`.
- The persisted preference is `appearance.theme` in `local_settings`, defaulting
  to `system`; settings repository notifications update active theme.
- System mode follows the OS color scheme. Android system background and
  navigation bar style follow theme; status bar style switches light/dark.
- Root content waits for stored theme resolution before hiding the splash screen.
- Flutter requirement: `ThemeData` light/dark plus a `ThemeExtension` carrying
  every color/spacing/radius/typography token and the same persistence/system
  behavior.

## E. Notification deep-dive

### Initialization and push-token lifecycle

- `notificationService.initNotifications()` stores the router, creates Android
  channels, registers foreground handlers and FCM token-refresh listener,
  uploads the device token through `DevicesApi`, registers the Expo
  `TaskManager` background task and checks notification cold-start navigation.
- Permission is requested through Expo Notifications. The device push token is
  synced to the current account; token refresh updates the backend, and failures
  are queued in secure storage for retry.
- Background interaction registration is separate: `registerBackgroundHandler`
  installs the notifee background-event callback at module/root evaluation.
- Notification taps validate `accountId` against the active account before
  routing. Incoming call opens `/calls/incoming`, missed call opens
  `/calls/:id`, and a message opens `/chats/:number` with
  `fromNotification=1`.

### Foreground, background, and killed-state message behavior

- Incoming messages are persisted by `wsTransport`; local notifications are
  suppressed for the currently open conversation, blocked senders, or disabled
  notification setting.
- Sender display name/avatar are resolved from contacts. Preview mode is
  `show_all`, `sender_only`, or `hide_all`. Media body labels are normalized for
  photo/document/voice messages. Account ID and conversation/phone metadata are
  attached to the local notification.
- Android uses `MessagingStyle`, replaces the single conversation notification
  (`conv-<conversationId>`) instead of accumulating old messages, and provides
  Reply and Mark as read actions. Mark as read persists locally and sends
  privacy-permitted `message.read` receipts.
- Foreground notification actions are handled through `notifee.onForegroundEvent`;
  background actions through `notifee.onBackgroundEvent`. Cold-start tap is read
  via `getInitialNotification`.
- Inline reply works through both foreground and headless paths. In killed/
  background state it opens the account-scoped SQLite DB, saves outgoing message
  and pending queue row, retrieves/refreshes the access token, opens a dedicated
  WebSocket, authenticates, sends receipts for unread inbound messages, Base64
  serializes the reply and sends `message.send`, waits for `message.accepted`
  with a hard 15-second deadline, then updates local state and notification.
  Failure marks the message failed and offers a retry action. Preserve timing
  stages and do not convert failures into successful sends.
- FCM is a data-only wake signal according to `docs/protocol.md`; do not include
  sender/message plaintext in server push. On wake, `TaskManager` invokes
  `handleBackgroundWake`, which syncs `queue.items`, persists them, sends
  delivery receipts, acknowledges queue IDs and allows 300 ms for frames to
  flush. Overall wake synchronization races a 20-second timeout.

### Calls, channels, assets, and native configuration

- Android channels include `messages`, `messages_v2`, and `calls`. Message
  channel IDs are versioned by sound/vibration booleans because Android cannot
  mutate those properties on an existing channel.
- Message/call accent and small-icon key are `#D97757` and `ic_notification`;
  message sound is `assets/sounds/voxora_notification.wav`.
- `plugins/withNotificationIcons.js` copies mdpi through xxxhdpi images into
  generated Android `res/drawable-*` as `ic_notification.png` and
  `notification_icon.png`. `app.json` configures the notification plugin,
  accent, sound, and Android drawable. Recreate this as Flutter Android native
  resources, not just Flutter assets.
- Missed call notifications check blocked status, enabled setting and preview
  mode; tap opens call details. Incoming-call wake fetches the existing call
  record, ignores ended calls/blocked callers, resolves a caller name, starts
  WebSocket connection and displays a high-importance Android full-screen call
  notification with Decline/Accept actions. It clears an unanswered notification
  after roughly 46 seconds.
- No explicit CallKit source integration or checked-in Expo-generated iOS
  project was found. iOS foreground/background/killed push, native call
  presentation and call actions therefore remain a spike requirement, not a
  verified parity claim.
- Firebase configuration is to be supplied later by the user. Do not commit
  secrets or substitute placeholder configuration for device acceptance tests.

## F. Feature parity matrix

Statuses are honest as of discovery. `partial` means a visual slice or scaffold
exists, not a working feature. Verification column states the evidence required
before marking done.

| Feature | Principal RN sources | Flutter approach | Status | Verification |
|---|---|---|---|---|
| App shell/startup/auth providers | `app/_layout.tsx`, `app/index.tsx`, `app/splash.tsx`, `app/onboarding/splash.tsx`, `src/contexts/index.tsx` | go_router startup gate, account-scoped token restore/refresh, Drift open/migrate, Chats tab shell | partial (startup/session/DB bootstrap and Chats entry; auth providers, profile sync, WS/push pending) | cold start signed out/in, token restore/refresh, restart and redirect tests |
| Design system/theme | `src/theme/*`, all shared components | `AppTheme` plus full-token `ThemeExtension`, persisted system/light/dark mode | partial | component gallery/goldens in both themes; system mode and persisted preference |
| Welcome/onboarding/account | `app/onboarding/*`, `src/services/api/auth.ts`, account/session services | Onboarding routes + Dio/secure storage + ported validators | partial (registration/login, secure token storage, session restore, and account bootstrap; permissions/profile sync pending) | per-screen loading/error/populated widget tests; registration/login/logout/session restore integration |
| Tab shell/main lists | `app/(tabs)/*`, database repositories | go_router shell + local Chats and Contacts repositories; Calls remain pending | partial (Chats/Contacts listing and search; minimal Settings/Privacy; tab-stack parity and Calls pending) | tabs, retained/reset stack semantics, populated/search/error/empty states |
| SQLite and repositories | `src/database/db.ts`, `src/database/repositories/*`, `src/services/accounts/*` | Drift SQL migrations preserve the existing table/column names and order; contacts, conversations, and messages repositories | partial (9-migration schema, account DB selection, local contact CRUD/search, conversation search/history, and unread clearing) | fresh DB and each migration version; repository parity tests; account scope tests |
| Messaging/realtime | `app/chats/*`, `wsTransport.ts`, `websocket/client.ts`, `presenceService.ts`, `protocol.md` | WebSocket text transport follows the existing protocol | partial (text send/receive, local outbox, accepted/delivery status and retry; preference-gated read receipts; media, typing/presence pending) | frame fixtures; send/receive/receipts/typing/presence; reconnect/queue/offline tests |
| Contact lookup/profile | `app/(tabs)/contacts.tsx`, `app/chats/new-message.tsx`, `app/contacts/*`, contacts repository, `NumbersApi` | Local contact directory, authenticated number lookup, profile edit/remove, local conversation picker and Message action | partial (no address-book import, blocking, public-profile refresh, or call action) | registry auth/response fixtures; self-lookup prevention; save/message, CRUD/search, thread reuse and profile flows |
| Conversation search/info/forward | chat route files, messages/conversations repositories | Feature routes using existing repository operations | todo | route parameter, results/empty/error, forwarding recipient and delivered message tests |
| Attachments/documents/media | `mediaTransport.ts`, attachment/message routes/repositories, `pdfParser.ts` | pinned pickers/storage/transfer/PDF packages | todo | image/document upload/download/progress/cancel/retry/share/PDF tests on Android+iOS |
| Voice messages | `voiceRecorder.ts`, `voicePlayer.ts`, `waveformUtils.ts`, `VoiceMessageBubble.tsx` | `record` + `just_audio`/equivalent and exact waveform functions | todo | recording limits, permission denial, 48-bar golden vectors, playback/seek/rate/restart |
| Notifications/background reply | `notificationService.ts`, permissions/settings routes, Expo plugin/assets, protocol | FCM/local notification/native action setup; account-scoped headless execution | todo | foreground/background/killed tests, tap routing, inline reply, privacy/block/mute/action tests on both OS |
| Calling | `callManager.ts`, `signalingClient.ts`, `webrtcClient.ts`, call screens, protocol | flutter_webrtc + CallKit/full-screen incoming call integration | todo | voice/video/relay/audio routes/camera flip/interruption/network switch on real devices |
| Contacts/block/privacy | contact routes, repositories, `settingsRepository`, protocol | Contacts/privacy features and server-backed block repository | todo | block reciprocity, hidden presence/last-seen, anti-enumeration and contact lookup tests |
| Settings/security/app lock | settings routes, `securityService.ts`, settings repository, `AppLockOverlay.tsx` | Local settings hub and persisted read-receipt toggle; remaining settings to follow | partial (Privacy/read receipts only; profile, appearance, notifications, security, and account settings pending) | toggle defaults/persistence; later PIN/autolock/lifecycle/call exemption and destructive confirmation tests |
| Error/feedback/offline | `appError.ts`, `components/feedback/*`, `OfflineBanner.tsx` | Riverpod feedback state, Flutter/global/platform error handlers, shared widgets | todo | error taxonomy parity, offline/waking transitions, dialog queue/toast/retry tests |
| Brand/icons/OS chrome/accessibility | `assets/*`, Ionicons usage, `nativeTheme.ts`, `app.json`, Android resources | Bundled icon font/assets and native Android/iOS config | todo | icon glyph mapping, splash/status/nav bars, safe areas, keyboard, text scaling, iPad and accessibility review |
| CI/release | `.github/workflows/ci.yml`, current project config | Flutter analyze/test/build jobs, macOS iOS job | todo | CI Android/iOS builds; release builds and staged rollout readiness |

## G. Risks

| Risk | Evidence / mitigation |
|---|---|
| iOS full-screen incoming call and killed-state actions differ from Android | Existing source has Android full-screen notification configuration but no explicit CallKit integration; spike on physical iPhone before relying on parity. |
| Background reply is a time-bounded mini-client, not just a notification action | Existing flow persists pending state, refreshes token, opens a separate authenticated WebSocket, waits up to 15 seconds and reconciles failures. Exercise killed app, expired token, timeout and offline cases. |
| WebRTC/audio routing varies by OS, device and accessory | Validate microphone/camera, ICE/TURN relay, speaker/earpiece/Bluetooth, call interruptions, route changes and reconnect on real devices. |
| Protocol/schema drift silently breaks messaging | Backend and protocol are frozen; use source contract fixtures/golden tests, preserve close codes, payload fields, rate limits and queue acknowledgements. |
| Visual parity drifts through substitutions | Bundle Ionicons rather than replacing with Material Icons; use full light/dark component gallery and per-screen image comparison. |
| Existing UI overstates encryption | Active/video call screens show “E2EE” while current crypto is Base64. New Flutter copy must stay truthful; explicit parity exception recorded above. |
| Native push assets/config are not only Dart code | Android icon/sound/channel/manifest behaviors need native resources; Firebase config arrives later and must be used only in local/CI secret-safe configuration. |
| Account-scoped data and settings can cross accounts | Preserve account ID derivation, DB selection, secure key names and notification `accountId` guard. |
| Existing library APIs/plugin versions may not support required platform behavior | Pinned stack is subject to the time-boxed spike. Record package versions and any justified deviation before implementation. |

## H. Open questions and verification limits

Resolved by the migration brief and not open: platform/web scope, parity target,
backend changes, local DB schema/order, encryption description, and application
ID/signing.

Still open or not verifiable from the current environment:

1. What minimum Android and iOS deployment versions and representative device
   matrix should acceptance tests cover?
2. Which real Android device(s), physical iPhone and macOS CI/Mac will be
   available for the Step 1 real-device spike? This Windows environment has no
   connected Android/iOS device; iOS builds cannot run here.
3. Firebase/APNs configuration and credentials are intentionally pending from
   the user; push acceptance cannot be claimed until supplied and configured.
4. iOS CallKit/background-call behavior and killed-state inline reply have not
   been demonstrated on hardware.

No endpoint/event gaps are being proposed. Any ambiguity discovered in source
or backend behavior during implementation must be brought back for review
instead of guessed.

## How to run the existing projects

Flutter scaffold, from `flutter_app/`: `flutter pub get`, `flutter analyze`,
`flutter test`, `flutter run`. Android requires Android SDK; iOS requires macOS
and Xcode. The current scaffold does not yet include the pinned package set.

The current Expo app is still the functional reference application. Keep it
untouched until the parity matrix and definition-of-done criteria in
`docs/flutter-migration-plan.md` and the migration brief are satisfied.
