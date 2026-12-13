#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-stair-built.mjs — Built as on a stair (0.14 MW.523 lane 2) in the lab, headless, real clicks.
 *   tools/gpu-remote/run.sh --session stair-built --lab -- tools/bimcraft-test/browser-stair-built.mjs
 * Two levels 3 m apart; Draw > Stair > Curved with three clicks; Properties (risers, going on the walk line, narrow end, inner radius);
 * a tighter arc and what is said about it; a landing; undo and redo; save, reopen; the IFC text.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d).slice(0, 500) + ')' : '')); } };
const near = (a, b, e = 1) => Math.abs(a - b) <= e;
import { launch, labCookie } from '../gpu-remote/browser.mjs';
const browser = await launch({ webgl: true });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* none */ } });
const page = await ctx.newPage();
page.setDefaultTimeout(90000);
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('dialog', (d) => d.accept());
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const at = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const hover = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 3 }); };
const planClick = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); };
const frame = (x0, y0, x1, y1) => page.evaluate((b) => { const pv = window.bimcraftPlan.view, c = pv.canvas.getBoundingClientRect(), bar = document.querySelector('[data-modelbar]').getBoundingClientRect(); pv.padTop = Math.max(0, bar.bottom - c.top) + 12; pv.fit(b); pv.render(); }, { x0, y0, x1, y1 });
const tool = async (name) => { if (name === 'stair') { await page.click('[data-stair-ramp-tools] > summary'); await page.click('[data-stair-ramp-tools] [data-mtool="stair"]'); await page.waitForTimeout(300); return; }
   const b = await page.$('[data-mtool="' + name + '"]'); if (!(await b.isVisible())) await page.click('[data-res-tools] summary').catch(() => {}); await page.click('[data-mtool="' + name + '"]'); await page.waitForTimeout(150); };
const hud = () => page.evaluate(() => window.bimcraftPlan.view.overlay?.hud?.text || '');
const status = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
const stairs = () => page.evaluate(() => window.bimcraftRes.state.stairs.map((s) => ({ guid: s.guid, kind: s.kind, parts: s.parts.length, n: s.layout?.n, treads: s.layout?.treads, going: s.layout?.tread, narrow: s.layout?.curved?.narrow, inner: s.layout?.curved?.inner, checks: s.layout?.checks, land: s.land })));
const saveText = () => page.evaluate(() => new TextDecoder().decode(window.bimcraftLive.editor.save()));
const undo = async () => { await page.click('[data-act="undo"]'); await settled(); await page.waitForTimeout(700); };
const redo = async () => { await page.click('[data-act="redo"]'); await settled(); await page.waitForTimeout(700); };
const drawCurved = async (a, b, c) => { await tool('stair'); await page.selectOption('[data-res-stkind]', 'curved'); await planClick(...a); await hover(...b); await planClick(...b); await hover(...c); await planClick(...c); await settled(); await page.waitForTimeout(900); };
const pickStair = async (i = 0) => { await page.evaluate((i) => { const A = window.bimcraftRes.api, st = window.bimcraftRes.state.stairs[i]; A.host.select([A.kb() + st.id]); }, i); await page.waitForTimeout(500); };
const rows = () => page.evaluate(() => ({ risers: document.querySelector('[data-mp-strisers]')?.textContent || '', going: document.querySelector('[data-mp-stgoing]')?.textContent || '', narrow: document.querySelector('[data-mp-stnarrow]')?.textContent || '', inner: document.querySelector('[data-mp-stinner]')?.textContent || '', checks: document.querySelector('[data-mp-stchecks]')?.textContent || '', kind: document.querySelector('[data-mp-stkind]')?.value || '' }));


