#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-gh-d3.mjs — GitHub issues detailcraft 34, 36 and 40 in the lab app: each connection kind made on a small model, its 3D picture and a shop drawing.
 *   tools/gpu-remote/run.sh --session gh-d3 --lab -- tools/detailcraft-test/browser-gh-d3.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const OUT = 'tmp/gpu-runs/gh-d3';
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

const CASES = [
  ['slot-sheartab', { col: 1, type: 'sheartab', params: { slot: 40 } }],
  ['slot-up', { col: 1, type: 'sheartab', params: { slot: 40, slotUp: 1 } }],
  ['girder-coped', { girder: 1, type: 'sheartab', params: { girder: 1 }, second: 'clipangle' }],
  ['purlin-cleat', { purlin: 1, params: { slotPu: 20 } }],
  ['seat', { col: 1, type: 'clipangle', params: { seat: 1, slotSeat: 28 } }],
  ['stiffened-seat', { col: 1, type: 'clipangle', params: { seat: 1, seatStiff: 1 } }],
  ['sloped-clip-angles', { col: 1, rise: 260, type: 'clipangle', params: { slotCol: 28 } }],
  ['haunched-endplate', { col: 1, type: 'endplate', params: { haunchD: 250 } }],
  ['splice-fillers', { splice: 1 }],
];
const browser = await launch();
const errors = [];
try {
  for (const [name, c] of CASES) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addCookies(labCookie());
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errors.push(name + ' console: ' + m.text()); });
    page.on('pageerror', (e) => errors.push(name + ' pageerror: ' + e.message));
    await page.goto(BASE + '/lab/detailcraft?space=paper', { waitUntil: 'load' });
    await page.waitForFunction(() => window.detailcraft && window.detailcraft.view && window.detailcraft.model, null, { timeout: 120000 });
    const r = await page.evaluate((c) => {
      const d = window.detailcraft, m = d.model, o = {};
      m.change('set', (tx) => {
        for (const x of [...m.state.members]) tx.removeMember?.(x.id);
        if (c.splice) {
          o.sel = tx.addMember({ type: 'column', profile: 'W14x132', start: [0, 0, 0], end: [0, 0, 1500] });
          const up = tx.addMember({ type: 'column', profile: 'W14x90', start: [0, 0, 1500], end: [0, 0, 3000] });
          o.j = tx.addConnection({ type: 'splice', a: o.sel, aEnd: 'end', b: up });
        } else if (c.purlin) {
          o.sel = tx.addMember({ type: 'beam', profile: 'W12x26', start: [0, -600, 2000], end: [0, 600, 2000] });
          const p = tx.addMember({ type: 'beam', profile: 'HSS6x4x1/4', start: [-700, 0, 2152.4], end: [700, 0, 2152.4] });
          o.j = tx.addConnection({ type: 'purlin', purlin: p, support: o.sel, params: c.params });
        } else if (c.girder) {
          const g = tx.addMember({ type: 'beam', profile: 'W18x50', start: [0, -900, 2000], end: [0, 900, 2000], position: 'top' });
          o.sel = tx.addMember({ type: 'beam', profile: 'W16x26', start: [0, 0, 2000], end: [1200, 0, 2000], position: 'top' });
          o.j = tx.addConnection({ type: c.type, beam: o.sel, end: 'start', column: g, params: c.params });
          const b2 = tx.addMember({ type: 'beam', profile: 'W16x26', start: [0, 450, 2000], end: [-1200, 450, 2000], position: 'top' });
          tx.addConnection({ type: c.second, beam: b2, end: 'start', column: g });
        } else {
          const col = tx.addMember({ type: 'column', profile: 'W12x65', start: [0, 0, 0], end: [0, 0, 2800] });
          o.sel = tx.addMember({ type: 'beam', profile: 'W16x26', start: [0, 0, 1800], end: [1200, 0, 1800 + (c.rise || 0)] });
          if (c.rise) tx.addCut(o.sel, { kind: 'plumb', end: 'start' });
          o.j = tx.addConnection({ type: c.type, beam: o.sel, end: 'start', column: col, params: c.params });
        }
      });
      d.setView('3d'); d.view.fit();
      return { ...o, problems: d.built.problems.map((p) => (p.hard ? 'HARD ' : '') + p.text), parts: d.built.parts.filter((p) => p.conn).map((p) => p.profileName), bolts: d.built.bolts.length };
    }, c);
    console.log(name + ': parts ' + r.parts.join(', ') + '; bolts ' + r.bolts + '\n    problems: ' + (r.problems.join(' | ') || 'none'));
    ok(r.parts.length > 0 && r.bolts > 0 && !r.problems.some((p) => p.startsWith('HARD')), name + ' is built');
    await page.waitForTimeout(1200);
    const at = c.splice ? [0, 0, 1500] : c.purlin ? [0, 0, 2090] : c.girder ? [0, 0, 1850] : [120, 0, 1750];
    const box = await page.locator('[data-canvas]').boundingBox();
    await page.evaluate(({ at, side, far }) => {   // the camera close to the joint, seen from the side the connection is on
      const v = window.detailcraft.view, t = v.controls.target.set(at[0] / 1000, at[1] / 1000, at[2] / 1000), l = Math.hypot(...side);
      v.persp.near = 0.01; v.persp.updateProjectionMatrix();
      v.persp.position.set(t.x + side[0] / l * far, t.y + side[1] / l * far, t.z + side[2] / l * far);
      v.controls.update(); v.render();
    }, { at, side: c.splice ? [1, -0.7, 0.3] : [0.55, -1, 0.35], far: c.splice ? 2.6 : c.girder ? 2.4 : 1.6 });
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(OUT, name + '-3d.png'), clip: box });
    ok((await page.evaluate(() => window.ccProblems.store.list({}).map((p) => p.message || p.text || ''))).every((t) => !/clash/i.test(t)), name + ': no clash');
    console.log('    listed: ' + (await page.evaluate(() => window.ccProblems.store.list({}).map((p) => p.message || p.text || ''))).join(' | '));
    await page.evaluate((j) => { window.detailcraft.setTool('select'); window.detailcraft.select({ kind: 'conn', id: j }); }, r.j);
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(OUT, name + '-panel.png') });
    if (name === 'slot-up') { const l = page.getByText('Slots run', { exact: true }).first(); await l.scrollIntoViewIfNeeded(); ok(await l.isVisible() && (await page.textContent('body')).includes('Up and down'), 'the panel offers Slots run: Up and down'); await page.screenshot({ path: path.join(OUT, name + '-panel.png') }); }
    await page.evaluate((i) => { window.detailcraft.select({ kind: 'member', id: i }); window.detailcraft.act('shop'); }, r.sel);
    await page.waitForSelector('[data-shop-sheet] option', { state: 'attached', timeout: 20000 });
    await page.waitForTimeout(1500);
    const sheets = await page.$$eval('[data-shop-sheet] option', (o) => o.map((x) => x.textContent));
    console.log('    sheets: ' + sheets.join(' | '));
    await page.screenshot({ path: path.join(OUT, name + '-shop1.png') });
    // the connection's own piece: the angle, plate or filler
    const own = sheets.findIndex((s) => /^a\d|angle|L\d|PL/i.test(s));
    if (own > 0) { await page.selectOption('[data-shop-sheet]', { index: own }); await page.waitForTimeout(1200); await page.screenshot({ path: path.join(OUT, name + '-shop2.png') }); }
    await ctx.close();
  }
} finally { await browser.close(); }
ok(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.slice(0, 4).join(' | ') : ''));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
