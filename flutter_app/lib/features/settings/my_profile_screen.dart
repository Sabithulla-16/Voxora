import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../widgets/voxora_back_header.dart';
import '../contacts/contact_avatar.dart';
import '../contacts/contacts_repository.dart';
import '../onboarding/number_rules.dart';
import 'profile_repository.dart';

class MyProfileScreen extends StatefulWidget {
  const MyProfileScreen({
    required this.repository,
    required this.onEditProfile,
    super.key,
  });

  final ProfileRepository repository;
  final VoidCallback onEditProfile;

  @override
  State<MyProfileScreen> createState() => _MyProfileScreenState();
}

class _MyProfileScreenState extends State<MyProfileScreen> {
  LocalUserProfile? _profile;
  bool _isLoading = true;

  @override
  void initState() {
    super.initState();
    widget.repository.addListener(_onRepositoryChanged);
    unawaited(_loadAndSync());
  }

  @override
  void dispose() {
    widget.repository.removeListener(_onRepositoryChanged);
    super.dispose();
  }

  void _onRepositoryChanged() {
    unawaited(_loadLocalOnly());
  }

  Future<void> _loadLocalOnly() async {
    try {
      final local = await widget.repository.getLocalProfile();
      if (mounted) {
        setState(() {
          _profile = local;
          _isLoading = false;
        });
      }
    } catch (_) {}
  }

  Future<void> _loadAndSync() async {
    await _loadLocalOnly();
    try {
      final synced = await widget.repository.syncFromServer();
      if (mounted) {
        setState(() {
          _profile = synced;
          _isLoading = false;
        });
      }
    } catch (_) {
      // Offline or unauthenticated fallback retains local profile.
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final border = theme.dividerColor;
    final profile = _profile;
    final formattedNumber = profile != null && profile.phoneNumber.isNotEmpty
        ? formatVoxoraNumber(profile.phoneNumber)
        : '—';

    return Scaffold(
      backgroundColor: theme.scaffoldBackgroundColor,
      body: SafeArea(
        child: Column(
          children: [
            VoxoraBackHeader(
              title: 'My Profile',
              trailing: Material(
                color: colors.surface,
                shape: CircleBorder(side: BorderSide(color: border, width: 1)),
                child: InkWell(
                  customBorder: const CircleBorder(),
                  onTap: widget.onEditProfile,
                  child: SizedBox(
                    width: 38,
                    height: 38,
                    child: Icon(
                      Icons.edit_outlined,
                      size: 18,
                      color: colors.primary,
                    ),
                  ),
                ),
              ),
            ),
            Expanded(
              child: _isLoading && profile == null
                  ? Center(child: CircularProgressIndicator(color: colors.primary))
                  : ListView(
                      padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
                      children: [
                        // Centered Avatar Card
                        Container(
                          padding: const EdgeInsets.all(24),
                          decoration: BoxDecoration(
                            color: colors.surface,
                            borderRadius: BorderRadius.circular(20),
                            border: Border.all(color: border, width: 1),
                          ),
                          child: Column(
                            children: [
                              ContactAvatar(
                                contact: VoxoraContact(
                                  id: 'me',
                                  name: profile?.displayName ?? 'Voxora User',
                                  phoneNumber: profile?.phoneNumber ?? '',
                                  avatarKind: profile?.avatarKind,
                                  avatarValue: profile?.avatarValue,
                                ),
                                size: 92,
                              ),
                              const SizedBox(height: 16),
                              Text(
                                profile?.displayName ?? 'Voxora User',
                                textAlign: TextAlign.center,
                                style: TextStyle(
                                  fontSize: 22,
                                  fontWeight: FontWeight.w700,
                                  letterSpacing: -0.4,
                                  color: colors.onSurface,
                                ),
                              ),
                              const SizedBox(height: 6),
                              Text(
                                profile?.about.isNotEmpty == true
                                    ? profile!.about
                                    : 'Available on Voxora',
                                textAlign: TextAlign.center,
                                style: TextStyle(
                                  fontSize: 14,
                                  color: colors.secondary,
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 20),
                        Padding(
                          padding: const EdgeInsets.only(left: 4, bottom: 8),
                          child: Text(
                            'IDENTITY',
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w600,
                              letterSpacing: 0.8,
                              color: colors.secondary,
                            ),
                          ),
                        ),
                        Container(
                          decoration: BoxDecoration(
                            color: colors.surface,
                            borderRadius: BorderRadius.circular(16),
                            border: Border.all(color: border, width: 1),
                          ),
                          child: ListTile(
                            leading: Icon(
                              Icons.dialpad_rounded,
                              color: colors.primary,
                              size: 20,
                            ),
                            title: const Text('Voxora Number'),
                            subtitle: Text(
                              formattedNumber,
                              style: TextStyle(color: colors.secondary),
                            ),
                            trailing: IconButton(
                              tooltip: 'Copy number',
                              onPressed:
                                  profile == null || profile.phoneNumber.isEmpty
                                  ? null
                                  : () async {
                                      await Clipboard.setData(
                                        ClipboardData(text: formattedNumber),
                                      );
                                      if (!context.mounted) return;
                                      ScaffoldMessenger.of(context).showSnackBar(
                                        const SnackBar(
                                          content: Text('Voxora number copied'),
                                        ),
                                      );
                                    },
                              icon: Icon(
                                Icons.copy_rounded,
                                size: 18,
                                color: colors.secondary,
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(height: 20),
                        SizedBox(
                          height: 52,
                          child: FilledButton.icon(
                            onPressed: widget.onEditProfile,
                            icon: const Icon(Icons.edit_outlined, size: 18),
                            label: const Text('Edit Profile'),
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
