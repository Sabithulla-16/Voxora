import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../services/voxora_api.dart';
import 'number_rules.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({
    required this.api,
    required this.onSignedIn,
    this.onCreateAccount,
    this.revokedReason,
    super.key,
  });

  final VoxoraApi api;
  final ValueChanged<String> onSignedIn;
  final VoidCallback? onCreateAccount;
  final String? revokedReason;

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _numberController = TextEditingController();
  final _passwordController = TextEditingController();
  final _numberFocus = FocusNode();
  final _passwordFocus = FocusNode();
  Timer? _lockoutTimer;
  String? _error;
  int _lockoutRemaining = 0;
  bool _isPasswordVisible = false;
  bool _isLoading = false;

  bool get _isRevoked =>
      widget.revokedReason == 'signed_in_elsewhere' ||
      widget.revokedReason == 'session_revoked';

  @override
  void initState() {
    super.initState();
    _numberFocus.addListener(_onFocusChange);
    _passwordFocus.addListener(_onFocusChange);
    _prefillNumber();
  }

  void _onFocusChange() {
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    _lockoutTimer?.cancel();
    _numberFocus.removeListener(_onFocusChange);
    _passwordFocus.removeListener(_onFocusChange);
    _numberFocus.dispose();
    _passwordFocus.dispose();
    _numberController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _prefillNumber() async {
    try {
      final number = await widget.api.lastActiveNumber();
      if (!mounted || number == null || _numberController.text.isNotEmpty) {
        return;
      }
      _numberController.text = formatVoxoraNumber(number);
    } on PlatformException {
      if (mounted) {
        setState(() {
          _error = 'Unable to read the saved account number. Enter it below.';
        });
      }
    }
  }

  void _onNumberChanged(String value) {
    final enteredDigits = extractVoxoraDigits(value);
    setState(() {
      _error = null;
      if (enteredDigits.length > 10) {
        final trimmed = enteredDigits.substring(0, 10);
        _numberController.value = TextEditingValue(
          text: formatVoxoraNumber(trimmed),
          selection: TextSelection.collapsed(
            offset: formatVoxoraNumber(trimmed).length,
          ),
        );
      }
    });
  }

  String _formatTimer(int seconds) {
    final minutes = seconds ~/ 60;
    final remainingSeconds = seconds % 60;
    return '$minutes:${remainingSeconds.toString().padLeft(2, '0')}';
  }

  void _startLockout(int seconds) {
    _lockoutTimer?.cancel();
    setState(() {
      _lockoutRemaining = seconds;
      _error =
          'Too many failed attempts. Account temporarily locked. '
          'Please try again in ${_formatTimer(seconds)}.';
    });
    _lockoutTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!mounted) {
        timer.cancel();
        return;
      }
      setState(() {
        _lockoutRemaining--;
        if (_lockoutRemaining <= 0) {
          _lockoutRemaining = 0;
          _error = null;
          timer.cancel();
        } else {
          _error =
              'Too many failed attempts. Account temporarily locked. '
              'Please try again in ${_formatTimer(_lockoutRemaining)}.';
        }
      });
    });
  }

  int _retryAfter(VoxoraApiFailure failure) {
    final details = failure.details;
    if (details is Map) {
      final value = details['retryAfter'];
      final seconds = value is int ? value : int.tryParse('$value');
      if (seconds != null && seconds > 0) return seconds;
    }
    return 60;
  }

  Future<void> _login() async {
    final digits = extractVoxoraDigits(_numberController.text);
    if (digits.length < 10) {
      setState(
        () => _error = 'Please enter a valid 10-digit phone number',
      );
      return;
    }
    if (_passwordController.text.isEmpty) {
      setState(() => _error = 'Please enter your password');
      return;
    }
    if (_lockoutRemaining > 0 || _isLoading) return;

    setState(() {
      _isLoading = true;
      _error = null;
    });
    try {
      final number = await widget.api.login(
        number: canonicalVoxoraNumber(digits),
        password: _passwordController.text,
      );
      if (mounted) widget.onSignedIn(number);
    } on VoxoraApiFailure catch (failure) {
      if (!mounted) return;
      if (failure.status == 429) {
        _passwordController.clear();
        _startLockout(_retryAfter(failure));
      } else if (failure.status == 401 || failure.code == 'UNAUTHORIZED') {
        _passwordController.clear();
        setState(() => _error = 'Invalid number or password');
      } else {
        setState(
          () => _error = failure.message.isNotEmpty
              ? failure.message
              : 'Login failed. Please check your internet connection and try again.',
        );
      }
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final isDark = theme.brightness == Brightness.dark;
    final isLocked = _lockoutRemaining > 0;
    final accent = colors.primary;
    final bg = theme.scaffoldBackgroundColor;
    final surface = colors.surface;
    final textColor = colors.onSurface;
    final secondary = colors.secondary;
    final border = theme.dividerColor;
    final errorColor = colors.error;

    return Scaffold(
      backgroundColor: bg,
      body: SafeArea(
        child: Column(
          children: [
            // Expo Header (minHeight 56, 1px bottom border)
            Container(
              constraints: const BoxConstraints(minHeight: 56),
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
              decoration: BoxDecoration(
                color: bg,
                border: Border(bottom: BorderSide(color: border, width: 1)),
              ),
              child: Row(
                children: [
                  GestureDetector(
                    behavior: HitTestBehavior.opaque,
                    onTap: () => Navigator.of(context).maybePop(),
                    child: Padding(
                      padding: const EdgeInsets.all(4),
                      child: Icon(
                        Icons.arrow_back,
                        size: 24,
                        color: textColor,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      'Sign In',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 22,
                        height: 28 / 22,
                        fontWeight: FontWeight.w600,
                        color: textColor,
                      ),
                    ),
                  ),
                ],
              ),
            ),

            // Scrollable Form Content
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(16),
                keyboardDismissBehavior:
                    ScrollViewKeyboardDismissBehavior.onDrag,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    // Hero Section
                    Padding(
                      padding: const EdgeInsets.only(top: 8, bottom: 24),
                      child: Column(
                        children: [
                          Container(
                            width: 64,
                            height: 64,
                            margin: const EdgeInsets.only(bottom: 16),
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              color: isDark
                                  ? const Color.fromRGBO(217, 119, 87, 0.12)
                                  : const Color.fromRGBO(217, 119, 87, 0.08),
                              border: Border.all(color: border, width: 1),
                            ),
                            child: Icon(
                              Icons.verified_user_rounded,
                              size: 32,
                              color: accent,
                            ),
                          ),
                          Text(
                            'Welcome Back',
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              fontSize: 18,
                              height: 24 / 18,
                              fontWeight: FontWeight.w700,
                              color: textColor,
                            ),
                          ),
                          const SizedBox(height: 6),
                          Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 16),
                            child: Text(
                              'Sign in to your Voxora account with your phone number and password.',
                              textAlign: TextAlign.center,
                              style: TextStyle(
                                fontSize: 13,
                                height: 18 / 13,
                                fontWeight: FontWeight.w400,
                                color: secondary,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),

                    // Revocation Banner
                    if (_isRevoked)
                      Container(
                        margin: const EdgeInsets.only(bottom: 16),
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: surface,
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: accent, width: 1),
                        ),
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.center,
                          children: [
                            Icon(
                              Icons.info_outline,
                              size: 20,
                              color: accent,
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    'Signed in on another device',
                                    style: TextStyle(
                                      fontSize: 13,
                                      height: 18 / 13,
                                      fontWeight: FontWeight.w600,
                                      color: accent,
                                    ),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    'Your session was revoked because this account was logged into from another device. Please enter your password to sign back in.',
                                    style: TextStyle(
                                      fontSize: 12,
                                      height: 16 / 12,
                                      color: secondary,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),

                    // Error Banner
                    if (_error != null)
                      Container(
                        margin: const EdgeInsets.only(bottom: 16),
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: surface,
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: errorColor, width: 1),
                        ),
                        child: Row(
                          children: [
                            Icon(
                              Icons.error_outline,
                              size: 20,
                              color: errorColor,
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Text(
                                _error!,
                                style: TextStyle(
                                  fontSize: 15,
                                  height: 22 / 15,
                                  color: errorColor,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),

                    // Phone Number Field (Expo AppInput)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 4),
                      child: Text(
                        'Phone Number',
                        style: TextStyle(
                          fontSize: 13,
                          height: 18 / 13,
                          fontWeight: FontWeight.w500,
                          color: secondary,
                        ),
                      ),
                    ),
                    Container(
                      margin: const EdgeInsets.only(bottom: 16),
                      padding: const EdgeInsets.symmetric(
                        horizontal: 16,
                        vertical: 12,
                      ),
                      decoration: BoxDecoration(
                        color: surface,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(
                          color: _numberFocus.hasFocus ? accent : border,
                          width: 1,
                        ),
                      ),
                      child: Row(
                        children: [
                          Icon(
                            Icons.call_outlined,
                            size: 20,
                            color: secondary,
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: TextField(
                              key: const ValueKey('login.number'),
                              controller: _numberController,
                              focusNode: _numberFocus,
                              enabled: !_isLoading && !isLocked,
                              keyboardType: TextInputType.phone,
                              inputFormatters: [
                                FilteringTextInputFormatter.allow(
                                  RegExp(r'[0-9 ()-]'),
                                ),
                                LengthLimitingTextInputFormatter(14),
                              ],
                              onChanged: _onNumberChanged,
                              style: TextStyle(
                                fontSize: 15,
                                height: 22 / 15,
                                fontWeight: FontWeight.w400,
                                color: textColor,
                              ),
                              decoration: InputDecoration(
                                isCollapsed: true,
                                border: InputBorder.none,
                                hintText: '(555) 000-0000',
                                hintStyle: TextStyle(
                                  fontSize: 15,
                                  height: 22 / 15,
                                  color: secondary,
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),

                    // Password Field (Expo AppInput)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 4),
                      child: Text(
                        'Password',
                        style: TextStyle(
                          fontSize: 13,
                          height: 18 / 13,
                          fontWeight: FontWeight.w500,
                          color: secondary,
                        ),
                      ),
                    ),
                    Container(
                      margin: const EdgeInsets.only(bottom: 20),
                      padding: const EdgeInsets.symmetric(
                        horizontal: 16,
                        vertical: 12,
                      ),
                      decoration: BoxDecoration(
                        color: surface,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(
                          color: _passwordFocus.hasFocus ? accent : border,
                          width: 1,
                        ),
                      ),
                      child: Row(
                        children: [
                          Icon(
                            Icons.lock_outline,
                            size: 20,
                            color: secondary,
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: TextField(
                              key: const ValueKey('login.password'),
                              controller: _passwordController,
                              focusNode: _passwordFocus,
                              enabled: !_isLoading && !isLocked,
                              obscureText: !_isPasswordVisible,
                              autocorrect: false,
                              enableSuggestions: false,
                              onChanged: (_) => setState(() => _error = null),
                              style: TextStyle(
                                fontSize: 15,
                                height: 22 / 15,
                                fontWeight: FontWeight.w400,
                                color: textColor,
                              ),
                              decoration: InputDecoration(
                                isCollapsed: true,
                                border: InputBorder.none,
                                hintText: 'Enter your account password',
                                hintStyle: TextStyle(
                                  fontSize: 15,
                                  height: 22 / 15,
                                  color: secondary,
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(width: 8),
                          GestureDetector(
                            behavior: HitTestBehavior.opaque,
                            onTap: () => setState(
                              () => _isPasswordVisible = !_isPasswordVisible,
                            ),
                            child: Padding(
                              padding: const EdgeInsets.all(2),
                              child: Icon(
                                _isPasswordVisible
                                    ? Icons.visibility_off_outlined
                                    : Icons.visibility_outlined,
                                size: 20,
                                color: secondary,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),

                    // Submit Button (Expo AppButton variant=primary, size=lg, radius=chamfer 22)
                    Opacity(
                      opacity: (_isLoading || isLocked) ? 0.6 : 1.0,
                      child: ElevatedButton(
                        onPressed: _isLoading || isLocked ? null : _login,
                        style: ElevatedButton.styleFrom(
                          backgroundColor: accent,
                          disabledBackgroundColor: accent,
                          foregroundColor: bg,
                          disabledForegroundColor: bg,
                          elevation: 0,
                          shadowColor: Colors.transparent,
                          padding: const EdgeInsets.symmetric(
                            vertical: 16,
                            horizontal: 24,
                          ),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(22),
                          ),
                          textStyle: const TextStyle(
                            fontSize: 16,
                            height: 24 / 16,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        child: _isLoading
                            ? SizedBox(
                                width: 20,
                                height: 20,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                  color: bg,
                                ),
                              )
                            : Text(
                                isLocked
                                    ? 'Locked (${_formatTimer(_lockoutRemaining)})'
                                    : 'Log In',
                              ),
                      ),
                    ),

                    // Secondary Footer Link
                    Padding(
                      padding: const EdgeInsets.only(top: 24),
                      child: Center(
                        child: GestureDetector(
                          behavior: HitTestBehavior.opaque,
                          onTap: widget.onCreateAccount,
                          child: Padding(
                            padding: const EdgeInsets.symmetric(vertical: 8),
                            child: Text.rich(
                              TextSpan(
                                text: 'New to Voxora? ',
                                style: TextStyle(
                                  fontSize: 13,
                                  height: 18 / 13,
                                  fontWeight: FontWeight.w400,
                                  color: secondary,
                                ),
                                children: [
                                  TextSpan(
                                    text: 'Create an account',
                                    style: TextStyle(
                                      fontSize: 13,
                                      height: 18 / 13,
                                      fontWeight: FontWeight.w600,
                                      color: accent,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
