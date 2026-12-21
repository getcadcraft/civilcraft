#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-manufacture.mjs — PartCraft's Manufacture workspace in headless Chromium, by clicks: the flange, a new setup,
 * Face, Pocket (the disc top picked in the view, step-down typed), Drill (the eight bolt holes picked), Contour (the
 * Ø200 rim picked), toolpaths and the stock simulated in the compute worker with no gouges, playback, the stock
 * overlay, GRBL G-code downloaded and read back by test-cam.mjs's parser (hole points at the bolt circle, depths,
 * arcs), the study saved in the part, one toolbar row at 1440 px, back to Design, no console errors.
 *   node tools/partcraft-test/browser-manufacture.mjs --sheet --remote  (0.16 MW.902: the operator's setup sheet; on the lab URL)
 *   node tools/partcraft-test/browser-manufacture.mjs --hold    (0.16 MW.901: Post and Send held when the checks found something; on the lab URL)
 *   node tools/partcraft-test/browser-manufacture.mjs --copy    (0.16 MW.900: copy, paste, New operation after, Copy settings from; two windows)
 *   node tools/partcraft-test/browser-manufacture.mjs --order   (0.15 MW.721: operations ordered by tool, on the lab URL)
 *   node tools/partcraft-test/browser-manufacture.mjs --manual  (0.15 MW.725: a manual G-code step between operations, on the lab URL)
 *   node tools/partcraft-test/browser-manufacture.mjs --pattern (0.15 MW.727: a setup's operations cut again at more places, on the lab URL)
 *   node tools/partcraft-test/browser-manufacture.mjs [--state /tmp/claude-0/pc-browser-state.json] [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, tool, shot, F } = h;
  const { parseGcode } = await import('./test-cam.mjs');
  const rows = () => page.evaluate(() => new Set([...document.querySelectorAll('.pc-tools [role=group]')].filter((g) => !g.hidden).map((g) => g.offsetTop)).size);
  const choose = async (id) => { await page.selectOption('[data-workspace]', id); await page.waitForFunction((id) => window.partcraft.workspace === id, id); };
  // a screen point on face `name` (or every face matching a pattern): candidate world points projected, kept when the view picks that face
  const facePoints = (sel) => page.evaluate(({ sel }) => {
    const pcw = window.partcraft, view = pcw.view, THREE = pcw.host.THREE, rg = pcw.regen;
    const re = new RegExp(sel.re);
    const out = [];
    rg.faces.forEach((f, i) => {
      if (!re.test(f.name)) return;
      const cands = [];
      if (f.type === 'cylinder') { const c = f.axis.o; for (let a = 0; a < 360; a += 15) for (const y of sel.ys) cands.push([c[0] + f.r * Math.cos(a * Math.PI / 180), y, c[2] + f.r * Math.sin(a * Math.PI / 180)]); }
      else for (const [r, a] of sel.polar) cands.push([r * Math.cos(a * Math.PI / 180), f.o[1], r * Math.sin(a * Math.PI / 180)]);
      const rect = view.canvas.getBoundingClientRect();
      for (const w of cands) {
        const v = new THREE.Vector3(...w).project(view.camera);
        const x = rect.left + (v.x + 1) / 2 * rect.width, y = rect.top + (1 - v.y) / 2 * rect.height;
        if (x < rect.left + 4 || y < rect.top + 4 || x > rect.right - 4 || y > rect.bottom - 4) continue;
        const hit = view.pickAt(x, y, { edges: false });
        if (hit && hit.kind === 'face' && hit.face === i) { out.push({ name: f.name, x, y }); break; }
      }
    });
    return out;
  }, { sel });
  const waitResult = () => page.waitForFunction(() => !!document.querySelector('[data-mgouges]') && !/Generating/.test(document.querySelector('[data-mprogram]')?.textContent || ''), null, { timeout: 180000 });


  console.log('\n== manufacture: setup and operations by clicks');
  await pc(() => window.partcraft.exactReady());
  await pc((t) => window.partcraft.openText(t, 'Flange.partcraft.json'), JSON.stringify(F.flange().part));
  await built();
  await choose('manufacture');
  await page.click('[data-mnew]');
  await page.waitForFunction(() => !!window.partcraft.part.studies?.manufacture);
  ok(await rows() === 1, 'Manufacture: the toolbar is one row at 1440 px');
  ok(await page.isVisible('[data-mtab="setup"][aria-pressed="true"]'), 'New setup opens the Setup tab');
  await page.click('[data-mtab="ops"]');
  await tool('manufacture-face');
  await page.waitForSelector('[data-mop]');
  // pocket: the disc top face (around the hub), picked in the view
  await tool('manufacture-pocket');
  await page.waitForSelector('[data-mpick][aria-pressed="true"]');
  const disc = await facePoints({ re: '^f2\\.side:l17$', polar: [[62, -90], [62, 90], [62, 0], [62, 180], [88, -60], [88, 120]], ys: [] });
  ok(disc.length === 1, 'the disc top face is found on screen');
  await page.mouse.click(disc[0].x, disc[0].y);
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops[1]?.geo.faces.length === 1);
  await page.fill('[data-mparam="stepdown"]', '10');
  await page.press('[data-mparam="stepdown"]', 'Tab');
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops[1].params.stepdown === 10);
  await page.click('[data-mpick]');
  ok((await pc(() => window.partcraft.part.studies.manufacture.ops[1].geo.faces[0].name)) === 'f2.side:l17', 'Pocket: the disc top picked by a click, step-down 10 typed');
  // drill: the eight bolt holes
  await tool('manufacture-drill');
  await page.waitForSelector('[data-mpick][aria-pressed="true"]');
  // the Top view (Views menu), then each hole's rim clicked (a rim means its hole)
  await page.click('[data-views-menu] summary');
  await page.click('[data-cmd="view-top"]');
  await page.waitForTimeout(200);
  const holes = await page.evaluate(() => {
    const pcw = window.partcraft, view = pcw.view, THREE = pcw.host.THREE, rg = pcw.regen;
    const rect = view.canvas.getBoundingClientRect(), out = [];
    rg.faces.forEach((f, i) => {
      if (!/^f4\.wall/.test(f.name)) return;
      for (let a = 0; a < 360; a += 20) {
        const w = [f.axis.o[0] + 7 * Math.cos(a * Math.PI / 180), 30, f.axis.o[2] + 7 * Math.sin(a * Math.PI / 180)];
        const v = new THREE.Vector3(...w).project(view.camera);
        const x = rect.left + (v.x + 1) / 2 * rect.width, y = rect.top + (1 - v.y) / 2 * rect.height;
        const hit = view.pickAt(x, y);
        if (hit && hit.kind === 'edge' && hit.edge >= 0 && rg.edges[hit.edge].faces.includes(f.name)) { out.push({ name: f.name, x, y }); break; }
      }
    });
    return out;
  });
  for (const p of holes) { await page.mouse.click(p.x, p.y); await page.waitForTimeout(60); }
  await page.waitForFunction((n) => window.partcraft.part.studies.manufacture.ops[2]?.geo.faces.length === n, holes.length);
  await page.keyboard.press('Escape');
  ok(holes.length === 8, `Drill: all 8 bolt holes picked by clicking their rims in the Top view (${holes.length})`);
  await page.click('[data-views-menu] summary');
  await page.click('[data-cmd="view-iso"]');
  await page.waitForTimeout(200);
  // contour: the Ø200 rim
  await tool('manufacture-contour');
  await page.waitForSelector('[data-mpick][aria-pressed="true"]');
  const rim = await facePoints({ re: '^f2\\.side:l13$', ys: [15, 5, 25] });
  await page.mouse.click(rim[0].x, rim[0].y);
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops[3]?.geo.faces.length === 1);
  await page.fill('[data-mparam="stepdown"]', '10');
  await page.press('[data-mparam="stepdown"]', 'Tab');
  await page.click('[data-mpick]');
  const ops = await pc(() => window.partcraft.part.studies.manufacture.ops.map((o) => o.type).join(','));
  ok(ops === 'face,pocket,drill,contour', 'four operations in order: ' + ops);
  // a bad pick is refused with a reason
  await page.click('[data-mop]:nth-child(3)');
  await page.click('[data-mpick]');
  await page.mouse.click(disc[0].x, disc[0].y);
  await page.waitForTimeout(150);
  ok(/round holes/.test(await h.statusText()) && (await pc(() => window.partcraft.part.studies.manufacture.ops[2].geo.faces.length)) === 8, 'Drill refuses a flat face, saying it takes round holes');
  await page.keyboard.press('Escape');

  console.log('\n== manufacture: simulate, playback, post');
  await tool('manufacture-simulate');
  await waitResult();
  const flags = await page.evaluate(() => [...document.querySelectorAll('[data-mop] .pc-node-flag')].map((n) => n.textContent));
  ok(flags.every((f) => /moves|note/.test(f)), 'every operation has a toolpath: ' + flags.join(', '));
  const g = await page.getAttribute('[data-mgouges]', 'data-mgouges');
  ok(g === '0', 'the simulated program cuts no gouges into the flange');
  const secs = Number(await page.getAttribute('[data-mtime]', 'data-mtime'));
  ok(secs > 60, `cycle time shown (${Math.round(secs / 60)} min)`);
  const ov = await pc(() => [...window.partcraft.view.overlays.keys()].sort().join(','));
  ok(/manufacture-paths/.test(ov) && /manufacture-stock/.test(ov), 'toolpaths and the simulated stock drawn as overlays: ' + ov);
  ok(await page.isEnabled('.pc-tools [data-cmd="manufacture-post"]'), 'the toolbar Post button is on once toolpaths exist');
  await page.focus('[data-mplay]');
  await page.keyboard.press('End');
  await page.waitForTimeout(100);
  ok(/Segment \d+ of \d+/.test(await page.textContent('[data-mwhere]')) && (await pc(() => window.partcraft.view.overlays.has('manufacture-tool'))), 'playback: the tool shown at the last segment');
  // 0.14 MW.602: the simulation in a window of its own
  console.log('\n== manufacture: the simulation in a window');
  const { opNameAt, opSpans } = await import('../../public_html/assets/apps/partcraft/dev/cam-simwin.js');
  const fake = [{ op: 'a' }, { op: 'a' }, { op: 'b' }];
  ok(opNameAt(fake, 0, (i) => i) === '' && opNameAt(fake, 2, (i) => 'N' + i) === 'Na' && opNameAt(fake, 3, (i) => 'N' + i) === 'Nb' && opSpans(fake, (i) => i).length === 2, 'position -> operation name mapping');
  await page.click('[data-msimwin-open]');
  await page.waitForSelector('[data-msimwin] canvas');
  ok(await pc(() => window.partcraft.view.canvas.isConnected) && (await page.$$('[data-msimwin]')).length === 1, 'Open in a window: the window is there and the main view is still on the page');
  await page.waitForFunction(() => !!document.querySelector('[data-msimwin-bar]') && Number(document.querySelector('[data-msimwin-bar]').max) > 10);
  const names = await page.evaluate(() => {
    const root = document.querySelector('[data-msimwin]'), bar = root.querySelector('[data-msimwin-bar]'), seen = [];
    for (let k = 1; k <= Number(bar.max); k += 61) { bar.value = String(k); bar.dispatchEvent(new Event('input', { bubbles: true })); const n = root.querySelector('[data-msimwin-where]').dataset.op; if (n && !seen.includes(n)) seen.push(n); }
    return seen;
  });
  const ip = names.findIndex((n) => /pocket/i.test(n)), ic = names.findIndex((n) => /contour/i.test(n));
  ok(ip >= 0 && ic > ip, 'the position bar names the operations in order: ' + names.join(' > '));
  await page.evaluate(() => { const b = document.querySelector('[data-msimwin-bar]'); b.value = '0'; b.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.click('[data-msimwin-play]');
  await page.waitForFunction(() => Number(document.querySelector('[data-msimwin-where]').dataset.k) > 3, null, { timeout: 15000 });
  await page.click('[data-msimwin-play]');
  const k1 = Number(await page.getAttribute('[data-msimwin-where]', 'data-k'));
  await page.click('[data-msimwin-fwd]');
  ok(Number(await page.getAttribute('[data-msimwin-where]', 'data-k')) === k1 + 1, 'Play moved the tool, Forward moved one move');
  const pix = await page.evaluate(() => { const c = document.querySelector('[data-msimwin-canvas]'), t = document.createElement('canvas'); t.width = c.width; t.height = c.height; const x = t.getContext('2d'); x.drawImage(c, 0, 0); const d = x.getImageData(0, 0, t.width, t.height).data; const set = new Set(); for (let i = 0; i < d.length; i += 400) set.add(d[i] + ',' + d[i + 1] + ',' + d[i + 2]); return set.size; });
  ok(pix > 5, 'the window draws its own 3D view (' + pix + ' colors)');
  await shot('manufacture-simwindow');
  // change the pocket in the main view: the window says Changed, Run again updates it
  await page.click('[data-mop]:nth-child(2)');
  const before = await page.textContent('[data-msimwin-time]');
  await page.fill('[data-mparam="stepdown"]', '6');
  await page.press('[data-mparam="stepdown"]', 'Tab');
  await page.waitForSelector('[data-msimwin-stale]:not([hidden])');
  ok(/run again/i.test(await page.textContent('[data-msimwin-stale]')), 'after the pocket changed the window says Changed: run again');
  await page.waitForFunction(() => !/Generating/.test(document.querySelector('[data-mprogram]')?.textContent || ''));
  await page.click('[data-msimwin-again]');
  await page.waitForSelector('[data-msimwin-stale][hidden]', { state: 'attached' });
  const after = await page.textContent('[data-msimwin-time]');
  ok(after !== before, `Run again updated the cut (cycle ${before} -> ${after})`);
  // the place is kept: the saved place is read back when Manufacture is entered again
  const hb = await page.locator('[data-msimwin] .pc-simwin-head').boundingBox();
  await page.mouse.move(hb.x + 40, hb.y + 10); await page.mouse.down(); await page.mouse.move(hb.x + 100, hb.y - 40, { steps: 5 }); await page.mouse.up();
  const moved = await page.evaluate(() => { const r = document.querySelector('[data-msimwin]').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width)]; });
  ok(moved[0] !== 270 || moved[1] !== 390, 'dragging the title moved the window: ' + moved.join(','));
  await choose('design');
  ok((await page.$$('[data-msimwin]')).length === 0, 'leaving Manufacture takes the window away');
  await choose('manufacture');
  await page.waitForSelector('[data-msimwin]');
  const back = await page.evaluate(() => { const r = document.querySelector('[data-msimwin]').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width)]; });
  ok(back.join() === moved.join(), 'back in Manufacture the window is where it was: ' + back.join(','));
  await page.click('[data-msimwin-close]');
  ok((await page.$$('[data-msimwin]')).length === 0 && JSON.parse(await page.evaluate(() => localStorage.getItem('pc.mfg.simwin'))).open === false, 'Close closes it and it stays closed');
  await page.click('[data-mop]:nth-child(2)');
  await page.fill('[data-mparam="stepdown"]', '10');
  await page.press('[data-mparam="stepdown"]', 'Tab');
  await page.waitForTimeout(400);
  await waitResult();
  await shot('manufacture-flange');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-mpost]')]);
  const file = path.join(h.OUT, 'flange-grbl.nc');
  await dl.saveAs(file);
  const text = fs.readFileSync(file, 'utf8');
  ok(dl.suggestedFilename().endsWith('.nc') && /^\(Generated by PartCraft, lab build - verify before running\)/.test(text) && !/G8[13]|M6|^N\d/m.test(text), `GRBL file downloaded (${dl.suggestedFilename()}): header, no canned cycles, no M6`);
  // 0.8 EG.40 (part_PART_3): with Studio's dialog and bridge present (a stand-in here), "Send to a machine…" hands the same program over, upload only
  ok(!(await page.$('[data-msend]')), 'without Studio\'s machines there is no Send button');
  await pc(() => { window.__sent = null; window.cadcraftDesktop = { ...(window.cadcraftDesktop || {}), machines: {} }; window.ccSendToMachine = async (job) => { window.__sent = { app: job.app, kind: job.kind, name: job.files[0].name, text: new TextDecoder().decode(job.files[0].bytes), start: job.start }; return { ok: true, sent: 1 }; }; window.partcraft.host.renderPanel(); });
  await page.waitForSelector('[data-msend]');
  await page.click('[data-msend]');
  await page.waitForFunction(() => !!window.__sent);
  const sent = await pc(() => window.__sent);
  ok(sent.app === 'partcraft' && sent.kind === 'gcode' && sent.name === dl.suggestedFilename() && sent.text === text && !sent.start, `Send to a machine… hands ${sent.name} (the same program) to Studio's dialog, never asking to start it`);
  await pc(() => { delete window.ccSendToMachine; window.partcraft.host.renderPanel(); });
  const got = parseGcode(text);
  ok(!got.err && got.moves.length > 500 && got.moves.some((m) => m.k === 'arc'), `the downloaded G-code parses: ${got.moves.length} moves, arcs included`);
  const bottoms = new Map();
  for (const m of got.moves) if (m.k === 'feed' && Math.abs(m.a[0] - m.b[0]) < 1e-9 && Math.abs(m.a[1] - m.b[1]) < 1e-9) { const k = m.b[0].toFixed(3) + ',' + m.b[1].toFixed(3); bottoms.set(k, Math.min(bottoms.get(k) ?? 0, m.b[2])); }
  const tip = 7 / Math.tan(59 * Math.PI / 180);
  const want = Array.from({ length: 8 }, (_, k) => [102 + 75 * Math.cos(k * Math.PI / 4), 102 + 75 * Math.sin(k * Math.PI / 4)]);
  const hit = want.filter((w) => [...bottoms].some(([k, z]) => { const [x, y] = k.split(',').map(Number); return Math.hypot(x - w[0], y - w[1]) < 1e-3 && Math.abs(z - (-82 - tip)) < 1e-3; }));
  ok(hit.length === 8, 'G-code drills all 8 bolt holes at the bolt circle to −82 − tip (through, full diameter)');
  ok(Math.min(...got.moves.map((m) => m.b[2])) < -81.9, 'the contour goes through the bottom (breakthrough 1 mm)');
  const saved = await pc(() => JSON.parse(JSON.stringify(window.partcraft.part)).studies.manufacture.ops.length);
  ok(saved === 4, 'the study is saved in the part (4 operations)');
  await choose('design');
  ok(await pc(() => window.partcraft.view.overlays.size === 0), 'back in Design: the overlays are gone');
  ok(h.problems.length === 0, 'manufacture: no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
}

