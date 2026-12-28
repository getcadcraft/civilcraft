#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-class-link.mjs: the class link's rules in Node (MW.1350): which address opens a class window, the address handed
 * out, what counts as a link that leaves the app, and that the registry holds the style.
 *   node tools/modelcraft-test/test-class-link.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/modelcraft/dev');
const C = await import(path.join(APP, 'class-link.js'));
const R = await import(path.join(APP, 'input-modelcraft.js'));

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };

ok(C.readClass('?class=beginner') === 'beginner', 'reads beginner');
ok(C.readClass('?spike=a&class=beginner') === 'beginner', 'beside another switch');
for (const s of ['', '?class=', '?class=xyz', '?class=Beginner', '?class=modeler', '?class=__proto__', '?classes=beginner', null, undefined]) ok(C.readClass(s) === null, 'ignored: ' + s);
ok(C.CLASS_STYLES.every((id) => R.STYLE_ORDER.includes(id) && R.STYLES[id].builtin), 'every class style is a built-in style of the app');

const base = 'https://example.test/lab/modelcraft';
ok(C.classUrl(base) === base + '?class=beginner', 'address');
ok(C.classUrl(base + '?handoff=abc&workspace=docked#x') === base + '?class=beginner', 'other switches and the fragment are left out');
ok(C.classUrl('https://u:p@example.test/m') === 'https://example.test/m?class=beginner', 'no sign-in in the address');
ok(C.readClass(new URL(C.classUrl(base)).search) === 'beginner', 'the handed-out address reads back');

const away = (h, t) => C.isAwayLink(h, t, base + '?class=beginner');
ok(away('https://other.example/x'), 'another site');
ok(away('/suggest', '_blank'), 'a new tab');
ok(away('/'), 'the front page');
ok(away('/whats-new') && away('/news/x'), 'news');
ok(away('mailto:a@b.c'), 'mail');
for (const [h, t] of [['#', null], ['#topic', '_blank'], ['', null], [null, null], ['blob:https://example.test/1', null], ['data:text/plain,1', null], ['/lab/modelcraft#a', null], ['/lab/modelcraft/0.16', null]]) ok(!away(h, t), 'stays: ' + h);

const blocks = (u, t) => C.blocksOpen(u, t, base);
ok(!blocks('', 'popup') && !blocks(undefined) && !blocks('about:blank', 'x'), "the app's own pop-out windows open");
ok(blocks('/lab/bimcraft?handoff=1', '_blank') && blocks('https://other.example/') && blocks('/beta-report', '_blank'), 'no new tab, no other site');
ok(!blocks('popout.html', 'cc-pop-1'), 'a named window of the same site opens');

const held = (search) => { globalThis.location = { search, href: base + search }; return R.hooks({ t: (k) => k }); };
globalThis.fetch = () => Promise.resolve({ ok: false });
const h = held('?class=beginner');
ok(h.hold?.style === 'beginner' && h.hold.note === 'mc.class.held' && h.classLink === null, 'held in a class window, no copy button');
const n = held('?class=xyz');
ok(n.hold === null && n.classLink.url() === base + '?class=beginner', 'an unknown value: the app as usual');

console.log(`test-class-link: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
