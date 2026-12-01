/**
 * Website bot: once a visitor says who they are (hiring for their company, a staffing agency,
 * or a job seeker), every answer and every account offer stays about that role.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { alignSignupOfferWithRole } from '../backend/src/routes/chat.js';
import { getHirePoolVisitorSystemContext } from '../integrations/hirepool/visitor-state.js';
import { describeAssistantError } from '../widget/src/error-messages.js';

test('a company visitor is offered the company account only', () => {
  assert.equal(
    alignSignupOfferWithRole('Great tools for recruiters.\n\n**Shall I create your consultancy account now?**', 'client'),
    'Great tools for recruiters.\n\n**Shall I create your company account now?**'
  );
  assert.equal(
    alignSignupOfferWithRole('Would you like to sign up for a candidate or company account now?', 'client'),
    'Would you like to sign up for a company account now?'
  );
  assert.equal(
    alignSignupOfferWithRole('Would you like to sign up for an **Employer / Company account** to get started?', 'client'),
    'Would you like to sign up for an **Employer / Company account** to get started?',
    'already the right account'
  );
  assert.equal(
    alignSignupOfferWithRole('Would you like an **Employer / Company account** or a consultancy account?', 'consultancy'),
    'Would you like a **consultancy account** or a consultancy account?'
  );
  // Statements are left alone; only offers (questions) change.
  assert.equal(
    alignSignupOfferWithRole('Agencies use a consultancy account to manage their bench.', 'client'),
    'Agencies use a consultancy account to manage their bench.'
  );
  assert.equal(alignSignupOfferWithRole('Shall I create your company account now?', 'consultancy'), 'Shall I create your consultancy account now?');
  assert.equal(alignSignupOfferWithRole('Shall I create your consultancy account now?', null), 'Shall I create your consultancy account now?', 'unknown role: unchanged');
});

test('the AI is told to stay with the visitor\'s role', () => {
  const company = getHirePoolVisitorSystemContext({ hirePoolVisitor: { selectedRole: 'client' } });
  assert.match(company, /\[VISITOR ROLE: EMPLOYER \/ COMPANY\]/);
  assert.match(company, /"Recruiter", "recruitment team" or "HR" means the company's own in-house recruiters/);
  assert.match(company, /Shall I create your company account now\?/);
  assert.doesNotMatch(company, /Clarify whether they are an Employer/);

  const unknown = getHirePoolVisitorSystemContext({ hirePoolVisitor: { selectedRole: null } });
  assert.doesNotMatch(unknown, /VISITOR ROLE/);
  assert.match(unknown, /Clarify whether they are an Employer/, 'still asks when the role is unknown');

  assert.match(getHirePoolVisitorSystemContext({ hirePoolVisitor: { selectedRole: 'consultancy' } }), /Shall I create your consultancy account now\?/);
  assert.match(getHirePoolVisitorSystemContext({ hirePoolVisitor: { selectedRole: 'candidate' } }), /Shall I create your candidate account now\?/);
});

test('agency answers rest on verified facts (submission rules, rates, earning through HirePool)', async () => {
  const { HIREPOOL_GROUNDED_KNOWLEDGE_PROMPT } = await import('../integrations/hirepool/knowledge-base.js');
  const facts = HIREPOOL_GROUNDED_KNOWLEDGE_PROMPT;
  assert.match(facts, /\[VERIFIED HIREPOOL FOR STAFFING AGENCIES \/ CONSULTANCIES\]/);
  assert.match(facts, /the candidates are not its employees/);
  assert.match(facts, /bulk-upload many resumes at once as a ZIP file/);
  assert.match(facts, /only once per job/);
  assert.match(facts, /up to 5 candidates at the rate shown/);
  assert.match(facts, /not negotiated directly with the hiring company/);
  assert.match(facts, /Do NOT claim features not listed here for agencies/);
  assert.doesNotMatch(facts, /\d+(?:\.\d+)?\s*%/, 'no percentages quoted');
  assert.match(getHirePoolVisitorSystemContext({ hirePoolVisitor: { selectedRole: 'consultancy' } }), /Use only the facts in \[VERIFIED HIREPOOL FOR STAFFING AGENCIES/);
});

test('staffing agency follow-ups are answered in context, with bench facts', async () => {
  const { classifyHirePoolMessage } = await import('../integrations/hirepool/domain-policy.js');
  const { HIREPOOL_GROUNDED_KNOWLEDGE_PROMPT: facts } = await import('../integrations/hirepool/knowledge-base.js');
  const agency = { hirePoolVisitor: { selectedRole: 'consultancy', authenticationStatus: 'unauthenticated' } };
  for (const q of [
    'Can I find requirements matching my available resources?',
    'What happens when one of my employees gets selected?',
    'How can I track the deployment status of my resources?'
  ]) {
    assert.equal(classifyHirePoolMessage(q, agency).category, 'HIREPOOL_IN_SCOPE', q);
  }
  for (const q of ['what is the capital of france', 'tell me a joke', 'who is the prime minister of india']) {
    assert.equal(classifyHirePoolMessage(q, agency).category, 'OUT_OF_SCOPE', q);
  }
  assert.match(facts, /available, on assignment, or notice period/);
  assert.match(facts, /HirePool changes it to deployed when the candidate is placed/);
  assert.match(facts, /up to 500 MB/);
  assert.match(facts, /offer, then the contract, background verification, onboarding and joining/);
  assert.match(getHirePoolVisitorSystemContext(agency), /"Resources", "bench", "my employees"/);
});

test('consultancy vs staffing agency, signup and team facts are verified', async () => {
  const { HIREPOOL_GROUNDED_KNOWLEDGE_PROMPT: facts } = await import('../integrations/hirepool/knowledge-base.js');
  assert.match(facts, /Recruitment Agency \(recruitment consultancy\)/);
  assert.match(facts, /Client's payroll = Recruitment Agency; the agency's payroll = Staffing Agency/);
  assert.match(facts, /should not be told one account covers both/);
  assert.match(facts, /No documents are needed to sign up/);
  assert.match(facts, /does not need its own clients to start/);
  assert.match(facts, /admin, hiring manager, recruiter, member/);
  assert.match(facts, /do not use US-only terms such as "W-2"/);
});

test('registration questions get answers; "how do I register" gets steps and the card', async () => {
  const { isHirePoolRegistrationQuestion, isHirePoolSignupRequest } = await import('../integrations/hirepool/visitor-state.js');
  const { formatSignupSteps } = await import('../backend/src/routes/chat.js');
  for (const q of [
    'What documents do I need to register my agency?',
    'Can I register without uploading candidates immediately?',
    'Can I register my agency before I have any clients?',
    'Is there a fee for registering as an agency?'
  ]) {
    assert.equal(isHirePoolRegistrationQuestion(q), true, q);
    assert.equal(isHirePoolSignupRequest(q), false, q);
  }
  for (const q of ['How do I register my staffing agency?', 'Sign me up', 'I want to register', 'Can I register now?', 'Can you sign me up?']) {
    assert.equal(isHirePoolSignupRequest(q), true, q);
  }
  const staffing = formatSignupSteps('consultancy', 'How do I register my staffing agency?');
  assert.match(staffing, /type \(\*\*Staffing Agency\*\*\)/);
  assert.match(staffing, /No documents are needed to sign up/);
  assert.match(formatSignupSteps('consultancy', 'How do I register my recruitment consultancy?'), /\*\*Recruitment Agency\*\*/);
  assert.match(formatSignupSteps('client'), /Registering your company/);
});

