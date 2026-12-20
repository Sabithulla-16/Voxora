# Voxora Flutter client

This is the parallel Flutter client for the staged Voxora migration. The
existing Expo client and backend remain the current working application while
Flutter parity is built and verified.

## Current status

The Flutter app now has welcome, account creation/sign-in, startup session
restore, account-scoped SQLite migrations, and partial Chats and Contacts
features. Chats lists/searches conversations and shows paginated local history;
text send/receive uses the existing WebSocket contract with a local outbox and
delivery status handling. Contacts lists/searches saved entries, looks up one
Voxora number against the authenticated registry, and supports local save,
profile, rename, and removal. New Message searches saved contacts and supports
authenticated Voxora number lookup; verified accounts can be messaged or saved,
and matching existing threads are reused. Contact profiles have a Message
shortcut. A minimal Settings/Privacy surface persists read-receipt and
typing-indicator preferences. Conversation message search is debounced and
paginated; selecting a result loads nearby context and highlights it. Message
details show local timestamps and delivery/read state. Typing and active-chat
presence use the existing WebSocket protocol; server synchronization for the
typing preference is still pending. Calls, incoming media, blocking,
address-book import, other privacy controls, push notifications, and
permissions remain pending. End-to-end platform/server verification is also
outstanding. The Expo app and backend remain unchanged.

The Android/iOS plugin stack has not been built or verified on devices. Do not
treat package resolution, static analysis, or widget tests as native plugin or
call/notification compatibility evidence.

The generated application identifier `com.voxora.voxora` is for development
only. Verify the existing store identifiers, signing setup, and data migration
requirements before changing it for a release.

## Development

From this directory:

```text
flutter pub get
flutter analyze
flutter test
flutter run
```

For a different backend, pass `--dart-define=VOXORA_API_URL=<base-url>` to
`flutter run`. The default is the existing Voxora backend URL.

Android builds require the Android SDK. iOS builds require macOS and Xcode.
See [the migration plan](../docs/flutter-migration-plan.md) for scope, parity
checklists, phase gates, and compatibility requirements.
