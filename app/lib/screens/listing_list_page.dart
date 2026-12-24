import 'dart:async';
import 'dart:math' as math;
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import '../api/api_client.dart';
import '../models.dart';
import '../state/browse_state.dart';
import '../theme.dart';
import '../utils.dart';
import '../widgets/listing_card.dart';
import 'listing_detail_page.dart';
import 'location_picker_page.dart';

/// Shared by Found Items and Lost Items so both screens look identical: only the texts and the data differ.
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
  int _request = 0; // answers to an outdated search or sort order are ignored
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
    _request++;
    setState(() {
      _loading = false;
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
    final request = _request;
    setState(() => _loading = true);
    try {
      final res = await context.read<ApiClient>().listings(
            type: widget.type,
            q: _search.text.trim(),
            category: _category,
            from: _browse.location?.id,
            page: _page,
          );
      if (!mounted || request != _request) return;
      setState(() {
        _items.addAll(res.items);
        _total = res.total;
        _page++;
        _loadedOnce = true;
      });
    } catch (e) {
      if (mounted && request == _request) setState(() => _error = errorText(e));
    } finally {
      if (mounted && request == _request) setState(() => _loading = false);
    }
  }

  bool get _isFound => widget.type == 'found';

  @override
  Widget build(BuildContext context) {
    // Keeps the content readable on tablets and in landscape.
    final side = math.max(0.0, (MediaQuery.sizeOf(context).width - 720) / 2);
    return RefreshIndicator(
      onRefresh: _reload,
      child: CustomScrollView(
        controller: _scroll,
        physics: const AlwaysScrollableScrollPhysics(),
        slivers: [
          SliverToBoxAdapter(child: _header(side)),
          SliverPadding(
            padding: EdgeInsets.symmetric(horizontal: side),
            sliver: SliverToBoxAdapter(child: _sectionRow()),
          ),
          SliverPadding(padding: EdgeInsets.fromLTRB(side + 10, 2, side + 10, 16), sliver: _list()),
        ],
      ),
    );
  }

  Widget _header(double side) {
    return Container(
      color: AppColors.greenDark,
      padding: EdgeInsets.fromLTRB(side + 18, 10, side + 18, 14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(_isFound ? 'Found Items' : 'Lost Items',
            style: const TextStyle(color: Colors.white, fontSize: 38, height: 1.2, fontWeight: FontWeight.w700)),
        const SizedBox(height: 4),
        Text(_isFound ? 'Find something that belongs to you.' : 'Search for something you’ve lost.',
            style: const TextStyle(color: Colors.white, fontSize: 17)),
        const SizedBox(height: 18),
        TextField(
          controller: _search,
          textInputAction: TextInputAction.search,
          style: const TextStyle(fontSize: 17, color: AppColors.text),
          decoration: InputDecoration(
            filled: true,
            fillColor: Colors.white,
            hintText: _isFound ? 'Search found items…' : 'Search lost items…',
            hintStyle: const TextStyle(fontSize: 17, color: Color(0xFF6A726D)),
            contentPadding: const EdgeInsets.symmetric(vertical: 15),
            border: OutlineInputBorder(borderRadius: BorderRadius.circular(18), borderSide: BorderSide.none),
            prefixIcon: const Padding(padding: EdgeInsets.only(left: 14, right: 12), child: Icon(Icons.search, size: 30, color: AppColors.text)),
            suffixIcon: _search.text.isEmpty
                ? null
                : IconButton(tooltip: 'Clear search', icon: const Icon(Icons.clear), onPressed: () { _debounce?.cancel(); _search.clear(); _reload(); }),
          ),
          onChanged: (_) {
            setState(() {});
            _debounce?.cancel();
            _debounce = Timer(const Duration(milliseconds: 400), _reload);
          },
          onSubmitted: (_) { _debounce?.cancel(); _reload(); },
        ),
      ]),
    );
  }

  /// The label always states the order really used: distance needs an area chosen by the user (GPS is never used).
  Widget _sectionRow() {
    final nearby = context.watch<BrowseState>().location != null;
    return Padding(
      padding: const EdgeInsets.fromLTRB(18, 4, 8, 0),
      child: Row(children: [
        Expanded(
          child: Text(_isFound ? 'Recently Found' : 'Recently Lost',
              style: const TextStyle(fontSize: 21, fontWeight: FontWeight.w700, color: AppColors.text)),
        ),
        TextButton(
          onPressed: _sortSheet,
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            if (_category != null) const Padding(padding: EdgeInsets.only(right: 4), child: Icon(Icons.filter_alt, size: 16)),
            Text(nearby ? 'Nearby first' : 'Newest first', style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
            const Icon(Icons.arrow_drop_down),
          ]),
        ),
      ]),
    );
  }

  Widget _list() {
    if (_error != null && _items.isEmpty) {
      return SliverToBoxAdapter(
        child: Column(children: [
          const SizedBox(height: 56),
          const Icon(Icons.cloud_off, size: 48, color: AppColors.green),
          Padding(padding: const EdgeInsets.all(16), child: Text(_error!, textAlign: TextAlign.center)),
          FilledButton(style: FilledButton.styleFrom(minimumSize: const Size(160, 48)), onPressed: _reload, child: const Text('Try again')),
        ]),
      );
    }
    if (!_loadedOnce) {
      return const SliverToBoxAdapter(child: Padding(padding: EdgeInsets.only(top: 72), child: Center(child: CircularProgressIndicator())));
    }
    if (_items.isEmpty) {
      return const SliverToBoxAdapter(
        child: Column(children: [
          SizedBox(height: 56),
          Icon(Icons.inbox_outlined, size: 48, color: AppColors.green),
          Padding(padding: EdgeInsets.all(16), child: Text('No items found yet.', textAlign: TextAlign.center)),
        ]),
      );
    }
    return SliverList.separated(
      itemCount: _items.length + (_hasMore ? 1 : 0),
      separatorBuilder: (_, _) => const SizedBox(height: 10),
      itemBuilder: (_, i) {
        if (i >= _items.length) {
          return Padding(
            padding: const EdgeInsets.all(16),
            child: Center(
              child: _error == null ? const CircularProgressIndicator() : TextButton(onPressed: () { _error = null; _load(); }, child: const Text('Try again')),
            ),
          );
        }
        final l = _items[i];
        return ListingCard(listing: l, onTap: () => _open(l));
      },
    );
  }

  Future<void> _open(Listing l) async {
    final deleted = await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => ListingDetailPage(listingId: l.id, initial: l)));
    if (deleted == true && mounted) _reload();
  }

  Future<void> _sortSheet() async {
    final loc = _browse.location;
    final choice = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      builder: (ctx) {
        Widget option(String value, IconData icon, String title, String? subtitle, bool selected) => ListTile(
              leading: Icon(icon, color: AppColors.green),
              title: Text(title),
              subtitle: subtitle == null ? null : Text(subtitle),
              trailing: selected ? const Icon(Icons.check, color: AppColors.green) : null,
              onTap: () => Navigator.pop(ctx, value),
            );
        return SafeArea(
          child: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
              option('nearby', Icons.location_on, 'Nearby first', loc == null ? 'Choose your area' : 'Near ${loc.name}', loc != null),
              if (loc != null) option('change', Icons.edit_location_alt_outlined, 'Change area', null, false),
              option('newest', Icons.schedule, 'Newest first', null, loc == null),
              const Divider(color: AppColors.border),
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
                child: Wrap(spacing: 8, runSpacing: 4, children: [
                  ChoiceChip(label: const Text('All items'), selected: _category == null, onSelected: (_) => Navigator.pop(ctx, 'cat:')),
                  for (final c in categories)
                    ChoiceChip(label: Text(c.label), selected: _category == c.key, onSelected: (_) => Navigator.pop(ctx, 'cat:${c.key}')),
                ]),
              ),
            ]),
          ),
        );
      },
    );
    if (choice == null || !mounted) return;
    if (choice.startsWith('cat:')) {
      _category = choice == 'cat:' ? null : choice.substring(4);
      _reload();
    } else if (choice == 'newest') {
      await _browse.set(null);
    } else if (choice == 'change' || loc == null) {
      await _pickLocation();
    }
  }

  Future<void> _pickLocation() async {
    final res = await Navigator.of(context).push<LocationChoice>(
      MaterialPageRoute(builder: (_) => const LocationPickerPage(title: 'Browse near…')),
    );
    if (res?.location != null) await _browse.set(res!.location);
  }
}
