import 'package:material_ui/material_ui.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';
import 'api/api_client.dart';
import 'screens/auth_page.dart';
import 'state/auth_state.dart';

void showSnack(BuildContext context, String message) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(message)));
}

String errorText(Object e) => e is ApiException ? e.message : 'Something went wrong. Please try again.';

/// Returns true when the user is (now) logged in. Opens the login screen otherwise.
Future<bool> ensureLoggedIn(BuildContext context, {String? reason}) async {
  final auth = context.read<AuthState>();
  if (auth.loggedIn) return true;
  final ok = await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => AuthPage(reason: reason)));
  return ok == true && auth.loggedIn;
}

String timeAgo(DateTime d) {
  final diff = DateTime.now().difference(d);
  if (diff.inMinutes < 1) return 'just now';
  if (diff.inHours < 1) return '${diff.inMinutes} min ago';
  if (diff.inDays < 1) return '${diff.inHours} h ago';
  if (diff.inDays < 7) return '${diff.inDays} d ago';
  return DateFormat.yMMMd().format(d);
}
