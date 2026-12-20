import 'package:flutter/material.dart';

abstract final class VoxoraPalette {
  static const lightBackground = Color(0xFFF6F5F1);
  static const lightSurface = Color(0xFFFFFFFF);
  static const lightText = Color(0xFF202124);
  static const lightSecondary = Color(0xFF85847F);
  static const lightAccent = Color(0xFFD97757);
  static const lightBorder = Color(0xFFE8E6E0);
  static const lightError = Color(0xFFBA1A1A);
  static const lightSuccess = Color(0xFF1B873F);
  static const lightSubtle = Color(0x0D202124);

  static const darkBackground = Color(0xFF101114);
  static const darkSurface = Color(0xFF1A1B20);
  static const darkText = Color(0xFFF5F5F5);
  static const darkSecondary = Color(0xFF92939B);
  static const darkAccent = Color(0xFFE58B6D);
  static const darkBorder = Color(0xFF292A30);
  static const darkError = Color(0xFFFFB4AB);
  static const darkSuccess = Color(0xFF62DD9E);
  static const darkSubtle = Color(0x0FF5F5F5);
}

abstract final class VoxoraTheme {
  static final light = _build(
    brightness: Brightness.light,
    background: VoxoraPalette.lightBackground,
    surface: VoxoraPalette.lightSurface,
    text: VoxoraPalette.lightText,
    secondary: VoxoraPalette.lightSecondary,
    accent: VoxoraPalette.lightAccent,
    border: VoxoraPalette.lightBorder,
    error: VoxoraPalette.lightError,
    subtle: VoxoraPalette.lightSubtle,
  );

  static final dark = _build(
    brightness: Brightness.dark,
    background: VoxoraPalette.darkBackground,
    surface: VoxoraPalette.darkSurface,
    text: VoxoraPalette.darkText,
    secondary: VoxoraPalette.darkSecondary,
    accent: VoxoraPalette.darkAccent,
    border: VoxoraPalette.darkBorder,
    error: VoxoraPalette.darkError,
    subtle: VoxoraPalette.darkSubtle,
  );

  static ThemeData _build({
    required Brightness brightness,
    required Color background,
    required Color surface,
    required Color text,
    required Color secondary,
    required Color accent,
    required Color border,
    required Color error,
    required Color subtle,
  }) {
    final scheme =
        ColorScheme.fromSeed(
          seedColor: accent,
          brightness: brightness,
        ).copyWith(
          primary: accent,
          onPrimary: Colors.white,
          secondary: secondary,
          surface: surface,
          onSurface: text,
          error: error,
          outline: border,
          outlineVariant: border,
          surfaceContainerHighest: brightness == Brightness.dark
              ? const Color(0xFF1E2026)
              : const Color(0xFFEAE8E1),
          primaryContainer: accent,
          onPrimaryContainer: Colors.white,
        );

    return ThemeData(
      useMaterial3: true,
      brightness: brightness,
      colorScheme: scheme,
      scaffoldBackgroundColor: background,
      dividerColor: border,
      dividerTheme: DividerThemeData(color: border, thickness: 1, space: 1),
      appBarTheme: AppBarTheme(
        backgroundColor: background,
        foregroundColor: text,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        scrolledUnderElevation: 0,
        centerTitle: false,
        titleTextStyle: TextStyle(
          color: text,
          fontSize: 18,
          fontWeight: FontWeight.w700,
        ),
      ),
      cardTheme: CardThemeData(
        color: surface,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: BorderSide(color: border),
        ),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: surface,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        indicatorColor: Colors.transparent,
        height: 58,
        labelTextStyle: WidgetStateProperty.resolveWith((states) {
          final selected = states.contains(WidgetState.selected);
          return TextStyle(
            color: selected ? accent : secondary,
            fontSize: 12,
            fontWeight: FontWeight.w500,
          );
        }),
        iconTheme: WidgetStateProperty.resolveWith((states) {
          final selected = states.contains(WidgetState.selected);
          return IconThemeData(color: selected ? accent : secondary, size: 22);
        }),
      ),
      floatingActionButtonTheme: FloatingActionButtonThemeData(
        backgroundColor: accent,
        foregroundColor: Colors.white,
        elevation: 2,
        shape: const CircleBorder(),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: accent,
          foregroundColor: Colors.white,
          elevation: 0,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
          ),
          textStyle: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: text,
          side: BorderSide(color: border),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
          ),
          textStyle: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15),
        ),
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: surface,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(20),
          side: BorderSide(color: border),
        ),
      ),
      chipTheme: ChipThemeData(
        backgroundColor: subtle,
        selectedColor: accent.withValues(alpha: 0.16),
        side: BorderSide(color: border),
        labelStyle: TextStyle(color: text, fontSize: 13),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
      ),
      textTheme: ThemeData(
        brightness: brightness,
      ).textTheme.apply(bodyColor: text, displayColor: text),
      snackBarTheme: SnackBarThemeData(
        backgroundColor: surface,
        contentTextStyle: TextStyle(color: text),
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: BorderSide(color: border),
        ),
      ),
    );
  }
}
