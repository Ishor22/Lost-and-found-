import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:found_and_lost/api/api_client.dart';
import 'package:found_and_lost/models.dart';
import 'package:found_and_lost/screens/home_shell.dart';
import 'package:found_and_lost/state/auth_state.dart';
import 'package:found_and_lost/state/browse_state.dart';
import 'package:found_and_lost/state/notifications_state.dart';
import 'package:found_and_lost/widgets/listing_card.dart';

Map<String, dynamic> json({String? thumb, double? km, String? label = 'Thamel, Kathmandu', String desc = 'Black leather, two cards inside'}) => {
      'id': 'a', 'type': 'found', 'title': 'Black wallet', 'category': 'wallets', 'description': desc, 'status': 'active',
      'createdAt': DateTime.now().toIso8601String(), 'isOwner': false, 'posterName': 'Anu', 'thumbUrl': thumb, 'distanceKm': km,
      'location': {'label': label}, 'contact': {'preference': 'message', 'canCall': false, 'canMessage': true},
    };

class FakeApi extends ApiClient {
  @override
  Future<ListingPage> listings({String? type, String? q, String? category, int? from, bool mine = false, String? status, int page = 1}) async =>
      ListingPage([Listing.fromJson(json(km: 1.4))], 1);
}

void main() {
  group('Listing model', () {
    test('formats approximate distance, never inventing one', () {
      expect(Listing.fromJson(json(km: 0.4)).distanceText, '< 1 km away');
      expect(Listing.fromJson(json(km: 4.74)).distanceText, '≈ 4.7 km away');
      expect(Listing.fromJson(json(km: 142.6)).distanceText, '≈ 143 km away');
      expect(Listing.fromJson(json()).distanceText, isNull);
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
    expect(find.text('≈ 1.4 km away'), findsOneWidget);
  });

  testWidgets('ListingCard without location shows no distance', (tester) async {
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: ListingCard(listing: Listing.fromJson(json(label: null)), onTap: () {}))));
    expect(find.text('Location not specified'), findsOneWidget);
    expect(find.textContaining('km'), findsNothing);
  });

  testWidgets('Side menu contains only Found Item and Lost Item; lists load for anonymous users', (tester) async {
    final api = FakeApi();
    await tester.pumpWidget(MultiProvider(
      providers: [
        Provider<ApiClient>.value(value: api),
        ChangeNotifierProvider(create: (_) => AuthState(api)),
        ChangeNotifierProvider(create: (_) => BrowseState()),
        ChangeNotifierProvider(create: (_) => NotificationsState(api)),
      ],
      child: const MaterialApp(home: HomeShell()),
    ));
    await tester.pumpAndSettle();
    expect(find.text('Black wallet'), findsOneWidget); // browsing works without an account
    expect(find.text('Post item'), findsOneWidget);

    final scaffold = tester.firstState<ScaffoldState>(find.byType(Scaffold));
    scaffold.openDrawer();
    await tester.pumpAndSettle();
    final drawerTiles = find.descendant(of: find.byType(Drawer), matching: find.byType(ListTile));
    expect(drawerTiles, findsNWidgets(2));
    expect(find.descendant(of: find.byType(Drawer), matching: find.text('Found Item')), findsOneWidget);
    expect(find.descendant(of: find.byType(Drawer), matching: find.text('Lost Item')), findsOneWidget);

    await tester.tap(find.descendant(of: find.byType(Drawer), matching: find.text('Lost Item')));
    await tester.pumpAndSettle();
    expect(find.text('Lost Item'), findsOneWidget); // app bar title now; drawer closed
  });
}
