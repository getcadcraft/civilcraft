#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** MW.404: spelling.js: the switch is kept, tells listeners, and spellable() sets spellcheck and lang for both kinds.
 *   timeout 60 node tools/bimcraft-test/test-spelling.mjs */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const dev = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/bimcraft/dev');
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
// a tiny localStorage and event target, as in a page
const mem = new Map(), ls = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const handlers = {};
globalThis.localStorage = ls;
globalThis.addEventListener = (n, f) => { (handlers[n] ||= []).push(f); };
globalThis.removeEventListener = (n, f) => { handlers[n] = (handlers[n] || []).filter((x) => x !== f); };
globalThis.dispatchEvent = (e) => { (handlers[e.type] || []).forEach((f) => f(e)); return true; };
const S = await import(path.join(dev, 'spelling.js'));
const I = await import(path.join(dev, 'i18n.js'));
const stub = () => { const a = {}; return { attrs: a, setAttribute(k, v) { a[k] = String(v); } }; };

ok(S.spellingOn() === true, 'on to start');
const w = S.spellable(stub(), 'words'), c = S.spellable(stub(), 'code');
ok(w.spellcheck === true && w.attrs.spellcheck === 'true', 'words box checked when on');
ok(c.spellcheck === false && c.attrs.spellcheck === 'false', 'code box never checked');
ok(w.attrs.lang === 'en' && c.attrs.lang === 'en', 'lang is the app language', w.attrs.lang);
ok(S.spellable(stub(), 'anything else').spellcheck === false, 'an unknown kind is code');
let heard = [];
const stop = S.onSpellingChange((on) => heard.push(on));
S.setSpelling(false);
ok(S.spellingOn() === false && mem.get(S.KEY) === 'off', 'off is kept');
ok(heard.join() === 'false', 'event told the listener', heard);
ok(w.spellcheck === false && w.attrs.spellcheck === 'false', 'open words box follows the switch');
ok(S.spellable(stub(), 'words').spellcheck === false, 'a new words box is off while off');
S.setSpelling(true);
ok(S.spellingOn() === true && !mem.has(S.KEY) && w.spellcheck === true && c.spellcheck === false, 'on again: words box back, code box still off');
stop(); S.setSpelling(false); S.setSpelling(true);
ok(heard.join() === 'false,true', 'a stopped listener hears nothing more', heard);
// language: a box made after the language changed carries it; applyAll refreshes the open ones
I.init({ locale: 'de', chain: ['de', 'en'], strings: {} });
ok(S.spellable(stub(), 'words').attrs.lang === 'de', 'lang follows the app language (de)');
S.applyAll();
ok(w.attrs.lang === 'de' && c.attrs.lang === 'de', 'applyAll updates open boxes to de');
// a damaged / blocked store reads as on
globalThis.localStorage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } };
ok(S.setSpelling(false) === false && S.spellingOn() === false, 'no storage: this page remembers it');
S.setSpelling(true);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