/**
 * 0.14 MW.472: tabs by hand, ramp with tabs, a finish pass, the finished part. A 120 x 80 x 12 plate in an 18 mm board (stock 10 round,
 * 1 over, 5 under), Contour outside, 4 tabs: drag one to the middle of a short side, click the outline for a fifth, select one and press
 * Delete, drag one onto a corner (refused); ramp on (lead-in 0); finish pass 0.3; simulate to the end, Show finished part, Play; save, reopen.
 */
/** 0.14 MW.308: open lines of edges, the steady ramp, a side for each outline, the chain pick. */
export async function runOpen(h) {
  const { page, ok, pc, built, tool, shot } = h;
  const { parseGcode } = await import('./test-cam.mjs');
  const wait = (ms = 200) => page.waitForTimeout(ms);
  const choose = async (id) => { await page.selectOption('[data-workspace]', id); await page.waitForFunction((id) => window.partcraft.workspace === id, id); };
  const waitResult = async () => { await wait(500); await page.waitForFunction(() => !!document.querySelector('[data-mgouges]') && !/Generating/.test(document.querySelector('[data-mprogram]')?.textContent || ''), null, { timeout: 180000 }); };
  const post = async (name) => { const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-mpost]')]); const file = path.join(h.OUT || 'tmp/shots/partcraft', name); fs.mkdirSync(path.dirname(file), { recursive: true }); await dl.saveAs(file); return fs.readFileSync(file, 'utf8'); };
  const param = async (k, v) => { const el = page.locator(`[data-mparam="${k}"]`); if (typeof v === 'boolean') { if ((await el.isChecked()) !== v) await el.click(); } else if (typeof v === 'string' && (await el.evaluate((n) => n.tagName)) === 'SELECT') await el.selectOption(v); else { await el.fill(String(v)); await el.press('Tab'); } await wait(150); };
  const cuts = (g) => { const r = parseGcode(g); return r.moves.filter((m) => m.k !== 'rapid' && m.b[2] < 0); };
  const bb = (ms) => { const xs = ms.map((m) => m.b[0]), ys = ms.map((m) => m.b[1]); return { w: Math.max(...xs) - Math.min(...xs), d: Math.max(...ys) - Math.min(...ys), x0: Math.min(...xs), y0: Math.min(...ys) }; };
  const study = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.studies.manufacture)));

  console.log('\n== MW.308: a 120 x 80 x 12 plate with rounded corners and two holes');
  const json = await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Plate');
    const a = S.newSketch(); const r = S.addRect(a, [0, 0], [120, 80]);
    const corners = a.entities.filter((e) => e.type === 'line').map((e) => e.p1);
    for (const c of corners) { try { S.filletCorner(a, c, 8); } catch (e) { /* the corner is already rounded */ } }
    S.addCircle(a, [30, 40], 6); S.addCircle(a, [90, 40], 6);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 12 });
    return JSON.stringify(part);
  });
  await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), json);
  await built();
  await choose('manufacture');
  await page.click('[data-mnew]');
  await page.waitForFunction(() => !!window.partcraft.part.studies?.manufacture);
  await page.click('[data-mtab="ops"]');
  await tool('manufacture-contour');
  await page.waitForSelector('[data-mpick][aria-pressed="true"]');
  // the top edges: every edge whose points all stand at the highest level along the tool axis
  const top = await pc(() => {
    const rg = window.partcraft.regen, up = 1;   // the default setup looks along +Y
    const ymax = Math.max(...rg.edges.flatMap((e) => [e.a[up], e.b[up]]));
    return { up, edges: rg.edges.map((e, i) => ({ i, type: e.type, a: e.a, at: e.at, b: e.b })).filter((e) => [e.a, e.at, e.b].every((p) => Math.abs(p[up] - ymax) < 1e-6)) };
  });
  ok(top.edges.length >= 8, `the top outline has ${top.edges.length} edges (lines and corner arcs)`);
  const ptOf = (w) => pc((w) => { const v = window.partcraft.view, T = window.partcraft.host.THREE, r = v.canvas.getBoundingClientRect(), q = new T.Vector3(...w).project(v.camera); return { x: r.left + (q.x + 1) / 2 * r.width, y: r.top + (1 - q.y) / 2 * r.height }; }, w);
  const clickEdge = async (e, alt = false) => {
    for (const w of [e.at, e.a.map((v, k) => (v * 0.8 + e.b[k] * 0.2)), e.a.map((v, k) => (v * 0.2 + e.b[k] * 0.8))]) {
      const q = await ptOf(w);
      const hit = await pc((q) => { const hit = window.partcraft.view.pickAt(q.x, q.y); return hit && hit.kind === 'edge' ? hit.edge : -1; }, q);
      if (hit !== e.i) continue;
      if (alt) await page.keyboard.down('Alt');
      await page.mouse.click(q.x, q.y);
      if (alt) await page.keyboard.up('Alt');
      await wait(300);
      return true;
    }
    return false;
  };
  const nEdges = () => pc(() => window.partcraft.part.studies.manufacture.ops[0].geo.edges.length);
  // 4: Alt-click one edge of the rounded outline: the whole tangent loop
  const arcEdge = top.edges.find((e) => e.type === 'circle' && Math.hypot(e.a[0] - e.b[0], e.a[1] - e.b[1], e.a[2] - e.b[2]) < 30 && Math.hypot(e.a[0] - e.b[0], e.a[1] - e.b[1], e.a[2] - e.b[2]) > 1);
  const lineEdge = top.edges.find((e) => e.type === 'line');
  ok(await clickEdge(lineEdge, true), '4: Alt-click on one edge of the rounded outline');
  await wait(400);
  ok((await nEdges()) === 8, `4: the whole tangent loop is picked: ${await nEdges()} edges (4 lines and 4 corner arcs, the holes left alone)`);
  await shot('mw308-chain');
  // 1: three connected edges that do not close: line, corner arc, line
  await pc(() => { const st = JSON.parse(JSON.stringify(window.partcraft.part.studies.manufacture)); st.ops[0].geo.edges = []; window.partcraft.host.setStudy('manufacture', st, 'clear'); });
  await wait(300);
  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-4;
  const arc = top.edges.find((e) => e.type === 'circle' && e.a[0] !== e.b[0] && top.edges.some((l) => l.type === 'line' && (near(l.a, e.a) || near(l.b, e.a))) && top.edges.some((l) => l.type === 'line' && (near(l.a, e.b) || near(l.b, e.b))));
  const l1 = top.edges.find((l) => l.type === 'line' && (near(l.a, arc.a) || near(l.b, arc.a))), l2 = top.edges.find((l) => l.type === 'line' && (near(l.a, arc.b) || near(l.b, arc.b)));
  ok((await clickEdge(l1)) && (await clickEdge(arc)) && (await clickEdge(l2)), '1: three connected edges clicked: a line, a corner arc, a line');
  ok((await nEdges()) === 3, `1: three edges picked (${await nEdges()})`);
  await page.click('[data-mpick]');
  await tool('manufacture-simulate');
  await waitResult();
  const err1 = await page.evaluate(() => (document.querySelector('.pc-msg.is-error')?.textContent || '').trim());
  ok(!err1, '1: Contour accepts the edges that do not close' + (err1 ? ' (' + err1 + ')' : ''));
  const R = (await study()).tools[0].d / 2;
  const run = async (side, extra = {}, name = 'open-' + side) => { await param('openSide', side); for (const [k, v] of Object.entries(extra)) await param(k, v); await tool('manufacture-simulate'); await waitResult(); return post(name + '.nc'); };
  await param('lead', 0);
  const gL = await run('left'); await shot('mw308-open-left');
  const gR = await run('right'), gO = await run('on');
  const L = bb(cuts(gL)), Rr = bb(cuts(gR)), On = bb(cuts(gO));
  const spans = [Math.abs(Rr.w - L.w), Math.abs(Rr.d - L.d)];
  ok(spans.every((v) => Math.abs(v - 2 * R) < 0.2), `1: Left and Right stand on either side of the line by the tool radius ${R}: the two paths differ by ${spans.map((v) => v.toFixed(3)).join(' and ')} (2R = ${2 * R})`);
  ok(On.w > Math.min(L.w, Rr.w) - 1e-6 && On.w < Math.max(L.w, Rr.w) + 1e-6 && Math.abs(Math.abs(On.w - L.w) - R) < 0.2, `1: On the line lies between them (width ${On.w.toFixed(3)} against ${L.w.toFixed(3)} and ${Rr.w.toFixed(3)})`);
  const first = (g) => cuts(g)[0].b, firstRev = (await run('left', { reverse: true }, 'open-left-rev'));
  const f0 = first(gL), f1 = first(firstRev);
  ok(Math.hypot(f0[0] - f1[0], f0[1] - f1[1]) > 40, `1: Reverse starts the path at the other end of the line (${f0.slice(0, 2).map((v) => v.toFixed(1))} against ${f1.slice(0, 2).map((v) => v.toFixed(1))})`);
  await param('reverse', false);
  await shot('mw308-open-reverse');
  // the steady ramp on the open line
  const gSteady = await run('left', { steady: true, stepdown: 1.5 }, 'open-steady');
  const zsOpen = parseGcode(gSteady).moves.map((m) => m.b[2]);
  ok(Math.min(...zsOpen) === Math.min(...parseGcode(gL).moves.map((m) => m.b[2])), '1: steady ramp on the open line reaches the same bottom');
  await param('steady', false);
  // 2: a closed outline, ramp all the way down
  await pc((w) => { const st = JSON.parse(JSON.stringify(window.partcraft.part.studies.manufacture)), rg = window.partcraft.regen; const f = rg.faces.find((x) => x.type === 'plane' && x.n && x.n[w] > 0.99 && x.o[w] > 5); st.ops[0].geo.edges = []; st.ops[0].geo.faces = [{ name: f.name, at: f.at.map((v) => +v.toFixed(6)) }]; window.partcraft.host.setStudy('manufacture', st, 'face'); }, top.up);
  await wait(300);
  await param('lead', 0); await param('stepdown', 3);
  await tool('manufacture-simulate'); await waitResult();
  const gStep = await post('closed-stepped.nc');
  const repA = await page.evaluate(() => (document.querySelector('[data-mgouges]')?.textContent || ''));
  await param('steady', true);
  await tool('manufacture-simulate'); await waitResult();
  const gSt = await post('closed-steady.nc');
  await shot('mw308-steady');
  const mv = parseGcode(gSt).moves, mvA = parseGcode(gStep).moves;
  const rapUp = (ms) => ms.filter((m, i) => m.k === 'rapid' && i > 6 && i < ms.length - 4 && m.b[2] > m.a[2] + 0.5 && m.b[2] < 4).length;
  let rises = 0, prev = null;
  for (const m of mv) { if (m.k === 'rapid') { prev = null; continue; } if (prev !== null && m.b[2] > prev + 1e-9) rises++; prev = m.b[2]; }
  ok(rises === 0, `2: steady ramp: the cut never rises (${rises}), no retract between levels (rapids up: steady ${rapUp(mv)}, stepped ${rapUp(mvA)})`);
  ok(Math.min(...mv.map((m) => m.b[2])) === Math.min(...mvA.map((m) => m.b[2])), '2: steady ramp ends at the same depth as the stepped cut');
  const repB = await page.evaluate(() => (document.querySelector('[data-mgouges]')?.textContent || ''));
  ok(repA && repB && !/gouge[^0]*[1-9]/i.test(repB), '2: the stock simulation of the steady ramp runs with no gouge (' + repB.trim().slice(0, 60) + ')');
  await param('steady', false);
  // 3: one operation with the outer outline and two holes: a side for each in the list
  await pc(() => { const st = JSON.parse(JSON.stringify(window.partcraft.part.studies.manufacture)), rg = window.partcraft.regen; const cyl = rg.faces.filter((x) => x.type === 'cylinder' && x.r < 7); st.ops[0].geo.faces.push(...cyl.map((f) => ({ name: f.name, at: f.at.map((v) => +v.toFixed(6)) }))); window.partcraft.host.setStudy('manufacture', st, 'holes'); });
  await wait(300); await tool('manufacture-simulate'); await waitResult();
  const sel = page.locator('[data-moutlineside]');
  ok((await sel.count()) === 3, `3: the list shows ${await sel.count()} outlines (the plate and two holes), each with its own side`);
  const sidesNow = await page.evaluate(() => [...document.querySelectorAll('[data-moutlineside]')].map((s) => s.value));
  const infoNow = await page.evaluate(() => [...document.querySelectorAll('[data-moutline]')].map((s) => s.textContent));
  await shot('mw308-sides');
  const gAuto = await post('sides-auto.nc');
  await sel.nth(1).selectOption('outside'); await wait(300); await tool('manufacture-simulate'); await waitResult();
  const gHole = await post('sides-hole-outside.nc');
  ok(gHole !== gAuto, '3: setting a hole to Outside in the list changes the program');
  ok(JSON.stringify((await study()).ops[0].geo.sides) !== undefined && (await study()).ops[0].geo.sides[1] === 'outside', '3: the choice is saved on the operation beside the picks (' + JSON.stringify((await study()).ops[0].geo.sides) + ')');
  await sel.nth(1).selectOption(''); await wait(200);
  // 5: an older part: no sides, no new params
  const old = await pc(() => { const st = JSON.parse(JSON.stringify(window.partcraft.part.studies.manufacture)); delete st.ops[0].geo.sides; for (const k of ['openSide', 'reverse', 'steady']) delete st.ops[0].params[k]; const p = JSON.parse(JSON.stringify(window.partcraft.part)); p.studies.manufacture = st; return JSON.stringify(p); });
  await pc((t) => window.partcraft.openText(t, 'Old.partcraft.json'), old);
  await built(); await choose('manufacture'); await tool('manufacture-simulate'); await waitResult();
  const gOld = await post('old.nc');
  ok(gOld === gAuto, '5: a part saved without the new settings posts the same program as with them at their defaults');
  ok(h.problems.length === 0, 'open lines: no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
  void sidesNow; void infoNow;
}

