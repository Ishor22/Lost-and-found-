import 'dart:convert';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:url_launcher_platform_interface/link.dart';
import 'package:url_launcher_platform_interface/url_launcher_platform_interface.dart';
import 'package:found_and_lost/api/api_client.dart';
import 'package:found_and_lost/main.dart';

/// Records what would be handed to the phone app.
class FakeDialer extends UrlLauncherPlatform {
  final opened = <String>[];
  @override
  LinkDelegate? get linkDelegate => null;
  @override
  Future<bool> launchUrl(String url, LaunchOptions options) async {
    opened.add(url);
    return true;
  }
}

const places = {
  null: [(1, 'province', 'Bagmati Province'), (2, 'province', 'Gandaki Province')],
  1: [(11, 'district', 'Kathmandu'), (12, 'district', 'Lalitpur')],
  2: [(21, 'district', 'Kaski')],
  11: [(111, 'municipality', 'Kathmandu Metropolitan City')],
  12: [(121, 'municipality', 'Lalitpur Metropolitan City')],
  21: [(211, 'municipality', 'Pokhara Metropolitan City')],
};

class FakeServer {
  final lists = <Map<String, String>>[]; // queries of the list requests
  final messages = <String>[];
  String role = 'user', title = 'Black wallet';
  Map<String, dynamic> item(String type, {bool detail = false}) => {
        'id': 'real', 'type': type, 'title': title, 'category': 'other', 'description': 'Text', 'status': 'active', 'createdAt': '2026-12-01T10:00:00.000Z',
        'isOwner': false, 'posterName': 'Anu', 'location': {'province': 'Bagmati Province', 'district': 'Kathmandu', 'municipality': 'Kathmandu Metropolitan City'},
        'contact': {'preference': 'both', 'canMessage': true, 'canCall': detail, 'phone': detail ? '+977 98-00000000' : null},
      };

