/**
 * The chat feels interactive: the bot "types", then the welcome floats up and its
 * buttons and cards follow one by one; choices light up; every reply floats up.
 * Never replayed for history, skipped when typing, and off with "reduce motion".
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const css = await fs.readFile(new URL('../widget/src/styles.css', import.meta.url), 'utf8');
const widget = await fs.readFile(new URL('../widget/src/widget.js', import.meta.url), 'utf8');

test('opening: typing dots first, once per visit, never with reduce motion', () => {
  assert.match(widget, /this\._welcomeTimer = setTimeout\(post, 650\)/);
  assert.match(widget, /hirepool-assistant:intro-played/);
  assert.match(widget, /_shouldPlayIntro\(\) \{\s*if \(typeof window === 'undefined' \|\| this\._prefersReducedMotion\(\)\) return false;/);
  assert.match(widget, /this\._flushWelcome\?\.\(\);/, 'a sent message never comes before the welcome');
});

test('first open: welcome, a 2-second pause, then each button floats up 1 second apart', () => {
  assert.ok(widget.includes('const timing = this._introTiming ? { firstDelayMs: 2000, stepMs: 1000 } : null;'));
  assert.ok(widget.includes('this._renderQuickReplies(row, replies, { baseDelayMs: firstDelayMs, stepMs })'));
  assert.ok(widget.includes('baseDelayMs: firstDelayMs + replies.length * stepMs'), 'cards continue after the buttons');
  assert.ok(css.includes('animation-delay: calc(var(--ai-base-delay, 0ms) + var(--ai-i, 0) * var(--ai-step, 90ms));'));
  assert.ok(css.includes('animation-delay: calc(var(--ai-base-delay, 0ms) + var(--ai-i, 0) * var(--ai-step, 110ms));'));
  assert.match(css, /\.ai-message-row \{\s*animation: ai-float-up/);
});

test('never replays history, waits while closed, skips when typing, respects reduce motion', () => {
  assert.match(widget, /querySelectorAll\('\.ai-message-row'\)\.forEach\(row => row\.classList\.add\('ai-no-anim'\)\)/);
  assert.match(widget, /if \(this\.textarea\.value\) this\._finishEntranceAnimations\(\);/);
  assert.match(css, /\.ai-no-anim,\s*\.ai-no-anim \* \{\s*animation: none !important;/);
  assert.match(css, /\.ai-widget-container:not\(\.is-open\) \.ai-message-row,[\s\S]*?animation-play-state: paused;/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.ai-message-row,\s*\.ai-quick-reply,\s*\.ai-role-card,/);
});

test('cards react and the choice lights up before it is sent', () => {
  assert.match(css, /@media \(hover: hover\) \{\s*\.ai-role-card:hover \{\s*transform: translateY\(-2px\);/);
  assert.match(css, /\.ai-role-card\.is-picked \{\s*background: var\(--ai-primary\);/);
  assert.match(css, /\.ai-role-cards\.is-leaving > :not\(\.is-picked\)/);
  assert.match(widget, /button\.classList\.add\('is-picked'\);[\s\S]*?setTimeout\(go, 240\);/);
});

test('message look: readable links, Inter font, cards and number tiles', async () => {
  const { parseMarkdown } = await import('../widget/src/markdown.js');
  const { formatSalaryRange, cardsBlock, statsBlock } = await import('../integrations/hirepool/reply-blocks.js');
  assert.ok(css.includes('.ai-bubble a:not(.ai-link-btn) {\n  color: #3f6212;') || /\.ai-bubble a:not\(\.ai-link-btn\) \{\s*color: #3f6212;/.test(css), 'links are dark green');
  assert.match(widget, /fonts\.googleapis\.com\/css2\?family=Inter/);
  assert.equal(formatSalaryRange(250000, 300000), '₹2.5–3 LPA');
  assert.equal(formatSalaryRange(40000, 60000, { period: 'month' }), '₹40,000 – 60,000 / month');
  const html = parseMarkdown(`${cardsBlock([{ title: 'Dev <b>', subtitle: 'Acme', tags: ['Remote', { text: '₹2.5–3 LPA', accent: true }], action: { label: 'View job', url: 'javascript:alert(1)' } }])}\n\n${statsBlock([{ label: 'Active jobs', value: 3 }])}`);
  assert.match(html, /<div class="ai-card-title">Dev &lt;b&gt;<\/div>/, 'escaped');
  assert.doesNotMatch(html, /javascript:/, 'unsafe links dropped');
  assert.match(html, /<span class="ai-card-tag is-accent">₹2\.5–3 LPA<\/span>/);
  assert.match(html, /<div class="ai-stat-value">3<\/div><div class="ai-stat-label">Active jobs<\/div>/);
});

test('reply formats: profile overview, review values, job details, skill pills and reply buttons', async () => {
  const { parseMarkdown } = await import('../widget/src/markdown.js');
  const { formatHirePoolReadResults } = await import('../backend/src/routes/chat.js');
  const { formatCandidateProfileReview } = await import('../integrations/hirepool/candidate-profile-edit.js');
  const profile = formatHirePoolReadResults([{ operationId: 'get_my_profile_api_v1_candidates_profile_get', data: {
    first_name: 'Asha', job_title: 'Developer', years_of_experience: 1, months_of_experience: 3, preferred_job_types: ['full_time'], preferred_work_types: ['onsite'],
    expected_salary_min: 600000, expected_salary_max: 900000, skills: ['Python', 'React'], profile_completion_percentage: 70,
    education: [{ institution: 'PES', degree: 'B.E', start_date: '2022-12', end_date: '2026-06', grade: '9 CGPA' }]
  } }]);
  assert.match(profile, /"value":"1 yr 3 mo"/);
  assert.match(profile, /"value":"₹6–9 LPA"/);
  assert.match(profile, /Prefers On-site, Full-time/);
  assert.match(profile, /```tags\n\["Python","React"\]/);
  assert.match(profile, /"tags":\["Dec 2022 – Jun 2026","9 CGPA"\]/);
  assert.match(profile, /```buttons/);
  assert.doesNotMatch(profile, /full_time|onsite|INR 600,000|years 3 additional/);

  const html = parseMarkdown(profile);
  assert.match(html, /<span class="ai-card-tag">Python<\/span>/);
  assert.match(html, /<button type="button" class="ai-quick-reply ai-inline-reply" data-prompt="Complete my profile">Complete my profile<\/button>/);

  const review = formatCandidateProfileReview({ expected_salary_min: 600000, notice_period_days: 30 }, {});
  assert.deepEqual(review.formattedReview.fields.map(f => `${f.label}=${f.value}`), ['Expected salary (min)=₹6 LPA', 'Notice period=30 days']);

  const job = formatHirePoolReadResults([{ operationId: 'get_job_api_v1_jobs__job_id__get', data: { id: 'j1', title: 'Dev', company_name: 'Acme', salary_min: 400000, salary_max: 700000, job_type: 'full_time' } }], '', null, { role: 'candidate' });
  assert.match(job, /₹4–7 LPA/);
  assert.match(job, /\[View and apply\]\(http:\/\/localhost:5173\/candidate\/jobs\/j1\)/);
});
