/**
 * Website assistant voice: the visitor speaks, the browser turns it into text, the text goes
 * to the chat like a typed message, and the reply is read aloud in English.
 * Uses only the browser's own free speech features (no keys, nothing to download).
 */

const LANG = 'en-IN';
const MAX_CHUNK = 220;

function getRecognitionClass(win) {
  return win?.SpeechRecognition || win?.webkitSpeechRecognition || null;
}

/** Voice is offered only when the browser can both listen and speak. */
export function isVoiceSupported(win = typeof window !== 'undefined' ? window : undefined) {
  return Boolean(getRecognitionClass(win) && win?.speechSynthesis && win?.SpeechSynthesisUtterance);
}

/**
 * The words to read aloud for a reply: plain sentences only. Cards, buttons and links are
 * on screen, so they are not read; a short line points to them instead.
 */
export function textForSpeech(markdown) {
  let text = String(markdown || '').replace(/\r\n?/g, '\n');
  let hadVisuals = false;
  text = text.replace(/```[a-z]*\n[\s\S]*?```/gi, () => {
    hadVisuals = true;
    return '\n';
  });
  const lines = text.split('\n').filter(line => {
    // A line that is only a link (shown as a button) is not read.
    if (/^\s*\[[^\]]+\]\([^)]+\)\s*$/.test(line)) {
      hadVisuals = true;
      return false;
    }
    return true;
  });
  text = lines.join('\n')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(^|\s)[*_](\S[^*_]*?)[*_](?=\s|[.,!?]|$)/g, '$1$2')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/^\s*(?:[-*+•]|\d+[.)])\s+/gm, '')
    .replace(/^\s*\|.*\|\s*$/gm, '')
    .replace(/^\s*[-=]{3,}\s*$/gm, '')
    .replace(/₹\s?/g, 'rupees ')
    .replace(/\bLPA\b/g, 'lakh per year')
    .replace(/[–—]/g, ' to ')
    .split('\n')
    .map(line => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    // Each line (heading, list item) ends with a short pause.
    .map(line => (/[.!?:,;]$/.test(line) ? line : `${line}.`))
    .join(' ')
    .trim();
  if (hadVisuals) {
    text = text ? `${text.replace(/[\s.:]+$/, '')}. The details are on your screen.` : 'Here are the details on your screen.';
  }
  return text;
}

/** Splits text into short pieces, because some browsers stop reading long ones midway. */
export function splitForSpeech(text, max = MAX_CHUNK) {
  const sentences = String(text || '').match(/[^.!?]+[.!?]*\s*/g) || [];
  const chunks = [];
  for (const raw of sentences) {
    let sentence = raw.trim();
    while (sentence.length > max) {
      const cut = sentence.lastIndexOf(' ', max);
      const at = cut > 40 ? cut : max;
      chunks.push(sentence.slice(0, at).trim());
      sentence = sentence.slice(at).trim();
    }
    if (sentence) chunks.push(sentence);
  }
  return chunks;
}

/** Friendly words for listening problems. */
export function describeVoiceError(code) {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'The microphone is blocked. Allow it in your browser, or type your question.';
    case 'audio-capture':
      return 'No microphone was found. Please type your question.';
    case 'network':
      return 'Voice isn’t available right now. Please type your question.';
    case 'no-speech':
    default:
      return 'I didn’t catch that. Tap the mic and try again.';
  }
}

/** Listens once and returns what was said. */
export class VoiceInput {
  constructor(win = typeof window !== 'undefined' ? window : undefined) {
    this.win = win;
    this.recognition = null;
    this.listening = false;
  }

