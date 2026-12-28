import 'package:intl/intl.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import '../../api/api_client.dart';
import '../../models.dart';
import '../../theme.dart';
import '../../utils.dart';
import '../../widgets/detail_parts.dart';
import '../../widgets/listing_card.dart';
import 'admin_widgets.dart';

const _statuses = {'': 'Any status', 'active': 'Active', 'returned': 'Returned', 'closed': 'Closed'};

/// Asks first, then deletes one listing. Returns false when cancelled.
Future<bool> _deleteListing(BuildContext context, Listing l) async {
  final api = context.read<ApiClient>();
  final sure = await askSheet(context, title: 'Delete “${l.title}”?', text: 'The listing and its photo are deleted. This cannot be undone.', ok: 'Delete', danger: true);
  if (sure == null) return false;
  await api.delete('/listings/${l.id}');
  return true;
}

/// Found, lost, demo or all listings ([kind]); 'all' is opened from a user and starts with that user's email.
class AdminListingsPage extends StatefulWidget {
  const AdminListingsPage({super.key, required this.kind, this.ownerEmail = ''});
  final String kind, ownerEmail;
  @override
  State<AdminListingsPage> createState() => _AdminListingsPageState();
}

class _AdminListingsPageState extends State<AdminListingsPage> with AdminActions {
  final _list = GlobalKey<AdminListState<Listing>>();
  String _status = '';

  Future<List<Listing>> _fetch(String search, int page) async {
    final j = await context.read<ApiClient>().get('/admin/listings', {
      if (widget.kind == 'found' || widget.kind == 'lost') 'type': widget.kind,
      if (widget.kind == 'demo') 'demo': 'true',
      'q': search, 'status': _status, 'page': page,
    });
    return (j['items'] as List).map((e) => Listing.fromJson(e)).toList();
  }

  Future<void> _open(Listing l) async {
    await Navigator.of(context).push(MaterialPageRoute(builder: (_) => AdminListingPage(listing: l)));
    if (mounted) _list.currentState?.reload();
  }

  Future<void> _deleteAllDemos() => run(() async {
        final api = context.read<ApiClient>();
        final s = (await api.get('/admin/stats'))['stats'];
        final n = (s['demo_found'] as int) + (s['demo_lost'] as int);
        if (n == 0) return 'There are no demo listings.';
        if (!mounted) return null;
        final sure = await askSheet(context, title: 'Delete all ${plural(n, 'demo listing')}?',
            text: 'Real listings from users are not affected. Demo listings are not added again.', ok: 'Delete all', danger: true);
        if (sure == null) return null;
        final deleted = (await api.delete('/admin/demo-listings'))['deleted'] as int;
        await _list.currentState?.reload();
        return '${plural(deleted, 'demo listing')} deleted. Real listings were not touched.';
      });

  @override
  Widget build(BuildContext context) {
    final (title, subtitle, heading) = switch (widget.kind) {
      'found' => ('Found Listings', 'All found items on the website.', 'Recently Found'),
      'lost' => ('Lost Listings', 'All lost items on the website.', 'Recently Lost'),
      'demo' => ('Demo Listings', 'Examples only, not real items.', 'All demo items'),
      _ => ('All Listings', 'Found and lost items together.', 'Newest first'),
    };
    final demo = widget.kind == 'demo';
    return AdminList<Listing>(
      key: _list,
      title: title, subtitle: subtitle, heading: heading,
      hint: 'Search title or owner email…',
      initialSearch: widget.ownerEmail,
      emptyIcon: Icons.inbox_outlined,
      emptyText: _status.isNotEmpty ? 'Nothing matches your search.' : demo ? 'There are no demo listings.' : 'No listings yet.',
      choice: _statuses[_status],
      onChoose: () async {
        final s = await chooseSheet(context, _statuses, _status);
        if (s == null || !mounted) return;
        setState(() => _status = s);
        _list.currentState?.reload();
      },
      top: !demo ? null : OutlinedButton.icon(style: warnButton, onPressed: busy ? null : _deleteAllDemos, icon: const Icon(Icons.delete), label: const Text('Delete all demo listings')),
      fetch: _fetch,
      item: (l) => ListingCard(
        listing: l,
        showStatus: true,
        note: l.isDemo ? null : '${timeAgo(l.createdAt)} · ${l.ownerEmail ?? l.posterName}',
        onTap: () => _open(l),
        trailing: !demo
            ? null
            : IconButton(
                tooltip: 'Delete ${l.title}',
                color: AppColors.danger,
                icon: const Icon(Icons.delete),
                onPressed: busy ? null : () => run(() async {
                  if (!await _deleteListing(context, l)) return null;
                  await _list.currentState?.reload();
                  return 'Listing deleted.';
                }),
              ),
      ),
    );
  }
}

