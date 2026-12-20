import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../services/voxora_api.dart';
import 'number_rules.dart';

class NumberSelectionScreen extends StatefulWidget {
  const NumberSelectionScreen({
    required this.api,
    required this.onContinue,
    super.key,
  });

  final VoxoraApi api;
  final ValueChanged<NumberReservation> onContinue;

  @override
  State<NumberSelectionScreen> createState() => _NumberSelectionScreenState();
}

class _NumberSelectionScreenState extends State<NumberSelectionScreen> {
  final _numberController = TextEditingController();
  final _numberFocusNode = FocusNode();
  String _digits = '';
  bool _isContinuing = false;

  @override
  void dispose() {
    _numberController.dispose();
    _numberFocusNode.dispose();
    super.dispose();
  }

  void _onNumberChanged(String value) {
    final enteredDigits = extractVoxoraDigits(value);
    final digits = enteredDigits.length > 10
        ? enteredDigits.substring(0, 10)
        : enteredDigits;
    final formatted = formatVoxoraNumber(digits);
    setState(() {
      _digits = digits;
    });
    if (_numberController.text != formatted) {
      _numberController.value = TextEditingValue(
        text: formatted,
        selection: TextSelection.collapsed(offset: formatted.length),
      );
    }
  }

  void _clearNumber() {
    setState(() {
      _digits = '';
      _numberController.clear();
    });
  }

