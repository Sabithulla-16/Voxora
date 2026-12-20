import 'package:flutter/material.dart';

/// 1:1 Flutter port of Expo's `src/components/BrandHeader.tsx`.
/// Displays the 3-bar acoustic soundwave emblem, "Voxora" wordmark, and accent dot.
class VoxoraBrandHeader extends StatelessWidget {
  const VoxoraBrandHeader({
    this.padding = const EdgeInsets.fromLTRB(16, 4, 16, 4),
    this.logoSize = 22,
    this.rightElement,
    super.key,
  });

  final EdgeInsetsGeometry padding;
  final double logoSize;
  final Widget? rightElement;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final accent = colors.primary;
    final textColor = colors.onSurface;

    return Container(
      constraints: const BoxConstraints(minHeight: 44),
      padding: padding,
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              SizedBox(
                width: logoSize,
                height: logoSize,
                child: CustomPaint(
                  painter: _BrandWavePainter(color: accent),
                ),
              ),
              const SizedBox(width: 8),
              Row(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Text(
                    'Voxora',
                    style: TextStyle(
                      fontSize: 20,
                      height: 26 / 20,
                      fontWeight: FontWeight.w700,
                      letterSpacing: -0.5,
                      color: textColor,
                    ),
                  ),
                  Container(
                    width: 5,
                    height: 5,
                    margin: const EdgeInsets.only(left: 3, bottom: 5),
                    decoration: BoxDecoration(
                      color: accent,
                      shape: BoxShape.circle,
                    ),
                  ),
                ],
              ),
            ],
          ),
          ?rightElement,
        ],
      ),
    );
  }
}

class _BrandWavePainter extends CustomPainter {
  const _BrandWavePainter({required this.color});

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final scale = size.width / 24.0;
    canvas.save();
    canvas.scale(scale, scale);

    void bar(double x, double y, double h, double opacity) {
      canvas.drawRRect(
        RRect.fromRectAndRadius(
          Rect.fromLTWH(x, y, 3, h),
          const Radius.circular(1.5),
        ),
        Paint()..color = color.withValues(alpha: opacity),
      );
    }

    bar(4, 9, 10, 0.65);
    bar(10.5, 4.5, 15, 1.0);
    bar(17, 10, 8, 0.65);

    canvas.restore();
  }

  @override
  bool shouldRepaint(covariant _BrandWavePainter oldDelegate) =>
      oldDelegate.color != color;
}
