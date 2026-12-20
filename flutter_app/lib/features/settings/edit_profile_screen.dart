import 'package:flutter/material.dart';

import '../../widgets/voxora_back_header.dart';
import '../contacts/contact_avatar.dart';
import '../contacts/contacts_repository.dart';
import 'profile_repository.dart';

class EditProfileScreen extends StatefulWidget {
  const EditProfileScreen({
    required this.repository,
    required this.onSaved,
    super.key,
  });

  final ProfileRepository repository;
  final VoidCallback onSaved;

  @override
  State<EditProfileScreen> createState() => _EditProfileScreenState();
}

class _EditProfileScreenState extends State<EditProfileScreen> {
  static const _avatarColors = [
    ('teal', Color(0xFF0D9488)),
    ('coral', Color(0xFFE58B6D)),
    ('amber', Color(0xFFD97706)),
    ('emerald', Color(0xFF059669)),
    ('indigo', Color(0xFF4F46E5)),
    ('violet', Color(0xFF7C3AED)),
    ('rose', Color(0xFFE11D48)),
    ('sky', Color(0xFF0284C7)),
    ('slate', Color(0xFF475569)),
    ('blue', Color(0xFF2563EB)),
  ];

  static const _presets = [
    ('preset_1', Icons.auto_awesome_rounded, Color(0xFF4F46E5)),
    ('preset_2', Icons.public_rounded, Color(0xFF0284C7)),
    ('preset_3', Icons.eco_rounded, Color(0xFF059669)),
    ('preset_4', Icons.local_fire_department_rounded, Color(0xFFE58B6D)),
    ('preset_5', Icons.flash_on_rounded, Color(0xFFD97706)),
    ('preset_6', Icons.verified_user_rounded, Color(0xFF0D9488)),
    ('preset_7', Icons.view_in_ar_rounded, Color(0xFF7C3AED)),
    ('preset_8', Icons.favorite_rounded, Color(0xFFE11D48)),
  ];

  final _nameController = TextEditingController();
  final _aboutController = TextEditingController();

