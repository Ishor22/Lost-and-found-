import 'dart:convert';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:found_and_lost/api/api_client.dart';
import 'package:found_and_lost/screens/delete_account_page.dart';
import 'package:found_and_lost/state/auth_state.dart';

void main() {
  testWidgets('Deleting the account needs the password and a confirmation, then signs out', (t) async {
    FlutterSecureStorage.setMockInitialValues({});
    final sent = <Map<String, dynamic>>[];
    final api = ApiClient(client: MockClient((r) async {
      if (r.url.path.endsWith('/auth/login')) {
        return http.Response(jsonEncode({'accessToken': 'a', 'refreshToken': 'r', 'user': {'id': 'u', 'email': 'a@example.com', 'displayName': 'Anu', 'role': 'user'}}), 200);
      }
      if (r.url.path.endsWith('/auth/delete-account')) {
        final body = jsonDecode(r.body) as Map<String, dynamic>;
        sent.add(body);
        return body['password'] == 'password123' ? http.Response('', 204) : http.Response(jsonEncode({'error': 'Incorrect email or password'}), 400);
      }
      return http.Response('', 204);
    }));
    final auth = AuthState(api);
    await auth.login('a@example.com', 'password123');
    await t.pumpWidget(MultiProvider(
      providers: [Provider<ApiClient>.value(value: api), ChangeNotifierProvider.value(value: auth)],
      child: MaterialApp(home: Builder(builder: (context) => TextButton(
            onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const DeleteAccountPage())),
            child: const Text('open'),
          ))),
    ));
    await t.tap(find.text('open'));
    await t.pumpAndSettle();
    Future<void> press() async {
      await t.ensureVisible(find.text('Delete my account'));
      await t.tap(find.text('Delete my account'));
      await t.pumpAndSettle();
    }

    await press();
    expect(find.text('Enter your password.'), findsOneWidget);
    await t.enterText(find.byType(TextField), 'wrong');
    await press();
    expect(find.text('Please tick the box to confirm.'), findsOneWidget);
    expect(sent, isEmpty);
    await t.tap(find.byType(CheckboxListTile));
    await press();
    expect(find.text('Incorrect email or password'), findsOneWidget);
    expect(auth.loggedIn, isTrue);
    await t.enterText(find.byType(TextField), 'password123');
    await press();
    expect(sent.last, {'email': 'a@example.com', 'password': 'password123'});
    expect(auth.loggedIn, isFalse);
    expect(find.text('open'), findsOneWidget);
  });
}
