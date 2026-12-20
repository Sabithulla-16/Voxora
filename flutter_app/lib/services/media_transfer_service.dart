import 'dart:convert';
import 'dart:io';
import 'dart:math';
import 'dart:typed_data';

import 'package:crypto/crypto.dart' as hash;
import 'package:cryptography/cryptography.dart';
import 'package:path_provider/path_provider.dart';

import '../features/chats/attachments_repository.dart';
import '../features/chats/conversations_repository.dart';
import '../features/chats/messages_repository.dart';
import '../features/contacts/blocked_contacts_repository.dart';
import 'account_scope.dart';
import 'audio/waveform_utils.dart';
import 'media_transfer_api.dart';
import 'messaging/media_payload_codec.dart';
import 'messaging/message_transport.dart';
import 'voxora_api.dart';

class MediaTransferService {
  MediaTransferService({
    required MediaTransferApi api,
    required AttachmentsRepository attachmentsRepository,
    required MessagesRepository messagesRepository,
    required ConversationsRepository conversationsRepository,
    required BlockedContactsRepository blockedContactsRepository,
    required MessageTransport messageTransport,
    Future<Directory> Function(String conversationId)? mediaDirectory,
  }) : _api = api,
       _attachments = attachmentsRepository,
       _messages = messagesRepository,
       _conversations = conversationsRepository,
       _blockedContacts = blockedContactsRepository,
       _messageTransport = messageTransport,
       _mediaDirectory = mediaDirectory ?? _defaultMediaDirectory;

  static const _maxImageCipherBytes = 1536 * 1024;
  static const _maxDocumentCipherBytes = 10 * 1024 * 1024;
  static const _maxVoiceCipherBytes = 2 * 1024 * 1024;

  final MediaTransferApi _api;
  final AttachmentsRepository _attachments;
  final MessagesRepository _messages;
  final ConversationsRepository _conversations;
  final BlockedContactsRepository _blockedContacts;
  final MessageTransport _messageTransport;
  final Future<Directory> Function(String conversationId) _mediaDirectory;
  final AesGcm _cipher = AesGcm.with256bits();
  final Random _random = Random.secure();