  LocalUserProfile? _original;
  String _avatarKind = 'initial';
  String _avatarColor = 'teal';
  String _avatarPreset = 'preset_1';
  bool _isLoading = true;
  bool _isSaving = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _nameController.dispose();
    _aboutController.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final profile = await widget.repository.getLocalProfile();
      if (!mounted) return;
      _original = profile;
      _nameController.text = profile.displayName;
      _aboutController.text = profile.about;
      if (profile.avatarKind == 'preset') {
        _avatarKind = 'preset';
        _avatarPreset = profile.avatarValue;
      } else {
        _avatarKind = 'initial';
        _avatarColor = profile.avatarValue;
      }
      setState(() => _isLoading = false);
    } catch (error) {
      if (mounted) {
        setState(() {
          _error = error.toString();
          _isLoading = false;
        });
      }
    }
  }

  String get _currentAvatarValue =>
      _avatarKind == 'preset' ? _avatarPreset : _avatarColor;

  bool get _hasUnsavedChanges {
    final orig = _original;
    if (orig == null) return false;
    return _nameController.text.trim() != orig.displayName.trim() ||
        _aboutController.text.trim() != orig.about.trim() ||
        _avatarKind != orig.avatarKind ||
        _currentAvatarValue != orig.avatarValue;
  }

  Future<bool> _confirmDiscardIfDirty() async {
    if (!_hasUnsavedChanges) return true;
    final discard = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Discard Changes?'),
        content: const Text(
          'You have unsaved changes. Are you sure you want to discard them?',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Keep Editing'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: Theme.of(context).colorScheme.error,
            ),
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Discard'),
          ),
        ],
      ),
    );
    return discard ?? false;
  }

  Future<void> _save() async {
    final name = _nameController.text.trim();
    if (name.isEmpty) {
      setState(() => _error = 'Display name is required.');
      return;
    }
    setState(() {
      _isSaving = true;
      _error = null;
    });
    try {
      await widget.repository.updateProfile(
        displayName: name,
        about: _aboutController.text.trim(),
        avatarKind: _avatarKind,
        avatarValue: _currentAvatarValue,
      );
      if (mounted) widget.onSaved();
    } catch (error) {
      if (mounted) setState(() => _error = error.toString());
    } finally {
      if (mounted) setState(() => _isSaving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) async {
        if (didPop) return;
        final navigator = Navigator.of(context);
        if (await _confirmDiscardIfDirty() && mounted) {
          navigator.pop();
        }
      },
      child: Scaffold(
        body: SafeArea(
          child: Column(
            children: [
              VoxoraBackHeader(
                title: 'Edit Profile',
                trailing: TextButton(
                  onPressed: _isSaving || _isLoading ? null : _save,
                  child: _isSaving
                      ? const SizedBox(
                          width: 16,
                          height: 16,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Text('Save'),
                ),
              ),
              Expanded(
                child: _isLoading
                    ? const Center(child: CircularProgressIndicator())
                    : ListView(
                padding: const EdgeInsets.all(20),
                children: [
                  Center(
                    child: ContactAvatar(
                      contact: VoxoraContact(
                        id: 'me',
                        name: _nameController.text.trim().isEmpty
                            ? 'Voxora User'
                            : _nameController.text.trim(),
                        phoneNumber: _original?.phoneNumber ?? '',
                        avatarKind: _avatarKind,
                        avatarValue: _currentAvatarValue,
                      ),
                      size: 84,
                    ),
                  ),
                  const SizedBox(height: 16),
                  SegmentedButton<String>(
                    segments: const [
                      ButtonSegment(value: 'initial', label: Text('Initial')),
                      ButtonSegment(value: 'preset', label: Text('Preset')),
                    ],
                    selected: {_avatarKind},
                    onSelectionChanged: (selection) {
                      setState(() => _avatarKind = selection.first);
                    },
                  ),
                  const SizedBox(height: 12),
                  if (_avatarKind == 'initial')
                    Wrap(
                      spacing: 10,
                      runSpacing: 10,
                      alignment: WrapAlignment.center,
                      children: [
                        for (final (id, color) in _avatarColors)
                          GestureDetector(
                            onTap: () => setState(() => _avatarColor = id),
                            child: Container(
                              width: 34,
                              height: 34,
                              decoration: BoxDecoration(
                                color: color,
                                shape: BoxShape.circle,
                                border: Border.all(
                                  color: _avatarColor == id
                                      ? colors.onSurface
                                      : Colors.transparent,
                                  width: 2.5,
                                ),
                              ),
                            ),
                          ),
                      ],
                    )
                  else
                    Wrap(
                      spacing: 10,
                      runSpacing: 10,
                      alignment: WrapAlignment.center,
                      children: [
                        for (final (id, icon, color) in _presets)
                          GestureDetector(
                            onTap: () => setState(() => _avatarPreset = id),
                            child: Container(
                              width: 40,
                              height: 40,
                              decoration: BoxDecoration(
                                color: color,
                                shape: BoxShape.circle,
                                border: Border.all(
                                  color: _avatarPreset == id
                                      ? colors.onSurface
                                      : Colors.transparent,
                                  width: 2.5,
                                ),
                              ),
                              child: Icon(icon, color: Colors.white, size: 20),
                            ),
                          ),
                      ],
                    ),
                  const SizedBox(height: 24),
                  TextField(
                    key: const ValueKey('editProfile.displayName'),
                    controller: _nameController,
                    maxLength: 40,
                    textCapitalization: TextCapitalization.words,
                    onChanged: (_) => setState(() {}),
                    decoration: const InputDecoration(
                      labelText: 'Display Name',
                      border: OutlineInputBorder(),
                    ),
                  ),
                  const SizedBox(height: 14),
                  TextField(
                    key: const ValueKey('editProfile.about'),
                    controller: _aboutController,
                    maxLength: 140,
                    maxLines: 3,
                    decoration: const InputDecoration(
                      labelText: 'About',
                      border: OutlineInputBorder(),
                    ),
                  ),
                  if (_error != null) ...[
                    const SizedBox(height: 12),
                    Text(
                      _error!,
                      style: Theme.of(
                        context,
                      ).textTheme.bodySmall?.copyWith(color: colors.error),
                    ),
                  ],
                ],
              ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
