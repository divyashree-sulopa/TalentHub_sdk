/**
 * Phones: the chat is a floating card over a dimmed page, sized to the visible screen,
 * with no round launcher button on top of it.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const css = await fs.readFile(new URL('../widget/src/styles.css', import.meta.url), 'utf8');
const widget = await fs.readFile(new URL('../widget/src/widget.js', import.meta.url), 'utf8');
const phone = css.slice(css.indexOf('/* Phones: the chat is a floating card'));

test('phone rules come last, so theme rules cannot override them', () => {
  const before = css.slice(0, css.indexOf('/* Phones: the chat is a floating card'));
  const after = phone.replace(/@keyframes ai-backdrop-in[\s\S]*$/, '');
  assert.ok(before.includes('.ai-theme-hirepool .ai-header'), 'theme rules are earlier');
  assert.doesNotMatch(css.slice(css.indexOf('@keyframes ai-backdrop-in')), /\.ai-[a-z-]+ \{/, 'nothing after the phone block');
  assert.ok(after.length > 0);
  assert.match(phone, /@media \(max-width: 640px\)/);
});

test('floating card: gaps on every side, sized to the visible screen, rounded', () => {
  assert.match(phone, /left: max\(12px, calc\(env\(safe-area-inset-left/);
  assert.match(phone, /right: max\(12px, calc\(env\(safe-area-inset-right/);
  assert.match(phone, /top: calc\(var\(--ai-vv-top, 0px\) \+ var\(--ai-gap-top\)\)/);
  assert.match(phone, /height: calc\(var\(--ai-vv-height, 100dvh\)/);
  assert.match(phone, /border-radius: 18px/);
  assert.doesNotMatch(phone, /width: 100vw/);
});

test('no launcher over the open chat; backdrop closes it; no iPhone zoom', () => {
  assert.match(phone, /\.ai-widget-container\.is-open \.ai-launcher-btn \{\s*display: none;/);
  assert.match(phone, /\.ai-widget-container\.is-open \.ai-backdrop \{[\s\S]*?position: fixed;[\s\S]*?inset: 0;/);
  assert.match(phone, /\.ai-textarea,[\s\S]*?font-size: 16px;/);
  assert.match(phone, /overscroll-behavior: contain/);
  assert.match(widget, /this\.backdrop\?\.addEventListener\('click', \(\) => this\.close\(\)\)/);
  assert.match(widget, /window\.visualViewport/);
});
