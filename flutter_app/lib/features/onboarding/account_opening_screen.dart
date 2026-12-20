import 'package:flutter/material.dart';

import '../../services/account_bootstrap.dart';

class AccountOpeningScreen extends StatefulWidget {
  const AccountOpeningScreen({
    required this.bootstrap,
    required this.number,
    required this.onOpened,
    super.key,
  });

  final AccountBootstrap bootstrap;
  final String number;
  final VoidCallback onOpened;

  @override
  State<AccountOpeningScreen> createState() => _AccountOpeningScreenState();
}

class _AccountOpeningScreenState extends State<AccountOpeningScreen> {
  late Future<void> _openFuture;
  bool _didRoute = false;

  @override
  void initState() {
    super.initState();
    _openFuture = widget.bootstrap.openAccount(widget.number);
  }

  void _retry() {
    setState(() {
      _didRoute = false;
      _openFuture = widget.bootstrap.openAccount(widget.number);
    });
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return FutureBuilder<void>(
      future: _openFuture,
      builder: (context, snapshot) {
        if (snapshot.hasError) {
          return Scaffold(
            body: SafeArea(
              child: Center(
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(Icons.error_outline, color: colors.error, size: 36),
                      const SizedBox(height: 12),
                      const Text(
                        'Unable to open your account data',
                        textAlign: TextAlign.center,
                      ),
                      const SizedBox(height: 8),
                      Text(
                        'Your account is registered, but local storage could '
                        'not be opened. Try again.',
                        textAlign: TextAlign.center,
                        style: Theme.of(context).textTheme.bodySmall?.copyWith(
                          color: colors.secondary,
                        ),
                      ),
                      const SizedBox(height: 16),
                      OutlinedButton(
                        onPressed: _retry,
                        child: const Text('Try again'),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          );
        }

        if (snapshot.connectionState == ConnectionState.done && !_didRoute) {
          _didRoute = true;
          WidgetsBinding.instance.addPostFrameCallback((_) {
            if (mounted) widget.onOpened();
          });
        }
        return Scaffold(
          body: SafeArea(
            child: Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    'voxora',
                    style: Theme.of(context).textTheme.headlineMedium?.copyWith(
                      color: colors.primary,
                      fontWeight: FontWeight.w700,
                      letterSpacing: -1,
                    ),
                  ),
                  const SizedBox(height: 16),
                  const CircularProgressIndicator(),
                  const SizedBox(height: 12),
                  Text(
                    'Opening your account...',
                    style: Theme.of(
                      context,
                    ).textTheme.bodySmall?.copyWith(color: colors.secondary),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }
}
