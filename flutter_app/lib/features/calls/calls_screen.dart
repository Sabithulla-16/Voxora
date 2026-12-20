import 'package:flutter/material.dart';

import '../../widgets/voxora_brand_header.dart';
import '../contacts/contact_avatar.dart';
import '../contacts/contacts_repository.dart';
import '../onboarding/number_rules.dart';
import 'calls_repository.dart';

class CallsScreen extends StatefulWidget {
  const CallsScreen({
    required this.callsRepository,
    required this.contactsRepository,
    required this.onOpenCallDetails,
    super.key,
  });

  final CallsRepository callsRepository;
  final ContactsRepository contactsRepository;
  final ValueChanged<CallLogEntry> onOpenCallDetails;

  @override
  State<CallsScreen> createState() => _CallsScreenState();
}

class _CallsScreenState extends State<CallsScreen> {
  final _searchController = TextEditingController();
  List<CallLogEntry> _calls = const [];
  List<VoxoraContact> _contacts = const [];
  String _filter = 'all'; // 'all' | 'missed' | 'incoming' | 'outgoing'
  bool _isLoading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _isLoading = true);
    try {
      final results = await Future.wait([
        widget.callsRepository.getCalls(),
        widget.contactsRepository.getContacts(),
      ]);
      if (mounted) {
        setState(() {
          _calls = results[0] as List<CallLogEntry>;
          _contacts = results[1] as List<VoxoraContact>;
        });
      }
    } catch (_) {
      // Retain empty state on error.
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  VoxoraContact? _findContact(String phoneNumber) {
    final target = _digits(phoneNumber);
    for (final contact in _contacts) {
      if (_digits(contact.phoneNumber) == target && target.isNotEmpty) {
        return contact;
      }
    }
    return null;
  }

  String _displayName(String phoneNumber) {
    return _findContact(phoneNumber)?.name ?? formatVoxoraNumber(phoneNumber);
  }

  String _digits(String value) {
    final digits = value.replaceAll(RegExp(r'\D'), '');
    return digits.length >= 10 ? digits.substring(digits.length - 10) : digits;
  }

  List<CallLogEntry> get _filteredCalls {
    final query = _searchController.text.trim().toLowerCase();
    return _calls
        .where((call) {
          final matchesFilter = switch (_filter) {
            'missed' => call.isMissed,
            'incoming' => call.direction == 'incoming',
            'outgoing' => call.direction == 'outgoing',
            _ => true,
          };
          if (!matchesFilter) return false;
          if (query.isEmpty) return true;
          final name = _displayName(call.phoneNumber).toLowerCase();
          return name.contains(query) ||
              call.phoneNumber.toLowerCase().contains(query);
        })
        .toList(growable: false);
  }

  String _formatDuration(int seconds) {
    if (seconds <= 0) return '';
    final m = seconds ~/ 60;
    final s = seconds % 60;
    return m > 0 ? 'Duration: ${m}m ${s}s' : 'Duration: ${s}s';
  }

  String _formatCallTime(String isoStr) {
    try {
      final d = DateTime.tryParse(isoStr)?.toLocal();
      if (d == null) return '';
      final now = DateTime.now();
      final isToday =
          d.year == now.year && d.month == now.month && d.day == now.day;
      final hour12 = d.hour % 12 == 0 ? 12 : d.hour % 12;
      final minute = d.minute.toString().padLeft(2, '0');
      final amPm = d.hour >= 12 ? 'PM' : 'AM';
      final timeStr = '$hour12:$minute $amPm';
      if (isToday) return 'Today, $timeStr';
      final yesterday = now.subtract(const Duration(days: 1));
      if (d.year == yesterday.year &&
          d.month == yesterday.month &&
          d.day == yesterday.day) {
        return 'Yesterday, $timeStr';
      }
      const months = [
        'Jan',
        'Feb',
        'Mar',
        'Apr',
        'May',
        'Jun',
        'Jul',
        'Aug',
        'Sep',
        'Oct',
        'Nov',
        'Dec',
      ];
      return '${months[d.month - 1]} ${d.day}, $timeStr';
    } catch (_) {
      return '';
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final isDark = theme.brightness == Brightness.dark;
    final bg = theme.scaffoldBackgroundColor;
    final surface = colors.surface;
    final border = theme.dividerColor;
    final accent = colors.primary;
    final secondary = colors.secondary;
    final missedRed = isDark
        ? const Color(0xFFF87171)
        : const Color(0xFFDC2626);
    final incomingGreen = isDark
        ? const Color(0xFF34D399)
        : const Color(0xFF059669);
    final items = _filteredCalls;

    return Scaffold(
      backgroundColor: bg,
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // Brand Header matching Expo
            const VoxoraBrandHeader(
              padding: EdgeInsets.fromLTRB(24, 10, 24, 4),
            ),

            // Heading Area
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 6, 24, 14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Calls',
                    style: TextStyle(
                      fontSize: 22,
                      fontWeight: FontWeight.w700,
                      letterSpacing: -0.4,
                      color: colors.onSurface,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    'Your connections, all in one place.',
                    style: TextStyle(
                      fontSize: 13,
                      color: secondary,
                    ),
                  ),
                  const SizedBox(height: 14),
                  SizedBox(
                    height: 44,
                    child: TextField(
                      key: const ValueKey('calls.search'),
                      controller: _searchController,
                      onChanged: (_) => setState(() {}),
                      style: TextStyle(fontSize: 14, color: colors.onSurface),
                      decoration: InputDecoration(
                        hintText: 'Search by name or number...',
                        hintStyle: TextStyle(fontSize: 14, color: secondary),
                        prefixIcon: Icon(
                          Icons.search_rounded,
                          size: 16,
                          color: secondary,
                        ),
                        suffixIcon: _searchController.text.isEmpty
                            ? null
                            : IconButton(
                                tooltip: 'Clear search',
                                onPressed: () {
                                  _searchController.clear();
                                  setState(() {});
                                },
                                icon: Icon(
                                  Icons.cancel_rounded,
                                  size: 16,
                                  color: secondary,
                                ),
                              ),
                        filled: true,
                        fillColor: surface,
                        contentPadding: EdgeInsets.zero,
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(14),
                          borderSide: BorderSide(color: border),
                        ),
                        enabledBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(14),
                          borderSide: BorderSide(color: border),
                        ),
                        focusedBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(14),
                          borderSide: BorderSide(color: accent),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),

            // Underline Filter Tabs
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 24),
              decoration: BoxDecoration(
                border: Border(bottom: BorderSide(color: border, width: 1)),
              ),
              child: Row(
                children: [
                  for (final (value, label) in const [
                    ('all', 'All'),
                    ('missed', 'Missed'),
                    ('incoming', 'Incoming'),
                    ('outgoing', 'Outgoing'),
                  ])
                    Padding(
                      padding: const EdgeInsets.only(right: 22),
                      child: InkWell(
                        onTap: () => setState(() => _filter = value),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Padding(
                              padding: const EdgeInsets.symmetric(vertical: 10),
                              child: Text(
                                label,
                                style: TextStyle(
                                  fontSize: 14,
                                  fontWeight: _filter == value
                                      ? FontWeight.w600
                                      : FontWeight.w500,
                                  color: _filter == value ? accent : secondary,
                                ),
                              ),
                            ),
                            Container(
                              height: 2,
                              width: 36,
                              decoration: BoxDecoration(
                                color: _filter == value
                                    ? accent
                                    : Colors.transparent,
                                borderRadius: BorderRadius.circular(2),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                ],
              ),
            ),

            // Calls List
            Expanded(
              child: _isLoading
                  ? Center(child: CircularProgressIndicator(color: accent))
                  : items.isEmpty
                  ? Center(
                      child: Padding(
                        padding: const EdgeInsets.all(24),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Container(
                              width: 56,
                              height: 56,
                              decoration: BoxDecoration(
                                color: surface,
                                borderRadius: BorderRadius.circular(16),
                                border: Border.all(color: border),
                              ),
                              alignment: Alignment.center,
                              child: _CallsEmptyWave(color: accent),
                            ),
                            const SizedBox(height: 14),
                            Text(
                              'No calls found',
                              style: TextStyle(
                                fontSize: 15,
                                fontWeight: FontWeight.w600,
                                color: colors.onSurface,
                              ),
                            ),
                            const SizedBox(height: 6),
                            ConstrainedBox(
                              constraints: const BoxConstraints(maxWidth: 240),
                              child: Text(
                                'No call history matching your query or selected filter.',
                                textAlign: TextAlign.center,
                                style: TextStyle(
                                  fontSize: 12,
                                  height: 18 / 12,
                                  color: secondary,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    )
                  : RefreshIndicator(
                      onRefresh: _load,
                      child: ListView.builder(
                        padding: const EdgeInsets.fromLTRB(24, 12, 24, 24),
                        itemCount: items.length + 1,
                        itemBuilder: (context, index) {
                          if (index == items.length) {
                            return Padding(
                              padding: const EdgeInsets.only(top: 16, bottom: 8),
                              child: Row(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  Icon(
                                    Icons.lock_rounded,
                                    size: 12,
                                    color: accent,
                                  ),
                                  const SizedBox(width: 6),
                                  Text(
                                    'Calls are protected with WebRTC end-to-end encryption',
                                    style: TextStyle(
                                      fontSize: 11,
                                      fontWeight: FontWeight.w500,
                                      color: secondary,
                                    ),
                                  ),
                                ],
                              ),
                            );
                          }

                          final call = items[index];
                          final contact = _findContact(call.phoneNumber);
                          final name =
                              contact?.name ?? formatVoxoraNumber(call.phoneNumber);
                          final isMissed = call.isMissed;
                          final isIncoming = call.direction == 'incoming';
                          final isVideo = call.kind == 'video';
                          final durationStr =
                              _formatDuration(call.durationSeconds);
                          final timeStr = _formatCallTime(call.startedAt);
                          final typeLabel = isMissed
                              ? (isVideo
                                    ? 'Missed video call'
                                    : 'Missed voice call')
                              : isIncoming
                              ? (isVideo
                                    ? 'Incoming · Video'
                                    : 'Incoming · Voice')
                              : (isVideo
                                    ? 'Outgoing · Video'
                                    : 'Outgoing · Voice');

                          return InkWell(
                            borderRadius: BorderRadius.circular(14),
                            onTap: () => widget.onOpenCallDetails(call),
                            child: Padding(
                              padding: const EdgeInsets.symmetric(vertical: 12),
                              child: Row(
                                children: [
                                  contact != null
                                      ? ContactAvatar(contact: contact, size: 48)
                                      : CircleAvatar(
                                          radius: 24,
                                          backgroundColor: surface,
                                          child: Text(
                                            name.isNotEmpty
                                                ? name[0].toUpperCase()
                                                : '?',
                                            style: TextStyle(
                                              color: accent,
                                              fontWeight: FontWeight.w700,
                                            ),
                                          ),
                                        ),
                                  const SizedBox(width: 14),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          name,
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: TextStyle(
                                            fontSize: 15,
                                            fontWeight: FontWeight.w600,
                                            color: isMissed
                                                ? missedRed
                                                : colors.onSurface,
                                          ),
                                        ),
                                        const SizedBox(height: 3),
                                        Row(
                                          children: [
                                            Icon(
                                              isMissed || isIncoming
                                                  ? Icons.arrow_downward_rounded
                                                  : Icons.arrow_upward_rounded,
                                              size: 13,
                                              color: isMissed
                                                  ? missedRed
                                                  : isIncoming
                                                  ? incomingGreen
                                                  : secondary,
                                            ),
                                            const SizedBox(width: 4),
                                            Expanded(
                                              child: Text(
                                                timeStr.isNotEmpty
                                                    ? '$typeLabel • $timeStr'
                                                    : typeLabel,
                                                maxLines: 1,
                                                overflow: TextOverflow.ellipsis,
                                                style: TextStyle(
                                                  fontSize: 12,
                                                  fontWeight: isMissed
                                                      ? FontWeight.w500
                                                      : FontWeight.w400,
                                                  color: isMissed
                                                      ? missedRed
                                                      : secondary,
                                                ),
                                              ),
                                            ),
                                          ],
                                        ),
                                        const SizedBox(height: 2),
                                        Text(
                                          isMissed
                                              ? 'Unanswered'
                                              : (durationStr.isNotEmpty
                                                    ? durationStr
                                                    : 'Completed'),
                                          style: TextStyle(
                                            fontSize: 12,
                                            color: secondary,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                  const SizedBox(width: 12),
                                  Container(
                                    width: 38,
                                    height: 38,
                                    decoration: BoxDecoration(
                                      color: surface,
                                      shape: BoxShape.circle,
                                      border: Border.all(color: border),
                                    ),
                                    alignment: Alignment.center,
                                    child: Icon(
                                      isVideo
                                          ? Icons.videocam_rounded
                                          : Icons.call_rounded,
                                      size: 16,
                                      color: accent,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          );
                        },
                      ),
                    ),
            ),
          ],
        ),
      ),
    );
  }
}

class _CallsEmptyWave extends StatelessWidget {
  const _CallsEmptyWave({required this.color});

  final Color color;

  @override
  Widget build(BuildContext context) {
    const heights = [6.0, 12.0, 18.0, 10.0, 5.0];
    return Row(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        for (final h in heights)
          Container(
            width: 2.5,
            height: h,
            margin: const EdgeInsets.symmetric(horizontal: 1.5),
            decoration: BoxDecoration(
              color: color,
              borderRadius: BorderRadius.circular(2),
            ),
          ),
      ],
    );
  }
}
