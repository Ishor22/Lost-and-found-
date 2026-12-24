import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'api/api_client.dart';
import 'screens/home_shell.dart';
import 'state/auth_state.dart';
import 'state/browse_state.dart';
import 'state/notifications_state.dart';
import 'theme.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  final api = ApiClient();
  runApp(FoundLostApp(api: api));
}

class FoundLostApp extends StatelessWidget {
  const FoundLostApp({super.key, required this.api});
  final ApiClient api;

  @override
  Widget build(BuildContext context) {
    return MultiProvider(
      providers: [
        Provider<ApiClient>.value(value: api),
        ChangeNotifierProvider(create: (_) => AuthState(api)..restore()),
        ChangeNotifierProvider(create: (_) => BrowseState()..restore()),
        ChangeNotifierProvider(create: (_) => NotificationsState(api)),
      ],
      child: MaterialApp(
        title: 'Found & Lost',
        debugShowCheckedModeBanner: false,
        theme: appTheme(),
        home: const HomeShell(),
      ),
    );
  }
}
