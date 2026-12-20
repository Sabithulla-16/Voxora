import 'dart:async';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../services/messaging/message_transport.dart';

class ChatTabShell extends StatefulWidget {
  const ChatTabShell({
    required this.location,
    required this.child,
    required this.messageTransport,
    this.onSessionRevoked,
    super.key,
  });

  final String location;
  final Widget child;
  final MessageTransport messageTransport;
  final Future<void> Function()? onSessionRevoked;

  @override
  State<ChatTabShell> createState() => _ChatTabShellState();
}

class _ChatTabShellState extends State<ChatTabShell>
    with WidgetsBindingObserver {
  static const _paths = ['/chats', '/calls', '/contacts', '/settings'];
  StreamSubscription<MessageConnectionStatus>? _connectionSubscription;
  bool _revokedDialogShown = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _connectionSubscription = widget.messageTransport.connectionUpdates.listen((
      state,
    ) {
      if (state.phase == MessageConnectionPhase.sessionRevoked &&
          !_revokedDialogShown &&
          mounted) {
        _revokedDialogShown = true;
        unawaited(_showSessionRevokedDialog(state.error));
      }
    });
    unawaited(widget.messageTransport.resume());
  }

  Future<void> _showSessionRevokedDialog(String? reason) async {
    final isElsewhere =
        reason?.toLowerCase().contains('another device') ?? false;
    await showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (context) => AlertDialog(
        title: Text(isElsewhere ? 'Signed in elsewhere' : 'Session expired'),
        content: Text(
          reason ??
              'Your session is no longer valid. Your local messages remain on '
                  'this device. Please sign in again.',
        ),
        actions: [
          FilledButton(
            onPressed: () => Navigator.of(context).pop(),
            child: const Text('Return to Welcome'),
          ),
        ],
      ),
    );
    await widget.onSessionRevoked?.call();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      unawaited(widget.messageTransport.resume());
    } else if (state == AppLifecycleState.paused ||
        state == AppLifecycleState.hidden ||
        state == AppLifecycleState.detached) {
      unawaited(widget.messageTransport.suspend());
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    unawaited(_connectionSubscription?.cancel());
    unawaited(widget.messageTransport.dispose());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final normalizedPath = widget.location.endsWith('/') && widget.location.length > 1
        ? widget.location.substring(0, widget.location.length - 1)
        : widget.location;
    final showBottomNav = _paths.contains(normalizedPath);
    final selectedIndex = widget.location.startsWith('/calls')
        ? 1
        : widget.location.startsWith('/contacts')
        ? 2
        : widget.location.startsWith('/settings')
        ? 3
        : 0;
    return Scaffold(
      body: widget.child,
      bottomNavigationBar: showBottomNav
          ? DecoratedBox(
              decoration: BoxDecoration(
                border: Border(
                  top: BorderSide(color: Theme.of(context).dividerColor, width: 1),
                ),
              ),
              child: NavigationBar(
                height: 58,
                selectedIndex: selectedIndex,
                onDestinationSelected: (index) => context.go(_paths[index]),
                destinations: const [
                  NavigationDestination(
                    icon: Icon(Icons.forum_outlined),
                    selectedIcon: Icon(Icons.forum_rounded),
                    label: 'Chats',
                  ),
                  NavigationDestination(
                    icon: Icon(Icons.call_outlined),
                    selectedIcon: Icon(Icons.call_rounded),
                    label: 'Calls',
                  ),
                  NavigationDestination(
                    icon: Icon(Icons.people_outline_rounded),
                    selectedIcon: Icon(Icons.people_rounded),
                    label: 'Contacts',
                  ),
                  NavigationDestination(
                    icon: Icon(Icons.settings_outlined),
                    selectedIcon: Icon(Icons.settings_rounded),
                    label: 'Settings',
                  ),
                ],
              ),
            )
          : null,
    );
  }
}

class PendingTabScreen extends StatelessWidget {
  const PendingTabScreen({
    required this.title,
    required this.description,
    super.key,
  });

  final String title;
  final String description;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: Padding(
            padding: const EdgeInsets.all(28),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(
                  Icons.construction_outlined,
                  size: 42,
                  color: colors.primary,
                ),
                const SizedBox(height: 16),
                Text(
                  '$title are next',
                  style: Theme.of(
                    context,
                  ).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 8),
                Text(
                  description,
                  style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                    color: colors.secondary,
                    height: 1.5,
                  ),
                  textAlign: TextAlign.center,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
