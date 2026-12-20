import 'package:flutter/material.dart';

import 'app_preferences_repository.dart';

class AppearanceSettingsScreen extends StatefulWidget {
  const AppearanceSettingsScreen({
    required this.repository,
    required this.currentMode,
    required this.onModeChanged,
    super.key,
  });

  final AppPreferencesRepository repository;
  final ThemeMode currentMode;
  final ValueChanged<ThemeMode> onModeChanged;

  @override
  State<AppearanceSettingsScreen> createState() =>
      _AppearanceSettingsScreenState();
}

class _AppearanceSettingsScreenState extends State<AppearanceSettingsScreen> {
  late ThemeMode _selectedMode = widget.currentMode;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final mode = await widget.repository.getThemeMode();
      if (mounted) {
        setState(() => _selectedMode = mode);
      }
    } catch (_) {}
  }

  Future<void> _selectMode(ThemeMode mode) async {
    setState(() => _selectedMode = mode);
    widget.onModeChanged(mode);
    try {
      await widget.repository.setThemeMode(mode);
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not save theme preference: $error')),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final surface = colors.surface;
    final border = theme.dividerColor;
    final accent = colors.primary;
    final textColor = colors.onSurface;
    final secondary = colors.secondary;

    final options = const [
      (
        mode: ThemeMode.system,
        icon: Icons.brightness_auto_outlined,
        title: 'System default',
        subtitle: 'Follow your device light or dark mode.',
      ),
      (
        mode: ThemeMode.light,
        icon: Icons.wb_sunny_outlined,
        title: 'Light',
        subtitle: 'Warm paper background with deep ink text.',
      ),
      (
        mode: ThemeMode.dark,
        icon: Icons.dark_mode_outlined,
        title: 'Dark',
        subtitle: 'Low-glare dark surfaces for night reading.',
      ),
    ];

    return Scaffold(
      backgroundColor: theme.scaffoldBackgroundColor,
      body: SafeArea(
        child: Column(
          children: [
            Container(
              height: 56,
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Material(
                    color: surface,
                    shape: CircleBorder(
                      side: BorderSide(color: border, width: 1),
                    ),
                    child: InkWell(
                      customBorder: const CircleBorder(),
                      onTap: () => Navigator.of(context).maybePop(),
                      child: SizedBox(
                        width: 38,
                        height: 38,
                        child: Icon(
                          Icons.chevron_left,
                          size: 20,
                          color: textColor,
                        ),
                      ),
                    ),
                  ),
                  Text(
                    'Appearance',
                    style: TextStyle(
                      fontSize: 17,
                      fontWeight: FontWeight.w600,
                      color: textColor,
                    ),
                  ),
                  const SizedBox(width: 38),
                ],
              ),
            ),
            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
                children: [
                  Padding(
                    padding: const EdgeInsets.only(bottom: 24),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text.rich(
                          TextSpan(
                            text: 'Make it feel ',
                            style: TextStyle(
                              fontSize: 26,
                              fontWeight: FontWeight.w700,
                              letterSpacing: -0.5,
                              color: textColor,
                            ),
                            children: [
                              TextSpan(
                                text: 'just right.',
                                style: TextStyle(color: accent),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 6),
                        Text(
                          'Choose a theme that matches your environment and comfort.',
                          style: TextStyle(
                            fontSize: 15,
                            height: 22 / 15,
                            color: secondary,
                          ),
                        ),
                      ],
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.only(left: 4, bottom: 8),
                    child: Text(
                      'CHOOSE YOUR THEME',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        letterSpacing: 0.8,
                        color: secondary,
                      ),
                    ),
                  ),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(16),
                    child: Container(
                      decoration: BoxDecoration(
                        color: surface,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: border, width: 1),
                      ),
                      child: Column(
                        children: [
                          for (var i = 0; i < options.length; i++) ...[
                            if (i > 0)
                              Divider(
                                height: 1,
                                thickness: 1,
                                indent: 50,
                                color: border,
                              ),
                            InkWell(
                              onTap: () => _selectMode(options[i].mode),
                              child: Padding(
                                padding: const EdgeInsets.symmetric(
                                  vertical: 14,
                                  horizontal: 16,
                                ),
                                child: Row(
                                  children: [
                                    Icon(
                                      options[i].icon,
                                      size: 20,
                                      color: _selectedMode == options[i].mode
                                          ? accent
                                          : secondary,
                                    ),
                                    const SizedBox(width: 14),
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            options[i].title,
                                            style: TextStyle(
                                              fontSize: 16,
                                              fontWeight: FontWeight.w500,
                                              color: textColor,
                                            ),
                                          ),
                                          const SizedBox(height: 2),
                                          Text(
                                            options[i].subtitle,
                                            style: TextStyle(
                                              fontSize: 13,
                                              color: secondary,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                    Container(
                                      width: 22,
                                      height: 22,
                                      alignment: Alignment.center,
                                      decoration: BoxDecoration(
                                        shape: BoxShape.circle,
                                        color: _selectedMode == options[i].mode
                                            ? accent
                                            : Colors.transparent,
                                        border: Border.all(
                                          color:
                                              _selectedMode == options[i].mode
                                              ? accent
                                              : border,
                                          width: 2,
                                        ),
                                      ),
                                      child: _selectedMode == options[i].mode
                                          ? Container(
                                              width: 8,
                                              height: 8,
                                              decoration: const BoxDecoration(
                                                shape: BoxShape.circle,
                                                color: Colors.white,
                                              ),
                                            )
                                          : null,
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
