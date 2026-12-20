import 'dart:async';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../features/calls/active_call_screen.dart';
import '../features/calls/call_details_screen.dart';
import '../features/calls/calls_repository.dart';
import '../features/calls/calls_screen.dart';
import '../features/calls/incoming_call_screen.dart';
import '../features/calls/video_call_screen.dart';
import '../features/chats/attachments_repository.dart';
import '../features/chats/chats_screen.dart';
import '../features/chats/conversation_screen.dart';
import '../features/chats/conversations_repository.dart';
import '../features/chats/document_preview_screen.dart';
import '../features/chats/forward_message_screen.dart';
import '../features/chats/link_preview_service.dart';
import '../features/chats/media_viewer_screen.dart';
import '../features/chats/messages_repository.dart';
import '../features/chats/message_info_screen.dart';
import '../features/chats/message_search_screen.dart';
import '../features/chats/new_message_screen.dart';
import '../features/chats/shared_media_screen.dart';
import '../features/contacts/add_contact_screen.dart';
import '../features/contacts/blocked_contacts_repository.dart';
import '../features/contacts/blocked_contacts_screen.dart';
import '../features/contacts/contact_profile_screen.dart';
import '../features/contacts/contacts_repository.dart';
import '../features/contacts/contacts_screen.dart';
import '../features/settings/account_screen.dart';
import '../features/settings/app_preferences_repository.dart';
import '../features/settings/appearance_settings_screen.dart';
import '../features/settings/call_troubleshoot_screen.dart';
import '../features/settings/calling_settings_screen.dart';
import '../features/settings/edit_profile_screen.dart';
import '../features/settings/my_profile_screen.dart';
import '../features/settings/notification_settings_screen.dart';
import '../features/settings/privacy_settings_repository.dart';
import '../features/settings/profile_repository.dart';
import '../features/settings/security_settings_screen.dart';
import '../features/settings/settings_screen.dart';
import '../features/settings/storage_settings_screen.dart';
import '../features/onboarding/account_opening_screen.dart';
import '../features/onboarding/startup_screen.dart';
import '../features/onboarding/login_complete_screen.dart';
import '../features/onboarding/login_screen.dart';
import '../features/onboarding/number_selection_screen.dart';
import '../features/onboarding/permissions_screen.dart';
import '../features/onboarding/profile_setup_screen.dart';
import '../features/onboarding/registration_success_screen.dart';
import '../features/onboarding/welcome_screen.dart';
import '../services/calling/webrtc_call_controller.dart';
import '../services/messaging/message_transport.dart';
import '../services/media_transfer_api.dart';
import '../services/media_transfer_service.dart';
import '../services/secure_session_store.dart';
import 'app_lock_gate.dart';
import 'chat_tab_shell.dart';
import '../services/account_bootstrap.dart';
import '../services/account_database.dart';
import '../services/calling/call_signaling_client.dart';
import '../services/push_notification_service.dart';
import '../services/voxora_api.dart';
import '../theme/voxora_theme.dart';

class VoxoraApp extends StatelessWidget {
  VoxoraApp({
    super.key,
    VoxoraApi? api,
    AccountDatabase? accountDatabase,
    ConversationsRepository? conversationsRepository,
    MessageTransport? messageTransport,
    Uri? websocketEndpoint,
  }) : api = api ?? HttpVoxoraApi(),
       accountDatabase = accountDatabase ?? DriftAccountDatabase(),
       _conversationsOverride = conversationsRepository,
       _messageTransportOverride = messageTransport,
       _websocketEndpoint =
           websocketEndpoint ?? defaultVoxoraWebSocketEndpoint();

  final VoxoraApi api;
  final AccountDatabase accountDatabase;
  final ConversationsRepository? _conversationsOverride;
  final MessageTransport? _messageTransportOverride;
  final Uri _websocketEndpoint;

  late final ConversationsRepository _conversations =
      _conversationsOverride ??
      SqliteConversationsRepository(() {
        final database = accountDatabase.activeDatabase;
        if (database == null) {
          throw StateError('The active account database is not open.');
        }
        return database;
      });

  late final MessagesRepository _messages = SqliteMessagesRepository(() {
    final database = accountDatabase.activeDatabase;
    if (database == null) {
      throw StateError('The active account database is not open.');
    }
    return database;
  });

