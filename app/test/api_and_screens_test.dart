import 'dart:convert';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:found_and_lost/api/api_client.dart';
import 'package:found_and_lost/models.dart';
import 'package:found_and_lost/screens/listing_detail_page.dart';
import 'package:found_and_lost/screens/listing_list_page.dart';
import 'package:found_and_lost/screens/post_listing_page.dart';
import 'package:found_and_lost/state/auth_state.dart';
import 'package:found_and_lost/state/browse_state.dart';
import 'package:found_and_lost/state/notifications_state.dart';

Map<String, dynamic> listingJson({String id = 'l1', bool owner = false, bool call = true, bool msg = true, double? km = 2.5}) => {
      'id': id, 'type': 'lost', 'title': 'Brown wallet', 'category': 'wallets', 'description': 'Has a citizenship card', 'status': 'active',
      'createdAt': '2026-12-01T10:00:00.000Z', 'isOwner': owner, 'posterName': 'Anu', 'eventDate': '2026-11-30', 'distanceKm': km,
      'location': {'label': 'Thamel, Kathmandu', 'district': 'Kathmandu', 'municipality': 'Kathmandu Metropolitan City', 'place': 'Thamel', 'province': 'Bagmati Province'},
      'contact': {'preference': 'both', 'canCall': call, 'canMessage': msg, 'phone': call ? '9800000000' : null, 'showPhone': owner ? true : null},
    };

Widget host(ApiClient api, Widget child, {BrowseState? browse}) => MultiProvider(
      providers: [
        Provider<ApiClient>.value(value: api),
        ChangeNotifierProvider(create: (_) => AuthState(api)),
        ChangeNotifierProvider.value(value: browse ?? BrowseState()),
        ChangeNotifierProvider(create: (_) => NotificationsState(api)),
      ],
      child: MaterialApp(home: child),
    );

bool enabled(WidgetTester t, String label) => t.widget<ButtonStyleButton>(find.ancestor(of: find.text(label), matching: find.bySubtype<ButtonStyleButton>())).enabled;

void tall(WidgetTester t) {
  t.view.physicalSize = const Size(800, 3200);
  t.view.devicePixelRatio = 1.0;
  addTearDown(t.view.reset);
}