export async function runTabs(h) {
  const { page, ok, pc, built, tool, shot } = h;
  const { parseGcode } = await import('./test-cam.mjs');
  const wait = (ms = 200) => page.waitForTimeout(ms);
  const choose = async (id) => { await page.selectOption('[data-workspace]', id); await page.waitForFunction((id) => window.partcraft.workspace === id, id); };
  const waitResult = async () => { await wait(500); await page.waitForFunction(() => !!document.querySelector('[data-mgouges]') && !/Generating/.test(document.querySelector('[data-mprogram]')?.textContent || ''), null, { timeout: 180000 }); };
  const tabAt = () => pc(() => (window.partcraft.part.studies.manufacture.ops[0].params.tabAt || null));
  const handles = () => pc(() => {   // screen points of the tab handles (the view's own overlay), and of the plate's frame
    const v = window.partcraft.view, g = v.overlays.get('manufacture-tabs');
    if (!g) return [];
    const rect = v.canvas.getBoundingClientRect(), out = [];
    for (const o of g.children) {
      if (!o.isPoints) continue;
      const P = o.geometry.attributes.position;
      for (let i = 0; i < P.count; i++) { const q = new (window.partcraft.host.THREE.Vector3)(P.getX(i), P.getY(i), P.getZ(i)).project(v.camera); out.push({ x: rect.left + (q.x + 1) / 2 * rect.width, y: rect.top + (1 - q.y) / 2 * rect.height, w: [P.getX(i), P.getY(i), P.getZ(i)], sel: o.material.color.getHexString() === 'ff8a00', bad: o.material.color.getHexString() === 'e0302a' }); }
    }
    return out;
  });
  const screenOf = (w) => pc((w) => { const v = window.partcraft.view, q = new (window.partcraft.host.THREE.Vector3)(...w).project(v.camera), r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, w);
  const post = async (name) => { const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-mpost]')]); const file = path.join(h.OUT || 'tmp/shots/partcraft', name); fs.mkdirSync(path.dirname(file), { recursive: true }); await dl.saveAs(file); return fs.readFileSync(file, 'utf8'); };
  const fill = async (k, v) => { await page.fill(`[data-mparam="${k}"]`, String(v)); await page.press(`[data-mparam="${k}"]`, 'Tab'); await wait(100); };

  console.log('\n== MW.472: a 120 x 80 x 12 plate, Contour outside with 4 tabs');
  const json = await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Plate');
    const a = S.newSketch(); S.addRect(a, [0, 0], [120, 80]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 12 });
    return JSON.stringify(part);
  });
  await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), json);
  await built();
  const box = await pc(() => { const E = window.partcraft.regen.edges.flatMap((e) => [e.a, e.b]); return [0, 1, 2].map((i) => [Math.min(...E.map((p) => p[i])), Math.max(...E.map((p) => p[i]))]); });
  await choose('manufacture');
  await page.click('[data-mnew]');
  await page.waitForFunction(() => !!window.partcraft.part.studies?.manufacture);
  // the 18 mm board: 10 round, 1 over, 5 under
  await pc(() => { const st = window.partcraft.part.studies.manufacture; st.setup.stock = { ...st.setup.stock, side: 10, top: 1, bottom: 5 }; window.partcraft.host.setStudy('manufacture', JSON.parse(JSON.stringify(st)), 'stock'); });
  await page.click('[data-mtab="ops"]');
  await tool('manufacture-contour');
  await page.waitForSelector('[data-mpick][aria-pressed="true"]');
  const topPt = await pc((b) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), T = window.partcraft.host.THREE; const ups = [1, 2].map((i) => b[i][1] - b[i][0] < 13 ? i : -1).filter((i) => i >= 0); const up = ups[0]; for (const dx of [0, 0.2, -0.2, 0.35, -0.35]) for (const dy of [0, 0.15, -0.15, 0.3]) { const w = [0, 0, 0]; const oth = [0, 1, 2].filter((i) => i !== up); w[up] = b[up][1]; w[oth[0]] = (b[oth[0]][0] + b[oth[0]][1]) / 2 + dx * (b[oth[0]][1] - b[oth[0]][0]); w[oth[1]] = (b[oth[1]][0] + b[oth[1]][1]) / 2 + dy * (b[oth[1]][1] - b[oth[1]][0]); const q = new T.Vector3(...w).project(v.camera); const x = r.left + (q.x + 1) / 2 * r.width, y = r.top + (1 - q.y) / 2 * r.height; const hit = v.pickAt(x, y, { edges: false }); if (hit && hit.kind === 'face') return { x, y, up }; } return null; }, box);
  ok(!!topPt, 'the top face of the plate is found on screen');
  await page.mouse.click(topPt.x, topPt.y);
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops[0]?.geo.faces.length === 1);
  await page.click('[data-mpick]');
  await fill('tabs', 4);
  await tool('manufacture-simulate');
  await waitResult();
  await page.waitForFunction(() => !!window.partcraft.view.overlays.get('manufacture-tabs'), null, { timeout: 20000 });
  let hs = await handles();
  ok(hs.length === 4, `1: four tabs show on the outline, each with a handle (${hs.length})`);
  await shot('mw472-tabs');
  // the short side: the shorter of the two plan dimensions; its middle, 3 mm outside the plate, at the height the handles are drawn
  const planAxes = [0, 1, 2].filter((i) => i !== topPt.up);
  const lenOf = (i) => box[i][1] - box[i][0];
  const longI = planAxes.sort((i, j) => lenOf(j) - lenOf(i))[0], shortI = planAxes.find((i) => i !== longI);
  const yH = hs[0].w[topPt.up];
  const at = (l, s2) => { const w = [0, 0, 0]; w[topPt.up] = yH; w[longI] = l; w[shortI] = s2; return w; };
  const midShort = at(box[longI][1] + 3, (box[shortI][0] + box[shortI][1]) / 2);
  // drag the handle nearest that spot
  const [tx, ty] = await screenOf(midShort);
  hs.sort((a, b) => Math.hypot(a.x - tx, a.y - ty) - Math.hypot(b.x - tx, b.y - ty));
  const before = await tabAt();
  await page.mouse.move(hs[0].x, hs[0].y); await page.mouse.down();
  await page.mouse.move((hs[0].x + tx) / 2, (hs[0].y + ty) / 2, { steps: 6 }); await page.mouse.move(tx, ty, { steps: 6 }); await page.mouse.up();
  await page.waitForFunction(() => !!window.partcraft.part.studies.manufacture.ops[0].params.tabAt, null, { timeout: 15000 });
  await waitResult();
  const moved = await tabAt();
  hs = await handles();
  ok(moved && moved.length === 4 && hs.some((q) => Math.hypot(q.x - tx, q.y - ty) < 8), `1: a tab dragged to the middle of a short side: it moves, still 4, the toolpath is made again (${moved ? moved.length : 0} placed)`);
  // click the outline: a fifth (the first spot that is free)
  let five = null;
  for (const [l, s2] of [[(box[longI][0] + box[longI][1]) / 2, box[shortI][0] - 3], [(box[longI][0] + box[longI][1]) / 2, box[shortI][1] + 3], [box[longI][0] + 25, box[shortI][1] + 3], [box[longI][0] + 25, box[shortI][0] - 3], [box[longI][1] - 25, box[shortI][1] + 3], [box[longI][1] - 25, box[shortI][0] - 3]]) {
    const [cx, cy] = await screenOf(at(l, s2));
    await page.mouse.click(cx, cy); await wait(400);
    const a = await tabAt();
    if (a && a.length === 5) { five = a; break; }
  }
  await waitResult();
  ok(!!five, '1: a click on the outline adds a fifth tab');
  // select one, Delete
  hs = await handles();
  await page.mouse.click(hs[hs.length - 1].x, hs[hs.length - 1].y); await wait(300);
  await page.keyboard.press('Delete');
  await page.waitForFunction(() => (window.partcraft.part.studies.manufacture.ops[0].params.tabAt || []).length === 4, null, { timeout: 15000 });
  await waitResult();
  ok((await tabAt()).length === 4, '1: a selected tab and Delete: four again');
  // a corner: refused with the reason
  hs = await handles();
  const [kx, ky] = await screenOf(at(box[longI][1] + 2.2, box[shortI][1] + 2.2));
  const keep = JSON.stringify(await tabAt());
  await page.mouse.move(hs[0].x, hs[0].y); await page.mouse.down();
  await page.mouse.move((hs[0].x + kx) / 2, (hs[0].y + ky) / 2, { steps: 6 }); await page.mouse.move(kx, ky, { steps: 6 }); await page.mouse.up();
  await wait(500);
  ok(JSON.stringify(await tabAt()) === keep && /corner/i.test(await h.statusText()), `1: a tab dragged onto a corner is refused with the reason ("${(await h.statusText()).slice(0, 80)}")`);
  // 2: ramp on (the lead-in off, a ramp needs it)
  console.log('\n== MW.472: ramp with tabs, finish pass, the finished part');
  await fill('lead', 0);
  await pc(() => { const e = document.querySelector('[data-mparam="ramp"]'); const i = e.matches('input') ? e : e.querySelector('input'); if (!i.checked) i.click(); });
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops[0].params.ramp === true);
  await waitResult();
  const gRamp = await post('plate-ramp.nc');
  const pr = parseGcode(gRamp);
  const zMin = Math.min(...pr.moves.map((m) => m.b[2]));
  const tabTop = zMin + 2;
  const held = pr.moves.filter((m) => m.k !== 'rapid' && Math.abs(m.a[2] - tabTop) < 1e-6 && Math.abs(m.b[2] - tabTop) < 1e-6).reduce((t, m) => t + Math.hypot(m.b[0] - m.a[0], m.b[1] - m.a[1]), 0);
  const lenAt = (list, z) => list.filter((m) => m.k !== 'rapid' && Math.abs(m.a[2] - z) < 1e-6 && Math.abs(m.b[2] - z) < 1e-6).reduce((t, m) => t + (m.k === 'arc' ? Math.abs(m.sw) * Math.hypot(m.a[0] - m.c[0], m.a[1] - m.c[1]) : Math.hypot(m.b[0] - m.a[0], m.b[1] - m.a[1])), 0);
  const perim = 2 * (120 + 80) + 2 * Math.PI * 3, lastLoop = lenAt(pr.moves, zMin);
  ok(Math.abs(lastLoop - (perim - 4 * 12)) < 1.5, `2: ramp on: the last loop at the bottom is ${lastLoop.toFixed(1)} mm = the path (${perim.toFixed(1)}) less four tabs of 12: it lifts over every tab`);
  ok(!pr.err && held >= 4 * 12 - 0.05 && pr.moves.some((m) => m.k === 'feed' && m.a[2] - m.b[2] > 1e-6 && (Math.abs(m.a[0] - m.b[0]) > 1e-6 || Math.abs(m.a[1] - m.b[1]) > 1e-6)), `2: ramp on: the path ramps down along the outline and holds ${held.toFixed(2)} mm at the tab top (4 tabs of 12 on the path)`);
  // 3: finish pass
  await fill('finish', 0.3); await fill('finishFeed', 250);
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops[0].params.finish === 0.3);
  await waitResult();
  const gFin = await post('plate-finish.nc');
  const pf = parseGcode(gFin);
  const atBottom = pf.moves.filter((m) => m.k !== 'rapid' && Math.abs(m.a[2] - zMin) < 1e-6 && Math.abs(m.b[2] - zMin) < 1e-6);
  const last = atBottom.filter((m) => Math.abs((m.f ?? 0) - 250) < 1e-6), rough = atBottom.filter((m) => Math.abs((m.f ?? 0) - 250) >= 1e-6);
  const xs = (l) => l.flatMap((m) => [m.a[0], m.b[0]]);
  ok(last.length > 4 && Math.abs(Math.min(...xs(last)) - 7) < 1e-3 && Math.abs(Math.max(...xs(last)) - 133) < 1e-3 && Math.abs(Math.min(...xs(rough)) - 6.7) < 1e-3, `3: finish pass 0.3: the last loop's X runs ${Math.min(...xs(last)).toFixed(3)} … ${Math.max(...xs(last)).toFixed(3)} = outline ± the tool radius, at feed 250; the depth passes reach ${Math.min(...xs(rough)).toFixed(3)}`);
  // 4: simulate to the end, show the finished part, Play
  await pc(() => { const e = document.querySelector('[data-mshowstock]'); const i = e.matches('input') ? e : e.querySelector('input'); if (!i.checked) i.click(); });
  await page.focus('[data-mplay]');
  ok(!(await page.isVisible('[data-mfinished]')), '4: no Show finished part button before the playback is at the end');
  await page.keyboard.press('End');
  await page.waitForSelector('[data-mfinished]', { state: 'visible' });
  ok(await pc(() => window.partcraft.view.overlays.has('manufacture-stock')), '4: the simulated stock is drawn at the end');
  await page.click('[data-mfinished]');
  await wait(400);
  const fin = await pc(() => { const v = window.partcraft.view, g = v.overlays.get('manufacture-finished'); return { has: !!g, parts: g ? g.children.length : 0, stock: v.overlays.has('manufacture-stock') }; });
  ok(fin.has && fin.parts === 5 && !fin.stock && /not a measure of the cut/.test(await page.textContent('[data-mfinishednote]')), `4: Show finished part: the model itself, the frame with its channel and ${fin.parts - 1} tab bridges as clean solids, the stock hidden, a note saying it is the model and not a measure`);
  await shot('mw472-finished');
  await page.focus('[data-mplay]');
  await page.keyboard.press('Home');
  await wait(300);
  const back = await pc(() => { const v = window.partcraft.view; return { fin: v.overlays.has('manufacture-finished'), stock: v.overlays.has('manufacture-stock') }; });
  ok(!back.fin && back.stock, '4: Play / the slider puts the simulated stock back');
  // 5: save and reopen
  const saved = await pc(() => JSON.stringify(window.partcraft.part));
  const want = await pc(() => JSON.stringify(window.partcraft.part.studies.manufacture.ops[0].params));
  await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), saved);
  await built();
  const got = await pc(() => JSON.stringify(window.partcraft.part.studies.manufacture.ops[0].params));
  ok(got === want && JSON.parse(got).tabAt.length === 4 && JSON.parse(got).finish === 0.3, '5: saved and reopened: the tabs, the finish pass and the ramp are as they were');
  ok(h.problems.length === 0, 'tabs: no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
}

/**
 * 0.16 MW.1157: the finished part with an opening cut inside it. A 120 x 80 x 12 plate with a 40 x 20 window through it in an 18 mm board:
 * Contour outside (4 tabs), Contour inside on the window edges (2 tabs); simulate to the end, Show finished part: the window is open (a ray
 * through its middle hits nothing, a ray through the frame does), two bridges sit in the window, four on the plate; the note says so; Play
 * brings the stock back; save, reopen.   node tools/partcraft-test/browser-manufacture.mjs --window [--remote]
 */
