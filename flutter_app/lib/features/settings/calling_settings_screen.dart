import 'package:flutter/material.dart';

import '../../widgets/voxora_back_header.dart';
import 'app_preferences_repository.dart';

class CallingSettingsScreen extends StatefulWidget {
  const CallingSettingsScreen({
    required this.preferencesRepository,
    required this.onOpenTroubleshoot,
    super.key,
  });

  final AppPreferencesRepository preferencesRepository;
  final VoidCallback onOpenTroubleshoot;

  @override
  State<CallingSettingsScreen> createState() => _CallingSettingsScreenState();
}

class _CallingSettingsScreenState extends State<CallingSettingsScreen> {
  CallingPreferences _prefs = const CallingPreferences();
  bool _isLoading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final prefs = await widget.preferencesRepository.getCallingPreferences();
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

  Future<void> _update(CallingPreferences next) async {
    setState(() => _prefs = next);
    try {
      await widget.preferencesRepository.saveCallingPreferences(next);
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not save calling setting: $error')),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            const VoxoraBackHeader(title: 'Calling & Network'),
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
                        title: const Text('Use less data for calls'),
                        subtitle: const Text(
                          'Reduce media bitrate on cellular networks',
                        ),
                        value: _prefs.useLessDataForCalls,
                        onChanged: (value) => _update(
                          _prefs.copyWith(useLessDataForCalls: value),
                        ),
                      ),
                      const Divider(height: 1),
                      SwitchListTile(
                        title: const Text('Always relay calls'),
                        subtitle: const Text(
                          'Route call media through TURN servers to hide your IP',
                        ),
                        value: _prefs.alwaysRelayCalls,
                        onChanged: (value) =>
                            _update(_prefs.copyWith(alwaysRelayCalls: value)),
                      ),
                      const Divider(height: 1),
                      SwitchListTile(
                        title: const Text('Speaker default for video calls'),
                        value: _prefs.speakerDefaultVideo,
                        onChanged: (value) => _update(
                          _prefs.copyWith(speakerDefaultVideo: value),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 16),
                Card(
                  child: ListTile(
                    leading: const Icon(Icons.troubleshoot_rounded),
                    title: const Text('Call diagnostics & help'),
                    subtitle: const Text(
                      'Check permissions and connection readiness',
                    ),
                    trailing: const Icon(Icons.chevron_right_rounded),
                    onTap: widget.onOpenTroubleshoot,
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