  void _continue() {
    final validationError = validateVoxoraNumber(_digits);
    if (validationError != null || _isContinuing) return;

    setState(() => _isContinuing = true);
    final canonical = canonicalVoxoraNumber(_digits);
    widget.onContinue(
      NumberReservation(
        number: canonical,
        reservationToken: '',
        expiresAt: DateTime.now().add(const Duration(minutes: 30)),
      ),
    );
    if (mounted) {
      setState(() => _isContinuing = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final bg = theme.scaffoldBackgroundColor;
    final surface = colors.surface;
    final textColor = colors.onSurface;
    final secondary = colors.secondary;
    final accent = colors.primary;
    final border = theme.dividerColor;
    final errorColor = colors.error;

    final validationError = _digits.isEmpty
        ? null
        : validateVoxoraNumber(_digits);
    final isValid = _digits.isNotEmpty && validationError == null;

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
                      'Your Phone Number',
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

            // Scrollable Body matching app/onboarding/number-selection.tsx
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(16, 20, 16, 20),
                keyboardDismissBehavior:
                    ScrollViewKeyboardDismissBehavior.onDrag,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Align(
                      alignment: Alignment.centerLeft,
                      child: Container(
                        width: 56,
                        height: 56,
                        margin: const EdgeInsets.only(bottom: 20),
                        decoration: BoxDecoration(
                          color: surface,
                          shape: BoxShape.circle,
                          border: Border.all(color: border, width: 1),
                        ),
                        child: Icon(
                          Icons.call_outlined,
                          size: 26,
                          color: accent,
                        ),
                      ),
                    ),
                    Text.rich(
                      TextSpan(
                        text: 'Use your ',
                        style: TextStyle(
                          fontSize: 28,
                          height: 40 / 28,
                          fontWeight: FontWeight.w700,
                          color: textColor,
                        ),
                        children: [
                          TextSpan(
                            text: 'number.',
                            style: TextStyle(color: accent),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      'Enter your phone number to use it as your Voxora account identity.',
                      style: TextStyle(
                        fontSize: 15,
                        height: 22 / 15,
                        fontWeight: FontWeight.w400,
                        color: secondary,
                      ),
                    ),
                    const SizedBox(height: 28),
                    Text(
                      'Phone number',
                      style: TextStyle(
                        fontSize: 13,
                        height: 18 / 13,
                        fontWeight: FontWeight.w600,
                        color: textColor,
                      ),
                    ),
                    const SizedBox(height: 8),
                    ClipRRect(
                      borderRadius: BorderRadius.circular(16),
                      child: Container(
                        constraints: const BoxConstraints(minHeight: 56),
                        decoration: BoxDecoration(
                          color: surface,
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(
                            color: validationError != null
                                ? errorColor
                                : border,
                            width: 1,
                          ),
                        ),
                        child: Row(
                          children: [
                            Container(
                              constraints: const BoxConstraints(minHeight: 54),
                              alignment: Alignment.center,
                              padding: const EdgeInsets.symmetric(
                                horizontal: 16,
                              ),
                              decoration: BoxDecoration(
                                border: Border(
                                  right: BorderSide(
                                    color: border,
                                    width: 0.5,
                                  ),
                                ),
                              ),
                              child: Text(
                                '+91',
                                style: TextStyle(
                                  fontSize: 15,
                                  height: 22 / 15,
                                  fontWeight: FontWeight.w600,
                                  color: textColor,
                                ),
                              ),
                            ),
                            Expanded(
                              child: TextField(
                                controller: _numberController,
                                focusNode: _numberFocusNode,
                                keyboardType: TextInputType.phone,
                                inputFormatters: [
                                  FilteringTextInputFormatter.allow(
                                    RegExp(r'[0-9 ]'),
                                  ),
                                  LengthLimitingTextInputFormatter(12),
                                ],
                                onChanged: _onNumberChanged,
                                style: TextStyle(
                                  fontSize: 16,
                                  color: textColor,
                                  fontFeatures: const [
                                    FontFeature.tabularFigures(),
                                  ],
                                ),
                                decoration: InputDecoration(
                                  hintText: 'Enter your 10-digit number',
                                  hintStyle: TextStyle(
                                    fontSize: 16,
                                    color: secondary,
                                  ),
                                  border: InputBorder.none,
                                  contentPadding: const EdgeInsets.symmetric(
                                    horizontal: 12,
                                    vertical: 12,
                                  ),
                                ),
                              ),
                            ),
                            if (_digits.isNotEmpty)
                              GestureDetector(
                                behavior: HitTestBehavior.opaque,
                                onTap: _clearNumber,
                                child: Padding(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 12,
                                    vertical: 10,
                                  ),
                                  child: Icon(
                                    Icons.cancel,
                                    size: 20,
                                    color: secondary,
                                  ),
                                ),
                              ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      '${_digits.length} / 10 digits. No verification code is required.',
                      style: TextStyle(
                        fontSize: 12,
                        height: 16 / 12,
                        color: secondary,
                      ),
                    ),
                    if (validationError != null) ...[
                      const SizedBox(height: 4),
                      Text(
                        validationError,
                        style: TextStyle(
                          fontSize: 12,
                          height: 16 / 12,
                          color: errorColor,
                        ),
                      ),
                    ],
                    const SizedBox(height: 20),
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: surface,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: border, width: 1),
                      ),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Icon(
                            Icons.info_outline,
                            size: 20,
                            color: accent,
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Text(
                              'Anyone who can access this number may be able to create an account with it. Voxora does not verify ownership.',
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
                    const SizedBox(height: 20),
                    Opacity(
                      opacity: isValid && !_isContinuing ? 1.0 : 0.5,
                      child: Material(
                        color: accent,
                        borderRadius: BorderRadius.circular(16),
                        child: InkWell(
                          onTap: isValid && !_isContinuing ? _continue : null,
                          borderRadius: BorderRadius.circular(16),
                          child: Container(
                            constraints: const BoxConstraints(minHeight: 54),
                            alignment: Alignment.center,
                            child: _isContinuing
                                ? const SizedBox(
                                    width: 20,
                                    height: 20,
                                    child: CircularProgressIndicator(
                                      strokeWidth: 2,
                                      color: Colors.white,
                                    ),
                                  )
                                : Row(
                                    mainAxisSize: MainAxisSize.min,
                                    children: const [
                                      Text(
                                        'Continue',
                                        style: TextStyle(
                                          fontSize: 16,
                                          height: 24 / 16,
                                          fontWeight: FontWeight.w600,
                                          color: Colors.white,
                                        ),
                                      ),
                                      SizedBox(width: 4),
                                      Icon(
                                        Icons.arrow_forward,
                                        size: 18,
                                        color: Colors.white,
                                      ),
                                    ],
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
