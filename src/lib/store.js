// Data source for the dashboard.
// Dev: always fetch live through the Vite proxy (freshest, no Firestore
// dependency while hacking). Prod: read the poller's Firestore snapshots;
// if Firestore is empty/unreachable, fall back to fetching the platforms
// directly (Polymarket/Manifold allow CORS; Kalshi rows will show as
// unavailable — it rejects browser-origin requests).

import { collection, getDocs } from 'firebase/firestore';
import questions from '../data/questions.json';
import { db } from './firebase.js';
import { createClient, LIVE_BASES, PROXY_BASES, PLATFORM_ORDER } from './fetchers.js';
import { spreadPoints } from './aggregate.js';

function totalVolume24h(snapshots) {
  return snapshots.reduce((sum, s) => sum + (s.volume24h ?? 0), 0);
}

async function loadLive(bases) {
  const client = createClient(bases);
  const cards = await Promise.all(
    questions.map(async (question) => {
      const snapshots = await client.fetchQuestionSnapshots(question);
      return {
        question,
        snapshots,
        spread: spreadPoints(snapshots),
        volume24h: totalVolume24h(snapshots),
        move24h: null,
      };
    }),
  );
  return { cards, source: 'live' };
}

function cardFromDoc(doc) {
  const data = doc.data();
  const latest = data.latest ?? {};
  const snapshots = PLATFORM_ORDER.filter((p) => latest[p]).map((p) => ({
    platform: p,
    probability: latest[p].p ?? null,
    volume: latest[p].vol ?? null,
    volume24h: latest[p].vol24h ?? null,
    url: latest[p].url ?? null,
    fetchedAt: latest[p].at ?? null,
  }));
  return {
    question: { id: doc.id, title: data.title, category: data.category },
    snapshots,
    spread: data.spread ?? spreadPoints(snapshots),
    volume24h: totalVolume24h(snapshots),
    move24h: data.move24h ?? null,
  };
}

export async function loadQuestionCards() {
  if (import.meta.env.DEV) return loadLive(PROXY_BASES);
  try {
    const snap = await getDocs(collection(db, 'questions'));
    if (!snap.empty) return { cards: snap.docs.map(cardFromDoc), source: 'firestore' };
  } catch (err) {
    console.warn('Firestore unavailable, falling back to live APIs', err);
  }
  return loadLive(LIVE_BASES);
}
