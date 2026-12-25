import 'dart:async';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import '../api/api_client.dart';
import '../models.dart';
import '../utils.dart';

/// A private conversation. Open either with an existing [conversationId], or with a [listingId]
/// to start a new conversation (created when the first message is sent).
class ChatPage extends StatefulWidget {
  const ChatPage({super.key, this.conversationId, this.listingId, required this.listingTitle});
  final String? conversationId, listingId;
  final String listingTitle;
  @override
  State<ChatPage> createState() => _ChatPageState();
}

class _ChatPageState extends State<ChatPage> {
  final _input = TextEditingController();
  final _scroll = ScrollController();
  List<ChatMessage> _messages = [];
  String? _cid, _otherName, _error;
  bool _blocked = false, _loading = true, _sending = false;
  Timer? _poll;

  @override
  void initState() {
    super.initState();
    _cid = widget.conversationId;
    _load();
    _poll = Timer.periodic(const Duration(seconds: 8), (_) => _load(quiet: true));
  }

  @override
  void dispose() {
    _poll?.cancel();
    _input.dispose();
    _scroll.dispose();
    super.dispose();
  }

  Future<void> _load({bool quiet = false}) async {
    try {
      if (_cid == null) {
        // Continues the earlier conversation about this item, if there is one.
        if (!quiet) _cid = (await context.read<ApiClient>().get('/listings/${widget.listingId}/conversations'))['conversationId'];
        if (!mounted) return;
        if (_cid == null) return setState(() { _loading = false; _error = null; });
      }
      final j = await context.read<ApiClient>().get('/conversations/$_cid/messages');
      if (!mounted) return;
      final msgs = (j['items'] as List).map((e) => ChatMessage.fromJson(e)).toList();
      final grew = msgs.length != _messages.length;
      setState(() { _messages = msgs; _otherName = j['otherName']; _blocked = j['blocked'] == true; _loading = false; _error = null; });
      if (grew) WidgetsBinding.instance.addPostFrameCallback((_) { if (_scroll.hasClients) _scroll.jumpTo(_scroll.position.maxScrollExtent); });
    } catch (e) {
      if (mounted && !quiet) setState(() { _error = errorText(e); _loading = false; });
    }
  }

  Future<void> _send() async {
    final text = _input.text.trim();
    if (text.isEmpty || _sending) return;
    setState(() => _sending = true);
    try {
      final api = context.read<ApiClient>();
      if (_cid == null) {
        final j = await api.post('/listings/${widget.listingId}/conversations', {'body': text});
        _cid = j['conversationId'];
      } else {
        await api.post('/conversations/$_cid/messages', {'body': text});
      }
      _input.clear();
      await _load();
    } catch (e) {
      if (mounted) showSnack(context, errorText(e));
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Future<void> _menu(String v) async {
    final api = context.read<ApiClient>();
    try {
      if (v == 'block') {
        await api.post('/conversations/$_cid/block');
        if (mounted) showSnack(context, 'User blocked.');
      } else if (v == 'unblock') {
        await api.delete('/conversations/$_cid/block');
        if (mounted) showSnack(context, 'User unblocked.');
      } else if (v == 'report') {
        final c = TextEditingController();
        final reason = await showDialog<String>(
          context: context,
          builder: (ctx) => AlertDialog(
            title: const Text('Report this user'),
            content: TextField(controller: c, maxLines: 3, maxLength: 500, decoration: const InputDecoration(hintText: 'What happened?')),
            actions: [
              TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
              TextButton(onPressed: () => Navigator.pop(ctx, c.text.trim()), child: const Text('Send report')),
            ],
          ),
        );
        if (reason == null || reason.length < 3) return;
        await api.post('/conversations/$_cid/report', {'reason': reason});
        if (mounted) showSnack(context, 'Thanks, we will review it.');
      }
      await _load();
    } catch (e) {
      if (mounted) showSnack(context, errorText(e));
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return Scaffold(
      appBar: AppBar(
        title: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(_otherName ?? 'Private message', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: Colors.white)),
          Text(widget.listingTitle, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w400, color: Colors.white), maxLines: 1, overflow: TextOverflow.ellipsis),
        ]),
        actions: [
          if (_cid != null)
            PopupMenuButton<String>(
              onSelected: _menu,
              itemBuilder: (_) => [
                PopupMenuItem(value: _blocked ? 'unblock' : 'block', child: Text(_blocked ? 'Unblock user' : 'Block user')),
                const PopupMenuItem(value: 'report', child: Text('Report user')),
              ],
            ),
        ],
      ),
      body: Column(children: [
        Expanded(
          child: _loading
              ? const Center(child: CircularProgressIndicator())
              : _error != null
                  ? Center(child: Text(_error!))
                  : _messages.isEmpty
                      ? const Center(child: Padding(padding: EdgeInsets.all(24), child: Text('Say hello. Describe the item so the owner can confirm it is theirs.', textAlign: TextAlign.center)))
                      : ListView.builder(
                          controller: _scroll,
                          padding: const EdgeInsets.all(12),
                          itemCount: _messages.length,
                          itemBuilder: (_, i) => _bubble(_messages[i], t),
                        ),
        ),
        if (_blocked)
          Padding(padding: const EdgeInsets.all(12), child: Text('You blocked this user. Unblock them from the menu to chat again.', style: t.textTheme.bodySmall))
        else
          SafeArea(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 4, 8, 8),
              child: Row(children: [
                Expanded(
                  child: TextField(
                    controller: _input,
                    minLines: 1,
                    maxLines: 4,
                    maxLength: 1000,
                    buildCounter: (_, {required currentLength, required isFocused, maxLength}) => null,
                    textCapitalization: TextCapitalization.sentences,
                    decoration: const InputDecoration(hintText: 'Write a message'),
                  ),
                ),
                const SizedBox(width: 4),
                IconButton.filled(onPressed: _sending ? null : _send, icon: const Icon(Icons.send)),
              ]),
            ),
          ),
      ]),
    );
  }

  Widget _bubble(ChatMessage m, ThemeData t) {
    return Align(
      alignment: m.mine ? Alignment.centerRight : Alignment.centerLeft,
      child: Container(
        margin: const EdgeInsets.symmetric(vertical: 3),
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * 0.78),
        decoration: BoxDecoration(
          color: m.mine ? t.colorScheme.primary : t.colorScheme.surfaceContainerHighest,
          borderRadius: BorderRadius.circular(14),
        ),
        child: Text(m.body, style: TextStyle(color: m.mine ? t.colorScheme.onPrimary : t.colorScheme.onSurface)),
      ),
    );
  }
}
