import 'dart:async';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import '../api/api_client.dart';
import '../models.dart';
import '../utils.dart';

class LocationChoice {
  LocationChoice({this.location, this.customPlace});
  final LocationItem? location;
  final String? customPlace;
}

/// Pick a place by searching or by drilling down Province > District > Municipality/Place.
/// No GPS: this is always a manual choice. When [allowCustom] is set the user may type a place name instead.
class LocationPickerPage extends StatefulWidget {
  const LocationPickerPage({super.key, required this.title, this.allowCustom = false});
  final String title;
  final bool allowCustom;
  @override
  State<LocationPickerPage> createState() => _LocationPickerPageState();
}

class _LocationPickerPageState extends State<LocationPickerPage> {
  final _search = TextEditingController();
  Timer? _debounce;
  final List<LocationItem> _trail = [];
  List<LocationItem> _items = [];
  bool _loading = true;
  String? _error;
  bool get _searching => _search.text.trim().length >= 2;

  @override
  void initState() {
    super.initState();
    _loadChildren();
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  Future<void> _run(Future<List<LocationItem>> Function(ApiClient api) fn) async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final r = await fn(context.read<ApiClient>());
      if (mounted) setState(() => _items = r);
    } catch (e) {
      if (mounted) setState(() => _error = errorText(e));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _loadChildren() => _run((api) => api.locations(parentId: _trail.isEmpty ? null : _trail.last.id));

  void _onSearch(String v) {
    setState(() {});
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 300), () => _searching ? _run((api) => api.locations(search: v.trim())) : _loadChildren());
  }

  void _open(LocationItem l) {
    if (l.kind == 'place') return _choose(l);
    _trail.add(l);
    _loadChildren();
  }

  void _choose(LocationItem l) {
    final path = _trail.map((e) => e.name).toList();
    final label = _searching ? l.label : [l.name, ...path.reversed].join(', ');
    Navigator.of(context).pop(LocationChoice(location: LocationItem(id: l.id, kind: l.kind, name: l.name, path: label, hasCoordinates: l.hasCoordinates)));
  }

  Future<void> _custom() async {
    final c = TextEditingController(text: _searching ? _search.text.trim() : '');
    final name = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Enter a place name'),
        content: TextField(controller: c, autofocus: true, maxLength: 120, decoration: const InputDecoration(hintText: 'e.g. Near the blue tea shop, Dillibazar')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(style: FilledButton.styleFrom(minimumSize: const Size(80, 40)), onPressed: () => Navigator.pop(ctx, c.text.trim()), child: const Text('Use this')),
        ],
      ),
    );
    if (name != null && name.isNotEmpty && mounted) Navigator.of(context).pop(LocationChoice(customPlace: name));
  }

  @override
  Widget build(BuildContext context) {
    final canGoBack = _trail.isNotEmpty && !_searching;
    return PopScope(
      canPop: !canGoBack,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && canGoBack) {
          _trail.removeLast();
          _loadChildren();
        }
      },
      child: Scaffold(
        appBar: AppBar(title: Text(widget.title)),
        body: Column(children: [
          Padding(
            padding: const EdgeInsets.all(12),
            child: TextField(
              controller: _search,
              decoration: const InputDecoration(hintText: 'Search a place, municipality or district', prefixIcon: Icon(Icons.search)),
              onChanged: _onSearch,
            ),
          ),
          if (!_searching && _trail.isNotEmpty)
            ListTile(
              dense: true,
              tileColor: Theme.of(context).colorScheme.primaryContainer.withValues(alpha: 0.4),
              leading: const Icon(Icons.check_circle_outline),
              title: Text('Use ${_trail.last.name}'),
              subtitle: Text(_trail.map((e) => e.name).join(' › ')),
              onTap: () => _choose(_trail.last),
            ),
          Expanded(child: _list()),
          if (widget.allowCustom)
            SafeArea(
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: OutlinedButton.icon(onPressed: _custom, icon: const Icon(Icons.edit_location_alt_outlined), label: const Text("Can't find it? Type a place name")),
              ),
            ),
        ]),
      ),
    );
  }

  Widget _list() {
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_error != null) return Center(child: Padding(padding: const EdgeInsets.all(16), child: Text(_error!)));
    if (_items.isEmpty) return const Center(child: Text('No matching places.'));
    return ListView.builder(
      itemCount: _items.length,
      itemBuilder: (_, i) {
        final l = _items[i];
        return ListTile(
          leading: Icon(switch (l.kind) { 'place' => Icons.place_outlined, 'municipality' => Icons.location_city, _ => Icons.map_outlined }),
          title: Text(l.name),
          subtitle: _searching ? Text(l.label) : Text(l.kind),
          trailing: _searching || l.kind == 'place' ? null : const Icon(Icons.chevron_right),
          onTap: () => _searching ? _choose(l) : _open(l),
        );
      },
    );
  }
}
