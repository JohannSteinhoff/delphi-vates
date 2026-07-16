// Distill Kalshi's series catalog (~12k series, ~15 MB) into the compact
// title index the market search matches against client-side (Kalshi has no
// text-search endpoint, and production browsers can't call it anyway).
// Output: public/kalshi-series.json — [[ticker, title, category], …].
//
// Re-run occasionally to pick up new series; the catalog moves slowly.

import { writeFile } from 'node:fs/promises';

const res = await fetch('https://api.elections.kalshi.com/trade-api/v2/series');
if (!res.ok) throw new Error(`series fetch → HTTP ${res.status}`);
const { series } = await res.json();

const index = series
  .filter((s) => s.ticker && s.title)
  .map((s) => [s.ticker, s.title, s.category ?? ''])
  .sort((a, b) => a[0].localeCompare(b[0]));

const out = new URL('../public/kalshi-series.json', import.meta.url);
await writeFile(out, JSON.stringify(index));
console.log(`wrote ${index.length} series to public/kalshi-series.json`);
