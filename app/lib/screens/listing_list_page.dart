import 'dart:async';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import '../api/api_client.dart';
import '../models.dart';
import '../state/browse_state.dart';
import '../utils.dart';
import '../widgets/listing_card.dart';
import 'listing_detail_page.dart';
import 'location_picker_page.dart';

/// Shared by "Found Item" and "Lost Item" so both sections look identical.
class ListingListPage extends StatefulWidget {
  const ListingListPage({super.key, required this.type});
  final String type;
  @override
  State<ListingListPage> createState() => _ListingListPageState();
}

class _ListingListPageState extends State<ListingListPage> {
  final _scroll = ScrollController();
  final _search = TextEditingController();
  Timer? _debounce;
  final List<Listing> _items = [];
  int _page = 1, _total = 0;
  bool _loading = false, _loadedOnce = false;
  String? _error, _category;
  int? _lastFrom;
  late BrowseState _browse;

  @override
  void initState() {
    super.initState();
    _browse = context.read<BrowseState>();
    _lastFrom = _browse.location?.id;
    _browse.addListener(_onBrowseChanged);
    _scroll.addListener(() {
      if (_scroll.position.pixels > _scroll.position.maxScrollExtent - 400) _load();
    });
    _reload();
  }

  void _onBrowseChanged() {
    if (_browse.location?.id != _lastFrom) {
      _lastFrom = _browse.location?.id;
      _reload();
    }
  }

  @override
  void dispose() {
    _browse.removeListener(_onBrowseChanged);
    _debounce?.cancel();
    _scroll.dispose();
    _search.dispose();
    super.dispose();
  }

  Future<void> _reload() async {
    setState(() {
      _items.clear();
      _page = 1;
      _total = 0;
      _error = null;
      _loadedOnce = false;
    });
    await _load();
  }

  bool get _hasMore => _items.length < _total;

  Future<void> _load() async {
    if (_loading || (_loadedOnce && !_hasMore)) return;
    setState(() => _loading = true);
    try {
      final res = await context.read<ApiClient>().listings(
            type: widget.type,
            q: _search.text.trim(),
            category: _category,
            from: _browse.location?.id,
            page: _page,
          );
      if (!mounted) return;
      setState(() {
        _items.addAll(res.items);
        _total = res.total;
        _page++;
        _loadedOnce = true;
      });
    } catch (e) {
      if (mounted) setState(() => _error = errorText(e));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final loc = context.watch<BrowseState>().location;
    return Column(children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(12, 8, 12, 4),
        child: Column(children: [
          TextField(
            controller: _search,
            textInputAction: TextInputAction.search,
            decoration: InputDecoration(
              hintText: 'Search item, place or district',
              prefixIcon: const Icon(Icons.search),
              suffixIcon: _search.text.isEmpty
                  ? null
                  : IconButton(icon: const Icon(Icons.clear), onPressed: () { _search.clear(); _reload(); }),
            ),
            onChanged: (_) {
              setState(() {});
              _debounce?.cancel();
              _debounce = Timer(const Duration(milliseconds: 400), _reload);
            },
            onSubmitted: (_) => _reload(),
          ),
          const SizedBox(height: 6),
          Row(children: [
            Expanded(
              child: ActionChip(
                avatar: Icon(Icons.near_me_outlined, size: 18, color: t.colorScheme.primary),
                label: Text(loc == null ? 'Set browsing location' : 'Near: ${loc.name}', overflow: TextOverflow.ellipsis),
                onPressed: _pickLocation,
              ),
            ),
            if (loc != null) IconButton(tooltip: 'Clear location', icon: const Icon(Icons.close, size: 18), onPressed: () => _browse.set(null)),
            const SizedBox(width: 4),
            PopupMenuButton<String?>(
              tooltip: 'Category',
              icon: Badge(isLabelVisible: _category != null, smallSize: 8, child: const Icon(Icons.filter_list)),
              onSelected: (v) { _category = v == '' ? null : v; _reload(); },
              itemBuilder: (_) => [
                const PopupMenuItem(value: '', child: Text('All categories')),
                for (final c in categories) PopupMenuItem(value: c.key, child: Text(c.label)),
              ],
            ),
          ]),
        ]),
      ),
      Expanded(child: RefreshIndicator(onRefresh: _reload, child: _body())),
    ]);
  }

  Widget _body() {
    if (!_loadedOnce && _loading) return const Center(child: CircularProgressIndicator());
    if (_error != null && _items.isEmpty) {
      return ListView(children: [
        const SizedBox(height: 80),
        Icon(Icons.cloud_off, size: 48, color: Theme.of(context).colorScheme.outline),
        Padding(padding: const EdgeInsets.all(16), child: Text(_error!, textAlign: TextAlign.center)),
        Center(child: FilledButton.tonal(onPressed: _reload, child: const Text('Try again'))),
      ]);
    }
    if (_items.isEmpty) {
      return ListView(children: [
        const SizedBox(height: 80),
        Icon(Icons.inbox_outlined, size: 48, color: Theme.of(context).colorScheme.outline),
        const Padding(padding: EdgeInsets.all(16), child: Text('No items found yet.', textAlign: TextAlign.center)),
      ]);
    }
    return ListView.separated(
      controller: _scroll,
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(12, 4, 12, 88),
      itemCount: _items.length + (_hasMore ? 1 : 0),
      separatorBuilder: (_, _) => const SizedBox(height: 8),
      itemBuilder: (_, i) {
        if (i >= _items.length) return const Padding(padding: EdgeInsets.all(16), child: Center(child: CircularProgressIndicator()));
        final l = _items[i];
        return ListingCard(
          listing: l,
          onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => ListingDetailPage(listingId: l.id, initial: l))),
        );
      },
    );
  }

  Future<void> _pickLocation() async {
    final res = await Navigator.of(context).push<LocationChoice>(
      MaterialPageRoute(builder: (_) => const LocationPickerPage(title: 'Browse near…')),
    );
    if (res?.location != null) await _browse.set(res!.location);
  }
}