  Future<http.Response> handle(http.Request r) async {
    final path = r.url.path.replaceFirst('/api/v1', '');
    final q = r.url.queryParameters;
    http.Response json(Object body, [int status = 200]) => http.Response.bytes(utf8.encode(jsonEncode(body)), status, headers: {'content-type': 'application/json; charset=utf-8'});
    final user = {'id': 'u1', 'email': 'a@example.com', 'displayName': 'Someone', 'phone': '9811112222', 'role': role};
    switch ('${r.method} $path') {
      case 'POST /auth/login':
        return json({'accessToken': 'a', 'refreshToken': 'r', 'user': user});
      case 'GET /auth/me':
        return json({'user': user});
      case 'GET /notifications':
        return json({'unread': 0, 'items': []});
      case 'GET /locations':
        final parent = int.tryParse(q['parentId'] ?? '');
        return json({'items': [for (final p in places[parent] ?? const <(int, String, String)>[]) {'id': p.$1, 'kind': p.$2, 'name': p.$3, 'parentId': parent}]});
      case 'GET /listings':
        lists.add(q);
        final none = q['provinceId'] == '2';
        return json({'items': none ? [] : [item(q['type'] ?? 'found')], 'total': none ? 0 : 1});
      case 'POST /listings':
        return json({'listing': item('lost')}, 201);
      case 'GET /listings/real':
        return json({'listing': item('found', detail: true)});
      case 'GET /listings/real/conversations':
        return json({'conversationId': messages.isEmpty ? null : 'c1'});
      case 'POST /listings/real/conversations' || 'POST /conversations/c1/messages':
        messages.add(jsonDecode(r.body)['body']);
        return json({'conversationId': 'c1', 'message': {}}, 201);
      case 'GET /conversations/c1/messages':
        return json({'listingTitle': title, 'otherName': 'Anu', 'blocked': false, 'items': [for (final m in messages) {'id': m, 'body': m, 'createdAt': '2026-12-01T10:00:00.000Z', 'mine': true}]});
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
    await t.pumpWidget(FoundLostApp(key: UniqueKey(), api: ApiClient(client: MockClient(server.handle))));
    await t.pumpAndSettle();
  }

  Future<void> tap(WidgetTester t, Finder f) async {
    await t.ensureVisible(f);
    await t.pumpAndSettle();
    await t.tap(f);
    await t.pumpAndSettle();
  }

  Future<void> logIn(WidgetTester t) async {
    await t.enterText(find.widgetWithText(TextFormField, 'Email'), 'a@example.com');
    await t.enterText(find.widgetWithText(TextFormField, 'Password'), 'password123');
    await tap(t, find.widgetWithText(FilledButton, 'Log in'));
  }

  Finder box(String label) => find.ancestor(of: find.text(label), matching: find.bySubtype<DropdownButtonFormField<int?>>());
  Future<void> choose(WidgetTester t, String label, String option) async {
    await tap(t, box(label));
    await t.tap(find.text(option).last);
    await t.pumpAndSettle();
  }

  testWidgets('Select Area filters both lists, stays after a restart, and can be changed and cleared', (t) async {
    await start(t);
    final button = t.getRect(find.widgetWithText(FilledButton, 'Select Area'));
    expect(button.right, greaterThan(360)); // top right
    expect(button.top, lessThan(120));
    await tap(t, find.text('Select Area'));
    expect(find.text('Choose a province first'), findsOneWidget);
    expect(find.text('Choose a district first'), findsOneWidget);
    expect(t.widget<FilledButton>(find.widgetWithText(FilledButton, 'Show items')).enabled, isFalse);
    await choose(t, 'Province', 'Gandaki Province');
    await choose(t, 'District', 'Kaski');
    await choose(t, 'Province', 'Bagmati Province'); // a new province resets the district
    expect(find.text('Kaski'), findsNothing);
    expect(find.text('All of Bagmati Province'), findsOneWidget);
    await choose(t, 'District', 'Kathmandu');
    await choose(t, 'Municipality', 'Kathmandu Metropolitan City');
    await tap(t, find.text('Show items'));
    const label = 'Kathmandu Metropolitan City, Kathmandu, Bagmati Province';
    expect(find.text(label), findsOneWidget);
    expect(server.lists.last, allOf(containsPair('type', 'found'), containsPair('municipalityId', '111')));
    await tap(t, find.text('Lost Item'));
    expect(find.text(label), findsOneWidget);
    expect(server.lists.last, allOf(containsPair('type', 'lost'), containsPair('municipalityId', '111')));

    await start(t); // app opened again
    expect(find.text(label), findsOneWidget);
    await tap(t, find.text('Select Area'));
    await choose(t, 'Province', 'Gandaki Province');
    await tap(t, find.text('Show items'));
    expect(server.lists.last['provinceId'], '2');
    expect(server.lists.last.containsKey('municipalityId'), isFalse);
    expect(find.text('No found items in Gandaki Province yet.'), findsOneWidget);
    await tap(t, find.text('Clear'));
    expect(find.text('Gandaki Province'), findsNothing);
    expect(server.lists.last.keys, isNot(contains('provinceId')));
    expect(find.text('Black wallet'), findsOneWidget);
  });

  testWidgets('+ opens the form of the open page at once; signed out it asks for the login first', (t) async {
    await start(t);
    await t.tap(find.byTooltip('Post Found Item'));
    await t.pumpAndSettle();
    expect(find.text('Log in or create an account to post an item.'), findsOneWidget);
    await t.pageBack();
    await t.pumpAndSettle();
    await tap(t, find.text('Lost Item'));
    await t.tap(find.byTooltip('Post Lost Item'));
    await t.pumpAndSettle();
    await logIn(t);
    expect(find.text('Post Lost Item'), findsOneWidget); // the form
    expect(find.text('Date lost (optional)'), findsOneWidget);
    await tap(t, find.text('Phone'));
    expect(find.text('9811112222'), findsOneWidget); // the account's own number is filled in
    await tap(t, find.text('Message'));
    await t.enterText(find.widgetWithText(TextFormField, 'Item name *'), 'Hat');
    await tap(t, find.widgetWithText(FilledButton, 'Post'));
    expect(find.text('Your listing is live.'), findsOneWidget);
    expect(find.text('Lost Items'), findsOneWidget);
    await t.pumpAndSettle(const Duration(seconds: 5));
    await tap(t, find.text('Found Item'));
    await t.tap(find.byTooltip('Post Found Item'));
    await t.pumpAndSettle();
    expect(find.text('Date found (optional)'), findsOneWidget);
  });

  testWidgets('An administrator who logs in through + gets the form, not the admin view', (t) async {
    server.role = 'admin';
    await start(t);
    await t.tap(find.byTooltip('Post Found Item'));
    await t.pumpAndSettle();
    await logIn(t);
    expect(find.text('Date found (optional)'), findsOneWidget);
  });

  testWidgets('Posting outside the chosen area clears it, so the new item is visible', (t) async {
    await start(t);
    await tap(t, find.text('Select Area'));
    await choose(t, 'Province', 'Gandaki Province');
    await tap(t, find.text('Show items'));
    await t.tap(find.byTooltip('Post Found Item'));
    await t.pumpAndSettle();
    await logIn(t);
    await t.enterText(find.widgetWithText(TextFormField, 'Item name *'), 'Hat');
    await tap(t, find.widgetWithText(FilledButton, 'Post'));
    expect(find.text('Clear'), findsNothing);
    expect(find.text('Black wallet'), findsOneWidget);
  });

  testWidgets('Call opens the phone app with the poster’s number', (t) async {
    final dialer = FakeDialer();
    UrlLauncherPlatform.instance = dialer;
    await start(t);
    expect(find.textContaining('98'), findsNothing); // not on the card
    await tap(t, find.text('Black wallet'));
    expect(find.text('Posted: Dec 1, 2026'), findsOneWidget);
    expect(t.getCenter(find.text('Message')).dx, lessThan(t.getCenter(find.text('Call')).dx));
    await tap(t, find.text('Call'));
    expect(dialer.opened, ['tel:+9779800000000']);
  });

  testWidgets('Message asks for the login, then sends; opening it again continues the conversation', (t) async {
    await start(t);
    await tap(t, find.text('Black wallet'));
    await tap(t, find.text('Message'));
    await logIn(t);
    await t.enterText(find.byType(TextField), 'I found it');
    await t.tap(find.byIcon(Icons.send));
    await t.pumpAndSettle();
    expect(server.messages, ['I found it']);
    await t.pageBack();
    await t.pumpAndSettle();
    await tap(t, find.text('Message'));
    expect(find.text('I found it'), findsOneWidget);
    await t.enterText(find.byType(TextField), 'Still here?');
    await t.tap(find.byIcon(Icons.send));
    await t.pumpAndSettle();
    expect(server.messages, ['I found it', 'Still here?']);
    await t.pageBack();
    await t.pumpAndSettle();
  });

  testWidgets('Coming back to the app shows what changed on the website', (t) async {
    await start(t);
    server.title = 'Black wallet with a zip';
    for (final s in [AppLifecycleState.inactive, AppLifecycleState.hidden, AppLifecycleState.paused, AppLifecycleState.hidden, AppLifecycleState.inactive, AppLifecycleState.resumed]) {
      t.binding.handleAppLifecycleStateChanged(s);
    }
    await t.pumpAndSettle();
    expect(find.text('Black wallet with a zip'), findsOneWidget);
  });

  testWidgets('On small phones the last card can be scrolled clear of the + button', (t) async {
    await start(t, size: const Size(320, 480));
    await t.drag(find.byType(CustomScrollView), const Offset(0, -2000));
    await t.pumpAndSettle();
    expect(t.getRect(find.byType(Card).last).bottom, lessThanOrEqualTo(t.getRect(find.byType(FloatingActionButton)).top));
    expect(t.takeException(), isNull);
  });
}
