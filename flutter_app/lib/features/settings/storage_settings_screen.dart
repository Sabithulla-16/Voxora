import 'dart:io';

import 'package:flutter/material.dart';
import 'package:path_provider/path_provider.dart';

import '../../services/account_database.dart';
import '../../services/account_scope.dart';
import '../../widgets/voxora_back_header.dart';
import 'app_preferences_repository.dart';

class StorageSettingsScreen extends StatefulWidget {
  const StorageSettingsScreen({
    required this.preferencesRepository,
    required this.database,
    this.cacheDirectoryProvider,
    this.mediaDirectoryProvider,
    super.key,
  });

  final AppPreferencesRepository preferencesRepository;
  final VoxoraDatabase Function() database;
  final Future<Directory> Function()? cacheDirectoryProvider;
  final Future<Directory?> Function()? mediaDirectoryProvider;

  @override
  State<StorageSettingsScreen> createState() => _StorageSettingsScreenState();
}

class _StorageSettingsScreenState extends State<StorageSettingsScreen> {
  MediaDownloadPreferences _prefs = const MediaDownloadPreferences();
  int _dbBytes = 0;
  int _cacheBytes = 0;
  int _mediaBytes = 0;
  bool _isLoading = true;
  bool _isClearing = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _isLoading = true);
    try {
      final prefs = await widget.preferencesRepository
          .getMediaDownloadPreferences();
      final db = widget.database();
      final pageCountRow = await db.customSelect('PRAGMA page_count;').get();
      final pageSizeRow = await db.customSelect('PRAGMA page_size;').get();
      final pageCount = pageCountRow.isNotEmpty
          ? (pageCountRow.first.data.values.first as num?)?.toInt() ?? 0
          : 0;
      final pageSize = pageSizeRow.isNotEmpty
          ? (pageSizeRow.first.data.values.first as num?)?.toInt() ?? 4096
          : 4096;

      final cacheDir =
          await (widget.cacheDirectoryProvider ?? getTemporaryDirectory)();
      final mediaDir = await _resolveMediaDirectory();

      final cacheBytes = _directorySize(cacheDir);
      final mediaBytes = mediaDir == null ? 0 : _directorySize(mediaDir);

      if (mounted) {
        setState(() {
          _prefs = prefs;
          _dbBytes = pageCount * pageSize;
          _cacheBytes = cacheBytes;
          _mediaBytes = mediaBytes;
        });
      }
    } catch (_) {
      // Keep zeroed fallback if storage stats fail.
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<Directory?> _resolveMediaDirectory() async {
    if (widget.mediaDirectoryProvider != null) {
      return widget.mediaDirectoryProvider!();
    }
    final scope = VoxoraAccountScope.active;
    if (scope == null) return null;
    final support = await getApplicationSupportDirectory();
    final sep = Platform.pathSeparator;
    return Directory(
      '${support.path}${sep}voxora$sep${scope.accountId}${sep}media',
    );
  }

  int _directorySize(Directory dir) {
    if (!dir.existsSync()) return 0;
    var total = 0;
    for (final entity in dir.listSync(recursive: true, followLinks: false)) {
      if (entity is File) {
        try {
          total += entity.lengthSync();
        } catch (_) {}
      }
    }
    return total;
  }

  Future<void> _updatePrefs(MediaDownloadPreferences next) async {
    setState(() => _prefs = next);
    try {
      await widget.preferencesRepository.saveMediaDownloadPreferences(next);
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not save storage setting: $error')),
        );
      }
    }
  }

  Future<void> _clearCache() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Clear Cache?'),
        content: const Text(
          'Temporary files and voice recording drafts will be removed. '
          'Your messages and saved media are kept.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Clear Cache'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;

    setState(() => _isClearing = true);
    try {
      final cacheDir =
          await (widget.cacheDirectoryProvider ?? getTemporaryDirectory)();
      if (cacheDir.existsSync()) {
        for (final entity in cacheDir.listSync(followLinks: false)) {
          try {
            entity.deleteSync(recursive: true);
          } catch (_) {}
        }
      }
      await _load();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Temporary cache cleared.')),
        );
      }
    } finally {
      if (mounted) setState(() => _isClearing = false);
    }
  }

  Future<void> _clearMediaFiles() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Clear Downloaded Media?'),
        content: const Text(
          'Locally cached photos, documents, and voice files will be deleted '
          'from this device. Message history remains in the database.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: Theme.of(context).colorScheme.error,
            ),
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Delete Media'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;

    setState(() => _isClearing = true);
    try {
      final mediaDir = await _resolveMediaDirectory();
      if (mediaDir != null && mediaDir.existsSync()) {
        mediaDir.deleteSync(recursive: true);
      }
      await _load();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Downloaded media files cleared.')),
        );
      }
    } finally {
      if (mounted) setState(() => _isClearing = false);
    }
  }

  String _formatBytes(int bytes) {
    if (bytes <= 0) return '0 B';
    if (bytes < 1024) return '$bytes B';
    if (bytes < 1024 * 1024) return '${(bytes / 1024).toStringAsFixed(1)} KB';
    return '${(bytes / (1024 * 1024)).toStringAsFixed(1)} MB';
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            const VoxoraBackHeader(title: 'Storage and Data'),
            Expanded(
              child: _isLoading
                  ? const Center(child: CircularProgressIndicator())
                  : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                Card(
                  child: Column(
                    children: [
                      ListTile(
                        leading: const Icon(Icons.storage_rounded),
                        title: const Text('Messages Database'),
                        trailing: Text(_formatBytes(_dbBytes)),
                      ),
                      const Divider(height: 1),
                      ListTile(
                        leading: const Icon(Icons.perm_media_outlined),
                        title: const Text('Downloaded Media'),
                        trailing: Text(_formatBytes(_mediaBytes)),
                      ),
                      const Divider(height: 1),
                      ListTile(
                        leading: const Icon(Icons.cleaning_services_outlined),
                        title: const Text('Temporary Cache'),
                        trailing: Text(_formatBytes(_cacheBytes)),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton(
                        onPressed: _isClearing ? null : _clearCache,
                        child: const Text('Clear Cache'),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: OutlinedButton(
                        onPressed: _isClearing ? null : _clearMediaFiles,
                        child: const Text('Clear Media'),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 20),
                Card(
                  child: Column(
                    children: [
                      ListTile(
                        title: const Text('Auto-download photos & files'),
                        trailing: DropdownButton<String>(
                          value: _prefs.autoDownloadMode,
                          underline: const SizedBox.shrink(),
                          items: const [
                            DropdownMenuItem(
                              value: 'never',
                              child: Text('Never'),
                            ),
                            DropdownMenuItem(
                              value: 'wifi',
                              child: Text('Wi-Fi'),
                            ),
                            DropdownMenuItem(
                              value: 'always',
                              child: Text('Always'),
                            ),
                          ],
                          onChanged: (value) {
                            if (value != null) {
                              _updatePrefs(
                                _prefs.copyWith(autoDownloadMode: value),
                              );
                            }
                          },
                        ),
                      ),
                      const Divider(height: 1),
                      ListTile(
                        title: const Text('Auto-download voice messages'),
                        trailing: DropdownButton<String>(
                          value: _prefs.autoDownloadVoice,
                          underline: const SizedBox.shrink(),
                          items: const [
                            DropdownMenuItem(
                              value: 'never',
                              child: Text('Never'),
                            ),
                            DropdownMenuItem(
                              value: 'wifi',
                              child: Text('Wi-Fi'),
                            ),
                            DropdownMenuItem(
                              value: 'always',
                              child: Text('Always'),
                            ),
                          ],
                          onChanged: (value) {
                            if (value != null) {
                              _updatePrefs(
                                _prefs.copyWith(autoDownloadVoice: value),
                              );
                            }
                          },
                        ),
                      ),
                      const Divider(height: 1),
                      SwitchListTile(
                        title: const Text('Save incoming photos to gallery'),
                        value: _prefs.saveToGallery,
                        onChanged: (value) =>
                            _updatePrefs(_prefs.copyWith(saveToGallery: value)),
                      ),
                    ],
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
