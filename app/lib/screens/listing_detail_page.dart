import 'dart:math' as math;
import 'package:cached_network_image/cached_network_image.dart';
import 'package:material_ui/material_ui.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';
import '../api/api_client.dart';
import '../models.dart';
import '../state/browse_state.dart';
import '../theme.dart';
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
    const title = Text('Item Details');
    if (l == null) {
      return Scaffold(appBar: AppBar(title: title), body: Center(child: _error == null ? const CircularProgressIndicator() : Text(_error!)));
    }
    final contactable = !l.isDemo && !l.isOwner && l.status == 'active';
    return Scaffold(
      appBar: AppBar(
        title: title,
        actions: [
          if (contactable && l.canCall) IconButton(tooltip: 'Call the poster', icon: const Icon(Icons.call), onPressed: () => _call(l)),
          if (contactable && l.canMessage) IconButton(tooltip: 'Message the poster', icon: const Icon(Icons.chat), onPressed: () => _message(l)),
          const SizedBox(width: 4),
        ],
      ),
      body: LayoutBuilder(builder: (context, box) {
        // Wide screens show the photo beside the details, phones in portrait show it on top.
        if (box.maxWidth >= 600 && box.maxWidth > box.maxHeight) {
          return Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            if (l.imageUrl != null) SizedBox(width: box.maxWidth * 0.43, child: _photo(l)),
            Expanded(child: SafeArea(top: false, left: l.imageUrl == null, child: SingleChildScrollView(child: _details(l)))),
          ]);
        }
        return SingleChildScrollView(
          child: SafeArea(
            top: false,
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              if (l.imageUrl != null) SizedBox(height: math.min(box.maxWidth * 0.8, box.maxHeight * 0.5), child: _photo(l)),
              _details(l),
            ]),
          ),
        );
      }),
    );
  }

  Widget _photo(Listing l) => Semantics(
        button: true,
        label: 'Photo of ${l.title}, open full screen',
        child: GestureDetector(
          onTap: () => showDialog(
            context: context,
            builder: (ctx) => Dialog.fullscreen(
              child: Stack(children: [
                InteractiveViewer(child: Center(child: CachedNetworkImage(imageUrl: l.imageUrl!))),
                Positioned(top: 8, right: 8, child: SafeArea(child: IconButton.filledTonal(tooltip: 'Close', icon: const Icon(Icons.close), onPressed: () => Navigator.pop(ctx)))),
              ]),
            ),
          ),
          child: CachedNetworkImage(
            imageUrl: l.imageUrl!,
            fit: BoxFit.cover,
            placeholder: (_, _) => const ColoredBox(color: AppColors.placeholder),
            errorWidget: (_, _, _) => const ColoredBox(color: AppColors.placeholder, child: Icon(Icons.broken_image_outlined, size: 40)),
          ),
        ),
      );

  Widget _details(Listing l) {
    final t = Theme.of(context);
    final distance = l.distanceText;
    const small = TextStyle(fontSize: 13, color: AppColors.textMuted);
    return Padding(
      padding: const EdgeInsets.fromLTRB(22, 16, 22, 16),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(l.title, style: const TextStyle(fontSize: 27, height: 1.2, fontWeight: FontWeight.w700, color: AppColors.text)),
        if (l.isDemo) ...[
          const SizedBox(height: 10),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: AppColors.demo, borderRadius: BorderRadius.circular(12)),
            child: Text(
              'DEMO: this is an example, not a real ${l.isLost ? 'lost' : 'found'} item. Nobody can be contacted about it.',
              style: const TextStyle(fontSize: 15, height: 1.35, color: AppColors.demoText),
            ),
          ),
        ],
        const SizedBox(height: 12),
        _row(Icons.location_on, [l.detailLocation ?? 'Location not specified', if (distance != null) distance.startsWith('<') ? distance : '~$distance'].join(' • ')),
        if (l.eventDate != null) _row(Icons.calendar_month, '${l.isLost ? 'Lost' : 'Found'}: ${DateFormat.yMMMd().format(DateTime.parse(l.eventDate!))}'),
        const SizedBox(height: 4),
        Text(l.description.isEmpty ? 'No description provided.' : l.description, style: const TextStyle(fontSize: 16, height: 1.45, color: AppColors.textMuted)),
        if (l.removedReason != null)
          Padding(padding: const EdgeInsets.only(top: 8), child: Text('Removed by moderator: ${l.removedReason}', style: TextStyle(color: t.colorScheme.error))),
        if (!l.isDemo) ..._actions(l, t, small),
      ]),
    );
  }

  List<Widget> _actions(Listing l, ThemeData t, TextStyle small) => [
        const SizedBox(height: 18),
        if (l.isOwner) _ownerPanel(l, t) else if (l.status == 'active') _contact(l) else const Text('This item is no longer active.'),
        const SizedBox(height: 10),
        Row(children: [
          Expanded(child: Text('${l.isLost ? 'Lost' : 'Found'} item posted by ${l.posterName} · ${timeAgo(l.createdAt)}', style: small)),
          if (!l.isOwner)
            TextButton(
              style: TextButton.styleFrom(foregroundColor: AppColors.textMuted, textStyle: const TextStyle(fontSize: 13)),
              onPressed: _busy ? null : () => _report(l),
              child: const Text('Report'),
            ),
        ]),
      ];

  /// Only the contact options the poster allowed are shown.
  Widget _contact(Listing l) {
    if (!l.canCall && !l.canMessage) return const Text('The poster has not made any contact option available.');
    return Row(children: [
      if (l.canCall) Expanded(child: FilledButton.icon(onPressed: () => _call(l), icon: const Icon(Icons.call), label: const Text('Call'))),
      if (l.canCall && l.canMessage) const SizedBox(width: 14),
      if (l.canMessage) Expanded(child: OutlinedButton.icon(onPressed: () => _message(l), icon: const Icon(Icons.chat), label: const Text('Message'))),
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

  Widget _row(IconData icon, String text) => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(icon, size: 22, color: AppColors.green),
          const SizedBox(width: 10),
          Expanded(child: Text(text, style: const TextStyle(fontSize: 16, height: 1.35, color: AppColors.text))),
        ]),
      );
}
