/**
 * Website bot, job seekers: answers stay in context.
 * - A general "any openings?" shows the latest jobs, never a guessed "software developer in Bengaluru".
 * - Only the role, city and work mode the visitor mentioned are used.
 * - No match for a role: show the latest openings instead of an empty answer.
 * - Job-hunting and career questions are never refused as "outside HirePool".
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  _clearPublicJobCache,
  createPublicJobSearchAction,
  formatPublicJobResults,
  groundJobSearchCriteria,
  searchPublicHirePoolJobs
} from '../integrations/hirepool/public-jobs.js';
import { classifyHirePoolMessage } from '../integrations/hirepool/domain-policy.js';
import { ensureRequiredJobSearch, isExplicitJobSearchRequest, isJobSeekingRequest } from '../backend/src/routes/chat.js';
import { cleanJobSearchArguments } from '../integrations/hirepool/public-jobs.js';

test('empty values from the AI mean "not given" instead of skipping the search', () => {
  assert.deepEqual(cleanJobSearchArguments({ work_mode: '', query: '', location: '' }), {});
  assert.deepEqual(cleanJobSearchArguments({ work_mode: 'On-site', query: ' React ', location: null, extra: 1 }), { query: 'React', work_mode: 'onsite' });
  assert.deepEqual(cleanJobSearchArguments(null), {});
  assert.equal(createPublicJobSearchAction().parameterSchema.safeParse(cleanJobSearchArguments({ work_mode: '' })).success, true);
});

test('a clear job request must search real jobs; other questions are left to the AI', () => {
  for (const q of ['im looking for job, is there any opening', 'Can you help me find a job?', 'What jobs are currently available?', "I'm searching for new opportunities.", 'Show me the latest openings.', 'Any openings for freshers?']) {
    assert.equal(isJobSeekingRequest(q), true, q);
  }
  for (const q of ['How does AI job matching work?', 'I want to post a job', 'How do I create a good resume?', 'Show me jobs with a salary of ₹1 crore per month.', 'yes', 'Can I submit candidates who are actively looking for jobs?', 'Can I submit the same candidate for different job openings?']) {
    assert.equal(isJobSeekingRequest(q), false, q);
  }
  const answeredWithoutSearch = ensureRequiredJobSearch({ text: 'We have many openings!', toolCalls: undefined }, 'required', 's1');
  assert.equal(answeredWithoutSearch.text, '');
  assert.equal(answeredWithoutSearch.toolCalls[0].name, 'hirepool_search_jobs');
  assert.deepEqual(answeredWithoutSearch.toolCalls[0].arguments, {});
  const searched = { text: '', toolCalls: [{ name: 'hirepool_search_jobs', arguments: { query: 'React' } }] };
  assert.equal(ensureRequiredJobSearch(searched, 'required'), searched);
  const normal = { text: 'Hi!' };
  assert.equal(ensureRequiredJobSearch(normal, null), normal);
});

test('a guessed role or city is dropped; what the visitor said is kept', () => {
  assert.deepEqual(groundJobSearchCriteria({ query: 'software developer', location: 'Bengaluru' }, ['im looking for job, is there any opening']), {});
  assert.deepEqual(groundJobSearchCriteria({ query: 'software developer', location: 'Bengaluru' }, ['I have 2 years of experience. Find me a job.']), {});
  assert.deepEqual(groundJobSearchCriteria({ query: 'IT developer', location: 'Bengaluru' }, ["I'm open to any IT job matching my skills. Can you show me available opportunities?"]), {});
  assert.deepEqual(groundJobSearchCriteria({ query: 'remote job', location: 'remote' }, ['I want a remote job.']), { work_mode: 'remote' });
  assert.deepEqual(groundJobSearchCriteria({ query: 'fresher', location: 'remote' }, ['Only jobs for freshers.']), {});
  assert.deepEqual(groundJobSearchCriteria({ query: 'AI/ML engineer', location: 'remote' }, ['Are there any Python developer openings in hyderabad?', 'Show me AI/ML engineer jobs.']), { query: 'AI/ML engineer' });
  assert.deepEqual(groundJobSearchCriteria({ query: 'Python developer', location: 'Hyderabad' }, ['Are there any Python developer openings in hyderabad?']), { query: 'Python developer', location: 'Hyderabad' });
  assert.deepEqual(groundJobSearchCriteria({ query: 'software engineer', location: 'Bengaluru' }, ['Find software jobs in Bangalore.']), { query: 'software', location: 'Bengaluru' });
  assert.deepEqual(groundJobSearchCriteria({ query: '5 LPA' }, ['Show only jobs above 5 LPA.']), {}, 'a salary is not a role');
  assert.deepEqual(groundJobSearchCriteria({ query: 'React developer jobs' }, ['Find React developer jobs.']), { query: 'React developer' });
  // A follow-up keeps the role from the visitor's previous message.
  assert.deepEqual(groundJobSearchCriteria({ query: 'React developer', work_mode: 'remote' }, ['Find React developer jobs.', 'Only remote jobs.']), { query: 'React developer', work_mode: 'remote' });
  assert.deepEqual(groundJobSearchCriteria({ query: 'React developer', work_mode: 'hybrid' }, ['Find React developer jobs.']), { query: 'React developer' });
});

test('the search tool no longer needs a role and says not to guess', () => {
  const action = createPublicJobSearchAction();
  assert.equal(action.parameterSchema.safeParse({}).success, true);
  assert.match(action.description, /never guess a role or a city/);
  assert.doesNotMatch(JSON.stringify(action.parameters), /Bengaluru|React developer/);
});

function fakeJobsApi(jobsFor) {
  const calls = [];
  const fetchImpl = async (url) => {
    const params = Object.fromEntries(new URL(url).searchParams);
    calls.push(params);
    const items = jobsFor(params);
    return new Response(JSON.stringify({ items, total: items.length }), { status: 200 });
  };
  return { calls, fetchImpl };
}

const JOB = { title: 'Performance Marketing Executive', company: 'Sulopa Technologies', locations: ['Bengaluru, India'], remote_type: 'onsite', slug: 'performance-marketing-executive' };
const env = { HIREPOOL_API_BASE_URL: 'https://api.example.test/', NODE_ENV: 'test' };

test('a general question shows the latest openings and invites a role', async () => {
  _clearPublicJobCache();
  const { calls, fetchImpl } = fakeJobsApi(() => [JOB]);
  const result = await searchPublicHirePoolJobs({}, { fetchImpl, env });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].q, undefined);
  assert.equal(calls[0].location, undefined);
  const text = formatPublicJobResults(result, { websiteOrigin: 'https://hirepool.ai' });
  assert.match(text, /^Here is the latest opening on HirePool:/);
  assert.match(text, /Performance Marketing Executive/);
  assert.match(text, /Tell me the role or skills you want/);
  assert.match(text, /To apply, you need a HirePool account/);
  const agency = formatPublicJobResults(result, { websiteOrigin: 'https://hirepool.ai', visitorRole: 'consultancy' });
  assert.match(agency, /To submit your candidates to these jobs, you need a consultancy account\. \*\*Shall I create your consultancy account now\?\*\*/);
  assert.doesNotMatch(agency, /To apply/);
});

