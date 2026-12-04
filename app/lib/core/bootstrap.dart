import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../firebase_options.dart';

/// Result of starting Firebase and signing in, computed once in `main`.
class BootstrapResult {
  const BootstrapResult({this.uid, this.error});

  /// Anonymous user id, or null when Firebase could not start.
  final String? uid;

  /// Why Firebase is unavailable, for the banner shown in the app.
  final String? error;

  bool get isSignedIn => uid != null;
}

/// Overridden in `main` (and in tests) with the real result.
final bootstrapProvider = Provider<BootstrapResult>(
  (ref) => const BootstrapResult(error: 'Not initialised'),
);

/// Starts Firebase and signs in anonymously. Never throws: the app must still
/// open (with mock data) before the Firebase project is configured.
Future<BootstrapResult> bootstrapFirebase() async {
  try {
    await Firebase.initializeApp(
      options: DefaultFirebaseOptions.currentPlatform,
    );
    final auth = FirebaseAuth.instance;
    final user = auth.currentUser ?? (await auth.signInAnonymously()).user;
    return BootstrapResult(uid: user?.uid);
  } on UnsupportedError catch (e) {
    return BootstrapResult(error: e.message ?? 'Firebase is not configured');
  } catch (e) {
    debugPrint('Firebase bootstrap failed: $e');
    return BootstrapResult(error: 'Could not connect to Firebase');
  }
}