  late final AttachmentsRepository _attachments = SqliteAttachmentsRepository(
    () {
      final database = accountDatabase.activeDatabase;
      if (database == null) {
        throw StateError('The active account database is not open.');
      }
      return database;
    },
  );

  late final ContactsRepository _contacts = SqliteContactsRepository(() {
    final database = accountDatabase.activeDatabase;
    if (database == null) {
      throw StateError('The active account database is not open.');
    }
    return database;
  });

  late final CallsRepository _calls = SqliteCallsRepository(() {
    final database = accountDatabase.activeDatabase;
    if (database == null) {
      throw StateError('The active account database is not open.');
    }
    return database;
  });

  late final BlockedContactsRepository _blockedContacts =
      BlockedContactsRepository(
        database: () {
          final database = accountDatabase.activeDatabase;
          if (database == null) {
            throw StateError('The active account database is not open.');
          }
          return database;
        },
        api: api,
      );

  late final PrivacySettingsRepository _privacySettings =
      PrivacySettingsRepository(() {
        final database = accountDatabase.activeDatabase;
        if (database == null) {
          throw StateError('The active account database is not open.');
        }
        return database;
      }, api: api);

  late final ProfileRepository _profile = ProfileRepository(
    database: () {
      final database = accountDatabase.activeDatabase;
      if (database == null) {
        throw StateError('The active account database is not open.');
      }
      return database;
    },
    api: api,
  );

  late final AppPreferencesRepository _appPreferences =
      AppPreferencesRepository(() {
        final database = accountDatabase.activeDatabase;
        if (database == null) {
          throw StateError('The active account database is not open.');
        }
        return database;
      });

  final ValueNotifier<ThemeMode> _themeMode = ValueNotifier<ThemeMode>(
    ThemeMode.system,
  );

  late final LinkPreviewService _linkPreviewService = LinkPreviewService(
    database: () {
      final database = accountDatabase.activeDatabase;
      if (database == null) {
        throw StateError('The active account database is not open.');
      }
      return database;
    },
    privacySettingsRepository: _privacySettings,
    blockedContactsRepository: _blockedContacts,
  );

  late final MessageTransport _messageTransport =
      _messageTransportOverride ??
      WebSocketMessageTransport(
        endpoint: _websocketEndpoint,
        api: api,
        sessionStore: SecureSessionStore(),
        messagesRepository: _messages,
        conversationsRepository: _conversations,
        attachmentsRepository: _attachments,
        blockedContactsRepository: _blockedContacts,
        database: () {
          final database = accountDatabase.activeDatabase;
          if (database == null) {
            throw StateError('The active account database is not open.');
          }
          return database;
        },
      );

  late final MediaTransferService _mediaTransferService = MediaTransferService(
    api: HttpMediaTransferApi(sessionStore: SecureSessionStore()),
    attachmentsRepository: _attachments,
    messagesRepository: _messages,
    conversationsRepository: _conversations,
    blockedContactsRepository: _blockedContacts,
    messageTransport: _messageTransport,
  );

  late final CallSignalingClient _callSignaling = () {
    final client = CallSignalingClient(send: _messageTransport.sendRawEvent);
    _messageTransport.callEvents.listen(client.handleServerEvent);
    return client;
  }();

  late final WebRtcCallController _callController = () {
    final controller = WebRtcCallController(signaling: _callSignaling);
    controller.onIncomingCall = (event) {
      _router.push('/calls/incoming', extra: event.from);
    };
    return controller;
  }();

