import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import '../state/auth_state.dart';
import 'admin/admin_shell.dart';
import 'home_shell.dart';

/// One app for everybody: administrators get the admin view, everyone else the normal app.
class RootPage extends StatefulWidget {
  const RootPage({super.key});
  @override
  State<RootPage> createState() => _RootPageState();
}

class _RootPageState extends State<RootPage> {
  bool? _admin;

  @override
  Widget build(BuildContext context) {
    final admin = context.select<AuthState, bool>((a) => a.adminView);
    if (_admin != null && _admin != admin) {
      // The view changed (login, logout, switch, lost role): close pages that belong to the other one.
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) Navigator.of(context).popUntil((r) => r.isFirst);
      });
    }
    _admin = admin;
    return admin ? const AdminShell() : const HomeShell();
  }
}
