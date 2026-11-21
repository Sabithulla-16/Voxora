# Voxora Feedback & Consistent Error Handling System

This document outlines the comprehensive audit, shared building blocks, unified error taxonomy, and confirmation mechanisms implemented across Voxora for consistent error handling and dialog presentation.

---

## 1. Phase 1: Comprehensive Audit

### 1.1 Alert / Toast / Prompt Call Sites (Pre-Migration vs Post-Migration)

| File | Trigger | Original Text / Call | Post-Migration Implementation |
|---|---|---|---|
| `app/(tabs)/contacts.tsx:140` | Quick Call action | `Alert.alert('Voice Call', 'Direct voice calling ...')` | `showDialog({ title: 'Voice Call', ... })` |
| `app/(tabs)/contacts.tsx:144` | Quick Video action | `Alert.alert('Video Call', 'High-definition video ...')` | `showDialog({ title: 'Video Call', ... })` |
| `app/chats/document-preview.tsx:179` | Open file not downloaded | `Alert.alert('Notice', 'File is not downloaded locally yet')` | `showDialog({ title: 'Notice', ... })` |
| `app/chats/document-preview.tsx:216` | System sharing error | `Alert.alert('Share Error', shareErr?.message)` | `showDialog({ title: 'Share Error', ... })` |
| `app/chats/document-preview.tsx:270` | Save document failure | `Alert.alert('Save Failed', err?.message)` | `showDialog({ title: 'Save Failed', ... })` |
| `app/chats/document-preview.tsx:293` | Delete document failure | `Alert.alert('Delete Failed', err?.message)` | `showDialog({ title: 'Delete Failed', ... })` |
| `app/chats/forward.tsx:191` | Exceeded recipient count | `Alert.alert('Limit reached', 'You can only forward to up to 5 chats')` | `showDialog({ title: 'Limit reached', ... })` |
| `app/chats/media-viewer.tsx:178` | Share image error | `Alert.alert('Share Error', shareErr?.message)` | `showDialog({ title: 'Share Error', ... })` |
| `app/chats/media-viewer.tsx:232` | Save image error | `Alert.alert('Save Failed', err?.message)` | `showDialog({ title: 'Save Failed', ... })` |
| `app/chats/media-viewer.tsx:267` | Delete image failure | `Alert.alert('Delete Failed', err?.message)` | `showDialog({ title: 'Delete Failed', ... })` |
| `app/chats/shared-media.tsx:169` | Delete selected media | `Alert.alert('Delete Selected Media?', 'Delete N items?')` | `confirm({ title: 'Delete Selected Media?', ... destructive: true })` |
| `app/chats/[number].tsx:1216` | Unblock contact | `Alert.alert('Unblock Contact', ...)` | `confirm({ title: 'Unblock Contact', ... })` |
| `app/chats/[number].tsx:1236` | Block contact | `Alert.alert('Block Contact', ...)` | `confirm({ title: 'Block Contact', ... destructive: true })` |
| `app/chats/[number].tsx:1528` | Delete message | `Alert.alert('Delete message?', ...)` | `confirm({ title: 'Delete Message?', ... destructive: true })` |
| `app/chats/[number].tsx:1581` | Save file error | `Alert.alert('Save Failed', ...)` | `showDialog({ title: 'Save Failed', ... })` |
| `app/chats/[number].tsx:1612` | Video not supported | `Alert.alert('Notice', "Video isn't supported yet")` | `showDialog({ title: 'Notice', ... })` |
| `app/chats/[number].tsx:1637` | Photo selection error | `Alert.alert('Error', ...)` | `showDialog({ title: 'Photo Selection Failed', ... })` |
| `app/chats/[number].tsx:1646` | Camera permission denied | `Alert.alert('Permission Denied', ...)` | `showDialog({ title: 'Permission Denied', ... })` |
| `app/chats/[number].tsx:1678` | Camera capture error | `Alert.alert('Error', 'Camera error')` | `showDialog({ title: 'Camera Error', ... })` |
| `app/chats/[number].tsx:1724` | Video document rejected | `Alert.alert('Notice', "Video isn't supported yet")` | `showDialog({ title: 'Notice', ... })` |
| `app/chats/[number].tsx:1769` | Document pick error | `Alert.alert('Error', ...)` | `showDialog({ title: 'Document Selection Failed', ... })` |
| `app/onboarding/number-selection.tsx:183` | Refresh error | `Alert.alert('Unable to load numbers', ...)` | `showDialog({ title: 'Unable to Load Numbers', ... })` |
| `app/onboarding/number-selection.tsx:336` | Expired reservation | `Alert.alert('Reservation Expired', ...)` | `showDialog({ title: 'Reservation Expired', ... })` |
| `app/onboarding/number-selection.tsx:362` | Number conflict/taken | `Alert.alert('Number No Longer Available', ...)` | `showDialog({ title: 'Number No Longer Available', ... })` |
| `app/onboarding/number-selection.tsx:370` | Registration error | `Alert.alert('Registration Failed', ...)` | `showDialog({ title: 'Registration Failed', ... })` |
| `app/onboarding/profile-setup.tsx:74` | Photo permission denied | `Alert.alert('Photo Library Permission', ...)` | `showDialog({ title: 'Photo Library Permission', ... })` |
| `app/onboarding/profile-setup.tsx:99` | Missing reservation | `Alert.alert('Missing Reservation', ...)` | `showDialog({ title: 'Missing Reservation', ... })` |
| `app/settings/account.tsx:115` | Logout failure | `Alert.alert('Logout Error', ...)` | `showDialog({ title: 'Logout Error', ... })` |
| `app/settings/account.tsx:197` | Deletion failure | `Alert.alert('Deletion Failed', ...)` | `showDialog({ title: 'Deletion Failed', ... })` |
| `app/settings/blocked.tsx:89` | Unblock server error | `Alert.alert('Unblock Failed', ...)` | `showDialog({ title: 'Unblock Failed', ... })` |
| `app/settings/edit-profile.tsx:89` | Discard dirty form | `Alert.alert('Discard changes?', ...)` | `confirm({ title: 'Discard Changes?', ... destructive: true })` |
| `app/settings/edit-profile.tsx:110` | Photo permission denied | `Alert.alert('Permission Needed', ...)` | `showDialog({ title: 'Permission Needed', ... })` |
| `app/settings/edit-profile.tsx:141` | Photo pick error | `Alert.alert('Error', ...)` | `showDialog({ title: 'Photo Selection Failed', ... })` |
| `app/settings/edit-profile.tsx:205` | Save profile error | `Alert.alert('Error', ...)` | `showDialog({ title: 'Save Failed', ... })` |
| `app/settings/storage.tsx:155` | Clear conversation media | `Alert.alert('Clear Media for X?', ...)` | `confirm({ title: 'Clear Media for X?', ... destructive: true })` |
| `app/settings/storage.tsx:182` | Media deletion error | `Alert.alert('Error', ...)` | `showDialog({ title: 'Clear Failed', ... })` |
| `src/services/audio/voiceRecorder.ts:121` | Microphone permission | `Alert.alert('Microphone Permission Required', ...)` | `showDialog({ title: 'Microphone Permission Required', ... })` |

