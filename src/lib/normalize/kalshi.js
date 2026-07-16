// Kalshi trade-api/v2 market → normalized snapshot.
// Prices arrive as dollar strings ("0.5820") in *_dollars fields; volumes as
// numeric strings in *_fp fields. Older docs show integer cents — ignore them.

function num(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function normalizeKalshi(market) {
  const last = num(market.last_price_dollars);
  const bid = num(market.yes_bid_dollars);
  const ask = num(market.yes_ask_dollars);
  const mid = bid != null && ask != null ? (bid + ask) / 2 : null;
  return {
    platform: 'kalshi',
    probability: last ?? mid,
    volume: num(market.volume_fp),
    volume24h: num(market.volume_24h_fp),
    outcome: market.yes_sub_title || market.title || null,
    status: market.status ?? null,
  };
}
