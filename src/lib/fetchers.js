// Platform fetch layer, shared by the browser dashboard and the Node poller.
// The bases differ per environment: the browser goes through the Vite dev
// proxy (Kalshi 403s any request with a browser Origin header), the poller
// hits the platforms directly.

import { normalizeKalshi } from './normalize/kalshi.js';
import { normalizePolymarket } from './normalize/polymarket.js';
import { normalizeManifold } from './normalize/manifold.js';
import { applySource } from './aggregate.js';

export const PLATFORM_ORDER = ['kalshi', 'polymarket', 'manifold'];

export const PLATFORM_LABELS = {
  kalshi: 'Kalshi',
  polymarket: 'Polymarket',
  manifold: 'Manifold',
};

export const LIVE_BASES = {
  kalshi: 'https://api.elections.kalshi.com/trade-api/v2',
  gamma: 'https://gamma-api.polymarket.com',
  clob: 'https://clob.polymarket.com',
  manifold: 'https://api.manifold.markets',
};

export const PROXY_BASES = {
  kalshi: '/api/kalshi',
  gamma: '/api/gamma',
  clob: '/api/clob',
  manifold: '/api/manifold',
};

export function createClient(bases) {
  async function getJson(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
    return res.json();
  }

  const platforms = {
    kalshi: {
      async fetch(source) {
        const data = await getJson(`${bases.kalshi}/markets/${source.marketTicker}`);
        return normalizeKalshi(data.market);
      },
      // Best-effort deep link; kalshi.com blocks HEAD checks so this format
      // is unverified — points at the series page.
      url: (source) => `https://kalshi.com/markets/${source.seriesTicker.toLowerCase()}`,
    },
    polymarket: {
      async fetch(source) {
        const data = await getJson(`${bases.gamma}/markets?id=${source.marketId}`);
        if (!Array.isArray(data) || data.length === 0) {
          throw new Error(`polymarket market ${source.marketId} not found`);
        }
        return normalizePolymarket(data[0]);
      },
      url: (source) => `https://polymarket.com/event/${source.eventSlug}`,
    },
    manifold: {
      async fetch(source) {
        const market = await getJson(`${bases.manifold}/v0/market/${source.contractId}`);
        return normalizeManifold(market);
      },
      url: (source, snapshot) => snapshot?.url ?? 'https://manifold.markets',
    },
  };

  // Resolves to {platform, probability, volume, ..., url, fetchedAt};
  // on failure resolves to {platform, error} so one dead platform never
  // blanks the whole question.
  async function fetchSnapshot(platform, source) {
    const impl = platforms[platform];
    if (!impl) return { platform, error: `unknown platform ${platform}` };
    try {
      const snapshot = applySource(await impl.fetch(source), source);
      return {
        ...snapshot,
        url: impl.url(source, snapshot),
        fetchedAt: new Date().toISOString(),
      };
    } catch (err) {
      return { platform, error: String(err?.message ?? err) };
    }
  }

  async function fetchQuestionSnapshots(question) {
    const entries = Object.entries(question.sources);
    const snapshots = await Promise.all(
      entries.map(([platform, source]) => fetchSnapshot(platform, source)),
    );
    return snapshots.sort(
      (a, b) => PLATFORM_ORDER.indexOf(a.platform) - PLATFORM_ORDER.indexOf(b.platform),
    );
  }

  return { fetchSnapshot, fetchQuestionSnapshots };
}