*Grep check across `app/` and `src/` confirms exactly 0 instances of native `Alert.alert`, `Alert.prompt`, `ToastAndroid`, or `window.confirm` remaining.*

---

### 1.2 Destructive Actions & Confirmation Policy

Every destructive or irreversible action in Voxora requires explicit confirmation:

| Action | Severity | Confirmation Pattern | Word / Button Labels |
|---|---|---|---|
| **Delete Message** | Destructive | `confirm(...)` dialog | Confirm: "Delete" (destructive), Cancel: "Cancel" |
| **Delete Selected Media** | Destructive | `confirm(...)` dialog | Confirm: "Delete" (destructive), Cancel: "Cancel" |
| **Clear Media for Chat** | Destructive | `confirm(...)` dialog | Confirm: "Clear Media" (destructive), Cancel: "Cancel" |
| **Clear Cache** | Destructive | `confirm(...)` dialog | Confirm: "Clear Cache" (destructive), Cancel: "Cancel" |
| **Block Contact** | Caution | `confirm(...)` dialog | Confirm: "Block" (destructive), Cancel: "Cancel" |
| **Unblock Contact** | Action | `confirm(...)` dialog | Confirm: "Unblock", Cancel: "Cancel" |
| **Discard Unsaved Edits** | Caution | `confirm(...)` dialog | Confirm: "Discard" (destructive), Cancel: "Keep Editing" |
| **Remove Profile Photo** | Destructive | `confirm(...)` dialog | Confirm: "Remove" (destructive), Cancel: "Cancel" |
| **Forward to Multiple Chats** | Non-destructive | `confirm(...)` dialog | Confirm: "Forward", Cancel: "Cancel" |
| **Delete All Messages** | Critical | `strongConfirm(...)` modal | Type word: **`DELETE`** (Button: "Delete All Messages") |
| **Log Out and Erase Data** | Critical | `strongConfirm(...)` modal | Type word: **`ERASE`** (Button: "Erase and Log Out") |
| **Delete Account Permanently** | Critical | `strongConfirm(...)` modal | Type word: **`DELETE`** (Button: "Delete Forever") |

---

## 2. Shared Feedback Components

Located in `src/components/feedback/`:

1. **`AppDialog`**:
   - Themed modal dialog respecting theme tokens (`colors.surface`, `colors.border`, `radii.xl`).
   - Supports title, polite message, primary action (with optional `destructive` styling), secondary action, and third action.
   - Hardware Android back button closes non-required dialogs.
   - Fully queued in `FeedbackContext`: only one dialog is rendered at a time; subsequent dialogs wait until the active one closes.
