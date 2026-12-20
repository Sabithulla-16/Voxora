import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:crypto/crypto.dart' as hash;
import 'package:cryptography/cryptography.dart';
import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:voxora/features/chats/attachments_repository.dart';
import 'package:voxora/features/chats/conversations_repository.dart';
import 'package:voxora/features/chats/messages_repository.dart';
import 'package:voxora/features/contacts/blocked_contacts_repository.dart';
import 'package:voxora/services/account_database.dart';
import 'package:voxora/services/media_transfer_api.dart';
import 'package:voxora/services/media_transfer_service.dart';
import 'package:voxora/services/voxora_api.dart';

import 'support/fake_message_transport.dart';

void main() {
  test('uploads AES-GCM media and re-encrypts it when forwarding', () async {
    final database = VoxoraDatabase(NativeDatabase.memory());
    await database.customSelect('SELECT id FROM migrations').get();
    final root = await Directory.systemTemp.createTemp('voxora-media-send-');
    final api = _FakeMediaTransferApi();
    final messageTransport = FakeMessageTransport();
    final attachments = SqliteAttachmentsRepository(() => database);
    final messages = SqliteMessagesRepository(() => database);
    final service = _service(
      database: database,
      root: root,
      api: api,
      messageTransport: messageTransport,
    );

    try {
      final bytes = Uint8List.fromList([0, 1, 2, 255, 10, 20, 30]);
      final sent = await service.sendFile(
        conversationId: 'conv_0000001234',
        recipientNumber: '+91 12345 67890',
        displayName: 'Ada',
        bytes: bytes,
        fileName: 'photo.jpg',
        mime: 'image/jpeg',
        kind: 'image',
      );

      expect(sent.message.type, 'image');
      expect(sent.queuedOffline, isFalse);
      expect(messageTransport.sentMediaPayloads, hasLength(1));
      final firstPayload = messageTransport.sentMediaPayloads.single;
      final encrypted = api.uploads.single;
      final serializedCiphertext = base64Encode(encrypted);
      expect(
        hash.sha256.convert(utf8.encode(serializedCiphertext)).toString(),
        firstPayload['sha256'],
      );

      final cipher = encrypted.sublist(0, encrypted.length - 16);
      final tag = encrypted.sublist(encrypted.length - 16);
      final decryptedBase64 = await AesGcm.with256bits().decrypt(
        SecretBox(
          cipher,
          nonce: base64Decode(firstPayload['iv'] as String),
          mac: Mac(tag),
        ),
        secretKey: SecretKey(base64Decode(firstPayload['key'] as String)),
      );
      expect(base64Decode(utf8.decode(decryptedBase64)), bytes);

      final originalAttachment = await attachments.getAttachmentByMessageId(
        sent.message.id,
      );
      expect(originalAttachment?.status, 'downloaded');
      expect(originalAttachment?.remoteId, firstPayload['mediaId']);
      expect(await File(originalAttachment!.localPath!).readAsBytes(), bytes);

      final forwarded = await service.forward(
        sourceMessage: sent.message,
        recipientNumber: '+91 99999 88888',
        displayName: 'Bea',
      );
      expect(forwarded.message.isForwarded, isTrue);
      expect(forwarded.message.conversationId, 'conv_9999988888');
      expect(api.uploads, hasLength(2));
      expect(
        messageTransport.sentMediaPayloads.last['mediaId'],
        isNot(firstPayload['mediaId']),
      );
      expect(
        messageTransport.sentMediaPayloads.last['key'],
        isNot(firstPayload['key']),
      );
      expect(await messages.getMessageById(forwarded.message.id), isNotNull);

      expect(
        () => service.sendFile(
          conversationId: 'conv_0000001234',
          recipientNumber: '+91 12345 67890',
          displayName: 'Ada',
          bytes: Uint8List(2 * 1024 * 1024 + 1),
          fileName: 'voice.m4a',
          mime: 'audio/m4a',
          kind: 'voice',
        ),
        throwsA(isA<StateError>()),
      );
      final voiceSent = await service.sendFile(
        conversationId: 'conv_0000001234',
        recipientNumber: '+91 12345 67890',
        displayName: 'Ada',
        bytes: Uint8List.fromList([5, 6, 7, 8]),
        fileName: 'VOICE_1.m4a',
        mime: 'audio/m4a',
        kind: 'voice',
        durationMs: 3200,
        waveform: [15.0, 80.0, 140.0],
      );
      expect(voiceSent.message.type, 'voice');
      expect(messageTransport.sentMediaPayloads.last['durationMs'], 3200);
      expect(messageTransport.sentMediaPayloads.last['waveform'], [
        15.0,
        80.0,
        140.0,
      ]);
    } finally {
      await messageTransport.dispose();
      await database.close();
      await root.delete(recursive: true);
    }
  });

  test('downloads, verifies, saves, and acknowledges received media', () async {
    final database = VoxoraDatabase(NativeDatabase.memory());
    await database.customSelect('SELECT id FROM migrations').get();
    final root = await Directory.systemTemp.createTemp('voxora-media-down-');
    final api = _FakeMediaTransferApi();
    final attachments = SqliteAttachmentsRepository(() => database);
    final plainBytes = Uint8List.fromList([4, 5, 6, 7, 8]);
    final nonce = List<int>.generate(12, (index) => index);
    final key = List<int>.generate(32, (index) => 255 - index);
    final secretKey = SecretKey(key);
    final box = await AesGcm.with256bits().encrypt(
      utf8.encode(base64Encode(plainBytes)),
      secretKey: secretKey,
      nonce: nonce,
    );
    final encryptedBytes = Uint8List.fromList([
      ...box.cipherText,
      ...box.mac.bytes,
    ]);
    final encodedCiphertext = base64Encode(encryptedBytes);
    final checksum = hash.sha256
        .convert(utf8.encode(encodedCiphertext))
        .toString();
    api.downloadBytes = encryptedBytes;
    api.downloadChecksum = checksum;
    await attachments.saveAttachment(
      LocalAttachment(
        id: 'attachment-incoming',
        messageId: 'incoming-media',
        conversationId: 'conv_0000001234',
        kind: 'document',
        mime: 'application/pdf',
        fileName: 'report.pdf',
        sizeBytes: plainBytes.length,
        remoteId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        keyRef: jsonEncode({
          'key': base64Encode(key),
          'iv': base64Encode(nonce),
          'sha256': checksum,
        }),
        status: 'remote',
        createdAt: DateTime.utc(2026).toIso8601String(),
      ),
    );
    final messageTransport = FakeMessageTransport();
    final service = _service(
      database: database,
      root: root,
      api: api,
      messageTransport: messageTransport,
    );

    try {
      final downloaded = await service.download('incoming-media');

      expect(downloaded.status, 'downloaded');
      expect(downloaded.keyRef, isNull);
      expect(api.acknowledgements, ['bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb']);
      expect(await File(downloaded.localPath!).readAsBytes(), plainBytes);
    } finally {
      await messageTransport.dispose();
      await database.close();
      await root.delete(recursive: true);
    }
  });
}

