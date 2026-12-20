import 'dart:math' as math;

import 'package:flutter/material.dart';

class WelcomeScreen extends StatefulWidget {
  const WelcomeScreen({super.key, this.onCreateNumber, this.onLogin});

  final VoidCallback? onCreateNumber;
  final VoidCallback? onLogin;

  @override
  State<WelcomeScreen> createState() => _WelcomeScreenState();
}

class _WelcomeScreenState extends State<WelcomeScreen>
    with TickerProviderStateMixin {
  late final AnimationController _leftFloat = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 2500),
  )..repeat(reverse: true);

  late final AnimationController _rightFloat = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 2800),
  )..repeat(reverse: true);

  late final AnimationController _pulse = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1200),
  )..repeat(reverse: true);

  @override
  void dispose() {
    _leftFloat.dispose();
    _rightFloat.dispose();
    _pulse.dispose();
    super.dispose();
  }

  void _showMigrationNotice(String flow) {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          content: Text(
            '$flow is not ported yet. The current Expo app remains available '
            'while the Flutter migration is in progress.',
          ),
          duration: const Duration(seconds: 4),
        ),
      );
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    return Scaffold(
      body: SafeArea(
        child: LayoutBuilder(
          builder: (context, constraints) {
            final illustrationHeight = constraints.maxHeight < 650
                ? 160.0
                : 200.0;
            return SingleChildScrollView(
              child: ConstrainedBox(
                constraints: BoxConstraints(
                  minHeight: math.max(constraints.maxHeight, 640.0),
                ),
                child: IntrinsicHeight(
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    child: Column(
                      children: [
                        Padding(
                          padding: const EdgeInsets.only(top: 8),
                          child: Row(
                            children: [
                              _BrandEmblem(
                                surface: colors.surface,
                                border: Theme.of(context).dividerColor,
                                secondary: colors.secondary,
                                accent: colors.primary,
                              ),
                              const SizedBox(width: 10),
                              RichText(
                                text: TextSpan(
                                  style: textTheme.titleLarge?.copyWith(
                                    letterSpacing: -0.5,
                                  ),
                                  children: [
                                    TextSpan(
                                      text: 'Vox',
                                      style: TextStyle(
                                        color: colors.onSurface,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                    TextSpan(
                                      text: 'ora',
                                      style: TextStyle(
                                        color: colors.secondary,
                                        fontWeight: FontWeight.w400,
                                      ),
                                    ),
                                    TextSpan(
                                      text: '.',
                                      style: TextStyle(
                                        color: colors.primary,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        ),
                        const Spacer(),
                        SizedBox(
                          width: 256,
                          height: illustrationHeight,
                          child: Stack(
                            alignment: Alignment.center,
                            clipBehavior: Clip.none,
                            children: [
                              Positioned.fill(
                                child: CustomPaint(
                                  painter: _ConnectionPainter(
                                    border: Theme.of(context).dividerColor,
                                    accent: colors.primary,
                                    secondary: colors.secondary,
                                    surface: colors.surface,
                                  ),
                                ),
                              ),
                              Positioned(
                                left: 8,
                                top: illustrationHeight * 0.3,
                                child: _participantNode(
                                  context,
                                  label: 'VOX • 01',
                                  controller: _leftFloat,
                                  colors: colors,
                                ),
                              ),
                              Positioned(
                                right: 8,
                                top: illustrationHeight * 0.3,
                                child: _participantNode(
                                  context,
                                  label: 'VOX • 02',
                                  controller: _rightFloat,
                                  colors: colors,
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 24),
                        ConstrainedBox(
                          constraints: const BoxConstraints(maxWidth: 340),
                          child: Column(
                            children: [
                              Text.rich(
                                TextSpan(
                                  style: textTheme.headlineMedium?.copyWith(
                                    fontSize: 28,
                                    height: 1.22,
                                    fontWeight: FontWeight.w700,
                                    letterSpacing: -0.8,
                                  ),
                                  children: [
                                    TextSpan(
                                      text: 'Your conversations.\n',
                                      style: TextStyle(color: colors.onSurface),
                                    ),
                                    TextSpan(
                                      text: 'Your connection.',
                                      style: TextStyle(color: colors.primary),
                                    ),
                                  ],
                                ),
                                textAlign: TextAlign.center,
                              ),
                              const SizedBox(height: 12),
                              Text(
                                'A more personal way to stay connected. '
                                'Message and call the people who matter, '
                                'wherever they are.',
                                textAlign: TextAlign.center,
                                style: textTheme.bodyMedium?.copyWith(
                                  color: colors.secondary,
                                  height: 1.5,
                                ),
                              ),
                            ],
                          ),
                        ),
                        const Spacer(),
                        SizedBox(
                          width: double.infinity,
                          height: 56,
                          child: ElevatedButton(
                            onPressed:
                                widget.onCreateNumber ??
                                () => _showMigrationNotice('Number creation'),
                            style: ElevatedButton.styleFrom(
                              backgroundColor: colors.primary,
                              foregroundColor: Colors.white,
                              elevation: 4,
                              shadowColor: colors.primary.withValues(
                                alpha: 0.3,
                              ),
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(20),
                              ),
                            ),
                            child: Row(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Text(
                                  'Create a number',
                                  style: textTheme.titleSmall?.copyWith(
                                    color: Colors.white,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                                const SizedBox(width: 8),
                                const Icon(
                                  Icons.arrow_forward_rounded,
                                  size: 18,
                                  color: Colors.white,
                                ),
                              ],
                            ),
                          ),
                        ),
                        const SizedBox(height: 12),
                        TextButton(
                          onPressed:
                              widget.onLogin ??
                              () => _showMigrationNotice('Sign in'),
                          style: TextButton.styleFrom(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 8,
                              vertical: 4,
                            ),
                          ),
                          child: Text.rich(
                            TextSpan(
                              style: textTheme.bodySmall?.copyWith(
                                color: colors.secondary,
                              ),
                              children: [
                                const TextSpan(
                                  text: 'I already have a number: ',
                                ),
                                TextSpan(
                                  text: 'Log in',
                                  style: TextStyle(
                                    color: colors.primary,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                        Container(
                          width: 128,
                          height: 4,
                          margin: const EdgeInsets.only(top: 16, bottom: 8),
                          decoration: BoxDecoration(
                            color: colors.onSurface.withValues(alpha: 0.25),
                            borderRadius: BorderRadius.circular(99),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            );
          },
        ),
      ),
    );
  }

  Widget _participantNode(
    BuildContext context, {
    required String label,
    required AnimationController controller,
    required ColorScheme colors,
  }) {
    return AnimatedBuilder(
      animation: Listenable.merge([controller, _pulse]),
      builder: (context, child) {
        final offset = Tween<double>(
          begin: 0,
          end: label.endsWith('01') ? -5 : 5,
        ).transform(controller.value);
        final scale = label.endsWith('01')
            ? 0.7 + (_pulse.value * 0.5)
            : 1.2 - (_pulse.value * 0.35);

        return Transform.translate(
          offset: Offset(0, offset),
          child: Column(
            children: [
              Container(
                width: 54,
                height: 54,
                decoration: BoxDecoration(
                  color: colors.surface,
                  border: Border.all(
                    color: Theme.of(context).dividerColor,
                    width: 1.5,
                  ),
                  borderRadius: BorderRadius.circular(20),
                  boxShadow: [
                    BoxShadow(
                      color: Colors.black.withValues(alpha: 0.15),
                      offset: const Offset(0, 4),
                      blurRadius: 8,
                    ),
                  ],
                ),
                child: Stack(
                  clipBehavior: Clip.none,
                  alignment: Alignment.center,
                  children: [
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.center,
                      children: [
                        _soundBar(10, colors.secondary),
                        const SizedBox(width: 3),
                        Transform.scale(
                          scaleY: scale,
                          child: _soundBar(20, colors.onSurface),
                        ),
                        const SizedBox(width: 3),
                        _soundBar(14, colors.primary),
                        const SizedBox(width: 3),
                        _soundBar(8, colors.secondary),
                      ],
                    ),
                    Positioned(
                      right: -4,
                      top: -4,
                      child: Container(
                        width: 15,
                        height: 15,
                        decoration: BoxDecoration(
                          color: colors.primary,
                          shape: BoxShape.circle,
                        ),
                        child: const Icon(
                          Icons.lock_rounded,
                          size: 8,
                          color: Colors.white,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 6),
              Text(
                label,
                style: Theme.of(context).textTheme.labelSmall?.copyWith(
                  color: colors.secondary.withValues(alpha: 0.75),
                  fontWeight: FontWeight.w600,
                  letterSpacing: 1,
                  fontSize: 9,
                ),
              ),
            ],
          ),
        );
      },
    );
  }

  Widget _soundBar(double height, Color color) {
    return Container(
      width: 2.5,
      height: height,
      decoration: BoxDecoration(
        color: color,
        borderRadius: BorderRadius.circular(2),
      ),
    );
  }
}

class _BrandEmblem extends StatelessWidget {
  const _BrandEmblem({
    required this.surface,
    required this.border,
    required this.secondary,
    required this.accent,
  });

  final Color surface;
  final Color border;
  final Color secondary;
  final Color accent;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 30,
      height: 30,
      decoration: BoxDecoration(
        color: surface,
        border: Border.all(color: border),
        borderRadius: BorderRadius.circular(12),
      ),
      child: CustomPaint(
        painter: _EmblemPainter(secondary: secondary, accent: accent),
      ),
    );
  }
}

class _EmblemPainter extends CustomPainter {
  const _EmblemPainter({required this.secondary, required this.accent});

  final Color secondary;
  final Color accent;

  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final arcPaint = Paint()
      ..color = secondary
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.6;
    final arc = Path()
      ..addArc(Rect.fromCircle(center: center, radius: 9), math.pi, math.pi);
    _drawDashedPath(canvas, arc, arcPaint, dashLength: 2, gapLength: 3);

    final bars = [
      (x: 9.0, top: 10.0, bottom: 14.0, color: secondary),
      (x: 15.0, top: 7.5, bottom: 16.5, color: accent),
      (x: 21.0, top: 10.0, bottom: 14.0, color: secondary),
    ];
    for (final bar in bars) {
      canvas.drawLine(
        Offset(bar.x - 3, bar.top),
        Offset(bar.x - 3, bar.bottom),
        Paint()
          ..color = bar.color
          ..strokeWidth = 2
          ..strokeCap = StrokeCap.round,
      );
    }
  }

  @override
  bool shouldRepaint(covariant _EmblemPainter oldDelegate) =>
      secondary != oldDelegate.secondary || accent != oldDelegate.accent;
}

class _ConnectionPainter extends CustomPainter {
  const _ConnectionPainter({
    required this.border,
    required this.accent,
    required this.secondary,
    required this.surface,
  });

  final Color border;
  final Color accent;
  final Color secondary;
  final Color surface;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.save();
    canvas.scale(size.width / 256, size.height / 200);
    const center = Offset(128, 100);
    final outerPaint = Paint()
      ..color = border.withValues(alpha: 0.6)
      ..style = PaintingStyle.stroke;
    final outer = Path()
      ..addOval(Rect.fromCenter(center: center, width: 210, height: 130));
    _drawDashedPath(canvas, outer, outerPaint, dashLength: 3, gapLength: 5);

    canvas.drawOval(
      Rect.fromCenter(center: center, width: 140, height: 88),
      Paint()
        ..color = accent.withValues(alpha: 0.25)
        ..style = PaintingStyle.stroke,
    );

    final upperArc = Path()
      ..moveTo(68, 100)
      ..cubicTo(96, 55, 160, 55, 188, 100);
    canvas.drawPath(
      upperArc,
      Paint()
        ..color = accent
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2
        ..strokeCap = StrokeCap.round,
    );

    final lowerArc = Path()
      ..moveTo(68, 100)
      ..cubicTo(96, 142, 160, 142, 188, 100);
    canvas.drawPath(
      lowerArc,
      Paint()
        ..color = secondary.withValues(alpha: 0.45)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.2
        ..strokeCap = StrokeCap.round,
    );

    canvas.drawCircle(center, 14, Paint()..color = surface);
    canvas.drawCircle(
      center,
      14,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.5
        ..color = border,
    );
    canvas.drawCircle(
      center,
      9,
      Paint()
        ..color = accent.withValues(alpha: 0.35)
        ..style = PaintingStyle.stroke,
    );
    canvas.drawCircle(center, 4.5, Paint()..color = accent);
    canvas.restore();
  }

  @override
  bool shouldRepaint(covariant _ConnectionPainter oldDelegate) =>
      border != oldDelegate.border ||
      accent != oldDelegate.accent ||
      secondary != oldDelegate.secondary ||
      surface != oldDelegate.surface;
}

void _drawDashedPath(
  Canvas canvas,
  Path path,
  Paint paint, {
  required double dashLength,
  required double gapLength,
}) {
  for (final metric in path.computeMetrics()) {
    var distance = 0.0;
    while (distance < metric.length) {
      final end = math.min(distance + dashLength, metric.length);
      canvas.drawPath(metric.extractPath(distance, end), paint);
      distance += dashLength + gapLength;
    }
  }
}
