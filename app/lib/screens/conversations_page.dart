import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import '../api/api_client.dart';
import '../models.dart';
import '../utils.dart';
import 'chat_page.dart';

class ConversationsPage extends StatefulWidget {
  const ConversationsPage({super.key});
  @override
  State<ConversationsPage> createState() => _ConversationsPageState();
}

class _ConversationsPageState extends State<ConversationsPage> {
  List<ConversationSummary>? _items;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final j = await context.read<ApiClient>().get('/conversations');
      if (mounted) setState(() { _items = (j['items'] as List).map((e) => ConversationSummary.fromJson(e)).toList(); _error = null; });
    } catch (e) {
      if (mounted) setState(() => _error = errorText(e));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Messages')),
      body: RefreshIndicator(
        onRefresh: _load,
        child: _items == null
            ? Center(child: _error == null ? const CircularProgressIndicator() : Text(_error!))
            : _items!.isEmpty
                ? ListView(children: const [SizedBox(height: 120), Center(child: Text('No private messages yet.'))])
                : ListView.separated(
                    itemCount: _items!.length,
                    separatorBuilder: (_, _) => const Divider(height: 1),
                    itemBuilder: (_, i) {
                      final c = _items![i];
                      return ListTile(
                        leading: CircleAvatar(child: Text(c.otherName.isEmpty ? '?' : c.otherName[0].toUpperCase())),
                        title: Text(c.otherName, style: TextStyle(fontWeight: c.unread > 0 ? FontWeight.w700 : FontWeight.w500)),
                        subtitle: Text('${c.listingTitle}\n${c.lastMessage ?? ''}', maxLines: 2, overflow: TextOverflow.ellipsis),
                        isThreeLine: true,
                        trailing: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                          Text(timeAgo(c.lastMessageAt), style: Theme.of(context).textTheme.labelSmall),
                          if (c.unread > 0) Badge(label: Text('${c.unread}')),
                        ]),
                        onTap: () async {
                          await Navigator.of(context).push(MaterialPageRoute(builder: (_) => ChatPage(conversationId: c.id, listingTitle: c.listingTitle)));
                          _load();
                        },
                      );
                    },
                  ),
      ),
    );
  }
}
