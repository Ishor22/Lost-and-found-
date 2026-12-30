import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import '../api/api_client.dart';
import '../models.dart';
import '../state/auth_state.dart';
import '../state/notifications_state.dart';
import '../theme.dart';
import '../utils.dart';
import '../widgets/cube_icon.dart';
import '../widgets/legal_links.dart';
import '../widgets/listing_card.dart';
import 'auth_page.dart';
import 'conversations_page.dart';
import 'delete_account_page.dart';
import 'listing_detail_page.dart';
import 'notifications_page.dart';
import 'post_listing_page.dart';

/// Reached from the profile icon: reporting an item, messages, notifications and the user's own listings.
/// Pops with 'found' or 'lost' after an item was posted.
class AccountPage extends StatefulWidget {
  const AccountPage({super.key});
  @override
  State<AccountPage> createState() => _AccountPageState();
}

class _AccountPageState extends State<AccountPage> {
  List<Listing>? _mine;
  String? _error;

  @override
  void initState() {
    super.initState();
    if (context.read<AuthState>().loggedIn) _load();
  }

  Future<void> _load() async {
    try {
      final r = await context.read<ApiClient>().listings(mine: true);
      if (mounted) setState(() { _mine = r.items; _error = null; });
    } catch (e) {
      if (mounted) setState(() => _error = errorText(e));
    }
  }

  Future<void> _post(String type) async {
    final posted = await openPostForm(context, type);
    if (!mounted) return;
    posted ? Navigator.of(context).pop(type) : _load();
  }

  Widget _postButtons() => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        FilledButton.icon(onPressed: () => _post('found'), icon: const CubeIcon(size: 22, color: Colors.white), label: Text(postTitle('found'))),
        const SizedBox(height: 10),
        OutlinedButton.icon(onPressed: () => _post('lost'), icon: const Icon(Icons.search), label: Text(postTitle('lost'))),
      ]);

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthState>();
    if (!auth.loggedIn) {
      return Scaffold(
        appBar: AppBar(title: const Text('Account')),
        body: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              const Icon(Icons.account_circle, size: 72, color: AppColors.green),
              const SizedBox(height: 12),
              const Text('Browsing is open to everyone. Log in to post items, edit your listings and send messages.', textAlign: TextAlign.center),
              const SizedBox(height: 20),
              FilledButton(
                onPressed: () async {
                  final ok = await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => const AuthPage()));
                  if (ok == true && context.mounted) _load();
                },
                child: const Text('Log in or create account'),
              ),
              const Padding(padding: EdgeInsets.symmetric(vertical: 20), child: Divider(color: AppColors.border)),
              _postButtons(),
              const SizedBox(height: 12),
              const LegalLinks(),
            ]),
          ),
        ),
      );
    }
    final u = auth.user!;
    final unread = context.watch<NotificationsState>().unread;
    return Scaffold(
      appBar: AppBar(title: const Text('My account')),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(padding: const EdgeInsets.all(12), children: [
          ListTile(
            leading: CircleAvatar(child: Text(u.displayName[0].toUpperCase())),
            title: Text(u.displayName),
            subtitle: Text(u.email),
          ),
          const SizedBox(height: 8),
          _postButtons(),
          const SizedBox(height: 8),
          if (u.isAdmin)
            ListTile(
              leading: const Icon(Icons.verified_user_outlined, color: AppColors.green),
              title: const Text('Admin view'),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => auth.showAdminView(true),
            ),
          ListTile(
            leading: const Icon(Icons.notifications_outlined, color: AppColors.green),
            title: const Text('Notifications'),
            trailing: unread > 0 ? Badge(label: Text('$unread')) : const Icon(Icons.chevron_right),
            onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const NotificationsPage())),
          ),
          ListTile(
            leading: const Icon(Icons.chat_outlined, color: AppColors.green),
            title: const Text('Messages'),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ConversationsPage())),
          ),
          const Divider(),
          Padding(padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 4), child: Text('My listings', style: Theme.of(context).textTheme.titleMedium)),
          if (_mine == null)
            Padding(padding: const EdgeInsets.all(24), child: Center(child: _error == null ? const CircularProgressIndicator() : Text(_error!)))
          else if (_mine!.isEmpty)
            const Padding(padding: EdgeInsets.all(24), child: Center(child: Text('You have not posted anything yet.')))
          else
            for (final l in _mine!)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: ListingCard(
                  listing: l,
                  showStatus: true,
                  onTap: () async {
                    await Navigator.of(context).push(MaterialPageRoute(builder: (_) => ListingDetailPage(listingId: l.id, initial: l)));
                    _load();
                  },
                ),
              ),
          const SizedBox(height: 12),
          OutlinedButton.icon(
            icon: const Icon(Icons.logout),
            label: const Text('Log out'),
            onPressed: () async {
              await auth.logout();
              if (context.mounted) Navigator.of(context).pop();
            },
          ),
          if (!u.isAdmin)
            TextButton(
              onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const DeleteAccountPage())),
              style: TextButton.styleFrom(foregroundColor: AppColors.danger),
              child: const Text('Delete account'),
            ),
          const LegalLinks(),
        ]),
      ),
    );
  }
}
