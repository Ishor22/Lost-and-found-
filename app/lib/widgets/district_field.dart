import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import '../api/api_client.dart';
import '../models.dart';
import '../theme.dart';
import '../utils.dart';

/// Dropdown with all districts of Nepal, used by "Select Area" and by the posting form.
class DistrictField extends StatefulWidget {
  const DistrictField({super.key, this.initialId, required this.onChanged, this.validator});
  final int? initialId;
  final ValueChanged<LocationItem?> onChanged;
  final FormFieldValidator<int>? validator;
  @override
  State<DistrictField> createState() => _DistrictFieldState();
}

class _DistrictFieldState extends State<DistrictField> {
  List<LocationItem>? _items; // null = not loaded
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    if (_error != null) setState(() => _error = null);
    try {
      final items = await context.read<ApiClient>().districts();
      if (mounted) setState(() => _items = items);
    } catch (e) {
      if (mounted) setState(() => _error = errorText(e));
    }
  }

  @override
  Widget build(BuildContext context) {
    final items = _items;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      DropdownButtonFormField<int>(
        key: ValueKey(items == null),
        isExpanded: true,
        menuMaxHeight: 420,
        initialValue: items != null && items.any((d) => d.id == widget.initialId) ? widget.initialId : null,
        decoration: const InputDecoration(labelText: 'District *', floatingLabelBehavior: FloatingLabelBehavior.always),
        hint: const Text('Choose a district'),
        disabledHint: Text(_error == null ? 'Loading…' : 'Not available'),
        items: items == null ? null : [for (final d in items) DropdownMenuItem(value: d.id, child: Text(d.name, overflow: TextOverflow.ellipsis))],
        onChanged: items == null ? null : (id) => widget.onChanged(items.firstWhere((d) => d.id == id)),
        validator: widget.validator,
      ),
      if (_error != null)
        Row(children: [
          Expanded(child: Text(_error!, style: const TextStyle(color: AppColors.danger))),
          TextButton(onPressed: _load, child: const Text('Try again')),
        ]),
    ]);
  }
}