export async function runWindow(h) {
  const { page, ok, pc, built, tool, shot } = h;
  const wait = (ms = 200) => page.waitForTimeout(ms);
  const choose = async (id) => { await page.selectOption('[data-workspace]', id); await page.waitForFunction((id) => window.partcraft.workspace === id, id); };
  const waitResult = async () => { await wait(500); await page.waitForFunction(() => !!document.querySelector('[data-mgouges]') && !/Generating/.test(document.querySelector('[data-mprogram]')?.textContent || ''), null, { timeout: 180000 }); };
  console.log('\n== MW.1157: a 120 x 80 x 12 plate with a 40 x 20 window');
  const json = await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Plate window');
    const a = S.newSketch(); S.addRect(a, [0, 0], [120, 80]); S.addRect(a, [40, 30], [80, 50]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 12 });
    return JSON.stringify(part);
  });
  await pc((t) => window.partcraft.openText(t, 'PlateWindow.partcraft.json'), json);
  await built();
  const box = await pc(() => { const E = window.partcraft.regen.edges.flatMap((e) => [e.a, e.b]); return [0, 1, 2].map((i) => [Math.min(...E.map((p) => p[i])), Math.max(...E.map((p) => p[i]))]); });
  await choose('manufacture');
  await page.click('[data-mnew]');
  await page.waitForFunction(() => !!window.partcraft.part.studies?.manufacture);
  await pc(() => { const st = window.partcraft.part.studies.manufacture; st.setup.stock = { ...st.setup.stock, side: 20, top: 1, bottom: 5 }; window.partcraft.host.setStudy('manufacture', JSON.parse(JSON.stringify(st)), 'stock'); });
  await page.click('[data-mtab="ops"]');
  await tool('manufacture-contour');
  await page.waitForSelector('[data-mpick][aria-pressed="true"]');
  await page.click('[data-mpick]');
  // both operations are set up in the study the way a click on the top face (outside) and on the window's four top edges (inside) leaves them
  const made = await pc((box) => {
    const w = window.partcraft, st = JSON.parse(JSON.stringify(w.part.studies.manufacture)), rg = w.regen, up = 1;
    const ymax = Math.max(...rg.edges.flatMap((e) => [e.a[up], e.b[up]]));
    const win = rg.edges.filter((e) => [e.a, e.at, e.b].every((p) => Math.abs(p[up] - ymax) < 1e-6 && p[0] > box[0][0] + 1e-6 && p[0] < box[0][1] - 1e-6 && p[2] > box[2][0] + 1e-6 && p[2] < box[2][1] - 1e-6));
    const face = rg.faces.find((f) => Math.abs(f.at[up] - ymax) < 1e-6 && Math.abs(f.n ? f.n[up] : 1) > 0.9);
    const o1 = st.ops[0];
    o1.params.tabs = 4; o1.params.tabHeight = 2; o1.params.tabWidth = 6;
    if (face) o1.geo.faces = [{ name: face.name, at: face.at.map((v) => +v.toFixed(6)) }];
    const o2 = JSON.parse(JSON.stringify(o1)); o2.id = o1.id + 'w'; o2.name = 'Window';
    o2.geo = { faces: [], edges: win.map((e) => ({ faces: [...e.faces], at: e.at.map((v) => +v.toFixed(6)) })) };
    o2.params = { ...o1.params, side: 'inside', tabs: 2, bottom: -(1 + (box[1][1] - box[1][0]) + 5) };   // work frame: the stock's top is 0, so the stock's bottom is -(top 1 + part 12 + bottom 5): down through the whole board, so the dropped piece is held by tabs
    st.ops.push(o2);
    w.host.setStudy('manufacture', st, 'window');
    return { win: win.length, face: !!face, ops: st.ops.length };
  }, box);
  ok(made.win === 4 && made.face && made.ops === 2, `1: two Contours set up: the plate's top face outside, the window's ${made.win} top edges inside`);
  await wait(400);
  await tool('manufacture-simulate');
  await waitResult();
  for (const id of await pc(() => window.partcraft.part.studies.manufacture.ops.map((o) => o.id))) {   // diag: which operation has tab handles to show
    await page.click(`[data-mop="${id}"]`).catch(() => {}); await wait(300);
    console.log('  diag op ' + id + ': tab handles overlay ' + await pc(() => { const g = window.partcraft.view.overlays.get('manufacture-tabs'); return g ? g.children.length + ' parts' : 'none'; }) + '; warnings ' + JSON.stringify(await pc(() => [...document.querySelectorAll('[data-props] .is-warn, [data-props] [role=status]')].map((e) => e.textContent.trim().slice(0, 140)))));
  }
  await page.focus('[data-mplay]');
  await page.keyboard.press('End');
  await page.waitForSelector('[data-mfinished]', { state: 'visible' });
  await page.click('[data-mfinished]');
  await wait(500);
  const info = await pc((box) => {
    const w = window.partcraft, v = w.view, T = w.host.THREE, g = v.overlays.get('manufacture-finished');
    if (!g) return { has: false };
    g.updateMatrixWorld(true);
    const kids = g.children.map((c) => { const b = new T.Box3().setFromObject(c); return { min: b.min.toArray(), max: b.max.toArray() }; });
    const cx = (box[0][0] + box[0][1]) / 2, cz = (box[2][0] + box[2][1]) / 2, top = box[1][1] + 40;
    const ray = (x, z) => { const r = new T.Raycaster(new T.Vector3(x, top, z), new T.Vector3(0, -1, 0)); return r.intersectObject(g, true).length; };
    const wmin = [box[0][0] + 40, box[2][0] + 30], wmax = [box[0][0] + 80, box[2][0] + 50];
    const inWin = kids.filter((k, i) => i > 0 && (k.min[0] + k.max[0]) / 2 > wmin[0] - 4 && (k.min[0] + k.max[0]) / 2 < wmax[0] + 4 && (k.min[2] + k.max[2]) / 2 > wmin[1] - 4 && (k.min[2] + k.max[2]) / 2 < wmax[1] + 4).length;
    return { has: true, parts: g.children.length, frameHit: ray(box[0][0] - 8, cz), centerHit: ray(cx, cz), inWin, pinHoles: g.userData.pinHoles || 0, stock: v.overlays.has('manufacture-stock') };
  }, box);
  console.log('  diag warnings: ' + JSON.stringify(await pc(() => [...document.querySelectorAll('.is-warn, [data-mwarn], .pc-msg')].map((e) => e.textContent.trim().slice(0, 160)))));
  console.log('  diag window: ' + JSON.stringify(info) + ' box ' + JSON.stringify(box) + ' paths ' + JSON.stringify(await pc(() => window.partcraft.view.overlays.get('manufacture-finished')?.children.map((c) => { const b = new (window.partcraft.host.THREE.Box3)().setFromObject(c); return [b.min.toArray().map((v) => +v.toFixed(1)), b.max.toArray().map((v) => +v.toFixed(1))]; }))) + ' cutViews ' + JSON.stringify(await pc(() => window.partcraft.part.studies.manufacture.ops.map((o) => o.name + ':' + (o.params && o.params.side)))));
  ok(info.has && info.parts === 7 && !info.stock, `2: Show finished part: the frame and ${info.parts - 1} tab bridges as clean solids, the stock hidden`);
  ok(info.frameHit > 0 && info.centerHit === 0, `2: the window is open: a ray through its middle hits ${info.centerHit} solids, a ray through the frame hits ${info.frameHit}`);
  ok(info.inWin === 2, `2: ${info.inWin} bridges sit on the window (two), the other four on the plate`);
  ok(/openings/.test(await page.textContent('[data-mfinishednote]')), '4: the note names the openings and the pin holes');
  await shot('mw1157-window-finished');
  await page.focus('[data-mplay]');
  await page.keyboard.press('Home');
  await wait(300);
  ok(await pc(() => !window.partcraft.view.overlays.has('manufacture-finished') && window.partcraft.view.overlays.has('manufacture-stock')), '4: Play / the slider puts the simulated stock back');
  // ---- the same plate as a two-sided job: the accepted pins are round holes in the finished view, in side A and in the turned view of side B
  console.log('\n== MW.1157: the plate as a two-sided job, pin holes in the finished view');
  await page.click('[data-mtab="setup"]');
  await page.check('[data-msides="on"]');
  await page.waitForFunction(() => (window.partcraft.part.studies.manufacture.setup.sides?.pins || []).length >= 2);
  const sd = await pc(() => window.partcraft.part.studies.manufacture.setup.sides);
  const refused = await page.locator('[data-mpinwhy]').count();
  await page.click('[data-mtab="ops"]');
  await waitResult();
  await page.focus('[data-mplay]');
  await page.keyboard.press('End');
  await page.waitForSelector('[data-mfinished]', { state: 'visible' });
  const finShown = await pc(() => window.partcraft.view.overlays.has('manufacture-finished'));
  if (!finShown) await page.click('[data-mfinished]');
  await wait(500);
  // a ray down through each pin handle (the pins overlay's points, in the world) must meet no solid of the finished view; 1.5 radii aside it must
  const pinCheck = () => pc((box) => {
    const w = window.partcraft, v = w.view, T = w.host.THREE, g = v.overlays.get('manufacture-finished'), pg = v.overlays.get('manufacture-pins');
    if (!g || !pg) return { has: !!g, pins: !!pg };
    g.updateMatrixWorld(true);
    const pts = [];
    pg.traverse((o) => { if (o.isPoints) { const a = o.geometry.attributes.position; for (let i = 0; i < a.count; i++) pts.push([a.getX(i), a.getY(i), a.getZ(i)]); } });
    const top = box[1][1] + 60, hit = (x, z) => new T.Raycaster(new T.Vector3(x, top, z), new T.Vector3(0, -1, 0)).intersectObject(g, true).length;
    const pd = (w.part.studies.manufacture.setup.sides.pinDia) || 6;
    return { has: true, ptsAt: pts.map((q) => q.map((v) => +v.toFixed(2))), walls: g.children.filter((c) => c.userData.pinWall).map((c) => { const b = new T.Box3().setFromObject(c); return [b.min.toArray().map((v) => +v.toFixed(1)), b.max.toArray().map((v) => +v.toFixed(1))]; }), holes: g.userData.pinHoles, pts: pts.length, open: pts.filter((p) => hit(p[0], p[2]) === 0).length, ring: pts.filter((p) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some((d) => hit(p[0] + d[0] * pd * 0.75, p[2] + d[1] * pd * 0.75) > 0)).length, kids: g.children.length };
  }, box);
  let pc1 = await pinCheck();
  console.log('  diag pins: ' + JSON.stringify(pc1) + ' pins ' + JSON.stringify(sd.pins) + ' pinDia ' + sd.pinDia + ' box ' + JSON.stringify(box));
  ok(pc1.has && pc1.holes === sd.pins.length - refused && pc1.pts === sd.pins.length && pc1.open === pc1.pts, `6: side A: ${pc1.holes} pin holes drawn for ${sd.pins.length} pins (${refused} refused); a ray down through each pin meets nothing (${pc1.open}/${pc1.pts})`);
  ok(pc1.ring === pc1.pts, `6: the frame stands round each hole (${pc1.ring}/${pc1.pts})`);
  await shot('mw1157-pins-finished-a');
  const sideB = await page.locator('[data-mopside]').count();
  if (sideB) {
    await page.selectOption('[data-mopside]', 'b');
    await wait(800);
    if (!(await pc(() => window.partcraft.view.overlays.has('manufacture-finished')))) { await page.focus('[data-mplay]'); await page.keyboard.press('End'); await wait(300); if (await page.isVisible('[data-mfinished]')) await page.click('[data-mfinished]'); await wait(500); }
    pc1 = await pinCheck();
    ok(pc1.has && pc1.pts === sd.pins.length && pc1.open === pc1.pts, `6: turned view of side B: the holes sit where the pins sit (${pc1.open}/${pc1.pts})`);
    await shot('mw1157-pins-finished-b');
  }
  await page.focus('[data-mplay]');
  await page.keyboard.press('Home');
  await wait(300);
  const saved = await pc(() => JSON.stringify(window.partcraft.part));
  await pc((t) => window.partcraft.openText(t, 'PlateWindow.partcraft.json'), saved);
  await built();
  ok(await pc(() => window.partcraft.part.studies.manufacture.ops.length === 2 && window.partcraft.part.studies.manufacture.ops[1].params.side === 'inside'), '5: saved and reopened: both contours are as they were');
  const bad = h.problems.filter((p) => !/status of 429/.test(p));   // the site's rate limit answering this machine's many requests is not the app's error
  ok(bad.length === 0, 'window: no console errors' + (bad.length ? ':\n    ' + bad.join('\n    ') : ''));
}

/** 0.15 MW.721: the operations ordered by tool. Run with --order (against the lab URL). */
export async function runOrder(h) {
  const { page, ok, pc, built, tool, shot, F } = h;
  const ops = () => pc(() => window.partcraft.part.studies.manufacture.ops.map((o) => o.tool).join(' '));
  const names = () => pc(() => window.partcraft.part.studies.manufacture.ops.map((o) => o.name).join(' | '));
  const changes = async () => (await page.textContent('[data-mchanges]')).trim();
  const idle = () => page.waitForFunction(() => !/Generating/.test(document.querySelector('[data-status]')?.textContent || '') && !!document.querySelector('[data-mprogram]'), null, { timeout: 180000 }).then(() => page.waitForTimeout(700)).then(() => page.waitForFunction(() => !/Generating/.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 180000 }));
  const addOp = async (type, toolId) => {
    const n = await pc(() => window.partcraft.part.studies.manufacture.ops.length);
    await tool('manufacture-' + type);
    await page.waitForFunction((n) => window.partcraft.part.studies.manufacture.ops.length === n + 1, n);
    await page.locator('select:has(option[value="em6"])').first().selectOption(toolId);
    await page.waitForFunction(([n, t]) => window.partcraft.part.studies.manufacture.ops[n].tool === t, [n, toolId]);
  };
  const fresh = async () => {
    await pc((t) => window.partcraft.openText(t, 'Flange.partcraft.json'), JSON.stringify(F.flange().part));
    await built();
    await page.selectOption('[data-workspace]', 'manufacture');
    await page.click('[data-mtab="ops"]').catch(() => {});
    await page.click('[data-mnew]');
    await page.waitForFunction(() => !!window.partcraft.part.studies?.manufacture);
    await page.click('[data-mtab="ops"]');
  };
  await pc(() => window.partcraft.exactReady());
  console.log('\n== 1: five operations with tools A B A B A');
  await fresh();
  for (const t of ['em6', 'em3', 'em6', 'em3', 'em6']) await addOp('face', t);
  await idle();
  ok(await changes() === 'Tool changes: 4', '1: the list reads "' + await changes() + '"');
  await shot('order-1-before');
  console.log('\n== 2: Order by tool');
  const was = await names();
  await page.click('[data-morder]');
  await page.waitForSelector('[data-morderbox]');
  const rows = await page.$$eval('[data-morderlist] li', (l) => l.map((x) => x.textContent));
  ok(rows.map((r) => r.split(' · ')[1].split(' ')[0]).join(' ') === 'T1 T1 T1 T2 T2', '2: the box lists ' + rows.join(' / '));
  ok((await page.textContent('[data-mordersaving]')) === 'Tool changes: 4 → 1', '2: "' + await page.textContent('[data-mordersaving]') + '"');
  await shot('order-2-box');
  await page.click('[data-mordercancel]');
  ok(await ops() === 'em6 em3 em6 em3 em6' && !(await page.$('[data-morderbox]')), '2: Cancel changes nothing');
  await page.click('[data-morder]');
  await page.click('[data-morderok]');
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops[1].tool === 'em6');
  await idle();
  ok(await ops() === 'em6 em6 em6 em3 em3' && await changes() === 'Tool changes: 1', '2: OK: the list is in that order, ' + await changes());
  await shot('order-2-after');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-mpost]')]);
  const file = path.join(h.OUT, 'order.nc');
  await dl.saveAs(file);
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  const calls = lines.filter((l) => /^(N\d+ )?T\d+( M6)?$/.test(l)), stops = lines.filter((l) => /^(N\d+ )?M0$/.test(l));
  ok(calls.join() === 'T1,T2' && stops.length === 1, '2: the saved program (' + dl.suggestedFilename() + ') calls ' + calls.join(', ') + ' with ' + stops.length + ' tool-change stop');
  console.log('\n== 3: Undo once');
  await page.locator('[data-mtab="ops"]').focus();
  await page.keyboard.press('Control+z');
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops[1].tool === 'em3', null, { timeout: 10000 });
  await idle();
  ok(await ops() === 'em6 em3 em6 em3 em6' && await changes() === 'Tool changes: 4' && await names() === was, '3: one Undo: the old order is back, ' + await changes());
  console.log('\n== 5: already the best order');
  await page.click('[data-morder]');
  await page.click('[data-morderok]');
  await idle();
  const best = await pc(() => JSON.stringify(window.partcraft.part.studies.manufacture));
  await page.click('[data-morder]');
  await page.waitForTimeout(300);
  ok(!(await page.$('[data-morderbox]')) && /Nothing to gain/.test(await page.textContent('[data-status]')) && await pc(() => JSON.stringify(window.partcraft.part.studies.manufacture)) === best, '5: "' + (await page.textContent('[data-status]')).trim() + '", nothing changed');
  console.log('\n== 6: save and reload');
  const saved = await pc(() => JSON.stringify(window.partcraft.part));
  await pc((t) => window.partcraft.openText(t, 'Flange.partcraft.json'), JSON.stringify(F.flange().part));
  await built();
  await pc((t) => window.partcraft.openText(t, 'Flange.partcraft.json'), saved);
  await built();
  ok(await ops() === 'em6 em6 em6 em3 em3', '6: saved and reopened: ' + await ops());
  console.log('\n== 4: a rest pass of tool A after a parent of tool B');
  await fresh();
  await addOp('face', 'em6');
  await addOp('face', 'bn8');
  await addOp('pocket', 'bn8');
  await page.waitForSelector('[data-mpick][aria-pressed="true"]');
  const at = await page.evaluate(() => {
    const pcw = window.partcraft, view = pcw.view, THREE = pcw.host.THREE, rg = pcw.regen, rect = view.canvas.getBoundingClientRect();
    const i = rg.faces.findIndex((f) => f.name === 'f2.side:l17');
    for (const [r, a] of [[62, -90], [62, 90], [62, 0], [62, 180], [88, -60], [88, 120]]) {
      const v = new THREE.Vector3(r * Math.cos(a * Math.PI / 180), rg.faces[i].o[1], r * Math.sin(a * Math.PI / 180)).project(view.camera);
      const x = rect.left + (v.x + 1) / 2 * rect.width, y = rect.top + (1 - v.y) / 2 * rect.height;
      const hit = view.pickAt(x, y, { edges: false });
      if (hit && hit.face === i) return { x, y };
    }
    return null;
  });
  await page.mouse.click(at.x, at.y);
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops[2].geo.faces.length === 1);
  await page.click('[data-mpick]');
  await page.selectOption('[data-mdetail]', 'em6');
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops.length === 4);
  await addOp('face', 'em6');
  await idle();
  ok(await ops() === 'em6 bn8 bn8 em6 em6' && await changes() === 'Tool changes: 2', '4: face A, face B, pocket B, its rest pass A, face A: ' + await changes());
  await page.click('[data-morder]');
  await page.click('[data-morderok]');
  await idle();
  const got = await pc(() => window.partcraft.part.studies.manufacture.ops.map((o) => ({ id: o.id, tool: o.tool, restOf: o.restOf || null })));
  const rest = got.findIndex((o) => o.restOf), parent = got.findIndex((o) => o.id === got[rest].restOf);
  ok(await ops() === 'bn8 bn8 em6 em6 em6' && rest > parent && await changes() === 'Tool changes: 1', '4: ' + await names() + ' — the rest pass stays after its parent, ' + await changes());
  await shot('order-4-rest');
  ok(h.problems.length === 0, 'order: no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
}

