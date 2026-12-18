#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: fixtures/showcase/partcraft-four-bar.partcraft-asm.json
/**
 * browser-mw918.mjs — MW.918 on /lab/partcraft: STEP AP203 (edition 2). A part with a hole and a fillet exported from the Export
 * menu (exact and faceted) beside AP242; the AP203 file opened again in PartCraft, ModelCraft and BimCraft; with the Exact Solids
 * add-on; with the exact kernel (a part and an assembly); the help topic.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw918 --lab --with fixtures/showcase/partcraft-four-bar.partcraft-asm.json -- tools/partcraft-test/browser-mw918.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';
import { quietInit, exactInit } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, '../../tmp/mw918'); fs.mkdirSync(OUT, { recursive: true });
const PART = fs.readFileSync(path.join(HERE, 'mw918-part.json'), 'utf8');
const ASM = fs.readFileSync(path.resolve(HERE, '../../fixtures/showcase/partcraft-four-bar.partcraft-asm.json'), 'utf8');
const SCHEMA = /FILE_SCHEMA\(\('AP203_CONFIGURATION_CONTROLLED_3D_DESIGN_OF_MECHANICAL_PARTS_AND_ASSEMBLIES_MIM_LF \{ 1 0 10303 403 2 1 2 \}'\)\);/;

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });
const problems = [];

async function open(app, { addons = null, exact = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await quietInit(ctx);
  if (exact) await exactInit(ctx);
  await ctx.addInitScript((on) => {
    try {
      delete window.showOpenFilePicker;
      localStorage.setItem('cc-autofocus', 'off');
      if (on) { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), [on]: true }; if (p.off) delete p.off[on]; localStorage.setItem(k, JSON.stringify(p)); }
    } catch { /* no storage */ }
  }, addons);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  page.on('console', (m) => { if (m.type() === 'error' && !/429|Failed to load resource/.test(m.text())) problems.push(app + ' console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push(app + ' pageerror: ' + e.message));
  await page.goto(BASE + '/lab/' + app, { waitUntil: 'networkidle' });
  return { ctx, page };
}
const openPart = async (page, text, name) => {
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await page.evaluate(([t, n]) => window.partcraft.openText(t, n), [text, name]);
  await page.evaluate(() => window.partcraft.built());
  await page.waitForTimeout(400);
};
const status = (page) => page.textContent('[data-status]');
const exportBy = async (page, cmd, tag = '') => {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), page.evaluate((c) => document.querySelector(`[data-cmd="${c}"]`).click(), cmd)]);
  const file = path.join(OUT, tag + cmd + '.step');
  await dl.saveAs(file);
  await page.waitForTimeout(400);
  return { file, name: dl.suggestedFilename(), text: fs.readFileSync(file, 'utf8') };
};
/** Opens a file through the app's own Open (Ctrl+O, the file chooser). */
const openFile = async (page, file) => {
  const [fc] = await Promise.all([page.waitForEvent('filechooser', { timeout: 30000 }), page.keyboard.press('Control+o')]);
  await fc.setFiles(file);
  await page.waitForTimeout(2500);
  for (let i = 0; i < 3; i++) { const b = await page.$('dialog[open] button[data-key="discard"], dialog[open] button.is-primary, dialog[open] button.btn-plot'); if (!b) break; await b.click(); await page.waitForTimeout(2000); }
};
const readerVolume = (page, mod, text) => page.evaluate(async ([u, t]) => {
  const R = await import(u);
  const read = R.readStep(new TextEncoder().encode(t));
  let v = 0;
  for (const s of read.solids) { const p = s.positions, q = s.indices; for (let i = 0; i < q.length; i += 3) { const x = q[i] * 3, y = q[i + 1] * 3, z = q[i + 2] * 3; v += (p[x] * (p[y + 1] * p[z + 2] - p[y + 2] * p[z + 1]) - p[x + 1] * (p[y] * p[z + 2] - p[y + 2] * p[z]) + p[x + 2] * (p[y] * p[z + 1] - p[y + 1] * p[z])) / 6; } }
  return { schema: read.schema, solids: read.solids.length, volume: v };
}, [mod, text]);

