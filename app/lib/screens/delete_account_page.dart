import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import '../state/auth_state.dart';
import '../theme.dart';
import '../utils.dart';
import '../widgets/legal_links.dart';

/// Permanently deletes the signed-in account. Required by Google Play; also possible on the website.
class DeleteAccountPage extends StatefulWidget {
  const DeleteAccountPage({super.key});
  @override
  State<DeleteAccountPage> createState() => _DeleteAccountPageState();
}

class _DeleteAccountPageState extends State<DeleteAccountPage> {
  final _password = TextEditingController();
  bool _sure = false, _busy = false;
  String? _error;

  @override
  void dispose() {
    _password.dispose();
    super.dispose();
  }

  Future<void> _delete() async {
    if (_password.text.isEmpty) return setState(() => _error = 'Enter your password.');
    if (!_sure) return setState(() => _error = 'Please tick the box to confirm.');
    setState(() { _busy = true; _error = null; });
    final navigator = Navigator.of(context), messenger = ScaffoldMessenger.of(context);
    try {
      await context.read<AuthState>().deleteAccount(_password.text);
      navigator.popUntil((r) => r.isFirst);
      messenger.showSnackBar(const SnackBar(content: Text('Your account and its data have been deleted.')));
    } catch (e) {
      if (mounted) setState(() { _busy = false; _error = errorText(e); });
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Delete account')),
        body: SafeArea(
          child: ListView(padding: const EdgeInsets.all(20), children: [
            const Text('This permanently deletes, right away:', style: TextStyle(fontWeight: FontWeight.w700)),
            const SizedBox(height: 8),
            const Text('• your name, email, password and phone number\n'
                '• your listings and their photos\n'
                '• your conversations and messages, also for the other person\n'
                '• your notifications, blocks and logins\n'
                '• reports you sent, and reports about you or your listings', style: TextStyle(height: 1.6)),
            const SizedBox(height: 16),
            TextField(controller: _password, obscureText: true, decoration: const InputDecoration(labelText: 'Your password')),
            CheckboxListTile(
              value: _sure,
              onChanged: (v) => setState(() => _sure = v == true),
              controlAffinity: ListTileControlAffinity.leading,
              contentPadding: EdgeInsets.zero,
              title: const Text('I understand that this cannot be undone.'),
            ),
            if (_error != null) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(_error!, style: const TextStyle(color: AppColors.danger))),
            FilledButton(
              style: FilledButton.styleFrom(backgroundColor: AppColors.danger),
              onPressed: _busy ? null : _delete,
              child: _busy ? const SizedBox.square(dimension: 20, child: CircularProgressIndicator(strokeWidth: 2)) : const Text('Delete my account'),
            ),
            const SizedBox(height: 12),
            const LegalLinks(),
          ]),
        ),
      );
}
