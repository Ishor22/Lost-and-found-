import 'dart:convert';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:found_and_lost/api/api_client.dart';
import 'package:found_and_lost/main.dart';

/// Small stand-in for the server. Like the real one, it decides by the account's role and not by what the app claims.
class FakeServer {
  final calls = <String>[];
  String role = 'user';
  bool suspended = false, hidden = false;
  int demos = 3;

  Map<String, dynamic> get me => {'id': 'u1', 'email': 'someone@example.com', 'displayName': 'Someone', 'phone': null, 'role': role};
  Map<String, dynamic> item(String id, String title, {String type = 'found', bool demo = false}) => {
        'id': id, 'type': type, 'title': title, 'category': 'other', 'description': 'Text of $title', 'status': 'active', 'createdAt': '2026-12-01T10:00:00.000Z',
        'isOwner': false, 'isDemo': demo, 'posterName': 'Anu', 'location': {'label': 'Thamel, Kathmandu'}, 'removedAt': hidden && !demo ? '2026-12-02T10:00:00.000Z' : null,
        'contact': {'preference': 'message', 'canCall': false, 'canMessage': true}, 'ownerEmail': 'anu@example.com',
      };

  Future<http.Response> handle(http.Request r) async {
    final path = r.url.path.replaceFirst('/api/v1', '');
    calls.add('${r.method} $path');
    http.Response json(Object body, [int status = 200]) => http.Response.bytes(utf8.encode(jsonEncode(body)), status, headers: {'content-type': 'application/json; charset=utf-8'});
    if (path == '/auth/login') return json({'accessToken': 'a', 'refreshToken': 'r', 'user': me});
    if (path == '/auth/me') return json({'user': me});
    if (path == '/auth/logout') return http.Response('', 204);
    if (path == '/notifications') return json({'unread': 0, 'items': []});
    if (path == '/listings') return json({'items': [item('real', 'Black wallet')], 'total': 1});
    if (path.startsWith('/admin') || r.method == 'DELETE') {
      if (r.headers['Authorization'] == null) return json({'error': 'Please log in', 'code': 'auth_required'}, 401);
      if (role != 'admin') return json({'error': 'Admin only', 'code': 'forbidden'}, 403);
    }
    switch ('${r.method} $path') {
      case 'GET /admin/stats':
        return json({'stats': {'users': 7, 'suspended_users': 0, 'found_total': 1, 'lost_total': 2, 'demo_found': demos, 'demo_lost': 0, 'open_reports': 1}});
      case 'GET /admin/listings':
        final demoItems = [for (var i = 1; i <= demos; i++) item('demo$i', 'Example $i', demo: true)];
        return json({'items': r.url.queryParameters['demo'] == 'true' ? demoItems : [item('real', 'Black wallet', type: r.url.queryParameters['type'] ?? 'found'), ...demoItems]});
      case 'DELETE /admin/demo-listings':
        final n = demos;
        demos = 0;
        return json({'deleted': n});
      case 'GET /admin/users':
        return json({'items': [{'id': 'u2', 'email': 'ram@example.com', 'displayName': 'Ram', 'role': 'user', 'suspended': suspended, 'listings': 1, 'createdAt': '2026-12-01T10:00:00.000Z'}]});
      case 'POST /admin/users/u2/suspend':
        suspended = jsonDecode(r.body)['suspended'];
        return json({'ok': true});
      case 'POST /admin/listings/real/remove':
        hidden = jsonDecode(r.body)['remove'];
        return json({'ok': true});
      case 'GET /admin/reports':
        return json({'items': [{'id': 'r1', 'targetType': 'listing', 'targetId': 'real', 'targetLabel': 'Black wallet', 'reason': 'Looks like spam', 'status': 'open', 'reporterEmail': 'ram@example.com', 'createdAt': '2026-12-01T10:00:00.000Z'}]});
      case 'GET /listings/real':
        return json({'listing': item('real', 'Black wallet')..remove('ownerEmail')});
    }
    if (r.method == 'DELETE' && path.startsWith('/listings/demo')) {
      demos--;
      return http.Response('', 204);
    }
    return json({'error': 'Not found: $path'}, 404);
  }
}