  start({ onInterim, onFinal, onError, onEnd } = {}) {
    const Recognition = getRecognitionClass(this.win);
    if (!Recognition || this.listening) return false;
    const recognition = new Recognition();
    recognition.lang = LANG;
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;
    let finalText = '';
    let errorCode = null;

    recognition.onresult = (event) => {
      let interim = '';
      finalText = '';
      for (let i = 0; i < event.results.length; i += 1) {
        const result = event.results[i];
        const words = result[0]?.transcript || '';
        if (result.isFinal) finalText += words;
        else interim += words;
      }
      onInterim?.(`${finalText}${interim}`.trim());
    };
    recognition.onerror = (event) => {
      errorCode = event?.error || 'unknown';
    };
    recognition.onend = () => {
      const wasCancelled = this._cancelled;
      this.listening = false;
      this.recognition = null;
      this._cancelled = false;
      onEnd?.();
      if (wasCancelled) return;
      const text = finalText.trim();
      if (text) onFinal?.(text);
      else if (errorCode !== 'aborted') onError?.(errorCode || 'no-speech');
    };

    this._cancelled = false;
    this.recognition = recognition;
    this.listening = true;
    try {
      recognition.start();
    } catch {
      this.listening = false;
      this.recognition = null;
      onEnd?.();
      onError?.('unknown');
      return false;
    }
    return true;
  }

  /** Stop listening and send what was heard so far. */
  stop() {
    try { this.recognition?.stop(); } catch {}
  }

  /** Stop listening and throw away what was heard. */
  cancel() {
    if (!this.recognition) return;
    this._cancelled = true;
    try { this.recognition.abort(); } catch {}
  }
}

/** Reads replies aloud with the browser's English voice. */
export class VoiceOutput {
  constructor(win = typeof window !== 'undefined' ? window : undefined) {
    this.win = win;
    this.speaking = false;
    this._run = 0;
  }

  _pickVoice() {
    const voices = this.win?.speechSynthesis?.getVoices?.() || [];
    const english = voices.filter(v => /^en[-_]/i.test(v.lang || ''));
    return english.find(v => /en[-_]IN/i.test(v.lang))
      || english.find(v => /google/i.test(v.name) && /en[-_](GB|US)/i.test(v.lang))
      || english.find(v => v.default)
      || english[0]
      || null;
  }

  /** Phones only allow speech that starts from a tap; call this from the mic tap. */
  unlock() {
    const synth = this.win?.speechSynthesis;
    if (!synth || this._unlocked) return;
    this._unlocked = true;
    try {
      const silent = new this.win.SpeechSynthesisUtterance(' ');
      silent.volume = 0;
      synth.speak(silent);
    } catch {}
  }

  /**
   * Reads text (or ready-made sentences) aloud, one sentence at a time.
   * `startAt` resumes from a sentence; `onProgress(i)` says which sentence is being read, so a
   * pause can resume from the same place on every browser (Android's own pause acts like stop).
   */
  speak(text, { onEnd, onProgress, startAt = 0 } = {}) {
    const synth = this.win?.speechSynthesis;
    const chunks = Array.isArray(text) ? text.filter(Boolean) : splitForSpeech(text);
    if (!synth || !chunks.length) {
      onEnd?.();
      return false;
    }
    this.stop();
    const run = ++this._run;
    const voice = this._pickVoice();
    this.speaking = true;
    let index = Math.min(Math.max(0, Math.floor(startAt) || 0), chunks.length);
    const finish = () => {
      if (run !== this._run) return;
      this.speaking = false;
      onEnd?.();
    };
    const next = () => {
      if (run !== this._run) return;
      if (index >= chunks.length) {
        finish();
        return;
      }
      onProgress?.(index);
      const utterance = new this.win.SpeechSynthesisUtterance(chunks[index]);
      index += 1;
      utterance.lang = voice?.lang || LANG;
      if (voice) utterance.voice = voice;
      utterance.rate = 1;
      utterance.onend = next;
      utterance.onerror = finish;
      try {
        synth.speak(utterance);
      } catch {
        finish();
      }
    };
    next();
    return true;
  }

  stop() {
    const wasSpeaking = this.speaking;
    this._run += 1;
    this.speaking = false;
    try {
      if (wasSpeaking || this.win?.speechSynthesis?.speaking) this.win.speechSynthesis.cancel();
    } catch {}
  }
}
