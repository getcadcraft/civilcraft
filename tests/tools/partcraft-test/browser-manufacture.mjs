#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-manufacture.mjs — PartCraft's Manufacture workspace in headless Chromium, by clicks: the flange, a new setup,
 * Face, Pocket (the disc top picked in the view, step-down typed), Drill (the eight bolt holes picked), Contour (the
 * Ø200 rim picked), toolpaths and the stock simulated in the compute worker with no gouges, playback, the stock
 * overlay, GRBL G-code downloaded and read back by test-cam.mjs's parser (hole points at the bolt circle, depths,
 * arcs), the study saved in the part, one toolbar row at 1440 px, back to Design, no console errors.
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

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if ((process.argv.includes('--tabs') || process.argv.includes('--open')) && process.argv.includes('--remote')) {   // the workstation: tools/gpu-remote/run.sh --session mw472 --lab -- tools/partcraft-test/browser-manufacture.mjs --tabs --remote --exact
    const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
    const { launch, labCookie, BASE, machine } = await import('../gpu-remote/browser.mjs');
    const { exactInit, quietInit } = await import('./browser-harness.mjs');
    const OUT = path.join(REPO, 'tmp/shots/partcraft-tabs'); fs.mkdirSync(OUT, { recursive: true });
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
    await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
    await page.evaluate(() => window.partcraft.exactReady());
    const h = { page, ok, problems, OUT, BASE, pc: (fn, a) => page.evaluate(fn, a), built: () => page.evaluate(() => window.partcraft.built()),
      shot: async (n) => { await page.waitForTimeout(150); await page.screenshot({ path: path.join(OUT, n + '.png') }); },
      tool: (c) => page.click(`.pc-tools [data-cmd="${c}"]`), statusText: () => page.textContent('[data-status]') };
    try { console.log('machine: ' + await machine(await browser.newPage())); await (process.argv.includes('--open') ? runOpen(h) : runTabs(h)); } catch (e) { fail++; console.log('  FAIL ' + (e.stack || e.message)); await page.screenshot({ path: path.join(OUT, 'zz-failure.png') }).catch(() => {}); }
    await browser.close();
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
  }
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { if (process.argv.includes('--open')) await runOpen(h); else if (process.argv.includes('--tabs')) await runTabs(h); else await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
