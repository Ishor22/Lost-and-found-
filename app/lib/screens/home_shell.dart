import 'dart:math' as math;
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import '../state/auth_state.dart';
import '../state/notifications_state.dart';
import '../theme.dart';
import '../utils.dart';
import '../widgets/cube_icon.dart';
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
      appBar: AppBar(
        toolbarHeight: 60,
        centerTitle: true,
        title: const Text('FOUND & LOST', style: TextStyle(fontSize: 22)),
        iconTheme: const IconThemeData(color: Colors.white, size: 30),
        actionsIconTheme: const IconThemeData(color: Colors.white, size: 34),
        actions: [
          IconButton(
            tooltip: auth.loggedIn ? 'My account' : 'Log in',
            icon: Badge(isLabelVisible: auth.loggedIn && notifs.unread > 0, label: Text('${notifs.unread}'), child: const Icon(Icons.account_circle)),
            onPressed: _openAccount,
          ),
          const SizedBox(width: 6),
        ],
      ),
      drawer: _drawer(context),
      body: ListingListPage(key: ValueKey('$_type$_refresh'), type: _type),
      bottomNavigationBar: _bottomBar(),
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

  Widget _drawer(BuildContext context) {
    final media = MediaQuery.of(context);
    return Drawer(
      width: math.min(media.size.width * 0.75, 304),
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(),
      child: Column(children: [
        Container(
          width: double.infinity,
          color: AppColors.green,
          padding: EdgeInsets.fromLTRB(16, media.padding.top + 28, 16, 22),
          child: const Column(children: [
            CubeIcon(size: 68, color: Colors.white),
            SizedBox(height: 8),
            FittedBox(child: Text('FOUND & LOST', style: TextStyle(color: Colors.white, fontSize: 25, fontWeight: FontWeight.w700))),
            SizedBox(height: 2),
            Text('Find. Return. Be Helpful.', textAlign: TextAlign.center, style: TextStyle(color: Colors.white, fontSize: 14)),
          ]),
        ),
        Expanded(
          child: ListView(padding: const EdgeInsets.fromLTRB(10, 14, 10, 14), children: [
            _drawerItem('found', 'Found Item'),
            const SizedBox(height: 4),
            _drawerItem('lost', 'Lost Item'),
          ]),
        ),
        const Divider(height: 1, indent: 20, endIndent: 20, color: AppColors.border),
        SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 20),
            child: Row(children: const [
              Icon(Icons.favorite, color: AppColors.green, size: 22),
              SizedBox(width: 14),
              Expanded(child: Text('Powered by Found & Lost', style: TextStyle(fontSize: 14, color: AppColors.text))),
            ]),
          ),
        ),
      ]),
    );
  }

  Widget _drawerItem(String type, String label) {
    final selected = _type == type;
    final color = selected ? AppColors.green : AppColors.text;
    return ListTile(
      leading: type == 'found' ? CubeIcon(size: 30, color: color, filled: selected) : Icon(Icons.search, size: 32, color: color),
      title: Text(label, style: TextStyle(fontSize: 17, color: color, fontWeight: selected ? FontWeight.w700 : FontWeight.w500)),
      trailing: selected ? const Icon(Icons.check, color: AppColors.green, size: 28) : null,
      selected: selected,
      selectedTileColor: AppColors.selected,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      contentPadding: const EdgeInsets.symmetric(horizontal: 14),
      onTap: () {
        Navigator.of(context).pop();
        _select(type);
      },
    );
  }

  Widget _bottomBar() {
    return Material(
      color: Colors.white,
      child: DecoratedBox(
        decoration: const BoxDecoration(border: Border(top: BorderSide(color: AppColors.border))),
        child: SafeArea(
          top: false,
          child: SizedBox(
            height: 56,
            child: Row(children: [_tab('found', 'Found Item'), _tab('lost', 'Lost Item')]),
          ),
        ),
      ),
    );
  }

  Widget _tab(String type, String label) {
    final selected = _type == type;
    final color = selected ? AppColors.green : AppColors.textMuted;
    return Expanded(
      child: Semantics(
        button: true,
        selected: selected,
        child: InkWell(
          onTap: () => _select(type),
          child: Center(
            child: FittedBox(
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                if (type == 'found') ...[CubeIcon(size: 26, color: color, filled: selected), const SizedBox(width: 10)],
                if (type == 'lost' && selected) ...[Icon(Icons.search, size: 28, color: color), const SizedBox(width: 8)],
                Text(label, style: TextStyle(fontSize: 16, color: color, fontWeight: selected ? FontWeight.w700 : FontWeight.w500)),
                if (type == 'lost') ...[const SizedBox(width: 6), Icon(Icons.arrow_forward, size: 22, color: color)],
              ]),
            ),
          ),
        ),
      ),
    );
  }
}
