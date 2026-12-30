import 'dart:async';
import 'dart:math' as math;
import 'package:material_ui/material_ui.dart';
import '../theme.dart';
import 'cube_icon.dart';
import 'legal_links.dart';

// The page frame shared by the user view and the admin view, so both always look the same.

/// Space left and right that keeps the content readable on tablets and in landscape.
double sideSpace(BuildContext context) => math.max(0.0, (MediaQuery.sizeOf(context).width - 720) / 2);

/// App bar of the main pages: menu, name and profile icon.
AppBar homeBar({required String tooltip, required VoidCallback onAccount, int unread = 0}) => AppBar(
      toolbarHeight: 60,
      centerTitle: true,
      title: const Text('FOUND & LOST', style: TextStyle(fontSize: 22)),
      iconTheme: const IconThemeData(color: Colors.white, size: 30),
      actionsIconTheme: const IconThemeData(color: Colors.white, size: 34),
      actions: [
        IconButton(
          tooltip: tooltip,
          icon: Badge(isLabelVisible: unread > 0, label: Text('$unread'), child: const Icon(Icons.account_circle)),
          onPressed: onAccount,
        ),
        const SizedBox(width: 6),
      ],
    );

/// Side menu: green header with the logo, the entries and the footer.
class AppDrawer extends StatelessWidget {
  const AppDrawer({super.key, required this.tagline, required this.items});
  final String tagline;
  final List<Widget> items;

  @override
  Widget build(BuildContext context) {
    final media = MediaQuery.of(context);
    return Drawer(
      width: math.min(media.size.width * 0.75, 304),
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(),
      // Everything scrolls together, so all entries can be reached on short screens (landscape).
      child: CustomScrollView(slivers: [
        SliverToBoxAdapter(
          child: Container(
            color: AppColors.green,
            padding: EdgeInsets.fromLTRB(16, media.padding.top + 28, 16, 22),
            child: Column(children: [
              const CubeIcon(size: 68, color: Colors.white),
              const SizedBox(height: 8),
              const FittedBox(child: Text('FOUND & LOST', style: TextStyle(color: Colors.white, fontSize: 25, fontWeight: FontWeight.w700))),
              const SizedBox(height: 2),
              Text(tagline, textAlign: TextAlign.center, style: const TextStyle(color: Colors.white, fontSize: 14)),
            ]),
          ),
        ),
        SliverPadding(
          padding: const EdgeInsets.fromLTRB(10, 14, 10, 14),
          sliver: SliverToBoxAdapter(child: Column(spacing: 4, children: items)),
        ),
        const SliverFillRemaining(
          hasScrollBody: false,
          child: Column(mainAxisAlignment: MainAxisAlignment.end, children: [
            Divider(height: 1, indent: 20, endIndent: 20, color: AppColors.border),
            SafeArea(
              top: false,
              child: Column(children: [
              Padding(
                padding: EdgeInsets.fromLTRB(24, 20, 24, 4),
                child: Row(children: [
                  Icon(Icons.favorite, color: AppColors.green, size: 22),
                  SizedBox(width: 14),
                  Expanded(child: Text('Powered by Found & Lost', style: TextStyle(fontSize: 14, color: AppColors.text))),
                ]),
              ),
              LegalLinks(),
              ]),
            ),
          ]),
        ),
      ]),
    );
  }
}

typedef StateIcon = Widget Function(bool selected, Color color);
StateIcon drawerIcon(IconData icon) => (_, color) => Icon(icon, size: 32, color: color);
StateIcon cubeOrSearch(String type) => type == 'found' ? (selected, color) => CubeIcon(size: 30, color: color, filled: selected) : drawerIcon(Icons.search);

/// Entry of the side menu. Closes the menu before [onTap] runs.
class DrawerItem extends StatelessWidget {
  const DrawerItem({super.key, required this.icon, required this.label, required this.onTap, this.selected = false});
  final StateIcon icon;
  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final color = selected ? AppColors.green : AppColors.text;
    return ListTile(
      leading: icon(selected, color),
      title: Text(label, style: TextStyle(fontSize: 17, color: color, fontWeight: selected ? FontWeight.w700 : FontWeight.w500)),
      trailing: selected ? const Icon(Icons.check, color: AppColors.green, size: 28) : null,
      selected: selected,
      selectedTileColor: AppColors.selected,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      contentPadding: const EdgeInsets.symmetric(horizontal: 14),
      onTap: () {
        Navigator.of(context).pop();
        onTap();
      },
    );
  }
}

/// Bottom bar that switches between found and lost.
class FoundLostTabs extends StatelessWidget {
  const FoundLostTabs({super.key, required this.selected, required this.labels, required this.onSelect});
  final String selected;
  final (String found, String lost) labels;
  final ValueChanged<String> onSelect;

