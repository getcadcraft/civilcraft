#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-lessons-more.mjs — PartCraft's lessons (0.14 MW.223): lessons-data.js over the shell's engine (assets/js/lessons.js). DOM-free.
 *   node tools/partcraft-test/test-lessons-more.mjs
 */
import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(REPO, 'public_html/assets/apps/partcraft/dev');
const imp = (f) => import(pathToFileURL(f).href);
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + d + ')' : '')); } };

const { createLessons } = await imp(path.join(REPO, 'public_html/assets/scripts/lessons.js'));
const D = await imp(path.join(APP, 'lessons-data.js'));
const P = await imp(path.join(APP, 'part.js'));
const en = JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8'));
const missing = [];
const tr = (k) => { if (!(k in en)) missing.push(k); return en[k] || k; };

let part = { features: [] }, regen = null, pick = null, multi = [];
const pc = { part: () => part, regen: () => regen, pick: () => pick, multi: () => multi };
const { lessons, probes } = D.partLessons(tr, pc);

ok(lessons.map((l) => l.id).join() === 'partcraft.first-part,partcraft.add-a-hole,partcraft.round-edges,partcraft.ready-to-print', 'four lessons, the first one first', lessons.map((l) => l.id).join());
ok(!missing.length, 'every word is in en.json', missing.join());
ok(lessons.slice(1).every((l) => l.steps.length >= 4 && l.steps.length <= 6 && l.level === 'beginner' && l.badge.title), 'new lessons have 4 to 6 steps, a level and a badge');
ok(lessons.every((l) => l.steps.every((s) => s.hints.length && (s.done.event || probes[s.done.probe]))), 'every step has a hint and a way to tick');

ok(Object.values(probes).every((f) => f() === false), 'an empty part: every probe is false');
for (const [name, bad] of [['no part', null], ['half-built', { features: [null, { type: 'sketch' }, { type: 'hole' }, { type: 'fillet' }] }]]) {
  part = bad; let threw = false, out = null;
  try { out = Object.fromEntries(Object.entries(probes).map(([k, f]) => [k, f()])); } catch { threw = true; }
  ok(!threw && !out['pc-body'] && !out['pc-fillet'], name + ': no probe throws', JSON.stringify(out));
}

// the numbers the "set your own size" steps compare with are the part's real starting values
{
  const p = P.newPart('t');
  const h = P.addFeature(p, 'hole', { sketch: null }), f = P.addFeature(p, 'fillet', {});
  ok(h.d === D.HOLE_D && f.r === D.FILLET_R && h.through === true, 'starting hole diameter and fillet radius match part.js', `${h.d} ${f.r}`);
}

const engine = () => { const L = createLessons({ app: 'partcraft' }); for (const l of lessons) L.register(l); for (const [k, f] of Object.entries(probes)) L.probe(k, f); return L; };
const look = (L) => { for (let i = 0; i < 8 && L.emit('model', {}); i++); };
const at = (L) => L.current()?.step || null;

part = { features: [] }; regen = null;
{
  const L = engine(); L.start('partcraft.add-a-hole');
  ok(at(L) === 'face', 'Add a hole starts at the face');
  regen = { stats: { volume: 8000 } }; pick = { kind: 'face', flat: true }; look(L);
  ok(at(L) === 'hole', 'a picked flat face ticks step 1', at(L));
  pick = null; part = { features: [{ type: 'hole', d: 6, through: true }] }; look(L);
  ok(at(L) === 'size', 'a hole through ticks Hole and Through all', at(L));
  part.features[0].d = 8; look(L);
  ok(!L.current() && L.badges().some((b) => b.id === 'lesson:partcraft.add-a-hole'), 'a new diameter finishes the lesson with its badge');
}
{
  part = { features: [{ type: 'hole', d: 9, through: false }] };
  const L = engine(); L.start('partcraft.add-a-hole'); look(L);
  ok(at(L) === 'through', 'a blind hole waits at Through all', at(L));
  part = { features: [{ type: 'hole', d: 9, through: true, suppressed: true }] };
  ok(probes['pc-holed']() === false, 'a suppressed hole does not count');
}
{
  part = { features: [] }; regen = { stats: { volume: 8000 } };
  const L = engine(); L.start('partcraft.round-edges');
  ok(at(L) === 'edge', 'a solid already there ticks the first step', at(L));
  multi = [{ kind: 'edge' }]; look(L); multi = [];
  ok(at(L) === 'fillet', 'a picked edge', at(L));
  part = { features: [{ type: 'fillet', edges: [], r: 2 }] }; look(L);
  ok(at(L) === 'fillet', 'a fillet with no edges yet does not tick', at(L));
  part.features[0].edges = [1]; look(L); ok(at(L) === 'radius', 'a fillet', at(L));
  part.features[0].r = 3; look(L); ok(at(L) === 'chamfer', 'its radius', at(L));
  part.features.push({ type: 'chamfer', edges: [2], d: 1 }); look(L);
  ok(!L.current(), 'a chamfer finishes it');
  L.restart('partcraft.round-edges'); look(L);
  ok(!L.current(), 'started on a part that has it all, every step ticks');
}
{
  const L = engine(); L.start('partcraft.ready-to-print');
  ok(at(L) === 'check', 'ready to print: waits for the check', at(L));
  L.emit('print.export'); ok(at(L) === 'check', 'an export before the check does not tick it');
  L.emit('print.check'); ok(at(L) === 'read', 'check ran');
  L.emit('print.read'); ok(at(L) === 'export', 'window closed');
  L.emit('print.export'); ok(!L.current(), 'export finishes it');
}

