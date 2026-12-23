import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import { getStorage, connectStorageEmulator } from 'firebase/storage';
import { getFunctions, connectFunctionsEmulator } from 'firebase/functions';
import { ENV } from './env.js';

let cached = null;

/**
 * Lazily initializes Firebase SDK instances only when running in live mode.
 * Returns null in DEMO_MODE so the app works with zero cloud credentials.
 */
export function getFirebase() {
  if (ENV.DEMO_MODE) return null;
  if (cached) return cached;

  const app = initializeApp(ENV.FIREBASE_CONFIG);
  const auth = getAuth(app);
  const db = getFirestore(app);
  const storage = getStorage(app);
  const functions = getFunctions(app);

  if (ENV.USE_EMULATORS) {
    connectAuthEmulator(auth, 'http://localhost:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, 'localhost', 8080);
    connectStorageEmulator(storage, 'localhost', 9199);
    connectFunctionsEmulator(functions, 'localhost', 5001);
  }

  cached = { app, auth, db, storage, functions };
  return cached;
}
