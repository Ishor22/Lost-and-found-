import 'dart:math' as math;
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import '../state/auth_state.dart';
import '../state/notifications_state.dart';
import '../utils.dart';
import '../theme.dart';
import '../widgets/app_frame.dart';
import 'account_page.dart';
import 'listing_list_page.dart';
import 'post_listing_page.dart';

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
      // The + button opens the form that belongs to the open list.
      floatingActionButton: Padding(
        padding: EdgeInsets.only(right: math.max(0, sideSpace(context) - 104)),
        child: FloatingActionButton(
          tooltip: postTitle(_type),
          backgroundColor: AppColors.green,
          foregroundColor: Colors.white,
          shape: const CircleBorder(),
          onPressed: _post,
          child: const Icon(Icons.add, size: 32),
        ),
      ),
      bottomNavigationBar: FoundLostTabs(selected: _type, labels: const ('Found Item', 'Lost Item'), onSelect: _select),
    );
  }

  Future<void> _post() async {
    final type = _type;
    if (await openPostForm(context, type) == true && mounted) _posted(type);
  }

  Future<void> _openAccount() async {
    final posted = await Navigator.of(context).push<String>(MaterialPageRoute(builder: (_) => const AccountPage()));
    if (posted != null && mounted) _posted(posted);
  }

  void _posted(String type) {
    showSnack(context, 'Your listing is live.');
    setState(() {
      _type = type;
      _refresh++;
    });
  }

  void _select(String type) {
    if (_type != type) setState(() => _type = type);
  }
}
