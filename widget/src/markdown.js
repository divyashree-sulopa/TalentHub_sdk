/**
 * Safe and lightweight Markdown parser for assistant responses.
 * Escapes raw HTML first to prevent any XSS attacks,
 * then formats standard markdown constructs (code blocks, bold, lists, links, etc.).
 */

export function escapeHtml(str) {
  if (typeof str !== 'string') return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHttpUrl(value) {
  try {
    const url = new URL(String(value || ''));
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

const esc = (value, max = 200) => escapeHtml(String(value ?? '').slice(0, max));

/** ```cards [{ title, subtitle, tags: [text | { text, accent }], note, action: { label, url } }] ``` */
function renderCards(items) {
  if (!Array.isArray(items) || !items.length) return '';
  const cards = items.slice(0, 20).filter(item => item && typeof item === 'object' && item.title).map(item => {
    const tags = (Array.isArray(item.tags) ? item.tags : []).slice(0, 6).map(tag => {
      const label = typeof tag === 'string' ? tag : tag?.text;
      if (!label) return '';
      return `<span class="ai-card-tag${tag?.accent ? ' is-accent' : ''}">${esc(label, 60)}</span>`;
    }).join('');
    const url = safeHttpUrl(item.action?.url);
    const action = url && item.action?.label
      ? `<a class="ai-card-action" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${esc(item.action.label, 40)}</a>`
      : '';
    return `<div class="ai-card">
      <div class="ai-card-title">${esc(item.title, 160)}</div>
      ${item.subtitle ? `<div class="ai-card-sub">${esc(item.subtitle, 240)}</div>` : ''}
      ${tags ? `<div class="ai-card-tags">${tags}</div>` : ''}
      ${item.note ? `<div class="ai-card-note">${esc(item.note, 240)}</div>` : ''}
      ${action}
    </div>`;
  });
  return cards.length ? `<div class="ai-cards">${cards.join('')}</div>` : '';
}

/** ```stats [{ label, value, accent }] ``` — big numbers in a 2-column grid. */
function renderStats(items) {
  if (!Array.isArray(items) || !items.length) return '';
  const tiles = items.slice(0, 8).filter(item => item && item.label !== undefined && item.value !== undefined).map(item =>
    `<div class="ai-stat${item.accent ? ' is-accent' : ''}"><div class="ai-stat-value">${esc(item.value, 20)}</div><div class="ai-stat-label">${esc(item.label, 60)}</div></div>`
  );
  return tiles.length ? `<div class="ai-stats">${tiles.join('')}</div>` : '';
}

/** ```tags ["Python", "React"]``` — small pills (e.g. skills). */
function renderTags(items) {
  if (!Array.isArray(items) || !items.length) return '';
  const tags = items.slice(0, 40).map(item => (typeof item === 'string' ? item : item?.text)).filter(Boolean)
    .map(label => `<span class="ai-card-tag">${esc(label, 60)}</span>`);
  return tags.length ? `<div class="ai-card-tags ai-inline-tags">${tags.join('')}</div>` : '';
}

/** ```buttons ["Complete my profile", { "label": "Find jobs", "prompt": "Find matching jobs" }]``` — tap to send. */
function renderButtons(items) {
  if (!Array.isArray(items) || !items.length) return '';
  const buttons = items.slice(0, 4).map(item => {
    const label = typeof item === 'string' ? item : item?.label;
    const prompt = typeof item === 'string' ? item : (item?.prompt || item?.label);
    if (!label || !prompt) return '';
    return `<button type="button" class="ai-quick-reply ai-inline-reply" data-prompt="${esc(prompt, 120)}">${esc(label, 40)}</button>`;
  }).filter(Boolean);
  return buttons.length ? `<div class="ai-quick-replies ai-inline-replies">${buttons.join('')}</div>` : '';
}

export function parseMarkdown(text) {
  if (!text) return '';

  // Filter out action code blocks from standard markdown formatting
  let textWithoutAction = text.replace(/```(?:action:[a-zA-Z0-9_-]+|action)\s*\n[\s\S]*?\n```/gi, '').trim();

  // Cards and number tiles (```cards / ```stats with JSON) become their own blocks.
  const blocks = [];
  textWithoutAction = textWithoutAction.replace(/```(cards|stats|tags|buttons)\s*\n([\s\S]*?)\n```/g, (match, kind, json) => {
    let html = '';
    try {
      const data = JSON.parse(json);
      html = kind === 'cards' ? renderCards(data)
        : kind === 'stats' ? renderStats(data)
          : kind === 'tags' ? renderTags(data)
            : renderButtons(data);
    } catch {
      html = '';
    }
    blocks.push(html);
    return `\n\nAIBLOCK${blocks.length - 1}AIBLOCK\n\n`;
  });

  // Step 1: Escape all raw HTML
  let md = escapeHtml(textWithoutAction);

  // Step 2: Code blocks with copy button
  md = md.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (match, lang, code) => {
    const langLabel = lang ? `<span class="code-lang">${lang}</span>` : '';
    return `<div class="code-block-wrapper">
      <div class="code-header">
        ${langLabel}
        <button class="copy-code-btn" type="button" aria-label="Copy code block">Copy</button>
      </div>
      <pre><code>${code.trim()}</code></pre>
    </div>`;
  });

  // Step 3: Inline code
  md = md.replace(/`([^`\n]+)`/g, '<code class="inline-code">$1</code>');

  // Step 4: Headers
  md = md.replace(/^### (.*$)/gim, '<h4>$1</h4>');
  md = md.replace(/^## (.*$)/gim, '<h3>$1</h3>');
  md = md.replace(/^# (.*$)/gim, '<h2>$1</h2>');

  // Step 5: Bold and Italic
  // Emphasis stays on one line, and underscores inside words (full_time, job_id) are left alone.
  md = md.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  md = md.replace(/(^|[^\w*])\*(?!\s)([^*\n]+?)\*(?![\w*])/gm, '$1<em>$2</em>');
  md = md.replace(/(^|[^\w])__(?!\s)([^_\n]+?)__(?!\w)/gm, '$1<strong>$2</strong>');
  md = md.replace(/(^|[^\w])_(?!\s)([^_\n]+?)_(?!\w)/gm, '$1<em>$2</em>');

  // Step 6: Blockquotes
  md = md.replace(/^\> (.*$)/gim, '<blockquote>$1</blockquote>');

  // Step 7: Unordered lists
  md = md.replace(/^\s*[-*+]\s+(.*)$/gim, '<li>$1</li>');
  // Wrap each run of consecutive items in its own list, so a heading between two lists
  // (e.g. "### 2. Next job") is not swallowed into the list above it.
  md = md.replace(/(?:^<li>.*<\/li>$\n?)+/gm, (match) => {
    const trailing = match.endsWith('\n') ? '\n' : '';
    return `<ul>${match.replace(/\n/g, '')}</ul>${trailing}`;
  });
  // Clean up nested adjacent uls
  md = md.replace(/<\/ul>\s*<ul>/g, '');
  // A list is its own block (never inside a <p> after a line break).
  md = md.replace(/\n?(<ul>.*?<\/ul>)\n?/g, '\n\n$1\n\n');

  // Step 8: Links (sanitized with target and rel)
  md = md.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  // Plain web addresses and email addresses become links too ("hi@hirepool.ai",
  // "https://hirepool.ai/contact"), but never inside a link that is already there.
  md = md.split(/(<a\b[^>]*>[\s\S]*?<\/a>)/).map(part => (part.startsWith('<a') ? part : part
    .replace(/(^|[\s(>])(https?:\/\/[^\s<"]*[^\s<".,!?;:)'])/g, (match, before, found) => {
      // Stop at escaped symbols (&quot; &lt; &gt; &#39;) so they stay outside the link.
      const cut = found.search(/&(?:quot|lt|gt|#39|amp;(?:quot|lt|gt));/);
      const url = (cut === -1 ? found : found.slice(0, cut)).replace(/[.,!?;:)']+$/, '');
      if (!/^https?:\/\/[^/\s]+/.test(url)) return match;
      return `${before}<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>${found.slice(url.length)}`;
    })
    .replace(/(^|[\s(>:])([A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})(?![\w@])/g, '$1<a href="mailto:$2">$2</a>')
  )).join('');

  // Step 9: Paragraphs and line breaks
  // Convert double newlines to paragraph breaks
  const paragraphs = md.split(/\n{2,}/);
  const formatted = paragraphs.map(p => {
    const trimmed = p.trim();
    if (!trimmed) return '';
    // A link on a line of its own ("[View applications](https://…)") is shown as a button.
    if (/^<a href="https?:\/\/[^"]+" target="_blank" rel="noopener noreferrer">[^<]+<\/a>$/.test(trimmed)) {
      return `<div class="ai-link-btn-row">${trimmed.replace('<a ', '<a class="ai-link-btn" ')}</div>`;
    }
    // Don't wrap in <p> if it starts with block element
    if (/^<(h[1-4]|div|pre|ul|ol|blockquote)/i.test(trimmed)) {
      return trimmed;
    }
    return `<p>${trimmed.replace(/\n/g, '<br/>')}</p>`;
  }).filter(Boolean).join('');

  // Put the cards / number tiles in place of their markers.
  return formatted.replace(/(?:<p>)?AIBLOCK(\d+)AIBLOCK(?:<\/p>)?/g, (match, index) => blocks[Number(index)] || '');
}
