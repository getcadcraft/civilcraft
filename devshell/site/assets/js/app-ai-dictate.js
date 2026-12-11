/* SPDX-License-Identifier: Apache-2.0 */
/**
 * app-ai-dictate.js — speak the question into the Ask box (MW.580). No DOM: Node tests it (bin/test-ask.mjs).
 * Built on Voice / voiceMode of app-access.js (not copied). Final phrases go to onText(phrase); the box puts them in the question at the
 * caret. Nothing is sent from here. Errors are codes ('not-allowed', 'no-microphone', ...): the box words them.
 *   mode: 'local' (no sound leaves the computer) | 'online' (the browser's maker's service; asked once, the answer is kept) | 'none' (no button)
 */
import { Voice, voiceMode } from './app-access.js';

export const ONLINE_KEY = 'cc-ask-voice-online';   // 'yes' | 'no'; absent = not asked yet

/** The question with `phrase` put in at the caret (start..end replaced), one space between words. → { text, caret } */
export function insertAtCaret(text, phrase, start = text.length, end = start) {
  text = String(text || ''); phrase = String(phrase || '').trim();
  const a = Math.max(0, Math.min(start, text.length)), b = Math.max(a, Math.min(end, text.length));
  if (!phrase) return { text, caret: a };
  const before = text.slice(0, a), after = text.slice(b);
  const lead = before && !/\s$/.test(before) ? ' ' : '', tail = after && !/^\s/.test(after) ? ' ' : '';
  const ins = lead + phrase + tail;
  return { text: before + ins + after, caret: before.length + lead.length + phrase.length };
}

/** Error codes of the recognizer → the code the box words. */
export function errorCode(state) {
  const e = String(state || '').replace(/^error:/, '');
  if (e === 'not-allowed' || e === 'service-not-allowed') return 'not-allowed';
  if (e === 'audio-capture' || e === 'no-microphone') return 'no-microphone';
  if (e === 'no-speech' || e === 'aborted') return '';
  return 'failed';
}

/** store = { get(k), set(k, v) }; g = the global with SpeechRecognition. */
export function createDictation({ lang = 'en-US', g = globalThis, store, onText, onState } = {}) {
  let voice = null, mode = 'none', listening = false;
  const say = (s, d) => { try { onState?.(s, d); } catch { /* the box is gone */ } };
  const allowed = () => store?.get(ONLINE_KEY) === 'yes';
  const api = {
    get listening() { return listening; },
    async mode() { mode = await voiceMode(lang, g); return mode; },
    allowed,
    /** The person's answer to the ask-first line. */
    setAllowed(yes) { store?.set(ONLINE_KEY, yes ? 'yes' : 'no'); if (!yes) api.stop(); },
    asked: () => !!store?.get(ONLINE_KEY),
    async start() {
      if (listening) return true;
      mode = await voiceMode(lang, g);
      if (mode === 'none') { say('unsupported'); return false; }
      if (mode === 'online' && !allowed()) { say(store?.get(ONLINE_KEY) === 'no' ? 'online-refused' : 'ask-online'); return false; }
      voice = new Voice({ lang, allowOnline: true, g, onHeard: (t) => onText?.(String(t || '').trim()), onState: (s) => {
        if (s.startsWith('listening')) { listening = true; say('listening', s === 'listening-local' ? 'local' : 'online'); }
        else if (s === 'stopped') { listening = false; say('stopped'); }
        else if (s.startsWith('error')) { const c = errorCode(s); if (c) { listening = false; say('error', c); } }
      } });
      const ok = await voice.start();
      if (!ok) { listening = false; voice = null; }
      return ok;
    },
    stop() { if (voice) { voice.stop(); voice = null; } if (listening) { listening = false; say('stopped'); } },
    async toggle() { if (listening) { api.stop(); return false; } return api.start(); },
  };
  return api;
}
