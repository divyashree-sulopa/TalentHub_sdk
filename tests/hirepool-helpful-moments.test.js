/**
 * Helpful moments: the assistant offers one useful thing at the right moment.
 * - Dashboards: chosen from the user's own HirePool data; home page only; at most one a day.
 * - Website: a bubble on Jobs / hiring pages / Partners, and when about to leave (desktop).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAppMoment } from '../integrations/hirepool/app-moments.js';
import {
  VisibleIdleTimer,
  WebsiteMoments,
  isDashboardHomePath,
  isMomentSnoozed,
  markDailyPopup,
  snoozeMoment,
  usedDailyPopup
} from '../widget/src/moments.js';
import { getHirePoolSurfaceConfig } from '../config/hirepool-surfaces.js';

test('company moments: no jobs first, then applications waiting', () => {
  assert.equal(buildAppMoment('client', { stats: { total_jobs: 0, pending_review: 0 } }).id, 'client_no_jobs');
  const waiting = buildAppMoment('client', { stats: { total_jobs: 3, pending_review: 1 } });
  assert.equal(waiting.id, 'client_applications_waiting');
  assert.match(waiting.text, /1 application is waiting/);
  assert.equal(waiting.action.prompt, 'Review applications');
  assert.equal(buildAppMoment('client', { stats: { total_jobs: 3, pending_review: 0 } }), null);
  assert.equal(buildAppMoment('client', { stats: null }), null, 'no data, no guess');
});

test('candidate moments: low profile first, then no applications', () => {
  const low = buildAppMoment('candidate', { profile: { profile_completion_percentage: 45 }, missing: ['work experience', 'skills'] });
  assert.equal(low.id, 'candidate_profile_low');
  assert.match(low.text, /45%/);
  assert.match(low.text, /work experience, skills/);
  assert.equal(low.action.kind, 'profile-form');
  const none = buildAppMoment('candidate', { profile: { profile_completion_percentage: 85 }, applications: { items: [], total: 0 } });
  assert.equal(none.id, 'candidate_no_applications');
  assert.equal(none.action.prompt, 'Find matching jobs');
  assert.equal(buildAppMoment('candidate', { profile: { profile_completion_percentage: 85 }, applications: { total: 2 } }), null);
  assert.equal(buildAppMoment('candidate', { profile: { profile_completion_percentage: 85 }, applications: null }), null);
});

test('agency moment: empty bench offers resume upload', () => {
  const empty = buildAppMoment('consultancy', { stats: { total_candidates: 0 } });
  assert.equal(empty.id, 'agency_empty_bench');
  assert.equal(empty.action.kind, 'upload');
  assert.equal(buildAppMoment('consultancy', { stats: { total_candidates: 4 } }), null);
  assert.equal(buildAppMoment('consultancy', {}), null);
});

test('dashboard home pages', () => {
  assert.equal(isDashboardHomePath('/client/dashboard', 'client'), true);
  assert.equal(isDashboardHomePath('/client/jobs', 'client'), false);
  assert.equal(isDashboardHomePath('/consultancy/dashboard/', 'consultancy'), true);
  assert.equal(isDashboardHomePath('/candidate/jobs', 'candidate'), true);
  assert.equal(isDashboardHomePath('/candidate/applications', 'candidate'), false);
  assert.equal(isDashboardHomePath('/client/dashboard', 'candidate'), false);
});

function fakeStorage() {
  const map = new Map();
  return { getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k) };
}

function fakeWindow(pathname = '/') {
  const listeners = {};
  const doc = {
    visibilityState: 'visible',
    activeElement: null,
    body: {},
    addEventListener: (n, f) => { (listeners[n] ||= []).push(f); },
    removeEventListener: (n, f) => { listeners[n] = (listeners[n] || []).filter(x => x !== f); }
  };
  return {
    document: doc,
    location: { pathname },
    localStorage: fakeStorage(),
    sessionStorage: fakeStorage(),
    matchMedia: () => ({ matches: false }),
    setInterval: () => 1,
    clearInterval: () => {},
    fire: (n, e) => (listeners[n] || []).forEach(f => f(e))
  };
}

test('at most one popup a day; closing a moment keeps it quiet for 7 days', () => {
  const win = fakeWindow();
  assert.equal(usedDailyPopup('app:u1', win), false);
  markDailyPopup('app:u1', win);
  assert.equal(usedDailyPopup('app:u1', win), true);
  assert.equal(usedDailyPopup('app:u2', win), false);
  snoozeMoment('app:u1', 'client_no_jobs', win);
  assert.equal(isMomentSnoozed('app:u1', 'client_no_jobs', win), true);
  assert.equal(isMomentSnoozed('app:u1', 'client_applications_waiting', win), false);
});

test('timer: waits until the user is on the right page, then the full delay', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const win = fakeWindow('/client/jobs');
  let fired = 0;
  const timer = new VisibleIdleTimer({ win, delayMs: 12000, isBlocked: () => win.location.pathname !== '/client/dashboard', onFire: () => { fired += 1; } });
  timer.start();
  t.mock.timers.tick(20000);
  assert.equal(fired, 0, 'not on the home page');
  win.location.pathname = '/client/dashboard';
  t.mock.timers.tick(2000);
  assert.equal(fired, 0, 'just arrived: the full delay starts now');
  t.mock.timers.tick(12000);
  assert.equal(fired, 1);
});

test('website: a page moment shows once per visit; exit intent on leaving', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const win = fakeWindow('/jobs');
  const shown = [];
  const config = getHirePoolSurfaceConfig('website').behavior.moments;
  const moments = new WebsiteMoments({ win, config, canShow: () => true, show: m => shown.push(m.id) });
  moments.start();
  t.mock.timers.tick(19000);
  assert.deepEqual(shown, []);
  t.mock.timers.tick(1000);
  assert.deepEqual(shown, ['web_jobs']);

  // Leaving the page (mouse to the top edge) after 10 seconds: one exit bubble.
  win.fire('mouseout', { relatedTarget: null, clientY: -1 });
  assert.deepEqual(shown, ['web_jobs', 'web_exit']);
  win.fire('mouseout', { relatedTarget: null, clientY: -1 });
  assert.equal(shown.length, 2, 'once per visit');

  // Another page in the same visit: no second page moment.
  win.location.pathname = '/enterprise';
  moments._checkPath();
  t.mock.timers.tick(60000);
  assert.equal(shown.length, 2);
  moments.stop();
});

test('website: never while the chat is open; the 5-second auto-open is unchanged', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const win = fakeWindow('/partners');
  const shown = [];
  let open = true;
  const moments = new WebsiteMoments({ win, config: getHirePoolSurfaceConfig('website').behavior.moments, canShow: () => !open, show: m => shown.push(m.id) });
  moments.start();
  for (let i = 0; i < 60; i += 1) t.mock.timers.tick(1000);
  assert.deepEqual(shown, []);
  open = false;
  for (let i = 0; i < 17; i += 1) t.mock.timers.tick(1000);
  assert.deepEqual(shown, ['web_partners']);
  moments.stop();
  assert.equal(getHirePoolSurfaceConfig('website').behavior.autoOpen.delayMs, 5000);
  const app = getHirePoolSurfaceConfig('app').behavior;
  assert.deepEqual({ ...app.appPopups }, { firstVisitDelayMs: 15000, momentDelayMs: 12000, profileReminderDelayMs: 30000 });
  assert.equal(app.idleNudge.maxConsecutive, 1);
});
