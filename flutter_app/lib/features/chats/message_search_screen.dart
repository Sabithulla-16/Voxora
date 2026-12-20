import 'dart:async';

import 'package:flutter/material.dart';

import 'conversations_repository.dart';
import 'messages_repository.dart';

class MessageSearchScreen extends StatefulWidget {
  const MessageSearchScreen({
    required this.conversation,
    required this.repository,
    required this.onResultSelected,
    super.key,
  });

  final ConversationSummary conversation;
  final MessagesRepository repository;
  final ValueChanged<LocalMessage> onResultSelected;

  @override
  State<MessageSearchScreen> createState() => _MessageSearchScreenState();
}

class _MessageSearchScreenState extends State<MessageSearchScreen> {
  static const _pageSize = 25;

  final _queryController = TextEditingController();
  final _scrollController = ScrollController();
  Timer? _debounce;
  List<LocalMessage> _results = const [];
  String _query = '';
  String? _error;
  int _requestId = 0;
  bool _isLoading = false;
  bool _isLoadingMore = false;
  bool _hasMore = false;

  @override
  void initState() {
    super.initState();
    _scrollController.addListener(_onScroll);
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _queryController.dispose();
    _scrollController
      ..removeListener(_onScroll)
      ..dispose();
    super.dispose();
  }

  void _onQueryChanged(String query) {
    _debounce?.cancel();
    final requestId = ++_requestId;
    setState(() {
      _query = query.trim();
      _error = null;
      _isLoading = _query.isNotEmpty;
      _isLoadingMore = false;
      _hasMore = false;
      _results = const [];
    });
    if (_query.isEmpty) {
      setState(() => _isLoading = false);
      return;
    }
    _debounce = Timer(
      const Duration(milliseconds: 300),
      () => _search(_query, requestId),
    );
  }

  Future<void> _search(String query, int requestId) async {
    try {
      final results = await widget.repository.searchMessages(
        widget.conversation.id,
        query,
        limit: _pageSize,
      );
      if (!mounted || requestId != _requestId) return;
      setState(() {
        _results = results;
        _hasMore = results.length == _pageSize;
        _isLoading = false;
      });
    } catch (error) {
      if (!mounted || requestId != _requestId) return;
      setState(() {
        _error = error.toString();
        _isLoading = false;
      });
    }
  }

  void _onScroll() {
    if (!_scrollController.hasClients ||
        _isLoadingMore ||
        !_hasMore ||
        _results.isEmpty) {
      return;
    }
    if (_scrollController.position.extentAfter < 160) {
      _loadMore();
    }
  }

