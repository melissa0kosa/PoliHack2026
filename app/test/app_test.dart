import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:smart_fridge/app.dart';
import 'package:smart_fridge/core/bootstrap.dart';

Widget _app(BootstrapResult bootstrap) => ProviderScope(
  overrides: [bootstrapProvider.overrideWithValue(bootstrap)],
  child: const SmartFridgeApp(),
);

void main() {
  testWidgets('opens on the Fridge tab with its empty state', (tester) async {
    await tester.pumpWidget(_app(const BootstrapResult(uid: 'test-user')));
    await tester.pumpAndSettle();

    expect(find.text('My fridge'), findsOneWidget);
    expect(find.text('Scan your first receipt to fill it.'), findsOneWidget);
    expect(find.byKey(const Key('offline-banner')), findsNothing);
  });

  testWidgets('bottom navigation reaches Recipes and Shopping', (tester) async {
    await tester.pumpWidget(_app(const BootstrapResult(uid: 'test-user')));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Recipes'));
    await tester.pumpAndSettle();
    expect(find.text('No recipes yet'), findsOneWidget);

    await tester.tap(find.text('Shopping'));
    await tester.pumpAndSettle();
    expect(find.text('Nothing to buy yet'), findsOneWidget);

    await tester.tap(find.text('Fridge'));
    await tester.pumpAndSettle();
    expect(find.text('Your fridge is empty'), findsOneWidget);
  });

  testWidgets('shows the offline banner when Firebase is unavailable', (
    tester,
  ) async {
    await tester.pumpWidget(
      _app(const BootstrapResult(error: 'Firebase is not configured')),
    );
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('offline-banner')), findsOneWidget);
    expect(find.textContaining('Firebase is not configured'), findsOneWidget);
  });
}
