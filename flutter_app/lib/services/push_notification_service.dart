import 'dart:async';
import 'dart:ui';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';

import 'voxora_api.dart';

const String voxoraDefaultMessageChannelId = 'messages_v2';
const String voxoraCallsChannelId = 'calls';
const Color voxoraNotificationAccent = Color(0xFFD97757);

/// Top-level background FCM handler required by `firebase_messaging`.
@pragma('vm:entry-point')
Future<void> voxoraFirebaseBackgroundHandler(RemoteMessage message) async {
  try {
    await Firebase.initializeApp();
  } catch (_) {
    // Already initialized or unavailable.
  }

  final plugin = FlutterLocalNotificationsPlugin();
  await _ensureAndroidChannels(plugin);

  final data = message.data;
  final type = data['type']?.toString() ?? 'message';
  final isCall = type == 'call' || type == 'incoming_call';

  final title =
      message.notification?.title ??
      data['title']?.toString() ??
      (isCall ? 'Incoming call' : 'Voxora');
  final body =
      message.notification?.body ??
      data['body']?.toString() ??
      (isCall ? 'Tap to answer' : 'New message');

  final channelId = isCall
      ? voxoraCallsChannelId
      : voxoraDefaultMessageChannelId;

  await plugin.show(
    id: message.messageId?.hashCode ?? DateTime.now().millisecondsSinceEpoch ~/ 1000,
    title: title,
    body: body,
    notificationDetails: NotificationDetails(
      android: AndroidNotificationDetails(
        channelId,
        isCall ? 'Calls' : 'Messages',
        importance: Importance.max,
        priority: Priority.high,
        color: voxoraNotificationAccent,
        category: isCall
            ? AndroidNotificationCategory.call
            : AndroidNotificationCategory.message,
      ),
    ),
  );
}

Future<void> _ensureAndroidChannels(FlutterLocalNotificationsPlugin plugin) async {
  final android = plugin
      .resolvePlatformSpecificImplementation<
        AndroidFlutterLocalNotificationsPlugin
      >();
  if (android == null) return;

  const channels = [
    AndroidNotificationChannel(
      'messages_v2',
      'Messages',
      description: 'Incoming Voxora messages',
      importance: Importance.high,
      playSound: true,
      enableVibration: true,
      enableLights: true,
      ledColor: voxoraNotificationAccent,
    ),
    AndroidNotificationChannel(
      'messages_v2_s1_v1',
      'Messages (Sound & Vibrate)',
      description: 'Incoming messages with sound and vibration',
      importance: Importance.high,
      playSound: true,
      enableVibration: true,
      enableLights: true,
      ledColor: voxoraNotificationAccent,
    ),
    AndroidNotificationChannel(
      'messages_v2_s1_v0',
      'Messages (Sound Only)',
      description: 'Incoming messages with sound only',
      importance: Importance.high,
      playSound: true,
      enableVibration: false,
      enableLights: true,
      ledColor: voxoraNotificationAccent,
    ),
    AndroidNotificationChannel(
      'messages_v2_s0_v1',
      'Messages (Vibrate Only)',
      description: 'Incoming messages with vibration only',
      importance: Importance.defaultImportance,
      playSound: false,
      enableVibration: true,
      enableLights: true,
      ledColor: voxoraNotificationAccent,
    ),
    AndroidNotificationChannel(
      'messages_v2_s0_v0',
      'Messages (Silent)',
      description: 'Silent incoming messages',
      importance: Importance.low,
      playSound: false,
      enableVibration: false,
    ),
    AndroidNotificationChannel(
      'calls',
      'Calls',
      description: 'Incoming Voxora voice and video calls',
      importance: Importance.max,
      playSound: true,
      enableVibration: true,
      enableLights: true,
      ledColor: voxoraNotificationAccent,
    ),
  ];

  for (final channel in channels) {
    await android.createNotificationChannel(channel);
  }
}

class PushNotificationService {
  PushNotificationService._();

  static final PushNotificationService instance = PushNotificationService._();

  final FlutterLocalNotificationsPlugin _localNotifications =
      FlutterLocalNotificationsPlugin();
  bool _initialized = false;
  StreamSubscription<String>? _tokenRefreshSub;
  StreamSubscription<RemoteMessage>? _foregroundMessageSub;

  String channelIdFor({required bool sound, required bool vibrate}) =>
      'messages_v2_s${sound ? '1' : '0'}_v${vibrate ? '1' : '0'}';

  Future<void> initialize() async {
    if (_initialized || kIsWeb) return;
    try {
      await Firebase.initializeApp();
      FirebaseMessaging.onBackgroundMessage(voxoraFirebaseBackgroundHandler);

      const androidInit = AndroidInitializationSettings('@mipmap/ic_launcher');
      const initSettings = InitializationSettings(android: androidInit);
      await _localNotifications.initialize(settings: initSettings);
      await _ensureAndroidChannels(_localNotifications);

      _foregroundMessageSub = FirebaseMessaging.onMessage.listen((message) {
        unawaited(_showForegroundNotification(message));
      });

      _initialized = true;
    } catch (error) {
      debugPrint('[PushNotificationService] Init skipped/failed: $error');
    }
  }

  Future<void> _showForegroundNotification(RemoteMessage message) async {
    final data = message.data;
    final type = data['type']?.toString() ?? 'message';
    final isCall = type == 'call' || type == 'incoming_call';

    final title =
        message.notification?.title ??
        data['title']?.toString() ??
        (isCall ? 'Incoming call' : 'Voxora');
    final body =
        message.notification?.body ??
        data['body']?.toString() ??
        (isCall ? 'Tap to answer' : 'New message');

    await _localNotifications.show(
      id: message.messageId?.hashCode ?? DateTime.now().millisecondsSinceEpoch ~/ 1000,
      title: title,
      body: body,
      notificationDetails: NotificationDetails(
        android: AndroidNotificationDetails(
          isCall ? voxoraCallsChannelId : voxoraDefaultMessageChannelId,
          isCall ? 'Calls' : 'Messages',
          importance: Importance.high,
          priority: Priority.high,
          color: voxoraNotificationAccent,
        ),
      ),
    );
  }

  Future<String?> requestPermissionAndRegister(VoxoraApi api) async {
    if (kIsWeb) return null;
    try {
      if (!_initialized) {
        await initialize();
      }
      if (!_initialized) return null;

      final messaging = FirebaseMessaging.instance;
      final settings = await messaging.requestPermission(
        alert: true,
        badge: true,
        sound: true,
      );

      if (settings.authorizationStatus == AuthorizationStatus.denied) {
        debugPrint('[PushNotificationService] Notification permission denied.');
        return null;
      }

      final token = await messaging.getToken();
      if (token != null && token.isNotEmpty) {
        await api.updatePushToken(token);
      }

      await _tokenRefreshSub?.cancel();
      _tokenRefreshSub = messaging.onTokenRefresh.listen((nextToken) {
        if (nextToken.isNotEmpty) {
          unawaited(api.updatePushToken(nextToken).catchError((_) {}));
        }
      });

      return token;
    } catch (error) {
      debugPrint('[PushNotificationService] Token sync failed: $error');
      return null;
    }
  }

  Future<void> dispose() async {
    await _tokenRefreshSub?.cancel();
    await _foregroundMessageSub?.cancel();
    _tokenRefreshSub = null;
    _foregroundMessageSub = null;
  }
}