// the page sends the three print events where they happen
const src = (f) => fs.readFileSync(path.join(APP, f), 'utf8');
ok(['print.check', 'print.read', 'print.export'].every((e) => src('drawing-export-ui.js').includes(`emit('${e}')`)) && src('asm-ui.js').includes("emit('print.export')"), 'the check, its window and the STL / 3MF saves send the events');

// MW.223 catch-up: the next button pointed out. Every point is a real lesson step with selectors; the app finds the button and pulses it
{
  const stepKeys = new Set(lessons.flatMap((l) => l.steps.map((s) => l.id + '/' + s.id)));
  const keys = Object.keys(D.LESSON_POINTS);
  ok(keys.length > 0 && keys.every((k) => stepKeys.has(k)), 'every pointed step is a step of a lesson', keys.filter((k) => !stepKeys.has(k)).join());
  ok(keys.every((k) => Array.isArray(D.LESSON_POINTS[k]) && D.LESSON_POINTS[k].length && D.LESSON_POINTS[k].every((s) => typeof s === 'string' && s.length)), 'each has one or more selectors');
  ok(Object.isFrozen(D.LESSON_POINTS), 'the table is frozen');
  const sm = fs.readFileSync(path.join(APP, 'shell-mount.js'), 'utf8'), css = fs.readFileSync(path.join(APP, 'partcraft.css'), 'utf8');
  ok(/export function pointAtStep/.test(sm) && sm.includes("'[data-k=\"hint\"]'") && sm.includes('cc-lesson-point') && /lessonPointer\(\);/.test(sm), 'shell-mount.js points on the Hint button');
  ok(css.includes('.cc-lesson-point'), 'the app css has the pulse');
  // the engine is untouched: no hint hook was added
  const eng = fs.readFileSync(path.join(REPO, 'public_html/assets/scripts/app-lessons.js'), 'utf8');
  ok(!/cc-lesson-point/.test(eng), 'the shared panel was not edited');
}

// MW.780 "Show me": every step has a button or a view rule, and the words it says are there
{
  const keys = lessons.flatMap((l) => l.steps.map((x) => l.id + '/' + x.id));
  ok(keys.every((k) => D.LESSON_POINTS[k] || D.LESSON_SHOW[k]), 'Show me: every step has a target or a view rule', keys.filter((k) => !D.LESSON_POINTS[k] && !D.LESSON_SHOW[k]).join());
  ok(Object.keys(D.LESSON_SHOW).every((k) => keys.includes(k)), 'every Show me rule is a step of a lesson');
  ok(Object.values(D.LESSON_SHOW).every((r) => r.view === 'face' || r.view === 'edge' || (r.feature && en[r.label]) || r.buttons?.length), 'each rule is a button, a view place or a field that exists');
  const show = src('lessons-show.js');
  const words = [...show.matchAll(/'(pc\.lesson\.show\.[a-z]+)'/g)].map((m) => m[1]).concat(['pc.lesson.show.face', 'pc.lesson.show.edge']);
  ok(words.every((k) => en[k]), 'the words Show me says are in en.json', words.filter((k) => !en[k]).join());
  ok(!/\.click\(\)|dispatchEvent|\.commit\(/.test(show), 'the targets never click or change the part');
  ok(src('shell-mount.js').includes('setShowMe?.(partShowMe(tr))'), 'the app gives the panel its targets');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
