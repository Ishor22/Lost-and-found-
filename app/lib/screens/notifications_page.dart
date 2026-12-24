import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import '../models.dart';
import '../state/notifications_state.dart';
import '../utils.dart';
import 'chat_page.dart';
import 'listing_detail_page.dart';

class NotificationsPage extends StatefulWidget {
  const NotificationsPage({super.key});
  @override
  State<NotificationsPage> createState() => _NotificationsPageState();
}

class _NotificationsPageState extends State<NotificationsPage> {
  @override
  void initState() {
    super.initState();
    final n = context.read<NotificationsState>();
    n.refresh();
  }

  IconData _icon(String kind) => switch (kind) {
        'message' => Icons.chat_bubble_outline,
        'match' => Icons.compare_arrows,
        'moderation' => Icons.shield_outlined,
        _ => Icons.info_outline,
      };

  void _open(AppNotification n) {
    if (n.conversationId != null) {
      Navigator.of(context).push(MaterialPageRoute(builder: (_) => ChatPage(conversationId: n.conversationId, listingTitle: n.body.replaceAll('About ', '').replaceAll('"', ''))));
    } else if (n.listingId != null) {
      Navigator.of(context).push(MaterialPageRoute(builder: (_) => ListingDetailPage(listingId: n.listingId!)));
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = context.watch<NotificationsState>();
    return Scaffold(
      appBar: AppBar(
        title: const Text('Notifications'),
        actions: [if (s.unread > 0) TextButton(style: TextButton.styleFrom(foregroundColor: Colors.white), onPressed: s.markAllRead, child: const Text('Mark all read'))],
      ),
      body: RefreshIndicator(
        onRefresh: s.refresh,
        child: s.items.isEmpty
            ? ListView(children: const [SizedBox(height: 120), Center(child: Text('You are all caught up.'))])
            : ListView.separated(
                itemCount: s.items.length,
                separatorBuilder: (_, _) => const Divider(height: 1),
                itemBuilder: (_, i) {
                  final n = s.items[i];
                  return ListTile(
                    leading: Icon(_icon(n.kind)),
                    title: Text(n.title, style: TextStyle(fontWeight: n.read ? FontWeight.w400 : FontWeight.w700)),
                    subtitle: Text('${n.body}\n${timeAgo(n.createdAt)}'),
                    isThreeLine: true,
                    onTap: () => _open(n),
                  );
                },
              ),
      ),
    );
  }
}
