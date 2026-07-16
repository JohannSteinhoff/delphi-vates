// Scheduled poller: fetch every curated question from all platforms,
// normalize, and write to Firestore —
//   questions/{qid}            current snapshot (latest map, spread, move24h)
//   questions/{qid}/snapshots  append-only history, one doc per run
//
// Credentials (either):
//   FIREBASE_SERVICE_ACCOUNT  service-account JSON, as a string (CI secret)
//   GOOGLE_APPLICATION_CREDENTIALS  path to a key file (local)
// `node scripts/poll.mjs --dry-run` fetches and prints without writing.

import { readFile } from 'node:fs/promises';
import { createClient, LIVE_BASES } from '../src/lib/fetchers.js';
import { spreadPoints } from '../src/lib/aggregate.js';

const DRY_RUN = process.argv.includes('--dry-run');

const questions = JSON.parse(
  await readFile(new URL('../src/data/questions.json', import.meta.url), 'utf8'),
);
const client = createClient(LIVE_BASES);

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

const now = new Date().toISOString();
const cutoff24h = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
let failures = 0;

// Sequential on purpose — polite polling, no burst against any platform.
for (const question of questions) {
  const snapshots = await client.fetchQuestionSnapshots(question);
  const ok = snapshots.filter((s) => !s.error && s.probability != null);

  for (const s of snapshots.filter((s) => s.error)) {
    console.error(`[${question.id}] ${s.platform}: ${s.error}`);
    failures++;
  }
  if (ok.length === 0) {
    console.error(`[${question.id}] no platform returned data, skipping write`);
    continue;
  }

  const latest = Object.fromEntries(
    ok.map((s) => [
      s.platform,
      {
        p: s.probability,
        vol: s.volume ?? null,
        vol24h: s.volume24h ?? null,
        url: s.url ?? null,
        at: s.fetchedAt,
      },
    ]),
  );
  const spread = spreadPoints(ok);

  if (DRY_RUN) {
    console.log(
      `[${question.id}] spread=${spread?.toFixed(2) ?? '—'}pts`,
      Object.fromEntries(ok.map((s) => [s.platform, s.probability.toFixed(4)])),
    );
    continue;
  }

  const qRef = db.collection('questions').doc(question.id);

  // Movement vs. the most recent snapshot at least 24h old (max abs change
  // across platforms, in points). Null until enough history accumulates.
  let move24h = null;
  const old = await qRef
    .collection('snapshots')
    .where('at', '<=', cutoff24h)
    .orderBy('at', 'desc')
    .limit(1)
    .get();
  if (!old.empty) {
    const oldPlatforms = old.docs[0].data().platforms ?? {};
    for (const [platform, snap] of Object.entries(latest)) {
      const oldP = oldPlatforms[platform]?.p;
      if (oldP != null) {
        move24h = Math.max(move24h ?? 0, Math.abs(snap.p - oldP) * 100);
      }
    }
  }

  await qRef.set({
    title: question.title,
    category: question.category,
    sources: question.sources,
    latest,
    spread,
    move24h,
    updatedAt: now,
  });
  await qRef.collection('snapshots').add({
    at: now,
    platforms: Object.fromEntries(
      ok.map((s) => [s.platform, { p: s.probability, vol24h: s.volume24h ?? null }]),
    ),
  });
  console.log(`[${question.id}] wrote ${ok.length} platform snapshots`);
}

if (failures > 0) {
  console.error(`${failures} platform fetch(es) failed`);
  process.exitCode = 1;
}
