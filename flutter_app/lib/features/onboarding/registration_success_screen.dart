import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'number_rules.dart';

class RegistrationSuccessScreen extends StatefulWidget {
  const RegistrationSuccessScreen({
    required this.number,
    required this.onContinue,
    super.key,
  });

  final String number;
  final VoidCallback onContinue;

  @override
  State<RegistrationSuccessScreen> createState() =>
      _RegistrationSuccessScreenState();
}

class _RegistrationSuccessScreenState extends State<RegistrationSuccessScreen> {
  bool _copied = false;

  Future<void> _copyNumber() async {
    await Clipboard.setData(ClipboardData(text: widget.number));
    if (!mounted) return;
    setState(() => _copied = true);
    await Future<void>.delayed(const Duration(seconds: 2));
    if (mounted) setState(() => _copied = false);
  }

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
              Container(
                width: 148,
                height: 148,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  border: Border.all(
                    color: colors.primary.withValues(alpha: 0.3),
                    width: 2,
                  ),
                  color: colors.primary.withValues(alpha: 0.08),
                ),
                child: Icon(
                  Icons.graphic_eq_rounded,
                  color: colors.primary,
                  size: 72,
                ),
              ),
              const SizedBox(height: 32),
              Text.rich(
                TextSpan(
                  style: textTheme.headlineSmall?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                  children: [
                    const TextSpan(text: 'Your identity is '),
                    TextSpan(
                      text: 'yours.',
                      style: TextStyle(color: colors.primary),
                    ),
                  ],
                ),
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 12),
              Text(
                'Your Voxora number has been successfully registered.',
                textAlign: TextAlign.center,
                style: textTheme.bodyMedium?.copyWith(
                  color: colors.secondary,
                  height: 1.5,
                ),
              ),
              const SizedBox(height: 32),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(
                  color: colors.surface,
                  border: Border.all(color: Theme.of(context).dividerColor),
                  borderRadius: BorderRadius.circular(22),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'YOUR VOXORA NUMBER',
                      style: textTheme.labelSmall?.copyWith(
                        color: colors.secondary,
                        letterSpacing: 1,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            widget.number.isEmpty
                                ? 'Number unavailable'
                                : widget.number,
                            style: textTheme.titleMedium?.copyWith(
                              fontFamily: 'monospace',
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                        IconButton(
                          tooltip: _copied ? 'Copied' : 'Copy number',
                          onPressed: widget.number.isEmpty ? null : _copyNumber,
                          icon: Icon(
                            _copied ? Icons.check : Icons.copy_outlined,
                            color: _copied ? colors.primary : colors.onSurface,
                          ),
                        ),
                      ],
                    ),
                    if (widget.number.isNotEmpty)
                      Text(
                        '+91 ${formatVoxoraNumber(widget.number)}',
                        style: textTheme.bodySmall?.copyWith(
                          color: colors.secondary,
                        ),
                      ),
                  ],
                ),
              ),
              const Spacer(),
              SizedBox(
                width: double.infinity,
                height: 56,
                child: FilledButton(
                  onPressed: widget.onContinue,
                  child: const Text('Continue to Chats'),
                ),
              ),
              const SizedBox(height: 12),
            ],
          ),
        ),
      ),
    );
  }
}
