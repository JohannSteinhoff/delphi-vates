// Live view of the signed-in user's paper-trading account doc. The doc
// itself is created by a Cloud Function auth trigger (not the client) so
// starting cash can never be forged — see firestore.rules.

import { doc, onSnapshot } from 'firebase/firestore';
import { db } from './firebase.js';

export function watchAccount(uid, callback) {
  return onSnapshot(doc(db, 'users', uid), (snap) => callback(snap.exists() ? snap.data() : null));
}
