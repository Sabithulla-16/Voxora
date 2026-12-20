import 'dart:async';

import 'package:flutter/widgets.dart';

import 'app/voxora_app.dart';
import 'services/push_notification_service.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  unawaited(PushNotificationService.instance.initialize());
  runApp(VoxoraApp());
}
