// Pure helpers shared by the dashboard and (later) the poller.

// A curated source can be the inverse of our question ("Does the Fed rate
// CHANGE?" vs "Will the Fed HOLD?") — `invert: true` in questions.json flips it.
export function applySource(snapshot, source = {}) {
  if (source.invert && snapshot.probability != null) {
    return { ...snapshot, probability: 1 - snapshot.probability };
  }
  return snapshot;
}

// Spread between the highest and lowest platform probability, in points.
export function spreadPoints(snapshots) {
  const probs = snapshots
    .map((s) => s.probability)
    .filter((p) => p != null);
  if (probs.length < 2) return null;
  return (Math.max(...probs) - Math.min(...probs)) * 100;
}

export function formatPercent(probability) {
  if (probability == null) return '—';
  return `${(probability * 100).toFixed(1)}%`;
}
