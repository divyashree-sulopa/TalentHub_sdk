/**
 * "Helpful moments": instead of (or after) a plain timed popup, the assistant offers
 * one concrete, useful thing at the right moment.
 *
 * - VisibleIdleTimer: counts only time with the tab visible, waits while the user is
 *   typing in the page, and keeps waiting while `isBlocked()` (e.g. not on the home page).
 * - WebsiteMoments: page moments on the website (Jobs, Enterprise/pricing, Partners)
 *   and a desktop exit-intent bubble, at most once each per visit.
 * - Small helpers for "at most once a day" and "closed: quiet for 7 days".
 */

import { isTypingInPage } from './auto-open.js';

const RECHECK_MS = 2000;
const MOBILE_QUERY = '(max-width: 640px)';
export const MOMENT_SNOOZE_DAYS = 7;

function safeGet(storage, key) {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function safeSet(storage, key, value) {
  try {
    storage?.setItem(key, value);
  } catch {}
}

export function isPhoneScreen(win = typeof window !== 'undefined' ? window : null) {
  return Boolean(win && typeof win.matchMedia === 'function' && win.matchMedia(MOBILE_QUERY).matches);
}

const snoozeKey = (scope, id) => `hirepool-assistant:moment:${scope}:${id}:snoozed-until`;

export function isMomentSnoozed(scope, id, win = typeof window !== 'undefined' ? window : null) {
  const until = Number(safeGet(win?.localStorage, snoozeKey(scope, id)) || 0);
  return Number.isFinite(until) && until > Date.now();
}

/** Closed or "Not now": this moment stays quiet for 7 days. */
export function snoozeMoment(scope, id, win = typeof window !== 'undefined' ? window : null) {
  safeSet(win?.localStorage, snoozeKey(scope, id), String(Date.now() + MOMENT_SNOOZE_DAYS * 24 * 60 * 60 * 1000));
}

const todayKey = () => new Date().toISOString().slice(0, 10);
const dailyKey = scope => `hirepool-assistant:helpful-popup:${scope}`;

/** At most one helpful popup a day (per user on the dashboard). */
export function usedDailyPopup(scope, win = typeof window !== 'undefined' ? window : null) {
  return safeGet(win?.localStorage, dailyKey(scope)) === todayKey();
}

export function markDailyPopup(scope, win = typeof window !== 'undefined' ? window : null) {
  safeSet(win?.localStorage, dailyKey(scope), todayKey());
}

/** The dashboard's home page for each role (where helpful moments and reminders may appear). */
export function isDashboardHomePath(pathname, role) {
  const path = String(pathname || '/').split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  if (role === 'client') return path === '/client' || path === '/client/dashboard';
  if (role === 'consultancy') return path === '/consultancy' || path === '/consultancy/dashboard';
  if (role === 'candidate') return path === '/candidate' || path === '/candidate/jobs' || path === '/candidate/dashboard';
  return false;
}

export class VisibleIdleTimer {
  /**
   * @param {{ win: Window, delayMs: number, onFire: () => void, isBlocked?: () => boolean }} options
   */
  constructor({ win, delayMs, onFire, isBlocked }) {
    this.win = win;
    this.doc = win?.document;
    this.delayMs = Math.max(0, Number(delayMs) || 0);
    this.remainingMs = this.delayMs;
    this.wasBlocked = false;
    this.onFire = onFire;
    this.isBlocked = isBlocked;
    this.timer = null;
    this.stopped = false;
    this.startedAt = 0;
    this._onVisibility = () => this._handleVisibility();
  }

  start() {
    if (!this.win || !this.doc) return false;
    this.doc.addEventListener('visibilitychange', this._onVisibility);
    if (this.doc.visibilityState !== 'hidden') this._schedule(this.remainingMs);
    return true;
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    this.timer = null;
    this.doc?.removeEventListener('visibilitychange', this._onVisibility);
  }

  _schedule(ms) {
    if (this.stopped) return;
    clearTimeout(this.timer);
    this.startedAt = Date.now();
    this.timer = setTimeout(() => this._fire(), ms);
  }

  _handleVisibility() {
    if (this.stopped) return;
    if (this.doc.visibilityState === 'hidden') {
      clearTimeout(this.timer);
      this.timer = null;
      this.remainingMs = Math.max(0, this.remainingMs - (Date.now() - this.startedAt));
    } else {
      this._schedule(this.remainingMs);
    }
  }

  _fire() {
    if (this.stopped) return;
    // Not the right place yet: look again shortly, then give the full delay on the right page.
    if (this.isBlocked?.()) {
      this.wasBlocked = true;
      this.remainingMs = RECHECK_MS;
      this._schedule(RECHECK_MS);
      return;
    }
    if (this.wasBlocked) {
      this.wasBlocked = false;
      this.remainingMs = this.delayMs;
      this._schedule(this.delayMs);
      return;
    }
    // The user is typing in the page: wait.
    if (isTypingInPage(this.doc)) {
      this.remainingMs = RECHECK_MS;
      this._schedule(RECHECK_MS);
      return;
    }
    this.stop();
    this.onFire?.();
  }
}

function normalizePath(path) {
  const value = String(path || '/').split(/[?#]/)[0];
  return value.length > 1 ? value.replace(/\/+$/, '') : value;
}

function pathMatches(path, patterns = []) {
  const current = normalizePath(path);
  return patterns.some(pattern => {
    const p = normalizePath(pattern);
    return current === p || current.startsWith(`${p}/`);
  });
}

/**
 * Website page moments and exit intent.
 * config: { pages: [{ id, paths, delayMs, text, action? }], exitIntent: { id, text, action?, minSeconds } }
 */
export class WebsiteMoments {
  constructor({ win, config, canShow, show }) {
    this.win = win;
    this.doc = win?.document;
    this.config = config || {};
    this.canShow = canShow;
    this.show = show;
    this.timer = null;
    this.lastPath = null;
    this.startedAt = Date.now();
    this._poll = null;
    this._onMouseOut = event => this._handleMouseOut(event);
  }

  start() {
    if (!this.win || !this.doc) return false;
    this._checkPath();
    // The website changes pages without reloading: notice the new address.
    this._poll = this.win.setInterval(() => this._checkPath(), 1000);
    if (this.config.exitIntent && !isPhoneScreen(this.win)) {
      this.doc.addEventListener('mouseout', this._onMouseOut);
    }
    return true;
  }

  stop() {
    this.timer?.stop();
    this.timer = null;
    if (this._poll) this.win.clearInterval(this._poll);
    this._poll = null;
    this.doc?.removeEventListener('mouseout', this._onMouseOut);
  }

  _sessionKey(id) {
    return `hirepool-assistant:moment:web:${id}:shown`;
  }

  _available(moment) {
    if (!moment?.id || !moment.text) return false;
    if (safeGet(this.win.sessionStorage, this._sessionKey(moment.id)) === '1') return false;
    return !isMomentSnoozed('web', moment.id, this.win);
  }

  _markShown(moment) {
    safeSet(this.win.sessionStorage, this._sessionKey(moment.id), '1');
  }

  _checkPath() {
    const path = this.win.location?.pathname || '/';
    if (path === this.lastPath) return;
    this.lastPath = path;
    this.timer?.stop();
    this.timer = null;
    // One page moment per visit.
    if (safeGet(this.win.sessionStorage, 'hirepool-assistant:moment:web:page-shown') === '1') return;
    const moment = (this.config.pages || []).find(item => pathMatches(path, item.paths) && this._available(item));
    if (!moment) return;
    this.timer = new VisibleIdleTimer({
      win: this.win,
      delayMs: moment.delayMs ?? 15000,
      isBlocked: () => !this.canShow?.(),
      onFire: () => {
        // Still on that page?
        if (!pathMatches(this.win.location?.pathname, moment.paths)) return;
        this._markShown(moment);
        safeSet(this.win.sessionStorage, 'hirepool-assistant:moment:web:page-shown', '1');
        this.show?.(moment);
      }
    });
    this.timer.start();
  }

  _handleMouseOut(event) {
    const exit = this.config.exitIntent;
    if (!exit || event.relatedTarget || event.toElement) return;
    if (typeof event.clientY === 'number' && event.clientY > 0) return;
    if ((Date.now() - this.startedAt) / 1000 < (exit.minSeconds ?? 10)) return;
    if (!this._available(exit) || !this.canShow?.()) return;
    this._markShown(exit);
    this.doc.removeEventListener('mouseout', this._onMouseOut);
    this.show?.(exit);
  }
}
