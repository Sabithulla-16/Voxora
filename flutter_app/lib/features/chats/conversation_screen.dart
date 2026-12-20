import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:file_selector/file_selector.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';

import 'chats_screen.dart';
import 'attachments_repository.dart';
import 'conversations_repository.dart';
import 'link_preview_card.dart';
import 'link_preview_service.dart';
import 'messages_repository.dart';
import 'voice_message_bubble.dart';
import '../../services/audio/voice_player_service.dart';
import '../../services/audio/voice_recorder_service.dart';
import '../../services/audio/waveform_utils.dart';
import '../../services/media_transfer_service.dart';
import '../../services/messaging/message_transport.dart';

class ConversationScreen extends StatefulWidget {
  const ConversationScreen({
    required this.conversation,
    required this.conversationsRepository,
    required this.messagesRepository,
    required this.messageTransport,
    required this.onSearch,
    required this.onMessageInfo,
    this.attachmentsRepository,
    this.mediaTransferService,
    this.linkPreviewService,
    this.voiceRecorderService,
    this.voicePlayerService,
    this.onForwardMessage,
    this.onOpenSharedMedia,
    this.onOpenAttachment,
    this.onOpenProfile,
    this.onVoiceCall,
    this.onVideoCall,
    super.key,
  });

  final ConversationSummary conversation;
  final ConversationsRepository conversationsRepository;
  final MessagesRepository messagesRepository;
  final MessageTransport messageTransport;
  final AttachmentsRepository? attachmentsRepository;
  final MediaTransferService? mediaTransferService;
  final LinkPreviewGenerator? linkPreviewService;
  final VoiceRecorderService? voiceRecorderService;
  final VoicePlayerService? voicePlayerService;
  final Future<LocalMessage?> Function() onSearch;
  final ValueChanged<LocalMessage> onMessageInfo;
  final ValueChanged<LocalMessage>? onForwardMessage;
  final VoidCallback? onOpenSharedMedia;
  final ValueChanged<LocalAttachment>? onOpenAttachment;
  final VoidCallback? onOpenProfile;
  final VoidCallback? onVoiceCall;
  final VoidCallback? onVideoCall;

  @override
  State<ConversationScreen> createState() => _ConversationScreenState();
}

