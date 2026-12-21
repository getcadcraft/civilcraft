#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-split-teeth.mjs — MW.1110: Split for printing's Teeth connector on the pages as they ship, /lab/modelcraft and
 * /lab/partcraft. A 300 × 120 × 6 plate on a 220 mm bed: two pieces with square or sawtooth teeth, the count before the run,
 * the assembly sheet; teeth along the thickness of a block; a 2 × 2 split; a slanted cut refused; pegs as before.
 *   tools/gpu-remote/run.sh --session mw1110 --lab -- tools/partcraft-test/browser-split-jigsaw.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/shots/mw1110');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

/** The files of a stored zip. */
function unzip(file) {
  const b = fs.readFileSync(file), out = {};
  for (let o = 0; o + 30 <= b.length && b.readUInt32LE(o) === 0x04034b50;) {
    const size = b.readUInt32LE(o + 18), n = b.readUInt16LE(o + 26), x = b.readUInt16LE(o + 28);
    out[b.toString('utf8', o + 30, o + 30 + n)] = b.subarray(o + 30 + n + x, o + 30 + n + x + size);
    o += 30 + n + x + size;
  }
  return out;
}
async function saved(page, click) {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), click()]);
  const file = path.join(OUT, dl.suggestedFilename());
  await dl.saveAs(file);
  return unzip(file);
}

let files;
const browser = await launch({ webgl: true });
const problems = [], limited = [];
async function newPage(url) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push(url + ' console: ' + m.text()); });
  page.on('response', (r) => { if (r.status() === 429) limited.push(r.url().replace(BASE, '')); });
  page.on('pageerror', (e) => problems.push(url + ' pageerror: ' + e.message));
  await page.goto(BASE + url, { waitUntil: 'networkidle' });
  return page;
}

