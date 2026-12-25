import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import '../state/auth_state.dart';
import '../state/notifications_state.dart';
import '../utils.dart';
import '../widgets/app_frame.dart';
import 'account_page.dart';
import 'listing_list_page.dart';

/// App frame: opens on Found Items. The side menu has exactly two entries, Found Item and Lost Item.
class HomeShell extends StatefulWidget {
  const HomeShell({super.key});
  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  String _type = 'found';
  int _refresh = 0; // bumped after posting so the list reloads
  bool? _wasLoggedIn;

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
      appBar: homeBar(tooltip: auth.loggedIn ? 'My account' : 'Log in', unread: auth.loggedIn ? notifs.unread : 0, onAccount: _openAccount),
      drawer: AppDrawer(tagline: 'Find. Return. Be Helpful.', items: [
        DrawerItem(icon: cubeOrSearch('found'), label: 'Found Item', selected: _type == 'found', onTap: () => _select('found')),
        DrawerItem(icon: cubeOrSearch('lost'), label: 'Lost Item', selected: _type == 'lost', onTap: () => _select('lost')),
        if (auth.user?.isAdmin ?? false) DrawerItem(icon: drawerIcon(Icons.verified_user), label: 'Admin view', onTap: () => auth.showAdminView(true)),
      ]),
      body: ListingListPage(key: ValueKey('$_type$_refresh'), type: _type),
      bottomNavigationBar: FoundLostTabs(selected: _type, labels: const ('Found Item', 'Lost Item'), onSelect: _select),
    );
  }

  Future<void> _openAccount() async {
    final posted = await Navigator.of(context).push<String>(MaterialPageRoute(builder: (_) => const AccountPage()));
    if (posted == null || !mounted) return;
    showSnack(context, 'Your listing is live.');
    setState(() {
      _type = posted;
      _refresh++;
    });
  }

  void _select(String type) {
    if (_type != type) setState(() => _type = type);
  }
}
