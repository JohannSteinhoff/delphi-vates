// One-shot history backfill: pull each platform's own history endpoint
// (Kalshi daily candlesticks, Polymarket prices-history) and write daily
// points into the same snapshots subcollection the poller appends to —
//   questions/{qid}/snapshots/bf-YYYY-MM-DD: {at, platforms: {kalshi: {p},…}}
// Deterministic doc IDs make re-runs idempotent (set() overwrites), and the
// poller's move24h lookback starts matching immediately instead of waiting
// 24h for its own snapshots.
//
// Credentials as in poll.mjs. `node scripts/backfill.mjs --dry-run` fetches
// and prints per-question day counts without writing.

import { readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { createHistoryClient, bucketDaily } from '../src/lib/history.js';
import { LIVE_BASES } from '../src/lib/fetchers.js';

const DRY_RUN = process.argv.includes('--dry-run');
const DAYS = 365;

const questions = JSON.parse(
  await readFile(new URL('../src/data/questions.json', import.meta.url), 'utf8'),
);
const client = createHistoryClient(LIVE_BASES);

let db = null;
if (!DRY_RUN) {
  const { initializeApp, cert, applicationDefault } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  const serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT;
  const app = initializeApp({
    credential: serviceAccount ? cert(JSON.parse(serviceAccount)) : applicationDefault(),
    projectId: 'delphi-vates',
  });
  db = getFirestore(app);
}

// Sequential + a pause between questions: Kalshi 429s aggressive callers.
for (const question of questions) {
  const series = await client.fetchQuestionHistory(question, { days: DAYS });
  const docs = bucketDaily(series);
  const platforms = Object.keys(series).join('+') || 'none';

  if (docs.length === 0) {
    console.error(`[${question.id}] no history from any platform, skipping`);
    continue;
  }
  if (DRY_RUN) {
    console.log(
      `[${question.id}] ${docs.length} days (${platforms}), ${docs[0].day} → ${docs.at(-1).day}`,
    );
    continue;
  }

  const writer = db.bulkWriter();
  const snapshots = db.collection('questions').doc(question.id).collection('snapshots');
  for (const { day, at, platforms: p } of docs) {
    writer.set(snapshots.doc(`bf-${day}`), { at, platforms: p, backfill: true });
  }
  await writer.close();
  console.log(`[${question.id}] wrote ${docs.length} daily points (${platforms})`);

  await sleep(1500);
}