/** 0.15 MW.725: the person's own lines between two operations. Run with --manual (against the lab URL). */
export async function runManual(h) {
  const { page, ok, pc, built, tool, shot, F } = h;
  const list = () => pc(() => window.partcraft.part.studies.manufacture.ops.map((o) => (o.type === 'manual' ? 'M' : o.tool)).join(' '));
  const idle = async () => {
    const quiet = () => !/Generating/.test(document.querySelector('[data-status]')?.textContent || '') && !!document.querySelector('[data-mtime]');
    await page.waitForTimeout(600);
    await page.waitForFunction(quiet, null, { timeout: 180000 });
    await page.waitForTimeout(700);
    await page.waitForFunction(quiet, null, { timeout: 180000 });
  };
  const addFace = async (toolId) => {
    const n = await pc(() => window.partcraft.part.studies.manufacture.ops.length);
    await tool('manufacture-face');
    await page.waitForFunction((n) => window.partcraft.part.studies.manufacture.ops.length === n + 1, n);
    await page.locator('select:has(option[value="em6"])').first().selectOption(toolId);
    await page.waitForFunction(([n, t]) => window.partcraft.part.studies.manufacture.ops[n].tool === t, [n, toolId]);
  };
  const addStep = async () => {
    const n = await pc(() => window.partcraft.part.studies.manufacture.ops.length);
    await tool('manufacture-more');
    await page.click('[data-madd="manual"]');
    await page.waitForFunction((n) => window.partcraft.part.studies.manufacture.ops.length === n + 1, n);
    await page.click('[data-maddclose]');
  };
  const type = async (sel, text) => { await page.fill(sel, text); await page.locator(sel).evaluate((e) => e.blur()); };
  const control = async (kind) => {
    await page.locator('select:has(option[value="heidenhain"])').first().selectOption(kind);
    await page.waitForFunction((k) => window.partcraft.part.studies.manufacture.setup.machine.post === k, kind);
    await idle();
  };
  const post = async (name) => {
    const [dl] = await Promise.all([page.waitForEvent('download'), tool('manufacture-post')]);
    const file = path.join(h.OUT, name + path.extname(dl.suggestedFilename()));
    await dl.saveAs(file);
    return fs.readFileSync(file, 'utf8').split(/\r?\n/);
  };
  const time = async () => [await page.getAttribute('[data-mtime]', 'data-mtime'), await page.getAttribute('[data-mplay]', 'max')].join(' / ');
  const selectStep = async () => { await page.click('[data-mtab="ops"]'); await page.locator('.pc-list [data-mop]').nth((await list()).split(' ').indexOf('M')).click(); };
  await pc(() => window.partcraft.exactReady());
  await pc((t) => window.partcraft.openText(t, 'Flange.partcraft.json'), JSON.stringify(F.flange().part));
  await built();
  await page.selectOption('[data-workspace]', 'manufacture');
  await page.click('[data-mtab="ops"]').catch(() => {});
  await page.click('[data-mnew]');
  await page.waitForFunction(() => !!window.partcraft.part.studies?.manufacture);
  await page.click('[data-mtab="ops"]');
  await addFace('em6'); await addFace('em3');
  await idle();
  const time0 = await time();
  const plain = await post('plain');
  console.log('\n== 1: Add > Manual G-code');
  await addStep();
  await type('#pc-mname', 'Move the clamp');
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops[2].name === 'Move the clamp');
  await type('[data-mlines]', 'M0');
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops[2].lines.join() === 'M0');
  await idle();
  ok(await list() === 'em6 em3 M' && (await page.textContent('.pc-list')).includes('Move the clamp') && (await page.textContent('.pc-list')).includes('lines: 1'), '1: it stands in the list: "' + (await page.locator('.pc-list [data-mop]').nth(2).textContent()).trim() + '"');
  ok(await page.locator('[data-mmanualwarn]').isHidden(), '1: M0 gives no warning');
  await page.click('[data-mup]');
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops[1].type === 'manual');
  await idle();
  ok(await list() === 'em6 M em3', '1: Up puts it between the two operations');
  await shot('manual-1-list');
  console.log('\n== 2: Post');
  const names = await pc(() => window.partcraft.part.studies.manufacture.ops.map((o) => o.name));
  const between = (lines, c, label) => {
    const bare = lines.map((l) => (label === 'heidenhain' ? l.replace(/^\d+ /, '') : l));
    const at = bare.indexOf(c);
    const a = bare.findIndex((l) => l.includes(names[0])), b = bare.findIndex((l) => l.includes(names[2]));
    const after = bare.slice(b).join('\n');
    ok(a >= 0 && at > a && b > at && bare[at + 1] === 'M0', `2: ${label}: "${bare.slice(at, at + 2).join('" then "')}" between "${names[0]}" and "${names[2]}"`);
    ok(label === 'heidenhain' ? /TOOL CALL \d+ Z S\d+/.test(after) && /\bM3\b/.test(after) && / F\d+/.test(after) : /S\d+ M3/.test(after) && /F\d+/.test(after) && /G54/.test(after), `2: ${label}: the second operation states spindle and feed again: ${bare.slice(b, b + 7).join(' | ')}`);
  };
  between(await post('grbl'), '(Move the clamp)', 'GRBL');
  await control('fanuc');
  between(await post('fanuc'), '(Move the clamp)', 'fanuc');
  await control('heidenhain');
  between(await post('heidenhain'), '; Move the clamp', 'heidenhain');
  await control('grbl');
  console.log('\n== 3: Suppress');
  await selectStep();
  await page.click('[data-msuppress]');
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops[1].suppressed === true);
  await idle();
  ok((await post('suppressed')).join('\n') === plain.join('\n'), '3: switched off: the posted file is the same as with no step');
  await page.click('[data-msuppress]');
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops[1].suppressed === false);
  await idle();
  console.log('\n== 4: a motion line');
  await selectStep();
  await type('[data-mlines]', 'G0 X0 Y0');
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops[1].lines[0] === 'G0 X0 Y0');
  await idle();
  await selectStep();
  const warn = page.locator('[data-mmanualwarn]');
  ok(await warn.isVisible() && (await warn.textContent()) === 'The simulation and the time do not read these lines.', '4: the warning shows: "' + await warn.textContent() + '"');
  await shot('manual-4-warning');
  ok((await post('motion')).includes('G0 X0 Y0'), '4: Post still works and writes the line');
  console.log('\n== 5: Simulate');
  await tool('manufacture-simulate');
  await idle();
  ok(await time() === time0, '5: time and moves as before the step: ' + await time() + ' (was ' + time0 + ')');
  await page.locator('[data-mplay]').evaluate((e) => { e.value = e.max; e.dispatchEvent(new Event('input', { bubbles: true })); });
  ok((await page.textContent('[data-mwhere]')).includes(names[2]), '5: playback ends in the second operation: ' + await page.textContent('[data-mwhere]'));
  console.log('\n== 6: Order by tool, A B | step | A');
  await addFace('em6');
  await idle();
  await selectStep();
  await page.click('[data-mdown]');
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops[2].type === 'manual');
  await idle();
  ok(await list() === 'em6 em3 M em6', '6: the list is A B | step | A');
  await page.click('[data-morder]');
  await page.waitForTimeout(300);
  ok(!(await page.$('[data-morderbox]')) && await list() === 'em6 em3 M em6' && /Nothing to gain/.test(await page.textContent('[data-status]')), '6: the A after the step stays after it: "' + (await page.textContent('[data-status]')).trim() + '"');
  ok((await page.textContent('[data-mchanges]')).trim() === 'Tool changes: 2', '6: the step is not counted as a tool change: ' + await page.textContent('[data-mchanges]'));
  console.log('\n== 7: Undo, save and reload');
  const undo = async (n) => { for (let k = 0; k < n; k++) { await page.locator('[data-mtab="ops"]').focus(); await page.keyboard.press('Control+z'); await page.waitForTimeout(350); } };
  const before = await pc(() => JSON.stringify(window.partcraft.part.studies.manufacture.ops));
  let n = 0;
  while ((await list()).includes('M') && n < 20) { await undo(1); n++; }
  ok(!(await list()).includes('M'), '7: Undo takes the step out (' + n + ' presses back to before it): ' + await list());
  for (let k = 0; k < n; k++) { await page.locator('[data-mtab="ops"]').focus(); await page.keyboard.press('Control+Shift+z'); await page.waitForTimeout(350); }
  ok(await pc(() => JSON.stringify(window.partcraft.part.studies.manufacture.ops)) === before, '7: Redo brings it back');
  await selectStep();
  await page.click('[data-mdelete]');
  await page.waitForFunction(() => !window.partcraft.part.studies.manufacture.ops.some((o) => o.type === 'manual'));
  await undo(1);
  ok(await pc(() => JSON.stringify(window.partcraft.part.studies.manufacture.ops)) === before, '7: Delete, then one Undo: the step is back');
  const saved = await pc(() => JSON.stringify(window.partcraft.part));
  await pc((t) => window.partcraft.openText(t, 'Flange.partcraft.json'), JSON.stringify(F.flange().part));
  await built();
  await pc((t) => window.partcraft.openText(t, 'Flange.partcraft.json'), saved);
  await built();
  ok(await pc(() => JSON.stringify(window.partcraft.part.studies.manufacture.ops)) === before && await list() === 'em6 em3 M em6', '7: saved and reopened: ' + await list());
  await page.selectOption('[data-workspace]', 'manufacture');
  await idle();
  await selectStep();
  await shot('manual-7-reopened');
  ok(h.problems.length === 0, 'manual: no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
}

