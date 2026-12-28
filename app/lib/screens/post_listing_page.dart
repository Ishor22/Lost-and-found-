import 'dart:async';
import 'dart:math';
import 'dart:typed_data';
import 'package:cached_network_image/cached_network_image.dart';
import 'package:material_ui/material_ui.dart';
import 'package:image_picker/image_picker.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';
import '../api/api_client.dart';
import '../models.dart';
import '../state/auth_state.dart';
import '../state/browse_state.dart';
import '../theme.dart';
import '../utils.dart';
import '../widgets/district_field.dart';
import '../widgets/listing_card.dart';

String postTitle(String type) => type == 'lost' ? 'Post Lost Item' : 'Post Found Item';

/// Opens the form for [type]; a login is only asked for when the finished form is sent. Returns true when an item was posted.
Future<bool> openPostForm(BuildContext context, String type) async =>
    await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => PostListingPage(type: type))) ?? false;

/// A random UUID (version 4).
String _newId() {
  final r = Random.secure();
  final b = [for (var i = 0; i < 16; i++) r.nextInt(256)];
  b[6] = b[6] & 0x0f | 0x40;
  b[8] = b[8] & 0x3f | 0x80;
  final h = [for (final x in b) x.toRadixString(16).padLeft(2, '0')].join();
  return '${h.substring(0, 8)}-${h.substring(8, 12)}-${h.substring(12, 16)}-${h.substring(16, 20)}-${h.substring(20)}';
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
  Uint8List? _imageBytes;
  bool _busy = false;
  String? _error;

  /// Sent with the form, so the server never creates a second listing from it.
  final _id = _newId();

  late final _place = TextEditingController(text: widget.existing?.specificLocation);
  late final String _oldPlace = widget.existing?.specificLocation ?? '';
  late int? _districtId = widget.existing?.districtId;

  /// The photo the listing already has, unless it was removed in this form.
  late String? _oldPhoto = widget.existing?.thumbUrl;
  SamplePicture? _sample;
  bool _wantSample = true;
  Timer? _typing;
  int _sampleRequest = 0;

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
      _sample = e.sample;
      _wantSample = e.sample != null;
      _findSample();
    }
  }

  @override
  void dispose() {
    _typing?.cancel();
    _place.dispose();
    _title.dispose();
    _desc.dispose();
    _phone.dispose();
    super.dispose();
  }

  /// Asks the server for the one sample picture that belongs to the item name.
  Future<void> _findSample() async {
    final request = ++_sampleRequest, title = _title.text.trim();
    SamplePicture? found;
    if (title.isNotEmpty) {
      try {
        found = await context.read<ApiClient>().sampleFor(title, _category);
      } catch (_) {/* the server chooses again when the item is posted */}
    }
    if (mounted && request == _sampleRequest) setState(() => _sample = found);
  }

  void _titleChanged(String _) {
    _typing?.cancel();
    _typing = Timer(const Duration(milliseconds: 300), _findSample);
  }

  Future<void> _pickImage(ImageSource src) async {
    try {
      final f = await ImagePicker().pickImage(source: src, maxWidth: 1600, imageQuality: 85);
      final bytes = await f?.readAsBytes();
      if (f != null && mounted) setState(() { _image = f; _imageBytes = bytes; });
    } catch (_) {
      if (mounted) showSnack(context, 'Could not open the ${src == ImageSource.camera ? 'camera' : 'photos'}.');
    }
  }

  Future<void> _pickDate() async {
    final now = DateTime.now();
    final d = await showDatePicker(context: context, initialDate: _date ?? now, firstDate: DateTime(now.year - 2), lastDate: now);
    if (d != null) setState(() => _date = d);
  }

  bool get _moved => !_editing || _districtId != widget.existing!.districtId || _place.text.trim() != _oldPlace;

  Future<void> _submit() async {
    if (_busy) return; // one tap, one listing
    final wrong = _form.currentState!.validateGranularly();
    if (wrong.isNotEmpty) {
      setState(() => _error = 'Please check the fields marked in red.');
      Scrollable.ensureVisible(wrong.first.context, alignment: 0.2, duration: const Duration(milliseconds: 250));
      return;
    }
    // A list that has not loaded (yet) is not checked by the form itself.
    if (_moved && _districtId == null) return setState(() => _error = 'Please choose the district');
    FocusScope.of(context).unfocus();
    setState(() { _busy = true; _error = null; });
    try {
      // Only now a login is needed. This form, with its photo, stays open underneath and is sent right after it.
      if (!await _loggedIn()) return;
      await _send();
    } on ApiException catch (e) {
      if (!mounted) return;
      if (e.status == 401 && !context.read<AuthState>().loggedIn) {
        try {
          if (await _loggedIn()) await _send(); // the session had ended
        } catch (e) {
          if (mounted) setState(() => _error = errorText(e));
        }
      } else {
        setState(() => _error = errorText(e));
      }
    } catch (e) {
      if (mounted) setState(() => _error = errorText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<bool> _loggedIn() async {
    final ok = await ensureLoggedIn(context, reason: 'Log in or create an account to post this item. Everything you filled in is kept.');
    if (!ok && mounted) setState(() => _error = 'Not posted yet: please log in or create an account. Your form is kept.');
    return ok && mounted;
  }

  Future<void> _send() async {
    final fields = <String, String>{
      'title': _title.text.trim(),
      'category': _category,
      'description': _desc.text.trim(),
      'contactPreference': _pref,
      'phone': _pref == 'message' ? '' : _phone.text.trim(),
      'showPhone': (_pref == 'phone' || (_pref == 'both' && _showPhone)).toString(),
      'eventDate': _date == null ? '' : DateFormat('yyyy-MM-dd').format(_date!),
      if (!_editing) ...{'type': widget.type, 'submissionId': _id},
      if (_moved) ...{'districtId': '$_districtId', 'customPlace': _place.text.trim().replaceAll(RegExp(r'\s+'), ' ')},
      if (_image == null && _oldPhoto == null) ...{
        'useSample': '$_wantSample',
        if (_editing && (!_wantSample || widget.existing!.thumbUrl != null)) 'removeImage': 'true',
      },
    };
    final api = context.read<ApiClient>();
    final browse = context.read<BrowseState>();
    if (_editing) {
      await api.multipart('PATCH', '/listings/${widget.existing!.id}', fields, _image);
    } else {
      final posted = Listing.fromJson((await api.multipart('POST', '/listings', fields, _image))['listing']);
      // Otherwise the new item could be missing from the list.
      final area = browse.area;
      if (area != null) await browse.setArea(area.district.id == posted.districtId ? Area(area.district) : null);
    }
    if (mounted) Navigator.of(context).pop(true);
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final needsPhone = _pref != 'message';
    return Scaffold(
      appBar: AppBar(title: Text(_editing ? 'Edit listing' : postTitle(widget.type))),
      body: SafeArea(
        child: Form(
          key: _form,
          // Not a ListView: fields scrolled out of view must stay alive to be checked and kept.
          child: SingleChildScrollView(padding: const EdgeInsets.all(16), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            TextFormField(
              controller: _title,
              onChanged: _titleChanged,
              textCapitalization: TextCapitalization.sentences,
              maxLength: 120,
              decoration: const InputDecoration(labelText: 'Item name *', hintText: 'e.g. Black leather wallet'),
              validator: (v) => (v ?? '').trim().length < 2 ? 'Please enter the item name' : null,
            ),
            const SizedBox(height: 4),
            _photo(),
            const SizedBox(height: 16),
            DropdownButtonFormField<String>(
              initialValue: _category,
              decoration: const InputDecoration(labelText: 'Category'),
              items: [for (final c in categories) DropdownMenuItem(value: c.key, child: Text(c.label))],
              onChanged: (v) {
                _category = v ?? 'other';
                _findSample();
              },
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
            DistrictField(
              initialId: _districtId,
              onChanged: (d) => _districtId = d?.id,
              validator: (_) => _moved && _districtId == null ? 'Please choose the district' : null,
            ),
            const SizedBox(height: 16),
            TextFormField(
              controller: _place,
              maxLength: 120,
              textCapitalization: TextCapitalization.sentences,
              decoration: const InputDecoration(
                  labelText: 'Specific Location *', hintText: 'e.g. New Baneshwor, near the bus stop', helperText: 'The exact area, street, landmark or nearby place', counterText: ''),
              validator: (v) => _moved && (v ?? '').trim().isEmpty ? 'Please enter the specific location' : null,
            ),
            const SizedBox(height: 16),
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
              child: _busy ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2)) : Text(_editing ? 'Save changes' : 'Post Item'),
            ),
          ])),
        ),
      ),
    );
  }

  /// Photo of the item, or the one sample picture that belongs to its name.
  Widget _photo() {
    final real = _image != null || _oldPhoto != null;
    final sample = !real && _wantSample ? _sample : null;
    final Widget preview = _imageBytes != null
        ? Image.memory(_imageBytes!, fit: BoxFit.cover, semanticLabel: 'Your photo')
        : _oldPhoto != null || sample != null
            ? CachedNetworkImage(imageUrl: _oldPhoto ?? sample!.url, fit: BoxFit.cover, errorWidget: (_, _, _) => const Icon(Icons.broken_image_outlined))
            : const Icon(Icons.image_outlined, color: Color(0xFF9AA69E));
    final small = OutlinedButton.styleFrom(minimumSize: const Size(0, 44), padding: const EdgeInsets.symmetric(horizontal: 14));
    return Row(children: [
      ClipRRect(
        borderRadius: BorderRadius.circular(12),
        child: SizedBox.square(
          dimension: ListingCard.photoSize,
          child: Stack(fit: StackFit.expand, children: [
            ColoredBox(color: AppColors.placeholder, child: preview),
            if (sample != null) const Align(alignment: Alignment.bottomCenter, child: SampleLabel(width: ListingCard.photoSize)),
          ]),
        ),
      ),
      const SizedBox(width: 14),
      Expanded(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Wrap(spacing: 8, runSpacing: 4, children: [
            OutlinedButton.icon(style: small, onPressed: () => _pickImage(ImageSource.gallery), icon: const Icon(Icons.photo_library_outlined), label: const Text('Gallery')),
            OutlinedButton.icon(style: small, onPressed: () => _pickImage(ImageSource.camera), icon: const Icon(Icons.photo_camera_outlined), label: const Text('Camera')),
            if (real)
              TextButton(onPressed: () => setState(() { _image = null; _imageBytes = null; _oldPhoto = null; _wantSample = true; }), child: const Text('Remove photo'))
            else if (_sample != null)
              TextButton(onPressed: () => setState(() => _wantSample = !_wantSample), child: Text(sample != null ? 'No picture' : 'Use sample picture')),
          ]),
          const SizedBox(height: 4),
          Text(
            real
                ? 'A photo of the real item.'
                : sample != null
                    ? 'Sample picture, not the real item. Add a photo if you have one.'
                    : 'No photo? For common items a sample picture is shown.',
            style: const TextStyle(fontSize: 14, color: AppColors.textMuted),
          ),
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
