import 'package:go_router/go_router.dart';

import '../features/fridge/fridge_screen.dart';
import '../features/recipes/recipes_screen.dart';
import '../features/shell/home_shell.dart';
import '../features/shopping/shopping_list_screen.dart';

abstract final class Routes {
  static const fridge = '/fridge';
  static const recipes = '/recipes';
  static const shopping = '/shopping';
}

GoRouter buildRouter() => GoRouter(
  initialLocation: Routes.fridge,
  routes: [
    StatefulShellRoute.indexedStack(
      builder: (context, state, shell) => HomeShell(shell: shell),
      branches: [
        StatefulShellBranch(
          routes: [
            GoRoute(
              path: Routes.fridge,
              builder: (context, state) => const FridgeScreen(),
            ),
          ],
        ),
        StatefulShellBranch(
          routes: [
            GoRoute(
              path: Routes.recipes,
              builder: (context, state) => const RecipesScreen(),
            ),
          ],
        ),
        StatefulShellBranch(
          routes: [
            GoRoute(
              path: Routes.shopping,
              builder: (context, state) => const ShoppingListScreen(),
            ),
          ],
        ),
      ],
    ),
  ],
);
