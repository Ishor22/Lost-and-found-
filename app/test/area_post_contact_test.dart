import 'dart:convert';
import 'package:cached_network_image/cached_network_image.dart';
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
import 'package:found_and_lost/screens/post_listing_page.dart';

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

const districts = [(11, 'Kathmandu'), (12, 'Lalitpur'), (21, 'Kaski')];

class FakeServer {
  final lists = <Map<String, String>>[]; // queries of the list requests
  final messages = <String>[];
  final posts = <Map<String, String>>[]; // fields of the posted items
  bool expired = false; // the next post is refused because the session has ended
  Map<String, dynamic>? sample;
  String role = 'user', title = 'Black wallet';
  Map<String, dynamic> item(String type, {bool detail = false}) => {
        'id': 'real', 'type': type, 'title': title, 'category': 'other', 'description': 'Text', 'status': 'active', 'createdAt': '2026-12-01T10:00:00.000Z',
        'sample': sample, 'isOwner': false, 'posterName': 'Anu', 'location': {'province': 'Bagmati Province', 'district': 'Kathmandu', 'districtId': 11, 'municipality': 'Kathmandu Metropolitan City'},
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
        expect(q, {'kind': 'district', 'limit': '100'});
        return json({'items': [for (final d in districts) {'id': d.$1, 'kind': 'district', 'name': d.$2, 'parentId': 1}]});
      case 'GET /samples/match':
        final key = {'wallet': 'wallet', 'pen': 'pen'}[q['title']!.toLowerCase()];
        return json({'sample': key == null ? null : {'key': key, 'name': key, 'url': '/samples/$key.webp'}});
      case 'GET /listings':
        lists.add(q);
        final none = q['districtId'] == '21';
        return json({'items': none ? [] : [item(q['type'] ?? 'found')], 'total': none ? 0 : 1});
      case 'POST /listings':
        if (expired) {
          expired = false;
          return json({'error': 'Please log in'}, 401);
        }
        posts.add({for (final m in RegExp('name="([^"]+)"[^\r]*\r\n(?:[^\r]+\r\n)*\r\n([^\r]*)').allMatches(latin1.decode(r.bodyBytes))) m[1]!: m[2]!});
        return json({'listing': item(posts.last['type']!)}, 201);
      case 'POST /auth/register':
        return json({'accessToken': 'a', 'refreshToken': 'r', 'user': user}, 201);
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

  Future<void> district(WidgetTester t, String name) async {
    await tap(t, find.byType(DropdownButtonFormField<int>));
    await t.tap(find.text(name).last);
    await t.pumpAndSettle();
  }

  Future<void> area(WidgetTester t, String name, [String place = '']) async {
    await tap(t, find.text('Select Area'));
    await district(t, name);
    await t.enterText(find.widgetWithText(TextField, 'Specific Location (optional)'), place);
    await tap(t, find.text('Show items'));
  }

  Future<void> openForm(WidgetTester t, String title) async {
    await t.tap(find.byTooltip(title));
    await t.pumpAndSettle();
  }

  Finder field(String label) => find.widgetWithText(TextFormField, label);

  /// Fills in everything except the photo.
  Future<void> fillIn(WidgetTester t, String name) async {
    await t.enterText(field('Item name *'), name);
    await t.enterText(field('Description (optional)'), 'With a blue zip');
    await district(t, 'Lalitpur');
    await t.enterText(field('Specific Location *'), 'Jawalakhel,  near the parking area');
    await tap(t, find.text('Both'));
    await t.enterText(field('Phone number *'), '9800000000');
    await t.pumpAndSettle();
  }

  Finder postButton() => find.widgetWithText(FilledButton, 'Post Item');
  const filled = {'title': 'Wallet', 'description': 'With a blue zip', 'districtId': '12', 'customPlace': 'Jawalakhel, near the parking area',
    'contactPreference': 'both', 'phone': '9800000000', 'showPhone': 'true', 'useSample': 'true'};

  testWidgets('Select Area: district and optional specific location for both lists; kept, changed and cleared', (t) async {
    await start(t);
    final button = t.getRect(find.widgetWithText(FilledButton, 'Select Area'));
    expect(button.right, greaterThan(360)); // top right
    expect(button.top, lessThan(120));
    await tap(t, find.text('Select Area'));
    expect(t.widget<FilledButton>(find.widgetWithText(FilledButton, 'Show items')).enabled, isFalse); // a district is needed
    expect(find.textContaining('Province'), findsNothing);
    await tap(t, find.widgetWithText(OutlinedButton, 'Clear Filter'));
    await area(t, 'Kathmandu');
    expect(server.lists.last, allOf(containsPair('type', 'found'), containsPair('districtId', '11')));
    expect(server.lists.last.containsKey('place'), isFalse);
    await area(t, 'Kathmandu', '  new   Baneshwor ');
    expect(find.text('new Baneshwor, Kathmandu'), findsOneWidget);
    expect(server.lists.last, containsPair('place', 'new Baneshwor'));
    await tap(t, find.text('Lost Item'));
    expect(find.text('new Baneshwor, Kathmandu'), findsOneWidget);
    expect(server.lists.last, allOf(containsPair('type', 'lost'), containsPair('districtId', '11'), containsPair('place', 'new Baneshwor')));

    await start(t); // app opened again
    expect(find.text('new Baneshwor, Kathmandu'), findsOneWidget);
    await area(t, 'Kaski');
    expect(find.text('No found items in Kaski yet.'), findsOneWidget);
    await tap(t, find.text('Clear Filter'));
    expect(server.lists.last.keys, isNot(contains('districtId')));
    expect(find.text('Black wallet'), findsOneWidget);
  });

  testWidgets('An area saved by an older version is ignored when it has no district', (t) async {
    SharedPreferences.setMockInitialValues({'browse_area': jsonEncode({'province': {'id': 1, 'kind': 'province', 'name': 'Bagmati Province'}, 'district': null})});
    await start(t);
    expect(find.text('Clear Filter'), findsNothing);
    expect(find.text('Black wallet'), findsOneWidget);
  });

  testWidgets('+ opens the form of the open page without a login; missing fields are reported', (t) async {
    await start(t, size: const Size(320, 568));
    await openForm(t, 'Post Found Item');
    expect(find.text('Date found (optional)'), findsOneWidget);
    await t.pageBack();
    await t.pumpAndSettle();
    await tap(t, find.text('Lost Item'));
    await openForm(t, 'Post Lost Item');
    expect(find.text('Date lost (optional)'), findsOneWidget);
    await tap(t, postButton());
    expect(find.text('Please enter the item name'), findsOneWidget);
    expect(find.text('Please choose the district'), findsOneWidget);
    expect(find.text('Please enter the specific location'), findsOneWidget);
    expect(find.text('Log in'), findsNothing);
    expect(server.posts, isEmpty);
    expect(t.takeException(), isNull);
  });

  testWidgets('Signed out: a cancelled login keeps the form; logging in then posts it once', (t) async {
    await start(t);
    await tap(t, find.text('Lost Item'));
    await openForm(t, 'Post Lost Item');
    await fillIn(t, 'Wallet');
    await tap(t, postButton());
    expect(find.textContaining('Everything you filled in is kept'), findsOneWidget);
    expect(find.text('New here? Create an account'), findsOneWidget);
    expect(server.posts, isEmpty);
    await t.pageBack();
    await t.pumpAndSettle();
    expect(find.textContaining('Not posted yet'), findsOneWidget);
    expect(find.text('Jawalakhel,  near the parking area'), findsOneWidget);
    expect(find.text('Lalitpur'), findsOneWidget);
    await tap(t, postButton());
    await logIn(t);
    expect(find.text('Your listing is live.'), findsOneWidget);
    expect(find.text('Lost Items'), findsOneWidget);
    expect(server.posts, hasLength(1));
    for (final e in {...filled, 'type': 'lost'}.entries) {
      expect(server.posts.single[e.key], e.value, reason: e.key);
    }
    expect(server.posts.single['submissionId'], matches(RegExp(r'^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$')));
  });

  testWidgets('Signed out: creating an account also continues', (t) async {
    await start(t);
    await openForm(t, 'Post Found Item');
    await fillIn(t, 'Wallet');
    await tap(t, postButton());
    await tap(t, find.text('New here? Create an account'));
    await t.enterText(field('Your name'), 'Newcomer');
    await t.enterText(field('Email'), 'new@example.com');
    await t.enterText(field('Password'), 'password123');
    await tap(t, find.widgetWithText(FilledButton, 'Create account'));
    expect(find.text('Please accept the Terms of Use and the Privacy Policy.'), findsOneWidget);
    await tap(t, find.byType(CheckboxListTile));
    await tap(t, find.widgetWithText(FilledButton, 'Create account'));
    expect(find.text('Your listing is live.'), findsOneWidget);
    expect(server.posts.single, containsPair('type', 'found'));
    expect(server.posts.single, containsPair('useSample', 'true'));
  });

  testWidgets('An administrator who posts signed out returns to the lists, not to the admin view', (t) async {
    server.role = 'admin';
    await start(t);
    await openForm(t, 'Post Found Item');
    await fillIn(t, 'Wallet');
    await tap(t, postButton());
    await logIn(t);
    expect(find.text('Found Items'), findsOneWidget);
    expect(server.posts, hasLength(1));
  });

  testWidgets('An ended session asks for the login and then posts; two quick taps post once', (t) async {
    await start(t);
    await openForm(t, 'Post Found Item');
    await fillIn(t, 'Wallet');
    await tap(t, postButton());
    server.expired = true;
    await logIn(t);
    expect(server.posts, isEmpty);
    await logIn(t);
    expect(server.posts, hasLength(1));
    await openForm(t, 'Post Found Item');
    await fillIn(t, 'Pen');
    await t.ensureVisible(postButton());
    await t.pumpAndSettle();
    await t.tap(postButton());
    await t.tap(postButton());
    await t.pumpAndSettle();
    expect(server.posts, hasLength(2));
  });

  testWidgets('One sample picture per item name, marked SAMPLE; unknown names get none; it can be left out', (t) async {
    await start(t);
    await openForm(t, 'Post Found Item');
    expect(find.text('SAMPLE'), findsNothing);
    Future<void> name(String s) async {
      await t.enterText(field('Item name *'), s);
      await t.pump(const Duration(milliseconds: 350));
      await t.pumpAndSettle();
    }

    String picture() => t.widget<CachedNetworkImage>(find.descendant(of: find.byType(PostListingPage), matching: find.byType(CachedNetworkImage))).imageUrl;
    await name('Wallet');
    expect(find.text('SAMPLE'), findsOneWidget);
    expect(picture(), 'https://found-and-lost-red.vercel.app/samples/wallet.webp');
    await name('pen');
    expect(picture(), endsWith('/samples/pen.webp'));
    await name('Strange thing');
    expect(find.text('SAMPLE'), findsNothing);
    await name('Wallet');
    await tap(t, find.text('No picture'));
    expect(find.text('SAMPLE'), findsNothing);
    await tap(t, find.text('Use sample picture'));
    expect(find.text('SAMPLE'), findsOneWidget);
  });

  testWidgets('A sample picture is marked on the card and on the details page', (t) async {
    server.sample = {'key': 'wallet', 'name': 'Wallet', 'url': '/samples/wallet.webp'};
    await start(t);
    expect(find.text('SAMPLE'), findsOneWidget);
    await tap(t, find.text('Black wallet'));
    expect(find.text('SAMPLE'), findsOneWidget);
    expect(find.textContaining('is not a photo of this item'), findsOneWidget);
  });

  testWidgets('Posting outside the chosen area clears it, so the new item is visible', (t) async {
    await start(t);
    await area(t, 'Kaski');
    await openForm(t, 'Post Found Item');
    await fillIn(t, 'Wallet');
    await tap(t, postButton());
    await logIn(t);
    expect(find.text('Clear Filter'), findsNothing);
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