/// Details of one listing with the management buttons.
class AdminListingPage extends StatefulWidget {
  const AdminListingPage({super.key, this.listing, this.id}) : assert(listing != null || id != null);
  final Listing? listing;
  final String? id;
  @override
  State<AdminListingPage> createState() => _AdminListingPageState();
}

class _AdminListingPageState extends State<AdminListingPage> with AdminActions {
  late Listing? _l = widget.listing;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final l = await context.read<ApiClient>().listing(widget.listing?.id ?? widget.id!);
      if (mounted) setState(() { _l = l; _error = null; });
    } catch (e) {
      if (mounted && _l == null) setState(() => _error = errorText(e));
    }
  }

  void _post(String path, Map<String, dynamic> body, String done) => run(() async {
        await context.read<ApiClient>().post('/admin/listings/${_l!.id}/$path', body);
        await _load();
        return done;
      });

  Future<void> _hide() async {
    final reason = await askSheet(context, title: 'Hide this listing?', text: 'It disappears from the website. The owner sees your reason.', input: 'Reason', min: 3, ok: 'Hide', danger: true);
    if (reason != null && mounted) _post('remove', {'remove': true, 'reason': reason}, 'Listing hidden.');
  }

  Future<void> _delete() async {
    var deleted = false;
    await run(() async => (deleted = await _deleteListing(context, _l!)) ? 'Listing deleted.' : null);
    if (deleted && mounted) Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    final l = _l;
    return Scaffold(
      appBar: AppBar(title: const Text('Item Details')),
      body: l != null ? DetailLayout(listing: l, details: _details(l)) : _error == null ? const LoadingBox() : ErrorBox(_error!, onRetry: _load),
    );
  }

  Widget _details(Listing l) {
    final kind = l.isLost ? 'Lost' : 'Found';
    final email = widget.listing?.ownerEmail;
    return Padding(
      padding: const EdgeInsets.fromLTRB(22, 16, 22, 16),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Wrap(crossAxisAlignment: WrapCrossAlignment.center, runSpacing: 6, children: [
          Text(l.title, style: const TextStyle(fontSize: 27, height: 1.2, fontWeight: FontWeight.w700, color: AppColors.text)),
          if (l.isDemo) const Padding(padding: EdgeInsets.only(left: 8), child: DemoLabel()),
          if (l.isHidden) const Pill.bad('hidden'),
          if (l.status != 'active') Pill.grey(l.status),
        ]),
        if (l.sample != null) const SampleNote(),
        const SizedBox(height: 12),
        FactRow(Icons.location_on, l.locationText ?? 'Location not specified'),
        if (l.eventDate != null) FactRow(Icons.calendar_month, '$kind: ${DateFormat.yMMMd().format(DateTime.parse(l.eventDate!))}'),
        if (!l.isDemo) FactRow(Icons.account_circle, email == null ? l.posterName : '${l.posterName} ($email)'),
        if (l.phone != null) FactRow(Icons.call, l.showPhone == true ? l.phone! : '${l.phone} (not shown to the public)'),
        const SizedBox(height: 4),
        Text(l.description.isEmpty ? 'No description provided.' : l.description, style: const TextStyle(fontSize: 16, height: 1.45, color: AppColors.textMuted)),
        if (l.removedReason != null)
          Padding(padding: const EdgeInsets.only(top: 8), child: Text('Hidden by an admin: ${l.removedReason}', style: const TextStyle(color: AppColors.danger))),
        const SizedBox(height: 18),
        const Text('Manage listing', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: AppColors.text)),
        const SizedBox(height: 10),
        if (!l.isDemo) ...[
          l.status == 'active'
              ? FilledButton(onPressed: busy ? null : () => _post('status', {'status': 'returned'}, 'Marked as returned.'), child: const Text('Mark as returned'))
              : FilledButton(onPressed: busy ? null : () => _post('status', {'status': 'active'}, 'Listing reopened.'), child: const Text('Reopen')),
          const SizedBox(height: 10),
          Row(children: [
            if (l.status == 'active') ...[
              Expanded(child: OutlinedButton(onPressed: busy ? null : () => _post('status', {'status': 'closed'}, 'Listing closed.'), child: const Text('Close'))),
              const SizedBox(width: 14),
            ],
            Expanded(
              child: l.isHidden
                  ? OutlinedButton(onPressed: busy ? null : () => _post('remove', {'remove': false}, 'Listing is visible again.'), child: const Text('Show again'))
                  : OutlinedButton(onPressed: busy ? null : _hide, child: const Text('Hide')),
            ),
          ]),
          const SizedBox(height: 8),
        ],
        TextButton(
          style: TextButton.styleFrom(foregroundColor: AppColors.danger, minimumSize: const Size.fromHeight(52), textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
          onPressed: busy ? null : _delete,
          child: const Text('Delete listing'),
        ),
        const SizedBox(height: 8),
        Text('$kind item posted ${timeAgo(l.createdAt)}', style: const TextStyle(fontSize: 13, color: AppColors.textMuted)),
      ]),
    );
  }
}
