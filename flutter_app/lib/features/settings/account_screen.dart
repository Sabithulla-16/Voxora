import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../widgets/voxora_back_header.dart';
import '../../services/voxora_api.dart';
import '../onboarding/number_rules.dart';

class AccountScreen extends StatefulWidget {
  const AccountScreen({
    required this.api,
    required this.onLogout,
    required this.onDeleteAccount,
    super.key,
  });

  final VoxoraApi api;
  final Future<void> Function(bool eraseData) onLogout;
  final Future<void> Function() onDeleteAccount;

  @override
  State<AccountScreen> createState() => _AccountScreenState();
}

class _AccountScreenState extends State<AccountScreen> {
  VoxoraAccountDetails? _details;
  String _sessionNumber = '';
  bool _isLoading = true;
  bool _isWorking = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _isLoading = true);
    try {
      final session = await widget.api.readSession();
      if (mounted && session != null) {
        _sessionNumber = session.number;
      }
      final details = await widget.api.getAccountDetails();
      if (mounted) {
        setState(() => _details = details);
      }
    } catch (_) {
      // Offline fallback uses stored session number.
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<void> _showChangePasswordDialog() async {
    final rawNumber = _details?.number.isNotEmpty == true
        ? _details!.number
        : _sessionNumber;
    final digits = extractVoxoraDigits(rawNumber);
    const commonPasswords = {
      'password',
      'password1',
      'password123',
      '12345678',
      '123456789',
      '1234567890',
      'qwertyuiop',
      'qwerty123',
      'admin123',
      'iloveyou',
      'welcome1',
      'voxora123',
      'letmein1',
      'monkey12',
      'dragon12',
      'master12',
      'sunshine',
      'princess',
      'football',
      'trustno1',
    };

    var current = '';
    var next = '';
    var confirm = '';
    String? errorText;
    var isSubmitting = false;

    final updated = await showDialog<bool>(
      context: context,
      barrierDismissible: false,
      builder: (context) => StatefulBuilder(
        builder: (context, setDialogState) {
          Future<void> submit() async {
            String? validation;
            if (current.isEmpty) {
              validation = 'Current password is required.';
            } else if (next.length < 8) {
              validation = 'Use at least 8 characters for the new password.';
            } else if (next.length > 128) {
              validation = 'Password cannot exceed 128 characters.';
            } else if (commonPasswords.contains(next.toLowerCase().trim())) {
              validation = 'Choose a password that is not commonly used.';
            } else if (digits.length >= 5 &&
                next.replaceAll(RegExp(r'\D'), '') == digits) {
              validation = 'Password cannot be equal to your number.';
            } else if (next != confirm) {
              validation = 'New passwords do not match.';
            }
            if (validation != null) {
              setDialogState(() => errorText = validation);
              return;
            }
            setDialogState(() {
              isSubmitting = true;
              errorText = null;
            });
            try {
              await widget.api.changePassword(
                currentPassword: current,
                newPassword: next,
              );
              if (context.mounted) Navigator.of(context).pop(true);
            } catch (error) {
              if (context.mounted) {
                setDialogState(() {
                  isSubmitting = false;
                  errorText = error.toString();
                });
              }
            }
          }

          return AlertDialog(
            title: const Text('Change Password'),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  TextField(
                    key: const ValueKey('account.currentPassword'),
                    obscureText: true,
                    enabled: !isSubmitting,
                    onChanged: (value) => current = value,
                    decoration: const InputDecoration(
                      labelText: 'Current Password',
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    key: const ValueKey('account.newPassword'),
                    obscureText: true,
                    enabled: !isSubmitting,
                    onChanged: (value) => next = value,
                    decoration: const InputDecoration(
                      labelText: 'New Password',
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    key: const ValueKey('account.confirmPassword'),
                    obscureText: true,
                    enabled: !isSubmitting,
                    onChanged: (value) => confirm = value,
                    decoration: const InputDecoration(
                      labelText: 'Confirm New Password',
                    ),
                  ),
                  if (errorText != null) ...[
                    const SizedBox(height: 12),
                    Text(
                      errorText!,
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                        color: Theme.of(context).colorScheme.error,
                      ),
                    ),
                  ],
                ],
              ),
            ),
            actions: [
              TextButton(
                onPressed: isSubmitting
                    ? null
                    : () => Navigator.of(context).pop(false),
                child: const Text('Cancel'),
              ),
              FilledButton(
                onPressed: isSubmitting ? null : submit,
                child: isSubmitting
                    ? const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Text('Update'),
              ),
            ],
          );
        },
      ),
    );
    if (updated == true && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Password updated successfully.')),
      );
    }
  }

  Future<void> _confirmLogout() async {
    final eraseData = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Log out of Voxora?'),
        content: const Text(
          'You can keep your local message history on this device or erase it '
          'before signing out.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(null),
            child: const Text('Cancel'),
          ),
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Keep Local Data'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: Theme.of(context).colorScheme.error,
            ),
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Erase & Log Out'),
          ),
        ],
      ),
    );
    if (eraseData == null || !mounted) return;

    setState(() => _isWorking = true);
    try {
      await widget.onLogout(eraseData);
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not log out cleanly: $error')),
        );
      }
    } finally {
      if (mounted) setState(() => _isWorking = false);
    }
  }

  Future<void> _confirmDeleteAccount() async {
    final firstConfirm = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Delete Account?'),
        content: const Text(
          'Deleting your account permanently retires your Voxora number and '
          'removes your profile from the registry.',
        ),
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
            child: const Text('Continue'),
          ),
        ],
      ),
    );
    if (firstConfirm != true || !mounted) return;

    final secondConfirm = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Permanently Retire Number?'),
        content: const Text(
          'This action cannot be undone. All local messages and keys on this '
          'device will also be erased.',
        ),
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
            child: const Text('Delete Permanently'),
          ),
        ],
      ),
    );
    if (secondConfirm != true || !mounted) return;

    setState(() => _isWorking = true);
    try {
      await widget.onDeleteAccount();
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not delete account: $error')),
        );
      }
    } finally {
      if (mounted) setState(() => _isWorking = false);
    }
  }

  String _formatRegistrationDate(String? iso) {
    if (iso == null || iso.isEmpty) return 'Active';
    final parsed = DateTime.tryParse(iso)?.toLocal();
    if (parsed == null) return 'Active';
    return '${parsed.year}-${parsed.month.toString().padLeft(2, '0')}-${parsed.day.toString().padLeft(2, '0')}';
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final rawNumber = _details?.number.isNotEmpty == true
        ? _details!.number
        : _sessionNumber;
    final formattedNumber = rawNumber.isNotEmpty
        ? formatVoxoraNumber(rawNumber)
        : '—';

    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            const VoxoraBackHeader(title: 'Account'),
            Expanded(
              child: _isLoading
                  ? const Center(child: CircularProgressIndicator())
                  : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                Card(
                  child: Column(
                    children: [
                      ListTile(
                        leading: const Icon(Icons.dialpad_rounded),
                        title: const Text('Voxora Number'),
                        subtitle: Text(formattedNumber),
                        trailing: IconButton(
                          tooltip: 'Copy number',
                          onPressed: rawNumber.isEmpty
                              ? null
                              : () async {
                                  await Clipboard.setData(
                                    ClipboardData(text: formattedNumber),
                                  );
                                  if (!context.mounted) return;
                                  ScaffoldMessenger.of(context).showSnackBar(
                                    const SnackBar(
                                      content: Text('Voxora number copied'),
                                    ),
                                  );
                                },
                          icon: const Icon(Icons.copy_rounded),
                        ),
                      ),
                      const Divider(height: 1),
                      ListTile(
                        leading: const Icon(Icons.verified_user_outlined),
                        title: const Text('Registered'),
                        subtitle: Text(
                          _formatRegistrationDate(_details?.registeredAt),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 20),
                OutlinedButton.icon(
                  onPressed: _isWorking ? null : _showChangePasswordDialog,
                  icon: const Icon(Icons.password_rounded),
                  label: const Text('Change Password'),
                ),
                const SizedBox(height: 12),
                OutlinedButton.icon(
                  onPressed: _isWorking ? null : _confirmLogout,
                  icon: const Icon(Icons.logout_rounded),
                  label: const Text('Log Out'),
                ),
                const SizedBox(height: 12),
                FilledButton.icon(
                  style: FilledButton.styleFrom(
                    backgroundColor: colors.error,
                    foregroundColor: colors.onError,
                  ),
                  onPressed: _isWorking ? null : _confirmDeleteAccount,
                  icon: const Icon(Icons.delete_forever_outlined),
                  label: const Text('Delete Account'),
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
