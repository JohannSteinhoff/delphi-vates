// Data source for the dashboard.
// Dev: always fetch live through the Vite proxy (freshest, no Firestore
// dependency while hacking). Prod: read the poller's Firestore snapshots;
// if Firestore is empty/unreachable, fall back to fetching the platforms
// directly (Polymarket/Manifold allow CORS; Kalshi rows will show as
// unavailable — it rejects browser-origin requests).

import { collection, getDocs, orderBy, query } from 'firebase/firestore';
import questions from '../data/questions.json';
import { db } from './firebase.js';
import { createClient, LIVE_BASES, PROXY_BASES, PLATFORM_ORDER } from './fetchers.js';
import { createHistoryClient } from './history.js';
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
    question: {
      id: doc.id,
      title: data.title,
      category: data.category,
      sources: data.sources ?? {},
    },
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

// Snapshot docs {at, platforms: {kalshi: {p},…}} → {platform: [{t, p}]}.
function seriesFromSnapshots(docs) {
  const series = {};
  for (const doc of docs) {
    const { at, platforms = {} } = doc.data();
    const t = Date.parse(at);
    if (!Number.isFinite(t)) continue;
    for (const [platform, snap] of Object.entries(platforms)) {
      if (snap?.p == null) continue;
      (series[platform] ??= []).push({ t, p: snap.p });
    }
  }
  for (const points of Object.values(series)) points.sort((a, b) => a.t - b.t);
  return series;
}

// History for the detail chart: {platform: [{t, p}]}.
// Dev: platform history endpoints through the Vite proxy (freshest, no
// Firestore). Prod: the snapshots subcollection — daily backfill points plus
// the poller's 15-minute appends — falling back to live endpoints if empty
// (Kalshi rejects browser-origin requests, so that line may be missing).
export async function loadQuestionHistory(question) {
  if (import.meta.env.DEV) {
    return createHistoryClient(PROXY_BASES).fetchQuestionHistory(question);
  }
  try {
    const snap = await getDocs(
      query(collection(db, 'questions', question.id, 'snapshots'), orderBy('at')),
    );
    if (!snap.empty) return seriesFromSnapshots(snap.docs);
  } catch (err) {
    console.warn('Firestore history unavailable, falling back to live APIs', err);
  }
  return createHistoryClient(LIVE_BASES).fetchQuestionHistory(question);
}
