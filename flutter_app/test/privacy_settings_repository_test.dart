import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:voxora/features/settings/privacy_settings_repository.dart';
import 'package:voxora/features/settings/settings_screen.dart';
import 'package:voxora/services/account_database.dart';
import 'package:voxora/services/voxora_api.dart';
import 'package:voxora/theme/voxora_theme.dart';

void main() {
  test(
    'defaults privacy indicators on and persists preference changes',
    () async {
      final database = VoxoraDatabase(NativeDatabase.memory());
      await database.customSelect('SELECT id FROM migrations').get();
      final repository = PrivacySettingsRepository(() => database);

      try {
        expect(await repository.readReceiptsEnabled(), isTrue);
        expect(await repository.linkPreviewsEnabled(), isFalse);
        expect(await repository.typingIndicatorsEnabled(), isTrue);

        await repository.setReadReceiptsEnabled(false);
        expect(await repository.readReceiptsEnabled(), isFalse);

        await repository.setReadReceiptsEnabled(true);
        expect(await repository.readReceiptsEnabled(), isTrue);

        await repository.setLinkPreviewsEnabled(true);
        expect(await repository.linkPreviewsEnabled(), isTrue);

        await repository.setLinkPreviewsEnabled(false);
        expect(await repository.linkPreviewsEnabled(), isFalse);

        await repository.setTypingIndicatorsEnabled(false);
        expect(await repository.typingIndicatorsEnabled(), isFalse);

        await repository.setTypingIndicatorsEnabled(true);
        expect(await repository.typingIndicatorsEnabled(), isTrue);
      } finally {
        await database.close();
      }
    },
  );

  testWidgets('privacy screen exposes the default and saves the toggle', (
    tester,
  ) async {
    final database = VoxoraDatabase(NativeDatabase.memory());
    await database.customSelect('SELECT id FROM migrations').get();
    final repository = PrivacySettingsRepository(() => database);

    await tester.pumpWidget(
      MaterialApp(
        theme: VoxoraTheme.light,
        home: PrivacySettingsScreen(repository: repository),
      ),
    );
    await tester.pumpAndSettle();
    expect(
      tester.widget<SwitchListTile>(find.byType(SwitchListTile).first).value,
      isTrue,
    );
    final linkPreviewTile = find.widgetWithText(
      SwitchListTile,
      'Link previews',
    );
    expect(tester.widget<SwitchListTile>(linkPreviewTile).value, isFalse);
    await tester.tap(linkPreviewTile);
    await tester.pumpAndSettle();
    expect(tester.widget<SwitchListTile>(linkPreviewTile).value, isTrue);
    expect(await repository.linkPreviewsEnabled(), isTrue);

    await tester.tap(find.byType(SwitchListTile).first);
    await tester.pumpAndSettle();
    expect(
      tester.widget<SwitchListTile>(find.byType(SwitchListTile).first).value,
      isFalse,
    );
    expect(await repository.readReceiptsEnabled(), isFalse);

    await tester.pumpWidget(const SizedBox.shrink());
    await database.close();
  });

  test('syncs typing preference and retries a failed server update', () async {
    final database = VoxoraDatabase(NativeDatabase.memory());
    await database.customSelect('SELECT id FROM migrations').get();
    final api = _PrivacyApi();
    final repository = PrivacySettingsRepository(() => database, api: api);

    try {
      await repository.syncTypingIndicators();
      expect(await repository.typingIndicatorsEnabled(), isTrue);
      expect(api.fetchCount, 1);

      await repository.setTypingIndicatorsEnabled(false);
      api.failNextUpdate = true;
      await expectLater(
        repository.syncTypingIndicators(),
        throwsA(isA<VoxoraApiFailure>()),
      );
      expect(await repository.typingIndicatorsEnabled(), isFalse);
      expect(await repository.typingIndicatorsPendingSync(), isTrue);
      expect(await repository.typingIndicatorsSyncError(), isNotNull);

      await repository.syncTypingIndicators();
      expect(api.serverTypingEnabled, isFalse);
      expect(await repository.typingIndicatorsPendingSync(), isFalse);
      expect(await repository.typingIndicatorsSyncError(), isNull);
    } finally {
      await database.close();
    }
  });

  test(
    'does not overwrite server preference after a failed initial fetch',
    () async {
      final database = VoxoraDatabase(NativeDatabase.memory());
      await database.customSelect('SELECT id FROM migrations').get();
      final api = _PrivacyApi()
        ..serverTypingEnabled = false
        ..failNextFetch = true;
      final repository = PrivacySettingsRepository(() => database, api: api);

      try {
        await expectLater(
          repository.syncTypingIndicators(),
          throwsA(isA<VoxoraApiFailure>()),
        );
        expect(await repository.typingIndicatorsPendingSync(), isFalse);
        expect(await repository.typingIndicatorsSyncError(), isNotNull);

        await repository.syncTypingIndicators();
        expect(api.fetchCount, 2);
        expect(api.updateCount, 0);
        expect(await repository.typingIndicatorsEnabled(), isFalse);
        expect(api.serverTypingEnabled, isFalse);
      } finally {
        await database.close();
      }
    },
  );
}

class _PrivacyApi extends HttpVoxoraApi {
  bool? serverTypingEnabled = true;
  bool failNextFetch = false;
  bool failNextUpdate = false;
  int fetchCount = 0;
  int updateCount = 0;

  @override
  Future<bool?> getTypingIndicatorsEnabled() async {
    fetchCount++;
    if (failNextFetch) {
      failNextFetch = false;
      throw const VoxoraApiFailure(
        message: 'Network unavailable.',
        code: 'NETWORK_ERROR',
      );
    }
    return serverTypingEnabled;
  }

  @override
  Future<void> updateTypingIndicatorsEnabled(bool enabled) async {
    updateCount++;
    if (failNextUpdate) {
      failNextUpdate = false;
      throw const VoxoraApiFailure(
        message: 'Network unavailable.',
        code: 'NETWORK_ERROR',
      );
    }
    serverTypingEnabled = enabled;
  }
}
