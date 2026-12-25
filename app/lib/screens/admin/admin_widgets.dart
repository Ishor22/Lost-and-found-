import 'package:material_ui/material_ui.dart';
import '../../theme.dart';
import '../../utils.dart';
import '../../widgets/app_frame.dart';

String plural(int n, String word) => '$n $word${n == 1 ? '' : 's'}';

final warnButton = OutlinedButton.styleFrom(foregroundColor: AppColors.danger, side: const BorderSide(color: AppColors.danger, width: 1.5));

class LoadingBox extends StatelessWidget {
  const LoadingBox({super.key});
  @override
  Widget build(BuildContext context) => const Padding(padding: EdgeInsets.only(top: 72), child: Center(child: CircularProgressIndicator()));
}

class ErrorBox extends StatelessWidget {
  const ErrorBox(this.message, {super.key, required this.onRetry});
  final String message;
  final VoidCallback onRetry;
  @override
  Widget build(BuildContext context) => Column(children: [
        const SizedBox(height: 56),
        const Icon(Icons.cloud_off, size: 48, color: AppColors.green),
        Padding(padding: const EdgeInsets.all(16), child: Text(message, textAlign: TextAlign.center)),
        FilledButton(style: FilledButton.styleFrom(minimumSize: const Size(160, 48)), onPressed: onRetry, child: const Text('Try again')),
      ]);
}

/// A question at the bottom of the screen. Returns null when cancelled, otherwise the text typed
/// ('' when there is no text field).
Future<String?> askSheet(BuildContext context, {required String title, String? text, required String ok, bool danger = false, String? input, int min = 0}) =>
    showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      builder: (_) => _AskSheet(title: title, text: text, ok: ok, danger: danger, input: input, min: min),
    );

class _AskSheet extends StatefulWidget {
  const _AskSheet({required this.title, this.text, required this.ok, required this.danger, this.input, required this.min});
  final String title, ok;
  final String? text, input;
  final bool danger;
  final int min;
  @override
  State<_AskSheet> createState() => _AskSheetState();
}

class _AskSheetState extends State<_AskSheet> {
  final _field = TextEditingController();
  String? _error;

  @override
  void dispose() {
    _field.dispose();
    super.dispose();
  }

  void _submit() {
    final answer = _field.text.trim();
    if (answer.length < widget.min) return setState(() => _error = 'Enter at least ${widget.min} characters');
    Navigator.of(context).pop(answer);
  }

  @override
  Widget build(BuildContext context) => Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
        child: SafeArea(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(20, 22, 20, 20),
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text(widget.title, style: const TextStyle(fontSize: 21, fontWeight: FontWeight.w700, color: AppColors.text)),
              const SizedBox(height: 8),
              if (widget.text != null) Text(widget.text!, style: const TextStyle(fontSize: 16, height: 1.4, color: AppColors.textMuted)),
              if (widget.input != null) ...[
                const SizedBox(height: 14),
                TextField(controller: _field, maxLength: 300, autofocus: true, onSubmitted: (_) => _submit(),
                    decoration: InputDecoration(labelText: widget.input, errorText: _error, counterText: '')),
              ],
              const SizedBox(height: 16),
              Row(children: [
                Expanded(child: OutlinedButton(onPressed: () => Navigator.of(context).pop(), child: const Text('Cancel'))),
                const SizedBox(width: 14),
                Expanded(
                  child: FilledButton(
                    style: widget.danger ? FilledButton.styleFrom(backgroundColor: AppColors.danger) : null,
                    onPressed: _submit,
                    child: Text(widget.ok, textAlign: TextAlign.center),
                  ),
                ),
              ]),
            ]),
          ),
        ),
      );
}

/// Pick one of several values; returns null when nothing was chosen.
Future<String?> chooseSheet(BuildContext context, Map<String, String> options, String current) => showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      builder: (ctx) => SafeArea(
        child: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            for (final o in options.entries)
              ListTile(
                title: Text(o.value),
                trailing: o.key == current ? const Icon(Icons.check, color: AppColors.green) : null,
                onTap: () => Navigator.pop(ctx, o.key),
              ),
          ]),
        ),
      ),
    );

