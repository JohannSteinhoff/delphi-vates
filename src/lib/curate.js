// "Find markets" overlay: search all three platforms, pick at most one
// market per platform, and copy a ready-to-paste questions.json entry.
// This is the curation workflow — the dashboard itself stays hand-curated.

import { PLATFORM_LABELS, PLATFORM_ORDER, LIVE_BASES, PROXY_BASES } from './fetchers.js';
import { createSearchClient, buildQuestionEntry } from './search.js';
import { formatPercent } from './aggregate.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function formatVolume(volume) {
  if (volume == null) return null;
  if (volume >= 1e6) return `${(volume / 1e6).toFixed(1)}M`;
  if (volume >= 1e3) return `${(volume / 1e3).toFixed(0)}k`;
  return volume.toFixed(0);
}

export function openMarketSearch(initialQuery = '') {
  const client = createSearchClient(import.meta.env.DEV ? PROXY_BASES : LIVE_BASES);

  const overlay = el('div', 'overlay');
  const dialog = el('div', 'dialog');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', 'Find markets to monitor');

  const head = el('div', 'dialog-head');
  head.append(el('h2', null, 'Find markets to monitor'));
  const close = el('button', 'dialog-close', '×');
  close.setAttribute('aria-label', 'Close');
  head.append(close);

  const input = el('input', 'search-input');
  input.type = 'search';
  input.placeholder = 'Search markets — e.g. “fed rates”, “world cup”, “gpt-6”…';
  input.setAttribute('aria-label', 'Search markets');

  const results = el('div', 'search-results');
  results.append(
    el(
      'p',
      'status-line',
      'Search finds the same question on every platform; pick one market per platform to build a curated entry.',
    ),
  );

  const picker = el('div', 'entry-panel');
  picker.hidden = true;

  dialog.append(head, input, results, picker);
  overlay.append(dialog);
  document.body.append(overlay);
  document.body.style.overflow = 'hidden';
  input.focus();

  function teardown() {
    overlay.remove();
    document.body.style.overflow = '';
    document.removeEventListener('keydown', onKeydown);
  }
  function onKeydown(event) {
    if (event.key === 'Escape') teardown();
  }
  close.addEventListener('click', teardown);
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) teardown();
  });
  document.addEventListener('keydown', onKeydown);

  const selections = {}; // platform → candidate

  function renderEntry() {
    const picked = Object.values(selections).filter(Boolean);
    picker.hidden = picked.length === 0;
    if (picker.hidden) return;
    picker.replaceChildren();

    const fields = el('div', 'entry-fields');
    const titleInput = el('input');
    titleInput.value = picker.dataset.title ?? picked[0].title ?? '';
    titleInput.setAttribute('aria-label', 'Question title');
    const categoryInput = el('input');
    categoryInput.value = picker.dataset.category ?? '';
    categoryInput.placeholder = 'category (e.g. politics)';
    categoryInput.setAttribute('aria-label', 'Category');
    fields.append(titleInput, categoryInput);

    const pre = el('pre', 'entry-json');
    const feedback = el('span', 'entry-feedback');
    const copy = el('button', 'chip', 'Copy entry');

    function refresh() {
      picker.dataset.title = titleInput.value;
      picker.dataset.category = categoryInput.value;
      const entry = buildQuestionEntry({
        id: '',
        title: titleInput.value,
        category: categoryInput.value || 'other',
        selections,
      });
      pre.textContent = JSON.stringify(entry, null, 2);
    }
    titleInput.addEventListener('input', refresh);
    categoryInput.addEventListener('input', refresh);
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(pre.textContent);
        feedback.textContent = 'copied — paste into src/data/questions.json';
      } catch {
        feedback.textContent = 'copy failed — select the JSON manually';
      }
    });
    refresh();

    const actions = el('div', 'entry-actions');
    actions.append(copy, feedback);
    picker.append(
      el('p', 'entry-hint', 'New questions.json entry (the poller picks it up on the next run):'),
      fields,
      pre,
      actions,
    );
  }

  function candidateRow(candidate) {
    const row = el('button', 'result-row');
    row.type = 'button';
    const selected = selections[candidate.platform] === candidate;
    row.setAttribute('aria-pressed', String(selected));

    const text = el('span', 'result-text');
    text.append(el('span', 'result-title', candidate.title));
    if (candidate.outcome && candidate.outcome !== candidate.title) {
      text.append(el('span', 'result-outcome', candidate.outcome));
    }
    const meta = el('span', 'result-meta');
    meta.append(el('strong', null, formatPercent(candidate.probability)));
    const vol = formatVolume(candidate.volume24h);
    if (vol) meta.append(el('span', null, `${vol} vol`));

    row.append(text, meta);
    row.addEventListener('click', () => {
      selections[candidate.platform] =
        selections[candidate.platform] === candidate ? null : candidate;
      renderResults();
      renderEntry();
    });
    return row;
  }

  let lastResults = null;
  function renderResults() {
    if (!lastResults) return;
    results.replaceChildren();
    for (const platform of PLATFORM_ORDER) {
      const { rows, error } = lastResults[platform] ?? {};
      const section = el('section', 'result-section');
      const heading = el('h3');
      const dot = el('span', 'dot');
      dot.style.background = `var(--series-${platform})`;
      heading.append(dot, PLATFORM_LABELS[platform]);
      section.append(heading);

      if (error) {
        section.append(
          el(
            'p',
            'result-note',
            platform === 'kalshi'
              ? 'Kalshi blocks browser requests — run the dev server to pick a Kalshi market.'
              : `Search failed: ${error}`,
          ),
        );
      } else if (!rows?.length) {
        section.append(el('p', 'result-note', 'No open markets found.'));
      } else {
        for (const candidate of rows) section.append(candidateRow(candidate));
      }
      results.append(section);
    }
  }

  let timer = null;
  let requestId = 0;
  async function runSearch() {
    const query = input.value.trim();
    if (query.length < 2) return;
    const id = ++requestId;
    results.replaceChildren(el('p', 'status-line', `Searching for “${query}”…`));
    const found = await client.search(query);
    if (id !== requestId || !overlay.isConnected) return; // stale response
    lastResults = found;
    renderResults();
  }
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(runSearch, 450);
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      clearTimeout(timer);
      runSearch();
    }
  });

  if (initialQuery) {
    input.value = initialQuery;
    runSearch();
  }
}
