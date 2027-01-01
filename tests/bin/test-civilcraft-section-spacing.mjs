#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-section-spacing.mjs — CC.H3: a spacing that asks for more than MAX_SECTIONS sections. DOM-free.
 *   node bin/test-civilcraft-section-spacing.mjs [--build dev] [--verbose]
 * The reported case: sample lines every 5 ft stopped after 2,000 sections without a word, so a road of 12,691 ft ended at 99+85 and a
 * straight one of 12,000 ft got one prism over its last 2,010 ft. Worked by hand with the sections test's road (flat ground at 100, road at
 * 105: every section is 218.04 sq ft of fill, so the volume is 218.04 x the length, whatever the spacing).
 * Checked: the ends, curve points and added stations stay; the smallest whole multiple of the typed spacing that fits is used over the whole
 * length (against a count of every multiple); what fits is station for station what it was; the typed spacing is not changed; the Sample lines
 * panel, the section view, the mass haul and both CSV files say so, and say nothing when the spacing fits.
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const VERBOSE = process.argv.includes('--verbose');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);

// ---- the page: only what the panel, the section view and the mass haul dialog ask of it
const pen = new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => ({ width: 10 })), set: (o, k, v) => { o[k] = v; return true; } });
class Box {
  constructor(tag) { this.tagName = tag.toUpperCase(); this.childNodes = []; this.attrs = {}; this.on = {}; this.dataset = {}; this.style = {}; this.className = ''; this.hidden = false; this.classList = { add() {}, toggle() {} }; this.clientWidth = 600; this.clientHeight = 200; }
  get parentElement() { return this; }
  get value() { return this.typed ?? this.attrs.value ?? ''; }   // an input starts with its value attribute
  set value(v) { this.typed = String(v); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  removeAttribute(k) { delete this.attrs[k]; }
  addEventListener(k, f) { (this.on[k] ||= []).push(f); }
  append(...list) { this.childNodes.push(...list.filter((c) => c !== null && c !== undefined)); }
  replaceChildren(...list) { this.childNodes = []; this.append(...list); }
  get children() { return this.childNodes.filter((c) => c instanceof Box); }
  all() { return this.children.flatMap((c) => [c, ...c.all()]); }
  get textContent() { return this.childNodes.map((c) => (c instanceof Box ? c.textContent : String(c))).join(''); }
  set textContent(v) { this.childNodes = [String(v)]; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 600, height: 200 }; }
  getContext() { return pen; }
  focus() {} showModal() {} close() {} remove() {}
}
globalThis.document = { createElement: (tag) => new Box(tag), createTextNode: (s) => String(s), documentElement: new Box('html'), activeElement: null };
globalThis.window = globalThis;
globalThis.getComputedStyle = () => ({ getPropertyValue: () => '' });
globalThis.ResizeObserver ??= class { observe() {} };

(await mod('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const SE = await mod('sections.js'), AL = await mod('alignment.js'), U = await mod('units.js');
const { Project } = await mod('project.js'), { el } = await mod('ui-util.js'), { createSections } = await mod('sections-ui.js'), { massHaulDialog } = await mod('masshaul-ui.js');

let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? '\n       got ' + JSON.stringify(x) : '')); } };
const near = (a, b, tol, m) => ok(Number.isFinite(a) && Math.abs(a - b) <= tol, `${m} (${a} vs ${b}, ±${tol})`);
const section = (s) => console.log('\n== ' + s);
const MAX = SE.MAX_SECTIONS, WORDS = '5 ft is too fine for this length: sections every 10 ft.';
/** The list with no limit: every whole multiple of `step`, the ends, the curve ends and the extra stations (what the app gave before whenever it fitted). */
const all = (al, step, extra = []) => {
  const st = new Set([al.start, al.end]);
  for (let k = Math.ceil(al.start / step - 1e-9); k * step < al.end - 1e-9; k++) st.add(Number((k * step).toFixed(6)));
  for (const k of al.keyStations()) if (k.sta > al.start && k.sta < al.end) st.add(k.sta);
  for (const s of extra) if (s >= al.start && s <= al.end) st.add(s);
  return [...st].sort((a, b) => a - b).filter((s, i, a) => !i || s - a[i - 1] > 1e-6);
};
const gap = (st) => st.reduce((m, s, i) => (i ? Math.max(m, s - st[i - 1]) : m), 0);

