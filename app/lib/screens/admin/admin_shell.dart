import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import '../../api/api_client.dart';
import '../../state/auth_state.dart';
import '../../theme.dart';
import '../../utils.dart';
import '../../widgets/app_frame.dart';
import '../../widgets/cube_icon.dart';
import 'admin_listings.dart';
import 'admin_people.dart';
import 'admin_widgets.dart';

/// Frame of the admin view. Same look as the user view and as the admin pages of the website; only the functions differ.
class AdminShell extends StatefulWidget {
  const AdminShell({super.key});
  @override
  State<AdminShell> createState() => _AdminShellState();
}

class _AdminShellState extends State<AdminShell> {
  static const _menu = [
    ('overview', 'Overview', Icons.dashboard), ('found', 'Found Listings', null), ('lost', 'Lost Listings', Icons.search),
    ('demo', 'Demo Listings', Icons.label), ('users', 'Users', Icons.people), ('reports', 'Reports', Icons.flag),
  ];
  String _section = 'overview';

  void _open(String section) => setState(() => _section = section);

  @override
  Widget build(BuildContext context) {
    final auth = context.read<AuthState>();
    return PopScope(
      canPop: _section == 'overview',
      onPopInvokedWithResult: (popped, _) {
        if (!popped) _open('overview');
      },
      child: Scaffold(
        appBar: homeBar(tooltip: 'My account', onAccount: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const AdminAccountPage()))),
        drawer: AppDrawer(tagline: 'Admin Panel', items: [
          for (final (key, label, icon) in _menu)
            DrawerItem(icon: icon == null ? cubeOrSearch('found') : drawerIcon(icon), label: label, selected: _section == key, onTap: () => _open(key)),
          DrawerItem(icon: drawerIcon(Icons.account_circle), label: 'User view', onTap: () => auth.showAdminView(false)),
          DrawerItem(icon: drawerIcon(Icons.logout), label: 'Logout', onTap: auth.logout),
        ]),
        body: switch (_section) {
          'overview' => AdminOverview(onOpen: _open),
          'users' => const AdminUsersPage(),
          'reports' => const AdminReportsPage(),
          _ => AdminListingsPage(key: ValueKey(_section), kind: _section),
        },
        bottomNavigationBar: _section == 'found' || _section == 'lost'
            ? FoundLostTabs(selected: _section, labels: const ('Found Listings', 'Lost Listings'), onSelect: _open)
            : null,
      ),
    );
  }
}

class AdminOverview extends StatefulWidget {
  const AdminOverview({super.key, required this.onOpen});
  final ValueChanged<String> onOpen;
  @override
  State<AdminOverview> createState() => _AdminOverviewState();
}

class _AdminOverviewState extends State<AdminOverview> {
  Map<String, dynamic>? _stats;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final j = await context.read<ApiClient>().get('/admin/stats');
      if (mounted) setState(() { _stats = j['stats']; _error = null; });
    } catch (e) {
      if (mounted) setState(() => _error = errorText(e));
    }
  }

  @override
  Widget build(BuildContext context) {
    final side = sideSpace(context);
    final s = _stats;
    int n(String key) => (s?[key] as int?) ?? 0;
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(padding: EdgeInsets.zero, children: [
        PageBand(side: side, title: 'Overview', subtitle: 'Manage listings and users.'),
        if (s == null)
          _error == null ? const LoadingBox() : ErrorBox(_error!, onRetry: _load)
        else
          Padding(
            padding: EdgeInsets.symmetric(horizontal: side),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              const SectionRow(title: 'Manage'),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 10),
                child: LayoutBuilder(builder: (context, box) {
                  final width = box.maxWidth >= 600 ? (box.maxWidth - 10) / 2 : box.maxWidth;
                  Widget tile(String key, Widget icon, String label, String note, int count) => SizedBox(
                      width: width, child: _Tile(icon: icon, label: label, note: note, count: count, onTap: () => widget.onOpen(key)));
                  Widget icon(IconData i) => Icon(i, size: 32, color: AppColors.green);
                  return Wrap(spacing: 10, runSpacing: 10, children: [
                    tile('found', const CubeIcon(size: 32, color: AppColors.green), 'Found Listings', 'Posted by users', n('found_total')),
                    tile('lost', icon(Icons.search), 'Lost Listings', 'Posted by users', n('lost_total')),
                    tile('demo', icon(Icons.label), 'Demo Listings', '${n('demo_found')} found, ${n('demo_lost')} lost', n('demo_found') + n('demo_lost')),
                    tile('users', icon(Icons.people), 'Users', n('suspended_users') > 0 ? '${n('suspended_users')} suspended' : 'Registered accounts', n('users')),
                    tile('reports', icon(Icons.flag), 'Reports', 'Waiting for review', n('open_reports')),
                  ]);
                }),
              ),
              const SizedBox(height: 10),
              const SectionRow(title: 'User listings'),
              Padding(
                padding: const EdgeInsets.fromLTRB(10, 0, 10, 16),
                child: Card(
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
                    child: Column(children: [
                      _fact('Active', n('active_listings')),
                      const Divider(height: 1, color: AppColors.border),
                      _fact('Returned to owner', n('returned_listings')),
                      const Divider(height: 1, color: AppColors.border),
                      _fact('Hidden by an admin', n('removed_listings')),
                      const Divider(height: 1, color: AppColors.border),
                      _fact('New in the last 7 days', n('listings_last_7_days')),
                    ]),
                  ),
                ),
              ),
            ]),
          ),
      ]),
    );
  }

  Widget _fact(String label, int count) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 12),
        child: Row(children: [
          Expanded(child: Text(label, style: const TextStyle(fontSize: 16, color: AppColors.text))),
          Text('$count', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: AppColors.text)),
        ]),
      );
}

class _Tile extends StatelessWidget {
  const _Tile({required this.icon, required this.label, required this.note, required this.count, required this.onTap});
  final Widget icon;
  final String label, note;
  final int count;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Card(
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(8),
            child: Row(children: [
              Container(
                width: 64, height: 64, alignment: Alignment.center,
                decoration: BoxDecoration(color: AppColors.badge, borderRadius: BorderRadius.circular(12)),
                child: icon,
              ),
              const SizedBox(width: 16),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 18, height: 1.3, fontWeight: FontWeight.w700, color: AppColors.text)),
                  const SizedBox(height: 3),
                  Text(note, style: const TextStyle(fontSize: 14, color: AppColors.textMuted)),
                ]),
              ),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 8),
                child: Text('$count', style: const TextStyle(fontSize: 27, fontWeight: FontWeight.w700, color: AppColors.greenDark)),
              ),
            ]),
          ),
        ),
      );
}

class AdminAccountPage extends StatelessWidget {
  const AdminAccountPage({super.key});

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthState>();
    final u = auth.user;
    return Scaffold(
      appBar: AppBar(title: const Text('My account')),
      body: ListView(padding: const EdgeInsets.all(12), children: [
        if (u != null)
          ListTile(leading: CircleAvatar(child: Text(u.displayName[0].toUpperCase())), title: Text(u.displayName), subtitle: Text(u.email)),
        const SizedBox(height: 8),
        ListTile(
          leading: const CubeIcon(size: 24, color: AppColors.green),
          title: const Text('User view'),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => auth.showAdminView(false),
        ),
        const SizedBox(height: 12),
        OutlinedButton.icon(icon: const Icon(Icons.logout), label: const Text('Log out'), onPressed: auth.logout),
      ]),
    );
  }
}
