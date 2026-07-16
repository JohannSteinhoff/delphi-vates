// Polymarket Gamma API market → normalized snapshot.
// Gotcha: outcomePrices / outcomes / clobTokenIds are JSON-encoded strings
// *inside* the JSON payload and need a second parse.

function parseJsonArray(value) {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string') return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function num(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function normalizePolymarket(market) {
  const prices = parseJsonArray(market.outcomePrices);
  return {
    platform: 'polymarket',
    probability: prices.length ? num(prices[0]) : null,
    volume: num(market.volumeNum ?? market.volume),
    volume24h: num(market.volume24hr),
    outcome: market.groupItemTitle || market.question || null,
    status: market.closed ? 'closed' : 'active',
  };
}
