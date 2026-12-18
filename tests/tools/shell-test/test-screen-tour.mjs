#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: light
/**
 * test-screen-tour.mjs: 0.15 MW.874, 0.16 MW.972 (all eight apps). The stop list of the Tour of the screen: a stop with nothing on screen is skipped, a hidden or off-window one too,
 * the order is kept, the apps' stop files give the same six areas, every word is in each app's language files (en and es-MX), and the module never
 * presses, saves or opens anything (read from the source). No DOM: elements are stand-ins.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const A = path.join(ROOT, 'public_html/assets');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };

// a tiny page
const listeners = [];
globalThis.window = globalThis;
globalThis.innerWidth = 1000; globalThis.innerHeight = 700;
globalThis.getComputedStyle = (e) => ({ visibility: e.hiddenStyle ? 'hidden' : 'visible' });
globalThis.matchMedia = () => ({ matches: false });
globalThis.MutationObserver = class { observe() {} };
globalThis.CustomEvent = class { constructor(t, o) { this.type = t; this.detail = o?.detail; } };
globalThis.dispatchEvent = () => true;
globalThis.document = { documentElement: {}, addEventListener: (t, f) => listeners.push([t, f]), dispatchEvent: () => true, querySelectorAll: () => [], getElementById: () => null };
const box = (x, y, w, h, extra = {}) => ({ isConnected: true, getClientRects: () => (w ? [1] : []), getBoundingClientRect: () => ({ left: x, top: y, right: x + w, bottom: y + h, width: w, height: h }), ...extra });

const M = await import(pathToFileURL(path.join(A, 'scripts/screen-tour.js')).href);
const mkStops = (spec) => ({ words: { menu: 'Tour' }, stops: Object.entries(spec).map(([id, f]) => ({ id, title: id, say: id, find: () => f })) });

window.ccScreenTour.set(mkStops({ tools: box(0, 0, 500, 40), view: box(100, 100, 600, 400), tree: null, props: box(2000, 100, 200, 300), search: box(900, 5, 60, 30, { hiddenStyle: true }), help: [box(0, 0, 0, 0), box(950, 5, 30, 30)] }));
ok(JSON.stringify(M.stopsOnScreen()) === JSON.stringify(['tools', 'view', 'help']), 'missing, off-window, hidden and empty-size ones are skipped, the order is kept: ' + JSON.stringify(M.stopsOnScreen()));
ok(window.ccScreenTour.has() === true, 'has() is true while one stop is on screen');
window.ccScreenTour.set(mkStops({ tools: null, view: [] }));
ok(window.ccScreenTour.has() === false && window.ccScreenTour.open() === false, 'nothing on screen: it does not open');
window.ccScreenTour.set({ stops: [] });
ok(window.ccScreenTour.has() === false, 'an app with no stops gets no tour');
ok(window.ccScreenTour.state().open === false, 'closed by default (it never opens by itself)');

// the source: no model calls, no clicks on the page, closes on Esc, keys
const SRC = fs.readFileSync(path.join(A, 'scripts/screen-tour.js'), 'utf8');
ok(!/\.click\(\)|dispatchEvent\(new (Mouse|Pointer|Keyboard)|localStorage|sessionStorage|fetch\(|modelcraft|partcraft/.test(SRC.replace(/\/\*[\s\S]*?\*\//g, '')), 'it presses nothing, stores nothing, calls no app');
ok(/'Escape'/.test(SRC) && /ArrowRight/.test(SRC) && /ArrowLeft/.test(SRC), 'Esc closes; arrow keys step');
ok(/pointTo\(/.test(SRC) && /lessons-pointer\.js/.test(SRC), 'the lessons pointer is used (reduced motion is its own)');
ok(/place\(r\)/.test(SRC) && /hit\(/.test(SRC), 'the card is placed clear of its target');
ok(/min\(22rem,calc\(100vw - 1rem\)\)/.test(SRC), 'the card fits a phone width');
ok(!/z-index:2147483[0-9]{3}/.test(SRC.split('const CSS')[1].split('`;')[0]), 'the card sits under the pointer layer');

// the apps
const tr = (k, v) => k + (v ? JSON.stringify(v) : '');
const SIX = 'tools,view,tree,props,search,help';
const APPS = { partcraft: SIX, modelcraft: SIX, bimcraft: SIX, cadcraft: SIX, civilcraft: SIX, markupcraft: SIX, detailcraft: 'tools,view,tree,props,reports,search,help', takeoffcraft: 'tools,view,tree,props,qty,search,help' };
for (const [app, ids] of Object.entries(APPS)) {
  const dev = path.join(A, 'apps', app, 'dev');
  const { screenTour } = await import(pathToFileURL(path.join(dev, 'screen-tour-stops.js')).href);
  const t = screenTour(tr);
  ok(t.stops.map((s) => s.id).join() === ids, app + ': its stops in the order of a tour');
  ok(t.stops.every((s) => typeof s.find === 'function' && s.title && s.say), app + ': every stop has words and a finder');
  for (const loc of ['en', 'es-MX']) {
    const L = JSON.parse(fs.readFileSync(path.join(dev, 'lang', loc + '.json'), 'utf8'));
    const keys = ['menu', 'title', 'close', 'back', 'next', 'done', 'count', ...t.stops.flatMap((s) => [s.id + '.t', s.id + '.s'])].map((k) => 'tour.' + k);
    const miss = keys.filter((k) => !L[k]);
    ok(!miss.length, `${app} ${loc}: words present ${miss.join(',')}`);
  }
  const MOUNT = fs.readFileSync(path.join(dev, 'shell-mount.js'), 'utf8');
  ok(/ccScreenTour\?\.set\(screenTour\(tr?\)\)/.test(MOUNT), app + ': the shell mount gives the stops');
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