  @override
  Widget build(BuildContext context) => Material(
        color: Colors.white,
        child: DecoratedBox(
          decoration: const BoxDecoration(border: Border(top: BorderSide(color: AppColors.border))),
          child: SafeArea(
            top: false,
            child: SizedBox(height: 56, child: Row(children: [_tab('found', labels.$1), _tab('lost', labels.$2)])),
          ),
        ),
      );

  Widget _tab(String type, String label) {
    final on = selected == type;
    final color = on ? AppColors.green : AppColors.textMuted;
    return Expanded(
      child: Semantics(
        button: true,
        selected: on,
        child: InkWell(
          onTap: () => onSelect(type),
          child: Center(
            child: FittedBox(
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                if (type == 'found') ...[CubeIcon(size: 26, color: color, filled: on), const SizedBox(width: 10)],
                if (type == 'lost' && on) ...[Icon(Icons.search, size: 28, color: color), const SizedBox(width: 8)],
                Text(label, style: TextStyle(fontSize: 16, color: color, fontWeight: on ? FontWeight.w700 : FontWeight.w500)),
                if (type == 'lost') ...[const SizedBox(width: 6), Icon(Icons.arrow_forward, size: 22, color: color)],
              ]),
            ),
          ),
        ),
      ),
    );
  }
}

/// Dark green area with the page title and, on lists, the search field.
class PageBand extends StatelessWidget {
  const PageBand({super.key, required this.side, required this.title, required this.subtitle, this.search, this.action});
  final double side;
  final String title, subtitle;
  final Widget? search;

  /// Button at the top right.
  final Widget? action;

  Widget get _title => Text(title, style: const TextStyle(color: Colors.white, fontSize: 38, height: 1.2, fontWeight: FontWeight.w700));

  @override
  Widget build(BuildContext context) => Container(
        width: double.infinity,
        color: AppColors.greenDark,
        padding: EdgeInsets.fromLTRB(side + 18, 10, side + 18, 14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          if (action == null)
            _title
          else
            Row(children: [
              Expanded(child: FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: _title)),
              const SizedBox(width: 10),
              action!,
            ]),
          const SizedBox(height: 4),
          Text(subtitle, style: const TextStyle(color: Colors.white, fontSize: 17)),
          if (search != null) ...[const SizedBox(height: 18), search!] else const SizedBox(height: 4),
        ]),
      );
}

/// White search field. Searches shortly after typing stops.
class BandSearch extends StatefulWidget {
  const BandSearch({super.key, required this.controller, required this.hint, required this.onSearch});
  final TextEditingController controller;
  final String hint;
  final VoidCallback onSearch;
  @override
  State<BandSearch> createState() => _BandSearchState();
}

class _BandSearchState extends State<BandSearch> {
  Timer? _debounce;

  @override
  void dispose() {
    _debounce?.cancel();
    super.dispose();
  }

  void _now() {
    _debounce?.cancel();
    widget.onSearch();
  }

  @override
  Widget build(BuildContext context) => TextField(
        controller: widget.controller,
        textInputAction: TextInputAction.search,
        style: const TextStyle(fontSize: 17, color: AppColors.text),
        decoration: InputDecoration(
          filled: true,
          fillColor: Colors.white,
          hintText: widget.hint,
          hintStyle: const TextStyle(fontSize: 17, color: Color(0xFF6A726D)),
          contentPadding: const EdgeInsets.symmetric(vertical: 15),
          border: OutlineInputBorder(borderRadius: BorderRadius.circular(18), borderSide: BorderSide.none),
          prefixIcon: const Padding(padding: EdgeInsets.only(left: 14, right: 12), child: Icon(Icons.search, size: 30, color: AppColors.text)),
          suffixIcon: widget.controller.text.isEmpty
              ? null
              : IconButton(tooltip: 'Clear search', icon: const Icon(Icons.clear), onPressed: () => setState(() { widget.controller.clear(); _now(); })),
        ),
        onChanged: (_) {
          setState(() {});
          _debounce?.cancel();
          _debounce = Timer(const Duration(milliseconds: 400), widget.onSearch);
        },
        onSubmitted: (_) => _now(),
      );
}

/// Heading above a list, with the current order or filter at the right.
class SectionRow extends StatelessWidget {
  const SectionRow({super.key, required this.title, this.choice, this.filtered = false, this.onChoose});
  final String title;
  final String? choice;
  final bool filtered;
  final VoidCallback? onChoose;

  @override
  Widget build(BuildContext context) => Padding(
        padding: choice == null ? const EdgeInsets.fromLTRB(18, 14, 18, 8) : const EdgeInsets.fromLTRB(18, 4, 8, 0),
        child: Row(children: [
          Expanded(child: Text(title, style: const TextStyle(fontSize: 21, fontWeight: FontWeight.w700, color: AppColors.text))),
          if (choice != null)
            TextButton(
              onPressed: onChoose,
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                if (filtered) const Padding(padding: EdgeInsets.only(right: 4), child: Icon(Icons.filter_alt, size: 16)),
                Text(choice!, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
                const Icon(Icons.arrow_drop_down),
              ]),
            ),
        ]),
      );
}
