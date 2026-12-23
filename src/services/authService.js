import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  signOut as fbSignOut,
} from 'firebase/auth';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { ENV } from '../config/env.js';
import { getFirebase } from '../config/firebase.js';
import { isUniversityEmail } from '../domain/fileRules.js';

let demoUser = null;
const demoListeners = new Set();

function notifyDemoAuth() {
  demoListeners.forEach((cb) => cb(demoUser));
}

export function subscribeAuth(callback) {
  if (ENV.DEMO_MODE) {
    demoListeners.add(callback);
    callback(demoUser);
    return () => demoListeners.delete(callback);
  }

  const { auth } = getFirebase();
  return onAuthStateChanged(auth, async (user) => {
    if (!user) {
      callback(null);
      return;
    }
    const token = await user.getIdTokenResult();
    callback({
      uid: user.uid,
      email: user.email,
      displayName: user.displayName || user.email.split('@')[0],
      role: token.claims.role || 'student',
    });
  });
}

export async function signInStudent({ email, password, displayName = '', mode = 'signin' }) {
  if (!isUniversityEmail(email, ENV.ALLOWED_EMAIL_DOMAIN)) {
    throw new Error(`Please use your @${ENV.ALLOWED_EMAIL_DOMAIN} email address.`);
  }
  if (!password || password.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }

  if (ENV.DEMO_MODE) {
    // Demo mode never stores passwords anywhere; it only creates an in-memory session.
    const cleanEmail = email.trim().toLowerCase();
    demoUser = {
      uid: `student-${cleanEmail.split('@')[0].replace(/[^a-z0-9]/gi, '')}`,
      email: cleanEmail,
      displayName: displayName.trim() || cleanEmail.split('@')[0].replace(/[._]/g, ' '),
      role: 'student',
    };
    notifyDemoAuth();
    return demoUser;
  }

  const { auth, db } = getFirebase();
  if (mode === 'signup') {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    const name = displayName.trim() || email.split('@')[0];
    await updateProfile(cred.user, { displayName: name });
    // Passwords are managed exclusively by Firebase Auth—never written to Firestore.
    await setDoc(doc(db, 'users', cred.user.uid), {
      displayName: name,
      email: cred.user.email,
      role: 'student',
      createdAt: serverTimestamp(),
    });
    return cred.user;
  }

  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export function enterDemoAdminSession() {
  if (!ENV.DEMO_MODE) {
    throw new Error('Demo admin switcher is disabled in live production mode.');
  }
  demoUser = {
    uid: 'demo-lab-admin',
    email: 'makerspace.ta@utexas.edu',
    displayName: 'Lab TA (Demo Admin)',
    role: 'admin',
  };
  notifyDemoAuth();
  return demoUser;
}

export async function signOut() {
  if (ENV.DEMO_MODE) {
    demoUser = null;
    notifyDemoAuth();
    return;
  }
  const { auth } = getFirebase();
  await fbSignOut(auth);
}
