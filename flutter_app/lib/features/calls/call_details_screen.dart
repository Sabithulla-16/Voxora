import 'package:flutter/material.dart';

import '../../widgets/voxora_back_header.dart';
import '../contacts/contacts_repository.dart';
import '../onboarding/number_rules.dart';
import 'calls_repository.dart';

class CallDetailsScreen extends StatefulWidget {
  const CallDetailsScreen({
    required this.callId,
    required this.callsRepository,
    required this.contactsRepository,
    required this.onMessage,
    required this.onDeleted,
    super.key,
  });

  final String callId;
  final CallsRepository callsRepository;
  final ContactsRepository contactsRepository;
  final ValueChanged<String> onMessage;
  final VoidCallback onDeleted;

  @override
  State<CallDetailsScreen> createState() => _CallDetailsScreenState();
}

class _CallDetailsScreenState extends State<CallDetailsScreen> {
  CallLogEntry? _call;
  List<CallLogEntry> _history = const [];
  String _displayName = '';
  bool _isLoading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _isLoading = true);
    try {
      final call = await widget.callsRepository.getCallById(widget.callId);
      if (call == null) {
        if (mounted) setState(() => _call = null);
        return;
      }
      final contact = await widget.contactsRepository.getContactByNumber(
        call.phoneNumber,
      );
      final history = await widget.callsRepository.getCallsForNumber(
        call.phoneNumber,
      );
      if (mounted) {
        setState(() {
          _call = call;
          _history = history;
          _displayName = contact?.name ?? formatVoxoraNumber(call.phoneNumber);
        });
      }
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<void> _clearHistory() async {
    final call = _call;
    if (call == null) return;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Clear Call History?'),
        content: Text('Delete all call history with $_displayName?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: Theme.of(context).colorScheme.error,
            ),
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Clear'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    await widget.callsRepository.deleteCallsForNumber(call.phoneNumber);
    if (mounted) widget.onDeleted();
  }

  @override
  Widget build(BuildContext context) {
    final call = _call;
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    return Scaffold(
      backgroundColor: theme.scaffoldBackgroundColor,
      body: SafeArea(
        child: Column(
          children: [
            VoxoraBackHeader(
              title: 'Call Details',
              trailing: call != null
                  ? IconButton(
                      tooltip: 'Clear call history',
                      onPressed: _clearHistory,
                      icon: Icon(
                        Icons.delete_outline_rounded,
                        color: colors.error,
                        size: 20,
                      ),
                    )
                  : null,
            ),
            Expanded(
              child: _isLoading
                  ? Center(child: CircularProgressIndicator(color: colors.primary))
                  : call == null
                  ? const Center(child: Text('Call record not found.'))
                  : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                Card(
                  child: ListTile(
                    leading: const CircleAvatar(
                      child: Icon(Icons.person_outline_rounded),
                    ),
                    title: Text(_displayName),
                    subtitle: Text(formatVoxoraNumber(call.phoneNumber)),
                    trailing: FilledButton.tonalIcon(
                      onPressed: () => widget.onMessage(call.phoneNumber),
                      icon: const Icon(Icons.chat_bubble_outline_rounded),
                      label: const Text('Message'),
                    ),
                  ),
                ),
                const SizedBox(height: 16),
                Text(
                  'CALL HISTORY',
                  style: Theme.of(context).textTheme.labelSmall?.copyWith(
                    color: colors.secondary,
                    fontWeight: FontWeight.w700,
                    letterSpacing: 0.8,
                  ),
                ),
                const SizedBox(height: 8),
                Card(
                  child: Column(
                    children: [
                      for (var i = 0; i < _history.length; i++) ...[
                        if (i > 0) const Divider(height: 1),
                        ListTile(
                          leading: Icon(
                            _history[i].isMissed
                                ? Icons.call_missed_rounded
                                : (_history[i].direction == 'incoming'
                                      ? Icons.call_received_rounded
                                      : Icons.call_made_rounded),
                            color: _history[i].isMissed
                                ? colors.error
                                : colors.primary,
                          ),
                          title: Text(
                            '${_history[i].direction == 'incoming' ? 'Incoming' : 'Outgoing'} '
                            '${_history[i].kind} call',
                          ),
                          subtitle: Text(_history[i].outcome),
                          trailing: Text('${_history[i].durationSeconds}s'),
                        ),
                      ],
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
