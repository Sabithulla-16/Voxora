import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../widgets/voxora_back_header.dart';
import 'app_preferences_repository.dart';

class SecuritySettingsScreen extends StatefulWidget {
  const SecuritySettingsScreen({
    required this.preferencesRepository,
    super.key,
  });

  final AppPreferencesRepository preferencesRepository;

  @override
  State<SecuritySettingsScreen> createState() => _SecuritySettingsScreenState();
}

class _SecuritySettingsScreenState extends State<SecuritySettingsScreen> {
  static const _timeoutLabels = {
    'immediately': 'Immediately',
    '1_min': 'After 1 minute',
    '5_min': 'After 5 minutes',
    '15_min': 'After 15 minutes',
    '1_hour': 'After 1 hour',
  };

  SecurityPreferences _prefs = const SecurityPreferences();
  bool _isLoading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final prefs = await widget.preferencesRepository.getSecurityPreferences();
      if (mounted) {
        setState(() {
          _prefs = prefs;
          _isLoading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<void> _save(SecurityPreferences next) async {
    setState(() => _prefs = next);
    try {
      await widget.preferencesRepository.saveSecurityPreferences(next);
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not save security setting: $error')),
        );
      }
    }
  }

  Future<String?> _promptPin({
    required String title,
    String helper = 'Enter a 4-digit PIN',
  }) async {
    var value = '';
    String? error;
    return showDialog<String>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: Text(title),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                key: const ValueKey('security.pinInput'),
                autofocus: true,
                obscureText: true,
                keyboardType: TextInputType.number,
                maxLength: 4,
                inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                onChanged: (next) => value = next,
                decoration: InputDecoration(labelText: helper),
              ),
              if (error != null)
                Text(
                  error!,
                  style: TextStyle(
                    color: Theme.of(context).colorScheme.error,
                    fontSize: 12,
                  ),
                ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(context).pop(null),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () {
                if (value.length != 4) {
                  setDialogState(() => error = 'PIN must be 4 digits.');
                  return;
                }
                Navigator.of(context).pop(value);
              },
              child: const Text('Confirm'),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _toggleAppLock(bool enable) async {
    if (enable) {
      final first = await _promptPin(title: 'Set App Lock PIN');
      if (first == null || !mounted) return;
      final confirm = await _promptPin(
        title: 'Confirm App Lock PIN',
        helper: 'Re-enter your 4-digit PIN',
      );
      if (confirm == null || !mounted) return;
      if (first != confirm) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(const SnackBar(content: Text('PINs do not match.')));
        return;
      }
      await widget.preferencesRepository.setAppLockPin(first);
      await _save(_prefs.copyWith(appLockEnabled: true, hasPin: true));
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(const SnackBar(content: Text('App lock enabled.')));
      }
      return;
    }

    final current = await _promptPin(
      title: 'Disable App Lock',
      helper: 'Enter your current 4-digit PIN',
    );
    if (current == null || !mounted) return;
    final ok = await widget.preferencesRepository.verifyAppLockPin(current);
    if (!mounted) return;
    if (!ok) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('Incorrect PIN.')));
      return;
    }
    await widget.preferencesRepository.clearAppLockPin();
    await _save(_prefs.copyWith(appLockEnabled: false, hasPin: false));
  }

  Future<void> _changePin() async {
    final current = await _promptPin(
      title: 'Current PIN',
      helper: 'Enter your current 4-digit PIN',
    );
    if (current == null || !mounted) return;
    final ok = await widget.preferencesRepository.verifyAppLockPin(current);
    if (!mounted) return;
    if (!ok) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('Incorrect current PIN.')));
      return;
    }
    final next = await _promptPin(title: 'New PIN');
    if (next == null || !mounted) return;
    final confirm = await _promptPin(
      title: 'Confirm New PIN',
      helper: 'Re-enter your new 4-digit PIN',
    );
    if (confirm == null || !mounted) return;
    if (next != confirm) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('PINs do not match.')));
      return;
    }
    await widget.preferencesRepository.setAppLockPin(next);
    if (mounted) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('App lock PIN updated.')));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            const VoxoraBackHeader(title: 'Security'),
            Expanded(
              child: _isLoading
                  ? const Center(child: CircularProgressIndicator())
                  : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                Card(
                  child: Column(
                    children: [
                      SwitchListTile(
                        title: const Text('App lock'),
                        subtitle: const Text(
                          'Require a 4-digit PIN to open Voxora',
                        ),
                        value: _prefs.appLockEnabled,
                        onChanged: _toggleAppLock,
                      ),
                      if (_prefs.appLockEnabled) ...[
                        const Divider(height: 1),
                        ListTile(
                          title: const Text('Auto-lock timeout'),
                          trailing: DropdownButton<String>(
                            value: _prefs.autoLockTimeout,
                            underline: const SizedBox.shrink(),
                            items: [
                              for (final entry in _timeoutLabels.entries)
                                DropdownMenuItem(
                                  value: entry.key,
                                  child: Text(entry.value),
                                ),
                            ],
                            onChanged: (value) {
                              if (value != null) {
                                _save(_prefs.copyWith(autoLockTimeout: value));
                              }
                            },
                          ),
                        ),
                        const Divider(height: 1),
                        ListTile(
                          leading: const Icon(Icons.pin_outlined),
                          title: const Text('Change PIN'),
                          trailing: const Icon(Icons.chevron_right_rounded),
                          onTap: _changePin,
                        ),
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: 16),
                Card(
                  child: Column(
                    children: [
                      SwitchListTile(
                        title: const Text('Screen security'),
                        subtitle: const Text(
                          'Block screenshots in the app switcher (platform enforcement pending)',
                        ),
                        value: _prefs.screenSecurity,
                        onChanged: (value) =>
                            _save(_prefs.copyWith(screenSecurity: value)),
                      ),
                      const Divider(height: 1),
                      SwitchListTile(
                        title: const Text('Incognito keyboard'),
                        subtitle: const Text(
                          'Request keyboards not to learn typed words',
                        ),
                        value: _prefs.incognitoKeyboard,
                        onChanged: (value) =>
                            _save(_prefs.copyWith(incognitoKeyboard: value)),
                      ),
                    ],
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
