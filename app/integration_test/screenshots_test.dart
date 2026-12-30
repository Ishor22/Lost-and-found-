// Google Play screenshots. Needs the made-up data of .github/screenshots/seed.mjs; see screenshots.yml.
import 'dart:async';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:found_and_lost/main.dart' as app;

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  WidgetsApp.debugAllowBannerOverride = false;

  testWidgets('screenshots', (t) async {
    Future<void> wait([int ms = 1500]) async {
      for (var i = 0; i < ms ~/ 100; i++) {
        await t.pump(const Duration(milliseconds: 100));
      }
    }

    Future<void> see(Finder f) async {
      for (var i = 0; i < 300 && f.evaluate().isEmpty; i++) {
        await t.pump(const Duration(milliseconds: 100));
      }
      expect(f, findsWidgets);
    }

    Future<void> tap(Finder f) async {
      await see(f);
      await t.ensureVisible(f.first);
      await wait(400);
      await t.tap(f.first);
      await wait();
    }

    Future<void> shot(String name) async {
      FocusManager.instance.primaryFocus?.unfocus();
      await wait(3000); // pictures loaded, animations finished
      // Outside the test's zone, so the line reaches the device log at once: run.sh captures the screen then.
      // ignore: avoid_print
      Zone.root.run(() => print('SHOT:$name'));
      await wait(5000);
    }

    Future<void> district(String name) async {
      await tap(find.byType(DropdownButtonFormField<int>));
      await t.scrollUntilVisible(find.text(name).hitTestable(), 250, scrollable: find.byType(Scrollable).last);
      await t.tap(find.text(name).last);
      await wait();
    }

    Future<void> back() async {
      await t.pageBack();
      await wait();
    }

    app.main();
    await see(find.text('Black wallet'));
    await shot('01-found-items');

    await tap(find.text('Lost Item'));
    await see(find.text('Laptop'));
    await shot('02-lost-items');

    await tap(find.text('Found Item'));
    await tap(find.text('Select Area'));
    await district('Kathmandu');
    await shot('03-select-area');
    await tap(find.text('Show items'));
    await see(find.text('Clear Filter'));
    await shot('04-filtered-by-district');
    await tap(find.text('Clear Filter'));

    Future<void> form(String type, String item, String where, String place, String shotName) async {
      await tap(find.byTooltip(type));
      await t.enterText(find.widgetWithText(TextFormField, 'Item name *'), item);
      await wait(1000);
      await district(where);
      await t.enterText(find.widgetWithText(TextFormField, 'Specific Location *'), place);
      await wait(500);
      await t.drag(find.byType(SingleChildScrollView).first, const Offset(0, 2000));
      await shot(shotName);
      await back();
    }

    await form('Post Found Item', 'Wallet', 'Kathmandu', 'Ratna Park, near the gate', '05-post-found-item');
    await tap(find.text('Lost Item'));
    await form('Post Lost Item', 'Keys', 'Lalitpur', 'Jawalakhel chowk', '06-post-lost-item');
    await tap(find.text('Found Item'));

    await tap(find.byTooltip('Log in'));
    await tap(find.text('Log in or create account'));
    await t.enterText(find.widgetWithText(TextFormField, 'Email'), 'ramesh@example.com');
    await t.enterText(find.widgetWithText(TextFormField, 'Password'), 'screenshot-pass');
    await tap(find.widgetWithText(FilledButton, 'Log in'));
    await see(find.text('My account'));
    await back();

    await tap(find.text('Black wallet'));
    await see(find.text('Message'));
    await shot('07-item-details');
    await tap(find.text('Message'));
    await see(find.textContaining('police post'));
    await shot('08-private-messages');
  });
}
