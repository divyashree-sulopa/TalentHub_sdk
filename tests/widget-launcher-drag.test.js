/**
 * Phones: the launcher can be dragged off buttons it covers, snaps to a side, remembers the
 * spot, and a normal tap still opens the chat.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {
  DRAG_THRESHOLD,
  LAUNCHER_POSITION_KEY,
  attachLauncherDrag,
  clampDragPoint,
  computeDock,
  parseSavedPosition,
} from '../widget/src/launcher-drag.js';

const VIEW = { viewportWidth: 390, viewportHeight: 800 };

function fakeEl() {
  const classes = new Set();
  const props = new Map();
  const listeners = new Map();
  let rect = { left: 318, top: 728, width: 56, height: 56 };
  return {
    classes,
    props,
    classList: {
      add: (...n) => n.forEach(c => classes.add(c)),
      remove: (...n) => n.forEach(c => classes.delete(c)),
      toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
      contains: c => classes.has(c),
    },
    style: {
      setProperty: (k, v) => props.set(k, v),
      removeProperty: k => props.delete(k),
    },
    addEventListener: (t, fn) => listeners.set(t, fn),
    removeEventListener: t => listeners.delete(t),
    fire: (t, e) => listeners.get(t)?.({ pointerId: 1, button: 0, preventDefault() {}, ...e }),
    setRect: r => { rect = { ...rect, ...r }; },
    getBoundingClientRect: () => rect,
    setPointerCapture() {},
    listeners,
  };
}

function fakeWin(phone = true) {
  return { innerWidth: 390, innerHeight: 800, matchMedia: () => ({ matches: phone }) };
}

function memoryStore(initial = {}) {
  const data = new Map(Object.entries(initial));
  return { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), data };
}

test('dropping on the left half snaps left, right half snaps right', () => {
  assert.deepEqual(computeDock({ left: 40, top: 300, size: 56, ...VIEW }), { side: 'left', top: 300 });
  assert.deepEqual(computeDock({ left: 250, top: 300, size: 56, ...VIEW }), { side: 'right', top: 300 });
});

test('the launcher never leaves the screen', () => {
  assert.deepEqual(computeDock({ left: 10, top: -50, size: 56, ...VIEW }).top, 12);
  assert.deepEqual(computeDock({ left: 10, top: 2000, size: 56, ...VIEW }).top, 800 - 56 - 12);
  assert.deepEqual(clampDragPoint({ left: -40, top: 900, size: 56, ...VIEW }), { left: 12, top: 732 });
});

test('saved positions are checked before use', () => {
  assert.deepEqual(parseSavedPosition('{"side":"left","top":240}'), { side: 'left', top: 240 });
  assert.equal(parseSavedPosition('{"side":"middle","top":240}'), null);
  assert.equal(parseSavedPosition('{"side":"left","top":"x"}'), null);
  assert.equal(parseSavedPosition('not json'), null);
  assert.equal(parseSavedPosition(null), null);
});

test('a tap (small finger movement) is not a drag and opens the chat as before', () => {
  const container = fakeEl();
  const button = fakeEl();
  const drag = attachLauncherDrag({ container, button, win: fakeWin(), storage: memoryStore() });
  button.fire('pointerdown', { clientX: 340, clientY: 750 });
  button.fire('pointermove', { clientX: 340 + DRAG_THRESHOLD - 3, clientY: 752 });
  button.fire('pointerup', {});
  assert.equal(drag.consumeDrag(), false);
  assert.equal(container.classes.has('ai-moved'), false);
});

test('dragging moves the launcher, snaps it to a side and remembers the spot', () => {
  const container = fakeEl();
  const button = fakeEl();
  const store = memoryStore();
  const drag = attachLauncherDrag({ container, button, win: fakeWin(), storage: store });
  button.fire('pointerdown', { clientX: 340, clientY: 750 });
  button.fire('pointermove', { clientX: 60, clientY: 450 });
  assert.ok(container.classes.has('is-dragging'));
  assert.equal(container.props.get('--ai-drag-left'), '38px');
  assert.equal(container.props.get('--ai-drag-top'), '428px');

  button.setRect({ left: 38, top: 428 });
  button.fire('pointerup', {});
  assert.ok(container.classes.has('ai-moved'));
  assert.ok(container.classes.has('ai-dock-left'));
  assert.equal(container.classes.has('is-dragging'), false);
  assert.equal(container.props.has('--ai-drag-left'), false);
  assert.equal(container.props.get('--ai-drag-top'), '428px');
  assert.deepEqual(JSON.parse(store.data.get(LAUNCHER_POSITION_KEY)), { side: 'left', top: 428 });
  // The click that follows the drag is ignored once; the next tap opens the chat.
  assert.equal(drag.consumeDrag(), true);
  assert.equal(drag.consumeDrag(), false);
});

test('a saved spot is used again after a refresh', () => {
  const container = fakeEl();
  attachLauncherDrag({
    container,
    button: fakeEl(),
    win: fakeWin(),
    storage: memoryStore({ [LAUNCHER_POSITION_KEY]: '{"side":"right","top":90}' }),
  });
  assert.ok(container.classes.has('ai-moved'));
  assert.ok(container.classes.has('ai-dock-right'));
  assert.ok(container.classes.has('ai-dock-top'), 'near the top, bubbles open below the launcher');
  assert.equal(container.props.get('--ai-drag-top'), '90px');
});

test('desktop: no dragging, the launcher stays in its corner', () => {
  const container = fakeEl();
  const button = fakeEl();
  const drag = attachLauncherDrag({ container, button, win: fakeWin(false), storage: memoryStore() });
  button.fire('pointerdown', { clientX: 340, clientY: 750 });
  button.fire('pointermove', { clientX: 60, clientY: 450 });
  button.fire('pointerup', {});
  assert.equal(container.classes.has('ai-moved'), false);
  assert.equal(drag.consumeDrag(), false);
});

test('the widget wires the drag in and the moved styles only apply on phones', async () => {
  const widget = await fs.readFile(new URL('../widget/src/widget.js', import.meta.url), 'utf8');
  assert.match(widget, /attachLauncherDrag\(\{ container: this\.container, button: this\.launcherBtn \}\)/);
  assert.match(widget, /if \(this\._launcherDrag\?\.consumeDrag\(\)\) return;/);

  const css = await fs.readFile(new URL('../widget/src/styles.css', import.meta.url), 'utf8');
  const phoneStart = css.lastIndexOf('@media (max-width: 640px) {');
  const movedAt = css.indexOf('.ai-widget-container.ai-moved {');
  assert.ok(phoneStart > -1 && movedAt > phoneStart, 'moved launcher rules sit inside the phone block');
  assert.match(css, /touch-action: none;\s*-webkit-user-select: none;/);
});
