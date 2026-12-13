#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-fx-015.mjs: 0.15 DetailCraft fixes in the real lab app (FX.1101 bolt class box, FX.1117, FX.1116, FX.1115, FX.1102).
 *   node tools/detailcraft-test/browser-fx-015.mjs [--only 1101] [--shots <dir>] [--base https://getcadcraft.com]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const bi = process.argv.indexOf('--base');
const BASE = bi > 0 ? process.argv[bi + 1] : 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const lab = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/shell-test/admin.php'), 'session'], { encoding: 'utf8' })).cookie.split('=');   // a signed-in lab session: no password login
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const dc = (fn, arg) => page.evaluate(fn, arg);
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name), fullPage: false }); };

try {
  await page.context().addCookies([{ name: lab[0], value: lab.slice(1).join('='), domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await page.addInitScript(() => { try { localStorage.setItem('cadcraft.assistants.detailcraft', JSON.stringify({ enabled: true, groups: ['read'] })); } catch (e) { /* none */ } });
  await page.goto(`${BASE}/lab/detailcraft?space=paper`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.detailcraft && window.detailcraft.model, null, { timeout: 20000 });

  const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : '';
  const want = (k) => !only || only === k;
  // FX.1101
  if (want('1101')) {
    const cid = await dc(() => {
      const m = window.detailcraft.model;
      const col = m.change('c', (tx) => tx.addMember({ type: 'column', profile: 'HEB200', material: 'S235', start: [0, 0, 0], end: [0, 0, 3000] }));
      const beam = m.change('b', (tx) => tx.addMember({ type: 'beam', profile: 'IPE200', material: 'S235', start: [0, 0, 3000], end: [4000, 0, 3000] }));
      return m.change('j', (tx) => tx.addConnection({ type: 'endplate', beam, end: 'start', column: col }));
    });
    await dc((id) => window.detailcraft.select({ kind: 'conn', id }), cid);
    await page.waitForTimeout(800);
    const row = await dc(() => {
      const lab = [...document.querySelectorAll('label')].find((e) => /^Bolt class \(EN\)/.test(e.textContent.trim()));
      const i = lab && document.getElementById(lab.getAttribute('for'));
      return i ? { tag: i.tagName, value: i.value, text: i.tagName === 'SELECT' ? i.selectedOptions[0].textContent : i.value } : null;
    });
    ok(row && row.text.trim() !== '', 'FX.1101: Bolt class (EN) shows text, not an empty box (' + JSON.stringify(row) + ')');
    await shot('fx1101.png');
  }
  // FX.1117
  if (want('1117')) {
    const r = await dc(() => {
      const m = window.detailcraft.model;
      const col = m.change('c', (tx) => tx.addMember({ type: 'column', profile: 'HEB200', material: 'S235', start: [0, 0, 0], end: [0, 0, 3000] }));
      const beam = m.change('b', (tx) => tx.addMember({ type: 'beam', profile: 'IPE200', material: 'S235', start: [0, 0, 3000], end: [4000, 0, 3000] }));
      const j = m.change('j', (tx) => tx.addConnection({ type: 'endplate', beam, end: 'start', column: col, params: { cstSides: 2, cstT: 20 } }));
      return j;
    });
    await dc((id) => window.detailcraft.select({ kind: 'conn', id }), r);
    await page.waitForTimeout(1000);
    const txt = await dc(() => document.body.innerText);
    ok(!/is outside the column/.test(txt), 'FX.1117: no "outside the column" message for a stiffener at the column top end');
    await shot('fx1117.png');
  }
  // FX.1116
  if (want('1116')) {
    await dc(() => window.detailcraft.model.change('slab', (tx) => tx.addRc({ kind: 'slab', x: 3000, y: 3000, L: 6000, B: 6000, z: 3000, t: 200, phase: 1 })));
    await page.waitForTimeout(1200);
    const count = () => dc(() => { const v = window.detailcraft.view; let bar = 0, lines = 0; v.root.traverse((o) => { const m = o.material; if (!m) return; if (m === v.mats.bar) bar++; if (m === v.mats.barLine) lines++; }); const batched = (v.batches || []).filter((b) => b.userData.mat === 'bar').length; return { bar, lines, batched, mode: v.barsMode, soft: v.mats.bar.transparent }; });
    const pick = async (val) => { await dc((val2) => { const d = document.querySelector('dialog [name="dcBars3d"][value="' + val2 + '"]'); d.click(); }, val); await page.waitForTimeout(1200); };
    const a = await count();
    ok(a.mode === 'show' && (a.bar + a.lines + a.batched) > 0 && !a.soft, 'FX.1116: by default the slab bars are drawn in the layer color ' + JSON.stringify(a));
    await shot('fx1116-show.png');
    await pick('soft');
    const b = await count();
    ok(b.mode === 'soft' && b.soft && (b.bar + b.lines + b.batched) > 0, 'FX.1116: quiet gray: bars still drawn, see-through ' + JSON.stringify(b));
    await shot('fx1116-soft.png');
    await pick('hide');
    const c = await count();
    ok(c.mode === 'hide' && c.bar + c.lines + c.batched === 0, 'FX.1116: hidden: no bar objects in the 3D scene ' + JSON.stringify(c));
    await shot('fx1116-hide.png');
    await pick('show');
    const d = await count();
    ok(d.mode === 'show' && (d.bar + d.lines + d.batched) > 0, 'FX.1116: shown again ' + JSON.stringify(d));
  }
  // FX.1115
  if (want('1115')) {
    const h = () => dc(() => Math.round(document.querySelector('.dc-reports').getBoundingClientRect().height));
    const h0 = await h();
    const bb = await page.locator('[data-reports-split]').boundingBox();
    await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
    await page.mouse.down(); await page.mouse.move(bb.x + bb.width / 2, bb.y - 120, { steps: 6 }); await page.mouse.up();
    const h1 = await h();
    ok(h1 > h0 + 100, 'FX.1115: dragging the top edge up makes the bottom panel taller (' + h0 + ' to ' + h1 + ')');
    await shot('fx1115-tall.png');
    await page.locator('[data-reports-split]').focus(); await page.keyboard.press('ArrowDown');
    const h2 = await h();
    ok(h2 < h1 - 20, 'FX.1115: ArrowDown with the handle focused makes it shorter (' + h1 + ' to ' + h2 + ')');
    await page.reload({ waitUntil: 'networkidle' }); await page.waitForFunction(() => window.detailcraft && window.detailcraft.model);
    const h3 = await h();
    ok(Math.abs(h3 - h2) <= 2, 'FX.1115: the height is kept after a reload (' + h2 + ' then ' + h3 + ')');
    await page.mouse.move(0, 0); await page.locator('[data-reports-split]').dblclick({ force: true });
    ok(Math.abs((await h()) - h0) <= 2, 'FX.1115: double-click goes back to the normal height (' + await h() + ')');
    const tb = await dc(() => { const r = document.querySelector('.dc-rep'); return r.getBoundingClientRect().height > 0; });
    ok(tb, 'FX.1115: the report area is still shown');
    await page.locator('[data-reports-split]').focus(); for (let i = 0; i < 40; i++) await page.keyboard.press('ArrowUp');
    ok((await dc(() => Math.round(document.querySelector('.dc-stage').getBoundingClientRect().height))) >= 200, 'FX.1115: the drawing keeps at least 200 px at the largest panel');
    await dc(() => localStorage.removeItem('detailcraft.reportsHeight'));
  }
  // FX.1099
  if (want('1099')) {
    await page.goto(`${BASE}/lab/detailcraft?space=paper`, { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.detailcraft && window.detailcraft.model);   // a clean page
    await dc(() => window.detailcraft.act('sample'));
    await page.click('[data-tab="erection"]');
    await page.click('[data-crane-add]');
    const chart = page.locator('[data-crane-chart="0"]'); await chart.waitFor();
    await chart.fill('6 8000\n10 5000\n14 3000\n20 1500'); await chart.press('Tab');
    await page.waitForSelector('[data-erect-table] tbody tr');
    const lifts = () => page.locator('[data-erect-table] tbody tr').count();
    const n0 = await lifts();
    const mid = await dc(() => { const m = window.detailcraft.model.state.members.find((x) => x.type === 'column'); window.detailcraft.select({ kind: 'member', id: m.id }); return m.id; });
    await page.waitForSelector('#dc-no-lift');
    await page.check('#dc-no-lift');
    await page.waitForTimeout(700);
    await page.click('[data-tab="erection"]');
    await page.waitForSelector('[data-erect-table] tbody tr');
    const n1 = await lifts();
    ok(n1 === n0 - 1, 'FX.1099: ticking "Leave out of the erection plan" on a column drops one lift (' + n0 + ' to ' + n1 + ')');
    ok(await dc((id) => window.detailcraft.built.byId.has(id), mid), 'FX.1099: the column is still in the model and the drawing');
    await shot('fx1099.png');
    await dc((id) => window.detailcraft.select({ kind: 'member', id }), mid);
    await page.waitForSelector('#dc-no-lift'); await page.uncheck('#dc-no-lift'); await page.waitForTimeout(700);
    await page.click('[data-tab="erection"]'); await page.waitForSelector('[data-erect-table] tbody tr');
    ok((await lifts()) === n0, 'FX.1099: unticked, the lift is back (' + await lifts() + ')');
  }
  // FX.1100: end plates and shear tabs on the ring-beam corners of a twelve-sided frame (not square to the column)
  if (want('1100')) {
    const r = await dc(() => {
      const m = window.detailcraft.model, n = 12, R = 6000, H = 3000, pts = [];
      for (let i = 0; i < n; i++) { const a = (i * 30 + 15) * Math.PI / 180; pts.push([Math.round(R * Math.cos(a)), Math.round(R * Math.sin(a))]); }
      pts.forEach((p) => m.change('c', (tx) => tx.addMember({ type: 'column', profile: 'HEB200', material: 'S235', start: [p[0], p[1], 0], end: [p[0], p[1], H], rotation: 15 })));
      const beams = pts.map((p, i) => { const q = pts[(i + 1) % n]; return m.change('b', (tx) => tx.addMember({ type: 'beam', profile: 'IPE240', material: 'S235', start: [p[0], p[1], H], end: [q[0], q[1], H] })); });
      return beams;
    });
    // the real buttons: select one ring beam, press End plates, then (another beam) Shear tabs
    await dc((id) => window.detailcraft.select({ kind: 'member', id }), r[0]);
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: /^Add end plates/ }).first().click();
    await page.waitForTimeout(900);
    const eps = await dc(() => window.detailcraft.model.state.connections.filter((c) => c.type === 'endplate').length);
    ok(eps === 2, 'FX.1100: End plates on a ring beam adds a plate at each end (' + eps + ')');
    const st = await dc((id) => { window.detailcraft.select({ kind: 'member', id }); return true; }, r[3]);
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: /^Add shear tabs/ }).first().click();
    await page.waitForTimeout(900);
    const sts = await dc(() => window.detailcraft.model.state.connections.filter((c) => c.type === 'sheartab').length);
    ok(st && sts === 2, 'FX.1100: Shear tabs on a ring beam adds a tab at each end (' + sts + ')');
    const bad = await dc(() => (window.detailcraft.built.problems || []).filter((p) => p.hard).map((p) => p.text));
    ok(bad.length === 0, 'FX.1100: no hard problem on the built joints (' + bad.slice(0, 2).join(' | ') + ')');
    const cut = await dc(() => window.detailcraft.built.parts.filter((q) => q.type === 'beam' && q.endCuts && (q.endCuts.start || q.endCuts.end)).length);
    ok(cut >= 1, 'FX.1100: the plated ring beam is cut on the plate plane (' + cut + ')');
    await shot('fx1100.png');
  }
  // FX.1098: the Erection tab's cranes are drawn in 3D, and the movie plays in the view
  if (want('1098')) {
    await dc(() => window.detailcraft.act('sample'));
    await page.click('[data-tab="erection"]');
    for (let i = 0; i < 2; i++) {
      await page.click('[data-crane-add]');
      const chart = page.locator(`[data-crane-chart="${i}"]`);
      await chart.waitFor();
      await chart.fill('6 8000\n10 5000\n14 3000\n20 1500'); await chart.press('Tab');
      await page.waitForTimeout(300);
    }
    const cr = await dc(() => window.detailcraft.view?.cranes || null);
    ok(cr && cr.length === 2, 'FX.1098: the view holds both cranes (' + (cr ? cr.length : cr) + ')');
    ok(cr && cr.every((c) => c.reach === 20000 && Array.isArray(c.at)), 'FX.1098: each crane has its working radius, the chart\'s last radius (20 m)');
    const drawn = await dc(() => window.detailcraft.view.overlay.children.length);
    ok(drawn >= 10, 'FX.1098: the overlay draws the masts, hook squares, radius rings and names (' + drawn + ' objects)');
    await page.click('[data-view-mode="3d"], [data-mode="3d"], button:has-text("3D")').catch(() => {});
    await page.waitForTimeout(500);
    await shot('fx1098-cranes.png');
    await page.click('[data-tab="erection"]');
    await page.click('[data-erect-play]');
    await page.waitForTimeout(2500);
    const mv = await dc(() => { const m = window.detailcraft.view.movie; return m ? { n: m.segs.length, T: m.T } : null; });
    ok(mv && mv.n >= 2 && mv.T > 0, 'FX.1098: Play in 3D view draws the boom, hook line and load in the view (' + JSON.stringify(mv) + ')');
    await shot('fx1098-play.png');
    const lbl = await page.textContent('[data-erect-play]');
    ok(/Stop/.test(lbl), 'FX.1098: the button reads Stop while it plays (' + lbl + ')');
    await page.click('[data-erect-play]');
    ok(await dc(() => window.detailcraft.view.movie === null), 'FX.1098: Stop clears the movie');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-erect-movie]')]);
    ok(/\.html$/.test(dl.suggestedFilename()), 'FX.1098: Save movie still saves the offline file');
  }
} catch (e) { fail++; console.log('  FAIL threw ' + e.message); }
ok(problems.length === 0, 'no console errors ' + problems.slice(0, 3).join(' | '));
await browser.close();
console.log(`${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