  Future<MessageSendResult> sendFile({
    required String conversationId,
    required String recipientNumber,
    required String displayName,
    required Uint8List bytes,
    required String fileName,
    required String mime,
    required String kind,
    String caption = '',
    int? durationMs,
    List<double>? waveform,
    bool isForwarded = false,
    String? existingMessageId,
    String? existingAttachmentId,
    void Function(double progress)? onProgress,
  }) async {
    if (kind != 'image' && kind != 'document' && kind != 'voice') {
      throw ArgumentError.value(
        kind,
        'kind',
        'Only photos, documents, and voice messages are supported.',
      );
    }
    if ((kind == 'image' && !mime.startsWith('image/')) ||
        (kind == 'voice' && !mime.startsWith('audio/')) ||
        (kind == 'document' && mime.startsWith('video/'))) {
      throw ArgumentError.value(
        mime,
        'mime',
        'This file type is not supported.',
      );
    }
    if (bytes.isEmpty) throw ArgumentError('The selected file is empty.');
    if ((kind == 'image' && bytes.length > _maxImageCipherBytes) ||
        (kind == 'document' && bytes.length > _maxDocumentCipherBytes) ||
        (kind == 'voice' && bytes.length > _maxVoiceCipherBytes)) {
      throw StateError(switch (kind) {
        'image' => 'Photo exceeds the 1.5 MB limit.',
        'voice' => 'Voice message exceeds the 2 MB limit.',
        _ => 'Document exceeds the 10 MB limit.',
      });
    }
    if (await _blockedContacts.isBlocked(recipientNumber)) {
      throw StateError('Unblock this contact before sending a file.');
    }

    final messageId = existingMessageId ?? _newUuid();
    final attachmentId = existingAttachmentId ?? _newUuid();
    final safeName = MediaPayloadCodec.safeFileName(fileName);
    if (safeName.isEmpty || safeName.length > 255) {
      throw ArgumentError.value(fileName, 'fileName', 'File name is invalid.');
    }
    final localFile = await _storePlainFile(
      conversationId,
      messageId,
      safeName,
      bytes,
    );
    final createdAt =
        (await _messages.getMessageById(messageId))?.createdAt ??
        DateTime.now().toUtc().toIso8601String();
    final message = LocalMessage(
      id: messageId,
      conversationId: conversationId,
      senderNumber: 'me',
      type: kind,
      body: caption,
      createdAt: createdAt,
      status: 'pending',
      isForwarded: isForwarded,
    );
    final attachment = LocalAttachment(
      id: attachmentId,
      messageId: messageId,
      conversationId: conversationId,
      kind: kind,
      mime: mime,
      fileName: safeName,
      sizeBytes: bytes.length,
      durationMs: durationMs,
      waveform: waveform,
      localPath: localFile.path,
      status: 'uploading',
      progress: 0,
      createdAt: createdAt,
    );

    await _messages.addMessage(message);
    await _attachments.saveAttachment(attachment);
    await _conversations.updateLastMessage(
      conversationId: conversationId,
      name: displayName,
      phoneNumber: recipientNumber,
      message: _conversationPreview(kind, caption, safeName, durationMs),
      status: 'pending',
      timestamp: DateTime.parse(createdAt).millisecondsSinceEpoch,
      isOutgoing: true,
      incrementUnread: false,
    );

    try {
      final encrypted = await _encrypt(bytes);
      final maximumCipherBytes = switch (kind) {
        'image' => _maxImageCipherBytes,
        'voice' => _maxVoiceCipherBytes,
        _ => _maxDocumentCipherBytes,
      };
      if (encrypted.bytes.length > maximumCipherBytes) {
        final maximumLabel = switch (kind) {
          'image' => '1.5 MB',
          'voice' => '2 MB',
          _ => '10 MB',
        };
        throw StateError(
          'This file exceeds the server limit after encryption ($maximumLabel).',
        );
      }

      final reservation = await _api.beginUpload(
        recipient: recipientNumber,
        ciphertextSize: encrypted.bytes.length,
        mime: mime,
        kind: kind,
      );
      final wirePayload = MediaWirePayload(
        mediaId: reservation.mediaId,
        key: encrypted.key,
        iv: encrypted.iv,
        mime: mime,
        size: bytes.length,
        fileName: safeName,
        sha256: encrypted.sha256,
        kind: kind,
        durationMs: durationMs,
        waveform: waveform,
      );
      var currentAttachment = attachment.copyWith(
        remoteId: reservation.mediaId,
        keyRef: MediaPayloadCodec.encodeKeyReference(wirePayload),
        clearErrorReason: true,
      );
      await _attachments.saveAttachment(currentAttachment);

      await _api.uploadCiphertext(
        reservation.signedUploadUrl,
        encrypted.bytes,
        onProgress: (sent, total) {
          if (total > 0) {
            onProgress?.call((sent / total).clamp(0, 1).toDouble());
          }
        },
      );
      await _api.completeUpload(reservation.mediaId, encrypted.sha256);
      currentAttachment = currentAttachment.copyWith(
        status: 'downloaded',
        progress: 1,
        clearErrorReason: true,
      );
      await _attachments.saveAttachment(currentAttachment);

      final result = await _messageTransport.sendMedia(
        message: message,
        recipientNumber: recipientNumber,
        displayName: displayName,
        mediaPayload: wirePayload.toJson(),
      );
      return result;
    } catch (error) {
      final failed = attachment.copyWith(
        status: 'upload_failed',
        progress: 0,
        errorReason: error.toString(),
      );
      await _attachments.saveAttachment(failed);
      await _messages.updateMessageStatus(messageId, 'failed');
      await _conversations.updateDeliveryStatus(conversationId, 'failed');
      rethrow;
    }
  }

