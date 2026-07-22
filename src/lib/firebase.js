import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
import { getAuth } from 'firebase/auth';
import { getFunctions } from 'firebase/functions';

// Public web app config — safe to commit; access is governed by
// firestore.rules, not by this key.
const firebaseConfig = {
  apiKey: 'AIzaSyDBfnSP9KZ0y2hXixD4gi7wLOieNZHPx1I',
  authDomain: 'delphi-vates.firebaseapp.com',
  projectId: 'delphi-vates',
  storageBucket: 'delphi-vates.firebasestorage.app',
  messagingSenderId: '12907533707',
  appId: '1:12907533707:web:dc57390efd9707e4d10b8e',
  measurementId: 'G-LLD57D22YC',
};

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);
export const functions = getFunctions(app);

// Analytics only where supported (browser, cookies allowed) — never fatal.
if (typeof window !== 'undefined') {
  import('firebase/analytics')
    .then(({ getAnalytics, isSupported }) =>
      isSupported().then((ok) => ok && getAnalytics(app)),
    )
    .catch(() => {});
}