test('email addresses and web addresses in replies are clickable', async () => {
  const { parseMarkdown } = await import('../widget/src/markdown.js');
  const html = parseMarkdown('Reach out at hi@hirepool.ai or https://hirepool.ai/contact.');
  assert.match(html, /<a href="mailto:hi@hirepool\.ai">hi@hirepool\.ai<\/a>/);
  assert.match(html, /<a href="https:\/\/hirepool\.ai\/contact" target="_blank" rel="noopener noreferrer">https:\/\/hirepool\.ai\/contact<\/a>\./);
  assert.doesNotMatch(parseMarkdown('javascript:alert(1)'), /<a /);
  assert.match(parseMarkdown('[View job](https://hirepool.ai/jobs/x)'), /class="ai-link-btn"/, 'existing link buttons unchanged');
  assert.doesNotMatch(parseMarkdown('https://e.com/"><script>'), /href="[^"]*&quot;/);
});

test('a busy AI service is not blamed on the visitor', () => {
  const busy = describeAssistantError(Object.assign(new Error('busy'), { status: 429, code: 'AI_BUSY' }), {});
  assert.equal(busy.kind, 'busy');
  assert.doesNotMatch(busy.message, /sending messages/);
  const tooFast = describeAssistantError(Object.assign(new Error('slow down'), { status: 429, code: 'RATE_LIMIT_EXCEEDED' }), {});
  assert.equal(tooFast.kind, 'rate-limited');
});