  Future<LocalAttachment> download(
    String messageId, {
    void Function(double progress)? onProgress,
  }) async {
    final attachment = await _attachments.getAttachmentByMessageId(messageId);
    if (attachment == null || attachment.remoteId == null) {
      throw StateError('The media download information is unavailable.');
    }
    if (attachment.localPath != null &&
        await File(attachment.localPath!).exists() &&
        attachment.status == 'downloaded') {
      return attachment;
    }

    await _attachments.saveAttachment(
      attachment.copyWith(
        status: 'downloading',
        progress: 0,
        clearErrorReason: true,
      ),
    );

    try {
      final grant = await _api.getDownloadGrant(attachment.remoteId!);
      final encryptedBytes = await _api.downloadCiphertext(
        grant.downloadUrl,
        onProgress: (received, total) {
          if (total > 0) {
            onProgress?.call((received / total).clamp(0, 1).toDouble());
          }
        },
      );
      final plaintext = await _decrypt(
        encryptedBytes,
        attachment.keyRef,
        grant.ciphertextSha256,
      );
      final target = await _storePlainFile(
        attachment.conversationId,
        attachment.messageId,
        MediaPayloadCodec.safeFileName(attachment.fileName),
        plaintext,
      );
      final downloaded = attachment.copyWith(
        localPath: target.path,
        status: 'downloaded',
        progress: 1,
        clearKeyRef: true,
        clearErrorReason: true,
      );
      await _attachments.saveAttachment(downloaded);

      try {
        await _api.acknowledgeDownload(attachment.remoteId!);
      } catch (_) {
        // File is already verified and saved locally; keep it usable and
        // record the ack warning instead of failing the visible download.
        await _attachments.saveAttachment(
          downloaded.copyWith(
            errorReason: 'Saved locally; server acknowledgement failed.',
          ),
        );
      }
      return downloaded;
    } on VoxoraApiFailure catch (error) {
      if (error.status == 410) {
        await _attachments.saveAttachment(
          attachment.copyWith(
            status: 'expired',
            progress: 0,
            clearKeyRef: true,
            errorReason: 'This file is no longer available.',
          ),
        );
        rethrow;
      }
      final current = await _attachments.getAttachmentById(attachment.id);
      if (current?.status == 'downloaded') rethrow;
      await _attachments.saveAttachment(
        attachment.copyWith(
          status: 'remote',
          progress: 0,
          errorReason: error.toString(),
        ),
      );
      rethrow;
    } catch (error) {
      final current = await _attachments.getAttachmentById(attachment.id);
      if (current?.status == 'downloaded') rethrow;
      await _attachments.saveAttachment(
        attachment.copyWith(
          status: 'remote',
          progress: 0,
          errorReason: error.toString(),
        ),
      );
      rethrow;
    }
  }

  Future<MessageSendResult> retryUpload({
    required String messageId,
    required String recipientNumber,
    required String displayName,
    void Function(double progress)? onProgress,
  }) async {
    final message = await _messages.getMessageById(messageId);
    final attachment = await _attachments.getAttachmentByMessageId(messageId);
    final path = attachment?.localPath;
    if (message == null || attachment == null || path == null) {
      throw StateError('The original local file is no longer available.');
    }
    final file = File(path);
    if (!await file.exists()) {
      throw StateError('The original local file is no longer available.');
    }
    final bytes = await file.readAsBytes();
    return sendFile(
      conversationId: message.conversationId,
      recipientNumber: recipientNumber,
      displayName: displayName,
      bytes: bytes,
      fileName: attachment.fileName,
      mime: attachment.mime,
      kind: attachment.kind,
      caption: message.body,
      durationMs: attachment.durationMs,
      waveform: attachment.waveform,
      isForwarded: message.isForwarded,
      existingMessageId: message.id,
      existingAttachmentId: attachment.id,
      onProgress: onProgress,
    );
  }

  Future<MessageSendResult> forward({
    required LocalMessage sourceMessage,
    required String recipientNumber,
    required String displayName,
    void Function(double progress)? onProgress,
  }) async {
    final attachment = await _attachments.getAttachmentByMessageId(
      sourceMessage.id,
    );
    final path = attachment?.localPath;
    if (attachment == null || path == null || !await File(path).exists()) {
      throw StateError('Download the attachment before forwarding it.');
    }
    if (attachment.kind != 'image' && attachment.kind != 'document') {
      throw StateError('This attachment type cannot be forwarded yet.');
    }
    return sendFile(
      conversationId: conversationIdForPhoneNumber(recipientNumber),
      recipientNumber: recipientNumber,
      displayName: displayName,
      bytes: await File(path).readAsBytes(),
      fileName: attachment.fileName,
      mime: attachment.mime,
      kind: attachment.kind,
      caption: sourceMessage.body,
      isForwarded: true,
      onProgress: onProgress,
    );
  }

