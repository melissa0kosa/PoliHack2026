import 'package:material_ui/material_ui.dart';

import '../shell/empty_state.dart';

/// Home screen: fridge inventory sorted by expiry (built in issue #7).
class FridgeScreen extends StatelessWidget {
  const FridgeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('My fridge')),
      body: const EmptyState(
        icon: Icons.kitchen,
        title: 'Your fridge is empty',
        message: 'Scan your first receipt to fill it.',
      ),
    );
  }
}