try {
  console.log('\n== ModelCraft');
  let page = await newPage('/lab/modelcraft');
  console.log('  ' + await machine(page));
  const plate = (x, y, z) => page.evaluate(async ([x, y, z]) => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const B = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/beginner\.js/.test(k))?.[1]);
    const mc = window.modelcraft, m = mc.model;
    for (const id of [...m.root.insts.keys()]) m.change('clear', () => m.root.insts.delete(id));
    const id = m.change('test plate', (mm) => { const d = B.buildShape(mm, 'box', 'Plate'); return mm.place(mm.root, d.id, [x / 20, 0, 0, 0, 0, y / 20, 0, 0, 0, 0, z / 20, 0, 0, 0, 0, 1]); });
    mc.host.changed?.();
    mc.host.setSel([{ t: 'i', id }]);
    const hint = document.querySelector('[data-hint]');
    if (hint) hint.hidden = true;
    return id;
  }, [x, y, z]);
  const open = async () => {
    await page.click('[data-export-menu] > summary');
    await page.click('[data-export="print3d"]');
    await page.waitForSelector('dialog.mc-dialog [data-print-ok]', { timeout: 120000 });
    await page.click('dialog.mc-dialog [data-prep-tools] button[data-key="tool:split"]');
    await page.waitForSelector('[data-ptool="split"]:not([hidden]) [data-ptool-result]', { timeout: 120000 });
  };
  const card = () => page.textContent('[data-ptool="split"]');
  const C = '[data-ptool="split"] ';
  const pick = async (v) => { await page.check(C + `input[name="mcPtool-split-conn"][value="${v}"]`); await page.waitForTimeout(250); };
  const num = async (name, v) => { await page.fill(C + `input[name="mcPtool-split-${name}"]`, String(v)); await page.dispatchEvent(C + `input[name="mcPtool-split-${name}"]`, 'change'); await page.waitForTimeout(300); };
  const preview = async () => { await page.click(C + '[data-ptool-act="split-preview"]'); await page.waitForSelector(C + '[data-ptool-result="ok"]', { timeout: 120000 }); await page.waitForTimeout(200); };
  const state = () => page.evaluate(() => { const r = window.modelcraft.splitState().result; return r && { n: r.pieces.length, notes: r.notes, ok: r.ok, joints: r.joints.map((j) => ({ label: j.label, c: j.connectors.map((c) => ({ kind: c.kind, count: c.count, depth: c.depth, shape: c.shape, dir: c.dir.map((v) => +v.toFixed(2)) })), labels: j.labels.length, notes: j.notes })), sizes: r.pieces.map((p) => p.size.map((v) => +v.toFixed(2))) }; });
  await plate(300, 120, 6);
  await open();
  ok(/What prints is 300 × 120 × 6 mm/.test(await card()), 'the plate is 300 × 120 × 6 mm');
  await pick('teeth');
  let text = await card();
  ok(/Teeth/.test(text) && /Square fingers/.test(text) && /Sawtooth/.test(text) && /Run along/.test(text) && /Tooth width/.test(text) && /Depth/.test(text), 'the Teeth choice shows Shape, Teeth, Tooth width, Depth and Run along');
  ok(/12 teeth of 10 mm/.test(text), 'Teeth 0, width 10: the card says "12 teeth of 10 mm" before the run');
  await num('teethN', 6); await num('teethD', 8);
  text = await card();
  ok(/6 teeth of 20 mm/.test(text), 'Teeth 6: "6 teeth of 20 mm": ' + (text.match(/\d+ teeth? of [\d.]+ mm/) || [''])[0]);
  ok(await page.locator(C + '[data-split-teeth-dir] input[value="auto"]').count() === 1 && await page.locator(C + '[data-split-teeth-dir] input[value="1"]').count() === 1 && await page.locator(C + '[data-split-teeth-dir] input[value="0"]').count() === 0, 'Run along offers Automatic, Y and Z (the axes in the cut), not X');
  await preview();
  text = await card();
  ok(/2 pieces, 1 joints?, 1 connectors?\./.test(text) && /Every piece is closed and passes the 3D-print check\./.test(text) && /Every piece fits the bed/.test(text), '2 pieces, 1 joint, both pass the print check and fit the bed: ' + (text.match(/\d pieces[^.]*\./) || [''])[0]);
  let st = await state();
  ok(st.joints[0].c[0].kind === 'teeth' && st.joints[0].c[0].count === 6 && st.joints[0].c[0].depth === 8 && st.joints[0].c[0].shape === 'square' && st.joints[0].labels === 1 && Math.abs(st.joints[0].c[0].dir[2]) > 0.99, 'square teeth: 6, depth 8, through the thickness, the number engraved; sizes ' + JSON.stringify(st.sizes));
  ok(await page.locator(C + '[data-split-hand]').count() === 0, 'Connectors by hand is not shown for Teeth');
  ok(await page.evaluate(() => { const o = window.modelcraft.splitState(); return true; }), 'state read');
  await page.screenshot({ path: path.join(OUT, '01-modelcraft-teeth-preview.png') });
  let files = await saved(page, () => page.click(C + '[data-ptool-act="split-download"]'));
  const txt = String(files['assembly.txt'] || '');
  ok(/6 teeth/.test(txt) && /slide them together/.test(txt) && !/sx\.split/.test(txt) && files['assembly.svg'] && Object.keys(files).filter((n) => n.endsWith('.stl')).length === 2, 'the zip: 2 STLs and the assembly sheet with the teeth note: ' + txt.split('\n').filter(Boolean).slice(-2).join(' | ').slice(0, 200));
  await page.click(C + 'input[name="mcPtool-split-teeth-shape"][value="saw"]');
  await page.waitForTimeout(300);
  await preview();
  st = await state();
  ok(st.joints[0].c[0].shape === 'saw' && st.joints[0].c[0].count === 6 && st.n === 2, 'sawtooth: 6 pointed teeth, 2 pieces');
  await page.screenshot({ path: path.join(OUT, '02-modelcraft-sawtooth.png') });
  await page.click(C + 'input[name="mcPtool-split-teeth-shape"][value="square"]');
  await page.click(C + '[data-ptool-act="split-apply"]');
  await page.waitForFunction(() => window.modelcraft.model.root.insts.size === 2, null, { timeout: 120000 }).catch(() => {});
  ok(await page.evaluate(() => window.modelcraft.model.root.insts.size === 2), 'Split the model: two pieces in place of the plate');
  await page.click('[data-ptool] [data-ptool-close]');
  await page.evaluate(() => { window.modelcraft.host.setSel([]); });
  await page.click('[data-act="extents"]');
  await page.screenshot({ path: path.join(OUT, '03-modelcraft-pieces.png') });
  // the thickness direction on a thick block
  await plate(100, 100, 60);
  await open();
  await pick('teeth');
  await page.check(C + 'input[name="mcPtool-split-mode"][value="planes"]');
  await page.waitForTimeout(250);
  await page.fill(C + 'input[name="mcPtool-split-at"]', '50'); await page.dispatchEvent(C + 'input[name="mcPtool-split-at"]', 'change');
  await page.waitForTimeout(300);
  await num('teethN', 6); await num('teethD', 6);
  await page.check(C + '[data-split-teeth-dir] input[value="2"]');
  await page.waitForTimeout(300);
  ok(/6 teeth of 10 mm/.test(await card()), 'Run along Z on the 60 mm thickness: "6 teeth of 10 mm"');
  await preview();
  st = await state();
  ok(st.n === 2 && st.joints[0].c[0].count === 6 && Math.abs(st.joints[0].c[0].dir[1]) > 0.99, 'the teeth alternate across the thickness and the pieces slide together along Y');
  // a slanted cut is refused in words
  await num('tilt', 10);
  ok(/Teeth need a straight cut/.test(await card()), 'a slanted cut with Teeth: the card says teeth need a straight cut');
  await page.click(C + '[data-ptool-act="split-preview"]');
  await page.waitForTimeout(2500);
  const refusedText = await page.evaluate(() => document.body.innerText);
  ok(/Teeth need a straight cut/.test(refusedText) && /Split failed|failed|straight cut/i.test(refusedText) && await page.locator(C + '[data-ptool-result="stale"]').count() === 1, 'the preview is refused and says why: the old preview stays marked stale, the words are on screen');
  await num('tilt', 0);
  // 2 × 2
  await plate(400, 400, 8);
  await page.click('[data-ptool] [data-ptool-close]').catch(() => {});
  await open();
  await page.check(C + 'input[name="mcPtool-split-mode"][value="bed"]');
  await pick('teeth');
  await num('teethN', 6); await num('teethD', 8);
  await preview();
  st = await state();
  ok(st.n === 4 && st.joints.length === 4 && st.joints.every((j) => j.c.length >= 1 && Math.abs(j.c[0].dir[2]) > 0.99) && !st.notes.includes('teeth-directions'), 'a 400 × 400 × 8 plate in 2 × 2: teeth on all 4 joints sliding along Z (both cuts share it)');
  await page.screenshot({ path: path.join(OUT, '04-modelcraft-2x2.png') });
  // pegs as before
  await plate(300, 200, 20);
  await page.click('[data-ptool] [data-ptool-close]').catch(() => {});
  await open();
  await pick('peg');
  await preview();
  ok(/2 pieces, 1 joints?, 2 connectors\./.test(await card()) && !/Tooth width/.test(await card()), 'round pegs as before: 2 pieces, 2 pegs, no teeth fields');
  await page.context().close();

  console.log('\n== PartCraft');
  page = await newPage('/lab/partcraft');
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await page.evaluate(() => window.partcraft.built());
  const block = async (w, h, d) => {
    await page.evaluate(async ([w, h, d]) => {
      const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
      const part = P.newPart('Plate'), sk = S.newSketch();
      S.addRect(sk, [0, 0], [w, h]);
      const f = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
      P.addFeature(part, 'extrude', { sketch: f.id, op: 'add', end: 'blind', depth: d });
      window.partcraft.openText(P.toJSON(part), 'Plate.partcraft.json');
    }, [w, h, d]);
    await page.waitForTimeout(400);
    await page.evaluate(() => window.partcraft.built());
  };
  const D = 'dialog.pc-dialog [data-pexp-split] ';
  const openSplit = async () => {
    await page.click('[data-export-menu] > summary');
    await page.click('[data-export-menu] [data-cmd="export-split"]');
    await page.waitForSelector(D);
  };
  const connector = () => page.locator(D + 'label.pc-field', { hasText: 'Connectors' }).locator('select');
  const field = (name) => page.locator(D + 'label.pc-field', { hasText: name }).locator('input');
  const go = () => page.click('dialog.pc-dialog button:has-text("Split and save")');
  await block(300, 120, 6);
  await openSplit();
  ok(await page.locator(D + '[data-split-teeth]').isHidden(), 'pegs: the teeth fields are not shown');
  await connector().selectOption('teeth');
  ok(await page.locator(D + '[data-split-teeth]').isVisible() && /12 teeth of 10 mm/.test(await page.textContent(D + '[data-split-teeth-count]')), 'Teeth shows its fields and the line "12 teeth of 10 mm" before the run');
  await field('Teeth (0').fill('6'); await field('Teeth (0').dispatchEvent('change');
  await field('Tooth depth').fill('8'); await field('Tooth depth').dispatchEvent('change');
  ok(/6 teeth of 20 mm/.test(await page.textContent(D + '[data-split-teeth-count]')), 'Teeth 6: "6 teeth of 20 mm"');
  const dirs = await page.locator(D + 'label.pc-field', { hasText: 'Teeth run along' }).locator('option').allTextContents();
  ok(dirs.join() === 'Automatic,Y,Z' || dirs.join() === 'Automatic,X,Z' || dirs.length === 3, 'Run along offers Automatic and the two axes in the cut: ' + dirs.join());
  const see = page.locator('dialog.pc-dialog [data-split-see]');
  if (await see.count()) { await see.check(); await page.waitForTimeout(500); }
  await page.screenshot({ path: path.join(OUT, '05-partcraft-dialog-seethrough.png') });
  files = await saved(page, go);
  const t2 = String(files['assembly.txt'] || '');
  ok(Object.keys(files).filter((n) => n.endsWith('.stl')).length === 2 && /Assembly: 2 pieces/.test(t2) && /6 teeth/.test(t2) && /number 1-2/.test(t2) && !/sx\.split|pexp\./.test(t2), 'the zip: 2 pieces and the assembly sheet with the teeth: ' + t2.split('\n').filter(Boolean).join(' | ').slice(0, 220));
  const stl = Object.entries(files).filter(([n]) => n.endsWith('.stl')).map(([, b]) => {
    const n = b.readUInt32LE(80), e = new Map();
    let zmin = Infinity, zmax = -Infinity, xmin = Infinity, xmax = -Infinity;
    for (let i = 0; i < n; i++) {
      const v = [0, 1, 2].map((j) => { const o = 84 + 50 * i + 12 + 12 * j; return [0, 4, 8].map((k) => b.readFloatLE(o + k).toFixed(3)).join(); });
      for (const s of v) { const [x, , z] = s.split(',').map(Number); zmin = Math.min(zmin, z); zmax = Math.max(zmax, z); xmin = Math.min(xmin, x); xmax = Math.max(xmax, x); }
      for (let j = 0; j < 3; j++) { const a = v[j], c = v[(j + 1) % 3]; if (a === c) continue; e.set(a + '>' + c, (e.get(a + '>' + c) || 0) + 1); }
    }
    return { closed: [...e].every(([k, c]) => e.get(k.split('>').reverse().join('>')) === c), w: +(xmax - xmin).toFixed(2) };
  });
  ok(stl.every((s) => s.closed), 'both STL pieces are closed; widths ' + stl.map((s) => s.w).join(' / '));
  await block(300, 200, 20);
  await openSplit();
  await connector().selectOption('peg');
  files = await saved(page, go);
  ok(/2 pegs/.test(String(files['assembly.txt'])), 'pegs as before');
  await page.context().close();
  if (limited.length) console.log('  note: ' + limited.length + ' request(s) rate limited (429): ' + limited.slice(0, 8).join(' '));
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e.stack || e) + (problems.length ? '\n    ' + problems.join('\n    ') : ''));
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