section('a road that is too long for its spacing');
{
  const al = AL.buildAlignment({ pis: [{ x: 0, y: 0 }, { x: 12000, y: 0 }] }), st = SE.sampleStations(al, { step: 5 });
  ok(st.length === 1201 && st.every((s, i) => s === i * 10), '12,000 ft every 5 ft: every 10 ft from 0+00 to 120+00', [st.length, st.slice(-3)]);
  const bend = AL.buildAlignment({ pis: [{ x: 0, y: 0 }, { x: 6400, y: 0, r: 250 }, { x: 6400, y: 6398.3 }] }), extra = [3333.25, 12345.67];
  const b = SE.sampleStations(bend, { step: 5, extra });
  ok(Math.abs(bend.length - 12691) < 1 && b[0] === bend.start && b.at(-1) === bend.end, 'a road of 12,691 ft has its last section at its end', [bend.length, b.at(-1)]);
  const key = bend.keyStations().map((k) => k.sta);
  ok(key.length === 4 && [...key, ...extra].every((s) => b.includes(s)), 'the curve ends and the added stations are kept');
  ok(gap(b) <= 10 + 1e-9 && b.filter((s) => !key.includes(s) && !extra.includes(s)).every((s) => s % 10 === 0), 'no two sections more than 10 ft apart, the others at whole multiples of 10', gap(b));
}

section('the smallest whole multiple that fits, and nothing else when the typed spacing fits');
{
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  let bad = null, fits = 0, coarse = 0;
  for (let i = 0; i < 240 && !bad; i++) {
    const step = [1, 2.5, 5, 0.1, 20, 16.404199475][i % 6], start = i % 4 === 1 ? -rnd() * 500 * step : i % 4 === 2 ? 1000 : 0;
    const end = start + step * (i % 2 ? 1500 + rnd() * 600 : 200 + rnd() * 20000), keys = Array.from({ length: Math.floor(rnd() * 60) }, () => start + rnd() * (end - start));
    const extra = Array.from({ length: Math.floor(rnd() * 300) }, () => (rnd() < 0.7 ? Number((Math.round((start + rnd() * (end - start)) / step) * step).toFixed(6)) : start + rnd() * (end - start)));
    const al = { ok: true, start, end, keyStations: () => keys.map((sta) => ({ sta })) };
    let m = 1;
    while (all(al, m * step, extra).length > MAX) m++;
    const want = all(al, m * step, extra), got = SE.sampleStations(al, { step, extra });
    if (m === 1) fits++; else coarse++;
    if (want.length !== got.length || want.some((s, j) => Math.abs(s - got[j]) > (m === 1 ? 0 : 2e-6))) bad = { i, step, start, end, m, want: want.length, got: got.length };
  }
  ok(!bad && fits > 60 && coarse > 60, `240 roads: ${fits} where the spacing fits keep their stations to the last digit, ${coarse} use the smallest multiple that fits`, bad);
  const line = (L) => AL.buildAlignment({ pis: [{ x: 0, y: 0 }, { x: L, y: 0 }] });
  ok(SE.sampleStations(line(9995), { step: 5 }).length === 2000 && gap(SE.sampleStations(line(9995), { step: 5 })) === 5, '9,995 ft every 5 ft is 2,000 sections: still every 5');
  ok(gap(SE.sampleStations(line(10000), { step: 5 })) === 10, '5 ft longer is one too many: every 10');
  ok(gap(SE.sampleStations(line(1e6), { step: 1 })) === 501 && SE.sampleStations(line(1e6), { step: 1 }).at(-1) === 1e6, 'a million feet every foot: every 501, to the end');
  const t0 = performance.now(), tiny = SE.sampleStations(line(5000), { step: 1e-7 });
  ok(tiny.at(-1) === 5000 && tiny.length > 1900 && tiny.length <= MAX && performance.now() - t0 < 5000, 'a spacing of 0.0000001 ft is answered at once, to the end', tiny.length);
}

section('more curve points and added stations than the limit');
{
  const road = (n, L = 50000) => ({ ok: true, start: 0, end: L, keyStations: () => Array.from({ length: n }, (_, i) => ({ sta: ((i + 0.5) * L) / n })) });
  const many = SE.sampleSpacing(road(2500), { step: 5, extra: [777] });
  ok(many.stations.length === 2503 && many.stations.at(-1) === 50000 && many.stations.includes(777), 'all 2,500 curve points, the added station and both ends are kept', many.stations.length);
  ok(SE.spacingNote(many, 'ft') === 'The ends, the curve points and the added stations are already 2503 sections, so none are added every 5 ft.', 'and it says that no others are cut', SE.spacingNote(many, 'ft'));
  const few = SE.sampleSpacing(road(1990), { step: 5 });
  ok(few.stations.length <= MAX && few.stations.length > 1992 && few.stations.at(-1) === 50000 && few.spacing.every % 5 === 0, '1,990 curve points leave room for a few', [few.stations.length, few.spacing]);
}

