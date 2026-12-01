/**
 * Website voice: speak a question, the text goes to the chat like a typed one, and only that
 * reply is read aloud (English). Typed messages and the dashboards are unchanged.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {
  VoiceInput,
  VoiceOutput,
  describeVoiceError,
  isVoiceSupported,
  splitForSpeech,
  textForSpeech
} from '../widget/src/voice.js';
import { AssistantWidgetUI } from '../widget/src/widget.js';
import { cardsBlock, buttonsBlock } from '../integrations/hirepool/reply-blocks.js';

const css = await fs.readFile(new URL('../widget/src/styles.css', import.meta.url), 'utf8');
const surfaces = await import('../config/hirepool-surfaces.js');

class FakeRecognition {
  static last = null;
  constructor() { FakeRecognition.last = this; this.started = false; }
  start() { this.started = true; }
  stop() { this.onend?.(); }
  abort() { this.onerror?.({ error: 'aborted' }); this.onend?.(); }
  say(words, isFinal) {
    const result = [{ transcript: words }];
    result.isFinal = isFinal;
    this.onresult?.({ results: [result] });
  }
}

function fakeSpeechWindow() {
  const spoken = [];
  const synth = {
    speaking: false,
    cancelled: 0,
    getVoices: () => [{ name: 'Google US English', lang: 'en-US' }, { name: 'Rishi', lang: 'en-IN' }],
    speak(u) { spoken.push(u); },
    cancel() { this.cancelled += 1; }
  };
  return {
    spoken,
    synth,
    win: {
      SpeechRecognition: FakeRecognition,
      speechSynthesis: synth,
      SpeechSynthesisUtterance: class { constructor(text) { this.text = text; } }
    }
  };
}

test('voice is offered only when the browser can listen and speak', () => {
  assert.equal(isVoiceSupported(fakeSpeechWindow().win), true);
  assert.equal(isVoiceSupported({ speechSynthesis: {}, SpeechSynthesisUtterance: class {} }), false, 'Firefox: no listening');
  assert.equal(isVoiceSupported(undefined), false);
});

test('only plain sentences are read; cards, buttons and links are pointed to', () => {
  const reply = `I found **2 React jobs** in Bangalore.\n\n${cardsBlock([{ title: 'React developer', subtitle: 'Acme', tags: ['₹6–9 LPA'] }])}\n\n[View all jobs](https://hirepool.ai/jobs)`;
  assert.equal(textForSpeech(reply), 'I found 2 React jobs in Bangalore. The details are on your screen.');
  assert.equal(textForSpeech(buttonsBlock(['Find a job'])), 'Here are the details on your screen.');
  assert.equal(
    textForSpeech('## Salary\n- Expected: ₹6–9 LPA\n- See [our guide](https://x.y) for `more`'),
    'Salary. Expected: rupees 6 to 9 lakh per year. See our guide for more.'
  );
  assert.equal(textForSpeech(''), '');
});

test('long replies are read in short pieces', () => {
  const chunks = splitForSpeech('One. Two? ' + 'word '.repeat(80));
  assert.equal(chunks[0], 'One.');
  assert.equal(chunks[1], 'Two?');
  assert.ok(chunks.slice(2).every(c => c.length <= 220));
  assert.equal(chunks.slice(2).join(' ').split(' ').length, 80);
});

test('listening: words appear while speaking, then the final text is sent', () => {
  const { win } = fakeSpeechWindow();
  const input = new VoiceInput(win);
  const seen = [];
  let final = null;
  assert.equal(input.start({ onInterim: w => seen.push(w), onFinal: t => { final = t; } }), true);
  const rec = FakeRecognition.last;
  assert.equal(rec.lang, 'en-IN');
  assert.equal(rec.interimResults, true);
  rec.say('show me react', false);
  rec.say('show me react jobs', true);
  rec.onend();
  assert.deepEqual(seen, ['show me react', 'show me react jobs']);
  assert.equal(final, 'show me react jobs');
  assert.equal(input.listening, false);
});

test('listening: silence and blocked mic give a friendly note; cancel sends nothing', () => {
  const { win } = fakeSpeechWindow();
  const input = new VoiceInput(win);
  let error = null;
  input.start({ onError: c => { error = c; } });
  FakeRecognition.last.onerror({ error: 'not-allowed' });
  FakeRecognition.last.onend();
  assert.equal(error, 'not-allowed');
  assert.match(describeVoiceError('not-allowed'), /microphone is blocked/i);
  assert.match(describeVoiceError('no-speech'), /didn’t catch that/);

  let sent = false;
  let errored = false;
  input.start({ onFinal: () => { sent = true; }, onError: () => { errored = true; } });
  FakeRecognition.last.say('hello', true);
  input.cancel();
  assert.equal(sent, false);
  assert.equal(errored, false);
});

test('speaking: English voice, one sentence at a time, and stop cancels it', () => {
  const { win, spoken, synth } = fakeSpeechWindow();
  const output = new VoiceOutput(win);
  let ended = 0;
  output.speak('First sentence. Second one.', { onEnd: () => { ended += 1; } });
  assert.equal(spoken.length, 1);
  assert.equal(spoken[0].text, 'First sentence.');
  assert.equal(spoken[0].lang, 'en-IN');
  assert.equal(spoken[0].voice.name, 'Rishi');
  spoken[0].onend();
  assert.equal(spoken[1].text, 'Second one.');
  spoken[1].onend();
  assert.equal(ended, 1);

  output.speak('Something long. More.', { onEnd: () => { ended += 1; } });
  output.stop();
  assert.ok(synth.cancelled >= 1);
  spoken[2].onend?.();
  assert.equal(spoken.length, 3, 'nothing more is read after stop');
  assert.equal(ended, 1, 'a stopped reply does not report finishing');
});

test('speaking can start from any sentence and reports where it is', () => {
  const { win, spoken } = fakeSpeechWindow();
  const output = new VoiceOutput(win);
  const seen = [];
  output.speak(['One.', 'Two.', 'Three.'], { startAt: 1, onProgress: i => seen.push(i) });
  assert.equal(spoken[0].text, 'Two.');
  spoken[0].onend();
  assert.equal(spoken[1].text, 'Three.');
  assert.deepEqual(seen, [1, 2]);
});

function fakeElement() {
  const el = {
    children: [], dataset: {}, attributes: {}, listeners: {}, innerHTML: '', className: '',
    appendChild(child) { this.children.push(child); return child; },
    setAttribute(k, v) { this.attributes[k] = v; },
    addEventListener(type, fn) { this.listeners[type] = fn; },
    querySelector: () => null,
    remove() {}
  };
  return el;
}

test('spoken reply pill: pause, resume from the same sentence, then play again', () => {
  const prevDocument = globalThis.document;
  globalThis.document = { createElement: () => fakeElement() };
  try {
    const { win, spoken } = fakeSpeechWindow();
    const widget = new AssistantWidgetUI({ assistantId: 'hirepool', surface: 'website' }, {}, { get: () => null, set() {} }, { emit() {} });
    widget.isOpen = true;
    widget._scrollToBottom = () => {};
    widget._voiceOutput = new VoiceOutput(win);
    const row = fakeElement();
    widget._speakReply(row, 'First sentence. Second sentence. Third sentence.');
    const pill = row.children[0];
    const tap = action => pill.listeners.click({ target: { closest: () => ({ dataset: { voice: action } }) } });

    assert.equal(pill.className, 'ai-voice-controls');
    assert.equal(pill.dataset.state, 'speaking');
    assert.match(pill.innerHTML, /data-voice="pause"/);
    assert.match(pill.innerHTML, /data-voice="stop"/);
    assert.equal(spoken.at(-1).text, 'First sentence.');
    spoken.at(-1).onend();
    assert.equal(spoken.at(-1).text, 'Second sentence.');

    tap('pause');
    assert.equal(pill.dataset.state, 'paused');
    assert.match(pill.innerHTML, /Resume/);
    assert.match(pill.innerHTML, /data-voice="stop"/);
    tap('resume');
    assert.equal(pill.dataset.state, 'speaking');
    assert.equal(spoken.at(-1).text, 'Second sentence.', 'resumes where it paused');
    spoken.at(-1).onend();
    spoken.at(-1).onend();
    assert.equal(pill.dataset.state, 'idle');
    assert.match(pill.innerHTML, /Play again/);

    tap('replay');
    assert.equal(spoken.at(-1).text, 'First sentence.', 'plays again from the start');
    tap('stop');
    assert.equal(pill.dataset.state, 'idle', 'stopping keeps Play again');

    // Typing or a new message stops reading but keeps the replay button.
    tap('replay');
    widget._stopSpeaking();
    assert.equal(pill.dataset.state, 'idle');

    // Stop while paused also ends it.
    tap('replay');
    tap('pause');
    tap('stop');
    assert.equal(pill.dataset.state, 'idle');
    assert.match(pill.innerHTML, /Play again/);
  } finally {
    globalThis.document = prevDocument;
  }
});

test('only one reply speaks at a time', () => {
  const prevDocument = globalThis.document;
  globalThis.document = { createElement: () => fakeElement() };
  try {
    const { win, spoken } = fakeSpeechWindow();
    const widget = new AssistantWidgetUI({ assistantId: 'hirepool', surface: 'website' }, {}, { get: () => null, set() {} }, { emit() {} });
    widget.isOpen = true;
    widget._scrollToBottom = () => {};
    widget._voiceOutput = new VoiceOutput(win);
    const first = fakeElement();
    const second = fakeElement();
    widget._speakReply(first, 'Old reply.');
    widget._speakReply(second, 'New reply.');
    assert.equal(first.children[0].dataset.state, 'idle');
    assert.equal(second.children[0].dataset.state, 'speaking');
    assert.equal(spoken.at(-1).text, 'New reply.');
  } finally {
    globalThis.document = prevDocument;
  }
});

test('"can you hear me" gets a friendly answer, not a refusal', async () => {
  const { classifyHirePoolMessage } = await import('../integrations/hirepool/domain-policy.js');
  for (const q of ['hi can you hear me', 'Can you hear me?', 'hello?', 'are you there', 'is this working', 'mic check']) {
    const r = classifyHirePoolMessage(q);
    assert.equal(r.category, 'HIREPOOL_IN_SCOPE', q);
    assert.match(r.suggestedResponse, /^Yes, I can hear you!/, q);
  }
  assert.equal(classifyHirePoolMessage('can you hear me tell a joke').category, 'OUT_OF_SCOPE');
});

test('voice is switched on for the website only', () => {
  const all = JSON.stringify(surfaces);
  assert.ok(all.includes('"voice":{"enabled":true}'));
  assert.equal((all.match(/"voice":/g) || []).length, 1, 'no voice setting for the dashboards');
});

function makeWidget({ surface = 'website', voice = true } = {}) {
  const sent = [];
  const apiClient = {
    getDocuments: async () => [],
    sendMessage: async (payload) => {
      sent.push(payload);
      payload.onDone?.({ text: 'Here you go. Two jobs found.' });
    }
  };
  const widget = new AssistantWidgetUI(
    { assistantId: 'hirepool', surface, behavior: voice ? { voice: { enabled: true } } : {}, features: { streaming: true } },
    apiClient,
    { get: () => null, set() {}, getConversationId: () => null, saveConversationId() {} },
    { emit() {} }
  );
  const rows = [];
  widget.isOpen = true;
  widget.textarea = { value: '', style: {}, focus() {}, dispatchEvent() {} };
  widget._renderMessageBubble = (role, content) => {
    const row = { role, content, children: [], appendChild(c) { this.children.push(c); }, querySelector: () => null };
    rows.push(row);
    return row;
  };
  widget._persistState = () => {};
  widget._setGenerating = (on) => { widget.isGenerating = on; };
  widget._assertDocumentContextAvailable = async () => {};
  widget._handleHirePoolSignupConversation = async () => false;
  widget._handleHirePoolLoginTrigger = () => false;
  widget._buildChatContextPayload = () => ({});
  widget._stripActionBlocks = t => t;
  widget._extractAction = () => null;
  widget.streamingIndicator = { style: {} };
  const spokenReplies = [];
  const tags = [];
  widget._voiceOutput = { stop() {}, speak() {} };
  widget._speakReply = (row, text) => spokenReplies.push({ row, text });
  widget._addSpokenTag = (row) => tags.push(row);
  return { widget, sent, rows, spokenReplies, tags };
}

test('typed messages: same request and a silent reply, exactly as before', async () => {
  const { widget, sent, spokenReplies, tags } = makeWidget();
  await widget.sendMessage('Find React jobs');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].message, 'Find React jobs');
  assert.ok(!('spoken' in sent[0]) && !('voice' in sent[0]), 'the backend request has nothing new');
  assert.deepEqual(widget.messages[0], { role: 'user', content: 'Find React jobs' });
  assert.equal(spokenReplies.length, 0);
  assert.equal(tags.length, 0);
});

test('spoken messages: same request, a "Spoken" label, and the reply is read aloud', async () => {
  const { widget, sent, rows, spokenReplies, tags } = makeWidget();
  await widget.sendMessage('Find React jobs', { spoken: true });
  assert.equal(sent[0].message, 'Find React jobs');
  assert.ok(!('spoken' in sent[0]));
  assert.equal(tags[0], rows[0]);
  assert.equal(widget.messages[0].spoken, true);
  assert.equal(spokenReplies.length, 1);
  assert.equal(spokenReplies[0].row.role, 'assistant');
  assert.equal(spokenReplies[0].text, 'Here you go. Two jobs found.');

  // The next typed message is silent again.
  await widget.sendMessage('Thanks');
  assert.equal(spokenReplies.length, 1);
});

test('dashboards never get the mic', () => {
  const { widget } = makeWidget({ surface: 'app' });
  widget._voiceOutput = null;
  widget.sendBtn = { parentNode: { insertBefore() { throw new Error('mic added'); } } };
  widget.panel = { querySelector: () => null };
  widget._setupVoice();
  assert.equal(widget.micBtn, undefined);
  assert.equal(widget._voiceInput, undefined);
});

test('mic look: before Send, red while listening, Speaking pill; still last-rule phone block', () => {
  assert.match(css, /\.ai-mic-btn\.is-listening,\s*\.ai-mic-btn\.is-listening:hover \{\s*background: #ef4444;/);
  assert.match(css, /\.ai-speaking-pill \{/);
  assert.match(css, /\.ai-voice-controls \{/);
  assert.match(css, /\.ai-voice-chip \{/);
  assert.match(css, /\.ai-spoken-tag \{/);
  assert.ok(css.lastIndexOf('@media (max-width: 640px)') > css.indexOf('.ai-speaking-pill {'), 'phone layout stays last');
});
