import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import '../state/auth_state.dart';
import '../utils.dart';
import '../widgets/legal_links.dart';

class AuthPage extends StatefulWidget {
  const AuthPage({super.key, this.reason});
  final String? reason;
  @override
  State<AuthPage> createState() => _AuthPageState();
}

class _AuthPageState extends State<AuthPage> {
  final _form = GlobalKey<FormState>();
  final _name = TextEditingController(), _email = TextEditingController(), _password = TextEditingController(), _phone = TextEditingController();
  bool _register = false, _busy = false, _obscure = true, _agreed = false;
  String? _error;

  @override
  void dispose() {
    for (final c in [_name, _email, _password, _phone]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_form.currentState!.validate()) return;
    if (_register && !_agreed) return setState(() => _error = 'Please accept the Terms of Use and the Privacy Policy.');
    setState(() { _busy = true; _error = null; });
    final auth = context.read<AuthState>();
    try {
      if (_register) {
        await auth.register(_name.text.trim(), _email.text.trim(), _password.text, phone: _phone.text.trim(), resume: widget.reason != null);
      } else {
        await auth.login(_email.text.trim(), _password.text, resume: widget.reason != null);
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
    return Scaffold(
      appBar: AppBar(title: Text(_register ? 'Create account' : 'Log in')),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(20),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Form(
                key: _form,
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  if (widget.reason != null) Padding(padding: const EdgeInsets.only(bottom: 16), child: Text(widget.reason!, style: t.textTheme.bodyMedium)),
                  if (_register) ...[
                    TextFormField(controller: _name, textCapitalization: TextCapitalization.words, decoration: const InputDecoration(labelText: 'Your name'),
                        validator: (v) => (v ?? '').trim().length < 2 ? 'Enter your name' : null),
                    const SizedBox(height: 12),
                  ],
                  TextFormField(controller: _email, keyboardType: TextInputType.emailAddress, autofillHints: const [AutofillHints.email],
                      decoration: const InputDecoration(labelText: 'Email'),
                      validator: (v) => RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch((v ?? '').trim()) ? null : 'Enter a valid email'),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _password,
                    obscureText: _obscure,
                    autofillHints: [_register ? AutofillHints.newPassword : AutofillHints.password],
                    decoration: InputDecoration(labelText: 'Password', suffixIcon: IconButton(icon: Icon(_obscure ? Icons.visibility : Icons.visibility_off), onPressed: () => setState(() => _obscure = !_obscure))),
                    validator: (v) => (v ?? '').length < 8 ? 'At least 8 characters' : null,
                  ),
                  if (_register) ...[
                    const SizedBox(height: 12),
                    TextFormField(controller: _phone, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'Phone (optional)', helperText: 'Only shown on a listing if you choose to')),
                    const SizedBox(height: 8),
                    CheckboxListTile(
                      value: _agreed,
                      onChanged: (v) => setState(() => _agreed = v == true),
                      controlAffinity: ListTileControlAffinity.leading,
                      contentPadding: EdgeInsets.zero,
                      title: const Text('I agree to the Terms of Use and the Privacy Policy.', style: TextStyle(fontSize: 14)),
                    ),
                    const LegalLinks(),
                  ],
                  if (_error != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(_error!, style: TextStyle(color: t.colorScheme.error))),
                  const SizedBox(height: 20),
                  FilledButton(onPressed: _busy ? null : _submit, child: _busy ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2)) : Text(_register ? 'Create account' : 'Log in')),
                  TextButton(onPressed: () => setState(() { _register = !_register; _error = null; }), child: Text(_register ? 'I already have an account' : 'New here? Create an account')),
                ]),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