/** 0.15 MW.727: the same part at more places. Run with --pattern (against the lab URL). */
export async function runPattern(h) {
  const { page, ok, pc, built, tool, shot } = h;
  const idle = async () => {
    const quiet = () => !/Generating/.test(document.querySelector('[data-status]')?.textContent || '') && !/Generating/.test(document.querySelector('[data-mprogram]')?.textContent || '');
    for (let k = 0; k < 2; k++) { await page.waitForTimeout(700); await page.waitForFunction(quiet, null, { timeout: 180000 }); }
  };
  const tab = async (k) => { await page.click(`[data-mtab="${k}"]`); await page.waitForTimeout(150); };
  const setup = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.studies.manufacture.setup)));
  const post = async (name) => {
    await tab('ops');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-mpost]')]);
    const file = path.join(h.OUT, name + path.extname(dl.suggestedFilename()));
    await dl.saveAs(file);
    return fs.readFileSync(file, 'utf8');
  };
  const pick = async (key, v) => { await tab('setup'); await page.selectOption(`[data-mpattern="${key}"]`, v); await idle(); };
  const type = async (key, v) => { await tab('setup'); const el = page.locator(`[data-mpattern="${key}"]`); await el.fill(String(v)); await el.press('Tab'); await idle(); };
  const seconds = async () => { await tab('ops'); return Number(await page.getAttribute('[data-mtime]', 'data-mtime')); };
  const overlay = (id) => pc((id) => { const o = window.partcraft.view.overlays.get(id); if (!o) return null; let lines = 0, light = 0; o.traverse((c) => { if (c.isLineSegments) { lines++; if (c.userData.places === 'copy') light++; } }); return { lines, light }; }, id);
  const lines = (g) => g.split('\n');
  const notes = (g) => lines(g).filter((l) => /^\(Place /.test(l)).map((l) => l.slice(1, -1).replace('Place ', '').replace(/ of \d+,/, ':'));
  const changes = (g) => lines(g).filter((l) => l === 'M0').length;
  const arcs = (g) => lines(g).filter((l) => /^G[23]\b/.test(l)).map((l) => (l.match(/I-?[\d.]+ J-?[\d.]+/) || [''])[0]);

  console.log('\n== a 50 x 35 x 10 bracket with a 20 x 19 pocket and a drilled hole');
  const json = await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Bracket');
    const a = S.newSketch(); S.addRect(a, [0, 0], [50, 35]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
    const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
    const b = S.newSketch(); S.addRect(b, [6, 8], [26, 27]); S.addCircle(b, [38, 17.5], 3);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: b });
    P.addFeature(part, 'extrude', { sketch: s2.id, op: 'cut', end: 'blind', depth: 10 });
    return JSON.stringify(part);
  });
  await pc(() => window.partcraft.exactReady());
  await pc((t) => window.partcraft.openText(t, 'Bracket.partcraft.json'), json);
  await built();
  // the pocket is 5 deep, the hole goes through: cut separately so each has its own depth
  const part2 = await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Bracket');
    const a = S.newSketch(); S.addRect(a, [0, 0], [50, 35]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
    const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
    const b = S.newSketch(); S.addRect(b, [6, 8], [26, 27]);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: b });
    P.addFeature(part, 'extrude', { sketch: s2.id, op: 'cut', end: 'blind', depth: 5 });
    const c = S.newSketch(); S.addCircle(c, [38, 17.5], 3);
    const s3 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: c });
    P.addFeature(part, 'extrude', { sketch: s3.id, op: 'cut', end: 'blind', depth: 10 });
    return JSON.stringify(part);
  });
  await pc((t) => window.partcraft.openText(t, 'Bracket.partcraft.json'), part2);
  await built();
  await page.selectOption('[data-workspace]', 'manufacture');
  await page.click('[data-mnew]');
  await page.waitForFunction(() => !!window.partcraft.part.studies?.manufacture);
  // the two operations (6 mm end mill, 6 mm drill) with the pocket floor and the hole picked by their names
  const withOps = await pc(() => {
    const rg = window.partcraft.regen, part = JSON.parse(JSON.stringify(window.partcraft.part)), st = part.studies.manufacture;
    const up = rg.faces.filter((f) => f.type === 'plane' && f.n && f.n[1] > 0.9);
    const floor = up.find((f) => Math.abs(f.at[1] - Math.max(...up.map((g) => g.at[1])) + 5) < 1e-3);
    const holes = rg.faces.filter((f) => f.type === 'cylinder' && Math.abs(f.r - 3) < 1e-6);
    const ref = (f) => ({ name: f.name, at: f.at.slice() });
    const drill = { ...st.tools.find((x) => x.kind === 'drill'), id: 'dr6', number: 9, d: 6, name: '' };
    st.tools.push(drill);
    st.ops = [
      { id: 'po', type: 'pocket', name: 'Pocket', tool: 'em6', geo: { faces: [ref(floor)], edges: [] }, params: {} },
      { id: 'dr', type: 'drill', name: 'Hole', tool: 'dr6', geo: { faces: holes.map(ref), edges: [] }, params: {} },
    ];
    return JSON.stringify(part);
  });
  await pc((t) => window.partcraft.openText(t, 'Bracket.partcraft.json'), withOps);
  await built();
  await page.selectOption('[data-workspace]', 'manufacture');
  await idle();
  await tab('ops');
  const t1 = await seconds(), g1 = Number(await page.getAttribute('[data-mgouges]', 'data-mgouges'));
  const plain = await post('plain');
  ok(!(await setup()).pattern && !notes(plain).length && changes(plain) === 1, `0: one part: two operations, one tool change, ${t1} s, no place lines`);

  console.log('\n== 1: Setup, Pattern of the setup, Rows and columns 2 x 2 at 60 and 45 mm');
  await pick('kind', 'grid');
  await type('nx', 2); await type('ny', 2); await type('dx', 60); await type('dy', 45);
  const s1 = (await setup()).pattern;
  ok(s1.kind === 'grid' && s1.nx === 2 && s1.ny === 2 && s1.dx === 60 && s1.dy === 45, '1: kept in the setup: ' + JSON.stringify(s1));
  ok(await page.locator('[data-mplace]').count() === 4 && (await page.textContent('[data-mplacecount]')).includes('4 of 4'), '1: four places listed with a switch each');
  const ov = await overlay('manufacture-paths'), plate = await overlay('manufacture-plate');
  ok(ov && ov.light > 0 && plate && plate.lines === 1, `1: the view draws the other places lighter (${ov?.light} light line sets of ${ov?.lines}) and the outline of the whole stock`);
  const size = async () => { await tab('setup'); return (await page.locator('.pc-dl').filter({ hasText: 'Stock' }).first().textContent()).trim(); };
  const stock = await size();
  ok(/114 × 84|1\d\d(\.\d)? × 8\d/.test(stock), '1: the stock covers the four: ' + stock);
  await shot('pattern-1-setup');

  console.log('\n== 2: Simulate');
  await tab('ops');
  const t4 = await seconds(), g4 = Number(await page.getAttribute('[data-mgouges]', 'data-mgouges'));
  ok(Math.abs((t4 - 15) - 4 * (t1 - 15)) <= 4, `2: four times the machining time of one part, with the one tool change of 15 s: ${t4} s against ${t1} s`);
  ok(Math.abs(g4 - 4 * g1) <= Math.max(8, g1) && !(await page.$('[data-mpatternwarn]')), `2: no overlap or outside warning; gouge cells ${g4} (one part ${g1})`);
  await page.locator('[data-mshowstock]').check(); await idle();
  await shot('pattern-2-stock');
  await page.click('[data-msimwin-open]');
  await page.waitForSelector('[data-msimwin-canvas]');
  await page.locator('[data-msimwin-bar]').evaluate((e) => { e.value = e.max; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForTimeout(800);
  await shot('pattern-2-simwindow');
  await page.click('[data-msimwin-close]');
  await page.locator('[data-mshowstock]').uncheck();

  console.log('\n== 3: Post (GRBL), every operation at all places');
  const a = await post('all-places');
  const want = ['1: X0 Y0', '2: X60 Y0', '3: X0 Y45', '4: X60 Y45'];
  ok(notes(a).join('|') === [...want, ...want].join('|') && changes(a) === 1, `3: pocket four times then the hole four times, one tool change: ${notes(a).join(' | ')}`);
  const ar = arcs(a), one = arcs(plain);
  ok(one.length > 0 && ar.length === 4 * one.length && ar.every((v, i) => v === one[i % one.length]), `3: arcs keep I and J at every place (${one.length} per part, ${ar.length} in all; ${one[0]})`);
  const block = (g, n) => { const l = lines(g); const at = l.map((x, i) => (/^\(Place /.test(x) ? i : -1)).filter((i) => i >= 0); return l.slice(at[n] + 1, at[n + 1] ? at[n + 1] - 1 : undefined); };
  const xy = (b) => { const xs = [], ys = []; let m = false; for (const l of b) { const x = l.match(/X(-?[\d.]+)/), y = l.match(/Y(-?[\d.]+)/); if (/^G[23]\b|^G1\b|^X|^Y/.test(l)) { if (x) xs.push(+x[1]); if (y) ys.push(+y[1]); } } return [Math.min(...xs), Math.min(...ys)]; };
  const m0 = xy(block(a, 0)), m3 = xy(block(a, 3));
  ok(Math.abs(m3[0] - m0[0] - 60) < 0.002 && Math.abs(m3[1] - m0[1] - 45) < 0.002, `3: place 4's pocket is the first one moved by 60 and 45: ${m0} -> ${m3}`);

  console.log('\n== 4: each place finished first');
  await pick('order', 'place');
  const b = await post('each-place');
  const each = ['1: X0 Y0', '1: X0 Y0', '2: X60 Y0', '2: X60 Y0', '3: X0 Y45', '3: X0 Y45', '4: X60 Y45', '4: X60 Y45'];
  ok(notes(b).join('|') === each.join('|') && changes(b) === 7, `4: pocket and hole of place 1, then place 2 …, ${changes(b)} tool changes`);
  await pick('order', 'op');

  console.log('\n== 5: place 3 switched off');
  await tab('setup');
  await page.click('[data-mplace="3"]'); await idle();
  await tab('setup');
  ok((await page.textContent('[data-mplacecount]')).includes('3 of 4'), '5: three of four places');
  await shot('pattern-5-off');
  const c = await post('three');
  ok(notes(c).join('|') === ['1: X0 Y0', '2: X60 Y0', '4: X60 Y45', '1: X0 Y0', '2: X60 Y0', '4: X60 Y45'].join('|'), '5: three parts in the file: ' + notes(c).join(' | '));
  const t3 = await seconds();
  ok(Math.abs((t3 - 15) - 3 * (t1 - 15)) <= 4, `5: three parts in the simulation: ${t3} s`);
  console.log('\n== 9: Undo steps back one change');
  await page.locator('[data-mtab="ops"]').focus(); await page.keyboard.press('Control+z'); await idle();
  ok(!(await setup()).pattern.off.length && (await setup()).pattern.dy === 45, '9: one Undo puts place 3 back and changes nothing else');
  await page.locator('[data-mtab="ops"]').focus(); await page.keyboard.press('Control+Shift+z'); await idle();
  ok((await setup()).pattern.off.join() === '2', '9: Redo switches it off again');

  console.log('\n== 6: typed places');
  await pick('kind', 'list');
  ok((await setup()).pattern.list.length === 4 && await page.locator('[data-mplace]').count() === 4, '6: switching to typed places starts from the places of the rows and columns');
  await pick('kind', 'list');
  await tab('setup');
  await page.fill('[data-mpattern="list"]', '0, 0\n80, 0\n80, 50'); await page.locator('[data-mpattern="list"]').evaluate((e) => e.blur()); await idle();
  const d = await post('typed');
  ok(notes(d).slice(0, 3).join('|') === ['1: X0 Y0', '2: X80 Y0', '3: X80 Y50'].join('|') && notes(d).length === 6, '6: three places at the typed offsets: ' + notes(d).join(' | '));
  await tab('setup');
  await page.fill('[data-mpattern="list"]', '0, 0\nx 80'); await page.locator('[data-mpattern="list"]').evaluate((e) => e.blur()); await page.waitForTimeout(500);
  ok(/Line 2/.test(await page.textContent('[data-status]')) && (await setup()).pattern.list.length === 3, '6: a line that cannot be read is named and nothing changes: ' + (await page.textContent('[data-status]')).trim());
  await tab('ops'); await tab('setup');
  await shot('pattern-6-typed');

  console.log('\n== 7: a typed stock too small');
  await page.locator('.pc-props select:has(option[value="fixed"])').selectOption('fixed'); await idle();
  await tab('setup');
  const warn = (await page.locator('[data-mpatternwarn="outside"]').textContent().catch(() => '')).trim();
  ok(/place 1, 2, 3\./.test(warn), '7: the places outside are named: "' + warn + '"');
  await shot('pattern-7-small-stock');
  const e = await post('small-stock');
  ok(notes(e).length === 6 && /^M30$/m.test(e), '7: Post still works');
  await tab('setup');
  await page.locator('.pc-props select:has(option[value="fixed"])').selectOption('offset'); await idle();

  console.log('\n== saved and reopened; 8: pattern off');
  const before = JSON.stringify((await setup()).pattern), saved = await pc(() => JSON.stringify(window.partcraft.part));
  await pc((t) => window.partcraft.openText(t, 'Bracket.partcraft.json'), json);
  await built();
  await pc((t) => window.partcraft.openText(t, 'Bracket.partcraft.json'), saved);
  await built();
  await page.selectOption('[data-workspace]', 'manufacture');
  await idle(); await tab('setup');
  ok(JSON.stringify((await setup()).pattern) === before && await page.locator('[data-mplace]').count() === 3, '9: saved and reopened, the pattern is kept: ' + before);
  await pick('kind', '');
  const off = await post('off');
  ok(!(await setup()).pattern && off === plain, '8: Pattern Off: the posted file is byte for byte the one-part file');
  ok(!(await overlay('manufacture-plate')), '8: the stock outline is gone');

  console.log('\n== not offered with round stock');
  await tab('setup');
  await page.locator('.pc-props select:has(option[value="cylinder"])').selectOption('cylinder'); await idle(); await tab('setup');
  ok(!!(await page.$('[data-mpatternno="cylinder"]')) && !(await page.$('[data-mpattern="kind"]')), 'the panel says why: ' + (await page.textContent('[data-mpatternno]')).trim());
  ok(h.problems.length === 0, 'pattern: no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
}

/** 0.16 MW.901: Post and Send are held when the checks found something (--hold, on the lab URL). */
export async function runHold(h) {
  const { page, ok, pc, built, shot, OUT } = h;
  const wait = (ms = 200) => page.waitForTimeout(ms);
  const tool = (c) => page.click(`.pc-tools [data-cmd="${c}"]`);
  const files = [];
  page.on('download', async (d) => { const file = path.join(OUT, files.length + '-' + d.suggestedFilename()); files.push({ name: d.suggestedFilename(), file, done: d.saveAs(file) }); });
  const read = async (k) => { await files[k].done; return fs.readFileSync(files[k].file, 'utf8'); };
  const posted = () => pc(() => window.__posted.length);
  const status = async () => (await page.textContent('[data-status]')).trim();
  const study = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.studies.manufacture)));
  const idle = async () => {
    await wait(700);
    await page.waitForFunction(() => !/Generating|Making/.test(document.querySelector('[data-status]')?.textContent || '') && window.partcraft.view.overlays.has('manufacture-paths'), null, { timeout: 180000 });
    await wait(500);
  };
  const post = async () => { await tool('manufacture-post'); await wait(900); };
  const box = () => page.evaluate(() => { const b = document.querySelector('dialog [data-mhold]'); return b ? { kind: b.dataset.mhold, text: b.closest('dialog').textContent, buttons: [...b.closest('dialog').querySelectorAll('button[data-key]')].map((x) => x.dataset.key) } : null; });
  const answer = async (key) => { await page.click(`dialog button[data-key="${key}"]`); await wait(900); };
  const param = async (k, v) => { const el = page.locator(`[data-mparam="${k}"]`); if (await el.evaluate((n) => n.tagName) === 'SELECT') await el.selectOption(v); else { await el.fill(String(v)); await el.press('Tab'); } await idle(); };
  const opsTab = async () => { await page.click('[data-mtab="ops"]'); await wait(200); };
  const plate = () => pc(() => {
    const { P, S } = window.partcraft, part = P.newPart('Plate'), a = S.newSketch();
    S.addRect(a, [0, 0], [120, 80]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 12 });
    return JSON.stringify(part);
  });
  await pc(() => { window.__posted = []; window.addEventListener('cc-cam-posted', (e) => window.__posted.push(e.detail.file)); });
  await pc(() => window.partcraft.exactReady());
  await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), await plate());
  await built();
  await page.selectOption('[data-workspace]', 'manufacture');
  await page.click('[data-mnew]');
  await page.waitForFunction(() => !!window.partcraft.part.studies?.manufacture);
  await opsTab();
  await tool('manufacture-contour');
  await page.waitForSelector('[data-mpick][aria-pressed="true"]');
  const top = await pc(() => {
    const v = window.partcraft.view, T = window.partcraft.host.THREE, rg = window.partcraft.regen, r = v.canvas.getBoundingClientRect();
    const E = rg.edges.flatMap((e) => [e.a, e.b]), b = [0, 1, 2].map((i) => [Math.min(...E.map((p) => p[i])), Math.max(...E.map((p) => p[i]))]);
    const up = [1, 2].find((i) => b[i][1] - b[i][0] < 13), o = [0, 1, 2].filter((i) => i !== up);
    for (const dx of [0, 0.2, -0.2, 0.35, -0.35]) for (const dy of [0, 0.15, -0.15, 0.3]) {
      const w = [0, 0, 0]; w[up] = b[up][1]; [dx, dy].forEach((d, k) => { w[o[k]] = (b[o[k]][0] + b[o[k]][1]) / 2 + d * (b[o[k]][1] - b[o[k]][0]); });
      const q = new T.Vector3(...w).project(v.camera), x = r.left + (q.x + 1) / 2 * r.width, y = r.top + (1 - q.y) / 2 * r.height;
      if (v.pickAt(x, y, { edges: false })?.kind === 'face') return { x, y };
    }
    return null;
  });
  await page.mouse.click(top.x, top.y);
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops[0]?.geo.faces.length === 1);
  await page.click('[data-mpick]');
  const name = (await study()).ops[0].name;

  console.log('\n== 1: a contour cut on the line gouges the part; Post gives no file');
  await param('bottomOff', -4);   // 4 mm into the 12 mm plate, so a cut on the line takes material out of the part
  await param('side', 'on');
  ok(await page.getAttribute('[data-mgouges]', 'data-mgouges') !== '0', 'the panel shows gouges: ' + await page.getAttribute('[data-mgouges]', 'data-mgouges'));
  await page.click('[data-mtab="setup"]'); await wait(200);
  ok(await page.isChecked('[data-mholdpost] input, input[data-mholdpost]'), 'Setup: the hold switch is on without being set');
  await shot('hold-setup');
  await post();
  let b = await box();
  ok(!!b && files.length === 0 && await posted() === 0, 'no file, no posted event, a box instead');
  ok(!!b && b.text.includes(name) && /cuts [\d.]+ mm into the part \(\d+ cells\)/.test(b.text), 'the box names the operation and the depth: ' + (b && b.text.slice(0, 160)));
  ok(/Not posted: the check found problems/.test(await status()), 'status says not posted');
  await shot('hold-box');
  await answer('show');
  ok(await page.isVisible('[data-mtab="ops"][aria-pressed="true"]') && await page.isVisible('[data-mparam="side"]') && files.length === 0, 'Show: the Operations tab with that operation selected, still no file');

  console.log('\n== 2: Post anyway');
  await post();
  await answer('anyway');
  ok(files.length === 1 && await posted() === 1, 'one file written, one posted event');
  const g1 = files.length ? await read(0) : '';
  ok(/^\(posted with 1 open finding of the check\)\n/.test(g1), 'the head of the file carries the comment: ' + g1.split('\n')[0]);
  ok(/downloaded/.test(await status()), 'status: ' + await status());

  console.log('\n== 3: fixed, Post downloads at once');
  await param('side', 'outside');
  await post();
  const g3 = files.length > 1 ? await read(1) : '';
  ok(!(await box()) && files.length === 2 && !/open finding/.test(g3) && /^\(Generated by PartCraft/.test(g3), 'no box, no comment line');

  console.log('\n== 4: a stepdown changed and Post pressed before the toolpaths are made again');
  await page.evaluate(() => {
    const el = document.querySelector('[data-mparam="stepdown"]');
    el.value = '3'; el.dispatchEvent(new Event('change', { bubbles: true }));
    document.querySelector('.pc-tools [data-cmd="manufacture-post"]').click();
  });
  await wait(300);
  b = await box();
  ok(!!b && b.kind === 'stale' && /older than the operations/.test(b.text) && b.buttons.join() === 'cancel,anyway,make' && files.length === 2, 'the older-than-the-operations box: ' + (b ? b.buttons.join() : 'none'));
  await shot('hold-stale');
  if (b) await answer('make');
  await idle();
  await post();
  ok(!(await box()) && files.length === 3, 'after Make toolpaths Post downloads');

  console.log('\n== 5: the switch off; saved and opened again');
  await param('side', 'on');
  await page.click('[data-mtab="setup"]'); await wait(200);
  await page.locator('[data-mholdpost] input, input[data-mholdpost]').first().click();
  await idle();
  ok((await study()).setup.holdPost === false, 'holdPost false written');
  await post();
  ok(!(await box()) && files.length === 4 && !/open finding/.test(await read(3)), 'the gouging program posts at once, no comment');
  const saved = await pc(() => JSON.stringify(window.partcraft.part));
  await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), saved);
  await built();
  await page.selectOption('[data-workspace]', 'manufacture');
  await page.click('[data-mtab="setup"]'); await wait(300);
  ok((await study()).setup.holdPost === false && !(await page.isChecked('[data-mholdpost] input, input[data-mholdpost]')), 'opened again: the switch is still off');
  await page.locator('[data-mholdpost] input, input[data-mholdpost]').first().click();
  await idle();
  ok(!('holdPost' in (await study()).setup), 'on again: nothing written');

  console.log('\n== 6: two sides with a gouge on side B only; Send; a sheet program');
  await pc(() => {
    const st = JSON.parse(JSON.stringify(window.partcraft.part.studies.manufacture));
    const a = st.ops[0]; a.params.side = 'outside';
    st.ops.push({ ...JSON.parse(JSON.stringify(a)), id: 'opb', name: 'Under side', side: 'b', params: { ...a.params, side: 'on' } });
    st.setup.sides = { about: 'x', split: null, overlap: 0.5 };
    window.partcraft.host.setStudy('manufacture', st, 'two sides');
  });
  await opsTab();
  await tool('manufacture-simulate'); await idle();
  const n0 = files.length, p0 = await posted();
  await post();
  b = await box();
  ok(!!b && b.text.includes('Under side') && files.length === n0 && await posted() === p0, 'neither file is written: ' + (b ? b.text.slice(0, 160) : 'no box'));
  if (b) await answer('anyway');
  await wait(800);
  ok(files.length === n0 + 2 && (await read(n0)).includes('open finding') && (await read(n0 + 1)).includes('open finding'), 'Post anyway: both files, each with the comment');
  await pc(() => { window.__sent = []; window.cadcraftDesktop = { machines: {} }; window.ccSendToMachine = async (o) => { window.__sent.push(o.files[0].name); return { ok: true }; }; window.partcraft.host.renderPanel(); });
  await opsTab();
  const p1 = await posted();
  await page.click('[data-msend]'); await wait(900);
  ok(!!(await box()) && (await pc(() => window.__sent.length)) === 0 && await posted() === p1, 'Send is held the same way');
  if (await box()) await answer('anyway');
  ok((await pc(() => window.__sent.length)) === 2, 'Send anyway sends both files');
  await pc(() => { delete window.ccSendToMachine; delete window.cadcraftDesktop; });
  const sheet = await pc(() => {
    const { P, S } = window.partcraft, part = P.newPart('Flat'), a = S.newSketch();
    S.addRect(a, [0, 0], [80, 50]);
    P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
    return JSON.stringify(part);
  });
  await pc((t) => window.partcraft.openText(t, 'Flat.partcraft.json'), sheet);
  await built();
  await page.selectOption('[data-workspace]', 'manufacture');
  await page.click('[data-mtab="ops"]').catch(() => {});
  await page.click('[data-mnew]');
  await opsTab();
  await tool('manufacture-contour');
  await page.waitForSelector('[data-mpick][aria-pressed="true"]');
  const inside = await pc(() => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  if (!(await study()).ops[0].geo.sketch?.loops.length) await page.mouse.click(inside.x, inside.y);
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops[0]?.geo.sketch?.loops.length > 0, null, { timeout: 20000 });
  await page.keyboard.press('Escape');
  await tool('manufacture-simulate'); await idle();
  const n1 = files.length;
  await post();
  ok(!(await box()) && files.length === n1 + 1 && /not checked/.test(await status()), 'a sheet program posts, and says it was not checked: ' + await status());
  const bad = h.problems.filter((m) => !/status of 429/.test(m));   // the server's rate limit turning away a request is not the app's
  if (bad.length < h.problems.length) console.log(`  note ${h.problems.length - bad.length} requests were turned away by the server's rate limit (429)`);
  ok(bad.length === 0, 'no console errors: ' + bad.join(' | ').slice(0, 400));
}

/** 0.16 MW.900: copy, paste, New operation after and Copy settings from, with a second window for the other part.
 *  tools/gpu-remote/run.sh --session mw900 --lab -- tools/partcraft-test/browser-manufacture.mjs --copy --remote */