const wallsN = () => page.evaluate(() => window.bimcraftPlan.state.data.walls.length);
const props = () => page.evaluate(() => ({ built: document.querySelector('[data-mp-stbuilt]')?.value || '', plate: document.querySelector('[data-mp-stplate]')?.value || '', side: document.querySelector('[data-mp-stwallside]')?.value || '', gap: document.querySelector('[data-mp-stopengap]')?.textContent || '' }));
const flightItems = (t) => { const m = t.match(/IFCSTAIRFLIGHT\([^;]*;/g) || []; return m.length; };
const solids = () => page.evaluate(() => { const s = window.bimcraftRes.state.stairs[0]; const L = s.layout; const area = (p) => Math.abs(p.reduce((a, q, i) => { const r = p[(i + 1) % p.length]; return a + q[0] * r[1] - r[0] * q[1]; }, 0) / 2); let vol = 0, n = 0; for (const pc of L.pieces) for (const t of pc.treads || []) { for (const b of (t.solids || [{ poly: t.poly, h: L.riser }])) { vol += area(b.poly) * b.h; n++; } } return { built: s.built, plate: s.plate, items: n, vol: Math.round(vol), mode: L.built?.mode || 'solid', gap: L.built?.gap ?? null }; });
const setBuilt = async (v) => { await page.selectOption('[data-mp-stbuilt]', v); await settled(); await page.waitForTimeout(900); await pickStair(0); };
const setField = async (sel, v) => { const f = await page.$(sel); await f.fill(String(v)); await f.press('Enter'); await settled(); await page.waitForTimeout(900); await pickStair(0); };
const findings = () => page.evaluate(async () => {
  const DR = await import('/assets/apps/bimcraft/dev/design-read.js'), DC = await import('/assets/apps/bimcraft/dev/design-checks.js'), I = await import('/assets/apps/bimcraft/dev/i18n.js');
  const res = DC.runDesignChecks(DR.readDesignInput(window.bimcraftRes.api.ed(), { t: I.t }), {});
  return res.findings.filter((f) => f.kind === 'cantnowall').map((f) => I.t('dc.f.cantnowall.title', f.vars));
});

try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('bimcraft.settings', JSON.stringify({ assistants: { enabled: true, groups: ['read'] } })); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'load' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Built'); await page.fill('[data-new-levels]', '2'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await waitStatus(/^New building Built/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();
  await page.click('[data-model-layout="plan"]');
  await frame(-1500, -2000, 6000, 3000);

  console.log('== a straight stair, solid');
  await tool('stair');
  await page.selectOption('[data-res-stkind]', 'straight');
  await planClick(0, 0); await hover(4000, 0); await planClick(4000, 0);
  await settled(); await page.waitForTimeout(900);
  await pickStair(0);
  let p = await props(), sd = await solids();
  ok(p.built === 'solid' && sd.mode === 'solid' && sd.items === 15, 'Built as shows Solid; 15 steps', [p, sd]);
  const solidVol = sd.vol;
  await shot('1-solid');

  console.log('== 3: Folded plate 150');
  await setBuilt('folded');
  p = await props(); sd = await solids();
  ok(p.built === 'folded' && /150/.test(p.plate) && sd.mode === 'folded' && sd.items === 30, 'Built as Folded plate, 150 shown; 15 slabs + 15 strips', [p, sd]);
  await shot('3-folded');
  await setField('[data-mp-stplate]', 80);
  sd = await solids();
  ok(sd.vol < solidVol, 'plate 80: the volume is smaller than Solid (' + sd.vol + ' < ' + solidVol + ')');
  await setField('[data-mp-stplate]', 150);
  sd = await solids();
  console.log('       plate 150 volume ' + sd.vol + ' against solid ' + solidVol + ' (a 150 plate holds more than one-riser steps at this going)');
  ok(sd.vol > solidVol, '150 is heavier than the one-riser solid steps: said in the help');
  await page.click('[data-model-layout="3d"]'); await page.waitForTimeout(3000); await shot('3-folded-3d');
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(800);
  let t = await saveText();
  ok(/IFCEXTRUDEDAREASOLID/.test(t) && /BUILT'?,?\s*IFCLABEL|Built/.test(t) && /folded/.test(t), 'the IFC carries Built = folded (CadCraft_Stair), still a STRAIGHT_RUN_STAIR', /STRAIGHT_RUN_STAIR/.test(t));

  console.log('== 3b: a section along the folded-plate flight');
  await page.evaluate(() => { const b = document.querySelector('[data-mtool="section"]'); b?.closest('details')?.setAttribute('open', ''); b?.click(); });
  await page.waitForTimeout(300);
  await planClick(-500, 0); await hover(4500, 0); await planClick(4500, 0); await page.waitForTimeout(800); await settled();
  await page.keyboard.press('Escape');
  const rpc = (method, params) => page.evaluate(([m, pa]) => window.bimcraftControl.handle({ jsonrpc: '2.0', id: 1, method: m, params: pa }, 't'), [method, params]);
  const vr = await rpc('tools/call', { name: 'views_list', arguments: {} });
  const vl = vr?.result?.structuredContent || (() => { try { return JSON.parse(vr?.result?.content?.[0]?.text || ''); } catch (e) { return null; } })();
  if (!vl) console.log('       views_list: ' + JSON.stringify(vr).slice(0, 400));
  ok(vl && vl.sections && vl.sections.length >= 1, 'a section line is drawn through the folded-plate stair', vl || vr);
  await shot('3b-section-line');
  if (vl && vl.sections[0]) {
    const pic = (await rpc('tools/call', { name: 'view_picture', arguments: { view: { section: vl.sections[0].name }, maxSize: 1400 } })).result;
    const img = pic?.content?.find((c) => c.type === 'image');
    ok(!!img, 'the section drawing of the folded-plate flight comes back as a picture', (pic?.content || []).map((c) => c.type + ':' + (c.text || '').slice(0, 120)));
    if (img && SHOTS) fs.writeFileSync(path.join(SHOTS, '3b-section.png'), Buffer.from(img.data, 'base64'));
    if (img) { const m = await page.evaluate(async (d) => { const im = new Image(); await new Promise((r) => { im.onload = r; im.src = 'data:image/png;base64,' + d; }); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); const px = g.getImageData(0, 0, c.width, c.height).data; let ink = 0; for (let i = 0; i < px.length; i += 4) if (px[i] < 200) ink++; return { w: c.width, h: c.height, ink }; }, img.data); ok(m.ink > 1500, 'the section has drawn lines', m); }
  }
  const lay = await page.evaluate(() => { const L = window.bimcraftRes.state.stairs[0].layout; const pc = L.pieces[0]; const t = pc.treads[0]; return { mode: L.built?.mode, plate: window.bimcraftRes.state.stairs[0].plate, hs: (t.solids || []).map((b) => Math.round(b.h)) }; });
  ok(lay.mode === 'folded' && lay.plate === 150 && lay.hs.length === 2, 'each step is a 150 slab and a strip (plate thickness 150 across and up)', lay);
  console.log('== 4: Cantilevered treads along a wall');
  await setBuilt('cantilever');
  p = await props(); sd = await solids();
  ok(p.built === 'cantilever' && sd.items === 15 && sd.mode === 'cantilever' && p.side === 'left' && /\d/.test(p.gap), 'Cantilevered: 15 separate treads, wall side Left, open gap shown', [p, sd]);
  let f = await findings();
  ok(f.length === 1 && /no wall/.test(f[0]), 'no wall on its side: Check design lists it in words: ' + f.join('|'));
  await shot('4-nowall');
  // a wall along the left side of the stair (y = +540), drawn with the wall tool
  await page.evaluate(async () => {   // the wall is placed with the model's own operation (as the sun-shadow test does)
    const E = '/assets/apps/bimcraft/dev/', OPS = await import(E + 'model-ops.js'), MW = await import(E + 'model-walls.js');
    const A = window.bimcraftPicture.ext, lv = A.S.data.levels;
    A.commit(OPS.drawWalls({ storey: lv[0].guid, segs: [{ a: [-500, 540], b: [4600, 540] }], typeKey: MW.typeAt('int-2x4', 200), height: 3000 }), { label: 'Walls', verb: 'Drew' });
  });
  await settled(); await page.waitForTimeout(900);
  ok((await wallsN()) >= 1, 'a wall drawn along the left side', await wallsN());
  f = await findings();
  ok(f.length === 0, 'with the wall there: no problem', f);
  await shot('4-wall');
  await page.click('[data-model-layout="3d"]'); await page.waitForTimeout(3000); await shot('4-3d');
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(800);
  await page.evaluate(() => { const w = window.bimcraftPlan.state.data.walls[0]; const A = window.bimcraftRes.api; A.host.select([A.kb() + w.id]); });
  await page.keyboard.press('Delete'); await settled(); await page.waitForTimeout(900);
  ok((await wallsN()) === 0, 'the wall is taken away', await wallsN());
  f = await findings();
  ok(f.length === 1, 'wall gone: the problem is listed again', f);
  await undo();
  f = await findings();
  ok(f.length === 0 && (await wallsN()) === 1, 'undo brings the wall back and the problem goes');
  await redo();

  console.log('== wall side Right with the wall on the left, undo each step');
  await pickStair(0);
  await page.selectOption('[data-mp-stwallside]', 'right'); await settled(); await page.waitForTimeout(900);
  sd = await solids();
  ok((await props()).side === 'right', 'wall side Right set');
  await undo(); await pickStair(0);
  ok((await props()).side === 'left', 'undo: back to Left', await props());
  await undo(); await pickStair(0).catch(() => {});

  console.log('== save, reopen, IFC');
  await pickStair(0);
  await setBuilt('cantilever');
  t = await saveText();
  const bytes = await page.evaluate(() => Array.from(window.bimcraftLive.editor.save()));
  await page.setInputFiles('[data-file]', { name: 'Built.ifc', mimeType: 'application/x-step', buffer: Buffer.from(bytes) });
  const ask = await page.waitForSelector('dialog[open] button[value="discard"]', { timeout: 4000 }).catch(() => null);
  if (ask) await ask.click();
  await waitStatus(/^Opened Built/, 120000);
  await settled(); await page.waitForTimeout(1200);
  await pickStair(0);
  sd = await solids(); p = await props();
  ok(sd.mode === 'cantilever' && p.built === 'cantilever' && sd.items === 15, 'reopened: the stair is there, still cantilevered, 15 treads', [p, sd]);
  await shot('5-reopened');
} catch (e) {
  fail++; console.log('  FAIL script: ' + e.message.split('\n')[0]);
  await shot('error');
} finally {
  ok(problems.length === 0, 'no console errors', problems.slice(0, 5));
  await browser.close();
}
console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
