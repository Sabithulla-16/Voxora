import 'package:flutter/material.dart';

import 'number_rules.dart';

class LoginCompleteScreen extends StatelessWidget {
  const LoginCompleteScreen({
    required this.number,
    required this.onContinue,
    super.key,
  });

  final String number;
  final VoidCallback onContinue;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;

    return Scaffold(
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            children: [
              const Spacer(),
              CircleAvatar(
                radius: 48,
                backgroundColor: colors.primary.withValues(alpha: 0.12),
                child: Icon(
                  Icons.verified_user_outlined,
                  color: colors.primary,
                  size: 52,
                ),
              ),
              const SizedBox(height: 28),
              Text(
                'You’re signed in.',
                textAlign: TextAlign.center,
                style: textTheme.headlineSmall?.copyWith(
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 10),
              Text(
                '+91 ${formatVoxoraNumber(number)}',
                style: textTheme.titleMedium?.copyWith(
                  color: colors.secondary,
                  fontFamily: 'monospace',
                ),
              ),
              const SizedBox(height: 24),
              Text(
                'Your session is saved securely. Continue to your conversations.',
                textAlign: TextAlign.center,
                style: textTheme.bodyMedium?.copyWith(
                  color: colors.secondary,
                  height: 1.5,
                ),
              ),
              const Spacer(),
              SizedBox(
                width: double.infinity,
                height: 56,
                child: OutlinedButton(
                  onPressed: onContinue,
                  child: const Text('Continue to Chats'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
