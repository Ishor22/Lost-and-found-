import 'package:cached_network_image/cached_network_image.dart';
import 'package:material_ui/material_ui.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';
import '../api/api_client.dart';
import '../models.dart';
import '../state/browse_state.dart';
import '../utils.dart';
import '../widgets/listing_card.dart';
import 'chat_page.dart';
import 'post_listing_page.dart';

class ListingDetailPage extends StatefulWidget {
  const ListingDetailPage({super.key, required this.listingId, this.initial});
  final String listingId;
  final Listing? initial;
  @override
  State<ListingDetailPage> createState() => _ListingDetailPageState();
}

class _ListingDetailPageState extends State<ListingDetailPage> {
  Listing? _l;
  List<Listing> _matches = [];
  String? _error;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _l = widget.initial;
    _load();
  }

  Future<void> _load() async {
    try {
      final api = context.read<ApiClient>();
      final l = await api.listing(widget.listingId, from: context.read<BrowseState>().location?.id);
      if (!mounted) return;
      setState(() { _l = l; _error = null; });
      if (l.isOwner && l.status == 'active') {
        final m = await api.get('/listings/${l.id}/matches');
        if (mounted) setState(() => _matches = (m['items'] as List).map((e) => Listing.fromJson(e)).toList());
      }
    } catch (e) {
      if (mounted && _l == null) setState(() => _error = errorText(e));
    }
  }

  Future<void> _call(Listing l) async {
    final uri = Uri(scheme: 'tel', path: l.phone);
    if (!await launchUrl(uri) && mounted) showSnack(context, 'Could not open the phone app.');
  }

  Future<void> _message(Listing l) async {
    if (!await ensureLoggedIn(context, reason: 'Log in to send a private message.') || !mounted) return;
    Navigator.of(context).push(MaterialPageRoute(builder: (_) => ChatPage(listingId: l.id, listingTitle: l.title)));
  }

  Future<void> _run(Future<void> Function() fn, {String? done}) async {
    setState(() => _busy = true);
    try {
      await fn();
      if (done != null && mounted) showSnack(context, done);
    } catch (e) {
      if (mounted) showSnack(context, errorText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _setStatus(Listing l, String status) => _run(() async {
        await context.read<ApiClient>().post('/listings/${l.id}/status', {'status': status});
        await _load();
      }, done: status == 'returned' ? 'Marked as returned.' : status == 'closed' ? 'Listing closed.' : 'Listing reopened.');

  Future<void> _delete(Listing l) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete this listing?'),
        content: const Text('This cannot be undone.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          TextButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Delete')),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    await _run(() async {
      await context.read<ApiClient>().delete('/listings/${l.id}');
      if (mounted) Navigator.of(context).pop(true);
    });
  }

  Future<void> _edit(Listing l) async {
    final changed = await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => PostListingPage(type: l.type, existing: l)));
    if (changed == true) _load();
  }

  Future<void> _report(Listing l) async {
    if (!await ensureLoggedIn(context, reason: 'Log in to report a listing.') || !mounted) return;
    final c = TextEditingController();
    final reason = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Report this listing'),
        content: TextField(controller: c, maxLines: 3, maxLength: 500, decoration: const InputDecoration(hintText: 'What is wrong with it?')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          TextButton(onPressed: () => Navigator.pop(ctx, c.text.trim()), child: const Text('Send report')),
        ],
      ),
    );
    if (reason == null || reason.length < 3 || !mounted) return;
    await _run(() => context.read<ApiClient>().post('/listings/${l.id}/report', {'reason': reason}), done: 'Thanks, we will review it.');
  }

  @override
  Widget build(BuildContext context) {
    final l = _l;
    if (l == null) {
      return Scaffold(appBar: AppBar(), body: Center(child: _error == null ? const CircularProgressIndicator() : Text(_error!)));
    }
    final t = Theme.of(context);
    return Scaffold(
      body: CustomScrollView(slivers: [
        SliverAppBar(
          pinned: true,
          expandedHeight: l.imageUrl == null ? 0 : 300,
          actions: [
            if (!l.isOwner) IconButton(tooltip: 'Report', icon: const Icon(Icons.flag_outlined), onPressed: () => _report(l)),
          ],
          flexibleSpace: l.imageUrl == null
              ? null
              : FlexibleSpaceBar(
                  background: GestureDetector(
                    onTap: () => showDialog(context: context, builder: (_) => Dialog.fullscreen(
                      child: Stack(children: [
                        InteractiveViewer(child: Center(child: CachedNetworkImage(imageUrl: l.imageUrl!))),
                        Positioned(top: 8, right: 8, child: SafeArea(child: IconButton.filledTonal(icon: const Icon(Icons.close), onPressed: () => Navigator.pop(context)))),
                      ]),
                    )),
                    child: CachedNetworkImage(imageUrl: l.imageUrl!, fit: BoxFit.cover, placeholder: (_, _) => ColoredBox(color: t.colorScheme.surfaceContainerHighest)),
                  ),
                ),
        ),
        SliverToBoxAdapter(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Wrap(spacing: 8, children: [
                Chip(label: Text(l.isLost ? 'LOST' : 'FOUND'), backgroundColor: l.isLost ? t.colorScheme.errorContainer : t.colorScheme.tertiaryContainer),
                Chip(label: Text(categoryLabel(l.category))),
                if (l.status != 'active') Chip(label: Text(l.status.toUpperCase())),
              ]),
              const SizedBox(height: 8),
              Text(l.title, style: t.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w700)),
              if (l.removedReason != null)
                Padding(padding: const EdgeInsets.only(top: 8), child: Text('Removed by moderator: ${l.removedReason}', style: TextStyle(color: t.colorScheme.error))),
              const SizedBox(height: 12),
              Text(l.description.isEmpty ? 'No description provided.' : l.description, style: t.textTheme.bodyLarge),
              const Divider(height: 32),
              if (l.eventDate != null) _row(Icons.event_outlined, l.isLost ? 'Date lost' : 'Date found', DateFormat.yMMMMd().format(DateTime.parse(l.eventDate!))),
              if (l.province != null) _row(Icons.map_outlined, 'Province', l.province!),
              if (l.district != null) _row(Icons.account_balance_outlined, 'District', l.district!),
              if (l.municipality != null) _row(Icons.location_city, 'Municipality', l.municipality!),
              if (l.place != null || l.customPlace != null) _row(Icons.place_outlined, 'Specific place', [l.place, l.customPlace].whereType<String>().join(' · ')),
              if (l.locationLabel == null) _row(Icons.place_outlined, 'Location', 'Not specified'),
              if (l.distanceText != null) _row(Icons.near_me_outlined, 'Approximate distance', l.distanceText!),
              _row(Icons.person_outline, 'Posted by', '${l.posterName} · ${timeAgo(l.createdAt)}'),
              const SizedBox(height: 16),
              if (!l.isOwner && l.status == 'active') _contact(l),
              if (!l.isOwner && l.status != 'active') Text('This item is no longer active.', style: t.textTheme.bodyMedium),
              if (l.isOwner) _ownerPanel(l, t),
            ]),
          ),
        ),
      ]),
    );
  }

  Widget _contact(Listing l) {
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (l.canCall) FilledButton.icon(onPressed: () => _call(l), icon: const Icon(Icons.call), label: Text('Call ${l.phone}')),
      if (l.canCall && l.canMessage) const SizedBox(height: 8),
      if (l.canMessage)
        (l.canCall
            ? OutlinedButton.icon(onPressed: () => _message(l), icon: const Icon(Icons.chat_bubble_outline), label: const Text('Send private message'))
            : FilledButton.icon(onPressed: () => _message(l), icon: const Icon(Icons.chat_bubble_outline), label: const Text('Send private message'))),
      if (!l.canCall && !l.canMessage) const Text('The poster has not made any contact option available.'),
    ]);
  }

  Widget _ownerPanel(Listing l, ThemeData t) {
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Text('Manage your listing', style: t.textTheme.titleMedium),
      const SizedBox(height: 8),
      if (l.status == 'active') ...[
        FilledButton.icon(onPressed: _busy ? null : () => _setStatus(l, 'returned'), icon: const Icon(Icons.check_circle_outline), label: const Text('Mark as returned')),
        const SizedBox(height: 8),
      ],
      Row(children: [
        Expanded(child: OutlinedButton.icon(onPressed: _busy ? null : () => _edit(l), icon: const Icon(Icons.edit_outlined), label: const Text('Edit'))),
        const SizedBox(width: 8),
        Expanded(
          child: l.status == 'active'
              ? OutlinedButton.icon(onPressed: _busy ? null : () => _setStatus(l, 'closed'), icon: const Icon(Icons.lock_outline), label: const Text('Close'))
              : OutlinedButton.icon(onPressed: _busy ? null : () => _setStatus(l, 'active'), icon: const Icon(Icons.refresh), label: const Text('Reopen')),
        ),
      ]),
      const SizedBox(height: 8),
      TextButton.icon(style: TextButton.styleFrom(foregroundColor: t.colorScheme.error), onPressed: _busy ? null : () => _delete(l), icon: const Icon(Icons.delete_outline), label: const Text('Delete listing')),
      if (_matches.isNotEmpty) ...[
        const SizedBox(height: 16),
        Text('Possible matches', style: t.textTheme.titleMedium),
        const SizedBox(height: 4),
        Text('These are only suggestions. Always check before sharing details or returning an item.', style: t.textTheme.bodySmall),
        const SizedBox(height: 8),
        for (final m in _matches)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: ListingCard(listing: m, onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => ListingDetailPage(listingId: m.id, initial: m)))),
          ),
      ],
    ]);
  }

  Widget _row(IconData icon, String label, String value) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 6),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(icon, size: 20, color: Theme.of(context).colorScheme.outline),
          const SizedBox(width: 12),
          SizedBox(width: 120, child: Text(label, style: Theme.of(context).textTheme.bodyMedium?.copyWith(color: Theme.of(context).colorScheme.onSurfaceVariant))),
          Expanded(child: Text(value, style: Theme.of(context).textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w600))),
        ]),
      );
}