  Future<Uint8List> _decrypt(
    Uint8List cipherBytes,
    String? keyReference,
    String serverSha256,
  ) async {
    if (keyReference == null) {
      throw const FormatException('Media encryption key is unavailable.');
    }
    final encodedCiphertext = base64Encode(cipherBytes);
    final actualHash = hash.sha256
        .convert(utf8.encode(encodedCiphertext))
        .toString();
    if (actualHash != serverSha256.toLowerCase()) {
      throw const FormatException('Downloaded media checksum does not match.');
    }
    final keyData = jsonDecode(keyReference);
    if (keyData is! Map ||
        keyData['key'] is! String ||
        keyData['iv'] is! String) {
      throw const FormatException(
        'Stored media encryption metadata is invalid.',
      );
    }
    final keyBytes = base64Decode(keyData['key'] as String);
    final nonce = base64Decode(keyData['iv'] as String);
    final expectedHash = keyData['sha256'];
    if (keyBytes.length != 32 ||
        nonce.length != 12 ||
        (expectedHash is String && expectedHash != actualHash)) {
      throw const FormatException(
        'Stored media encryption metadata is invalid.',
      );
    }
    if (cipherBytes.length <= 16) {
      throw const FormatException('Downloaded media is incomplete.');
    }

    final secretBox = SecretBox(
      cipherBytes.sublist(0, cipherBytes.length - 16),
      nonce: nonce,
      mac: Mac(cipherBytes.sublist(cipherBytes.length - 16)),
    );
    final plaintextBase64Bytes = await _cipher.decrypt(
      secretBox,
      secretKey: SecretKey(keyBytes),
    );
    return Uint8List.fromList(base64Decode(utf8.decode(plaintextBase64Bytes)));
  }

  Future<_EncryptedMedia> _encrypt(Uint8List plaintext) async {
    final secretKey = await _cipher.newSecretKey();
    final keyBytes = await secretKey.extractBytes();
    final box = await _cipher.encrypt(
      utf8.encode(base64Encode(plaintext)),
      secretKey: secretKey,
    );
    final ciphertext = Uint8List.fromList([
      ...box.cipherText,
      ...box.mac.bytes,
    ]);
    final serializedCiphertext = base64Encode(ciphertext);
    return _EncryptedMedia(
      bytes: ciphertext,
      key: base64Encode(keyBytes),
      iv: base64Encode(box.nonce),
      sha256: hash.sha256.convert(utf8.encode(serializedCiphertext)).toString(),
    );
  }

  Future<File> _storePlainFile(
    String conversationId,
    String messageId,
    String fileName,
    List<int> bytes,
  ) async {
    final directory = await _mediaDirectory(conversationId);
    await directory.create(recursive: true);
    final safeConversationId = conversationId.replaceAll(
      RegExp(r'[^A-Za-z0-9_-]'),
      '_',
    );
    final safeMessageId = messageId.replaceAll(RegExp(r'[^A-Za-z0-9_-]'), '_');
    final file = File(
      '${directory.path}${Platform.pathSeparator}'
      '${safeConversationId}_${safeMessageId}_$fileName',
    );
    await file.writeAsBytes(bytes, flush: true);
    return file;
  }

  static Future<Directory> _defaultMediaDirectory(String conversationId) async {
    final scope = VoxoraAccountScope.active;
    if (scope == null) {
      throw StateError('An active account is required to store media.');
    }
    final base = await getApplicationSupportDirectory();
    final directory = Directory(
      '${base.path}${Platform.pathSeparator}voxora'
      '${Platform.pathSeparator}${scope.accountId}'
      '${Platform.pathSeparator}media'
      '${Platform.pathSeparator}${conversationId.replaceAll(RegExp(r'[^A-Za-z0-9_-]'), '_')}',
    );
    return directory;
  }

  static String _conversationPreview(
    String kind,
    String caption,
    String name,
    int? durationMs,
  ) {
    if (caption.trim().isNotEmpty) return caption.trim();
    return switch (kind) {
      'image' => 'Photo',
      'document' => 'Document: $name',
      'voice' =>
        durationMs != null && durationMs > 0
            ? 'Voice message ${formatAudioDurationMs(durationMs)}'
            : 'Voice message',
      _ => 'Attachment',
    };
  }

  String _newUuid() {
    final bytes = List<int>.generate(16, (_) => _random.nextInt(256));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    final hex = bytes
        .map((byte) => byte.toRadixString(16).padLeft(2, '0'))
        .join();
    return '${hex.substring(0, 8)}-${hex.substring(8, 12)}-'
        '${hex.substring(12, 16)}-${hex.substring(16, 20)}-${hex.substring(20)}';
  }
}

class _EncryptedMedia {
  const _EncryptedMedia({
    required this.bytes,
    required this.key,
    required this.iv,
    required this.sha256,
  });

  final Uint8List bytes;
  final String key;
  final String iv;
  final String sha256;
}
