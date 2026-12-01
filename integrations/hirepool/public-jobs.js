/**
 * Website bot: search HirePool's public job board.
 *
 * Uses HirePool's no-login endpoint `GET /api/v1/public/jobs`, which lists
 * open jobs from verified companies. Read-only, no account data involved.
 * Results are formatted here (not by the AI model), so job details shown to
 * visitors always come from HirePool and are never invented.
 */

import { z } from 'zod';
import { cardsBlock, formatSalaryRange } from './reply-blocks.js';
import { hirePoolApiTarget } from '../../backend/src/local-integrations/hirepool-api-url.js';

export const HIREPOOL_JOB_SEARCH_ACTION = 'hirepool_search_jobs';
const MAX_RESULTS = 3;
const MAX_RESPONSE_BYTES = 256 * 1024;
const REQUEST_TIMEOUT_MS = 6000;
const CACHE_TTL_MS = 60 * 1000;
const WORK_MODES = ['remote', 'hybrid', 'onsite'];
const cache = new Map();

export function createPublicJobSearchAction() {
  return {
    name: HIREPOOL_JOB_SEARCH_ACTION,
    title: 'Search HirePool jobs',
    description: 'Search open jobs on HirePool (public listings from verified companies). Call this whenever a job seeker asks about jobs or openings, even without naming a role (leave query empty to show the latest openings). Fill query, location and work_mode only with what the visitor actually said; never guess a role or a city.',
    parameters: {
      query: 'Optional role or skill exactly as the visitor said it. Leave empty if they did not name one.',
      location: 'Optional city the visitor named. Leave empty if they did not name one; never assume a city.',
      work_mode: 'Optional: remote, hybrid, or onsite, only if the visitor said so.'
    },
    parameterSchema: z.object({
      query: z.string().trim().max(100).optional().describe('Role or skill the visitor named; empty if none.'),
      location: z.string().trim().max(100).optional().describe('City the visitor named; empty if none.'),
      work_mode: z.enum(WORK_MODES).optional().describe('remote, hybrid, or onsite, only if the visitor said it.')
    }).strict(),
    risk: 'read',
    requiresConfirmation: false,
    promptGuideline: 'Use this to show real open roles, also for general questions like "any openings?" (no query). Never invent a role or city the visitor did not mention. Never list or describe jobs yourself; the search results are shown to the visitor directly.',
    metadata: { hirePoolPublicJobs: true }
  };
}

// The HirePool API address from settings; a local API is reached over loopback.
function getPublicApiTarget(env = process.env) {
  return hirePoolApiTarget('api/v1/public/jobs', { env });
}

function cleanText(value, max = 120) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function normalizeJob(item) {
  if (!item || typeof item !== 'object') return null;
  const title = cleanText(item.title);
  if (!title) return null;
  const company = cleanText(typeof item.company === 'string' ? item.company : (item.company?.name || item.company?.company_name));
  const locations = Array.isArray(item.locations) ? item.locations.map(l => cleanText(l, 60)).filter(Boolean).slice(0, 3) : [];
  const workMode = WORK_MODES.includes(item.remote_type) ? item.remote_type : null;
  const skills = Array.isArray(item.skills) ? item.skills.map(s => cleanText(s, 40)).filter(Boolean).slice(0, 5) : [];
  const publishedAt = typeof item.published_at === 'string' && !Number.isNaN(Date.parse(item.published_at)) ? item.published_at : null;
  const slug = typeof item.slug === 'string' && /^[a-z0-9][a-z0-9-]{0,199}$/i.test(item.slug) ? item.slug : null;
  const salary = formatSalaryRange(item.salary_min, item.salary_max, { currency: item.salary_currency, period: item.pay_period });
  return { title, company, locations, workMode, skills, publishedAt, slug, salary };
}

async function requestPublicJobs(params, { fetchImpl, env }) {
  const { url, headers: targetHeaders } = getPublicApiTarget(env);
  url.searchParams.set('page_size', String(MAX_RESULTS));
  if (params.query) url.searchParams.set('q', params.query);
  if (params.location) url.searchParams.set('location', params.location);
  if (params.workMode) url.searchParams.set('remote_type', params.workMode);

  const key = url.search;
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const response = await fetchImpl(url, {
    method: 'GET',
    headers: { Accept: 'application/json', ...targetHeaders },
    redirect: 'error',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  });
  if (!response.ok) {
    const error = new Error(`HirePool job search failed (HTTP ${response.status})`);
    error.statusCode = response.status;
    throw error;
  }
  const text = await response.text();
  if (text.length > MAX_RESPONSE_BYTES) throw new Error('HirePool job search response was too large');
  const data = JSON.parse(text);
  const value = {
    jobs: (Array.isArray(data?.items) ? data.items : []).map(normalizeJob).filter(Boolean).slice(0, MAX_RESULTS),
    total: Number.isInteger(data?.total) ? data.total : 0
  };
  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
  return value;
}