/// Runs an admin action and shows the result or the server's error. Returns true when it worked.
mixin AdminActions<T extends StatefulWidget> on State<T> {
  bool busy = false;
  Future<bool> run(Future<String?> Function() action) async {
    setState(() => busy = true);
    try {
      final done = await action();
      if (done != null && mounted) showSnack(context, done);
      return true;
    } catch (e) {
      if (mounted) showSnack(context, errorText(e));
      return false;
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }
}

/// Searchable list that loads more while scrolling. The server sends 50 items at a time.
class AdminList<E> extends StatefulWidget {
  const AdminList({super.key, required this.title, required this.subtitle, required this.heading, required this.hint, required this.fetch,
    required this.item, required this.emptyIcon, required this.emptyText, this.choice, this.onChoose, this.top, this.initialSearch = ''});
  final String title, subtitle, heading, hint, emptyText, initialSearch;
  final IconData emptyIcon;
  final Future<List<E>> Function(String search, int page) fetch;
  final Widget Function(E) item;
  final String? choice;
  final VoidCallback? onChoose;
  final Widget? top;
  @override
  State<AdminList<E>> createState() => AdminListState<E>();
}

class AdminListState<E> extends State<AdminList<E>> {
  static const pageSize = 50;
  final _scroll = ScrollController();
  late final _search = TextEditingController(text: widget.initialSearch);
  List<E>? _items;
  int _page = 1, _request = 0;
  bool _loading = false, _more = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _scroll.addListener(() {
      if (_more && !_loading && _error == null && _scroll.position.pixels > _scroll.position.maxScrollExtent - 400) _load(false);
    });
    reload();
  }

  @override
  void dispose() {
    _scroll.dispose();
    _search.dispose();
    super.dispose();
  }

  /// Reads the list again and keeps the old items visible until the answer arrives.
  Future<void> reload() => _load(true);

  Future<void> _load(bool reset) async {
    final request = ++_request; // answers to an outdated search are ignored
    if (reset) _page = 1;
    setState(() { _loading = true; _error = null; });
    try {
      final got = await widget.fetch(_search.text.trim(), _page);
      if (!mounted || request != _request) return;
      setState(() {
        _items = [if (!reset) ...?_items, ...got];
        _page++;
        _more = got.length == pageSize;
      });
    } catch (e) {
      if (mounted && request == _request) setState(() { _error = errorText(e); if (reset) _items = null; });
    } finally {
      if (mounted && request == _request) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final side = sideSpace(context);
    final items = _items;
    return RefreshIndicator(
      onRefresh: reload,
      child: CustomScrollView(controller: _scroll, physics: const AlwaysScrollableScrollPhysics(), slivers: [
        SliverToBoxAdapter(child: PageBand(side: side, title: widget.title, subtitle: widget.subtitle, search: BandSearch(controller: _search, hint: widget.hint, onSearch: reload))),
        SliverPadding(
          padding: EdgeInsets.symmetric(horizontal: side),
          sliver: SliverToBoxAdapter(child: SectionRow(title: widget.heading, choice: widget.choice, onChoose: widget.onChoose)),
        ),
        if (widget.top != null) SliverPadding(padding: EdgeInsets.fromLTRB(side + 10, 2, side + 10, 8), sliver: SliverToBoxAdapter(child: widget.top)),
        SliverPadding(
          padding: EdgeInsets.fromLTRB(side + 10, 2, side + 10, 16),
          sliver: items == null
              ? SliverToBoxAdapter(child: _error == null ? const LoadingBox() : ErrorBox(_error!, onRetry: reload))
              : items.isEmpty
                  ? SliverToBoxAdapter(child: EmptyBox(widget.emptyIcon, _search.text.trim().isEmpty ? widget.emptyText : 'Nothing matches your search.'))
                  : SliverList.separated(
                      itemCount: items.length + (_more ? 1 : 0),
                      separatorBuilder: (_, _) => const SizedBox(height: 10),
                      itemBuilder: (_, i) => i < items.length
                          ? widget.item(items[i])
                          : Padding(
                              padding: const EdgeInsets.all(16),
                              child: Center(child: _error == null ? const CircularProgressIndicator() : TextButton(onPressed: () => _load(false), child: const Text('Try again'))),
                            ),
                    ),
        ),
      ]),
    );
  }
}

class EmptyBox extends StatelessWidget {
  const EmptyBox(this.icon, this.text, {super.key});
  final IconData icon;
  final String text;
  @override
  Widget build(BuildContext context) => Column(children: [
        const SizedBox(height: 56),
        Icon(icon, size: 48, color: AppColors.green),
        Padding(padding: const EdgeInsets.all(16), child: Text(text, textAlign: TextAlign.center)),
      ]);
}
