#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 300
/**
 * browser-nametag-cable.mjs: MW.1570, the Name tag as a cable label at /lab/modelcraft: the card (Cable label, Cable diameter, Grip,
 * Cord ring), the end view, placing with and without a name, refusals in words, the plain tag unchanged, STL and print check.
 *   node tools/modelcraft-test/browser-nametag-cable.mjs      (on the lab server)
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const OUT = path.join(process.cwd(), 'tmp/shots/mw1570');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0, limited = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m + (d ? '  [' + d + ']' : '')); } else { fail++; console.log('  FAIL ' + m + (d ? '  [' + d + ']' : '')); } };
const errors = [];
const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'en-US', serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('cc-mc-my-shapes'); } catch {} });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() !== 'error' || /WebGL|GPU stall|GL_|favicon/i.test(m.text())) return; if (/429/.test(m.text())) limited++; else errors.push('console: ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 120000 });
  await page.evaluate(() => window.ccInput.setStyle('modelcraft'));
  console.log(await machine(page));
  const ev = (fn, a) => page.evaluate(fn, a);
  const frame = () => ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 80)))));
  const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
  await page.selectOption('[data-units]', 'mm');
  const tags = () => ev(() => {
    const mc = window.modelcraft, m = mc.model, c = m.context([]), I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const mm = (bb) => ({ min: bb.min.map((v) => +(v * 1000).toFixed(3)), max: bb.max.map((v) => +(v * 1000).toFixed(3)) });
    return [...c.def.insts.values()].map((i) => { const g = m.def(i.def); return { name: g.name, parts: [...g.insts.values()].map((k) => { const d = m.def(k.def); const edges = new Map(); if (d.mesh) { return { name: d.name, ...mm(m.bbox(d, k.m)), closed: true, faces: d.mesh.faceCount, verts: d.mesh.vertexCount }; } for (const f of d.faces.values()) for (const l of f.loops || [f.loop]) for (let a = 0; a < l.length; a++) { const x = l[a], y = l[(a + 1) % l.length], key = x < y ? x + '|' + y : y + '|' + x; edges.set(key, (edges.get(key) || 0) + 1); } return { name: d.name, ...mm(m.bbox(d, k.m)), faces: d.faces.size, closed: d.faces.size > 0 && [...edges.values()].every((n) => n === 2) }; }), ...mm(m.bbox(g, I)) }; });
  });
  const said = () => ev(() => document.body.innerText);
  const note = () => ev(() => document.querySelector('[data-sh-tag-size]')?.textContent || '');
  const undo = async () => { await ev(() => { window.modelcraft.model.undo(); window.modelcraft.host.changed(); }); await frame(); };
  const insert = async (n) => { await page.click('[data-sh-insert]'); await page.waitForFunction((k) => window.modelcraft.model.context([]).def.insts.size === k, n, { timeout: 30000 }).catch(() => {}); await frame(); };
  const type = async (k, v) => { await page.fill(`[data-sh-tag="${k}"]`, v); await page.press(`[data-sh-tag="${k}"]`, 'Tab'); await page.waitForTimeout(400); };
  const endInk = () => ev(() => { const c = document.querySelector('[data-sh-tag-end]'); if (!c || c.hidden || !c.offsetParent) return 0; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 200) n++; return n; });
  const look = (dir) => ev((d) => { const mc = window.modelcraft; mc.cam.fit(mc.model.bbox(), d); mc.host.changed(); }, dir);

  const btn = page.locator('[data-tool="shapes"]:visible, [data-cmd="draw.shapes"]:visible').first();
  if (await btn.count()) await btn.click(); else await ev(() => window.modelcraft.tools.set('shapes'));
  await page.waitForSelector('[data-sh-panel]');
  await page.click('[data-sh-group="starters"]');
  await page.click('[data-sh-pick="starter:nameTag"]');

  ok(await page.isVisible('[data-sh-tag="cableOn"]') && await page.isVisible('[data-sh-tag="ring"]') && await page.isChecked('[data-sh-tag="ring"]') && !(await page.isVisible('[data-sh-tag="cable"]')), 'card: Cable label off, Cord ring on, no cable rows');
  await insert(1);
  let t = await tags();
  ok(t[0]?.parts.length === 2 && t[0].min.join() === '-62,-25,0' && t[0].max.join() === '45,25,3', 'Cable label off: the plain tag as before', JSON.stringify(t[0]));
  await undo();

  // no name, cable label on
  await page.check('[data-sh-tag="cableOn"]');
  await page.waitForSelector('[data-sh-tag="cable"]');
  ok(!(await page.isChecked('[data-sh-tag="ring"]')) && await page.inputValue('[data-sh-tag="cable"]') === '5 mm' && await page.inputValue('[data-sh-tag="grip"]') === '20', 'Cable label on: 5 mm, grip 20, Cord ring off', await page.inputValue('[data-sh-tag="cable"]'));
  await page.waitForSelector('[data-sh-tag-end]:not([hidden])', { timeout: 30000 }); await frame();
  ok(await endInk() > 500, 'no name: the card draws the end view', String(await endInk()));
  ok(/short end/.test(await said()), 'the card says how to print it');
  await insert(1);
  t = await tags(); let p = t[0]?.parts || [];
  ok(p.length === 1 && p[0].closed && p[0].min[2] === 0 && p[0].max[0] === 45 && p[0].min[0] === -45, 'no name: one closed solid, 90 mm long, on z = 0', JSON.stringify(p));
  await look([-0.8, -0.35, 0.15]); await frame(); await shot('1-noname-end');
  await undo();
  ok((await tags()).length === 0, 'one Undo takes it away');

  await page.fill('[data-sh-tag="name"]', 'USB-C'); await page.waitForTimeout(500);
  const dashed = await ev(() => { const c = document.querySelector('[data-sh-tag-end]'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 150 && d[i] > 200 && d[i + 1] > 100 && d[i + 1] < 200 && d[i + 2] < 120) n++; return n; });
  ok(dashed > 20, 'the end view shows the cable dashed in the bore', String(dashed));
  await shot('2-card');
  await page.locator('[data-sh-tag-view]').screenshot({ path: path.join(OUT, '2b-preview.png') });
  await insert(1);
  t = await tags(); p = t[0]?.parts || [];
  ok(p.length === 2 && p[0].closed && p[1].closed && p[0].min[2] === 0, 'USB-C: plate with clip and the name, both closed', JSON.stringify(p));
  ok(p[1] && Math.abs(p[1].min[2] - p[0].max[2]) < 1e-3 && Math.abs(p[1].max[2] - p[1].min[2] - 1) < 1e-3, 'the name stands 1 mm on the lifted plate');
  await look([-0.5, -0.7, 0.4]); await frame(); await shot('3-usbc');
  await ev(() => document.querySelector('[data-export="print3d"]').click());
  await page.waitForSelector('[data-print-ok]', { timeout: 90000 });
  const pc = await ev(() => { const v = document.querySelector('[data-print-ok]'); return { ok: v.dataset.printOk, text: v.textContent }; });
  ok(pc.ok === '1', 'the print check passes (closed)', pc.text);
  await shot('4-print');
  const stlBtn = page.getByRole('button', { name: /STL/ }).last();
  if (await stlBtn.count()) {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }).catch(() => null), stlBtn.click()]);
    if (dl) {
      const b = fs.readFileSync(await dl.path()), n = b.readUInt32LE(80), E = new Map();
      for (let i = 0; i < n; i++) { const o = 84 + i * 50 + 12; const k = [0, 1, 2].map((v) => [0, 4, 8].map((a) => Math.round(b.readFloatLE(o + v * 12 + a) * 1000)).join(',')); for (let j = 0; j < 3; j++) { const e = k[j] + '>' + k[(j + 1) % 3]; E.set(e, (E.get(e) || 0) + 1); } }
      ok(n > 100 && [...E].every(([e, c]) => { const [a, z] = e.split('>'); return E.get(z + '>' + a) === c; }), 'the STL download is closed', `${n} triangles, ${dl.suggestedFilename()}`);
    } else ok(false, 'an STL download');
  } else ok(false, 'an STL button in the print dialog');
  await page.keyboard.press('Escape'); await ev(() => document.querySelectorAll('.modal.show [data-bs-dismiss="modal"], dialog[open] [data-close]').forEach((x) => x.click())); await frame();
  // the pose the help names: Entity info, Turn by 90 about the green axis, then the print check again
  await page.fill('#mc-turnby', '90'); await page.selectOption('#mc-turnaxis', '1'); await page.click('#mc-turn'); await frame();
  await ev(() => document.querySelector('[data-export="print3d"]').click());
  await page.waitForSelector('[data-print-ok]', { timeout: 90000 });
  const pose = await ev(() => document.querySelector('[data-print-ok]').closest('.modal, dialog, .mc-dialog')?.textContent.replace(/\s+/g, ' ') || document.querySelector('[data-print-ok]').parentElement.textContent);
  console.log('  (print check, on end) ' + pose.slice(0, 700));
  ok(/10\.1 × 50 × 90 mm/.test(pose), 'Turn by 90, green: the tag stands on a short end, 90 mm tall');
  ok(!/overhang/i.test(pose), 'on a short end the print check reports no overhang');
  await shot('4b-print-on-end');
  await page.keyboard.press('Escape'); await ev(() => document.querySelectorAll('.modal.show [data-bs-dismiss="modal"], dialog[open] [data-close]').forEach((x) => x.click())); await frame();
  await undo(); await undo();
  await ev(() => window.modelcraft.tools.set('shapes')); await page.waitForSelector('[data-sh-panel]');

  for (const d of ['2 mm', '15 mm']) {
    await type('cable', d);
    ok(/Plate/.test(await note()) && await endInk() > 200, `cable ${d}: built`, await note());
    await insert(1); t = await tags();
    ok(t[0]?.parts[0]?.closed && t[0].min[2] === 0, `cable ${d}: placed, closed, on z = 0`);
    await undo();
  }
  await type('cable', '16 mm');
  ok(/at most 15 mm/.test(await note()) && !(await endInk()), 'cable 16 mm is refused in words', await note());
  await page.click('[data-sh-insert]'); await page.waitForTimeout(600);
  ok((await tags()).length === 0, 'and nothing is placed');
  await type('cable', '5 mm');
  await type('grip', '60');
  ok(/opening under|5 to 40/.test(await note()), 'grip 60 is refused in words', await note());
  await type('grip', '20');
  await page.check('[data-sh-tag="ring"]'); await page.waitForTimeout(500);
  await insert(1); t = await tags(); p = t[0]?.parts || [];
  ok(p.length === 3 && p[1].min[2] > 6 && Math.abs(p[1].max[0] - p[0].min[0] - 1) < 1e-3, 'Cord ring ticked: the ring at plate height, overlapping by 1 mm', JSON.stringify(p[1]));
  await undo();
  await page.uncheck('[data-sh-tag="cableOn"]'); await page.waitForTimeout(400);
  ok(await page.isChecked('[data-sh-tag="ring"]') && !(await endInk()), 'Cable label off: Cord ring on again, no end view');
  await page.fill('[data-sh-tag="name"]', '');
  await insert(1); t = await tags();
  ok(t[0]?.parts.length === 2 && t[0].max.join() === '45,25,3', 'and the plain tag is placed as before');
  await shot('5-end');
  ok(errors.length === 0, 'no console errors', errors.slice(0, 4).join(' | '));
} catch (e) {
  fail++; console.log('  FAIL threw: ' + e.stack);
} finally {
  await browser.close();
}
console.log(`429 rate-limit console lines set aside: ${limited}`);
console.log(`browser-nametag-cable: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
