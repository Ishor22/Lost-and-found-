import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import '../api/api_client.dart';
import '../models.dart';
import '../state/browse_state.dart';
import '../theme.dart';
import '../utils.dart';

/// Opens "Select Area": province, then district, then municipality. Always chosen by hand, GPS is never used.
Future<void> showAreaSheet(BuildContext context) => showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      constraints: const BoxConstraints(maxWidth: 560),
      builder: (_) => const AreaSheet(),
    );

class AreaSheet extends StatefulWidget {
  const AreaSheet({super.key});
  @override
  State<AreaSheet> createState() => _AreaSheetState();
}

class _AreaSheetState extends State<AreaSheet> {
  static const _kinds = ['province', 'district', 'municipality'];
  static const _labels = ['Province', 'District', 'Municipality'];
  late final List<LocationItem?> _chosen;
  final List<List<LocationItem>?> _choices = [null, null, null]; // null = not loaded
  final _run = [0, 0, 0]; // answers for an outdated choice are ignored
  int? _failedAt;
  String _error = '';

  @override
  void initState() {
    super.initState();
    final area = context.read<BrowseState>().area;
    _chosen = [area?.province, area?.district, area?.municipality];
    _load(0);
  }

  /// Loads the choices of this level and of the levels below it: each depends on the one above.
  Future<void> _load(int from) async {
    setState(() => _failedAt = null);
    await Future.wait([for (var i = from; i < 3; i++) _fill(i)]);
  }

  Future<void> _fill(int i) async {
    final run = ++_run[i];
    final parent = i == 0 ? null : _chosen[i - 1];
    setState(() => _choices[i] = null);
    if (i > 0 && parent == null) return;
    try {
      final items = await context.read<ApiClient>().locations(parentId: parent?.id, kind: _kinds[i]);
      if (mounted && run == _run[i]) setState(() => _choices[i] = items);
    } catch (e) {
      if (mounted && run == _run[i]) setState(() { _failedAt = i < (_failedAt ?? 3) ? i : _failedAt; _error = errorText(e); });
    }
  }

  void _choose(int i, int? id) {
    setState(() {
      _chosen[i] = id == null ? null : _choices[i]!.firstWhere((l) => l.id == id);
      for (var k = i + 1; k < 3; k++) {
        _chosen[k] = null;
      }
    });
    if (i < 2) _load(i + 1);
  }

  void _apply(Area? area) {
    context.read<BrowseState>().setArea(area);
    Navigator.of(context).pop();
  }

  Widget _box(int i) {
    final items = _choices[i];
    final parent = i == 0 ? null : _chosen[i - 1];
    final first = items != null
        ? (i == 0 ? 'Choose a province' : 'All of ${parent!.name}')
        : i > 0 && parent == null
            ? 'Choose a ${_kinds[i - 1]} first'
            : _failedAt == null ? 'Loading…' : 'Not available';
    return Padding(
      padding: const EdgeInsets.only(top: 16),
      child: DropdownButtonFormField<int?>(
        key: ValueKey('$i-${parent?.id}-${items == null}'),
        isExpanded: true,
        initialValue: items == null ? null : _chosen[i]?.id,
        decoration: InputDecoration(labelText: _labels[i], floatingLabelBehavior: FloatingLabelBehavior.always),
        disabledHint: Text(first, overflow: TextOverflow.ellipsis),
        items: items == null
            ? null
            : [
                DropdownMenuItem(value: null, child: Text(first, overflow: TextOverflow.ellipsis)),
                for (final l in items) DropdownMenuItem(value: l.id, child: Text(l.name, overflow: TextOverflow.ellipsis)),
              ],
        onChanged: items == null ? null : (id) => _choose(i, id),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            const Text('Select Area', style: TextStyle(fontSize: 21, fontWeight: FontWeight.w700, color: AppColors.text)),
            for (var i = 0; i < 3; i++) _box(i),
            if (_failedAt != null)
              Row(children: [
                Expanded(child: Text(_error, style: const TextStyle(color: AppColors.danger))),
                TextButton(onPressed: () => _load(_failedAt!), child: const Text('Try again')),
              ]),
            const SizedBox(height: 20),
            FilledButton(
              onPressed: _chosen[0] == null ? null : () => _apply(Area(_chosen[0]!, _chosen[1], _chosen[2])),
              child: const Text('Show items'),
            ),
            const SizedBox(height: 10),
            OutlinedButton(onPressed: () => _apply(null), child: const Text('Show all areas')),
          ]),
        ),
      );
}

/// The button in the title band of the lists.
class AreaButton extends StatelessWidget {
  const AreaButton({super.key});
  @override
  Widget build(BuildContext context) => FilledButton.icon(
        style: FilledButton.styleFrom(
          backgroundColor: Colors.white,
          foregroundColor: AppColors.green,
          minimumSize: const Size(0, 44),
          padding: const EdgeInsets.fromLTRB(10, 0, 14, 0),
          textStyle: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
        ),
        onPressed: () => showAreaSheet(context),
        icon: const Icon(Icons.location_on, size: 20),
        label: const Text('Select Area'),
      );
}

/// Shows the chosen area under the title band, with a way to see everything again.
class ChosenArea extends StatelessWidget {
  const ChosenArea({super.key, required this.area, required this.side});
  final Area area;
  final double side;

  @override
  Widget build(BuildContext context) => Container(
        color: AppColors.selected,
        padding: EdgeInsets.fromLTRB(side + 18, 2, side + 8, 2),
        child: Row(children: [
          const Icon(Icons.location_on, size: 20, color: AppColors.greenDark),
          const SizedBox(width: 8),
          Expanded(child: Text(area.label, style: const TextStyle(fontSize: 16, height: 1.3, fontWeight: FontWeight.w700, color: AppColors.greenDark))),
          TextButton.icon(
            style: TextButton.styleFrom(textStyle: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
            onPressed: () => context.read<BrowseState>().setArea(null),
            icon: const Icon(Icons.close, size: 20),
            label: const Text('Clear'),
          ),
        ]),
      );
}
