// Google sign-in. Each authenticated uid gets its own paper-trading
// portfolio (see firestore.rules); the users/{uid} doc itself is seeded
// with starting cash by a Cloud Function auth trigger, not from the client.

import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { auth } from './firebase.js';

const provider = new GoogleAuthProvider();

export function watchAuthState(callback) {
  return onAuthStateChanged(auth, callback);
}

export function signIn() {
  return signInWithPopup(auth, provider);
}

export function signOutUser() {
  return signOut(auth);
}
