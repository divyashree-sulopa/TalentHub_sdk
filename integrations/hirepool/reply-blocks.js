/**
 * Building blocks for chat replies the widget shows as cards and number tiles:
 *
 *   ```cards
 *   [{ "title": "...", "subtitle": "...", "tags": ["On-site", { "text": "₹2.5–3 LPA", "accent": true }],
 *      "note": "...", "action": { "label": "View job", "url": "https://..." } }]
 *   ```
 *   ```stats
 *   [{ "label": "Active jobs", "value": 3, "accent": true }]
 *   ```
 *
 * The widget escapes every value and only opens http(s) links. Plus salary in the
 * format people in India use ("₹2.5–3 LPA", "₹40,000 – 60,000 / month").
 */

const CURRENCY_SYMBOLS = Object.freeze({ INR: '₹', USD: '$', EUR: '€', GBP: '£', AED: 'AED ', SGD: 'S$' });

function toNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(String(value).replace(/,/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** 350000 -> "3.5", 300000 -> "3", 1250000 -> "12.5" (lakhs, at most one decimal). */
function lakhs(value) {
  const l = Math.round((value / 100000) * 10) / 10;
  return Number.isInteger(l) ? String(l) : l.toFixed(1);
}

const groupIndian = value => Math.round(value).toLocaleString('en-IN');

/**
 * @param {number|string|null} min
 * @param {number|string|null} max
 * @param {{ currency?: string, period?: string }} options
 * @returns {string} e.g. "₹2.5–3 LPA", "₹40,000 – 60,000 / month", or '' when unknown
 */
export function formatSalaryRange(min, max, { currency = 'INR', period = 'year' } = {}) {
  let low = toNumber(min);
  let high = toNumber(max);
  if (!low && !high) return '';
  if (low && high && low > high) [low, high] = [high, low];
  const code = String(currency || 'INR').toUpperCase();
  const symbol = CURRENCY_SYMBOLS[code] ?? `${code} `;
  const per = String(period || 'year').toLowerCase();
  const yearly = ['year', 'yearly', 'annual', 'annually'].includes(per);

  if (code === 'INR' && yearly && (low || high) >= 100000) {
    if (low && high && low !== high) return `₹${lakhs(low)}–${lakhs(high)} LPA`;
    return `₹${lakhs(low || high)} LPA`;
  }
  const unit = { month: ' / month', monthly: ' / month', week: ' / week', hour: ' / hour', day: ' / day' }[per] || (yearly ? ' / year' : '');
  const fmt = code === 'INR' ? groupIndian : value => Math.round(value).toLocaleString('en-US');
  if (low && high && low !== high) return `${symbol}${fmt(low)} – ${fmt(high)}${unit}`;
  return `${symbol}${fmt(low || high)}${unit}`;
}

const clean = (value, max = 200) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** A ```cards block, or '' when there is nothing to show. */
export function cardsBlock(items) {
  const list = (Array.isArray(items) ? items : [])
    .filter(item => item && clean(item.title))
    .slice(0, 20)
    .map(item => {
      const card = { title: clean(item.title, 160) };
      if (clean(item.subtitle)) card.subtitle = clean(item.subtitle, 240);
      const tags = (Array.isArray(item.tags) ? item.tags : [])
        .map(tag => (typeof tag === 'string' ? clean(tag, 60) : (tag && clean(tag.text, 60) ? { text: clean(tag.text, 60), ...(tag.accent ? { accent: true } : {}) } : '')))
        .filter(Boolean)
        .slice(0, 6);
      if (tags.length) card.tags = tags;
      if (clean(item.note)) card.note = clean(item.note, 240);
      if (item.action?.url && clean(item.action.label)) card.action = { label: clean(item.action.label, 40), url: String(item.action.url) };
      return card;
    });
  return list.length ? `\`\`\`cards\n${JSON.stringify(list)}\n\`\`\`` : '';
}

/** A ```stats block, or '' when there is nothing to show. */
export function statsBlock(items) {
  const list = (Array.isArray(items) ? items : [])
    .filter(item => item && clean(item.label) && item.value !== undefined && item.value !== null)
    .slice(0, 8)
    .map(item => ({ label: clean(item.label, 60), value: clean(item.value, 20), ...(item.accent ? { accent: true } : {}) }));
  return list.length ? `\`\`\`stats\n${JSON.stringify(list)}\n\`\`\`` : '';
}

/** A ```tags block (small pills, e.g. skills), or '' when empty. */
export function tagsBlock(items) {
  const list = (Array.isArray(items) ? items : []).map(item => clean(item, 60)).filter(Boolean).slice(0, 40);
  return list.length ? `\`\`\`tags\n${JSON.stringify(list)}\n\`\`\`` : '';
}

/** A ```buttons block: tapping one sends its prompt as the user's message. */
export function buttonsBlock(items) {
  const list = (Array.isArray(items) ? items : [])
    .map(item => (typeof item === 'string' ? { label: clean(item, 40), prompt: clean(item, 120) } : { label: clean(item?.label, 40), prompt: clean(item?.prompt || item?.label, 120) }))
    .filter(item => item.label && item.prompt)
    .slice(0, 4);
  return list.length ? `\`\`\`buttons\n${JSON.stringify(list)}\n\`\`\`` : '';
}
