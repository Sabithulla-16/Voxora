import 'package:flutter/material.dart';

/// 1:1 Flutter port of Expo's circular-back-button + centered-title header
/// used across Settings and secondary screens.
class VoxoraBackHeader extends StatelessWidget {
  const VoxoraBackHeader({
    required this.title,
    this.onBack,
    this.trailing,
    this.borderBottom = false,
    super.key,
  });

  final String title;
  final VoidCallback? onBack;
  final Widget? trailing;
  final bool borderBottom;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final border = theme.dividerColor;

    return Container(
      height: 56,
      padding: const EdgeInsets.symmetric(horizontal: 16),
      decoration: borderBottom
          ? BoxDecoration(
              border: Border(bottom: BorderSide(color: border, width: 1)),
            )
          : null,
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Material(
            color: colors.surface,
            shape: CircleBorder(
              side: BorderSide(color: border, width: 1),
            ),
            child: InkWell(
              customBorder: const CircleBorder(),
              onTap: onBack ?? () => Navigator.of(context).maybePop(),
              child: SizedBox(
                width: 38,
                height: 38,
                child: Icon(
                  Icons.chevron_left,
                  size: 20,
                  color: colors.onSurface,
                ),
              ),
            ),
          ),
          Expanded(
            child: Text(
              title,
              textAlign: TextAlign.center,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 17,
                fontWeight: FontWeight.w600,
                color: colors.onSurface,
              ),
            ),
          ),
          ConstrainedBox(
            constraints: const BoxConstraints(minWidth: 38),
            child: trailing != null
                ? Align(alignment: Alignment.centerRight, child: trailing)
                : const SizedBox.shrink(),
          ),
        ],
      ),
    );
  }
}