export async function runCopy(h) {
  const { page, ok, F, BASE, ctx, shot } = h;
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(BASE).origin });
  const DEV = '/assets/apps/partcraft/dev/';
  const study = (p = page) => p.evaluate(() => window.partcraft.part.studies?.manufacture || null);
  const names = async (p = page) => ((await study(p))?.ops || []).map((o) => o.name).join(' | ');
  const status = async (p = page) => (await p.textContent('[data-status]')).trim();
  const appUrl = (p) => p.evaluate((d) => performance.getEntriesByType('resource').map((e) => e.name).find((n) => n.includes(d + 'ws-manufacture.js')) || d + 'ws-manufacture.js', DEV);
  const idle = async (p = page) => {
    const u = await appUrl(p);
    for (let i = 0; i < 40; i++) {
      await p.waitForTimeout(500);
      const done = await p.evaluate(async (u) => { const s = (await import(u))._state; return !s.busy && (!!s.error || !s.result || s.resultFor === window.partcraft.part.studies?.manufacture || JSON.stringify(s.resultFor) === JSON.stringify(window.partcraft.part.studies?.manufacture)); }, u);
      if (done) return;
    }
    throw new Error('toolpaths never settled');
  };
  const paths = async (p = page) => p.evaluate(async (u) => {
    const m = await import(u), r = m._state.result;
    return Object.fromEntries((r?.paths || []).map((q) => [q.op, { error: q.error || null, moves: JSON.stringify(q.moves), n: q.moves.length }]));
  }, await appUrl(p));
  const select = async (name, p = page) => { await p.click(`[data-mtab="ops"]`); await p.click(`[data-mop] >> .pc-node-name >> text="${name}"`); };
  const tool = (c, p = page) => p.click(`.pc-tools [data-cmd="${c}"]`);
  const count = async (n, p = page) => p.waitForFunction((n) => (window.partcraft.part.studies?.manufacture?.ops.length || 0) === n, n, { timeout: 30000 });
  // click the world point on a face matching `re` that the view really picks
  const pickFace = async (p, re, polar) => {
    const at = await p.evaluate(({ re, polar }) => {
      const pcw = window.partcraft, view = pcw.view, THREE = pcw.host.THREE, rg = pcw.regen, rx = new RegExp(re), rect = view.canvas.getBoundingClientRect();
      for (let i = 0; i < rg.faces.length; i++) {
        const f = rg.faces[i];
        if (!rx.test(f.name)) continue;
        const cands = [];
        if (f.type === 'cylinder') for (let a = 0; a < 360; a += 15) for (const y of [15, 5, 25]) cands.push([f.axis.o[0] + f.r * Math.cos(a * Math.PI / 180), y, f.axis.o[2] + f.r * Math.sin(a * Math.PI / 180)]);
        else for (const [r, a] of polar) cands.push([r * Math.cos(a * Math.PI / 180), f.o[1], r * Math.sin(a * Math.PI / 180)]);
        for (const w of cands) {
          const v = new THREE.Vector3(...w).project(view.camera);
          const x = rect.left + (v.x + 1) / 2 * rect.width, y = rect.top + (1 - v.y) / 2 * rect.height;
          const hit = view.pickAt(x, y, { edges: false });
          if (hit && hit.kind === 'face' && hit.face === i) return { x, y };
        }
      }
      return null;
    }, { re, polar });
    if (!at) throw new Error('face not on screen: ' + re);
    await p.mouse.click(at.x, at.y);
  };
  const DISC = [[62, -90], [62, 90], [62, 0], [62, 180], [88, -60], [88, 120]];
  const open = async (p, part) => {
    await p.evaluate(() => window.partcraft.exactReady());
    await p.evaluate((t) => window.partcraft.openText(t, 'Part.partcraft.json'), JSON.stringify(part));
    await p.evaluate(() => window.partcraft.built());
    await p.selectOption('[data-workspace]', 'manufacture');
  };

  console.log('\n== 1: copy Pocket, paste after Contour');
  const one = F.flange().part;
  await open(page, one);
  await page.click('[data-mnew]'); await page.waitForFunction(() => !!window.partcraft.part.studies?.manufacture);
  await page.click('[data-mtab="ops"]');
  await tool('manufacture-face'); await count(1);
  await tool('manufacture-pocket'); await count(2);
  await pickFace(page, '^f2\\.side:l17$', DISC);
  await page.fill('[data-mparam="stepdown"]', '10'); await page.press('[data-mparam="stepdown"]', 'Tab');
  await page.click('[data-mpick]');
  await tool('manufacture-contour'); await count(3);
  await pickFace(page, '^f2\\.side:l13$', DISC);
  await page.fill('[data-mparam="stepdown"]', '5'); await page.press('[data-mparam="stepdown"]', 'Tab');
  await page.click('[data-mpick]');
  await idle();
  const [face, pocket, contour] = (await study()).ops.map((o) => o.name);
  await select(pocket); await page.click('[data-mcopy]');
  await page.waitForFunction(() => /Copied/.test(document.querySelector('[data-status]').textContent));
  await select(contour); await page.click('[data-mpaste]'); await count(4);
  let st = await study();
  ok(st.ops.map((o) => o.name).join('|') === [face, pocket, contour, pocket + ' (2)'].join('|'), '1: order: ' + await names());
  const [a, b] = [st.ops[1], st.ops[3]];
  ok(a.id !== b.id && b.tool === a.tool && JSON.stringify(b.params) === JSON.stringify(a.params) && JSON.stringify(b.geo) === JSON.stringify(a.geo), '1: same tool, values and geometry, new id');
  await idle();
  let r = await paths();
  ok(r[b.id] && !r[b.id].error && r[b.id].moves === r[a.id].moves, `1: Make toolpaths gives the same path: ${r[a.id]?.n} and ${r[b.id]?.n} moves`);
  ok(/Pasted/.test(await status()), '1: status: ' + await status());
  await shot('copy-1-pasted');
  await page.locator('[data-mtab="ops"]').focus(); await page.keyboard.press('Control+z'); await count(3);
  ok(true, '1: one Undo removes it');

  console.log('\n== 2: keys in the list, paste twice');
  await select(pocket);
  await page.keyboard.press('Control+c');
  await page.waitForFunction(() => /Copied/.test(document.querySelector('[data-status]').textContent));
  await select(contour);
  await page.keyboard.press('Control+v'); await count(4); await idle();
  await page.keyboard.press('Control+v'); await count(5); await idle();
  st = await study();
  ok(new Set(st.ops.map((o) => o.id)).size === 5 && new Set(st.ops.map((o) => o.name)).size === 5 && st.ops[4].name === pocket + ' (3)', '2: Ctrl+C, Ctrl+V twice: ' + await names());
  ok(await page.evaluate(() => !!document.activeElement?.closest('[data-mlist]')), '2: the list keeps the focus');
  const nFeatures = await page.evaluate(() => window.partcraft.part.features.length);
  await page.locator('#pc-mname').focus(); await page.keyboard.press('Control+a'); await page.keyboard.press('Control+c'); await page.keyboard.press('Control+v'); await page.waitForTimeout(600);
  ok((await study()).ops.length === 5 && await page.evaluate(() => window.partcraft.part.features.length) === nFeatures, '2: Ctrl+C / Ctrl+V in the name box stay the box\'s own');
  await page.locator('[data-mtab="ops"]').focus(); await page.keyboard.press('Control+z'); await count(4); await idle();
  await page.locator('[data-mtab="ops"]').focus(); await page.keyboard.press('Control+z'); await count(3); await idle();

  console.log('\n== 5: New operation after, Copy settings from');
  await select(face);
  await page.selectOption('[data-mafter]', 'drill'); await count(4);
  st = await study();
  ok(st.ops.map((o) => o.type).join() === 'face,drill,pocket,contour', '5: the drill sits between Face and Pocket: ' + await names());
  await page.click('[data-mpick]'); await idle();
  await select(pocket); await idle();
  await page.fill('[data-mparam="clearance"]', '12'); await page.press('[data-mparam="clearance"]', 'Tab');
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops[2].params.clearance === 12); await idle();
  await select(contour);
  await page.selectOption('[data-mafter]', 'contour'); await count(5);
  await pickFace(page, '^f2\\.side:l13$', DISC);
  await page.click('[data-mpick]');
  await page.selectOption('[data-mparam="side"]', 'inside'); await idle();
  const before = (await study()).ops[4];
  const src = (await study()).ops.find((o) => o.name === pocket);
  await page.selectOption('[data-mfrom]', src.id);
  await page.waitForFunction(() => /Settings taken/.test(document.querySelector('[data-status]').textContent));
  const after = (await study()).ops[4];
  ok(after.tool === src.tool && after.params.stepdown === 10 && after.params.clearance === 12 && after.params.feedHeight === src.params.feedHeight, '5: tool, stepdown and heights equal Pocket\'s');
  ok(JSON.stringify(after.geo) === JSON.stringify(before.geo) && after.params.side === 'inside' && after.name === before.name, '5: its own geometry, side and name stay');
  await idle();
  ok(/Settings taken from .*: \d+\./.test(await status()), '5: the status names the count: ' + await status());
  await shot('copy-5-settings');

  console.log('\n== 6: detail operation and manual step');
  await select(pocket);
  await page.selectOption('[data-mdetail]', 'em3');
  await count(6);
  let det = (await study()).ops.find((o) => o.restOf);
  await select(det.name); await page.click('[data-mcopy]');
  await page.waitForFunction(() => /Copied/.test(document.querySelector('[data-status]').textContent));
  await select(contour); await page.click('[data-mpaste]'); await count(7); await idle();
  st = await study();
  const alone = st.ops.find((o) => o.name === det.name + ' (2)');
  ok(alone && !alone.restOf && alone.type === 'pocket' && alone.geo.faces.length === 1, '6: copied alone it is a plain operation on the main one\'s face');
  await select(contour);
  await page.selectOption('[data-mafter]', 'manual'); await count(8);
  await page.fill('[data-mlines]', 'M0\n(turn the clamp)'); await page.locator('[data-mlines]').evaluate((e) => e.blur()); await idle();
  const man = (await study()).ops.find((o) => o.type === 'manual');
  await select(man.name); await page.click('[data-mcopy]');
  await page.waitForFunction(() => /Copied/.test(document.querySelector('[data-status]').textContent));
  await page.click('[data-mpaste]'); await count(9); await idle();
  const mans = (await study()).ops.filter((o) => o.type === 'manual');
  ok(mans.length === 2 && JSON.stringify(mans[1].lines) === JSON.stringify(['M0', '(turn the clamp)']), '6: a manual step copies with its lines');

  console.log('\n== 3: second window, another part');
  // part one gets a tool part two does not have (a 7 mm cutter in place of the 6 mm one)
  const json = await page.evaluate(() => { const p = JSON.parse(JSON.stringify(window.partcraft.part)); const t = p.studies.manufacture.tools.find((x) => x.id === 'em6'); t.d = 7; t.name = 'Seven'; return JSON.stringify(p); });
  await open(page, JSON.parse(json)); await idle();
  await select(pocket); await page.click('[data-mcopy]');
  await page.waitForFunction(() => /Copied/.test(document.querySelector('[data-status]').textContent));
  const two = await ctx.newPage();
  two.on('console', (m) => { if (m.type() === 'error') h.problems.push('console (2): ' + m.text()); });
  two.on('pageerror', (e) => h.problems.push('pageerror (2): ' + e.message));
  await two.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await two.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  const other = F.flange({ holes: 6, boltR: 70 }).part; other.name = 'Second';
  await open(two, other);
  ok(!(await study(two)), '3: the other part has no Manufacture study yet');
  await two.click('[data-mpaste]'); await count(1, two); await idle(two);
  let s2 = await study(two);
  const tools = s2.tools.length;
  ok(s2.ops[0].name === pocket && s2.tools.filter((x) => x.name === 'Seven').length === 1 && s2.ops[0].tool === s2.tools.find((x) => x.name === 'Seven').id, '3: the operation arrives with its tool added');
  ok(s2.ops[0].geo.faces.length === 0 && /Pick the geometry for/.test(await status(two)), '3: geometry is asked for: ' + await status(two));
  await two.bringToFront(); await shot('copy-3-first', two);
  await two.click('[data-mpaste]'); await count(2, two); await idle(two);
  s2 = await study(two);
  ok(s2.tools.length === tools && s2.ops[1].tool === s2.ops[0].tool && s2.ops[1].name === pocket + ' (2)', '3: pasted again, the tool is not added twice');
  await select(pocket, two); await two.click('[data-mpick]');
  await pickFace(two, '^f2\\.side:l17$', DISC);
  await two.click('[data-mpick]'); await idle(two);
  const r2 = await paths(two), o2 = (await study(two)).ops[0];
  ok(o2.geo.faces.length === 1 && r2[o2.id] && !r2[o2.id].error && r2[o2.id].n > 0, `3: after picking a face it computes (${r2[o2.id]?.n} moves)`);

  console.log('\n== 4: copy the setup, paste with and without the choice');
  await page.bringToFront();
  await page.click('[data-mtab="setup"]');
  await page.locator('.pc-props select:has(option[value="model-origin"])').first().selectOption('model-top-centre');
  await page.locator('.pc-props select:has(option[value="heidenhain"])').first().selectOption('linuxcnc');
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.setup.machine.post === 'linuxcnc');
  await page.locator('.pc-props input[type="number"]').first().fill('7'); await page.locator('.pc-props input[type="number"]').first().press('Tab'); await idle();
  const set1 = (await study()).setup, n1 = (await study()).ops.length;
  await page.click('[data-mcopysetup]');
  await page.waitForFunction(() => /Setup copied/.test(document.querySelector('[data-status]').textContent));
  await two.bringToFront();
  const set2 = (await study(two)).setup;
  await two.click('[data-mtab="ops"]'); await two.click('[data-mpaste]');
  await two.waitForSelector('[data-mpastebox]');
  ok(!(await two.isChecked('[data-mpastesetup]')), '4: the choice is off by default');
  await shot('copy-4-dialog', two);
  await two.click('[data-mpasteok]'); await count(2 + n1, two); await idle(two);
  ok(JSON.stringify((await study(two)).setup) === JSON.stringify(set2), '4: without it only the operations arrive');
  await two.click('[data-mtab="ops"]'); await two.click('[data-mpaste]');
  await two.check('[data-mpastesetup]'); await two.click('[data-mpasteok]'); await count(2 + 2 * n1, two); await idle(two);
  const got = (await study(two)).setup;
  ok(JSON.stringify(got.stock) === JSON.stringify(set1.stock) && got.origin === set1.origin && got.machine.post === 'linuxcnc', `4: with it stock (${got.stock.side}), origin (${got.origin}) and control (${got.machine.post}) match`);
  const ids = (await study(two)).ops;
  const dets = ids.filter((o) => o.restOf);
  ok(dets.length >= 1 && dets.every((d) => ids.some((m) => m.id === d.restOf && !m.restOf)), '6: with its main operation a detail operation stays one, of the pasted main one');

  console.log('\n== 7: plain words on the clipboard; save and reopen');
  await two.evaluate(() => navigator.clipboard.writeText('just some words'));
  const held = JSON.stringify(await study(two));
  await two.click('[data-mtab="ops"]'); await two.click('[data-mpaste]');
  await two.waitForFunction(() => /holds no copied operations/.test(document.querySelector('[data-status]').textContent), null, { timeout: 10000 });
  ok(JSON.stringify(await study(two)) === held, '7: nothing changes and it says so: ' + await status(two));
  const saved = await two.evaluate(() => JSON.stringify(window.partcraft.part));
  await open(two, JSON.parse(saved)); await idle(two);
  const sorted = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x));   // a reader may order keys its own way
  ok(sorted(await study(two)) === sorted(JSON.parse(held)), '7: saved and reopened, the study is the same');
  await shot('copy-7-reopened', two);
  const limited = h.problems.filter((m) => /status of 429/.test(m)), errors = h.problems.filter((m) => !/status of 429/.test(m));
  if (limited.length) console.log(`  note ${limited.length} requests were turned away by the server's rate limit (429)`);
  ok(errors.length === 0, '7: no console errors' + (errors.length ? ':\n    ' + errors.join('\n    ') : ''));
}

/**
 * 0.16 MW.902: the operator's setup sheet on the lab URL.
 *   tools/gpu-remote/run.sh --session mw902 --lab -- tools/partcraft-test/browser-manufacture.mjs --sheet --remote
 */
