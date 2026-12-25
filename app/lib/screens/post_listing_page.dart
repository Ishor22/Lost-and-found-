import 'package:material_ui/material_ui.dart';
import 'package:image_picker/image_picker.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';
import '../api/api_client.dart';
import '../models.dart';
import '../state/auth_state.dart';
import '../state/browse_state.dart';
import '../utils.dart';
import 'location_picker_page.dart';

String postTitle(String type) => type == 'lost' ? 'Post Lost Item' : 'Post Found Item';

/// Opens the form for [type], after the login when needed. Returns true when an item was posted, null when the login was cancelled.
Future<bool?> openPostForm(BuildContext context, String type) async {
  if (!await ensureLoggedIn(context, reason: 'Log in or create an account to post an item.') || !context.mounted) return null;
  return await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => PostListingPage(type: type))) ?? false;
}

/// Create a lost/found listing, or edit an existing one when [existing] is given.
class PostListingPage extends StatefulWidget {
  const PostListingPage({super.key, required this.type, this.existing});
  final String type;
  final Listing? existing;
  @override
  State<PostListingPage> createState() => _PostListingPageState();
}

class _PostListingPageState extends State<PostListingPage> {
  final _form = GlobalKey<FormState>();
  late final _title = TextEditingController(text: widget.existing?.title);
  late final _desc = TextEditingController(text: widget.existing?.description);
  late final _phone = TextEditingController(text: widget.existing?.phone);
  String _category = 'other';
  String _pref = 'message';
  bool _showPhone = true;
  DateTime? _date;
  XFile? _image;
  bool _removeImage = false, _busy = false;
  LocationItem? _location;
  String? _customPlace;
  bool _locationTouched = false;
  String? _error;

  bool get _editing => widget.existing != null;
  bool get _isLost => widget.type == 'lost';

  @override
  void initState() {
    super.initState();
    if (_phone.text.isEmpty) _phone.text = context.read<AuthState>().user?.phone ?? ''; // the number of the account
    final e = widget.existing;
    if (e != null) {
      _category = e.category;
      _pref = e.contactPreference;
      _showPhone = e.showPhone ?? true;
      _date = e.eventDate == null ? null : DateTime.tryParse(e.eventDate!);
      _customPlace = e.customPlace;
    }
  }

  @override
  void dispose() {
    _title.dispose();
    _desc.dispose();
    _phone.dispose();
    super.dispose();
  }

  String? get _locationText {
    if (_locationTouched) return _location?.label ?? _customPlace;
    return widget.existing?.locationLabel;
  }

  Future<void> _pickImage(ImageSource src) async {
    final f = await ImagePicker().pickImage(source: src, maxWidth: 1600, imageQuality: 85);
    if (f != null) setState(() { _image = f; _removeImage = false; });
  }

  Future<void> _pickLocation() async {
    final r = await Navigator.of(context).push<LocationChoice>(MaterialPageRoute(
        builder: (_) => LocationPickerPage(title: _isLost ? 'Where did you lose it?' : 'Where did you find it?', allowCustom: true)));
    if (r != null) setState(() { _location = r.location; _customPlace = r.customPlace; _locationTouched = true; });
  }

  Future<void> _pickDate() async {
    final now = DateTime.now();
    final d = await showDatePicker(context: context, initialDate: _date ?? now, firstDate: DateTime(now.year - 2), lastDate: now);
    if (d != null) setState(() => _date = d);
  }

