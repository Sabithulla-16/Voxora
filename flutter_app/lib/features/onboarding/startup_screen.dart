import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../services/account_bootstrap.dart';

class StartupScreen extends StatefulWidget {
  const StartupScreen({
    required this.bootstrap,
    required this.onSignedOut,
    required this.onSessionRestored,
    super.key,
  });

  final AccountBootstrap bootstrap;
  final VoidCallback onSignedOut;
  final ValueChanged<AccountBootstrapResult> onSessionRestored;

  @override
  State<StartupScreen> createState() => _StartupScreenState();
}

class _StartupScreenState extends State<StartupScreen>
    with TickerProviderStateMixin {
  late Future<AccountBootstrapResult?> _restoreFuture;
  bool _didRoute = false;

  // Staggered reveal controller matching Expo: 700 + 600 + 500 + 500 = 2300ms
  late final AnimationController _revealController = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 2300),
  )..forward();

  late final Animation<double> _brandOpacity = CurvedAnimation(
    parent: _revealController,
    curve: const Interval(0.0, 0.304, curve: Curves.easeOutCubic),
  );
  late final Animation<double> _brandTranslate = Tween<double>(begin: 8, end: 0)
      .animate(
        CurvedAnimation(
          parent: _revealController,
          curve: const Interval(0.0, 0.304, curve: Curves.easeOutCubic),
        ),
      );

  late final Animation<double> _textOpacity = CurvedAnimation(
    parent: _revealController,
    curve: const Interval(0.304, 0.565, curve: Curves.easeOutCubic),
  );
  late final Animation<double> _textTranslate = Tween<double>(begin: 6, end: 0)
      .animate(
        CurvedAnimation(
          parent: _revealController,
          curve: const Interval(0.304, 0.565, curve: Curves.easeOutCubic),
        ),
      );

  late final Animation<double> _taglineOpacity = CurvedAnimation(
    parent: _revealController,
    curve: const Interval(0.565, 0.783, curve: Curves.easeOutCubic),
  );
  late final Animation<double> _bottomOpacity = CurvedAnimation(
    parent: _revealController,
    curve: const Interval(0.783, 1.0, curve: Curves.easeOutCubic),
  );

  // Indeterminate 2px progress bar loop (1600ms)
  late final AnimationController _progressController = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1600),
  )..repeat();

  late final Animation<double> _progressPosition = Tween<double>(
    begin: -70,
    end: 200,
  ).animate(CurvedAnimation(parent: _progressController, curve: Curves.easeInOut));

  // Status pulsing dot loop (600ms reverse)
  late final AnimationController _dotPulseController = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 600),
  )..repeat(reverse: true);

  late final Animation<double> _dotOpacity = Tween<double>(
    begin: 0.4,
    end: 1.0,
  ).animate(CurvedAnimation(parent: _dotPulseController, curve: Curves.easeInOut));

  @override
  void initState() {
    super.initState();
    _restoreFuture = widget.bootstrap.restoreSession();
  }

  @override
  void dispose() {
    _revealController.dispose();
    _progressController.dispose();
    _dotPulseController.dispose();
    super.dispose();
  }

  void _retry() {
    setState(() {
      _didRoute = false;
      _restoreFuture = widget.bootstrap.restoreSession();
    });
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final isDark = theme.brightness == Brightness.dark;
    final accent = colors.primary;
    final textColor = colors.onSurface;
    final secondary = colors.secondary;
    final border = theme.dividerColor;

    return FutureBuilder<AccountBootstrapResult?>(
      future: _restoreFuture,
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
                        'Unable to restore your account',
                        textAlign: TextAlign.center,
                      ),
                      const SizedBox(height: 8),
                      Text(
                        'Your local account data was not opened. Check your '
                        'connection or try again.',
                        textAlign: TextAlign.center,
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: secondary,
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

        if (snapshot.connectionState == ConnectionState.done) {
          if (!_didRoute) {
            _didRoute = true;
            WidgetsBinding.instance.addPostFrameCallback((_) {
              if (!mounted) return;
              final result = snapshot.data;
              if (result == null) {
                widget.onSignedOut();
              } else {
                widget.onSessionRestored(result);
              }
            });
          }
        }

        return Scaffold(
          backgroundColor: theme.scaffoldBackgroundColor,
          body: SafeArea(
            child: Stack(
              alignment: Alignment.center,
              children: [
                // Subtle Ambient Atmosphere in Dark Mode
                if (isDark)
                  Positioned(
                    top: -100,
                    child: IgnorePointer(
                      child: Container(
                        width: 320,
                        height: 320,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          gradient: RadialGradient(
                            colors: [
                              accent.withValues(alpha: 0.16),
                              accent.withValues(alpha: 0.0),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),

                // Main Content Column
                Column(
                  children: [
                    // Center Brand Block
                    Expanded(
                      child: Center(
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            // Logo with Soft Radial Glow
                            AnimatedBuilder(
                              animation: _revealController,
                              builder: (context, child) => Opacity(
                                opacity: _brandOpacity.value,
                                child: Transform.translate(
                                  offset: Offset(0, _brandTranslate.value),
                                  child: child,
                                ),
                              ),
                              child: Stack(
                                alignment: Alignment.center,
                                children: [
                                  if (isDark)
                                    IgnorePointer(
                                      child: Container(
                                        width: 150,
                                        height: 150,
                                        decoration: BoxDecoration(
                                          shape: BoxShape.circle,
                                          gradient: RadialGradient(
                                            colors: [
                                              accent.withValues(alpha: 0.24),
                                              accent.withValues(alpha: 0.0),
                                            ],
                                          ),
                                        ),
                                      ),
                                    ),
                                  _VoxoraLogoMark(
                                    size: 96,
                                    textColor: textColor,
                                    secondaryColor: secondary,
                                    accentColor: accent,
                                    borderColor: border,
                                  ),
                                ],
                              ),
                            ),

                            const SizedBox(height: 24),

                            // Wordmark: Vox + ora + terracotta dot
                            AnimatedBuilder(
                              animation: _revealController,
                              builder: (context, child) => Opacity(
                                opacity: _textOpacity.value,
                                child: Transform.translate(
                                  offset: Offset(0, _textTranslate.value),
                                  child: child,
                                ),
                              ),
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                crossAxisAlignment: CrossAxisAlignment.end,
                                children: [
                                  Text(
                                    'Vox',
                                    style: TextStyle(
                                      fontSize: 36,
                                      height: 42 / 36,
                                      fontWeight: FontWeight.w600,
                                      color: textColor,
                                      letterSpacing: -1.2,
                                    ),
                                  ),
                                  Text(
                                    'ora',
                                    style: TextStyle(
                                      fontSize: 36,
                                      height: 42 / 36,
                                      fontWeight: FontWeight.w600,
                                      color: accent,
                                      letterSpacing: -1.2,
                                    ),
                                  ),
                                  Container(
                                    width: 6,
                                    height: 6,
                                    margin: const EdgeInsets.only(
                                      left: 4,
                                      bottom: 12,
                                    ),
                                    decoration: BoxDecoration(
                                      color: accent,
                                      shape: BoxShape.circle,
                                    ),
                                  ),
                                ],
                              ),
                            ),

                            const SizedBox(height: 8),

                            // Editorial Tagline
                            FadeTransition(
                              opacity: _taglineOpacity,
                              child: Text(
                                'CONNECT. PRIVATELY.',
                                style: TextStyle(
                                  fontSize: 14,
                                  height: 20 / 14,
                                  fontWeight: FontWeight.w400,
                                  color: secondary,
                                  letterSpacing: 3.2,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),

                    // Bottom Loading Indicator
                    FadeTransition(
                      opacity: _bottomOpacity,
                      child: Padding(
                        padding: const EdgeInsets.fromLTRB(20, 0, 20, 32),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            // Minimalist 2px Progress Bar
                            ClipRRect(
                              borderRadius: BorderRadius.circular(999),
                              child: Container(
                                width: 200,
                                height: 2,
                                color: border,
                                child: AnimatedBuilder(
                                  animation: _progressPosition,
                                  builder: (context, child) => Stack(
                                    children: [
                                      Positioned(
                                        left: _progressPosition.value,
                                        top: 0,
                                        bottom: 0,
                                        child: child!,
                                      ),
                                    ],
                                  ),
                                  child: Container(
                                    width: 70,
                                    height: 2,
                                    decoration: BoxDecoration(
                                      color: accent,
                                      borderRadius: BorderRadius.circular(999),
                                    ),
                                  ),
                                ),
                              ),
                            ),

                            const SizedBox(height: 12),

                            // Status Text & Live Pulsing Dot
                            Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                FadeTransition(
                                  opacity: _dotOpacity,
                                  child: Container(
                                    width: 6,
                                    height: 6,
                                    decoration: BoxDecoration(
                                      color: accent,
                                      shape: BoxShape.circle,
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 8),
                                Text(
                                  'Preparing your conversations',
                                  style: TextStyle(
                                    fontSize: 12,
                                    height: 16 / 12,
                                    fontWeight: FontWeight.w400,
                                    color: secondary,
                                    letterSpacing: 0.4,
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}

/// 1:1 Flutter port of Expo's `src/components/VoxoraLogo.tsx` (viewBox 0 0 96 96).
class _VoxoraLogoMark extends StatelessWidget {
  const _VoxoraLogoMark({
    required this.size,
    required this.textColor,
    required this.secondaryColor,
    required this.accentColor,
    required this.borderColor,
  });

  final double size;
  final Color textColor;
  final Color secondaryColor;
  final Color accentColor;
  final Color borderColor;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: size,
      height: size,
      child: CustomPaint(
        painter: _VoxoraLogoPainter(
          textColor: textColor,
          secondaryColor: secondaryColor,
          accentColor: accentColor,
          borderColor: borderColor,
        ),
      ),
    );
  }
}

class _VoxoraLogoPainter extends CustomPainter {
  const _VoxoraLogoPainter({
    required this.textColor,
    required this.secondaryColor,
    required this.accentColor,
    required this.borderColor,
  });

  final Color textColor;
  final Color secondaryColor;
  final Color accentColor;
  final Color borderColor;

  @override
  void paint(Canvas canvas, Size size) {
    final scale = size.width / 96.0;
    canvas.save();
    canvas.scale(scale, scale);

    // Outer Privacy Boundary: Modern Continuous Geometric Chamfer
    canvas.drawRRect(
      RRect.fromRectAndRadius(
        const Rect.fromLTWH(14, 14, 68, 68),
        const Radius.circular(22),
      ),
      Paint()
        ..color = textColor.withValues(alpha: 0.14)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2.5,
    );

    canvas.drawRRect(
      RRect.fromRectAndRadius(
        const Rect.fromLTWH(19, 19, 58, 58),
        const Radius.circular(18),
      ),
      Paint()
        ..color = borderColor
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.2,
    );

    // Dashed outer acoustic ring (r=33, strokeDasharray="3 4")
    const center = Offset(48, 48);
    const outerR = 33.0;
    const circumference = 2 * math.pi * outerR;
    const dashLen = 3.0;
    const gapLen = 4.0;
    final stepAngle = (dashLen + gapLen) / circumference * 2 * math.pi;
    final dashAngle = dashLen / circumference * 2 * math.pi;
    final dashedPaint = Paint()
      ..color = accentColor.withValues(alpha: 0.35)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.0;
    for (double a = 0; a < 2 * math.pi; a += stepAngle) {
      canvas.drawArc(
        Rect.fromCircle(center: center, radius: outerR),
        a,
        dashAngle,
        false,
        dashedPaint,
      );
    }

    // Inner acoustic ring (r=24)
    canvas.drawCircle(
      center,
      24,
      Paint()
        ..color = textColor.withValues(alpha: 0.12)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.0,
    );

    // Central Acoustic Soundwave & Voiceform Bars
    void drawBar(double x, double y, double w, double h, double rx, Color c) {
      canvas.drawRRect(
        RRect.fromRectAndRadius(Rect.fromLTWH(x, y, w, h), Radius.circular(rx)),
        Paint()..color = c,
      );
    }

    drawBar(29.5, 41, 3, 14, 1.5, textColor.withValues(alpha: 0.45));
    drawBar(37, 34, 3.2, 28, 1.6, textColor.withValues(alpha: 0.85));
    drawBar(46.4, 27, 3.2, 42, 1.6, accentColor);
    drawBar(55.8, 34, 3.2, 28, 1.6, textColor.withValues(alpha: 0.85));
    drawBar(63.5, 41, 3, 14, 1.5, textColor.withValues(alpha: 0.45));

    // Tap Interaction Nodes: Micro Precision Anchor Dots
    canvas.drawCircle(const Offset(48, 19), 2.2, Paint()..color = accentColor);
    canvas.drawCircle(
      const Offset(48, 77),
      2.0,
      Paint()..color = secondaryColor.withValues(alpha: 0.5),
    );

    canvas.restore();
  }

  @override
  bool shouldRepaint(covariant _VoxoraLogoPainter oldDelegate) =>
      oldDelegate.textColor != textColor ||
      oldDelegate.secondaryColor != secondaryColor ||
      oldDelegate.accentColor != accentColor ||
      oldDelegate.borderColor != borderColor;
}