class _ConversationScreenState extends State<ConversationScreen>
    with WidgetsBindingObserver {
  static const _pageSize = 30;

  final _scrollController = ScrollController();
  final _composerController = TextEditingController();
  late final VoiceRecorderService _voiceRecorder;
  late final VoicePlayerService _voicePlayer;
  late final bool _ownsVoiceRecorder;
  late final bool _ownsVoicePlayer;
  StreamSubscription<MessageTransportUpdate>? _statusSubscription;
  StreamSubscription<LocalMessage>? _incomingSubscription;
  StreamSubscription<ConversationLiveUpdate>? _liveUpdateSubscription;
  final Map<String, GlobalKey> _messageKeys = {};
  final Map<String, LocalAttachment> _attachmentsByMessage = {};
  final Map<String, double> _attachmentProgress = {};
  Timer? _highlightTimer;
  List<LocalMessage> _messages = const [];
  String? _error;
  String? _paginationError;
  String? _highlightedMessageId;
  String? _lastSeen;
  bool? _isContactOnline;
  bool _isContactTyping = false;
  bool _isLoading = true;
  bool _isLoadingMore = false;
  bool _isSending = false;
  bool _isSendingMedia = false;
  bool _hasMore = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _ownsVoiceRecorder = widget.voiceRecorderService == null;
    _ownsVoicePlayer = widget.voicePlayerService == null;
    _voiceRecorder = widget.voiceRecorderService ?? VoiceRecorderService();
    _voicePlayer =
        widget.voicePlayerService ??
        VoicePlayerService(attachmentsRepository: widget.attachmentsRepository);
    _voiceRecorder.onHardCapReached = _onVoiceHardCapReached;
    _scrollController.addListener(_onScroll);
    widget.messageTransport.setActiveConversation(
      widget.conversation.id,
      recipientNumber: widget.conversation.phoneNumber,
    );
    _statusSubscription = widget.messageTransport.updates.listen(
      _onTransportUpdate,
    );
    _incomingSubscription = widget.messageTransport.incomingMessages.listen(
      _onIncomingMessage,
    );
    _liveUpdateSubscription = widget.messageTransport.conversationLiveUpdates
        .listen(_onConversationLiveUpdate);
    _loadInitialMessages();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused ||
        state == AppLifecycleState.inactive) {
      unawaited(_voiceRecorder.handleAppBackgrounded());
      unawaited(_voicePlayer.handleAppBackgrounded());
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _voiceRecorder.onHardCapReached = null;
    if (_ownsVoiceRecorder) {
      _voiceRecorder.dispose();
    } else {
      unawaited(_voiceRecorder.cancelRecording());
    }
    if (_ownsVoicePlayer) {
      _voicePlayer.dispose();
    } else {
      unawaited(_voicePlayer.stop());
    }
    widget.messageTransport.setActiveConversation(null);
    unawaited(_statusSubscription?.cancel());
    unawaited(_incomingSubscription?.cancel());
    unawaited(_liveUpdateSubscription?.cancel());
    _highlightTimer?.cancel();
    _composerController.dispose();
    _scrollController
      ..removeListener(_onScroll)
      ..dispose();
    super.dispose();
  }

  void _onConversationLiveUpdate(ConversationLiveUpdate update) {
    if (!mounted || update.conversationId != widget.conversation.id) return;
    if (update.error != null) _showMessageError(update.error!);
    setState(() {
      if (update.isTyping != null) _isContactTyping = update.isTyping!;
      if (update.presenceChanged) {
        _isContactOnline = update.isOnline;
        _lastSeen = update.lastSeen;
      }
    });
  }

  void _onTransportUpdate(MessageTransportUpdate update) {
    if (update.messageId.isEmpty ||
        update.conversationId != widget.conversation.id) {
      return;
    }
    if (update.status == null) {
      if (update.error != null) _showMessageError(update.error!);
      return;
    }
    final index = _messages.indexWhere(
      (message) => message.id == update.messageId,
    );
    if (index < 0 || !mounted) return;
    setState(
      () => _messages = [
        for (var i = 0; i < _messages.length; i++)
          i == index
              ? _copyWithStatus(_messages[i], update.status!)
              : _messages[i],
      ],
    );
    if (update.error != null) _showMessageError(update.error!);
  }

  void _onIncomingMessage(LocalMessage message) {
    if (!mounted || message.conversationId != widget.conversation.id) return;
    if (_messages.any((item) => item.id == message.id)) return;
    setState(() {
      _messages = [message, ..._messages];
      _isLoading = false;
    });
    final attachmentsRepository = widget.attachmentsRepository;
    if (attachmentsRepository != null && message.type != 'text') {
      unawaited(
        attachmentsRepository.getAttachmentByMessageId(message.id).then((
          attachment,
        ) {
          if (mounted && attachment != null) {
            setState(() => _attachmentsByMessage[message.id] = attachment);
          }
        }),
      );
    }
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scrollController.hasClients) {
        _scrollController.animateTo(
          0,
          duration: const Duration(milliseconds: 180),
          curve: Curves.easeOut,
        );
      }
    });
  }

  void _showMessageError(String message) {
    if (!mounted) return;
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(SnackBar(content: Text(message)));
  }

  Future<void> _sendText() async {
    final text = _composerController.text.trim();
    if (text.isEmpty || _isSending) return;
    setState(() => _isSending = true);
    _composerController.clear();
    try {
      final previewResult = await widget.linkPreviewService?.getOrFetchPreview(
        text,
        recipientNumber: widget.conversation.phoneNumber ?? '',
      );
      final result = await widget.messageTransport.sendText(
        conversationId: widget.conversation.id,
        recipientNumber: widget.conversation.phoneNumber ?? '',
        displayName: widget.conversation.name,
        text: text,
        linkPreviewJson: previewResult?.previewJson,
      );
      if (!mounted) return;
      setState(() {
        _messages = [
          result.message,
          ..._messages.where((message) => message.id != result.message.id),
        ];
      });
      final notices = [
        if (result.queuedOffline)
          'Saved to the outbox. It will send when connected.',
        if (previewResult?.warning case final warning?)
          'Message sent without a link preview: $warning',
      ];
      if (notices.isNotEmpty) {
        _showMessageError(notices.join(' '));
      }
    } catch (error) {
      if (!mounted) return;
      _composerController.text = text;
      _showMessageError('Message could not be saved: $error');
    } finally {
      if (mounted) setState(() => _isSending = false);
    }
  }

  Future<void> _showAttachmentPicker() async {
    final service = widget.mediaTransferService;
    if (service == null || _isSendingMedia) return;
    final selection = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      builder: (context) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: const Icon(Icons.photo_library_outlined),
              title: const Text('Photo'),
              onTap: () => Navigator.pop(context, 'photo'),
            ),
            ListTile(
              leading: const Icon(Icons.attach_file_rounded),
              title: const Text('Document'),
              onTap: () => Navigator.pop(context, 'document'),
            ),
            const SizedBox(height: 8),
          ],
        ),
      ),
    );
    if (!mounted) return;
    if (selection == 'photo') {
      await _pickPhoto(service);
    } else if (selection == 'document') {
      await _pickDocument(service);
    }
  }

  Future<void> _pickPhoto(MediaTransferService service) async {
    try {
      final selected = await ImagePicker().pickImage(
        source: ImageSource.gallery,
        maxWidth: 1600,
        imageQuality: 70,
        requestFullMetadata: false,
      );
      if (selected == null) return;
      await _sendPickedMedia(
        service,
        bytes: await selected.readAsBytes(),
        fileName: selected.name,
        mime: selected.mimeType ?? _mimeForName(selected.name, image: true),
        kind: 'image',
      );
    } catch (error) {
      if (mounted) _showMessageError('Could not select this photo: $error');
    }
  }

  Future<void> _pickDocument(MediaTransferService service) async {
    try {
      final selected = await openFile(
        acceptedTypeGroups: const [
          XTypeGroup(
            label: 'Documents',
            mimeTypes: ['*/*'],
            uniformTypeIdentifiers: ['public.content'],
          ),
        ],
      );
      if (selected == null) return;
      await _sendPickedMedia(
        service,
        bytes: await selected.readAsBytes(),
        fileName: selected.name,
        mime: _mimeForName(selected.name),
        kind: 'document',
      );
    } catch (error) {
      if (mounted) _showMessageError('Could not select this document: $error');
    }
  }

  Future<void> _sendPickedMedia(
    MediaTransferService service, {
    required Uint8List bytes,
    required String fileName,
    required String mime,
    required String kind,
    int? durationMs,
    List<double>? waveform,
  }) async {
    if (bytes.isEmpty) {
      _showMessageError('The selected file is empty.');
      return;
    }
    setState(() {
      _isSendingMedia = true;
      _attachmentProgress.clear();
    });
    try {
      await service.sendFile(
        conversationId: widget.conversation.id,
        recipientNumber: widget.conversation.phoneNumber ?? '',
        displayName: widget.conversation.name,
        bytes: bytes,
        fileName: fileName,
        mime: mime,
        kind: kind,
        durationMs: durationMs,
        waveform: waveform,
        onProgress: (progress) {
          if (mounted) setState(() => _attachmentProgress['new'] = progress);
        },
      );
      await _loadInitialMessages();
    } catch (error) {
      if (mounted) {
        await _loadInitialMessages();
        _showMessageError('File could not be sent: $error');
      }
    } finally {
      if (mounted) {
        setState(() {
          _isSendingMedia = false;
          _attachmentProgress.clear();
        });
      }
    }
  }

  Future<void> _startVoiceRecording() async {
    final service = widget.mediaTransferService;
    if (service == null || _isSendingMedia || _isSending) return;
    final result = await _voiceRecorder.startRecording();
    if (!mounted) return;
    switch (result.status) {
      case VoiceRecordStartStatus.started:
        return;
      case VoiceRecordStartStatus.permissionDenied:
        _showMessageError(
          'Microphone permission is required to record voice messages.',
        );
      case VoiceRecordStartStatus.permissionPermanentlyDenied:
        await showDialog<void>(
          context: context,
          builder: (context) => AlertDialog(
            title: const Text('Microphone Permission Required'),
            content: const Text(
              'Voxora needs microphone access to record voice messages. '
              'Please enable it in system settings.',
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.of(context).pop(),
                child: const Text('Cancel'),
              ),
              FilledButton(
                onPressed: () {
                  Navigator.of(context).pop();
                  unawaited(_voiceRecorder.openAppSettings());
                },
                child: const Text('Open Settings'),
              ),
            ],
          ),
        );
      case VoiceRecordStartStatus.failed:
        _showMessageError(
          result.errorMessage ?? 'Could not start voice recording.',
        );
    }
  }

  Future<void> _togglePauseVoiceRecording() async {
    if (_voiceRecorder.progress.state == VoiceRecorderState.paused) {
      await _voiceRecorder.resumeRecording();
    } else {
      await _voiceRecorder.pauseRecording();
    }
  }

  Future<void> _discardVoiceRecording() async {
    await _voiceRecorder.cancelRecording();
    if (mounted) {
      _showMessageError('Recording discarded.');
    }
  }

  void _onVoiceHardCapReached() {
    if (!mounted) return;
    _showMessageError('Maximum recording time (5m) reached.');
    unawaited(_finalizeAndSendVoice());
  }

  Future<void> _finalizeAndSendVoice() async {
    final service = widget.mediaTransferService;
    final recorded = await _voiceRecorder.stopAndFinalize();
    if (!mounted) return;
    if (recorded == null) {
      _showMessageError('Record for at least 1 second.');
      return;
    }
    if (service == null) {
      await _deleteTempVoiceFile(recorded.filePath);
      return;
    }
    try {
      final bytes = await File(recorded.filePath).readAsBytes();
      final fileName = 'VOICE_${DateTime.now().millisecondsSinceEpoch}.m4a';
      await _sendPickedMedia(
        service,
        bytes: bytes,
        fileName: fileName,
        mime: 'audio/m4a',
        kind: 'voice',
        durationMs: recorded.durationMs,
        waveform: recorded.waveform,
      );
    } catch (error) {
      if (mounted) {
        _showMessageError('Voice message could not be sent: $error');
      }
    } finally {
      await _deleteTempVoiceFile(recorded.filePath);
    }
  }

  Future<void> _deleteTempVoiceFile(String path) async {
    try {
      final file = File(path);
      if (await file.exists()) {
        await file.delete();
      }
    } catch (_) {}
  }

  Future<void> _toggleVoicePlayback(LocalAttachment attachment) async {
    await _voicePlayer.togglePlay(attachment);
    if (!mounted) return;
    final error = _voicePlayer.state.errorMessage;
    if (error != null) {
      _showMessageError(error);
      return;
    }
    final updated = await widget.attachmentsRepository?.getAttachmentById(
      attachment.id,
    );
    if (mounted && updated != null) {
      setState(() => _attachmentsByMessage[attachment.messageId] = updated);
    }
  }

  Future<void> _downloadAttachment(LocalMessage message) async {
    final service = widget.mediaTransferService;
    if (service == null) return;
    try {
      final attachment = await service.download(
        message.id,
        onProgress: (progress) {
          if (mounted) {
            setState(() => _attachmentProgress[message.id] = progress);
          }
        },
      );
      if (!mounted) return;
      setState(() {
        _attachmentsByMessage[message.id] = attachment;
        _attachmentProgress.remove(message.id);
      });
    } catch (error) {
      if (!mounted) return;
      _attachmentProgress.remove(message.id);
      final current = await widget.attachmentsRepository
          ?.getAttachmentByMessageId(message.id);
      if (current != null) {
        setState(() => _attachmentsByMessage[message.id] = current);
      }
      _showMessageError('File could not be downloaded: $error');
    }
  }

  Future<void> _retryMediaUpload(LocalMessage message) async {
    final service = widget.mediaTransferService;
    if (service == null) return;
    try {
      await service.retryUpload(
        messageId: message.id,
        recipientNumber: widget.conversation.phoneNumber ?? '',
        displayName: widget.conversation.name,
        onProgress: (progress) {
          if (mounted) {
            setState(() => _attachmentProgress[message.id] = progress);
          }
        },
      );
      final updated = await widget.attachmentsRepository
          ?.getAttachmentByMessageId(message.id);
      if (!mounted) return;
      if (updated != null) {
        setState(() => _attachmentsByMessage[message.id] = updated);
      }
      await _loadInitialMessages();
    } catch (error) {
      if (mounted) _showMessageError('File could not be sent: $error');
    } finally {
      if (mounted) setState(() => _attachmentProgress.remove(message.id));
    }
  }

  Future<void> _retryMessage(LocalMessage message) async {
    try {
      final sent = await widget.messageTransport.retryMessage(message.id);
      if (!sent) {
        _showMessageError('Retry queued until the connection returns.');
      }
    } catch (error) {
      _showMessageError('Message could not be retried: $error');
    }
  }

  Future<void> _openSearch() async {
    final selected = await widget.onSearch();
    if (selected == null || !mounted) return;
    try {
      final messages = await widget.messagesRepository.getMessagesAround(
        widget.conversation.id,
        selected.id,
        count: _pageSize,
      );
      if (!mounted) return;
      if (!messages.any((message) => message.id == selected.id)) {
        _showMessageError('That message is no longer available.');
        return;
      }
      _highlightTimer?.cancel();
      setState(() {
        _messages = messages;
        _hasMore = messages.length == _pageSize;
        _paginationError = null;
        _highlightedMessageId = selected.id;
      });
      WidgetsBinding.instance.addPostFrameCallback((_) {
        final targetContext = _messageKeys[selected.id]?.currentContext;
        if (targetContext != null) {
          Scrollable.ensureVisible(
            targetContext,
            duration: const Duration(milliseconds: 280),
            curve: Curves.easeInOut,
            alignment: 0.5,
          );
        }
      });
      _highlightTimer = Timer(const Duration(seconds: 3), () {
        if (mounted) setState(() => _highlightedMessageId = null);
      });
    } catch (error) {
      if (mounted) _showMessageError('Could not open that message: $error');
    }
  }

  void _onComposerChanged(String value) {
    setState(() {});
    unawaited(widget.messageTransport.setTypingIndicator(value.isNotEmpty));
  }

  Future<void> _loadInitialMessages() async {
    setState(() {
      _isLoading = true;
      _error = null;
    });
    try {
      final messages = await widget.messagesRepository.getMessages(
        widget.conversation.id,
        limit: _pageSize,
      );
      final attachments =
          await widget.attachmentsRepository?.getAttachmentsForConversation(
            widget.conversation.id,
          ) ??
          const <LocalAttachment>[];
      await widget.messageTransport.markConversationAsRead(
        widget.conversation.id,
      );
      if (!mounted) return;
      final mergedMessages = <String, LocalMessage>{
        for (final message in messages) message.id: message,
        for (final message in _messages) message.id: message,
      }.values.toList()..sort((a, b) => b.createdAt.compareTo(a.createdAt));
      setState(() {
        _messages = mergedMessages;
        _attachmentsByMessage
          ..clear()
          ..addEntries(
            attachments.map(
              (attachment) => MapEntry(attachment.messageId, attachment),
            ),
          );
        _hasMore = messages.length == _pageSize;
        _isLoading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.toString();
        _isLoading = false;
      });
    }
  }

  void _onScroll() {
    if (!_scrollController.hasClients || _isLoadingMore || !_hasMore) return;
    final position = _scrollController.position;
    if (position.pixels >= position.maxScrollExtent - 80) {
      _loadOlderMessages();
    }
  }

  Future<void> _loadOlderMessages() async {
    if (_isLoadingMore || !_hasMore || _messages.isEmpty) return;
    setState(() {
      _isLoadingMore = true;
      _paginationError = null;
    });
    try {
      final olderMessages = await widget.messagesRepository.getMessages(
        widget.conversation.id,
        limit: _pageSize,
        before: _messages.last.id,
      );
      if (!mounted) return;
      setState(() {
        _messages = [..._messages, ...olderMessages];
        _hasMore = olderMessages.length == _pageSize;
        _isLoadingMore = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _paginationError = error.toString();
        _isLoadingMore = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final conversation = widget.conversation;
    return Scaffold(
      appBar: AppBar(
        titleSpacing: 0,
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(1),
          child: Divider(height: 1, thickness: 1, color: Theme.of(context).dividerColor),
        ),
        actions: [
          if (widget.onVoiceCall != null)
            IconButton(
              tooltip: 'Voice call',
              onPressed: widget.onVoiceCall,
              icon: const Icon(Icons.call_outlined),
            ),
          if (widget.onVideoCall != null)
            IconButton(
              tooltip: 'Video call',
              onPressed: widget.onVideoCall,
              icon: const Icon(Icons.videocam_outlined),
            ),
          if (widget.onOpenSharedMedia != null)
            IconButton(
              tooltip: 'Shared media',
              onPressed: widget.onOpenSharedMedia,
              icon: const Icon(Icons.perm_media_outlined),
            ),
          IconButton(
            tooltip: 'Search in conversation',
            onPressed: _openSearch,
            icon: const Icon(Icons.search_rounded),
          ),
        ],
        title: InkWell(
          borderRadius: BorderRadius.circular(10),
          onTap: widget.onOpenProfile,
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 4, horizontal: 2),
            child: Row(
          children: [
            ConversationAvatar(conversation: conversation),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    conversation.name,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: Theme.of(context).textTheme.titleSmall?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  if (_subtitleText(context) != null)
                    Text(
                      _subtitleText(context)!,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: Theme.of(
                        context,
                      ).textTheme.labelSmall?.copyWith(color: colors.secondary),
                    ),
                ],
              ),
            ),
          ],
        ),
          ),
        ),
      ),
      body: Column(
        children: [
          Expanded(child: _buildMessages(context)),
          _MessageComposer(
            controller: _composerController,
            isSending: _isSending || _isSendingMedia,
            onChanged: _onComposerChanged,
            onSend: _sendText,
            onAttach: widget.mediaTransferService == null
                ? null
                : _showAttachmentPicker,
            voiceRecorder: _voiceRecorder,
            onStartVoiceRecording: widget.mediaTransferService == null
                ? null
                : _startVoiceRecording,
            onPauseResumeVoiceRecording: _togglePauseVoiceRecording,
            onDiscardVoiceRecording: _discardVoiceRecording,
            onSendVoiceRecording: _finalizeAndSendVoice,
            transferProgress: _attachmentProgress['new'],
          ),
        ],
      ),
    );
  }

  String? _subtitleText(BuildContext context) {
    if (_isContactTyping) return 'typing…';
    if (_isContactOnline == true) return 'online';
    if (_isContactOnline == false && _lastSeen != null) {
      return 'last seen ${_formatLastSeen(context, _lastSeen!)}';
    }
    return widget.conversation.phoneNumber;
  }

  Widget _buildMessages(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    if (_isLoading) {
      return Center(child: CircularProgressIndicator(color: colors.primary));
    }
    if (_error != null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(28),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.error_outline, color: colors.error, size: 36),
              const SizedBox(height: 12),
              Text(
                'Could not open conversation',
                style: Theme.of(context).textTheme.titleMedium,
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 8),
              Text(
                _error!,
                style: Theme.of(
                  context,
                ).textTheme.bodySmall?.copyWith(color: colors.secondary),
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 16),
              OutlinedButton.icon(
                onPressed: _loadInitialMessages,
                icon: const Icon(Icons.refresh_rounded),
                label: const Text('Try again'),
              ),
            ],
          ),
        ),
      );
    }
    if (_messages.isEmpty) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(28),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                Icons.chat_bubble_outline_rounded,
                size: 42,
                color: colors.primary,
              ),
              const SizedBox(height: 14),
              Text(
                'No messages yet',
                style: Theme.of(
                  context,
                ).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 6),
              Text(
                'Messages saved on this device will appear here.',
                textAlign: TextAlign.center,
                style: Theme.of(
                  context,
                ).textTheme.bodySmall?.copyWith(color: colors.secondary),
              ),
            ],
          ),
        ),
      );
    }

    final hasTopItem = _hasMore || _isLoadingMore || _paginationError != null;
    return ListView.builder(
      controller: _scrollController,
      reverse: true,
      padding: const EdgeInsets.fromLTRB(14, 14, 14, 16),
      itemCount: _messages.length + (hasTopItem ? 1 : 0),
      itemBuilder: (context, index) {
        if (index == _messages.length) {
          if (_isLoadingMore) {
            return Padding(
              padding: const EdgeInsets.all(14),
              child: Center(
                child: SizedBox(
                  width: 20,
                  height: 20,
                  child: CircularProgressIndicator(
                    strokeWidth: 2,
                    color: colors.primary,
                  ),
                ),
              ),
            );
          }
          if (_paginationError != null) {
            return Center(
              child: TextButton.icon(
                onPressed: _loadOlderMessages,
                icon: const Icon(Icons.refresh_rounded),
                label: const Text('Could not load older messages. Retry'),
              ),
            );
          }
          return const SizedBox(height: 12);
        }

        final message = _messages[index];
        final olderMessage = index + 1 < _messages.length
            ? _messages[index + 1]
            : null;
        final dateLabel =
            olderMessage == null ||
                _dayKey(olderMessage.createdAt) != _dayKey(message.createdAt)
            ? _dateLabel(message.createdAt)
            : null;
        return _MessageBubble(
          key: _messageKeys.putIfAbsent(message.id, GlobalKey.new),
          message: message,
          dateLabel: dateLabel,
          highlighted: message.id == _highlightedMessageId,
          onMessageInfo: () => widget.onMessageInfo(message),
          onForward: widget.onForwardMessage == null
              ? null
              : () => widget.onForwardMessage!(message),
          onOpenAttachment: widget.onOpenAttachment,
          onRetry: message.status == 'failed'
              ? () {
                  if (message.type == 'image' ||
                      message.type == 'document' ||
                      message.type == 'voice') {
                    unawaited(_retryMediaUpload(message));
                  } else {
                    unawaited(_retryMessage(message));
                  }
                }
              : null,
          attachment: _attachmentsByMessage[message.id],
          transferProgress: _attachmentProgress[message.id],
          onDownloadAttachment: () => _downloadAttachment(message),
          voicePlayer: _voicePlayer,
          onToggleVoicePlay: _toggleVoicePlayback,
          onRetryVoiceUpload: () => unawaited(_retryMediaUpload(message)),
        );
      },
    );
  }
}