const PLACEHOLDER_LOCATION = /^(?:any|anywhere|any\s*where|all|everywhere|any\s+(?:city|location|place|where)|all\s+(?:cities|locations)|anywhere\s+in\s+india|pan[\s-]*india|no\s+preference|not\s+sure|flexible|open|none|n\/?a|na|-)$/i;

/** True for "any", "anywhere", "no preference"... which mean: no location filter. */
export function isPlaceholderLocation(value) {
  return typeof value === 'string' && PLACEHOLDER_LOCATION.test(value.trim().replace(/[.!]+$/, ''));
}

/**
 * The AI's search arguments with empty or unknown values removed, so `{"work_mode": ""}` or
 * `{"location": null}` means "not given" instead of failing the check and skipping the search.
 */
export function cleanJobSearchArguments(raw) {
  const args = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const cleaned = {};
  for (const key of ['query', 'location']) {
    if (typeof args[key] === 'string' && args[key].trim()) cleaned[key] = args[key].trim().slice(0, 100);
  }
  const mode = typeof args.work_mode === 'string' ? args.work_mode.trim().toLowerCase().replace(/[\s_-]+/g, '') : '';
  if (WORK_MODES.includes(mode)) cleaned.work_mode = mode;
  return cleaned;
}

// Words that say "a job" without naming one ("any IT job", "fresher roles", "remote work").
const GENERIC_JOB_WORDS = new Set([
  'job', 'jobs', 'role', 'roles', 'opening', 'openings', 'opportunity', 'opportunities', 'position', 'positions',
  'vacancy', 'vacancies', 'work', 'career', 'careers', 'employment', 'hiring', 'any', 'all', 'some', 'new', 'latest',
  'current', 'available', 'open', 'good', 'best', 'suitable', 'matching', 'my', 'skills', 'skill', 'it', 'the', 'a', 'an',
  'for', 'in', 'of', 'and', 'or', 'with', 'fresher', 'freshers', 'entry', 'level', 'graduate', 'graduates',
  'remote', 'hybrid', 'onsite', 'on-site', 'wfh', 'home', 'from', 'office', 'full-time', 'fulltime', 'part-time',
  'contract', 'experience', 'experienced', 'years', 'year', 'lpa', 'salary', 'near', 'me'
]);
const CITY_ALIASES = [['bengaluru', 'bangalore'], ['mumbai', 'bombay'], ['chennai', 'madras'], ['gurugram', 'gurgaon'], ['kolkata', 'calcutta']];

