import 'package:intl/intl.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import '../../api/api_client.dart';
import '../../models.dart';
import '../../theme.dart';
import '../../utils.dart';
import '../../widgets/app_frame.dart';
import '../../widgets/detail_parts.dart';
import '../../widgets/listing_card.dart';
import 'admin_listings.dart';
import 'admin_widgets.dart';

List<Widget> _tags(AdminUser u, [bool? suspended]) => [
      if (u.isAdmin) const Pill('admin'),
      if (suspended ?? u.suspended) const Pill.bad('suspended'),
      if (u.isTest) const Pill.grey('test'),
    ];

class AdminUsersPage extends StatefulWidget {
  const AdminUsersPage({super.key});
  @override
  State<AdminUsersPage> createState() => _AdminUsersPageState();
}

class _AdminUsersPageState extends State<AdminUsersPage> {
  final _list = GlobalKey<AdminListState<AdminUser>>();

  @override
  Widget build(BuildContext context) => AdminList<AdminUser>(
        key: _list,
        title: 'Users', subtitle: 'People with an account.', heading: 'Newest accounts', hint: 'Search name or email…',
        emptyIcon: Icons.people, emptyText: 'No users found.',
        fetch: (search, page) async => ((await context.read<ApiClient>().get('/admin/users', {'q': search, 'page': page}))['items'] as List).map((e) => AdminUser.fromJson(e)).toList(),
        item: _card,
      );

  Widget _card(AdminUser u) {
    const small = TextStyle(fontSize: 14, height: 1.35, color: AppColors.textMuted);
    Widget line(String text) => Padding(padding: const EdgeInsets.only(top: 3), child: Text(text, maxLines: 1, overflow: TextOverflow.ellipsis, style: small));
    return Card(
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: () async {
          await Navigator.of(context).push(MaterialPageRoute(builder: (_) => AdminUserPage(user: u)));
          if (mounted) _list.currentState?.reload();
        },
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Row(children: [
            CircleAvatar(
              radius: 26,
              backgroundColor: AppColors.badge,
              foregroundColor: AppColors.greenDark,
              child: ExcludeSemantics(child: Text(u.displayName.isEmpty ? '?' : u.displayName[0].toUpperCase(), style: const TextStyle(fontSize: 21, fontWeight: FontWeight.w700))),
            ),
            const SizedBox(width: 16),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                // The labels move below a name that leaves no room for them.
                SizedBox(
                  width: double.infinity,
                  child: OverflowBar(alignment: MainAxisAlignment.spaceBetween, overflowSpacing: 2, children: [
                    Text(u.displayName, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 18, height: 1.3, fontWeight: FontWeight.w700, color: AppColors.text)),
                    Wrap(runSpacing: 2, children: _tags(u)),
                  ]),
                ),
                line(u.email),
                line('${plural(u.listings, 'listing')} · joined ${DateFormat.yMMMd().format(u.createdAt)}'),
              ]),
            ),
          ]),
        ),
      ),
    );
  }
}

class AdminUserPage extends StatefulWidget {
  const AdminUserPage({super.key, required this.user});
  final AdminUser user;
  @override
  State<AdminUserPage> createState() => _AdminUserPageState();
}

class _AdminUserPageState extends State<AdminUserPage> with AdminActions {
  late bool _suspended = widget.user.suspended;
  late String? _reason = widget.user.suspendedReason;

  Future<void> _set(bool suspended, [String reason = '']) => run(() async {
        await context.read<ApiClient>().post('/admin/users/${widget.user.id}/suspend', {'suspended': suspended, if (reason.isNotEmpty) 'reason': reason});
        _suspended = suspended;
        _reason = reason;
        return suspended ? 'Account suspended.' : 'Account reinstated.';
      });

  Future<void> _suspend() async {
    final reason = await askSheet(context, title: 'Suspend ${widget.user.displayName}?',
        text: 'They are logged out and cannot use their account until you reinstate it.', input: 'Reason (optional)', ok: 'Suspend', danger: true);
    if (reason != null && mounted) await _set(true, reason);
  }