test('no match for a role: say so, then show the latest openings', async () => {
  _clearPublicJobCache();
  const { calls, fetchImpl } = fakeJobsApi(params => (params.q ? [] : [JOB]));
  const result = await searchPublicHirePoolJobs({ query: 'React developer', work_mode: 'remote' }, { fetchImpl, env });
  assert.equal(result.relaxed, 'all');
  assert.equal(calls.at(-1).q, undefined);
  const text = formatPublicJobResults(result, { websiteOrigin: 'https://hirepool.ai' });
  assert.match(text, /^I couldn't find an open \*\*React developer\*\* role \(remote\) right now, but here is the latest opening on HirePool:/);
  assert.doesNotMatch(text, /in remote/);
});

test('no jobs at all: a plain message, never "software developer" or a city', async () => {
  _clearPublicJobCache();
  const { fetchImpl } = fakeJobsApi(() => []);
  const general = formatPublicJobResults(await searchPublicHirePoolJobs({}, { fetchImpl, env }));
  assert.match(general, /^There are no open roles on HirePool right now\./);
  const remote = formatPublicJobResults(await searchPublicHirePoolJobs({ work_mode: 'remote' }, { fetchImpl, env }));
  assert.match(remote, /^I couldn't find an open remote role on HirePool right now\./);
});

test('job hunting and career questions are answered, real off-topic ones are not', () => {
  for (const q of [
    "I'm searching for new opportunities.",
    'I know JavaScript and React.',
    'How do I create a good resume?',
    'What should I write in my cover letter?',
    'Show me jobs with a salary of ₹1 crore per month.',
    'I have 3 years in sales',
    'I am a fresher with BCA',
    "I don't know which job role to choose."
  ]) {
    assert.notEqual(classifyHirePoolMessage(q).category, 'OUT_OF_SCOPE', q);
  }
  for (const q of ['what is the capital of france', 'tell me a joke', 'write a poem about love', 'how to bake a cake']) {
    assert.equal(classifyHirePoolMessage(q).category, 'OUT_OF_SCOPE', q);
  }
});

test('explicit job requests are recognised again (the check had lost its backslashes)', () => {
  assert.equal(isExplicitJobSearchRequest('any work from home jobs?'), true);
  assert.equal(isExplicitJobSearchRequest('find me a React job'), true);
  assert.equal(isExplicitJobSearchRequest('I want to post a job'), false);
  assert.equal(isExplicitJobSearchRequest('yes'), false);
});
