// Manifold /v0 market → normalized snapshot.
// Simplest of the three: probability is already a plain float. Play-money,
// so treat it as a third opinion rather than real odds. Only BINARY markets
// carry a top-level probability.

function num(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function normalizeManifold(market) {
  return {
    platform: 'manifold',
    probability: market.outcomeType === 'BINARY' ? num(market.probability) : null,
    volume: num(market.volume),
    volume24h: num(market.volume24Hours),
    outcome: market.question || null,
    status: market.isResolved ? 'resolved' : 'active',
    url: market.url ?? null,
  };
}
