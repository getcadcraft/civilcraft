#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-gfx-card.mjs — 0.16 MW.995: gfx-card.js (DOM-free): the stored value and its refusals, the renderer request and its one
 * retry, the card name cleaner, the profile rule, and the words and settings section.
 *   node tools/partcraft-test/test-gfx-card.mjs
 */
import fs from 'node:fs';
const D = new URL('../../public_html/assets/apps/partcraft/dev/', import.meta.url);
const G = await import(new URL('gfx-card.js', D));
const P = await import(new URL('settings-profiles.js', D));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const store = (s) => ({ getItem: () => s });

for (const v of ['auto', 'high', 'low']) ok(G.readChoice(v) === v && G.storedChoice(store(JSON.stringify({ graphicsCard: v }))) === v, 'choice ' + v);
for (const v of [undefined, null, '', 'High', 'high-performance', 'low-power', 1, true, ['high'], { toString: () => 'high' }]) ok(G.readChoice(v) === 'auto', 'refused ' + String(v));
for (const s of [null, '', 'not json', 'null', '[]', '"high"', '{"graphicsCard":"fast"}']) ok(G.storedChoice(store(s)) === 'auto', 'stored ' + s);
ok(G.storedChoice({ getItem() { throw new Error('blocked'); } }) === 'auto' && G.storedChoice(undefined) === 'auto' && G.PAGE_CHOICE === 'auto', 'no storage');

const base = { antialias: true };
ok(G.withChoice(base, 'auto') === base && !('powerPreference' in G.withChoice(base, 'bad')), 'the browser decides: parameters unchanged');
ok(G.withChoice(base, 'high').powerPreference === 'high-performance' && G.withChoice(base, 'low').powerPreference === 'low-power' && !('powerPreference' in base), 'the request');

const calls = [];
const good = (p) => { calls.push(p); return p; };
G.makeRenderer(good, base, 'auto'); G.makeRenderer(good, base, 'low');
ok(calls.length === 2 && calls[0] === base && calls[1].powerPreference === 'low-power' && !G.declined(), 'one call when it starts');
let n = 0; let threw = false;
try { G.makeRenderer(() => { n++; throw new Error('no webgl'); }, base, 'auto'); } catch { threw = true; }
ok(threw && n === 1, "the browser's choice: no retry, the error goes to the caller");
n = 0; threw = false;
try { G.makeRenderer(() => { n++; throw new Error('no webgl'); }, base, 'high'); } catch { threw = true; }
ok(threw && n === 2 && !G.declined(), 'nothing starts: the error still reaches the caller');
const r = G.makeRenderer((p) => { if (p.powerPreference) throw new Error('refused'); return p; }, base, 'high');
ok(r === base && G.declined(), 'retried without the request, and remembered');

ok(G.cleanName('  Example  Card\n(0x1234)\t ') === 'Example Card (0x1234)', 'spaces');
ok(G.cleanName('a\u0000b\u202Ec\u200Bd') === 'a bcd', 'control and format characters');
ok(G.cleanName('<img src=x onerror=1>') === '<img src=x onerror=1>', 'markup stays plain text (shown with textContent)');
const long = G.cleanName('x'.repeat(5000)), astral = G.cleanName('𝔾'.repeat(200));
ok(Array.from(long).length === G.MAX_NAME && long.endsWith('…') && Array.from(astral).length === G.MAX_NAME && !/\p{Cs}/u.test(astral), 'cut to length, no split pairs');
for (const v of [null, undefined, 5, {}, '']) ok(G.cleanName(v) === '', 'no name ' + String(v));
const gl = (ext, name) => ({ getExtension: () => ext, getParameter: () => name });
ok(G.cardName(gl({ UNMASKED_RENDERER_WEBGL: 1 }, 'Card A')) === 'Card A' && G.cardName(gl(null, 'x')) === '' && G.cardName(null) === '' && G.cardName({ getExtension() { throw new Error('lost'); } }) === '', 'card name from the context');

const DEF = { graphicsCard: 'auto' };
ok(P.cleanValues({ graphicsCard: 'low' }, DEF).values.graphicsCard === 'low' && P.cleanValues({ graphicsCard: 'turbo' }, DEF).wrongType === 1, 'profiles carry it and refuse other values');

const read = (f) => fs.readFileSync(new URL(f, D), 'utf8');
const en = JSON.parse(read('lang/en.json'));
const keys = [...new Set([...read('settings.inc').matchAll(/Lang::e\('((?:ui\.settings|app\.settings)\.gfx[\w.]*)'\)/g), ...read('partcraft.js').matchAll(/t\('(app\.settings\.gfx[\w.]*)'/g)].map((m) => m[1]))];
ok(keys.length === 10 && keys.every((k) => en[k] && en['@context'][k]), 'every word is in en.json with its note: ' + keys.join(','));
ok(['profiles.key.graphicscard', 'profiles.val.high', 'profiles.val.low'].every((k) => en[k]) && read('settings-profiles-ui.js').includes("'high', 'low'"), 'a profile names the setting and its values in words');
const section = ['ui.settings.gfx', 'ui.settings.gfx.hint'].map((k) => en[k]).join(' ').toLowerCase();
ok(['graphics card', 'gpu', 'video card', 'discrete', 'integrated', 'battery'].every((w) => section.includes(w)), 'the Settings search words are in the section');
const view = read('view3d.js'), sim = read('cam-simwin.js');
ok(view.includes('makeRenderer(') && sim.includes('makeRenderer(') && !/failIfMajorPerformanceCaveat/.test(view + sim + read('gfx-card.js')), 'both renderers ask through gfx-card.js');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