try {
  console.log('machine: ' + await machine(await browser.newPage()));
  console.log('\n== 1: PartCraft, mesh kernel: the Export menu');
  const a = await open('partcraft');
  await openPart(a.page, PART, 'plate.partcraft.json');
  const v0 = await a.page.evaluate(() => window.partcraft.regen.stats.volume);
  ok(Math.abs(v0 - 46108) < 5, `the plate with a hole and a fillet: volume ${v0.toFixed(2)} mm³`);
  // the menu itself: open Export and see the two new items
  const menu = await a.page.evaluate(() => [...document.querySelector('[data-cmd="export-step203"]').parentElement.querySelectorAll('[data-cmd*="step"]')].map((b) => b.textContent.trim()));
  ok(menu.includes('STEP AP203 (exact solid)') && menu.includes('STEP AP203 (faceted, mesh kernel)'), 'Export menu: ' + menu.join(' · '));
  const e242 = await exportBy(a.page, 'export-step');
  const e203 = await exportBy(a.page, 'export-step203');
  const st = await status(a.page);
  ok(e203.name === 'plate.step' && SCHEMA.test(e203.text) && /ADVANCED_BREP_SHAPE_REPRESENTATION/.test(e203.text) && /CYLINDRICAL_SURFACE/.test(e203.text), 'exact AP203 downloaded, the header names the edition 2 schema, a true B-rep');
  ok(st.includes('AP203') && /exact solid/.test(st), 'status: ' + st);
  ok(/AP242_MANAGED/.test(e242.text) && !/AP203|configuration controlled/.test(e242.text), 'AP242 beside it is AP242 as before');
  const e214 = await exportBy(a.page, 'export-step214');
  ok(/AUTOMOTIVE_DESIGN/.test(e214.text) && !/AP203/.test(e214.text), 'AP214 is AP214 as before');
  const f203 = await exportBy(a.page, 'export-step203-faceted');
  ok(SCHEMA.test(f203.text) && /FACETED_BREP/.test(f203.text), 'faceted AP203: header and a faceted B-rep');

  console.log('\n== 2: the AP203 file opened again');
  const fresh = await open('partcraft');
  await fresh.page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await openFile(fresh.page, e203.file);
  await fresh.page.evaluate(() => window.partcraft.built());
  const back = await fresh.page.evaluate(() => ({ v: window.partcraft.regen?.stats?.volume, f: window.partcraft.part.features.map((x) => x.type) }));
  ok(back.f.includes('import') && Math.abs(back.v - v0) < 5, `PartCraft opens it: ${back.f.join(',')}, volume ${back.v?.toFixed(2)} (status: ${await status(fresh.page)})`);
  await fresh.ctx.close();
  const r242 = await readerVolume(a.page, '/assets/apps/partcraft/dev/step/read.js', e242.text);
  for (const [app, mod] of [['partcraft', 'step/read.js'], ['modelcraft', 'io/step/read.js'], ['bimcraft', 'step/read.js']]) {
    const b = app === 'partcraft' ? a : await open(app);
    let url = `/assets/apps/${app}/dev/${mod}`;
    if (app === 'modelcraft') url = await b.page.evaluate(async () => { for (const u of ['/assets/apps/modelcraft/dev/io/step/read.js', '/assets/apps/modelcraft/dev/step/read.js']) { try { if ((await import(u)).readStep) return u; } catch { /* next */ } } return ''; });
    const r = await readerVolume(b.page, url, e203.text);
    ok(r.schema === 'AP203' && r.solids === 1 && r.volume === r242.volume && Math.abs(r.volume - v0) < 5, `${app}'s reader: ${r.schema}, ${r.solids} solid, volume ${r.volume.toFixed(3)} (AP242 ${r242.volume.toFixed(3)})`);
    if (app !== 'partcraft') {
      await b.page.waitForTimeout(1500);
      try {
        if (app === 'bimcraft') { await b.page.setInputFiles('#bc-file', e203.file); } else await openFile(b.page, e203.file);
        await b.page.waitForTimeout(6000);
        const t = await b.page.evaluate(() => document.body.innerText);
        const said = t.split('\n').filter((l) => /AP203|export-step203|IfcBuildingElementProxy|Proxy|Volume|1 solid|element/i.test(l)).slice(0, 10);
        await b.page.screenshot({ path: path.join(OUT, app + '.png') });
        ok(said.some((l) => /AP203|step203|Proxy/i.test(l)), `${app} opens it: ${said.join(' | ').slice(0, 500)}`);
        if (app === 'modelcraft') {
          await b.page.getByText('plate', { exact: true }).first().click(); await b.page.waitForTimeout(1500);
          const v = (await b.page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').match(/Solid (Yes|No) .{0,120}/g) || [];
          ok(/Volume/.test(v.join(' ')), `modelcraft, the object picked: ${v.join(' | ')}`);
          await b.page.screenshot({ path: path.join(OUT, app + '-selected.png') });
        }
      } catch (err) { ok(false, `${app} open: ${err.message.split('\n')[0]}`); await b.page.screenshot({ path: path.join(OUT, app + '.png') }); }
      await b.ctx.close();
    }
  }

  console.log('\n== 3: help');
  await openPart(a.page, PART, 'plate.partcraft.json').catch(() => {});
  const help = await a.page.evaluate(async () => { const m = await import('/assets/apps/partcraft/dev/help/help.js?mw918'); return JSON.stringify(m.default).includes('AP203 edition 2'); });
  ok(help, 'the lab help holds the AP203 paragraph');
  await a.ctx.close();

  console.log('\n== 4: Exact Solids add-on');
  const k = await open('partcraft', { addons: 'exact-solids' });
  await openPart(k.page, PART, 'plate.partcraft.json');
  const krn = await k.page.evaluate(() => ({ krn: !!window.partcraft.regen.krn, fallback: window.partcraft.regen.krn?.fallback || null }));
  const x = await exportBy(k.page, 'export-step203', 'krn-');
  const kst = await status(k.page);
  ok(SCHEMA.test(x.text) && !/AP242_MANAGED|automotive_design/i.test(x.text), `AP203 with Exact Solids on (${JSON.stringify(krn)}): ${kst}`);
  ok(kst.includes('AP203') && !kst.includes('AP242'), 'the add-on status line names AP203');
  ok((x.text.match(/APPLICATION_PROTOCOL_DEFINITION/g) || []).length === 1 && /ap203_configuration/.test(x.text), 'one protocol definition, AP203');
  const kv = await readerVolume(k.page, '/assets/apps/partcraft/dev/step/read.js', x.text);
  ok(kv.schema === 'AP203' && Math.abs(kv.volume - v0) < 40, `read back: ${kv.schema}, volume ${kv.volume.toFixed(2)}`);
  await k.ctx.close();

  console.log('\n== 5: exact kernel: a part and an assembly');
  const c = await open('partcraft', { exact: true });
  await c.page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await c.page.evaluate(() => window.partcraft.exactReady());
  await openPart(c.page, PART, 'plate.partcraft.json');
  const y = await exportBy(c.page, 'export-step203', 'occt-');
  ok(SCHEMA.test(y.text) && !/AP242|managed model/i.test(y.text), `AP203 from the exact kernel: ${await status(c.page)}`);
  const yv = await readerVolume(c.page, '/assets/apps/partcraft/dev/step/read.js', y.text);
  ok(yv.schema === 'AP203' && Math.abs(yv.volume - v0) < 40, `read back: ${yv.schema}, ${yv.solids} solid, volume ${yv.volume.toFixed(2)}`);
  await c.page.evaluate(([t]) => window.partcraft.openText(t, 'four-bar.partcraft-asm.json'), [ASM]);
  await c.page.waitForFunction(() => window.partcraft.mode === 'assembly', null, { timeout: 60000 });
  await c.page.waitForTimeout(4000);
  const asm = await exportBy(c.page, 'export-step203', 'asm-');
  const ast = await status(c.page);
  ok(SCHEMA.test(asm.text) && /STYLED_ITEM|MANIFOLD_SOLID_BREP/.test(asm.text) && ast.includes('AP203'), `assembly AP203 (${(asm.text.match(/MANIFOLD_SOLID_BREP/g) || []).length} solids, ${(asm.text.match(/COLOUR_RGB|DRAUGHTING_PRE_DEFINED_COLOUR/g) || []).length} color records): ${ast}`);
  await c.ctx.close();
  ok(!problems.length, 'no console errors' + (problems.length ? ':\n    ' + problems.slice(0, 8).join('\n    ') : ''));
} catch (err) { fail++; console.log('  FAIL ' + (err.stack || err.message)); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