function wordsOf(text) {
  return String(text || '').toLowerCase().split(/[^a-z0-9+#.-]+/).map(w => w.replace(/^[.-]+|[.-]+$/g, '')).filter(Boolean);
}

function saidByVisitor(word, visitorText) {
  const stem = word.length > 5 ? word.slice(0, 5) : word;
  const escaped = stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[^a-z0-9])${escaped}`, 'i').test(visitorText);
}

/**
 * Keep only search filters the visitor actually asked for. The AI sometimes fills a missing
 * role or city with a guess ("software developer", "Bengaluru"); those are dropped, so a
 * general "any openings?" shows the latest jobs instead of "no software developer roles".
 * @param {{query?: string, location?: string, work_mode?: string}} args
 * @param {string[]} visitorMessages the visitor's latest messages (newest last)
 */
export function groundJobSearchCriteria(args = {}, visitorMessages = []) {
  const visitorText = visitorMessages.filter(m => typeof m === 'string').join('\n').toLowerCase();
  if (!visitorText.trim()) return { ...args };
  const grounded = {};

  // Search with the visitor's own words ("software jobs" -> "software", not a guessed "software engineer").
  // Numbers ("above 5 LPA") are not a role.
  const queryText = cleanText(args.query, 100);
  const meaningful = queryText.split(/[^A-Za-z0-9+#.]+/).filter(Boolean).filter(w => {
    const lower = w.toLowerCase().replace(/^[.-]+|[.-]+$/g, '');
    return lower && !/^\d+(?:\.\d+)?$/.test(lower) && !GENERIC_JOB_WORDS.has(lower);
  });
  const said = meaningful.filter(w => saidByVisitor(w.toLowerCase(), visitorText));
  if (said.length && said.length === meaningful.length) {
    // Every word came from the visitor: keep their wording ("AI/ML engineer", "React developer"),
    // minus filler like "jobs" or "fresher".
    grounded.query = queryText.split(/\s+/)
      .filter(token => token.split(/[^A-Za-z0-9+#.]+/).some(part => meaningful.includes(part)))
      .join(' ');
  } else if (said.length) {
    grounded.query = said.join(' ');
  }

  const location = cleanText(args.location, 100);
  if (location && !isPlaceholderLocation(location)) {
    if (/^(?:remote|wfh|work\s+from\s+home)$/i.test(location)) {
      if (/\b(?:remote|wfh|work\s+from\s+home)\b/i.test(visitorText)) grounded.work_mode = 'remote';
    } else {
      const cityWords = wordsOf(location).filter(w => w.length > 2 && !['india', 'city', 'area'].includes(w));
      const named = cityWords.some(w => {
        const aliases = CITY_ALIASES.find(group => group.includes(w)) || [w];
        return aliases.some(a => saidByVisitor(a, visitorText));
      });
      if (named) grounded.location = location;
    }
  }

  const modeSaid = {
    remote: /\b(?:remote(?:ly)?|wfh|work\s+from\s+home)\b/i,
    hybrid: /\bhybrid\b/i,
    onsite: /\b(?:on[\s-]?site|in[\s-]office|work\s+from\s+office|wfo)\b/i
  };
  if (WORK_MODES.includes(args.work_mode) && modeSaid[args.work_mode].test(visitorText)) {
    grounded.work_mode = args.work_mode;
  }
  return grounded;
}

/**
 * Search open jobs, relaxing the filters when nothing matches exactly.
 * @returns {Promise<{ jobs: object[], total: number, relaxed: null|'work_mode'|'location' , criteria: object }>}
 */
export async function searchPublicHirePoolJobs(criteria, { fetchImpl = (...a) => globalThis.fetch(...a), env = process.env } = {}) {
  const query = cleanText(criteria.query, 100);
  const rawLocation = cleanText(criteria.location, 100);
  // "any" / "anywhere" means no location filter (and nothing like "in any." in the reply).
  const location = rawLocation && !isPlaceholderLocation(rawLocation) ? rawLocation : null;
  const workMode = WORK_MODES.includes(criteria.work_mode) ? criteria.work_mode : null;
  const normalized = { query, location, workMode };

  let result = await requestPublicJobs(normalized, { fetchImpl, env });
  if (result.jobs.length) return { ...result, relaxed: null, criteria: normalized };
  if (workMode) {
    result = await requestPublicJobs({ query, location, workMode: null }, { fetchImpl, env });
    if (result.jobs.length) return { ...result, relaxed: 'work_mode', criteria: normalized };
  }
  if (location) {
    result = await requestPublicJobs({ query, location: null, workMode: null }, { fetchImpl, env });
    if (result.jobs.length) return { ...result, relaxed: 'location', criteria: normalized };
  }
  // Nothing for that role: show the latest openings instead of an empty answer.
  if (query || location || workMode) {
    result = await requestPublicJobs({ query: '', location: null, workMode: null }, { fetchImpl, env });
    if (result.jobs.length) return { ...result, relaxed: 'all', criteria: normalized };
  }
  return { jobs: [], total: 0, relaxed: null, criteria: normalized };
}

const WORK_MODE_LABELS = { remote: 'Remote', hybrid: 'Hybrid', onsite: 'On-site' };

function postedAgo(iso, now = Date.now()) {
  if (!iso) return null;
  const days = Math.floor((now - Date.parse(iso)) / (24 * 60 * 60 * 1000));
  if (days <= 0) return 'posted today';
  if (days === 1) return 'posted yesterday';
  if (days < 30) return `posted ${days} days ago`;
  const months = Math.floor(days / 30);
  return `posted ${months} month${months === 1 ? '' : 's'} ago`;
}

/**
 * Make HirePool text safe inside chat Markdown without showing backslashes to
 * visitors: square brackets (which could form a link) become parentheses and
 * emphasis/code markers are dropped. The chat renderer escapes HTML itself.
 */
function escapeMarkdown(text) {
  return String(text)
    .replace(/\[/g, '(')
    .replace(/\]/g, ')')
    .replace(/[*_`~|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Visitor-facing reply for a search result (Markdown). */
export function formatPublicJobResults(result, { now = Date.now(), websiteOrigin = null, visitorRole = null } = {}) {
  const { jobs, criteria, relaxed, total } = result;
  const what = criteria.query ? escapeMarkdown(criteria.query) : '';
  const where = [
    criteria.workMode ? WORK_MODE_LABELS[criteria.workMode].toLowerCase() : null,
    criteria.location ? `in ${escapeMarkdown(criteria.location)}` : null
  ].filter(Boolean).join(' ');
  const searched = what ? `**${what}** role${where ? ` (${where})` : ''}` : `${where ? `${where} ` : ''}role`.trim();

  if (!jobs.length) {
    return [
      what || where
        ? `I couldn't find an open ${searched} on HirePool right now.`
        : 'There are no open roles on HirePool right now.',
      '',
      'New roles are added all the time. With a HirePool account, AI matching shows you new openings that fit your profile as soon as they are posted.',
      '',
      '**Would you like me to create your account now?** It only takes a couple of minutes.'
    ].join('\n');
  }

  const latest = jobs.length === 1 ? 'the latest opening' : 'the latest openings';
  let intro = jobs.length === 1
    ? 'Here is an open role on HirePool that fits:'
    : `Here are ${jobs.length} open roles on HirePool that fit:`;
  if (!what && !where) {
    intro = `Here ${jobs.length === 1 ? 'is' : 'are'} ${latest} on HirePool:`;
  }
  if (relaxed === 'all') {
    intro = `I couldn't find an open ${searched} right now, but here ${jobs.length === 1 ? 'is' : 'are'} ${latest} on HirePool:`;
  } else if (relaxed === 'work_mode') {
    intro = `I didn't find a ${WORK_MODE_LABELS[criteria.workMode].toLowerCase()} match, but here ${jobs.length === 1 ? 'is a related role' : 'are related roles'}${criteria.location ? ` in ${escapeMarkdown(criteria.location)}` : ''}:`;
  } else if (relaxed === 'location') {
    intro = `Nothing in ${escapeMarkdown(criteria.location)} right now, but here ${jobs.length === 1 ? 'is a matching role' : 'are matching roles'} elsewhere:`;
  }

  let origin = null;
  try {
    const parsed = websiteOrigin ? new URL(websiteOrigin) : null;
    origin = parsed && /^https?:$/.test(parsed.protocol) ? parsed.origin : null;
  } catch {}
  const cards = jobs.map(job => ({
    title: escapeMarkdown(job.title),
    subtitle: [job.company && escapeMarkdown(job.company), job.locations.length && escapeMarkdown(job.locations.join(', '))].filter(Boolean).join(' · '),
    tags: [
      job.workMode ? WORK_MODE_LABELS[job.workMode] : null,
      job.salary ? { text: job.salary, accent: true } : null,
      postedAgo(job.publishedAt, now)
    ].filter(Boolean),
    note: job.skills.length ? `Skills: ${escapeMarkdown(job.skills.slice(0, 4).join(', '))}` : '',
    action: origin && job.slug ? { label: 'View job', url: `${origin}/jobs/${job.slug}` } : null
  }));

  const more = total > jobs.length ? `\n\nThere are more matching roles on HirePool once you sign in.` : '';
  // A general search: invite them to narrow it down.
  const narrow = !what ? '\n\nTell me the role or skills you want (and a city, if any), and I’ll look for a closer match.' : '';
  const closing = visitorRole === 'consultancy'
    ? 'To submit your candidates to these jobs, you need a consultancy account. **Shall I create your consultancy account now?**'
    : 'To apply, you need a HirePool account. **Shall I create one for you now?**';
  return [
    intro,
    '',
    cardsBlock(cards),
    more,
    narrow,
    '',
    closing
  ].join('\n').replace(/\n{3,}/g, '\n\n');
}

export function formatPublicJobSearchUnavailable() {
  return "I couldn't reach HirePool's job listings just now. Please try again in a moment, or I can create your HirePool account so you can browse every opening in your dashboard.";
}

/** Tests only. */
export function _clearPublicJobCache() {
  cache.clear();
}