2. **`ConfirmDialog` / `confirm()` helper**:
   - Promise-based helper: `const confirmed = await confirm({ title, message, confirmLabel, cancelLabel, destructive })`.
   - Never uses generic "OK" or "Yes/No" for destructive operations; defaults to specific labels ("Delete", "Discard", "Block").
   - Non-destructive button receives default focus.
3. **`StrongConfirmModal` / `strongConfirm()` helper**:
   - Modal for extreme destructive operations (Delete Account, Erase and Logout, Delete All Messages).
   - Requires typing a specific keyword (`DELETE`, `ERASE`) to enable the confirmation action.
4. **`Toast` / `showToast()` / `toast()`**:
   - Floating snackbar with auto-dismiss (configurable, default 2.5s).
   - Animated entrance and exit, elevated above keyboards and input bars.
   - Supports `'info' | 'success' | 'error'` modes with optional interactive action button.
5. **`OfflineBanner`**:
   - Non-blocking header strip tracking WebSocket connection state and server health.
   - Shows "Reconnecting to Voxora..." in yellow when connecting, and "Offline · Messages queued locally" when offline.
   - Automatically slides out when connectivity is restored.
6. **`ServerWakingState`**:
   - Themed cold-start component with spinner and seconds countdown when the backend is spinning up.
7. **`InlineError`**:
   - Inline error badge with optional "Retry" button for forms and message bubbles.
8. **`FullScreenError`**:
   - Dedicated full-screen failure view with "Try Again" and "Go Back" for unrecoverable screen-level loading errors.
9. **`GlobalErrorBoundary`**:
   - React root error boundary that catches fatal rendering exceptions and presents a polite recovery screen rather than an unhandled white-screen crash.

---

## 3. Error Taxonomy (`AppError`)

Defined in `src/services/errors/appError.ts`. Maps all exceptions, network states, status codes, and SQLite errors into 18 well-defined categories:

| Error Kind | Typical HTTP / Trigger | User-Facing Message | Default Presentation |
|---|---|---|---|
| `network` | Offline, DNS failure, ECONNREFUSED | Couldn't reach Voxora. Check your internet connection and try again. | `toast` |
| `timeout` | 10s request timeout, AbortError | The request took too long to complete. Please try again. | `toast` |
| `server_waking` | Cold start probe | Voxora server is waking up. Please wait a moment while it connects. | `banner` |
| `rate_limited` | HTTP 429 | You're doing that a bit too fast. Please wait a moment and try again. | `toast` |
| `unauthorized` | HTTP 401, invalid credentials | The Voxora number or password you entered is incorrect. | `dialog` |
| `session_revoked` | WS 4002, Refresh token revoked | Your session has expired. Please sign in again with your password. | `session` (login redirect) |
| `signed_in_elsewhere` | WS 4003 | You have signed in to this account on another device. | `dialog` + logout |
| `locked_out` | 5+ password failures | Too many attempts. Please wait N minutes before trying again. | `dialog` |
| `validation` | HTTP 400, Zod failure, weak password | Please check your details and try again. | `inline` |
| `not_found` | HTTP 404 | The requested resource or user was not found. | `toast` |
| `conflict` | HTTP 409, number taken | That Voxora number isn't available. Please choose another one. | `dialog` |
| `unavailable` | HTTP 503, 500 | Voxora is experiencing temporary difficulties. Please try again shortly. | `toast` |
| `storage_full` | SQLITE_FULL, ENOSPC | Not enough storage space on your device. Free up space and try again. | `dialog` |
| `permission_denied` | Camera, Mic, Photos denied | Permission is required to complete this action. | `dialog` |
| `media_expired` | HTTP 410 | This media is no longer available on the server. | `toast` |
| `media_too_large` | HTTP 413, file > 25MB | File is too large. Please select a smaller file. | `toast` |
| `unsupported` | Unsupported video / codecs | This file format isn't supported yet. | `toast` |
| `unknown` | Unhandled fallback | Something went wrong. Please try again in a moment. | `toast` |

---

## 4. Verification and Test Results

1. **Backend Tests**:
   - `npm test --prefix voxora-backend`: **11 test files passed, 97 / 97 tests passed (100%)**.
   - Includes full Argon2id authentication, password validation, escalating lockout (1, 5, 15 min), single active session enforcement, WebSocket code 4003 revocation, and token wiping.
2. **Frontend Type Check**:
   - `npx tsc --noEmit`: **0 errors**.
3. **AppError Unit Tests**:
   - `npx tsx tests/appError.test.ts`: **All 18 AppErrorKind tests, normalization tests, and presentation mappings passed successfully**.
4. **Grep Cleanliness**:
   - `Alert.alert`, `Alert.prompt`, `ToastAndroid`, `window.confirm`: **0 occurrences found across entire project**.
