# Smart Fridge app (Flutter)

Design: [../docs/superpowers/specs/2026-12-04-smart-fridge-design.md](../docs/superpowers/specs/2026-12-04-smart-fridge-design.md)

## Run it

1. Install the [Flutter SDK](https://docs.flutter.dev/get-started/install) (stable channel)
   and, for Android, Android Studio with an emulator or a phone with USB debugging.
2. From this `app/` folder:
   ```
   flutter pub get
   flutter run
   ```

Until the Firebase project is connected the app opens in **offline mode** (a banner says so)
and screens use mock data.

## Connect Firebase (after issue #1)

```
dart pub global activate flutterfire_cli
flutterfire configure      # pick the team's Firebase project, Android (+ iOS)
```

This overwrites `lib/firebase_options.dart` and adds `android/app/google-services.json`.
On start the app signs in anonymously.

## Check before committing

```
flutter analyze
flutter test
```

## Structure

```
lib/
  main.dart            starts Firebase, then the app
  app.dart             MaterialApp + theme + router
  firebase_options.dart  placeholder, replaced by flutterfire configure
  core/                bootstrap (Firebase + anonymous sign-in), router, theme
  features/
    shell/             bottom navigation, shared empty state
    fridge/  recipes/  shopping/   one folder per tab
```

State management: Riverpod. Navigation: go_router (`StatefulShellRoute`, one branch per tab).