  Future<void> _loadMore() async {
    if (_isLoadingMore || !_hasMore || _results.isEmpty) return;
    final requestId = _requestId;
    setState(() {
      _isLoadingMore = true;
      _error = null;
    });
    try {
      final nextPage = await widget.repository.searchMessages(
        widget.conversation.id,
        _query,
        limit: _pageSize,
        before: _results.last.id,
      );
      if (!mounted || requestId != _requestId) return;
      setState(() {
        _results = [..._results, ...nextPage];
        _hasMore = nextPage.length == _pageSize;
        _isLoadingMore = false;
      });
    } catch (error) {
      if (!mounted || requestId != _requestId) return;
      setState(() {
        _error = error.toString();
        _isLoadingMore = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: AppBar(
        titleSpacing: 0,
        title: TextField(
          controller: _queryController,
          autofocus: true,
          textInputAction: TextInputAction.search,
          onChanged: _onQueryChanged,
          decoration: InputDecoration(
            hintText: 'Search messages',
            border: InputBorder.none,
            suffixIcon: _queryController.text.isEmpty
                ? null
                : IconButton(
                    tooltip: 'Clear search',
                    onPressed: () {
                      _queryController.clear();
                      _onQueryChanged('');
                    },
                    icon: const Icon(Icons.close_rounded),
                  ),
          ),
        ),
      ),
      body: _buildBody(context, colors),
    );
  }

  Widget _buildBody(BuildContext context, ColorScheme colors) {
    if (_isLoading && _results.isEmpty) {
      return Center(child: CircularProgressIndicator(color: colors.primary));
    }
    if (_error != null && _results.isEmpty) {
      return _SearchMessage(
        icon: Icons.error_outline_rounded,
        title: 'Search could not be completed',
        subtitle: _error!,
      );
    }
    if (_query.isEmpty) {
      return const _SearchMessage(
        icon: Icons.search_rounded,
        title: 'Search this conversation',
        subtitle: 'Find words or phrases in your messages.',
      );
    }
    if (!_isLoading && _results.isEmpty) {
      return const _SearchMessage(
        icon: Icons.search_off_rounded,
        title: 'No matching messages',
        subtitle: 'Try a different word or phrase.',
      );
    }

    return ListView.builder(
      controller: _scrollController,
      itemCount: _results.length + (_isLoadingMore || _error != null ? 1 : 0),
      itemBuilder: (context, index) {
        if (index == _results.length) {
          if (_isLoadingMore) {
            return const Padding(
              padding: EdgeInsets.all(20),
              child: Center(child: CircularProgressIndicator()),
            );
          }
          return Center(
            child: TextButton.icon(
              onPressed: _loadMore,
              icon: const Icon(Icons.refresh_rounded),
              label: const Text('Could not load more results. Retry'),
            ),
          );
        }
        final message = _results[index];
        return ListTile(
          leading: Icon(
            message.senderNumber == 'me'
                ? Icons.north_east_rounded
                : Icons.south_west_rounded,
            color: colors.secondary,
          ),
          title: _HighlightedMessageBody(
            body: message.body,
            query: _query,
            color: colors.primary,
          ),
          subtitle: Text(
            _formatMessageTime(context, message.createdAt),
            style: TextStyle(color: colors.secondary),
          ),
          onTap: () => widget.onResultSelected(message),
        );
      },
    );
  }
}

class _HighlightedMessageBody extends StatelessWidget {
  const _HighlightedMessageBody({
    required this.body,
    required this.query,
    required this.color,
  });

  final String body;
  final String query;
  final Color color;

  @override
  Widget build(BuildContext context) {
    final lowerBody = body.toLowerCase();
    final lowerQuery = query.toLowerCase();
    if (lowerQuery.isEmpty) return Text(body, maxLines: 2);

    final spans = <TextSpan>[];
    var cursor = 0;
    while (cursor < body.length) {
      final match = lowerBody.indexOf(lowerQuery, cursor);
      if (match < 0) {
        spans.add(TextSpan(text: body.substring(cursor)));
        break;
      }
      if (match > cursor) {
        spans.add(TextSpan(text: body.substring(cursor, match)));
      }
      final matchEnd = match + query.length;
      spans.add(
        TextSpan(
          text: body.substring(match, matchEnd),
          style: TextStyle(
            color: color,
            fontWeight: FontWeight.w700,
            backgroundColor: color.withValues(alpha: 0.12),
          ),
        ),
      );
      cursor = matchEnd;
    }
    return Text.rich(
      TextSpan(children: spans),
      maxLines: 2,
      overflow: TextOverflow.ellipsis,
    );
  }
}

class _SearchMessage extends StatelessWidget {
  const _SearchMessage({
    required this.icon,
    required this.title,
    required this.subtitle,
  });

  final IconData icon;
  final String title;
  final String subtitle;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(28),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 40, color: colors.primary),
            const SizedBox(height: 12),
            Text(
              title,
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 6),
            Text(
              subtitle,
              textAlign: TextAlign.center,
              style: TextStyle(color: colors.secondary),
            ),
          ],
        ),
      ),
    );
  }
}

String _formatMessageTime(BuildContext context, String value) {
  final date = DateTime.tryParse(value)?.toLocal();
  if (date == null) return value;
  final localizations = MaterialLocalizations.of(context);
  return '${localizations.formatMediumDate(date)} · '
      '${localizations.formatTimeOfDay(TimeOfDay.fromDateTime(date))}';
}