MediaTransferService _service({
  required VoxoraDatabase database,
  required Directory root,
  required _FakeMediaTransferApi api,
  required FakeMessageTransport messageTransport,
}) {
  VoxoraDatabase provideDatabase() => database;

  final conversations = SqliteConversationsRepository(provideDatabase);
  return MediaTransferService(
    api: api,
    attachmentsRepository: SqliteAttachmentsRepository(provideDatabase),
    messagesRepository: SqliteMessagesRepository(provideDatabase),
    conversationsRepository: conversations,
    blockedContactsRepository: BlockedContactsRepository(
      database: provideDatabase,
      api: HttpVoxoraApi(),
    ),
    messageTransport: messageTransport,
    mediaDirectory: (_) async => root,
  );
}

class _FakeMediaTransferApi implements MediaTransferApi {
  var _uploadIndex = 0;
  final uploads = <Uint8List>[];
  final acknowledgements = <String>[];
  Uint8List? downloadBytes;
  String? downloadChecksum;

  @override
  Future<MediaUploadReservation> beginUpload({
    required String recipient,
    required int ciphertextSize,
    required String mime,
    required String kind,
  }) async {
    _uploadIndex++;
    return MediaUploadReservation(
      mediaId: _uploadIndex == 1
          ? 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
          : 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      signedUploadUrl: 'https://storage.example/upload',
    );
  }

  @override
  Future<void> uploadCiphertext(
    String signedUrl,
    Uint8List bytes, {
    void Function(int sent, int total)? onProgress,
  }) async {
    uploads.add(bytes);
    onProgress?.call(bytes.length, bytes.length);
  }

  @override
  Future<void> completeUpload(String mediaId, String ciphertextSha256) async {}

  @override
  Future<MediaDownloadGrant> getDownloadGrant(String mediaId) async {
    return MediaDownloadGrant(
      downloadUrl: 'https://storage.example/download',
      ciphertextSha256: downloadChecksum!,
    );
  }

  @override
  Future<Uint8List> downloadCiphertext(
    String signedUrl, {
    void Function(int received, int total)? onProgress,
  }) async {
    final bytes = downloadBytes!;
    onProgress?.call(bytes.length, bytes.length);
    return bytes;
  }

  @override
  Future<void> acknowledgeDownload(String mediaId) async {
    acknowledgements.add(mediaId);
  }
}
