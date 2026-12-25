import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:found_and_lost/api/api_client.dart';
import 'package:found_and_lost/models.dart';
import 'package:found_and_lost/screens/home_shell.dart';
import 'package:found_and_lost/state/auth_state.dart';
import 'package:found_and_lost/state/browse_state.dart';
import 'package:found_and_lost/state/notifications_state.dart';
import 'package:found_and_lost/theme.dart';
import 'package:found_and_lost/widgets/listing_card.dart';

Map<String, dynamic> json({String? thumb, double? km, String? label = 'Thamel, Kathmandu', String desc = 'Black leather, two cards inside'}) => {
      'id': 'a', 'type': 'found', 'title': 'Black wallet', 'category': 'wallets', 'description': desc, 'status': 'active',
      'createdAt': DateTime.now().toIso8601String(), 'isOwner': false, 'posterName': 'Anu', 'thumbUrl': thumb, 'distanceKm': km,
      'location': {'label': label}, 'contact': {'preference': 'message', 'canCall': false, 'canMessage': true},
    };

class FakeApi extends ApiClient {
  final types = <String?>[];
  @override
  Future<ListingPage> listings({String? type, String? q, String? category, int? from, bool mine = false, String? status, int page = 1, int pageSize = 20, Area? area}) async {
    types.add(type);
    return ListingPage([Listing.fromJson(json(km: 1.4))], 1);
  }
}