  @override
  Widget build(BuildContext context) {
    final u = widget.user;
    return Scaffold(
      appBar: AppBar(title: const Text('User')),
      body: ListView(padding: EdgeInsets.fromLTRB(sideSpace(context) + 22, 16, sideSpace(context) + 22, 16), children: [
        Wrap(crossAxisAlignment: WrapCrossAlignment.center, runSpacing: 6, children: [
          Text(u.displayName, style: const TextStyle(fontSize: 27, height: 1.2, fontWeight: FontWeight.w700, color: AppColors.text)),
          ..._tags(u, _suspended),
        ]),
        const SizedBox(height: 12),
        FactRow(Icons.mail, u.email),
        if (u.phone != null) FactRow(Icons.call, u.phone!),
        FactRow(Icons.calendar_month, 'Joined ${DateFormat.yMMMd().format(u.createdAt)}'),
        FactRow(Icons.inventory_2_outlined, plural(u.listings, 'listing')),
        if (u.isTest)
          Container(
            margin: const EdgeInsets.only(bottom: 10),
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: AppColors.demo, borderRadius: BorderRadius.circular(12)),
            child: const Text('This address can only belong to a test account.', style: TextStyle(fontSize: 15, height: 1.35, color: AppColors.demoText)),
          ),
        if (_suspended)
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: Text((_reason ?? '').isEmpty ? 'Suspended' : 'Suspended: $_reason', style: const TextStyle(color: AppColors.danger)),
          ),
        const SizedBox(height: 8),
        if (u.listings > 0) ...[
          FilledButton(
            onPressed: () => Navigator.of(context).push(MaterialPageRoute(
              builder: (_) => Scaffold(appBar: AppBar(title: const Text('Listings')), body: AdminListingsPage(kind: 'all', ownerEmail: u.email)),
            )),
            child: const Text('View listings'),
          ),
          const SizedBox(height: 10),
        ],
        if (u.isAdmin)
          const Text('Administrator accounts cannot be suspended.', style: TextStyle(color: AppColors.textMuted))
        else if (_suspended)
          OutlinedButton(onPressed: busy ? null : () => _set(false), child: const Text('Reinstate account'))
        else
          OutlinedButton(style: warnButton, onPressed: busy ? null : _suspend, child: const Text('Suspend account')),
      ]),
    );
  }
}

class AdminReportsPage extends StatefulWidget {
  const AdminReportsPage({super.key});
  @override
  State<AdminReportsPage> createState() => _AdminReportsPageState();
}

class _AdminReportsPageState extends State<AdminReportsPage> with AdminActions {
  static const _names = {'open': 'Open', 'resolved': 'Resolved', 'dismissed': 'Dismissed'};
  String _status = 'open';
  List<AdminReport>? _items;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final status = _status;
    try {
      final j = await context.read<ApiClient>().get('/admin/reports', {'status': status});
      if (mounted && status == _status) setState(() { _items = (j['items'] as List).map((e) => AdminReport.fromJson(e)).toList(); _error = null; });
    } catch (e) {
      if (mounted && status == _status) setState(() { _items = null; _error = errorText(e); });
    }
  }

  void _close(AdminReport r, Map<String, String> body, String done) => run(() async {
        await context.read<ApiClient>().post('/admin/reports/${r.id}/resolve', body);
        await _load();
        return done;
      });

  Future<void> _resolve(AdminReport r) async {
    final note = await askSheet(context, title: 'Resolve this report?', input: 'Note (optional)', ok: 'Resolve');
    if (note != null && mounted) _close(r, {'status': 'resolved', 'note': note}, 'Report resolved.');
  }

  @override
  Widget build(BuildContext context) {
    final side = sideSpace(context);
    final items = _items;
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(padding: EdgeInsets.zero, children: [
        PageBand(side: side, title: 'Reports', subtitle: 'Problems reported by users.'),
        Padding(
          padding: EdgeInsets.symmetric(horizontal: side),
          child: SectionRow(
            title: 'Newest reports',
            choice: _names[_status],
            onChoose: () async {
              final s = await chooseSheet(context, _names, _status);
              if (s == null || !mounted) return;
              setState(() { _status = s; _items = null; });
              _load();
            },
          ),
        ),
        if (items == null)
          _error == null ? const LoadingBox() : ErrorBox(_error!, onRetry: _load)
        else if (items.isEmpty)
          EmptyBox(Icons.flag, 'No ${_names[_status]!.toLowerCase()} reports.')
        else
          for (final r in items) Padding(padding: EdgeInsets.fromLTRB(side + 10, 2, side + 10, 8), child: _card(r)),
      ]),
    );
  }

  Widget _card(AdminReport r) {
    const small = TextStyle(fontSize: 14, height: 1.35, color: AppColors.textMuted);
    final link = r.targetType == 'listing' && r.targetLabel != null;
    final title = Text(r.targetLabel ?? 'Deleted ${r.targetType}',
        maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 18, height: 1.45, fontWeight: FontWeight.w700, color: link ? AppColors.green : AppColors.text));
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Expanded(
              child: !link
                  ? title
                  : InkWell(
                      onTap: () async {
                        await Navigator.of(context).push(MaterialPageRoute(builder: (_) => AdminListingPage(id: r.targetId)));
                        if (mounted) _load();
                      },
                      child: title,
                    ),
            ),
            Pill.grey(r.targetType),
          ]),
          const SizedBox(height: 4),
          Text(r.reason, style: const TextStyle(fontSize: 16, height: 1.4, color: AppColors.text)),
          const SizedBox(height: 4),
          Text('Reported by ${r.reporterEmail} · ${timeAgo(r.createdAt)}', style: small),
          if ((r.adminNote ?? '').isNotEmpty) Text('Note: ${r.adminNote}', style: small),
          if (r.status == 'open') ...[
            const SizedBox(height: 10),
            Row(children: [
              Expanded(child: FilledButton(onPressed: busy ? null : () => _resolve(r), child: const Text('Resolve'))),
              const SizedBox(width: 14),
              Expanded(child: OutlinedButton(onPressed: busy ? null : () => _close(r, {'status': 'dismissed'}, 'Report dismissed.'), child: const Text('Dismiss'))),
            ]),
          ],
        ]),
      ),
    );
  }
}