class _MessageBubble extends StatelessWidget {
  const _MessageBubble({
    required this.message,
    required this.dateLabel,
    required this.highlighted,
    required this.onMessageInfo,
    required this.attachment,
    required this.transferProgress,
    required this.onDownloadAttachment,
    required this.voicePlayer,
    required this.onToggleVoicePlay,
    required this.onRetryVoiceUpload,
    this.onForward,
    this.onOpenAttachment,
    this.onRetry,
    super.key,
  });

  final LocalMessage message;
  final String? dateLabel;
  final bool highlighted;
  final VoidCallback onMessageInfo;
  final LocalAttachment? attachment;
  final double? transferProgress;
  final VoidCallback? onDownloadAttachment;
  final VoicePlayerService voicePlayer;
  final ValueChanged<LocalAttachment> onToggleVoicePlay;
  final VoidCallback onRetryVoiceUpload;
  final VoidCallback? onForward;
  final ValueChanged<LocalAttachment>? onOpenAttachment;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final border = theme.dividerColor;
    final isMine = message.senderNumber == 'me';
    final isFailed = message.status == 'failed';
    final isDark = theme.brightness == Brightness.dark;
    final bubbleColor = isMine
        ? (isFailed
              ? (isDark ? const Color(0xFF381818) : const Color(0xFFFEE2E2))
              : colors.primary)
        : colors.surface;
    final textColor = isMine
        ? (isFailed ? colors.error : Colors.white)
        : colors.onSurface;

    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Column(
        children: [
          if (dateLabel != null)
            Padding(
              padding: const EdgeInsets.only(top: 12, bottom: 14),
              child: Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 12,
                  vertical: 6,
                ),
                decoration: BoxDecoration(
                  color: colors.surface,
                  border: Border.all(color: Theme.of(context).dividerColor),
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Text(
                  dateLabel!,
                  style: Theme.of(
                    context,
                  ).textTheme.labelSmall?.copyWith(color: colors.secondary),
                ),
              ),
            ),
          GestureDetector(
            onLongPress: onForward,
            child: Align(
              alignment: isMine ? Alignment.centerRight : Alignment.centerLeft,
              child: ConstrainedBox(
                constraints: BoxConstraints(
                  maxWidth: MediaQuery.sizeOf(context).width * 0.78,
                ),
                child: Container(
                  constraints: const BoxConstraints(minWidth: 78),
                  padding: const EdgeInsets.fromLTRB(12, 7, 12, 6),
                  decoration: BoxDecoration(
                    color: highlighted
                        ? Color.alphaBlend(
                            colors.tertiary.withValues(alpha: 0.24),
                            bubbleColor,
                          )
                        : bubbleColor,
                    border: isMine
                        ? (isFailed || highlighted
                              ? Border.all(
                                  color: isFailed ? colors.error : colors.primary,
                                  width: 1.5,
                                )
                              : null)
                        : Border.all(
                            color: highlighted ? colors.primary : border,
                            width: highlighted ? 1.5 : 1,
                          ),
                    boxShadow: [
                      BoxShadow(
                        color: Colors.black.withValues(alpha: isMine ? 0.08 : 0.05),
                        blurRadius: isMine ? 3 : 2,
                        offset: const Offset(0, 1),
                      ),
                    ],
                    borderRadius: BorderRadius.only(
                      topLeft: const Radius.circular(18),
                      topRight: const Radius.circular(18),
                      bottomLeft: Radius.circular(isMine ? 18 : 4),
                      bottomRight: Radius.circular(isMine ? 4 : 18),
                    ),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      if (message.isForwarded)
                        Align(
                          alignment: Alignment.centerLeft,
                          child: Padding(
                            padding: const EdgeInsets.only(bottom: 5),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(
                                  Icons.forward_rounded,
                                  size: 14,
                                  color: textColor.withValues(alpha: 0.72),
                                ),
                                const SizedBox(width: 4),
                                Text(
                                  'Forwarded',
                                  style: Theme.of(context).textTheme.labelSmall
                                      ?.copyWith(
                                        color: textColor.withValues(
                                          alpha: 0.72,
                                        ),
                                        fontStyle: FontStyle.italic,
                                      ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      if (message.body.isNotEmpty)
                        Align(
                          alignment: Alignment.centerLeft,
                          child: Text(
                            message.body,
                            style: Theme.of(context).textTheme.bodyMedium
                                ?.copyWith(color: textColor, height: 1.35),
                          ),
                        ),
                      if (attachment != null && attachment!.kind == 'voice')
                        ListenableBuilder(
                          listenable: voicePlayer,
                          builder: (context, _) => VoiceMessageBubble(
                            attachment: attachment!,
                            playerState: voicePlayer.state,
                            isOutgoing: isMine,
                            transferProgress: transferProgress,
                            onTogglePlay: () => onToggleVoicePlay(attachment!),
                            onSeekRatio: (ratio) =>
                                unawaited(voicePlayer.seekToRatio(ratio)),
                            onCycleSpeed: () =>
                                unawaited(voicePlayer.cycleSpeed()),
                            onDownload: onDownloadAttachment,
                            onRetryUpload: onRetryVoiceUpload,
                          ),
                        )
                      else if (message.type == 'image' ||
                          message.type == 'document' ||
                          message.type == 'voice' ||
                          message.type == 'media')
                        _MediaAttachmentCard(
                          attachment: attachment,
                          fallbackLabel: _displayBody(message),
                          transferProgress: transferProgress,
                          onDownload: onDownloadAttachment,
                          onOpen: attachment != null &&
                                  attachment!.localPath != null &&
                                  onOpenAttachment != null
                              ? () => onOpenAttachment!(attachment!)
                              : null,
                        ),
                      if (message.type == 'text' && message.body.isEmpty)
                        const Align(
                          alignment: Alignment.centerLeft,
                          child: Text('Empty message'),
                        ),
                      LinkPreviewCard(previewJson: message.linkPreviewJson),
                      const SizedBox(height: 3),
                      Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            _timeLabel(message.createdAt),
                            style: Theme.of(context).textTheme.labelSmall
                                ?.copyWith(
                                  color: textColor.withValues(alpha: 0.7),
                                  fontSize: 10,
                                ),
                          ),
                          if (isMine) ...[
                            const SizedBox(width: 4),
                            IconButton(
                              tooltip: 'Message info',
                              onPressed: onMessageInfo,
                              icon: _MessageStatusIcon(
                                status: message.status,
                                onAccent: isMine,
                              ),
                              constraints: const BoxConstraints(
                                minWidth: 22,
                                minHeight: 22,
                              ),
                              padding: EdgeInsets.zero,
                              visualDensity: VisualDensity.compact,
                            ),
                          ],
                        ],
                      ),
                      if (message.status == 'failed' && onRetry != null)
                        TextButton(
                          onPressed: onRetry,
                          style: TextButton.styleFrom(
                            minimumSize: Size.zero,
                            padding: const EdgeInsets.only(top: 4),
                            tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                          ),
                          child: Text(
                            message.type == 'image' ||
                                    message.type == 'document' ||
                                    message.type == 'voice'
                                ? 'Retry upload'
                                : 'Retry',
                          ),
                        ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _MediaAttachmentCard extends StatelessWidget {
  const _MediaAttachmentCard({
    required this.attachment,
    required this.fallbackLabel,
    required this.transferProgress,
    required this.onDownload,
    this.onOpen,
  });

  final LocalAttachment? attachment;
  final String fallbackLabel;
  final double? transferProgress;
  final VoidCallback? onDownload;
  final VoidCallback? onOpen;

  @override
  Widget build(BuildContext context) {
    final item = attachment;
    if (item == null) {
      return Align(alignment: Alignment.centerLeft, child: Text(fallbackLabel));
    }

    final colors = Theme.of(context).colorScheme;
    final isImage = item.kind == 'image';
    Widget preview = const SizedBox.shrink();
    if (isImage && item.localPath != null) {
      preview = ClipRRect(
        borderRadius: BorderRadius.circular(10),
        child: Image.file(
          File(item.localPath!),
          width: 220,
          height: 180,
          fit: BoxFit.cover,
          cacheWidth: 660,
          errorBuilder: (context, error, stackTrace) => const SizedBox(
            width: 220,
            height: 84,
            child: Center(child: Icon(Icons.broken_image_outlined)),
          ),
        ),
      );
    } else if (isImage && item.thumbBase64 != null) {
      try {
        final encoded = item.thumbBase64!.split(',').last;
        preview = ClipRRect(
          borderRadius: BorderRadius.circular(10),
          child: Image.memory(
            base64Decode(encoded),
            width: 220,
            height: 180,
            fit: BoxFit.cover,
            cacheWidth: 660,
          ),
        );
      } on FormatException {
        preview = const SizedBox.shrink();
      }
    }

    return GestureDetector(
      onTap: onOpen,
      child: Container(
        constraints: const BoxConstraints(maxWidth: 240),
        margin: const EdgeInsets.only(top: 6),
        padding: const EdgeInsets.all(8),
        decoration: BoxDecoration(
          color: colors.surface.withValues(alpha: 0.62),
          borderRadius: BorderRadius.circular(12),
        ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (preview is! SizedBox) preview,
          if (!isImage || item.localPath == null) ...[
            if (preview is! SizedBox) const SizedBox(height: 6),
            Row(
              children: [
                Icon(
                  isImage ? Icons.image_outlined : Icons.description_outlined,
                  size: 20,
                  color: colors.primary,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    item.fileName,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                ),
              ],
            ),
          ],
          if (transferProgress != null) ...[
            const SizedBox(height: 8),
            LinearProgressIndicator(value: transferProgress),
          ] else if (item.status == 'downloading' ||
              item.status == 'uploading') ...[
            const SizedBox(height: 8),
            LinearProgressIndicator(
              value: item.progress > 0 ? item.progress : null,
            ),
          ] else if (item.status == 'remote') ...[
            Align(
              alignment: Alignment.centerRight,
              child: TextButton.icon(
                onPressed: onDownload,
                icon: const Icon(Icons.download_rounded, size: 18),
                label: Text(isImage ? 'Download photo' : 'Download file'),
              ),
            ),
          ] else if (item.status == 'upload_failed') ...[
            Text(
              item.errorReason ?? 'Upload failed. Retry to send this file.',
              style: Theme.of(
                context,
              ).textTheme.labelSmall?.copyWith(color: colors.error),
            ),
          ] else if (item.status == 'expired') ...[
            Text(
              'This file is no longer available.',
              style: Theme.of(context).textTheme.labelSmall,
            ),
          ],
        ],
      ),
      ),
    );
  }
}

class _MessageStatusIcon extends StatelessWidget {
  const _MessageStatusIcon({required this.status, this.onAccent = false});

  final String status;
  final bool onAccent;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final baseColor = onAccent
        ? Colors.white.withValues(alpha: 0.85)
        : colors.secondary;
    final (icon, color) = switch (status) {
      'pending' => (Icons.schedule_rounded, baseColor),
      'sent' => (Icons.check_rounded, baseColor),
      'delivered' => (Icons.done_all_rounded, baseColor),
      'read' => (
        Icons.done_all_rounded,
        onAccent ? const Color(0xFF38BDF8) : colors.primary,
      ),
      'failed' => (
        Icons.error_outline_rounded,
        onAccent ? Colors.white : colors.error,
      ),
      _ => (Icons.help_outline_rounded, baseColor),
    };
    return Icon(icon, size: 14, color: color);
  }
}

class _MessageComposer extends StatelessWidget {
  const _MessageComposer({
    required this.controller,
    required this.isSending,
    required this.onChanged,
    required this.onSend,
    required this.voiceRecorder,
    this.onAttach,
    this.onStartVoiceRecording,
    this.onPauseResumeVoiceRecording,
    this.onDiscardVoiceRecording,
    this.onSendVoiceRecording,
    this.transferProgress,
  });

  final TextEditingController controller;
  final bool isSending;
  final ValueChanged<String> onChanged;
  final VoidCallback onSend;
  final VoiceRecorderService voiceRecorder;
  final VoidCallback? onAttach;
  final VoidCallback? onStartVoiceRecording;
  final VoidCallback? onPauseResumeVoiceRecording;
  final VoidCallback? onDiscardVoiceRecording;
  final VoidCallback? onSendVoiceRecording;
  final double? transferProgress;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return ListenableBuilder(
      listenable: voiceRecorder,
      builder: (context, _) {
        final recorderProgress = voiceRecorder.progress;
        final isRecordingActive =
            recorderProgress.state != VoiceRecorderState.idle;
        return Container(
          padding: const EdgeInsets.fromLTRB(12, 8, 8, 8),
          decoration: BoxDecoration(
            color: colors.surface,
            border: Border(
              top: BorderSide(color: Theme.of(context).dividerColor),
            ),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (transferProgress != null)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: LinearProgressIndicator(value: transferProgress),
                ),
              if (isRecordingActive)
                _VoiceRecordingBar(
                  progress: recorderProgress,
                  onDiscard: onDiscardVoiceRecording,
                  onTogglePause: onPauseResumeVoiceRecording,
                  onSend: onSendVoiceRecording,
                )
              else
                Row(
                  children: [
                    if (onAttach != null)
                      IconButton(
                        tooltip: 'Attach a photo or document',
                        onPressed: isSending ? null : onAttach,
                        icon: const Icon(Icons.add_circle_outline_rounded),
                      ),
                    Expanded(
                      child: TextField(
                        key: const ValueKey('conversation.composer'),
                        controller: controller,
                        enabled: !isSending,
                        onChanged: onChanged,
                        onSubmitted: (_) => onSend(),
                        textInputAction: TextInputAction.send,
                        minLines: 1,
                        maxLines: 4,
                        decoration: InputDecoration(
                          hintText: 'Message',
                          filled: true,
                          fillColor: colors.surfaceContainerHighest,
                          contentPadding: const EdgeInsets.symmetric(
                            horizontal: 14,
                            vertical: 10,
                          ),
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(22),
                            borderSide: BorderSide.none,
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(width: 4),
                    ValueListenableBuilder<TextEditingValue>(
                      valueListenable: controller,
                      builder: (context, value, child) {
                        final hasText = value.text.trim().isNotEmpty;
                        if (!hasText && onStartVoiceRecording != null) {
                          return IconButton(
                            key: const ValueKey('conversation.mic'),
                            tooltip: 'Voice message',
                            onPressed: isSending ? null : onStartVoiceRecording,
                            icon: Icon(
                              Icons.mic_rounded,
                              color: isSending
                                  ? colors.secondary
                                  : colors.primary,
                            ),
                          );
                        }
                        return IconButton(
                          tooltip: 'Send message',
                          onPressed: isSending || !hasText ? null : onSend,
                          icon: isSending
                              ? const SizedBox(
                                  width: 18,
                                  height: 18,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                  ),
                                )
                              : const Icon(Icons.send_rounded),
                        );
                      },
                    ),
                  ],
                ),
            ],
          ),
        );
      },
    );
  }
}

class _VoiceRecordingBar extends StatelessWidget {
  const _VoiceRecordingBar({
    required this.progress,
    this.onDiscard,
    this.onTogglePause,
    this.onSend,
  });

  final VoiceRecorderProgress progress;
  final VoidCallback? onDiscard;
  final VoidCallback? onTogglePause;
  final VoidCallback? onSend;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final isPaused = progress.state == VoiceRecorderState.paused;
    final timerText = progress.isNearCap
        ? '0:${progress.remainingSeconds.toString().padLeft(2, '0')}'
        : formatAudioDurationMs(progress.durationMs);

    return Container(
      key: const ValueKey('conversation.recording_bar'),
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: colors.surfaceContainerHighest,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: Theme.of(context).dividerColor),
      ),
      child: Row(
        children: [
          Container(
            width: 10,
            height: 10,
            decoration: BoxDecoration(
              color: isPaused ? Colors.amber : colors.error,
              shape: BoxShape.circle,
            ),
          ),
          const SizedBox(width: 8),
          Text(
            timerText,
            style: Theme.of(context).textTheme.bodyMedium?.copyWith(
              fontWeight: FontWeight.w600,
              color: progress.isNearCap ? colors.error : colors.onSurface,
              fontFeatures: const [FontFeature.tabularFigures()],
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: SizedBox(
              height: 24,
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                children: List.generate(12, (index) {
                  final factor = ((index * 37) % 10) / 10;
                  final barHeight = isPaused
                      ? 4.0
                      : ((progress.currentMetering / 255) *
                                24 *
                                (0.5 + factor * 0.5))
                            .clamp(4.0, 24.0);
                  return Container(
                    width: 3,
                    height: barHeight,
                    decoration: BoxDecoration(
                      color: colors.primary,
                      borderRadius: BorderRadius.circular(2),
                    ),
                  );
                }),
              ),
            ),
          ),
          IconButton(
            tooltip: 'Discard recording',
            onPressed: onDiscard,
            icon: Icon(Icons.delete_outline_rounded, color: colors.error),
          ),
          IconButton(
            tooltip: isPaused ? 'Resume recording' : 'Pause recording',
            onPressed: onTogglePause,
            icon: Icon(
              isPaused
                  ? Icons.mic_none_rounded
                  : Icons.pause_circle_outline_rounded,
            ),
          ),
          Tooltip(
            message: 'Send voice message',
            child: FilledButton(
              onPressed: onSend,
              style: FilledButton.styleFrom(
                shape: const CircleBorder(),
                padding: const EdgeInsets.all(10),
                minimumSize: const Size(36, 36),
              ),
              child: const Icon(Icons.arrow_upward_rounded, size: 18),
            ),
          ),
        ],
      ),
    );
  }
}

LocalMessage _copyWithStatus(LocalMessage message, String status) {
  return LocalMessage(
    id: message.id,
    conversationId: message.conversationId,
    senderNumber: message.senderNumber,
    type: message.type,
    body: message.body,
    createdAt: message.createdAt,
    status: status,
    sentAt: message.sentAt,
    deliveredAt: message.deliveredAt,
    readAt: message.readAt,
    isForwarded: message.isForwarded,
    linkPreviewJson: message.linkPreviewJson,
  );
}

String _displayBody(LocalMessage message) {
  switch (message.type) {
    case 'image':
      return 'Photo attachment';
    case 'document':
      return 'Document attachment';
    case 'voice':
      return 'Voice message';
    case 'media':
      return 'Media attachment';
    case 'call':
      return message.body.isEmpty ? 'Call' : message.body;
    default:
      return message.body;
  }
}

String _mimeForName(String fileName, {bool image = false}) {
  final extension = fileName.split('.').last.toLowerCase();
  return switch (extension) {
    'jpg' || 'jpeg' => 'image/jpeg',
    'png' => 'image/png',
    'webp' => 'image/webp',
    'gif' => 'image/gif',
    'heic' => 'image/heic',
    'pdf' => 'application/pdf',
    'txt' => 'text/plain',
    'doc' => 'application/msword',
    'docx' =>
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'xls' => 'application/vnd.ms-excel',
    'xlsx' =>
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'ppt' => 'application/vnd.ms-powerpoint',
    'pptx' =>
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    _ => image ? 'image/jpeg' : 'application/octet-stream',
  };
}

DateTime? _dateTime(String value) => DateTime.tryParse(value)?.toLocal();

String _timeLabel(String value) {
  final date = _dateTime(value);
  if (date == null) return '';
  final hour = date.hour % 12 == 0 ? 12 : date.hour % 12;
  final minute = date.minute.toString().padLeft(2, '0');
  final suffix = date.hour < 12 ? 'AM' : 'PM';
  return '$hour:$minute $suffix';
}

String _dayKey(String value) {
  final date = _dateTime(value);
  if (date == null) return value;
  return '${date.year}-${date.month}-${date.day}';
}

String _dateLabel(String value) {
  final date = _dateTime(value);
  if (date == null) return 'Older';
  final now = DateTime.now();
  if (date.year == now.year && date.month == now.month && date.day == now.day) {
    return 'Today';
  }
  final yesterday = DateTime(now.year, now.month, now.day - 1);
  if (date.year == yesterday.year &&
      date.month == yesterday.month &&
      date.day == yesterday.day) {
    return 'Yesterday';
  }
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  final yearSuffix = date.year == now.year ? '' : ', ${date.year}';
  return '${months[date.month - 1]} ${date.day}$yearSuffix';
}

String _formatLastSeen(BuildContext context, String value) {
  final date = _dateTime(value);
  if (date == null) return 'recently';
  final localizations = MaterialLocalizations.of(context);
  final time = localizations.formatTimeOfDay(TimeOfDay.fromDateTime(date));
  final now = DateTime.now();
  if (date.year == now.year && date.month == now.month && date.day == now.day) {
    return 'today at $time';
  }
  final yesterday = DateTime(now.year, now.month, now.day - 1);
  if (date.year == yesterday.year &&
      date.month == yesterday.month &&
      date.day == yesterday.day) {
    return 'yesterday at $time';
  }
  return '${localizations.formatMediumDate(date)} at $time';
}
