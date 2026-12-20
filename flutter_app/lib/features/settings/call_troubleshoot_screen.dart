import 'package:flutter/material.dart';
import '../../widgets/voxora_back_header.dart';
import 'package:permission_handler/permission_handler.dart';

class CallTroubleshootScreen extends StatefulWidget {
  const CallTroubleshootScreen({
    this.permissionChecker,
    this.openSettingsAction,
    this.isWebSocketConnected,
    super.key,
  });

  final Future<({bool micGranted, bool cameraGranted})> Function()?
  permissionChecker;
  final Future<bool> Function()? openSettingsAction;
  final bool? isWebSocketConnected;

  @override
  State<CallTroubleshootScreen> createState() => _CallTroubleshootScreenState();
}

class _CallTroubleshootScreenState extends State<CallTroubleshootScreen> {
  bool? _micGranted;
  bool? _cameraGranted;
  bool _isChecking = true;

  @override
  void initState() {
    super.initState();
    _check();
  }

  Future<void> _check() async {
    setState(() => _isChecking = true);
    try {
      if (widget.permissionChecker != null) {
        final res = await widget.permissionChecker!();
        if (mounted) {
          setState(() {
            _micGranted = res.micGranted;
            _cameraGranted = res.cameraGranted;
          });
        }
      } else {
        final mic = await Permission.microphone.status;
        final cam = await Permission.camera.status;
        if (mounted) {
          setState(() {
            _micGranted = mic.isGranted;
            _cameraGranted = cam.isGranted;
          });
        }
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _micGranted = false;
          _cameraGranted = false;
        });
      }
    } finally {
      if (mounted) setState(() => _isChecking = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final wsConnected = widget.isWebSocketConnected ?? false;

    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            VoxoraBackHeader(
              title: 'Call Diagnostics',
              trailing: IconButton(
                tooltip: 'Re-check',
                onPressed: _isChecking ? null : _check,
                icon: const Icon(Icons.refresh_rounded, size: 20),
              ),
            ),
            Expanded(
              child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            child: Column(
              children: [
                ListTile(
                  leading: Icon(
                    wsConnected ? Icons.wifi_rounded : Icons.wifi_off_rounded,
                    color: wsConnected ? colors.primary : colors.error,
                  ),
                  title: const Text('Signaling connection'),
                  subtitle: Text(
                    wsConnected ? 'Connected to Voxora' : 'Not connected',
                  ),
                ),
                const Divider(height: 1),
                ListTile(
                  leading: Icon(
                    _micGranted == true
                        ? Icons.mic_rounded
                        : Icons.mic_off_rounded,
                    color: _micGranted == true ? colors.primary : colors.error,
                  ),
                  title: const Text('Microphone permission'),
                  subtitle: Text(
                    _isChecking
                        ? 'Checking...'
                        : (_micGranted == true ? 'Granted' : 'Not granted'),
                  ),
                ),
                const Divider(height: 1),
                ListTile(
                  leading: Icon(
                    _cameraGranted == true
                        ? Icons.videocam_rounded
                        : Icons.videocam_off_rounded,
                    color: _cameraGranted == true
                        ? colors.primary
                        : colors.error,
                  ),
                  title: const Text('Camera permission'),
                  subtitle: Text(
                    _isChecking
                        ? 'Checking...'
                        : (_cameraGranted == true ? 'Granted' : 'Not granted'),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          if (_micGranted == false || _cameraGranted == false)
            FilledButton.icon(
              onPressed: () async {
                if (widget.openSettingsAction != null) {
                  await widget.openSettingsAction!();
                } else {
                  await openAppSettings();
                }
              },
              icon: const Icon(Icons.settings_outlined),
              label: const Text('Open App Settings'),
            ),
          const SizedBox(height: 16),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Troubleshooting tips',
                    style: Theme.of(context).textTheme.titleSmall,
                  ),
                  const SizedBox(height: 8),
                  const Text(
                    '• Ensure microphone and camera permissions are enabled.\n'
                    '• If calls fail behind strict firewalls, enable "Always relay calls" in Calling & Network.\n'
                    '• Voice and video calling flows will be enabled after Phase 6 WebRTC integration.',
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
      ),
          ],
        ),
      ),
    );
  }
}
