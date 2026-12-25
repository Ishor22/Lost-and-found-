import 'dart:math' as math;
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import '../api/api_client.dart';
import '../models.dart';
import '../state/browse_state.dart';
import '../theme.dart';
import '../utils.dart';
import '../widgets/app_frame.dart';
import '../widgets/area_sheet.dart';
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

class _ListingListPageState extends State<ListingListPage> with WidgetsBindingObserver {
  final _scroll = ScrollController();
  final _search = TextEditingController();
  final List<Listing> _items = [];
  int _page = 1, _total = 0;
  bool _loading = false, _loadedOnce = false;
  int _request = 0; // answers to an outdated search or sort order are ignored
  String? _error, _category;
  int? _lastFrom;
  Area? _lastArea;
  late BrowseState _browse;

  @override
  void initState() {
    super.initState();
    _browse = context.read<BrowseState>();
    _lastFrom = _browse.location?.id;
    _lastArea = _browse.area;
    WidgetsBinding.instance.addObserver(this);
    _browse.addListener(_onBrowseChanged);
    _scroll.addListener(() {
      if (_scroll.position.pixels > _scroll.position.maxScrollExtent - 400) _load();
    });
    _reload();
  }

  void _onBrowseChanged() {
    if (_browse.location?.id != _lastFrom || _browse.area != _lastArea) {
      _lastArea = _browse.area;
      _lastFrom = _browse.location?.id;
      _reload();
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _freshen();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _browse.removeListener(_onBrowseChanged);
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

  Future<ListingPage> _ask(int page, [int pageSize = 20]) => context.read<ApiClient>().listings(
        type: widget.type, q: _search.text.trim(), category: _category, from: _browse.location?.id, area: _browse.area, page: page, pageSize: pageSize);

  /// Shows what changed elsewhere (for example on the website) without losing the place in the list.
  Future<void> _freshen() async {
    final pages = _page - 1, request = _request;
    if (_loading || pages < 1 || pages > 2) return;
    try {
      final res = await _ask(1, pages * 20);
      if (!mounted || request != _request || _page - 1 != pages) return;
      setState(() {
        _items..clear()..addAll(res.items);
        _total = res.total;
      });
    } catch (_) {/* the list on screen stays */}
  }

  Future<void> _load() async {
    if (_loading || (_loadedOnce && !_hasMore)) return;
    final request = _request;
    setState(() => _loading = true);
    try {
      final res = await _ask(_page);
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
    final area = context.select<BrowseState, Area?>((b) => b.area);
    return RefreshIndicator(
      onRefresh: _reload,
      child: CustomScrollView(
        controller: _scroll,
        physics: const AlwaysScrollableScrollPhysics(),
        slivers: [
          SliverToBoxAdapter(child: _header(side)),
          if (area != null) SliverToBoxAdapter(child: ChosenArea(area: area, side: side)),
          SliverPadding(
            padding: EdgeInsets.symmetric(horizontal: side),
            sliver: SliverToBoxAdapter(child: _sectionRow()),
          ),
          SliverPadding(padding: EdgeInsets.fromLTRB(side + 10, 2, side + 10, 92), sliver: _list()), // bottom: the last card can be scrolled clear of the + button
        ],
      ),
    );
  }

  Widget _header(double side) {
    return PageBand(
      side: side,
      title: _isFound ? 'Found Items' : 'Lost Items',
      subtitle: _isFound ? 'Find something that belongs to you.' : 'Search for something you’ve lost.',
      action: const AreaButton(),
      search: BandSearch(controller: _search, hint: _isFound ? 'Search found items…' : 'Search lost items…', onSearch: _reload),
    );
  }

  /// The label always states the order really used: distance needs an area chosen by the user (GPS is never used).
  Widget _sectionRow() {
    final nearby = context.watch<BrowseState>().location != null;
    return SectionRow(
      title: _isFound ? 'Recently Found' : 'Recently Lost',
      choice: nearby ? 'Nearby first' : 'Newest first',
      filtered: _category != null,
      onChoose: _sortSheet,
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
      final area = _browse.area;
      return SliverToBoxAdapter(
        child: Column(children: [
          const SizedBox(height: 56),
          const Icon(Icons.inbox_outlined, size: 48, color: AppColors.green),
          Padding(
            padding: const EdgeInsets.all(16),
            child: Text(area == null ? 'No items found yet.' : 'No ${widget.type} items in ${area.name} yet.', textAlign: TextAlign.center),
          ),
          if (area != null)
            OutlinedButton(style: OutlinedButton.styleFrom(minimumSize: const Size(160, 48)), onPressed: () => _browse.setArea(null), child: const Text('Show all areas')),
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
    if (mounted) deleted == true ? _reload() : _freshen(); // it may have been edited or closed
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
              option('nearby', Icons.location_on, 'Nearby first', loc == null ? 'Choose a place near you' : 'Near ${loc.name}', loc != null),
              if (loc != null) option('change', Icons.edit_location_alt_outlined, 'Change place', null, false),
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