void main() {
  group('ApiClient (against a mocked server)', () {
    test('listings sends type, category and browsing location, and parses distance', () async {
      late Uri seen;
      final api = ApiClient(client: MockClient((r) async {
        seen = r.url;
        return http.Response(jsonEncode({'items': [listingJson()], 'total': 1}), 200);
      }));
      final page = await api.listings(type: 'lost', category: 'wallets', from: 183, q: 'wallet');
      expect(seen.path, '/api/v1/listings');
      expect(seen.queryParameters, containsPair('type', 'lost'));
      expect(seen.queryParameters, containsPair('from', '183'));
      expect(seen.queryParameters, containsPair('category', 'wallets'));
      expect(page.items.single.distanceText, '3 km');
    });

    test('maps server errors to readable messages', () async {
      final api = ApiClient(client: MockClient((r) async => http.Response(jsonEncode({'error': 'Listing not found'}), 404)));
      expect(() => api.listing('x'), throwsA(isA<ApiException>().having((e) => e.message, 'message', 'Listing not found')));
    });

    test('offline state gives a friendly message', () async {
      final api = ApiClient(client: MockClient((r) async => throw http.ClientException('no network')));
      expect(() => api.listings(), throwsA(isA<ApiException>().having((e) => e.message, 'message', contains('Cannot reach the server'))));
    });
  });

  testWidgets('Lost list page loads cards for an anonymous visitor and shows server errors with retry', (tester) async {
    var fail = true;
    final api = ApiClient(client: MockClient((r) async => fail
        ? http.Response(jsonEncode({'error': 'Server error'}), 500)
        : http.Response(jsonEncode({'items': [listingJson()], 'total': 1}), 200)));
    await tester.pumpWidget(host(api, const Scaffold(body: ListingListPage(type: 'lost'))));
    await tester.pumpAndSettle();
    expect(find.text('Server error'), findsOneWidget);
    fail = false;
    await tester.tap(find.text('Try again'));
    await tester.pumpAndSettle();
    expect(find.text('Brown wallet'), findsOneWidget);
    expect(find.text('Thamel'), findsOneWidget); // the district is a text of its own, so it is never cut off
    expect(find.text(', Kathmandu'), findsOneWidget);
    expect(find.text('3 km'), findsOneWidget);
  });

  group('detail page', () {
    Future<void> open(WidgetTester t, Map<String, dynamic> json) async {
      final api = ApiClient(client: MockClient((r) async => http.Response(jsonEncode(r.url.path.endsWith('/matches') ? {'items': []} : {'listing': json}), 200)));
      await t.pumpWidget(host(api, const ListingDetailPage(listingId: 'l1')));
      await t.pumpAndSettle();
    }

    testWidgets('shows description, date, location parts, distance and both contact options', (tester) async {
      await open(tester, listingJson());
      expect(find.text('Brown wallet'), findsOneWidget);
      expect(find.text('Has a citizenship card'), findsOneWidget);
      expect(find.text('Item Details'), findsOneWidget);
      expect(find.text('Thamel, Kathmandu • ~3 km'), findsOneWidget);
      expect(find.text('Lost: Nov 30, 2026'), findsOneWidget);
      expect(find.text('Call'), findsOneWidget);
      expect(find.text('Message'), findsOneWidget);
      expect(find.byTooltip('Call the poster'), findsOneWidget);
      expect(find.byTooltip('Message the poster'), findsOneWidget);
      expect(find.text('Manage your listing'), findsNothing);
    });

    testWidgets('disables Call and says why when the owner keeps the number private', (tester) async {
      await open(tester, listingJson(call: false));
      expect(enabled(tester, 'Call'), isFalse);
      expect(find.text('The poster has not shared a phone number.'), findsOneWidget);
      expect(find.byTooltip('Call the poster'), findsNothing);
      expect(enabled(tester, 'Message'), isTrue);
    });

    testWidgets('a demo listing is clearly labelled and offers no contact or report', (tester) async {
      await open(tester, {...listingJson(), 'isDemo': true});
      expect(find.textContaining('DEMO: this is an example, not a real'), findsOneWidget);
      expect(enabled(tester, 'Call'), isFalse);
      expect(enabled(tester, 'Message'), isFalse);
      expect(find.text('Report'), findsNothing);
      expect(find.byTooltip('Call the poster'), findsNothing);
      expect(find.byTooltip('Message the poster'), findsNothing);
    });

    testWidgets('disables Message for phone-only posters and shows no distance when it is unknown', (tester) async {
      await open(tester, listingJson(msg: false, km: null));
      expect(enabled(tester, 'Call'), isTrue);
      expect(enabled(tester, 'Message'), isFalse);
      expect(find.text('The poster prefers phone calls.'), findsOneWidget);
      expect(find.text('Thamel, Kathmandu'), findsOneWidget);
      expect(find.textContaining('km'), findsNothing);
    });

    testWidgets('messaging requires login: anonymous users are sent to the login screen', (tester) async {
      tall(tester);
      await open(tester, listingJson());
      await tester.ensureVisible(find.text('Message'));
      await tester.tap(find.text('Message'));
      await tester.pumpAndSettle();
      expect(find.text('Log in to send a private message.'), findsOneWidget);
      expect(find.text('Email'), findsOneWidget);
    });

    testWidgets('owners get management controls, others do not', (tester) async {
      await open(tester, listingJson(owner: true));
      await tester.ensureVisible(find.text('Manage your listing'));
      expect(find.text('Mark as returned'), findsOneWidget);
      expect(find.text('Delete listing'), findsOneWidget);
      expect(find.text('Message'), findsNothing); // nobody can message or call themselves
      expect(find.text('Call'), findsNothing);
    });
  });

  group('posting form', () {
    testWidgets('item name, district and specific location are required; submitting without them is blocked', (tester) async {
      tall(tester);
      var calls = 0;
      final api = ApiClient(client: MockClient((r) async { if (r.method != 'GET') calls++; return http.Response('{"items": []}', 200); }));
      await tester.pumpWidget(host(api, const PostListingPage(type: 'found')));
      expect(find.text('Post Found Item'), findsOneWidget);
      await tester.pumpAndSettle(); // the districts
      await tester.ensureVisible(find.widgetWithText(FilledButton, 'Post Item'));
      await tester.tap(find.widgetWithText(FilledButton, 'Post Item'));
      await tester.pump();
      expect(find.text('Please enter the item name'), findsOneWidget);
      expect(find.text('Please choose the district'), findsOneWidget);
      expect(find.text('Please enter the specific location'), findsOneWidget);
      expect(calls, 0);
    });

    testWidgets('nothing is sent while the districts could not be loaded', (tester) async {
      tall(tester);
      final api = ApiClient(client: MockClient((r) async => http.Response(jsonEncode({'error': 'Server error'}), 500)));
      await tester.pumpWidget(host(api, const PostListingPage(type: 'found')));
      await tester.pumpAndSettle();
      expect(find.text('Try again'), findsOneWidget);
      await tester.enterText(find.widgetWithText(TextFormField, 'Item name *'), 'Hat');
      await tester.enterText(find.widgetWithText(TextFormField, 'Specific Location *'), 'Thamel');
      await tester.tap(find.widgetWithText(FilledButton, 'Post Item'));
      await tester.pumpAndSettle();
      expect(find.text('Please choose the district'), findsOneWidget);
      expect(find.text('Email'), findsNothing);
    });

    testWidgets('editing an older listing keeps its location and photo unless they are changed', (tester) async {
      tall(tester);
      final sent = <String>[];
      final old = {...listingJson(owner: true), 'thumbUrl': 'https://example.com/t.webp', 'imageUrl': 'https://example.com/i.webp'};
      old['location'] = <String, dynamic>{...old['location'] as Map<String, dynamic>, 'districtId': 11};
      final api = ApiClient(client: MockClient((r) async {
        if (r.method == 'PATCH') sent.add(r.body);
        if (r.url.path.endsWith('/auth/login')) return http.Response(jsonEncode({'accessToken': 'a', 'refreshToken': 'r', 'user': {'id': 'u', 'email': 'a@example.com', 'displayName': 'Anu', 'role': 'user'}}), 200);
        if (r.url.path.endsWith('/locations')) return http.Response(jsonEncode({'items': [{'id': 11, 'kind': 'district', 'name': 'Kathmandu'}]}), 200);
        if (r.url.path.endsWith('/match')) return http.Response(jsonEncode({'sample': {'key': 'wallet', 'name': 'Wallet', 'url': '/samples/wallet.webp'}}), 200);
        return http.Response(jsonEncode({'listing': old}), 200);
      }));
      Future<void> save(Future<void> Function() change) async {
        await tester.pumpWidget(const SizedBox()); // start afresh
        await tester.pumpWidget(host(api, PostListingPage(key: UniqueKey(), type: 'lost', existing: Listing.fromJson(old))));
        await tester.pumpAndSettle();
        final context = tester.element(find.byType(PostListingPage));
        await context.read<AuthState>().login('a@example.com', 'password123');
        expect(find.text('Kathmandu'), findsOneWidget);
        expect(find.text('Thamel'), findsOneWidget);
        expect(find.text('SAMPLE'), findsNothing); // it has a real photo
        await change();
        await tester.pumpAndSettle();
        await tester.tap(find.widgetWithText(FilledButton, 'Save changes'));
        await tester.pump(const Duration(seconds: 1));
      }

      FlutterSecureStorage.setMockInitialValues({});
      await save(() => tester.enterText(find.widgetWithText(TextFormField, 'Item name *'), 'Old wallet'));
      expect(sent.single, contains('Old wallet'));
      for (final f in ['districtId', 'customPlace', 'useSample', 'removeImage']) {
        expect(sent.single, isNot(contains(f)));
      }
      await save(() async {
        await tester.enterText(find.widgetWithText(TextFormField, 'Specific Location *'), 'Behind the school');
        await tester.tap(find.text('Remove photo'));
      });
      for (final f in ['districtId', 'Behind the school', 'useSample', 'removeImage']) {
        expect(sent.last, contains(f));
      }
    });

    testWidgets('phone contact requires a valid number; message-only does not ask for one', (tester) async {
      tall(tester);
      final api = ApiClient(client: MockClient((r) async => http.Response('{}', 201)));
      await tester.pumpWidget(host(api, const PostListingPage(type: 'lost')));
      expect(find.text('Phone number *'), findsNothing);
      await tester.ensureVisible(find.text('Phone'));
      await tester.tap(find.text('Phone'));
      await tester.pumpAndSettle();
      expect(find.text('Phone number *'), findsOneWidget);
      await tester.enterText(find.widgetWithText(TextFormField, 'Item name *'), 'Keys');
      await tester.ensureVisible(find.widgetWithText(FilledButton, 'Post Item'));
      await tester.tap(find.widgetWithText(FilledButton, 'Post Item'));
      await tester.pump();
      expect(find.text('Enter a valid phone number'), findsOneWidget);
    });

    testWidgets('only two location fields; date and photo are optional', (tester) async {
      tall(tester);
      final api = ApiClient(client: MockClient((r) async => http.Response('{}', 200)));
      await tester.pumpWidget(host(api, const PostListingPage(type: 'found')));
      expect(find.text('District *'), findsOneWidget);
      expect(find.text('Specific Location *'), findsOneWidget);
      expect(find.textContaining(RegExp('Province|Municipality')), findsNothing);
      expect(find.text('Date found (optional)'), findsOneWidget);
      expect(find.text('Photo (optional)'), findsNothing); // photo buttons are plain actions, never required
      expect(find.text('Gallery'), findsOneWidget);
    });
  });
}
