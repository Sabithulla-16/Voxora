import 'dart:io';

import 'package:flutter/material.dart';

import 'contacts_repository.dart';

class ContactAvatar extends StatelessWidget {
  const ContactAvatar({required this.contact, required this.size, super.key});

  final VoxoraContact contact;
  final double size;

  static const _colors = [
    Color(0xFFD97757),
    Color(0xFF4B6B7A),
    Color(0xFF7E577A),
    Color(0xFF52796F),
    Color(0xFFC2824B),
    Color(0xFF6B7280),
  ];
  static const _avatarColors = {
    'teal': Color(0xFF0D9488),
    'coral': Color(0xFFE58B6D),
    'amber': Color(0xFFD97706),
    'emerald': Color(0xFF059669),
    'indigo': Color(0xFF4F46E5),
    'violet': Color(0xFF7C3AED),
    'rose': Color(0xFFE11D48),
    'sky': Color(0xFF0284C7),
    'slate': Color(0xFF475569),
    'blue': Color(0xFF2563EB),
  };
  static const _presets = {
    'preset_1': (Icons.auto_awesome_rounded, Color(0xFF4F46E5)),
    'preset_2': (Icons.public_rounded, Color(0xFF0284C7)),
    'preset_3': (Icons.eco_rounded, Color(0xFF059669)),
    'preset_4': (Icons.local_fire_department_rounded, Color(0xFFE58B6D)),
    'preset_5': (Icons.flash_on_rounded, Color(0xFFD97706)),
    'preset_6': (Icons.verified_user_rounded, Color(0xFF0D9488)),
    'preset_7': (Icons.view_in_ar_rounded, Color(0xFF7C3AED)),
    'preset_8': (Icons.favorite_rounded, Color(0xFFE11D48)),
  };

  @override
  Widget build(BuildContext context) {
    final name = contact.name.isEmpty ? contact.phoneNumber : contact.name;
    var hash = 0;
    for (final codeUnit in name.codeUnits) {
      hash = (codeUnit + ((hash << 5) - hash)).toSigned(32);
    }
    final selectedColor = contact.avatarKind == 'initial'
        ? _avatarColors[contact.avatarValue]
        : null;
    final preset = contact.avatarKind == 'preset'
        ? _presets[contact.avatarValue]
        : null;
    final color = selectedColor ?? _colors[hash.abs() % _colors.length];
    final effectiveUri = contact.avatarUri?.isNotEmpty == true
        ? contact.avatarUri!
        : (contact.avatarKind == 'photo' &&
                  contact.avatarValue?.isNotEmpty == true
              ? (contact.avatarValue!.startsWith('http://') ||
                        contact.avatarValue!.startsWith('https://')
                    ? contact.avatarValue!
                    : '${const String.fromEnvironment('VOXORA_API_URL', defaultValue: 'https://voxora.valtry.dev')}${contact.avatarValue!}')
              : '');
    final uri = Uri.tryParse(effectiveUri);
    Widget fallback() => Container(
      color: preset?.$2 ?? color,
      alignment: Alignment.center,
      child: preset == null
          ? Text(
              contact.avatarInitials?.isNotEmpty == true
                  ? contact.avatarInitials!
                  : _initials(name),
              style: TextStyle(
                color: Colors.white,
                fontWeight: FontWeight.w700,
                fontSize: size * 0.32,
              ),
            )
          : Icon(preset.$1, color: Colors.white, size: size * 0.52),
    );

    Widget image() {
      if (uri == null) return fallback();
      if (uri.hasScheme && (uri.scheme == 'http' || uri.scheme == 'https')) {
        return Image.network(
          uri.toString(),
          width: size,
          height: size,
          fit: BoxFit.cover,
          errorBuilder: (_, _, _) => fallback(),
        );
      }
      final path = uri.scheme == 'file' ? uri.toFilePath() : contact.avatarUri!;
      return Image.file(
        File(path),
        width: size,
        height: size,
        fit: BoxFit.cover,
        errorBuilder: (_, _, _) => fallback(),
      );
    }

    return SizedBox(
      width: size,
      height: size,
      child: ClipOval(
        child: effectiveUri.isNotEmpty ? image() : fallback(),
      ),
    );
  }
}

String _initials(String value) {
  final parts = value
      .trim()
      .split(RegExp(r'\s+'))
      .where((part) => part.isNotEmpty);
  final initials = parts.take(2).map((part) => part[0].toUpperCase()).join();
  return initials.isEmpty ? '?' : initials;
}