void main() {
  group('Listing model', () {
    test('formats approximate distance, never inventing one', () {
      expect(Listing.fromJson(json(km: 0.4)).distanceText, '< 1 km');
      expect(Listing.fromJson(json(km: 4.74)).distanceText, '5 km');
      expect(Listing.fromJson(json(km: 142.6)).distanceText, '143 km');
      expect(Listing.fromJson(json()).distanceText, isNull);
    });
    test('builds short place names from the location parts', () {
      Listing at(Map<String, dynamic> loc) => Listing.fromJson({...json(), 'location': loc});
      expect(at({'place': 'New Baneshwor', 'municipality': 'Kathmandu Metropolitan City', 'district': 'Kathmandu'}).shortLocation, 'New Baneshwor, Kathmandu');
      expect(at({'municipality': 'Pokhara Metropolitan City', 'district': 'Kaski'}).shortLocation, 'Pokhara, Kaski');
      expect(at({'municipality': 'Lalitpur Metropolitan City', 'district': 'Lalitpur'}).shortLocation, 'Lalitpur');
      expect(at({'customPlace': 'Behind the temple', 'district': 'Bhaktapur'}).detailLocation, 'Behind the temple, Bhaktapur');
      expect(at({'province': 'Bagmati Province'}).shortLocation, 'Bagmati Province');
      expect(at({}).shortLocation, isNull);
    });
    test('categories cover the spec', () {
      expect(categories.map((c) => c.label), ['Mobile phones', 'Wallets', 'Bags', 'Documents', 'Keys', 'Jewelry', 'Money', 'Vehicles', 'Pets', 'Other']);
    });
  });

  testWidgets('ListingCard shows photo slot, name, location, description and distance', (tester) async {
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: ListingCard(listing: Listing.fromJson(json(km: 1.4)), onTap: () {}))));
    expect(find.text('Black wallet'), findsOneWidget);
    expect(find.text('Thamel, Kathmandu'), findsOneWidget);
    expect(find.text('Black leather, two cards inside'), findsOneWidget);
    expect(find.text('1 km'), findsOneWidget);
  });

  testWidgets('Only demo listings carry the DEMO label', (tester) async {
    Widget card(bool demo) => MaterialApp(home: Scaffold(body: ListingCard(listing: Listing.fromJson({...json(), 'isDemo': demo}), onTap: () {})));
    await tester.pumpWidget(card(true));
    expect(find.text('DEMO'), findsOneWidget);
    await tester.pumpWidget(card(false));
    expect(find.text('DEMO'), findsNothing);
  });

  testWidgets('ListingCard without location shows no distance', (tester) async {
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: ListingCard(listing: Listing.fromJson(json(label: null)), onTap: () {}))));
    expect(find.text('Location not specified'), findsOneWidget);
    expect(find.textContaining('km'), findsNothing);
  });

  Future<void> pumpHome(WidgetTester tester, ApiClient api, {BrowseState? browse}) async {
    await tester.pumpWidget(MultiProvider(
      providers: [
        Provider<ApiClient>.value(value: api),
        ChangeNotifierProvider(create: (_) => AuthState(api)),
        ChangeNotifierProvider(create: (_) => browse ?? BrowseState()),
        ChangeNotifierProvider(create: (_) => NotificationsState(api)),
      ],
      child: MaterialApp(theme: appTheme(), home: const HomeShell()),
    ));
    await tester.pumpAndSettle();
  }

  testWidgets('App opens on Found Items; side menu has only Found Item and Lost Item', (tester) async {
    await pumpHome(tester, FakeApi());
    expect(find.text('FOUND & LOST'), findsOneWidget);
    expect(find.text('Found Items'), findsOneWidget);
    expect(find.text('Recently Found'), findsOneWidget);
    expect(find.text('Search found items…'), findsOneWidget);
    expect(find.text('Black wallet'), findsOneWidget); // browsing works without an account

    tester.firstState<ScaffoldState>(find.byType(Scaffold)).openDrawer();
    await tester.pumpAndSettle();
    Finder inDrawer(Finder f) => find.descendant(of: find.byType(Drawer), matching: f);
    expect(inDrawer(find.byType(ListTile)), findsNWidgets(2));
    expect(tester.widget<ListTile>(inDrawer(find.widgetWithText(ListTile, 'Found Item'))).selected, isTrue);
    expect(tester.widget<ListTile>(inDrawer(find.widgetWithText(ListTile, 'Lost Item'))).selected, isFalse);

    await tester.tap(inDrawer(find.text('Lost Item')));
    await tester.pumpAndSettle();
    expect(find.byType(Drawer), findsNothing);
    expect(find.text('Lost Items'), findsOneWidget);
    expect(find.text('Recently Lost'), findsOneWidget);
    expect(find.text('Search lost items…'), findsOneWidget);
  });

  testWidgets('Bottom bar switches between found and lost, requesting the matching data', (tester) async {
    final api = FakeApi();
    await pumpHome(tester, api);
    await tester.tap(find.text('Lost Item'));
    await tester.pumpAndSettle();
    expect(find.text('Lost Items'), findsOneWidget);
    await tester.tap(find.text('Found Item'));
    await tester.pumpAndSettle();
    expect(find.text('Found Items'), findsOneWidget);
    expect(api.types, ['found', 'lost', 'found']);
  });

  testWidgets('Sort label is only "Nearby first" when an area is chosen', (tester) async {
    await pumpHome(tester, FakeApi());
    expect(find.text('Newest first'), findsOneWidget);
    await tester.tap(find.text('Newest first'));
    await tester.pumpAndSettle();
    expect(find.text('Choose a place near you'), findsOneWidget);
    expect(find.text('Wallets'), findsOneWidget); // category filter is still available
  });

  testWidgets('With an area chosen the list is sorted nearby first', (tester) async {
    final browse = BrowseState()..location = LocationItem(id: 5, kind: 'municipality', name: 'Kathmandu');
    await pumpHome(tester, FakeApi(), browse: browse);
    expect(find.text('Nearby first'), findsOneWidget);
  });

  testWidgets('Posting and messages are reached from the profile icon', (tester) async {
    await pumpHome(tester, FakeApi());
    await tester.tap(find.byTooltip('Log in'));
    await tester.pumpAndSettle();
    expect(find.text('Post Found Item'), findsOneWidget);
    await tester.ensureVisible(find.text('Post Lost Item'));
    await tester.tap(find.text('Post Lost Item'));
    await tester.pumpAndSettle();
    expect(find.text('Log in or create an account to post an item.'), findsOneWidget);
  });

  for (final size in const [Size(320, 568), Size(800, 360), Size(1024, 1366)]) {
    testWidgets('Layout does not overflow at ${size.width.round()}x${size.height.round()}', (tester) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await pumpHome(tester, FakeApi(), browse: BrowseState()..location = LocationItem(id: 5, kind: 'municipality', name: 'Kathmandu')
        ..area = Area(LocationItem(id: 1, kind: 'province', name: 'Bagmati Province'), LocationItem(id: 2, kind: 'district', name: 'Kathmandu'), LocationItem(id: 5, kind: 'municipality', name: 'Kathmandu Metropolitan City')));
      await tester.tap(find.text('Select Area'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      await tester.tapAt(const Offset(5, 5));
      await tester.pumpAndSettle();
      tester.firstState<ScaffoldState>(find.byType(Scaffold)).openDrawer();
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });
  }
}