  late final GoRouter _router = GoRouter(
    initialLocation: '/startup',
    routes: [
      // app/index.tsx & app/splash.tsx & app/onboarding/splash.tsx
      GoRoute(path: '/', redirect: (_, _) => '/startup'),
      GoRoute(path: '/splash', redirect: (_, _) => '/startup'),
      GoRoute(path: '/tabs', redirect: (_, _) => '/chats'),
      // app/onboarding/_layout.tsx & app/onboarding/splash.tsx
      GoRoute(path: '/onboarding', redirect: (_, _) => '/welcome'),
      GoRoute(path: '/onboarding/splash', redirect: (_, _) => '/startup'),
      // app/chats/_layout.tsx, app/contacts/_layout.tsx, app/settings/_layout.tsx
      GoRoute(path: '/chats/index', redirect: (_, _) => '/chats'),
      GoRoute(path: '/contacts/index', redirect: (_, _) => '/contacts'),
      GoRoute(path: '/settings/index', redirect: (_, _) => '/settings'),
      // app/_layout.tsx root authenticated shell
      ShellRoute(
        builder: (context, state, child) {
          // Ensure the signaling bridge and WebRTC controller are initialized once.
          _callController;
          return AppLockGate(
            preferencesRepository: _appPreferences,
            child: ChatTabShell(
              location: state.uri.path,
              messageTransport: _messageTransport,
              onSessionRevoked: () async {
                await AccountBootstrap(
                  api: api,
                  database: accountDatabase,
                ).logout(eraseData: false);
                if (context.mounted) context.go('/welcome');
              },
              child: child,
            ),
          );
        },
        routes: [
          GoRoute(
            path: '/chats',
            builder: (context, state) {
              final extra = state.extra;
              final offline = extra is Map && extra['offline'] == true;
              return ChatsScreen(
                repository: _conversations,
                offline: offline,
                onStartConversation: () => context.push('/chats/new-message'),
                onConversationPressed: (conversation) async {
                  await context.push(
                    '/chats/conversation',
                    extra: conversation,
                  );
                },
              );
            },
          ),
          GoRoute(
            path: '/chats/new-message',
            builder: (context, state) => NewMessageScreen(
              repository: _contacts,
              api: api,
              onContactSelected: (contact) =>
                  _openConversationForContact(context, contact),
              onAddContact: () => context.push('/contacts/add'),
            ),
          ),
          GoRoute(
            path: '/chats/conversation',
            builder: (context, state) {
              final extra = state.extra;
              if (extra is! ConversationSummary) {
                return const Scaffold(
                  body: Center(
                    child: Text('Conversation details are missing.'),
                  ),
                );
              }
              return ConversationScreen(
                conversation: extra,
                conversationsRepository: _conversations,
                messagesRepository: _messages,
                messageTransport: _messageTransport,
                attachmentsRepository: _attachments,
                mediaTransferService: _mediaTransferService,
                linkPreviewService: _linkPreviewService,
                onSearch: () => context.push<LocalMessage>(
                  '/chats/conversation/search',
                  extra: extra,
                ),
                onMessageInfo: (message) {
                  context.push<void>(
                    '/chats/message-info',
                    extra: MessageInfoRouteArguments(
                      conversation: extra,
                      message: message,
                    ),
                  );
                },
                onForwardMessage: (message) {
                  unawaited(
                    context.push<void>('/chats/forward', extra: message),
                  );
                },
                onOpenSharedMedia: () {
                  unawaited(
                    context.push<void>('/chats/shared-media', extra: extra),
                  );
                },
                onOpenProfile: () {
                  final number = extra.phoneNumber ?? extra.id;
                  final fallbackContact = VoxoraContact(
                    id: extra.id,
                    name: extra.name,
                    phoneNumber: number,
                    avatarKind: extra.avatarKind,
                    avatarValue: extra.avatarValue,
                    avatarUri: extra.avatarUri,
                  );
                  unawaited(
                    _contacts.getContactByNumber(number).then((saved) {
                      if (!context.mounted) return;
                      context.push<void>(
                        '/contacts/profile',
                        extra: saved ?? fallbackContact,
                      );
                    }),
                  );
                },
                onOpenAttachment: (attachment) {
                  if (attachment.kind == 'image') {
                    unawaited(
                      context.push<void>(
                        '/chats/media-viewer',
                        extra: MediaViewerArguments(
                          conversation: extra,
                          attachmentId: attachment.id,
                        ),
                      ),
                    );
                  } else {
                    unawaited(
                      context.push<void>(
                        '/chats/document-preview',
                        extra: attachment,
                      ),
                    );
                  }
                },
                onVoiceCall: extra.phoneNumber == null
                    ? null
                    : () => unawaited(
                        _startCall(context, extra.phoneNumber!, 'voice'),
                      ),
                onVideoCall: extra.phoneNumber == null
                    ? null
                    : () => unawaited(
                        _startCall(context, extra.phoneNumber!, 'video'),
                      ),
              );
            },
          ),
          GoRoute(
            path: '/chats/forward',
            builder: (context, state) {
              final message = state.extra;
              if (message is! LocalMessage) {
                return const Scaffold(
                  body: Center(child: Text('Message to forward is missing.')),
                );
              }
              return ForwardMessageScreen(
                message: message,
                conversationsRepository: _conversations,
                contactsRepository: _contacts,
                blockedContactsRepository: _blockedContacts,
                messageTransport: _messageTransport,
                attachmentsRepository: _attachments,
                mediaTransferService: _mediaTransferService,
              );
            },
          ),
          GoRoute(
            path: '/chats/shared-media',
            builder: (context, state) {
              final conversation = state.extra;
              if (conversation is! ConversationSummary) {
                return const Scaffold(
                  body: Center(
                    child: Text('Conversation details are missing.'),
                  ),
                );
              }
              return SharedMediaScreen(
                conversation: conversation,
                repository: _attachments,
                onOpenPhoto: (attachment) {
                  unawaited(
                    context.push<void>(
                      '/chats/media-viewer',
                      extra: MediaViewerArguments(
                        conversation: conversation,
                        attachmentId: attachment.id,
                      ),
                    ),
                  );
                },
                onOpenDocument: (attachment) {
                  unawaited(
                    context.push<void>(
                      '/chats/document-preview',
                      extra: attachment,
                    ),
                  );
                },
              );
            },
          ),
          GoRoute(
            path: '/chats/media-viewer',
            builder: (context, state) {
              final arguments = state.extra;
              if (arguments is! MediaViewerArguments) {
                return const Scaffold(
                  body: Center(child: Text('Photo details are missing.')),
                );
              }
              return MediaViewerScreen(
                arguments: arguments,
                repository: _attachments,
              );
            },
          ),
          GoRoute(
            path: '/chats/document-preview',
            builder: (context, state) {
              final attachment = state.extra;
              if (attachment is! LocalAttachment) {
                return const Scaffold(
                  body: Center(child: Text('Document details are missing.')),
                );
              }
              return DocumentPreviewScreen(attachment: attachment);
            },
          ),
          GoRoute(
            path: '/chats/conversation/search',
            builder: (context, state) {
              final conversation = state.extra;
              if (conversation is! ConversationSummary) {
                return const Scaffold(
                  body: Center(
                    child: Text('Conversation details are missing.'),
                  ),
                );
              }
              return MessageSearchScreen(
                conversation: conversation,
                repository: _messages,
                onResultSelected: (message) => context.pop(message),
              );
            },
          ),
          GoRoute(
            path: '/chats/message-info',
            builder: (context, state) {
              final arguments = state.extra;
              if (arguments is! MessageInfoRouteArguments) {
                return const Scaffold(
                  body: Center(child: Text('Message details are missing.')),
                );
              }
              return MessageInfoScreen(
                conversation: arguments.conversation,
                message: arguments.message,
                messagesRepository: _messages,
                privacySettingsRepository: _privacySettings,
              );
            },
          ),
          GoRoute(
            path: '/calls/active',
            builder: (context, state) {
              final number = state.extra is String
                  ? state.extra! as String
                  : '';
              return ListenableBuilder(
                listenable: _callController,
                builder: (context, _) => ActiveCallScreen(
                  remoteNumber: _callController.remoteNumber.isNotEmpty
                      ? _callController.remoteNumber
                      : number,
                  status: _callController.status,
                  durationSeconds: _callController.durationSeconds,
                  isMuted: _callController.isMuted,
                  isSpeakerOn: _callController.isSpeakerOn,
                  statusNote: _callController.statusNote,
                  onEndCall: () {
                    unawaited(_callController.endCall());
                    if (context.canPop()) context.pop();
                  },
                  onToggleMute: _callController.toggleMute,
                  onToggleSpeaker: () =>
                      unawaited(_callController.toggleSpeaker()),
                ),
              );
            },
          ),
          GoRoute(
            path: '/calls/incoming',
            builder: (context, state) {
              final number = state.extra is String
                  ? state.extra! as String
                  : '';
              return ListenableBuilder(
                listenable: _callController,
                builder: (context, _) => IncomingCallScreen(
                  callerNumber: _callController.remoteNumber.isNotEmpty
                      ? _callController.remoteNumber
                      : number,
                  kind: _callController.kind,
                  onAccept: () {
                    unawaited(_callController.acceptIncomingCall());
                    context.pushReplacement(
                      _callController.isVideo
                          ? '/calls/video'
                          : '/calls/active',
                      extra: _callController.remoteNumber.isNotEmpty
                          ? _callController.remoteNumber
                          : number,
                    );
                  },
                  onDecline: () {
                    _callController.declineIncomingCall();
                    if (context.canPop()) context.pop();
                  },
                ),
              );
            },
          ),
          GoRoute(
            path: '/calls/video',
            builder: (context, state) {
              final number = state.extra is String
                  ? state.extra! as String
                  : '';
              return ListenableBuilder(
                listenable: _callController,
                builder: (context, _) => VideoCallScreen(
                  remoteNumber: _callController.remoteNumber.isNotEmpty
                      ? _callController.remoteNumber
                      : number,
                  status: _callController.status,
                  durationSeconds: _callController.durationSeconds,
                  isMuted: _callController.isMuted,
                  isCameraOff: _callController.isCameraOff,
                  isSpeakerOn: _callController.isSpeakerOn,
                  localRenderer: _callController.localRenderer,
                  remoteRenderer: _callController.remoteRenderer,
                  hasLocalVideo: _callController.hasLocalVideo,
                  hasRemoteVideo: _callController.hasRemoteVideo,
                  statusNote: _callController.statusNote,
                  onEndCall: () {
                    unawaited(_callController.endCall());
                    if (context.canPop()) context.pop();
                  },
                  onToggleMute: _callController.toggleMute,
                  onToggleCamera: _callController.toggleCamera,
                  onSwitchCamera: () =>
                      unawaited(_callController.switchCamera()),
                  onToggleSpeaker: () =>
                      unawaited(_callController.toggleSpeaker()),
                ),
              );
            },
          ),
          GoRoute(
            path: '/calls',
            builder: (context, state) => CallsScreen(
              callsRepository: _calls,
              contactsRepository: _contacts,
              onOpenCallDetails: (call) =>
                  context.push('/calls/details', extra: call.id),
            ),
          ),
          GoRoute(
            path: '/calls/details',
            builder: (context, state) {
              final callId = state.extra;
              if (callId is! String || callId.isEmpty) {
                return const Scaffold(
                  body: Center(child: Text('Call details are missing.')),
                );
              }
              return CallDetailsScreen(
                callId: callId,
                callsRepository: _calls,
                contactsRepository: _contacts,
                onMessage: (phoneNumber) async {
                  final existing = await _conversations.findByPhoneNumber(
                    phoneNumber,
                  );
                  final contact = await _contacts.getContactByNumber(
                    phoneNumber,
                  );
                  if (!context.mounted) return;
                  await context.push(
                    '/chats/conversation',
                    extra: conversationForContact(
                      contact ??
                          VoxoraContact(
                            id: phoneNumber,
                            name: phoneNumber,
                            phoneNumber: phoneNumber,
                          ),
                      existing: existing,
                    ),
                  );
                },
                onDeleted: () => context.pop(),
              );
            },
          ),
          GoRoute(
            path: '/contacts',
            builder: (context, state) => ContactsScreen(
              repository: _contacts,
              onOpenContact: (contact) async {
                await context.push('/contacts/profile', extra: contact);
              },
              onAddContact: () => context.push('/contacts/add'),
            ),
          ),
          GoRoute(
            path: '/contacts/add',
            builder: (context, state) => AddContactScreen(
              api: api,
              repository: _contacts,
              onContactSaved: (contact) =>
                  context.go('/contacts/profile', extra: contact),
            ),
          ),
          GoRoute(
            path: '/contacts/profile',
            builder: (context, state) {
              final contact = state.extra;
              if (contact is! VoxoraContact) {
                return const Scaffold(
                  body: Center(child: Text('Contact details are missing.')),
                );
              }
              return ContactProfileScreen(
                contact: contact,
                repository: _contacts,
                blockedContactsRepository: _blockedContacts,
                api: api,
                onBack: () => context.go('/contacts'),
                onRemoved: () => context.go('/contacts'),
                onMessage: (contact) =>
                    _openConversationForContact(context, contact),
              );
            },
          ),
          GoRoute(
            path: '/settings',
            builder: (context, state) => SettingsScreen(
              onOpenProfile: () => context.push('/settings/profile'),
              onOpenAccount: () => context.push('/settings/account'),
              onOpenPrivacy: () => context.push('/settings/privacy'),
              onOpenBlockedContacts: () => context.push('/settings/blocked'),
              onOpenAppearance: () => context.push('/settings/appearance'),
              onOpenNotifications: () =>
                  context.push('/settings/notifications'),
              onOpenStorage: () => context.push('/settings/storage'),
              onOpenCalling: () => context.push('/settings/calling'),
              onOpenSecurity: () => context.push('/settings/security'),
            ),
          ),
          GoRoute(
            path: '/settings/security',
            builder: (context, state) =>
                SecuritySettingsScreen(preferencesRepository: _appPreferences),
          ),
          GoRoute(
            path: '/settings/appearance',
            builder: (context, state) => AppearanceSettingsScreen(
              repository: _appPreferences,
              currentMode: _themeMode.value,
              onModeChanged: (mode) => _themeMode.value = mode,
            ),
          ),
          GoRoute(
            path: '/settings/notifications',
            builder: (context, state) => NotificationSettingsScreen(
              preferencesRepository: _appPreferences,
              onOpenTroubleshoot: () =>
                  context.push('/settings/call-troubleshoot'),
            ),
          ),
          GoRoute(
            path: '/settings/storage',
            builder: (context, state) => StorageSettingsScreen(
              preferencesRepository: _appPreferences,
              database: () {
                final database = accountDatabase.activeDatabase;
                if (database == null) {
                  throw StateError('The active account database is not open.');
                }
                return database;
              },
            ),
          ),
          GoRoute(
            path: '/settings/calling',
            builder: (context, state) => CallingSettingsScreen(
              preferencesRepository: _appPreferences,
              onOpenTroubleshoot: () =>
                  context.push('/settings/call-troubleshoot'),
            ),
          ),
          GoRoute(
            path: '/settings/call-troubleshoot',
            builder: (context, state) => CallTroubleshootScreen(
              isWebSocketConnected: _messageTransport.isAuthenticated,
            ),
          ),
          GoRoute(
            path: '/settings/profile',
            builder: (context, state) => MyProfileScreen(
              repository: _profile,
              onEditProfile: () => context.push('/settings/edit-profile'),
            ),
          ),
          GoRoute(
            path: '/settings/edit-profile',
            builder: (context, state) => EditProfileScreen(
              repository: _profile,
              onSaved: () => context.pop(),
            ),
          ),
          GoRoute(
            path: '/settings/account',
            builder: (context, state) => AccountScreen(
              api: api,
              onLogout: (eraseData) async {
                await _messageTransport.dispose();
                await AccountBootstrap(
                  api: api,
                  database: accountDatabase,
                ).logout(eraseData: eraseData);
                if (context.mounted) context.go('/welcome');
              },
              onDeleteAccount: () async {
                await AccountBootstrap(
                  api: api,
                  database: accountDatabase,
                ).deleteAccount();
                await _messageTransport.dispose();
                if (context.mounted) context.go('/welcome');
              },
            ),
          ),
          GoRoute(
            path: '/settings/privacy',
            builder: (context, state) =>
                PrivacySettingsScreen(repository: _privacySettings),
          ),
          GoRoute(
            path: '/settings/blocked',
            builder: (context, state) => BlockedContactsScreen(
              repository: _blockedContacts,
              contactsRepository: _contacts,
            ),
          ),
        ],
      ),
      GoRoute(
        path: '/account/open',
        builder: (context, state) {
          final number = state.extra;
          if (number is! String || number.isEmpty) {
            return const Scaffold(
              body: Center(child: Text('Account number is missing.')),
            );
          }
          return AccountOpeningScreen(
            bootstrap: AccountBootstrap(api: api, database: accountDatabase),
            number: number,
            onOpened: () {
              unawaited(
                PushNotificationService.instance.requestPermissionAndRegister(
                  api,
                ),
              );
              context.go('/chats');
            },
          );
        },
      ),
      GoRoute(
        path: '/startup',
        builder: (context, state) => StartupScreen(
          bootstrap: AccountBootstrap(api: api, database: accountDatabase),
          onSignedOut: () => context.go('/onboarding/welcome'),
          onSessionRestored: (result) {
            unawaited(
              PushNotificationService.instance.requestPermissionAndRegister(
                api,
              ),
            );
            context.go('/chats', extra: {'offline': result.offline});
          },
        ),
      ),
      GoRoute(
        path: '/onboarding/welcome',
        builder: (context, state) => WelcomeScreen(
          onCreateNumber: () => context.push('/onboarding/number-selection'),
          onLogin: () => context.push('/onboarding/login'),
        ),
      ),
      GoRoute(
        path: '/onboarding/login',
        builder: (context, state) => LoginScreen(
          api: api,
          onSignedIn: (number) => context.go(
            '/onboarding/login-complete',
            extra: {'number': number},
          ),
          onCreateAccount: () => context.push('/onboarding/number-selection'),
        ),
      ),
      GoRoute(
        path: '/onboarding/login-complete',
        builder: (context, state) {
          final number = state.extra;
          final arguments = number is Map ? number : const {};
          final phoneNumber = arguments['number'];
          return LoginCompleteScreen(
            number: phoneNumber is String ? phoneNumber : '',
            onContinue: () => context.go(
              '/account/open',
              extra: phoneNumber is String ? phoneNumber : '',
            ),
          );
        },
      ),
      GoRoute(
        path: '/onboarding/number-selection',
        builder: (context, state) => NumberSelectionScreen(
          api: api,
          onContinue: (reservation) =>
              context.push('/onboarding/profile-setup', extra: reservation),
        ),
      ),
      GoRoute(
        path: '/onboarding/profile-setup',
        builder: (context, state) {
          final reservation = state.extra;
          if (reservation is! NumberReservation) {
            return const Scaffold(
              body: Center(child: Text('Number reservation is missing.')),
            );
          }
          return ProfileSetupScreen(
            api: api,
            reservation: reservation,
            onRegistered: (number) =>
                context.go('/onboarding/registration-success', extra: number),
          );
        },
      ),
      GoRoute(
        path: '/onboarding/registration-success',
        builder: (context, state) {
          final number = state.extra;
          return RegistrationSuccessScreen(
            number: number is String ? number : '',
            onContinue: () =>
                context.go('/onboarding/permissions', extra: number),
          );
        },
      ),
      GoRoute(
        path: '/onboarding/permissions',
        builder: (context, state) {
          final number = state.extra;
          return PermissionsScreen(
            onContinue: () => context.go('/account/open', extra: number),
          );
        },
      ),
    ],
  );

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<ThemeMode>(
      valueListenable: _themeMode,
      builder: (context, themeMode, _) => MaterialApp.router(
        title: 'Voxora',
        debugShowCheckedModeBanner: false,
        theme: VoxoraTheme.light,
        darkTheme: VoxoraTheme.dark,
        themeMode: themeMode,
        routerConfig: _router,
      ),
    );
  }

  Future<void> _startCall(
    BuildContext context,
    String phoneNumber,
    String kind,
  ) async {
    final now = DateTime.now().toUtc();
    final callId = 'call-${now.millisecondsSinceEpoch}';
    unawaited(
      _callController.startOutgoingCall(
        callId: callId,
        remoteNumber: phoneNumber,
        kind: kind,
      ),
    );
    try {
      await _calls.saveCall(
        CallLogEntry(
          id: callId,
          callId: callId,
          phoneNumber: phoneNumber,
          direction: 'outgoing',
          kind: kind,
          startedAt: now.toIso8601String(),
          outcome: 'cancelled',
        ),
      );
      final conv = await _conversations.findByPhoneNumber(phoneNumber);
      final convId = conv?.id ?? phoneNumber;
      final callLabel = kind == 'video'
          ? 'Outgoing video call'
          : 'Outgoing voice call';
      await _messages.addMessage(
        LocalMessage(
          id: 'msg-$callId',
          conversationId: convId,
          senderNumber: 'me',
          type: 'text',
          body: callLabel,
          createdAt: now.toIso8601String(),
          status: 'sent',
        ),
      );
      await _conversations.updateLastMessage(
        conversationId: convId,
        name: conv?.name ?? phoneNumber,
        phoneNumber: phoneNumber,
        message: callLabel,
        status: 'sent',
        timestamp: now.millisecondsSinceEpoch,
        isOutgoing: true,
        incrementUnread: false,
      );
    } catch (_) {}
    if (!context.mounted) return;
    await context.push(
      kind == 'video' ? '/calls/video' : '/calls/active',
      extra: phoneNumber,
    );
  }

  Future<void> _openConversationForContact(
    BuildContext context,
    VoxoraContact contact,
  ) async {
    final existing = await _conversations.findByPhoneNumber(
      contact.phoneNumber,
    );
    if (!context.mounted) return;
    await context.push(
      '/chats/conversation',
      extra: conversationForContact(contact, existing: existing),
    );
  }
}
