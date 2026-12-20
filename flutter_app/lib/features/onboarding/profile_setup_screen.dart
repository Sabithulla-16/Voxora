import 'package:flutter/material.dart';

import '../../services/voxora_api.dart';
import 'number_rules.dart';

class ProfileSetupScreen extends StatefulWidget {
  const ProfileSetupScreen({
    required this.api,
    required this.reservation,
    required this.onRegistered,
    super.key,
  });

  final VoxoraApi api;
  final NumberReservation reservation;
  final ValueChanged<String> onRegistered;

  @override
  State<ProfileSetupScreen> createState() => _ProfileSetupScreenState();
}

class _ProfileSetupScreenState extends State<ProfileSetupScreen> {
  static const _commonPasswords = {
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
  static const _avatarColors = {
    'teal': Color(0xFF0D9488),
    'coral': Color(0xFFF97360),
    'amber': Color(0xFFF59E0B),
    'emerald': Color(0xFF10B981),
    'indigo': Color(0xFF6366F1),
    'violet': Color(0xFF8B5CF6),
    'rose': Color(0xFFF43F5E),
    'sky': Color(0xFF0EA5E9),
    'slate': Color(0xFF64748B),
    'blue': Color(0xFF3B82F6),
  };

  final _nameController = TextEditingController();
  final _aboutController = TextEditingController();
  final _passwordController = TextEditingController();
  final _confirmController = TextEditingController();
  String _avatarColor = 'teal';
  bool _isPasswordVisible = false;
  bool _isConfirmVisible = false;
  bool _isSubmitting = false;
  String? _error;

  String? get _passwordError {
    final password = _passwordController.text;
    if (password.length < 8) return 'Use at least 8 characters.';
    if (password.length > 128) return 'Password cannot exceed 128 characters.';
    if (_commonPasswords.contains(password.toLowerCase().trim())) {
      return 'Choose a password that is not commonly used.';
    }
    final digits = extractVoxoraDigits(widget.reservation.number);
    final passDigits = password.replaceAll(RegExp(r'\D'), '');
    if (password.trim() == widget.reservation.number.trim() ||
        (digits.length >= 5 &&
            (password.trim() == digits || passDigits == digits))) {
      return 'Password cannot be equal to your number.';
    }
    return null;
  }

  bool get _isValid {
    final name = _nameController.text.trim();
    return _passwordError == null &&
        _confirmController.text.isNotEmpty &&
        _passwordController.text == _confirmController.text &&
        name.isNotEmpty &&
        name.length <= 40 &&
        _aboutController.text.trim().length <= 140;
  }

  @override
  void dispose() {
    _nameController.dispose();
    _aboutController.dispose();
    _passwordController.dispose();
    _confirmController.dispose();
    super.dispose();
  }

  Future<void> _createAccount() async {
    if (!_isValid || _isSubmitting) return;
    setState(() {
      _isSubmitting = true;
      _error = null;
    });
    try {
      final number = await widget.api.register(
        number: widget.reservation.number,
        password: _passwordController.text,
        reservationToken: widget.reservation.reservationToken,
        displayName: _nameController.text.trim(),
        about: _aboutController.text.trim(),
        avatarColor: _avatarColor,
      );
      if (mounted) widget.onRegistered(number);
    } on VoxoraApiFailure catch (error) {
      if (mounted) {
        setState(() {
          _isSubmitting = false;
          _error = error.message;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final phoneDigits = extractVoxoraDigits(widget.reservation.number);
    final password = _passwordController.text;
    final confirm = _confirmController.text;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Account Setup'),
        leading: IconButton(
          tooltip: 'Back',
          onPressed: () => Navigator.of(context).maybePop(),
          icon: const Icon(Icons.arrow_back_rounded),
        ),
      ),
      body: SafeArea(
        top: false,
        child: ListView(
          padding: const EdgeInsets.all(20),
          keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
          children: [
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              decoration: BoxDecoration(
                color: colors.surface,
                border: Border.all(color: Theme.of(context).dividerColor),
                borderRadius: BorderRadius.circular(18),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(Icons.call_outlined, color: colors.primary, size: 18),
                  const SizedBox(width: 8),
                  Text(
                    'Selected Number: +91 ${formatVoxoraNumber(phoneDigits)}',
                    style: textTheme.labelLarge,
                  ),
                ],
              ),
            ),
            if (_error != null) ...[
              const SizedBox(height: 16),
              _MessageBanner(message: _error!, color: colors.error),
            ],
            const SizedBox(height: 24),
            Text(
              'Set Your Password',
              style: textTheme.titleLarge?.copyWith(
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              'Used to sign in to your Voxora account.',
              style: textTheme.bodySmall?.copyWith(color: colors.secondary),
            ),
            const SizedBox(height: 16),
            TextField(
              key: const ValueKey('profile.password'),
              controller: _passwordController,
              obscureText: !_isPasswordVisible,
              autocorrect: false,
              enableSuggestions: false,
              onChanged: (_) => setState(() => _error = null),
              decoration: InputDecoration(
                labelText: 'Password',
                hintText: 'At least 8 characters',
                prefixIcon: const Icon(Icons.lock_outline),
                suffixIcon: IconButton(
                  tooltip: _isPasswordVisible
                      ? 'Hide password'
                      : 'Show password',
                  onPressed: () =>
                      setState(() => _isPasswordVisible = !_isPasswordVisible),
                  icon: Icon(
                    _isPasswordVisible
                        ? Icons.visibility_off_outlined
                        : Icons.visibility_outlined,
                  ),
                ),
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              key: const ValueKey('profile.confirmPassword'),
              controller: _confirmController,
              obscureText: !_isConfirmVisible,
              autocorrect: false,
              enableSuggestions: false,
              onChanged: (_) => setState(() => _error = null),
              decoration: InputDecoration(
                labelText: 'Confirm Password',
                prefixIcon: const Icon(Icons.verified_user_outlined),
                suffixIcon: IconButton(
                  tooltip: _isConfirmVisible
                      ? 'Hide password'
                      : 'Show password',
                  onPressed: () =>
                      setState(() => _isConfirmVisible = !_isConfirmVisible),
                  icon: Icon(
                    _isConfirmVisible
                        ? Icons.visibility_off_outlined
                        : Icons.visibility_outlined,
                  ),
                ),
              ),
            ),
            const SizedBox(height: 14),
            _PasswordRules(
              lengthValid: password.length >= 8 && password.length <= 128,
              isNotCommon: !_commonPasswords.contains(
                password.toLowerCase().trim(),
              ),
              isNotNumber:
                  password.trim() != widget.reservation.number.trim() &&
                  !(phoneDigits.length >= 5 &&
                      (password.trim() == phoneDigits ||
                          password.replaceAll(RegExp(r'\D'), '') ==
                              phoneDigits)),
              matches: password.isNotEmpty && password == confirm,
            ),
            const SizedBox(height: 12),
            _MessageBanner(
              message:
                  'There is no password reset. If you lose this password, '
                  'your number and messages cannot be recovered.',
              color: colors.secondary,
              icon: Icons.warning_amber_rounded,
            ),
            const SizedBox(height: 24),
            Text(
              'Public Profile',
              style: textTheme.titleLarge?.copyWith(
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              'Choose how you appear to others on Voxora.',
              style: textTheme.bodySmall?.copyWith(color: colors.secondary),
            ),
            const SizedBox(height: 16),
            TextField(
              key: const ValueKey('profile.displayName'),
              controller: _nameController,
              maxLength: 40,
              textCapitalization: TextCapitalization.words,
              onChanged: (_) => setState(() => _error = null),
              decoration: const InputDecoration(
                labelText: 'Display Name *',
                hintText: 'e.g. Alex',
              ),
            ),
            const SizedBox(height: 8),
            TextField(
              key: const ValueKey('profile.about'),
              controller: _aboutController,
              maxLength: 140,
              maxLines: 3,
              onChanged: (_) => setState(() => _error = null),
              decoration: const InputDecoration(
                labelText: 'About (Optional)',
                hintText: 'Available on Voxora',
                alignLabelWithHint: true,
              ),
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                CircleAvatar(
                  radius: 25,
                  backgroundColor: _avatarColors[_avatarColor],
                  child: Text(
                    _nameController.text.trim().isEmpty
                        ? 'V'
                        : _nameController.text.trim()[0].toUpperCase(),
                    style: const TextStyle(
                      color: Colors.white,
                      fontWeight: FontWeight.w700,
                      fontSize: 20,
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Text(
                  'Initials Color',
                  style: textTheme.titleSmall?.copyWith(
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Wrap(
              spacing: 12,
              runSpacing: 12,
              children: [
                for (final entry in _avatarColors.entries)
                  InkWell(
                    onTap: () => setState(() => _avatarColor = entry.key),
                    customBorder: const CircleBorder(),
                    child: CircleAvatar(
                      radius: 17,
                      backgroundColor: entry.value,
                      child: _avatarColor == entry.key
                          ? const Icon(
                              Icons.check,
                              size: 17,
                              color: Colors.white,
                            )
                          : null,
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 28),
            SizedBox(
              height: 56,
              child: ElevatedButton(
                onPressed: _isValid && !_isSubmitting ? _createAccount : null,
                style: ElevatedButton.styleFrom(
                  backgroundColor: colors.primary,
                  foregroundColor: Colors.white,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(18),
                  ),
                ),
                child: _isSubmitting
                    ? const SizedBox(
                        width: 20,
                        height: 20,
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          color: Colors.white,
                        ),
                      )
                    : const Text('Create Account'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _PasswordRules extends StatelessWidget {
  const _PasswordRules({
    required this.lengthValid,
    required this.isNotCommon,
    required this.isNotNumber,
    required this.matches,
  });

  final bool lengthValid;
  final bool isNotCommon;
  final bool isNotNumber;
  final bool matches;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surface,
        border: Border.all(color: Theme.of(context).dividerColor),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _RuleRow(label: 'At least 8 characters (max 128)', met: lengthValid),
          _RuleRow(
            label: 'Not a common easily guessed password',
            met: isNotCommon,
          ),
          _RuleRow(label: 'Not equal to your phone number', met: isNotNumber),
          _RuleRow(label: 'Passwords match', met: matches),
        ],
      ),
    );
  }
}

class _RuleRow extends StatelessWidget {
  const _RuleRow({required this.label, required this.met});

  final String label;
  final bool met;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(
        children: [
          Icon(
            met ? Icons.check_circle : Icons.circle_outlined,
            size: 16,
            color: met ? colors.primary : colors.secondary,
          ),
          const SizedBox(width: 8),
          Text(
            label,
            style: Theme.of(context).textTheme.labelSmall?.copyWith(
              color: met ? colors.onSurface : colors.secondary,
            ),
          ),
        ],
      ),
    );
  }
}

class _MessageBanner extends StatelessWidget {
  const _MessageBanner({
    required this.message,
    required this.color,
    this.icon = Icons.info_outline,
  });

  final String message;
  final Color color;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surface,
        border: Border.all(color: color.withValues(alpha: 0.5)),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 18, color: color),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              message,
              style: Theme.of(
                context,
              ).textTheme.bodySmall?.copyWith(color: color, height: 1.4),
            ),
          ),
        ],
      ),
    );
  }
}
