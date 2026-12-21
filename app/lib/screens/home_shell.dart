import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import '../state/auth_state.dart';
import '../state/notifications_state.dart';
import '../utils.dart';
import 'account_page.dart';
import 'listing_list_page.dart';
import 'notifications_page.dart';
import 'post_listing_page.dart';

/// The side menu has exactly two entries: Found Item and Lost Item.
class HomeShell extends StatefulWidget {
  const HomeShell({super.key});
  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  int _index = 0; // 0 = Found Item, 1 = Lost Item
  bool? _wasLoggedIn;

  static const _types = ['found', 'lost'];
  static const _titles = ['Found Item', 'Lost Item'];

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthState>();
    final notifs = context.watch<NotificationsState>();
    if (_wasLoggedIn != auth.loggedIn) {
      _wasLoggedIn = auth.loggedIn;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        auth.loggedIn ? notifs.start() : notifs.stop();
      });
    }
    return Scaffold(
      appBar: AppBar(
        title: Text(_titles[_index]),
        actions: [
          if (auth.loggedIn)
            IconButton(
              tooltip: 'Notifications',
              icon: Badge(isLabelVisible: notifs.unread > 0, label: Text('${notifs.unread}'), child: const Icon(Icons.notifications_outlined)),
              onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const NotificationsPage())),
            ),
          IconButton(
            tooltip: auth.loggedIn ? 'My account' : 'Log in',
            icon: Icon(auth.loggedIn ? Icons.account_circle : Icons.account_circle_outlined),
            onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const AccountPage())),
          ),
        ],
      ),
      drawer: Drawer(
        child: SafeArea(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 24, 20, 16),
                child: Row(children: [
                  Icon(Icons.travel_explore, size: 32, color: Theme.of(context).colorScheme.primary),
                  const SizedBox(width: 12),
                  Flexible(
                    child: Text('Found & Lost',
                        maxLines: 1, overflow: TextOverflow.ellipsis,
                        style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700)),
                  ),
                ]),
              ),
              const Divider(height: 1),
              _item(0, Icons.inventory_2_outlined, Icons.inventory_2, 'Found Item'),
              _item(1, Icons.search_outlined, Icons.search, 'Lost Item'),
            ],
          ),
        ),
      ),
      body: ListingListPage(key: ValueKey(_types[_index]), type: _types[_index]),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => _post(context),
        icon: const Icon(Icons.add),
        label: const Text('Post item'),
      ),
    );
  }

  Widget _item(int i, IconData icon, IconData selectedIcon, String label) {
    final selected = _index == i;
    return ListTile(
      leading: Icon(selected ? selectedIcon : icon),
      title: Text(label),
      selected: selected,
      selectedTileColor: Theme.of(context).colorScheme.primaryContainer.withValues(alpha: 0.5),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      contentPadding: const EdgeInsets.symmetric(horizontal: 20),
      onTap: () {
        Navigator.of(context).pop();
        setState(() => _index = i);
      },
    );
  }

  Future<void> _post(BuildContext context) async {
    final choice = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          ListTile(
            leading: const Icon(Icons.search),
            title: const Text('Report Lost Item'),
            subtitle: const Text('I lost something'),
            onTap: () => Navigator.pop(ctx, 'lost'),
          ),
          ListTile(
            leading: const Icon(Icons.inventory_2_outlined),
            title: const Text('Report Found Item'),
            subtitle: const Text('I found something'),
            onTap: () => Navigator.pop(ctx, 'found'),
          ),
        ]),
      ),
    );
    if (choice == null || !context.mounted) return;
    if (!await ensureLoggedIn(context, reason: 'Log in or create an account to post an item.')) return;
    if (!context.mounted) return;
    final posted = await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => PostListingPage(type: choice)));
    if (posted == true && context.mounted) {
      showSnack(context, 'Your listing is live.');
      setState(() => _index = choice == 'found' ? 0 : 1);
    }
  }
}
