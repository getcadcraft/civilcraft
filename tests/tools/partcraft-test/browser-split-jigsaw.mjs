#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-split-jigsaw.mjs — MW.676: Split for printing's jigsaw connector on the pages as they ship, /lab/modelcraft and
 * /lab/partcraft. A 300 × 200 × 10 plate on a 220 mm bed: two pieces with tabs, the print check, numbers, the assembly
 * sheet; a 12 mm strip: no tab, said; an old connector (pegs) as before.
 *   tools/gpu-remote/run.sh --session mw676 --lab -- tools/partcraft-test/browser-split-jigsaw.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/shots/mw676');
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
  // a box group, 20 mm, scaled to x × y × z mm, selected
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
  const preview = async () => { await page.click(C + '[data-ptool-act="split-preview"]'); await page.waitForSelector(C + '[data-ptool-result="ok"]', { timeout: 120000 }); await page.waitForTimeout(200); };
  await plate(300, 200, 10);
  await open();
  ok(/What prints is 300 × 200 × 10 mm/.test(await card()), 'the plate is 300 × 200 × 10 mm');
  await pick('jigsaw');
  let text = await card();
  const values = await page.$$eval(C + 'input[type="number"]', (i) => i.map((x) => x.value));
  ok(/Jigsaw tabs/.test(text) && /Head diameter/.test(text) && /Neck width/.test(text) && /Tab length/.test(text) && /Tabs per joint/.test(text) && ['8', '4.4', '12.4', '0', '2', '0.2'].every((v) => values.includes(v)), 'the Jigsaw tabs choice shows its sizes and the 0.2 clearance: ' + values.join(' '));
  await preview();
  text = await card();
  ok(/2 pieces, 1 joints?, 2 connectors\./.test(text) && /Every piece is closed and passes the 3D-print check\./.test(text) && /Every piece fits the bed/.test(text), '2 pieces, 1 joint, 2 tabs, both pass the print check and fit');
  const st = await page.evaluate(() => { const r = window.modelcraft.splitState().result; return { kinds: r.joints[0].connectors.map((c) => c.kind), labels: r.joints[0].labels.length, sizes: r.pieces.map((p) => p.size.map((v) => +v.toFixed(2))) }; });
  ok(st.kinds.join() === 'jigsaw,jigsaw' && st.labels === 1, 'two jigsaw tabs and the number "1-2" engraved; sizes ' + JSON.stringify(st.sizes));
  await page.screenshot({ path: path.join(OUT, '01-modelcraft-preview.png') });
  let files = await saved(page, () => page.click(C + '[data-ptool-act="split-download"]'));
  const txt = String(files['assembly.txt'] || '');
  ok(/2 jigsaw tabs/.test(txt) && /number 1-2 on both faces/.test(txt) && /slide each jigsaw tab/.test(txt) && !/sx\.split/.test(txt) && files['assembly.svg'] && files['assembly.png'] && Object.keys(files).filter((n) => n.endsWith('.stl')).length === 2, 'the zip: 2 STLs and the assembly sheet, which lists the tabs');
  await page.click(C + '[data-ptool-act="split-apply"]');
  await page.waitForFunction(() => window.modelcraft.model.root.insts.size === 2, null, { timeout: 120000 }).catch(() => {});
  ok(await page.evaluate(() => window.modelcraft.model.root.insts.size === 2), 'Split the model: two pieces in place of the plate');
  await page.click('[data-ptool] [data-ptool-close]');
  // pull the pieces a little apart, seen from above
  await page.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([]); });
  await page.click('[data-act="extents"]');
  await page.screenshot({ path: path.join(OUT, '02-modelcraft-pieces.png') });
  await plate(300, 12, 10);
  await open();
  await pick('jigsaw');
  await preview();
  text = await card();
  ok(/2 pieces, 1 joints?, 0 connectors\./.test(text) && /Joint 1-2: no room for a connector here; glue it\./.test(text), 'a 12 mm strip: no tab, the joint note says so');
  await page.fill(C + 'input[name="mcPtool-split-clear"]', '2').catch(() => {});
  await page.dispatchEvent(C + 'input[name="mcPtool-split-clear"]', 'change').catch(() => {});
  await page.waitForTimeout(300);
  ok(/head can pull out/.test(await card()), 'a clearance that would let the head out is said');
  await page.fill(C + 'input[name="mcPtool-split-clear"]', '0.2').catch(() => {});
  await page.dispatchEvent(C + 'input[name="mcPtool-split-clear"]', 'change').catch(() => {});
  await plate(300, 200, 20);   // a 5 mm peg with its wall needs a plate over 9.4 mm
  await page.click('[data-ptool] [data-ptool-close]');
  await open();
  await pick('peg');
  await preview();
  ok(/2 pieces, 1 joints?, 2 connectors\./.test(await card()) && !/Tabs per joint/.test(await card()), 'round pegs as before: 2 pieces, 2 pegs, no jigsaw fields');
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
  await block(300, 200, 10);
  await openSplit();
  ok(await page.locator(D + '[data-split-jigsaw]').isHidden(), 'pegs: the jigsaw fields are not shown');
  await connector().selectOption('jigsaw');
  const got = await Promise.all(['head diameter', 'neck width', 'Tab length', 'Tab depth', 'Tabs per joint', 'Clearance'].map((n) => field(n).inputValue()));
  ok(await page.locator(D + '[data-split-jigsaw]').isVisible() && got.join() === '8,4.4,12.4,0,2,0.2', 'Jigsaw tabs shows head, neck, length, depth, per joint and clearance: ' + got.join(' '));
  await field('head diameter').fill('10');
  await field('head diameter').dispatchEvent('change');
  ok((await field('neck width').inputValue()) === '5.5' && (await field('Tab length').inputValue()) === '15.5', 'neck and length follow a 10 mm head: 5.5, 15.5');
  await field('head diameter').fill('8');
  await field('head diameter').dispatchEvent('change');
  await page.screenshot({ path: path.join(OUT, '03-partcraft-dialog.png') });
  files = await saved(page, go);
  const t2 = String(files['assembly.txt'] || ''), svg = String(files['assembly.svg'] || '');
  ok(Object.keys(files).filter((n) => n.endsWith('.stl')).length === 2 && /Assembly: 2 pieces/.test(t2) && /2 jigsaw tabs/.test(t2) && /number 1-2/.test(t2) && /jigsaw tabs/.test(svg) && !/sx\.split|pexp\./.test(t2 + svg), 'the zip: 2 pieces, the assembly sheet in words with the number and the tabs: ' + t2.split('\n').filter(Boolean).join(' | ').slice(0, 220));
  // each STL closed: every edge used once each way
  const closed = Object.entries(files).filter(([n]) => n.endsWith('.stl')).map(([, b]) => {
    const n = b.readUInt32LE(80), e = new Map();
    for (let i = 0; i < n; i++) {
      const v = [0, 1, 2].map((j) => { const o = 84 + 50 * i + 12 + 12 * j; return [0, 4, 8].map((k) => b.readFloatLE(o + k).toFixed(3)).join(); });
      for (let j = 0; j < 3; j++) { const a = v[j], c = v[(j + 1) % 3]; if (a === c) continue; e.set(a + '>' + c, (e.get(a + '>' + c) || 0) + 1); }
    }
    return [...e].every(([k, c]) => e.get(k.split('>').reverse().join('>')) === c);
  });
  ok(closed.every(Boolean), 'both STL pieces are closed');
  await block(300, 12, 10);
  await openSplit();
  await connector().selectOption('jigsaw');
  await saved(page, go);
  await page.waitForTimeout(300);
  let said = await page.textContent('[data-status]');
  ok(/Joints with no tab \(too narrow or too short, glue them\): 1-2\./.test(said), 'a 12 mm strip: said in the status line: ' + said);
  await block(300, 200, 20);
  await openSplit();
  await connector().selectOption('peg');
  files = await saved(page, go);
  await page.waitForTimeout(300);
  said = await page.textContent('[data-status]');
  ok(/2 pegs/.test(String(files['assembly.txt'])) && !/tab/.test(said), 'pegs as before: ' + said);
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