export async function runSheet(h) {
  const { page, ok, pc, built, shot, OUT, F } = h;
  const wait = (ms = 200) => page.waitForTimeout(ms);
  const tool = (c) => page.click(`.pc-tools [data-cmd="${c}"]`);
  const study = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.studies.manufacture)));
  const idle = async () => {
    await wait(700);
    await page.waitForFunction(() => !/Generating|Making/.test(document.querySelector('[data-status]')?.textContent || '') && window.partcraft.view.overlays.has('manufacture-paths'), null, { timeout: 180000 });
    await wait(600);
  };
  const open = async (part) => { await pc((t) => window.partcraft.openText(t, 'Sheet.partcraft.json'), JSON.stringify(part)); await built(); await page.selectOption('[data-workspace]', 'manufacture'); await idle(); };
  const setupTab = async () => { await page.click('[data-mtab="setup"]'); await wait(250); };
  const opsTab = async () => { await page.click('[data-mtab="ops"]'); await wait(250); };
  /** Press Setup sheet → the preview window, its saved file's text and what is on the page. */
  const sheet = async (how = 'panel') => {
    if (how === 'panel') await opsTab();
    const [win] = await Promise.all([page.waitForEvent('popup'), how === 'panel' ? page.click('[data-msheet]') : tool('manufacture-sheet')]);
    win.on('console', (m) => { if (m.type() === 'error') h.problems.push('console (sheet): ' + m.text()); });
    await win.waitForSelector('[data-s="ops"]');
    const [dl] = await Promise.all([win.waitForEvent('download'), win.click('a[data-s="save"]')]);
    const file = path.join(OUT, dl.suggestedFilename()); await dl.saveAs(file);
    const data = await win.evaluate(() => [...document.querySelectorAll('.page')].map((p) => {
      const txt = (s) => p.querySelector(`[data-s="${s}"]`)?.textContent || null;
      return {
        title: txt('title'), stock: txt('stock'), origin: txt('origin'), note: txt('note'), findings: txt('findings'), stale: txt('stale'), turn: txt('turn'),
        total: txt('total'), pins: p.querySelectorAll('[data-s="pins"] tbody tr').length,
        tools: [...p.querySelectorAll('[data-s="tools"] tbody tr')].map((r) => ({ n: Number(r.dataset.tool), d: r.querySelector('[data-s="d"]').textContent })),
        ops: [...p.querySelectorAll('[data-s="ops"] tbody tr')].map((r) => { const c = (s) => r.querySelector(`[data-s="${s}"]`)?.textContent ?? null; return { name: c('name'), feed: c('feed'), plunge: c('plunge'), rpm: c('rpm'), deepest: c('deepest'), seconds: Number(r.querySelector('[data-seconds]')?.dataset.seconds) }; }),
        images: [...p.querySelectorAll('img')].map((i) => [i.naturalWidth, i.naturalHeight]), bolds: p.querySelectorAll('b').length,
      };
    }));
    return { win, data, html: fs.readFileSync(file, 'utf8'), name: dl.suggestedFilename() };
  };
  const pages = async (win, format) => ((await win.pdf({ format, printBackground: true })).toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) || []).length;
  /** The panel's rows (dt → dd) of the operation n. */
  const panelOp = async (n) => { await opsTab(); await page.locator('.pc-list [data-mop]').nth(n).click(); await wait(300); return page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.pc-dl dt')].map((d) => [d.textContent, d.nextElementSibling?.textContent]))); };
  const panelStock = async () => { await setupTab(); return page.evaluate(() => [...document.querySelectorAll('.pc-dl dt')].filter((d) => d.textContent === 'Stock').map((d) => d.nextElementSibling.textContent)[0]); };
  const nums = (s) => (s.match(/-?\d+(\.\d+)?/g) || []).map(Number);

  console.log('\n== 1: Face, Pocket, Drill on the flange');
  await pc(() => window.partcraft.exactReady());
  const flange = F.flange().part; flange.name = 'Flange <b>&';
  await pc((t) => window.partcraft.openText(t, 'Flange.partcraft.json'), JSON.stringify(flange));
  await built();
  await page.selectOption('[data-workspace]', 'manufacture');
  await page.click('[data-mnew]');
  await page.waitForFunction(() => !!window.partcraft.part.studies?.manufacture);
  await opsTab();
  ok(!(await page.locator('[data-msheet]').count()) || await page.isDisabled('[data-msheet]'), 'no sheet before there are toolpaths');
  await tool('manufacture-face');
  await page.waitForSelector('[data-mop]');
  await tool('manufacture-pocket');
  await page.waitForSelector('[data-mpick][aria-pressed="true"]');
  const spot = await pc(() => {
    const pcw = window.partcraft, view = pcw.view, THREE = pcw.host.THREE, rg = pcw.regen, rect = view.canvas.getBoundingClientRect();
    const i = rg.faces.findIndex((f) => f.name === 'f2.side:l17');
    for (const [r, a] of [[62, -90], [62, 90], [62, 0], [62, 180], [88, -60], [88, 120]]) {
      const v = new THREE.Vector3(r * Math.cos(a * Math.PI / 180), rg.faces[i].o[1], r * Math.sin(a * Math.PI / 180)).project(view.camera);
      const x = rect.left + (v.x + 1) / 2 * rect.width, y = rect.top + (1 - v.y) / 2 * rect.height;
      const hit = view.pickAt(x, y, { edges: false });
      if (hit && hit.kind === 'face' && hit.face === i) return { x, y };
    }
    return null;
  });
  await page.mouse.click(spot.x, spot.y);
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops[1]?.geo.faces.length === 1);
  await page.click('[data-mpick]');
  await tool('manufacture-drill');
  await page.waitForSelector('[data-mpick][aria-pressed="true"]');
  await page.click('[data-views-menu] summary'); await page.click('[data-cmd="view-top"]'); await wait(300);
  const holes = await pc(() => {
    const pcw = window.partcraft, view = pcw.view, THREE = pcw.host.THREE, rg = pcw.regen, rect = view.canvas.getBoundingClientRect(), out = [];
    rg.faces.forEach((f) => {
      if (!/^f4\.wall/.test(f.name)) return;
      for (let a = 0; a < 360; a += 20) {
        const v = new THREE.Vector3(f.axis.o[0] + 7 * Math.cos(a * Math.PI / 180), 30, f.axis.o[2] + 7 * Math.sin(a * Math.PI / 180)).project(view.camera);
        const x = rect.left + (v.x + 1) / 2 * rect.width, y = rect.top + (1 - v.y) / 2 * rect.height;
        const hit = view.pickAt(x, y);
        if (hit && hit.kind === 'edge' && hit.edge >= 0 && rg.edges[hit.edge].faces.includes(f.name)) { out.push({ x, y }); break; }
      }
    });
    return out;
  });
  for (const p of holes) { await page.mouse.click(p.x, p.y); await wait(60); }
  await page.keyboard.press('Escape');
  await page.click('[data-views-menu] summary'); await page.click('[data-cmd="view-iso"]'); await wait(300);
  // three different tools, and names that need escaping
  await opsTab();
  await page.evaluate(() => { const pcw = window.partcraft, s = JSON.parse(JSON.stringify(pcw.part.studies.manufacture)); s.ops[0].tool = 'fm50'; s.ops[1].tool = 'em6'; s.ops[1].name = 'Pocket <b>&'; s.ops[2].tool = 'dr14'; pcw.host.setStudy('manufacture', s, 'tools'); });
  await page.click('[data-mtab="tools"]'); await opsTab();
  await tool('manufacture-simulate'); await idle();
  await setupTab();
  await page.fill('[data-mnote]', 'Clamp on the <long> side & check'); await page.locator('[data-mnote]').evaluate((e) => e.blur()); await idle();
  const s1 = await study();
  ok(s1.setup.note === 'Clamp on the <long> side & check' && s1.ops.map((o) => o.tool).join() === 'fm50,em6,dr14', 'the note is in the setup; three tools: ' + s1.ops.map((o) => o.tool).join());
  const stockPanel = await panelStock();
  const panel = [await panelOp(0), await panelOp(1), await panelOp(2)];
  await opsTab();
  const total = Number(await page.getAttribute('[data-mtime]', 'data-mtime'));
  const overlaysBefore = await pc(() => [...window.partcraft.view.overlays.keys()].sort().join());
  const camBefore = await pc(() => JSON.stringify(window.partcraft.view.camState()));
  const a = await sheet();
  const d = a.data[0];
  ok(a.data.length === 1 && a.name.endsWith('setup sheet.html'), 'one page, saved as ' + a.name);
  ok(nums(d.stock).slice(0, 3).join() === nums(stockPanel).slice(0, 3).join(), `stock as the panel: "${d.stock}" / "${stockPanel}"`);
  ok(/G54/.test(d.origin) && /Stock top, front left/i.test(d.origin), 'origin in words and G54: ' + d.origin);
  ok(d.tools.map((t) => t.n + ':' + t.d).join() === '7:50,1:6,5:14', 'three tools in order of use with their diameters: ' + d.tools.map((t) => t.n + ':' + t.d).join());
  ok(d.ops.length === 3 && d.ops[1].name === 'Pocket <b>&' && d.title === 'Flange <b>&' && d.bolds === 0, 'three operations in order, names shown as typed');
  const feeds = panel.map((p) => nums(p['Feed / plunge'] || '').slice(0, 2).join());
  ok(d.ops.map((o) => [Number(o.feed), Number(o.plunge)].join()).join(' ') === feeds.join(' '), `feeds and plunges as the panel: ${feeds.join(' ')} / ${d.ops.map((o) => o.feed + ',' + o.plunge).join(' ')}`);
  const sum = d.ops.reduce((n, o) => n + o.seconds, 0);
  ok(Math.abs(sum - total) <= 1, `operation times add up to the panel's total (${sum} s / ${total} s)`);
  ok(d.note.includes('Clamp on the <long> side & check'), 'the note is on the sheet');
  ok(d.images.length === 2 && d.images.every(([w, hh]) => w > 100 && hh > 60), 'two pictures: ' + JSON.stringify(d.images));
  ok(!/<script/i.test(a.html) && !/https?:/i.test(a.html), 'no script, no http link in the saved file');
  ok(await pc(() => [...window.partcraft.view.overlays.keys()].sort().join()) === overlaysBefore && await pc(() => JSON.stringify(window.partcraft.view.camState())) === camBefore, 'the view is put back as it was');
  await a.win.setViewportSize({ width: 900, height: 1200 });
  await shot('sheet-1', a.win);
  const [a4, letter] = [await pages(a.win, 'A4'), await pages(a.win, 'Letter')];
  ok(a4 === 1 && letter === 1, `printed: ${a4} page on A4, ${letter} on Letter`);
  await a.win.emulateMedia({ media: 'print' }); await a.win.setViewportSize({ width: 726, height: 1000 });
  ok(await a.win.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('table')].every((t) => t.getBoundingClientRect().right <= innerWidth + 1)), 'no table cut off at the printed width');
  await shot('sheet-1-print', a.win);
  await a.win.close();
  const b = await sheet('toolbar');
  ok(b.data[0].ops.length === 3, 'the toolbar button opens it too');
  await b.win.close();
  await opsTab();
  await page.evaluate(() => { window.__open = window.open; window.open = () => null; });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-msheet]')]);
  ok(dl.suggestedFilename().endsWith('setup sheet.html'), 'no pop-up window: the file is downloaded instead');
  await page.evaluate(() => { window.open = window.__open; });

  console.log('\n== 3: inches; the note survives save and reopen');
  const saved = JSON.parse(await pc(() => JSON.stringify(window.partcraft.P.toJSON ? JSON.parse(window.partcraft.P.toJSON(window.partcraft.part)) : window.partcraft.part)));
  ok(saved.version >= 130, 'saved with a file version an older reader refuses: ' + saved.version);
  await open({ ...saved, sizeUnits: { unit: 'in' } });
  const stockIn = await panelStock();
  const pin = await panelOp(1);
  const c = await sheet();
  ok(c.data[0].note.includes('<long>'), 'the note is there after reopening');
  ok(nums(c.data[0].stock).slice(0, 3).join() === nums(stockIn).slice(0, 3).join() && / in/.test(c.data[0].stock), `inch stock as the panel: "${c.data[0].stock}" / "${stockIn}"`);
  ok([Number(c.data[0].ops[1].feed), Number(c.data[0].ops[1].plunge)].join() === nums(pin['Feed / plunge']).slice(0, 2).join() && c.data[0].tools[1].d === '0.23622', `inch feeds as the panel: ${pin['Feed / plunge']} / ${c.data[0].ops[1].feed}, ${c.data[0].ops[1].plunge}; d ${c.data[0].tools[1].d}`);
  await c.win.close();

  console.log('\n== 4: two sides');
  await open(saved);
  await setupTab();
  await page.locator('[data-msides="on"]').click(); await idle();
  await page.evaluate(() => { const pcw = window.partcraft, s = JSON.parse(JSON.stringify(pcw.part.studies.manufacture)); s.ops[2].side = 'b'; s.setup.stock.side = 20; s.setup.sides.pins = [[8, 8], [8, 232]]; s.setup.sides.pinDia = 6; pcw.host.setStudy('manufacture', s, 'side'); });
  await opsTab(); await tool('manufacture-simulate'); await idle();
  const two = await study();
  const e = await sheet();
  ok(e.data.length === 2 && e.data[1].pins === two.setup.sides.pins.length && !e.data[0].pins && /turn the stock over/.test(e.data[1].turn), `two pages; ${e.data[1]?.pins} pins on B with the turn instruction`);
  const n2 = await pages(e.win, 'A4');
  ok(n2 === 2, `two printed pages (${n2})`);
  await shot('sheet-2', e.win);
  await e.win.close();

  console.log('\n== 6: a gouge; toolpaths older than the operations');
  await open(await pc(() => {
    const { P, S } = window.partcraft, part = P.newPart('Plate'), a = S.newSketch();
    S.addRect(a, [0, 0], [120, 80]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 12 });
    return part;
  })).catch(() => {});
  await page.selectOption('[data-workspace]', 'manufacture');
  if (await page.locator('[data-mnew]').count()) await page.click('[data-mnew]');
  await opsTab();
  await tool('manufacture-contour');
  await page.waitForSelector('[data-mpick][aria-pressed="true"]');
  const top = await pc(() => {
    const v = window.partcraft.view, T = window.partcraft.host.THREE, rg = window.partcraft.regen, r = v.canvas.getBoundingClientRect();
    const E = rg.edges.flatMap((e) => [e.a, e.b]), b = [0, 1, 2].map((i) => [Math.min(...E.map((p) => p[i])), Math.max(...E.map((p) => p[i]))]);
    const up = [1, 2].find((i) => b[i][1] - b[i][0] < 13), o = [0, 1, 2].filter((i) => i !== up);
    for (const dx of [0, 0.2, -0.2, 0.35, -0.35]) for (const dy of [0, 0.15, -0.15, 0.3]) {
      const w = [0, 0, 0]; w[up] = b[up][1]; [dx, dy].forEach((d, k) => { w[o[k]] = (b[o[k]][0] + b[o[k]][1]) / 2 + d * (b[o[k]][1] - b[o[k]][0]); });
      const q = new T.Vector3(...w).project(v.camera), x = r.left + (q.x + 1) / 2 * r.width, y = r.top + (1 - q.y) / 2 * r.height;
      if (v.pickAt(x, y, { edges: false })?.kind === 'face') return { x, y };
    }
    return null;
  });
  await page.mouse.click(top.x, top.y);
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops[0]?.geo.faces.length === 1);
  await page.click('[data-mpick]');
  const param = async (k, v) => { const el = page.locator(`[data-mparam="${k}"]`); if (await el.evaluate((n) => n.tagName) === 'SELECT') await el.selectOption(v); else { await el.fill(String(v)); await el.press('Tab'); } await idle(); };
  await param('bottomOff', -4); await param('side', 'on');
  const g = await sheet();
  ok(/cuts [\d.]+ mm into the part/.test(g.data[0].findings || '') && !g.data[0].stale, 'the gouge is listed at the top: ' + (g.data[0].findings || '').slice(0, 120));
  await g.win.close();
  await opsTab();
  const [win] = await Promise.all([page.waitForEvent('popup'), page.evaluate(() => {
    const el = document.querySelector('[data-mparam="stepdown"]');
    el.value = '3'; el.dispatchEvent(new Event('change', { bubbles: true }));
    document.querySelector('.pc-tools [data-cmd="manufacture-sheet"]').click();
  })]);
  await win.waitForSelector('[data-s="ops"]');
  ok(/older than the operations/.test(await win.textContent('[data-s="stale"]').catch(() => '')), 'stale toolpaths: the sheet says so');
  await shot('sheet-stale', win);
  await win.close();

  console.log('\n== the ribbon layout');
  await page.goto(h.BASE + '/lab/partcraft?workspace=pro-cad1', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await pc(() => window.partcraft.exactReady());
  await pc((t) => window.partcraft.openText(t, 'Sheet.partcraft.json'), JSON.stringify(saved));
  await built();
  await page.evaluate(() => { const s = document.querySelector('[data-workspace]'); s.value = 'manufacture'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await idle();
  await page.getByText('Studies', { exact: true }).first().click();
  await wait(600);
  const ribbon = page.getByRole('button', { name: 'Setup sheet' }).locator('visible=true').first();
  await shot('sheet-ribbon');
  const [rw] = await Promise.all([page.waitForEvent('popup', { timeout: 20000 }), ribbon.click({ timeout: 20000 })]);
  await rw.waitForSelector('[data-s="ops"]');
  ok(await rw.locator('img').count() === 2, 'ribbon layout: its Setup sheet button opens the sheet with both pictures');
  await rw.close();
  const errors = h.problems.filter((m) => !/status of 429/.test(m));
  ok(errors.length === 0, 'no console errors' + (errors.length ? ':\n    ' + errors.join('\n    ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--sheet') || process.argv.includes('--hold') || process.argv.includes('--copy') || process.argv.includes('--pattern') || process.argv.includes('--manual') || process.argv.includes('--order') || process.argv.includes('--window') || ((process.argv.includes('--tabs') || process.argv.includes('--open')) && process.argv.includes('--remote'))) {   // the workstation: tools/gpu-remote/run.sh --session mw472 --lab -- tools/partcraft-test/browser-manufacture.mjs --tabs --remote --exact
    const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
    const { launch, labCookie, BASE, machine } = await import('../gpu-remote/browser.mjs');
    const { exactInit, quietInit } = await import('./browser-harness.mjs');
    const OUT = path.join(REPO, process.argv.includes('--sheet') ? 'tmp/shots/partcraft-sheet' : process.argv.includes('--hold') ? 'tmp/shots/partcraft-hold' : process.argv.includes('--copy') ? 'tmp/shots/partcraft-copy' : process.argv.includes('--pattern') ? 'tmp/shots/partcraft-pattern' : process.argv.includes('--manual') ? 'tmp/shots/partcraft-manual' : process.argv.includes('--order') ? 'tmp/shots/partcraft-order' : 'tmp/shots/partcraft-tabs'); fs.mkdirSync(OUT, { recursive: true });
    let pass = 0, fail = 0;
    const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
    const browser = await launch({ webgl: true });
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    await ctx.addCookies(labCookie());
    await quietInit(ctx); await exactInit(ctx);
    const page = await ctx.newPage();
    const problems = [];
    page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
    page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
    await page.goto(BASE + '/lab/partcraft' + (process.argv.includes('--sheet') ? '?workspace=standard' : ''), { waitUntil: 'networkidle' });   // --sheet: classic first, then PRO-cad1
    await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
    await page.evaluate(() => window.partcraft.exactReady());
    const h = { page, ok, problems, OUT, BASE, F: process.argv.includes('--hold') ? null : await import('./fixtures.mjs'), pc: (fn, a) => page.evaluate(fn, a), built: () => page.evaluate(() => window.partcraft.built()),
      ctx, shot: async (n, p = page) => { await p.waitForTimeout(150); await p.screenshot({ path: path.join(OUT, n + '.png') }); },
      tool: (c) => page.click(`.pc-tools [data-cmd="${c}"]`), statusText: () => page.textContent('[data-status]') };
    try { console.log('machine: ' + await machine(await browser.newPage())); await (process.argv.includes('--sheet') ? runSheet(h) : process.argv.includes('--hold') ? runHold(h) : process.argv.includes('--copy') ? runCopy(h) : process.argv.includes('--pattern') ? runPattern(h) : process.argv.includes('--manual') ? runManual(h) : process.argv.includes('--order') ? runOrder(h) : process.argv.includes('--open') ? runOpen(h) : process.argv.includes('--window') ? runWindow(h) : runTabs(h)); } catch (e) { fail++; console.log('  FAIL ' + (e.stack || e.message)); await page.screenshot({ path: path.join(OUT, 'zz-failure.png') }).catch(() => {}); }
    await browser.close();
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
  }
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { if (process.argv.includes('--window')) await runWindow(h); else if (process.argv.includes('--open')) await runOpen(h); else if (process.argv.includes('--tabs')) await runTabs(h); else await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
