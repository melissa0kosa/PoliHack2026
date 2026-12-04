import 'package:material_ui/material_ui.dart';

import '../shell/empty_state.dart';

/// Zero-waste recipe suggestions (built in issue #10).
class RecipesScreen extends StatelessWidget {
  const RecipesScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Recipes')),
      body: const EmptyState(
        icon: Icons.restaurant_menu,
        title: 'No recipes yet',
        message: 'Add food to your fridge to get recipes that use it up.',
      ),
    );
  }
}