  Future<void> _submit() async {
    if (!_form.currentState!.validate()) return;
    setState(() { _busy = true; _error = null; });
    final fields = <String, String>{
      'title': _title.text.trim(),
      'category': _category,
      'description': _desc.text.trim(),
      'contactPreference': _pref,
      'phone': _pref == 'message' ? '' : _phone.text.trim(),
      'showPhone': (_pref == 'phone' || (_pref == 'both' && _showPhone)).toString(),
      'eventDate': _date == null ? '' : DateFormat('yyyy-MM-dd').format(_date!),
    };
    if (!_editing) fields['type'] = widget.type;
    if (!_editing || _locationTouched) {
      fields['locationId'] = _location?.id.toString() ?? '';
      fields['customPlace'] = _customPlace ?? '';
    }
    if (_editing && _removeImage && _image == null) fields['removeImage'] = 'true';
    try {
      final api = context.read<ApiClient>();
      if (_editing) {
        await api.multipart('PATCH', '/listings/${widget.existing!.id}', fields, _image);
      } else {
        final browse = context.read<BrowseState>();
        final posted = Listing.fromJson((await api.multipart('POST', '/listings', fields, _image))['listing']);
        // Otherwise the new item would be missing from the list.
        if (!(browse.area?.contains(posted) ?? true)) await browse.setArea(null);
      }
      if (mounted) Navigator.of(context).pop(true);
    } catch (e) {
      if (mounted) setState(() => _error = errorText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final needsPhone = _pref != 'message';
    final hasExistingImage = _editing && widget.existing!.thumbUrl != null && !_removeImage && _image == null;
    return Scaffold(
      appBar: AppBar(title: Text(_editing ? 'Edit listing' : postTitle(widget.type))),
      body: SafeArea(
        child: Form(
          key: _form,
          child: ListView(padding: const EdgeInsets.all(16), children: [
            TextFormField(
              controller: _title,
              textCapitalization: TextCapitalization.sentences,
              maxLength: 120,
              decoration: const InputDecoration(labelText: 'Item name *', hintText: 'e.g. Black leather wallet'),
              validator: (v) => (v ?? '').trim().length < 2 ? 'Please enter the item name' : null,
            ),
            const SizedBox(height: 4),
            _photo(t, hasExistingImage),
            const SizedBox(height: 16),
            DropdownButtonFormField<String>(
              initialValue: _category,
              decoration: const InputDecoration(labelText: 'Category'),
              items: [for (final c in categories) DropdownMenuItem(value: c.key, child: Text(c.label))],
              onChanged: (v) => setState(() => _category = v ?? 'other'),
            ),
            const SizedBox(height: 16),
            TextFormField(
              controller: _desc,
              minLines: 3,
              maxLines: 6,
              maxLength: 2000,
              textCapitalization: TextCapitalization.sentences,
              decoration: const InputDecoration(labelText: 'Description (optional)', hintText: 'Colour, brand, marks, what was inside…', alignLabelWithHint: true),
            ),
            const SizedBox(height: 8),
            _tile(Icons.place_outlined, 'Location (optional)', _locationText ?? 'Choose a place or type one', _pickLocation,
                trailing: _locationText == null ? null : IconButton(icon: const Icon(Icons.close), onPressed: () => setState(() { _location = null; _customPlace = null; _locationTouched = true; }))),
            const SizedBox(height: 12),
            _tile(Icons.event_outlined, _isLost ? 'Date lost (optional)' : 'Date found (optional)', _date == null ? 'Choose a date' : DateFormat.yMMMd().format(_date!), _pickDate,
                trailing: _date == null ? null : IconButton(icon: const Icon(Icons.close), onPressed: () => setState(() => _date = null))),
            const SizedBox(height: 20),
            Text('How should people contact you?', style: t.textTheme.titleSmall),
            const SizedBox(height: 8),
            SegmentedButton<String>(
              segments: const [
                ButtonSegment(value: 'message', icon: Icon(Icons.chat_bubble_outline), label: Text('Message')),
                ButtonSegment(value: 'phone', icon: Icon(Icons.call_outlined), label: Text('Phone')),
                ButtonSegment(value: 'both', icon: Icon(Icons.swap_horiz), label: Text('Both')),
              ],
              selected: {_pref},
              onSelectionChanged: (s) => setState(() => _pref = s.first),
            ),
            if (needsPhone) ...[
              const SizedBox(height: 12),
              TextFormField(
                controller: _phone,
                keyboardType: TextInputType.phone,
                decoration: const InputDecoration(labelText: 'Phone number *', prefixIcon: Icon(Icons.call_outlined)),
                validator: (v) => RegExp(r'^\+?[0-9][0-9\s-]{6,16}$').hasMatch((v ?? '').trim()) ? null : 'Enter a valid phone number',
              ),
              if (_pref == 'both')
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Show my number publicly'),
                  subtitle: const Text('If off, people can only message you.'),
                  value: _showPhone,
                  onChanged: (v) => setState(() => _showPhone = v),
                ),
            ],
            if (_error != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(_error!, style: TextStyle(color: t.colorScheme.error))),
            const SizedBox(height: 20),
            FilledButton(
              onPressed: _busy ? null : _submit,
              child: _busy ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2)) : Text(_editing ? 'Save changes' : 'Post'),
            ),
          ]),
        ),
      ),
    );
  }

  Widget _photo(ThemeData t, bool hasExistingImage) {
    Widget preview;
    if (_image != null) {
      preview = FutureBuilder(
        future: _image!.readAsBytes(),
        builder: (_, s) => s.hasData ? Image.memory(s.data!, fit: BoxFit.cover) : const SizedBox(),
      );
    } else if (hasExistingImage) {
      preview = Image.network(widget.existing!.thumbUrl!, fit: BoxFit.cover);
    } else {
      preview = Icon(Icons.add_a_photo_outlined, color: t.colorScheme.outline, size: 32);
    }
    return Row(children: [
      ClipRRect(borderRadius: BorderRadius.circular(12), child: SizedBox(width: 96, height: 96, child: ColoredBox(color: t.colorScheme.surfaceContainerHighest, child: Center(child: preview)))),
      const SizedBox(width: 12),
      Expanded(
        child: Wrap(spacing: 8, children: [
          OutlinedButton.icon(style: OutlinedButton.styleFrom(minimumSize: const Size(0, 40)), onPressed: () => _pickImage(ImageSource.gallery), icon: const Icon(Icons.photo_library_outlined), label: const Text('Gallery')),
          OutlinedButton.icon(style: OutlinedButton.styleFrom(minimumSize: const Size(0, 40)), onPressed: () => _pickImage(ImageSource.camera), icon: const Icon(Icons.photo_camera_outlined), label: const Text('Camera')),
          if (_image != null || hasExistingImage)
            TextButton(onPressed: () => setState(() { _image = null; _removeImage = true; }), child: const Text('Remove photo')),
        ]),
      ),
    ]);
  }

  Widget _tile(IconData icon, String label, String value, VoidCallback onTap, {Widget? trailing}) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: InputDecorator(
        decoration: InputDecoration(labelText: label, prefixIcon: Icon(icon), suffixIcon: trailing),
        child: Text(value, maxLines: 1, overflow: TextOverflow.ellipsis),
      ),
    );
  }
}
