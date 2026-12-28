import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import '../models.dart';
import '../state/browse_state.dart';
import '../theme.dart';
import 'district_field.dart';

/// Opens "Select Area": a district and, when wanted, a specific location. Always chosen by hand, GPS is never used.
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
  late LocationItem? _district = context.read<BrowseState>().area?.district;
  final _place = TextEditingController();

  @override
  void initState() {
    super.initState();
    _place.text = context.read<BrowseState>().area?.place ?? '';
  }

  @override
  void dispose() {
    _place.dispose();
    super.dispose();
  }

  void _apply(Area? area) {
    context.read<BrowseState>().setArea(area);
    Navigator.of(context).pop();
  }

  void _show() {
    if (_district != null) _apply(Area(_district!, _place.text.trim().replaceAll(RegExp(r'\s+'), ' ')));
  }

  @override
  Widget build(BuildContext context) => Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom), // stays above the keyboard
        child: SafeArea(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              const Text('Select Area', style: TextStyle(fontSize: 21, fontWeight: FontWeight.w700, color: AppColors.text)),
              const SizedBox(height: 16),
              DistrictField(initialId: _district?.id, onChanged: (d) => setState(() => _district = d)),
              const SizedBox(height: 16),
              TextField(
                controller: _place,
                maxLength: 120,
                textInputAction: TextInputAction.done,
                onSubmitted: (_) => _show(),
                decoration: const InputDecoration(
                    labelText: 'Specific Location (optional)', hintText: 'e.g. New Baneshwor', helperText: 'An area, street, landmark or nearby place', counterText: ''),
              ),
              const SizedBox(height: 20),
              FilledButton(onPressed: _district == null ? null : _show, child: const Text('Show items')),
              const SizedBox(height: 10),
              OutlinedButton(onPressed: () => _apply(null), child: const Text('Clear Filter')),
            ]),
          ),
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
            label: const Text('Clear Filter'),
          ),
        ]),
      );
}