void main() {
  late FakeServer server;
  setUp(() {
    server = FakeServer();
    SharedPreferences.setMockInitialValues({});
    FlutterSecureStorage.setMockInitialValues({});
  });

  Future<void> start(WidgetTester t, {Size size = const Size(390, 844)}) async {
    t.view.physicalSize = size;
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    await t.pumpWidget(FoundLostApp(api: ApiClient(client: MockClient(server.handle))));
    await t.pumpAndSettle();
  }

  Future<void> login(WidgetTester t, String role) async {
    server.role = role;
    await t.tap(find.byTooltip('Log in'));
    await t.pumpAndSettle();
    await t.tap(find.text('Log in or create account'));
    await t.pumpAndSettle();
    await t.enterText(find.widgetWithText(TextFormField, 'Email'), 'someone@example.com');
    await t.enterText(find.widgetWithText(TextFormField, 'Password'), 'password123');
    await t.tap(find.widgetWithText(FilledButton, 'Log in'));
    await t.pumpAndSettle();
  }

  Future<void> menu(WidgetTester t, String entry) async {
    await t.tap(find.byTooltip('Open navigation menu'));
    await t.pumpAndSettle();
    final item = find.descendant(of: find.byType(Drawer), matching: find.text(entry));
    await t.ensureVisible(item);
    await t.pumpAndSettle();
    await t.tap(item);
    await t.pumpAndSettle();
  }

  Iterable<String> adminCalls() => server.calls.where((c) => c.contains('/admin'));

  testWidgets('a visitor and a normal user get the normal app without any admin option', (t) async {
    await start(t);
    expect(find.text('Found Items'), findsOneWidget);
    await login(t, 'user');
    expect(find.text('My listings'), findsOneWidget); // back on the account page, as before
    expect(find.text('Admin view'), findsNothing);
    await t.pageBack();
    await t.pumpAndSettle();
    expect(find.text('Found Items'), findsOneWidget);
    await t.tap(find.byTooltip('Open navigation menu'));
    await t.pumpAndSettle();
    expect(find.descendant(of: find.byType(Drawer), matching: find.byType(ListTile)), findsNWidgets(2));
    expect(adminCalls(), isEmpty);
  });

  testWidgets('an administrator uses the same login and lands in the admin view, can switch views and log out', (t) async {
    await start(t);
    await login(t, 'admin');
    expect(find.text('Overview'), findsOneWidget);
    expect(find.text('Found Items'), findsNothing);
    await menu(t, 'User view');
    expect(find.text('Found Items'), findsOneWidget);
    await t.tap(find.byTooltip('My account'));
    await t.pumpAndSettle();
    expect(find.text('Report Found Item'), findsOneWidget);
    await t.tap(find.text('Admin view'));
    await t.pumpAndSettle();
    expect(find.text('Overview'), findsOneWidget);
    await menu(t, 'User view');
    await menu(t, 'Admin view');
    expect(find.text('Overview'), findsOneWidget);
    await menu(t, 'Logout');
    expect(find.text('Found Items'), findsOneWidget);
    expect(find.byTooltip('Log in'), findsOneWidget);
    expect(server.calls, contains('POST /auth/logout'));
  });

  testWidgets('on start the role is read from the server, never from the phone', (t) async {
    FlutterSecureStorage.setMockInitialValues({'access': 'a', 'refresh': 'r', 'role': 'admin'});
    SharedPreferences.setMockInitialValues({'role': 'admin'});
    await start(t);
    expect(server.calls, contains('GET /auth/me'));
    expect(find.text('Found Items'), findsOneWidget);
    expect(adminCalls(), isEmpty);
  });

  testWidgets('a saved administrator session opens the admin view', (t) async {
    server.role = 'admin';
    FlutterSecureStorage.setMockInitialValues({'access': 'a', 'refresh': 'r'});
    await start(t);
    expect(find.text('Overview'), findsOneWidget);
  });

  testWidgets('an administrator who loses the role is moved to the user view, also from an open admin page', (t) async {
    await start(t);
    await login(t, 'admin');
    await menu(t, 'Users');
    await t.tap(find.text('Ram'));
    await t.pumpAndSettle();
    server.role = 'user';
    await t.tap(find.text('Suspend account'));
    await t.pumpAndSettle();
    await t.tap(find.text('Suspend'));
    await t.pumpAndSettle();
    expect(server.suspended, isFalse);
    expect(find.text('Found Items'), findsOneWidget);
    expect(find.text('Suspend account'), findsNothing);
  });

  testWidgets('demo listings: delete one, cancel, then delete all; nothing else is deleted', (t) async {
    await start(t);
    await login(t, 'admin');
    await menu(t, 'Demo Listings');
    expect(find.textContaining('Example '), findsWidgets);
    expect(find.text('Black wallet'), findsNothing);
    await t.tap(find.byTooltip('Delete Example 1'));
    await t.pumpAndSettle();
    await t.tap(find.widgetWithText(FilledButton, 'Delete'));
    await t.pumpAndSettle();
    expect(server.demos, 2);
    await t.pumpAndSettle(const Duration(seconds: 5));
    await t.tap(find.text('Delete all demo listings'));
    await t.pumpAndSettle();
    expect(find.text('Delete all 2 demo listings?'), findsOneWidget);
    await t.tap(find.text('Cancel'));
    await t.pumpAndSettle();
    expect(server.demos, 2);
    await t.tap(find.text('Delete all demo listings'));
    await t.pumpAndSettle();
    await t.tap(find.text('Delete all'));
    await t.pumpAndSettle();
    expect(find.text('There are no demo listings.'), findsOneWidget);
    expect(server.calls.where((c) => c.startsWith('DELETE')), ['DELETE /listings/demo1', 'DELETE /admin/demo-listings']);
  });

  testWidgets('a listing can be hidden with a reason and shown again', (t) async {
    await start(t);
    await login(t, 'admin');
    await menu(t, 'Lost Listings');
    expect(find.textContaining('anu@example.com'), findsOneWidget);
    await t.tap(find.text('Black wallet'));
    await t.pumpAndSettle();
    expect(find.text('Anu (anu@example.com)'), findsOneWidget);
    await t.tap(find.text('Hide'));
    await t.pumpAndSettle();
    final confirm = find.widgetWithText(FilledButton, 'Hide');
    await t.tap(confirm);
    await t.pumpAndSettle();
    expect(find.text('Enter at least 3 characters'), findsOneWidget);
    expect(server.hidden, isFalse);
    await t.enterText(find.byType(TextField).last, 'Not allowed');
    await t.tap(confirm);
    await t.pumpAndSettle();
    expect(server.hidden, isTrue);
    expect(find.text('hidden'), findsOneWidget);
    await t.tap(find.text('Show again'));
    await t.pumpAndSettle();
    expect(server.hidden, isFalse);
  });

  testWidgets('back from another admin page returns to the overview first', (t) async {
    await start(t);
    await login(t, 'admin');
    await menu(t, 'Reports');
    expect(find.text('Looks like spam'), findsOneWidget);
    await t.binding.handlePopRoute();
    await t.pumpAndSettle();
    expect(find.text('Overview'), findsOneWidget);
  });

  for (final size in const [Size(320, 568), Size(390, 844), Size(800, 360), Size(1024, 1366)]) {
    testWidgets('admin screens fit ${size.width.round()}x${size.height.round()}', (t) async {
      server.hidden = server.suspended = true; // more labels in the rows
      await start(t, size: size);
      await login(t, 'admin');
      for (final page in ['Found Listings', 'Lost Listings', 'Demo Listings', 'Users', 'Reports', 'Overview']) {
        await menu(t, page);
        expect(t.takeException(), isNull, reason: page);
      }
      await menu(t, 'Users');
      await t.ensureVisible(find.text('Ram'));
      await t.pumpAndSettle();
      await t.tap(find.text('Ram'));
      await t.pumpAndSettle();
      await t.pageBack();
      await t.pumpAndSettle();
      await menu(t, 'Found Listings');
      await t.ensureVisible(find.text('Black wallet'));
      await t.pumpAndSettle();
      await t.tap(find.text('Black wallet'));
      await t.pumpAndSettle();
      expect(find.text('Manage listing'), findsOneWidget);
      expect(t.takeException(), isNull);
    });
  }
}
