import 'package:material_ui/material_ui.dart';

import '../shell/empty_state.dart';

/// Learned shopping list and favourites (built in issue #12).
class ShoppingListScreen extends StatelessWidget {
  const ShoppingListScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Shopping list')),
      body: const EmptyState(
        icon: Icons.shopping_cart,
        title: 'Nothing to buy yet',
        message: 'Suggestions appear as the app learns what you buy.',
      ),
    );
  }
}