section('the volume, the files and the words');
{
  const p = new Project(), pts = [], L = 12000, AREA = 218.04;
  let n = 1;
  for (let x = -200; x <= L + 200; x += 100) for (const y of [-150, 0, 150]) pts.push({ n: String(n++), x, y, z: 100, d: 'G' });
  p.setPoints(pts, 'flat');
  p.change('road', (s) => s.alignments.push({ id: 'a1', name: 'Road', start: 0, pis: [{ x: 0, y: 0, r: 0 }, { x: L, y: 0, r: 0 }], pvis: [{ sta: 0, z: 105, L: 0 }, { sta: L, z: 105, L: 0 }], corridor: { on: true, lane: 12, laneSlope: 0.02, shoulder: 4, shoulderSlope: 0.04, cut: 2, fill: 3, step: 100 }, sampling: SE.cleanSampling({ step: 5, left: 60, right: 60 }) }));
  const road = () => p.state.alignments[0], set = p.sections(road());
  near(set.totals.fill, AREA * L, 1, 'the fill of the whole road'); ok(Math.max(...set.rows.map((r, i) => (i ? r.sta - set.rows[i - 1].sta : 0))) === 10, 'in prisms of 10 ft, none over the rest of the road');
  ok(road().sampling.step === 5, 'the typed spacing is still 5');
  const station = (s) => U.formatStation(s, 'ft'), csv = SE.sectionsCsv(set, { units: 'ft', station }).split('\r\n');
  ok(csv[1201].startsWith('120+00.00,') && csv[1202] === '' && csv[1203] === WORDS && csv[1204] === '' && csv.length === 1205, 'the CSV: 1,201 rows, an empty line, the words', csv.slice(-4));

  const nodes = {}, said = [], files = [], root = { querySelector: (s) => (nodes[s] ||= new Box('div')), append: (d) => { root.dialog = d; } };
  const ui = createSections({ root, el, project: () => p, units: () => 'ft', say: (m) => said.push(m), download: (text) => files.push(text), fileStem: () => 'Site', numInput: () => el('input'), row: (k, v) => [el('span', {}, k), v] });
  const panel = () => ui.props(road()), note = () => panel().find((x) => 'data-sec-coarser' in x.attrs)?.textContent ?? null, read = nodes['[data-sec-read]'];
  ui.render();
  ok(note() === WORDS, 'the Sample lines panel says so', note());
  ok(read.textContent === `Cut 0.0 cu yd, fill ${U.grouped((AREA * L) / 27, 1)} cu yd (end areas). ${WORDS}` && read.title === read.textContent, 'the section view says so', read.textContent);
  nodes['[data-sec-csv]'].on.click[0]();
  ok(files[0].includes(WORDS) && said.at(-1) === 'Saved the areas and volumes of 1201 sections as CSV. ' + WORDS, 'saving the CSV says so', said.at(-1));
  ok(ui.spacing(road()) === WORDS, 'the line in the alignment’s Properties gets the same words');
  const haul = (s) => { files.length = 0; massHaulDialog({ root, el, units: () => 'ft', download: (text) => files.push(text), fileStem: () => 'Site', say: () => {} }, road(), s); const d = root.dialog.all(); d.find((x) => 'data-mh-csv' in x.attrs).onclick(); return [d.find((x) => 'data-mh-coarser' in x.attrs)?.textContent ?? null, files[0]?.trimEnd().split('\r\n') ?? []]; };
  const h = haul(set);
  ok(h[0] === WORDS && /^\uFEFF?Station,Mass ordinate/.test(h[1][0]) && h[1].at(-2) === '' && h[1].at(-1) === WORDS, 'the mass haul and its CSV say so', [h[0], h[1][0], h[1].slice(-2)]);

  p.change('spacing', (s) => { s.alignments[0].sampling.step = 50; });
  ui.render();
  const s50 = p.sections(road()), plain = haul(s50);
  ok(s50.sections.length === 241 && s50.spacing === null && note() === null && !read.textContent.includes('too fine') && read.title === '' && plain[0] === null && plain[1].at(-1).startsWith('Left over'), 'every 50 ft fits: 241 sections and no such words anywhere', [plain[0], plain[1].slice(-2)]);
  ok(SE.sectionsCsv(s50, { units: 'ft', station }).split('\r\n').length === 243, 'and the CSV is the heading and 241 rows');
  p.change('shorter', (s) => { s.alignments[0].sampling.step = 5; s.alignments[0].pis[1].x = 8000; });
  ok(p.sections(road()).sections.length === 1601 && note() === null, 'a shorter road uses the typed 5 ft again: 1,601 sections');
  ok(SE.spacingNote({ spacing: { step: 0.25, every: 0.75, n: 1900 } }, 'm') === '0.25 m is too fine for this length: sections every 0.75 m.', 'in a project in meters');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
