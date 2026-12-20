import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../features/settings/app_preferences_repository.dart';

class AppLockGate extends StatefulWidget {
  const AppLockGate({
    required this.preferencesRepository,
    required this.child,
    this.now,
    super.key,
  });

  final AppPreferencesRepository preferencesRepository;
  final Widget child;
  final DateTime Function()? now;

  @override
  State<AppLockGate> createState() => _AppLockGateState();
}

class _AppLockGateState extends State<AppLockGate> with WidgetsBindingObserver {
  DateTime? _backgroundedAt;
  bool _isLocked = false;
  bool _checking = true;
  String _pin = '';
  String? _error;

  DateTime _currentTime() => (widget.now ?? DateTime.now)();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _checkInitialLock();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  Future<void> _checkInitialLock() async {
    try {
      final prefs = await widget.preferencesRepository.getSecurityPreferences();
      if (mounted) {
        setState(() {
          _isLocked = prefs.appLockEnabled && prefs.hasPin;
          _checking = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _checking = false);
    }
  }

  Duration _timeoutDuration(String code) => switch (code) {
    '1_min' => const Duration(minutes: 1),
    '5_min' => const Duration(minutes: 5),
    '15_min' => const Duration(minutes: 15),
    '1_hour' => const Duration(hours: 1),
    _ => Duration.zero,
  };

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused) {
      _backgroundedAt = _currentTime();
      return;
    }
    if (state == AppLifecycleState.resumed && _backgroundedAt != null) {
      final elapsed = _currentTime().difference(_backgroundedAt!);
      _backgroundedAt = null;
      _evaluateResumeLock(elapsed);
    }
  }

  Future<void> _evaluateResumeLock(Duration elapsed) async {
    try {
      final prefs = await widget.preferencesRepository.getSecurityPreferences();
      if (!prefs.appLockEnabled || !prefs.hasPin) return;
      if (elapsed >= _timeoutDuration(prefs.autoLockTimeout) && mounted) {
        setState(() {
          _isLocked = true;
          _pin = '';
          _error = null;
        });
      }
    } catch (_) {}
  }

  Future<void> _unlock() async {
    if (_pin.length != 4) {
      setState(() => _error = 'Enter your 4-digit PIN.');
      return;
    }
    final valid = await widget.preferencesRepository.verifyAppLockPin(_pin);
    if (!mounted) return;
    if (valid) {
      setState(() {
        _isLocked = false;
        _pin = '';
        _error = null;
      });
    } else {
      setState(() => _error = 'Incorrect PIN. Try again.');
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_checking) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }
    if (!_isLocked) {
      return widget.child;
    }
    final colors = Theme.of(context).colorScheme;
    return Scaffold(
      key: const ValueKey('appLock.screen'),
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 320),
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(Icons.lock_rounded, size: 48, color: colors.primary),
                  const SizedBox(height: 16),
                  Text(
                    'Voxora is locked',
                    style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    'Enter your 4-digit PIN to unlock.',
                    style: Theme.of(
                      context,
                    ).textTheme.bodyMedium?.copyWith(color: colors.secondary),
                  ),
                  const SizedBox(height: 20),
                  TextField(
                    key: const ValueKey('appLock.pinInput'),
                    autofocus: true,
                    obscureText: true,
                    keyboardType: TextInputType.number,
                    maxLength: 4,
                    inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                    onChanged: (value) => _pin = value,
                    onSubmitted: (_) => _unlock(),
                    textAlign: TextAlign.center,
                    decoration: const InputDecoration(
                      labelText: 'PIN',
                      border: OutlineInputBorder(),
                    ),
                  ),
                  if (_error != null) ...[
                    const SizedBox(height: 8),
                    Text(
                      _error!,
                      style: TextStyle(color: colors.error, fontSize: 13),
                    ),
                  ],
                  const SizedBox(height: 16),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton(
                      onPressed: _unlock,
                      child: const Text('Unlock'),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
