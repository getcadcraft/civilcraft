#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-hardware645.mjs — MW.645 (wall mounts and zip-tie slots) on the page as it ships: https://getcadcraft.com/lab/partcraft (the mesh kernel).
 * A 4 mm plate, a real click on its face, Printed hardware > Keyhole slot (M4), a section view; 2 mm: refused. French cleat (two strips, 45 and 60
 * degrees). Adhesive strip seat of typed sizes. A box: zip-tie slots on a side wall and an anchor on the floor (real clicks); too wide a tie refused.
 * Save (download), reload the page, open the file again; STL export holds every piece.
 * MW.794 (Board pegs): the acceptance steps on an 80 x 60 x 4 plate, pegs and wire. `--pegs` runs only those.
 * MW.805 (Board joiner): the acceptance steps, plate and clip, in an empty part. `--joiner` runs only those.
 * MW.1066 (Board joiner, Made for: Slots): the acceptance steps in an empty part. `--joinslots` runs only those.
 * Perforated board: the acceptance steps in an empty part on the top plane. `--board` runs only those.
 *   tools/gpu-remote/run.sh --session mw645 --lab --with public_html/assets/apps/partcraft/dev -- tools/partcraft-test/browser-hardware645.mjs
 *   (on the VPS: node tools/partcraft-test/browser-hardware645.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/mw645/shots'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, t) => Math.abs(a - b) <= t;
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
// the shared lab test account may keep another language (another run sets it): this script reads English labels
await ctx.addCookies([{ name: 'cc_lang', value: 'en', url: BASE }]);
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('partcraft.exactKernel'); const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.off = { ...(p.off || {}), print3d: 'user' }; if (p.on) delete p.on.print3d; localStorage.setItem(k, JSON.stringify(p)); } catch { /* no storage */ } });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const limited = [];   // requests the server's rate limit turned away (429), by address
page.on('response', (r) => { if (r.status() === 429) limited.push(new URL(r.url()).pathname); });
page.on('dialog', (d) => d.accept());
const pc = (fn, a) => page.evaluate(fn, a);
const built = () => pc(() => window.partcraft.built());
const settle = async () => { await built(); await page.waitForTimeout(300); await built(); };
const shot = async (n) => { await page.waitForTimeout(200); await page.screenshot({ path: path.join(OUT, n + '.png') }); };
const goto = async () => { await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 }); await built(); await noRecover(); };
const noRecover = () => pc(() => { for (const b of document.querySelectorAll('button')) if (/^not now$/i.test(b.textContent.trim())) b.click(); });
const open = async (text, name) => { await pc((a) => window.partcraft.openText(a.text, a.name), { text, name }); await settle(); };
const empty = () => open(JSON.stringify({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }), 'Part1.partcraft.json');
/** A block w x h x d drawn on the front plane (x, y), extruded toward +z; `pocket`: a pocket 2 mm in from each side, leaving that floor. */
const block = async (w, h, d, floor = 0) => {
  const text = await pc(async ({ w, h, d, floor }) => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('Block');
    const sk = (plane, a, b) => { const s = S.newSketch(); S.addRect(s, a, b); return P.addFeature(part, 'sketch', { plane, sketch: s }); };
    const ex = P.addFeature(part, 'extrude', { sketch: sk({ kind: 'base', name: 'front' }, [0, 0], [w, h]).id, depth: d });
    if (floor) P.addFeature(part, 'extrude', { sketch: sk({ kind: 'face', feature: ex.id, face: 'end' }, [2, 2], [w - 2, h - 2]).id, depth: d - floor, op: 'cut' });
    return P.toJSON(part);
  }, { w, h, d, floor });
  await empty(); await open(text, 'Block.partcraft.json');
};
const feats = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.features)));
const last = async () => (await feats()).at(-1);
const bad = () => pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([, r]) => r.message || r.status));
const volume = () => pc(() => window.partcraft.regen.stats.volume);
const view = async (k) => { await pc((n) => window.partcraft.view.view(n), { f: 'front', t: 'top', r: 'right', b: 'back', i: 'iso' }[k]); await page.waitForTimeout(900); };
const toPage = (w) => pc((w) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = new v.camera.position.constructor(...w).project(v.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; }, w);
const click = async (w) => { const [x, y] = await toPage(w); await page.mouse.click(x, y); await page.waitForTimeout(300); return pc(() => { const p = window.partcraft.pick; return p ? { kind: p.kind, point: p.point, normal: p.normal } : null; }); };
const cmd = async (c) => { await page.click('.pc-tools [data-features-menu] summary'); await page.click(`.pc-tools [data-cmd="${c}"]`); await settle(); };
const setField = async (id, k, v) => { const i = page.locator(`input[data-param-key="${id}.${k}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const selectBy = async (value, v) => { await page.locator('[data-props] select', { has: page.locator(`option[value="${value}"]`) }).first().selectOption(v); await settle(); };
const note = (attr) => pc((a) => { const n = document.querySelector(`[data-props] [data-${a}]`); return n ? { ...n.dataset, text: n.textContent.trim() } : null; }, attr);
const panel = () => pc(() => document.querySelector('[data-props]').textContent.replace(/\s+/g, ' '));
/** Connected pieces of a triangle soup (binary STL bytes). */
const stlShells = () => pc(async () => {
  const E = await import('/assets/apps/partcraft/dev/export.js'), buf = E.stlBinary(window.partcraft.regen.mesh, 'x');
  const dv = new DataView(buf.buffer ?? buf, buf.byteOffset ?? 0), n = dv.getUint32(80, true), par = new Map();
  const find = (a) => { while (par.get(a) !== a) { par.set(a, par.get(par.get(a))); a = par.get(a); } return a; };
  for (let t = 0; t < n; t++) {
    const ks = [0, 1, 2].map((v) => [0, 1, 2].map((c) => dv.getFloat32(84 + t * 50 + 12 + v * 12 + c * 4, true).toFixed(4)).join());
    for (const k of ks) if (!par.has(k)) par.set(k, k);
    par.set(find(ks[0]), find(ks[1])); par.set(find(ks[1]), find(ks[2]));
  }
  return { triangles: n, shells: new Set([...par.keys()].map(find)).size };
});
const save = async () => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.keyboard.press('Control+s')]); return fs.readFileSync(await dl.path(), 'utf8'); };

const PEGS_ONLY = process.argv.includes('--pegs'), JOINER_ONLY = process.argv.includes('--joiner'), SLOTS_ONLY = process.argv.includes('--joinslots'), BOARD_ONLY = process.argv.includes('--board');
try {
  await goto();
  if (!PEGS_ONLY && !JOINER_ONLY && !BOARD_ONLY && !SLOTS_ONLY) {
  console.log('\n== MW.645 1: keyhole on a 4 mm plate');
  await block(60, 40, 4);
  const plateId = (await feats())[1].id, V0 = await volume();
  await page.click('.pc-tools [data-features-menu] summary');
  const items = await page.$$eval('.pc-tools [data-features-menu] [data-cmd^="hardware-"]', (b) => b.map((x) => x.textContent.trim()));
  ok(['Keyhole slot', 'French cleat', 'Adhesive strip seat', 'Zip-tie slots', 'Zip-tie anchor'].every((x) => items.includes(x)), 'the menu lists: ' + items.slice(-5).join(', '));
  await pc(() => { document.querySelector('.pc-tools [data-features-menu]').open = false; });
  await view('f'); await shot('0-plate');
  let pick = await click([30, 15, 4]);
  ok(pick?.kind === 'face', 'clicked the plate face at ' + JSON.stringify(pick?.point?.map((v) => +v.toFixed(2))));
  await cmd('hardware-keyhole');
  let f = await last();
  ok(f.kind === 'keyhole' && f.op === 'cut' && f.screw === 'M4' && f.plane.kind === 'face' && (await bad()).length === 0, `Keyhole added on the face at ${f.at}: ${(await bad()).join(' ')}`);
  let n = await note('key-entry'), sk = await note('mount-left');
  ok(n && near(+n.keyEntry, 8.4, 1e-9) && near(+n.keySlot, 4.4, 1e-9), 'panel: ' + (n && n.text));
  ok(sk && near(+sk.mountThick, 4, 1e-3) && near(+sk.mountLeft, 0.6, 1e-3), 'panel: ' + (sk && sk.text));
  ok(V0 - (await volume()) > 400, 'removed ' + (V0 - (await volume())).toFixed(1) + ' mm³');
  await shot('1-keyhole');
  // the section: an upright plane through the slot, seen from above and aside
  await pc(() => window.partcraft.section.start()); await page.waitForTimeout(300);
  await selectBy('right', 'right').catch(() => {});
  await page.locator('[data-section-plane]').selectOption('right').catch(async () => { const o = await page.$$eval('[data-section-plane] option', (x) => x.map((y) => y.value)); console.log('  section planes: ' + o.join(' ')); });
  const at = page.locator('[data-section-at]'); await at.fill(String((await last()).at[0] + 0.0)); await at.press('Enter'); await page.waitForTimeout(300);
  const planeX = await pc(() => JSON.stringify({ c: window.partcraft.section.state.c }));
  await view('r'); await shot('1-keyhole-section');
  console.log('  section state ' + planeX);
  await pc(() => window.partcraft.section.stop());
  // 2 mm: refused in words
  await pc((id) => window.partcraft.commit('thinner', () => { window.partcraft.part.features.find((x) => x.id === id).depth = 2; }), plateId); await settle();
  let msg = (await bad()).join(' ');
  ok(/wall is too thin/i.test(msg), '2 mm plate: ' + msg);
  await shot('1-keyhole-thin');
  await pc((id) => window.partcraft.commit('back', () => { window.partcraft.part.features.find((x) => x.id === id).depth = 4; }), plateId); await settle();
  ok((await bad()).length === 0, 'back to 4 mm: builds');

  console.log('\n== MW.645 2: French cleat');
  await empty();
  await cmd('hardware-cleat');
  f = await last(); let st = await stlShells();
  ok(f.kind === 'cleat' && f.side === 'both' && f.op === 'new' && (await bad()).length === 0, 'French cleat added: ' + (await bad()).join(' '));
  n = await note('cleat-back');
  ok(n && near(+n.cleatBack, 19, 1e-9) && st.shells === 2, `two pieces (STL ${st.triangles} triangles, ${st.shells} shells); ${n && n.text}`);
  const c45 = await volume();
  ok(near(c45, 2 * 100 * 6 * 22, 500) && c45 < 2 * 100 * 6 * 22 - 100, 'volume with countersunk holes in one strip: ' + c45.toFixed(1));
  await view('t'); await shot('2-cleat-top');
  await view('i'); await shot('2-cleat-iso');
  await setField(f.id, 'bevel', 60);
  n = await note('cleat-back');
  ok(n && near(+n.cleatBevel, 60, 1e-9) && (await bad()).length === 0, 'bevel 60: ' + (n && n.text));
  await setField(f.id, 'bevel', 75);
  msg = (await bad()).join(' ') || (await panel());
  console.log('  bevel 75 → ' + ((await bad()).join(' ') || `value kept ${(await last()).bevel}`));
  ok((await last()).bevel <= 60 || /bevel angle is from 30/i.test(msg), 'a 75° bevel is not accepted');

  console.log('\n== MW.645 3: adhesive strip seat');
  await block(60, 40, 4); await view('f');
  await click([30, 20, 4]); await cmd('hardware-adhesive');
  f = await last(); const A0 = await volume();
  await setField(f.id, 'length', 30); await setField(f.id, 'width', 12); await setField(f.id, 'depth', 1.5);
  ok(near(4 * 60 * 40 - (await volume()), 30 * 12 * 1.5, 0.05) && (await bad()).length === 0, `recess 30 x 12 x 1.5: removed ${(4 * 60 * 40 - (await volume())).toFixed(3)} (540); ${(await bad()).join(' ')}`);
  await view('i'); await shot('3-adhesive');

  console.log('\n== MW.645 4: zip-tie slots on a box wall and an anchor on its floor');
  await block(40, 30, 20, 5);   // a floor 5 thick: room for a keyhole from the back
  const B0 = await volume();
  await view('t');
  pick = await click([20, 30, 11]);
  ok(pick?.kind === 'face' && pick.point && near(pick.point[1], 30, 0.01), 'clicked the outside of a side wall ' + JSON.stringify(pick?.point?.map((v) => +v.toFixed(2))));
  await cmd('hardware-zipslot');
  f = await last();
  ok(f.kind === 'zipslot' && f.zipStyle === 'slots' && f.op === 'cut' && (await bad()).length === 0, `slot pair added: ${(await bad()).join(' ')}`);
  const slotCut = B0 - (await volume());
  ok(near(slotCut, 2 * 4 * 1.6 * 2, 0.05), `two slots through the 2 mm wall: removed ${slotCut.toFixed(3)} (25.6)`);
  await shot('4-slots');
  await setField(f.id, 'tieW', 25);
  msg = (await bad()).join(' ');
  ok(/too wide for this face/i.test(msg) && near(await volume(), B0, 1e-3), 'a 25 mm tie: ' + msg);
  await shot('4-slots-refused');
  await setField(f.id, 'tieW', 3.6);
  ok((await bad()).length === 0, 'a 3.6 mm tie again builds');
  await view('f');
  pick = await click([20, 15, 5]);
  ok(pick?.kind === 'face' && pick.point && near(pick.point[2], 5, 0.01), 'clicked the floor of the box ' + JSON.stringify(pick?.point?.map((v) => +v.toFixed(2))));
  const B1 = await volume();
  await cmd('hardware-zipanchor');
  f = await last();
  ok(f.kind === 'zipanchor' && f.op === 'add' && (await bad()).length === 0, `anchor added on the floor: ${(await bad()).join(' ')}`);
  ok(near((await volume()) - B1, 8 * (6.4 * 4 - 4 * 1.6), 0.05), `added ${((await volume()) - B1).toFixed(3)} (hand ${(8 * (6.4 * 4 - 4 * 1.6)).toFixed(1)})`);
  await view('i'); await shot('4-anchor');

  console.log('\n== MW.645 5: save, reload, STL');
  // every new kind in one part: the box with its slots and anchor, a keyhole in its back, a strip seat on a side wall and a cleat pair beside it
  await view('b'); await click([20, 15, 0]); await cmd('hardware-keyhole');
  const kh = await last();
  ok(kh.kind === 'keyhole' && (await bad()).length === 0, 'a keyhole clicked into the back of the box: ' + (await bad()).join(' '));
  await view('i'); pick = await click([40, 15, 10]); await cmd('hardware-adhesive');
  await setField((await last()).id, 'length', 10); await setField((await last()).id, 'width', 8);
  ok((await last()).kind === 'adhesive' && (await bad()).length === 0, 'a strip seat on a side wall: ' + (await bad()).join(' '));
  await pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); const w = window.partcraft; w.commit('cleat', () => P.addFeature(w.part, 'hardware', { kind: 'cleat', at: [0, 60] })); }); await settle();
  ok((await bad()).length === 0, 'all five kinds in one part build: ' + (await bad()).join(' '));
  const before = await feats(), V5 = await volume(); st = await stlShells();
  ok(st.shells === 3, `STL: ${st.triangles} triangles, ${st.shells} pieces (the box with anchor, two cleat strips)`);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), pc(() => window.partcraft.run?.('export-stl') ?? null).then(async (r) => { if (r === null) { await page.keyboard.press('v'); } })]).catch(() => [null]);
  if (dl) ok(fs.statSync(await dl.path()).size === 84 + 50 * st.triangles, 'the exported STL file has every triangle'); else console.log('  (no download from the export command; STL checked from the app\'s own writer)');
  const text = await save();
  ok(JSON.parse(text).version >= 59, 'saved file version ' + JSON.parse(text).version);
  await goto();
  await open(text, 'saved.partcraft.json');
  const after = await feats();
  const diff = [];
  for (const a of before.filter((x) => x.type === 'hardware')) { const b = after.find((x) => x.id === a.id) || {}; for (const k of Object.keys(b)) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) diff.push(`${a.kind}.${k}: ${JSON.stringify(a[k])} -> ${JSON.stringify(b[k])}`); }
  if (diff.length) console.log('  differences: ' + diff.slice(0, 12).join('; '));
  ok(!diff.length && after.length === before.length, 'after reload and open, every field kept: ' + after.filter((x) => x.type === 'hardware').map((x) => x.kind).join(', '));
  ok((await bad()).length === 0 && near(await volume(), V5, 1e-3) && (await stlShells()).shells === 3, `same volume ${(await volume()).toFixed(3)}, 3 pieces`);
  await view('i'); await shot('5-reloaded');
  console.log('  console errors: ' + problems.length + (problems.length ? ' (' + problems.join(' | ').slice(0, 400) + ')' : ''));
  }

  // ------------------------------------------------------------ MW.794: Board pegs
  if (!JOINER_ONLY && !BOARD_ONLY && !SLOTS_ONLY) {
  console.log('\n== MW.794 1: the kind, pegs and wire fields');
  await block(80, 60, 4);
  await page.click('.pc-tools [data-features-menu] summary');
  const menu = await page.$$eval('.pc-tools [data-features-menu] [data-cmd^="hardware-"]', (b) => b.map((x) => x.textContent.trim()));
  ok(menu.includes('Board pegs') && menu.includes('Keyhole slot'), 'the menu lists Board pegs with the wall mounts: ' + menu.slice(-6).join(', '));
  await pc(() => { document.querySelector('.pc-tools [data-features-menu]').open = false; });
  await view('b'); await shot('p0-back');
  let p = await click([40, 55.5, 0]);
  ok(p?.kind === 'face' && near(p.point[2], 0, 1e-3), 'clicked the back face at ' + JSON.stringify(p?.point?.map((v) => +v.toFixed(2))));
  const V0p = await volume();
  await cmd('hardware-boardpegs');
  let bp = await last();
  ok(bp.kind === 'boardpegs' && bp.op === 'add' && bp.pegStyle === 'pegs' && bp.columns === 2 && bp.lower === true && (await bad()).length === 0, 'Board pegs added with the starting sizes: ' + (await bad()).join(' '));
  const keys = () => pc((id) => [...document.querySelectorAll('[data-props] input[data-param-key]')].map((i) => i.dataset.paramKey).filter((k) => k.startsWith(id + '.')).map((k) => k.slice(id.length + 1)).filter((k) => !['angle'].includes(k)), bp.id);
  ok((await keys()).join() === 'holeD,spacing,boardT,clearance,columns,tipH', 'Pegs shows only its fields: ' + (await keys()).join(' '));
  const kinds = await page.$$eval('[data-props] select option[value="boardpegs"]', (o) => o.map((x) => x.textContent.trim()));
  ok(kinds.includes('Board pegs'), 'the Kind list has Board pegs');
  ok(await pc(() => !document.querySelector('[data-props] [data-hinge-check-box], [data-props] [data-hinge-check], [data-props] [data-hardware-shells]')), 'no hinge read-out or hinge check under Board pegs');

  console.log('\n== MW.794 2: four pegs, measured');
  /** The rings where the pegs leave the back face (z = 0). */
  const roots = () => pc(() => {
    const m = window.partcraft.regen.mesh, pts = [];
    for (let i = 0; i < m.positions.length; i += 3) { const x = m.positions[i], y = m.positions[i + 1], z = m.positions[i + 2]; if (Math.abs(z) < 2e-4 && x > 0.01 && x < 79.99 && y > 0.01 && y < 59.99) pts.push([x, y]); }
    const groups = [];
    for (const q of pts) { let g = groups.find((h) => Math.hypot(q[0] - h[0][0], q[1] - h[0][1]) < 7); if (!g) groups.push(g = []); g.push(q); }
    return groups.map((g) => { const x = g.map((q) => q[0]), y = g.map((q) => q[1]); return { x: (Math.min(...x) + Math.max(...x)) / 2, y: (Math.min(...y) + Math.max(...y)) / 2, d: Math.max(...x) - Math.min(...x) }; }).sort((a, b) => b.y - a.y || a.x - b.x);
  });
  const behind = () => pc(() => { const m = window.partcraft.regen.mesh; let z = 0, y = -1e9; for (let i = 0; i < m.positions.length; i += 3) if (m.positions[i + 2] < -0.01) { z = Math.min(z, m.positions[i + 2]); y = Math.max(y, m.positions[i + 1]); } return { reach: -z, top: y }; });
  let r = await roots(), st0 = await stlShells();
  console.log('  pegs: ' + r.map((q) => `(${q.x.toFixed(3)}, ${q.y.toFixed(3)}) d ${q.d.toFixed(3)}`).join(' '));
  let n = await note('peg-diameter');
  ok(n && near(+n.pegDiameter, 6, 1e-9) && r.length === 4 && r.every((q) => near(q.d, 6, 0.01)), 'peg diameter 6.35 - 0.35 = 6, as the read-out says: ' + (n && n.text));
  ok(r.length === 4 && near(r[1].x - r[0].x, 25.4, 0.005) && near(r[3].x - r[2].x, 25.4, 0.005) && near(r[0].y - r[2].y, 25.4, 0.005) && near(r[1].y - r[3].y, 25.4, 0.005), 'centres 25.4 apart both ways');
  let b = await behind(), tl = await note('peg-tilt');
  ok(tl && near(b.reach, +tl.pegReach, 0.01) && b.top > r[0].y + 4, `upper pegs turned up: highest point ${b.top.toFixed(3)} over the peg's ${r[0].y.toFixed(3)}, reach ${b.reach.toFixed(3)}; ${tl && tl.text}`);
  ok(st0.shells === 1, 'one solid: ' + st0.shells);
  console.log('  ' + (await note('peg-upper'))?.text + ' | ' + (await note('peg-lower'))?.text);
  await view('r'); await shot('p2-side'); await view('i'); await pc(() => window.partcraft.view.view('back')); await page.waitForTimeout(900); await shot('p2-back');

  console.log('\n== MW.794 3: hole 5, spacing 15, board 3');
  await setField(bp.id, 'holeD', 5); await setField(bp.id, 'spacing', 15); await setField(bp.id, 'boardT', 3);
  r = await roots(); n = await note('peg-diameter'); const up = JSON.parse((await note('peg-upper')).pegUpper);
  ok((await bad()).length === 0 && r.length === 4 && r.every((q) => near(q.d, 4.65, 0.01)) && near(r[1].x - r[0].x, 15, 0.005) && near(r[0].y - r[2].y, 15, 0.005), 'pegs moved and resized: ' + r.map((q) => `(${q.x.toFixed(2)}, ${q.y.toFixed(2)}) d ${q.d.toFixed(2)}`).join(' '));
  ok(near(+n.pegDiameter, 4.65, 1e-9) && near(up[1][0] - up[0][0], 15, 1e-9), 'the read-out follows: ' + n.text);
  await shot('p3-typed');

  console.log('\n== MW.794 4: refusals');
  await setField(bp.id, 'tipH', 20);
  let msg = (await bad()).join(' ');
  const max = /largest tip rise that works is ([\d.]+) mm/.exec(msg)?.[1];
  ok(!!max && near(await volume(), V0p, 1e-3), 'a long tip: ' + msg);
  await shot('p4-tip');
  if (max) { await setField(bp.id, 'tipH', max); ok((await bad()).length === 0, `the named largest tip (${max}) builds`); }
  await setField(bp.id, 'tipH', 4);
  await setField(bp.id, 'holeD', 6.35); await setField(bp.id, 'spacing', 25.4); await setField(bp.id, 'boardT', 5);
  await setField(bp.id, 'columns', 6);
  msg = (await bad()).join(' ');
  ok(/6 columns are wider than this face/i.test(msg), 'six columns: ' + msg);
  await shot('p4-columns');
  await setField(bp.id, 'columns', 2);
  ok((await bad()).length === 0, 'two columns again');

  console.log('\n== MW.794 5: the wire grid');
  const style = async (v) => { await selectBy('wire', v); };
  await style('wire');
  ok((await keys()).join() === 'wireD,spacing,clearance,width,wall', 'Wire shows only its fields: ' + (await keys()).join(' '));
  await setField(bp.id, 'wireD', 4); await setField(bp.id, 'spacing', 50);
  n = await note('wire-slot');
  ok((await bad()).length === 0 && n && near(+n.wireSlot, 4.35, 1e-9) && near(+n.wireRest, -50, 1e-9), 'slot = wire 4 + fit 0.35, rest 50 below: ' + (n && n.text) + (await bad()).join(' '));
  const wire = await pc(() => {
    const m = window.partcraft.regen.mesh, v = [];
    for (let i = 0; i < m.positions.length; i += 3) if (m.positions[i + 2] < -0.001) v.push([m.positions[i], m.positions[i + 1], -m.positions[i + 2]]);
    const hi = v.filter((q) => q[1] > 30), lo = v.filter((q) => q[1] <= 30), lipY = Math.min(...hi.map((q) => q[1])), mid = (a) => (Math.min(...a) + Math.max(...a)) / 2;
    const z = [...new Set(hi.filter((q) => Math.abs(q[1] - lipY) < 1e-3).map((q) => +q[2].toFixed(3)))].sort((a, b) => a - b);
    return { z, lipY, restY: mid(lo.map((q) => q[1])), restH: Math.max(...lo.map((q) => q[2])) };
  });
  const at = (await last()).at;
  ok(wire.z.length === 3 && near(wire.z[1] - wire.z[0], 4.35, 1e-3) && near(at[1] - wire.restY, 50, 1e-3), `measured: slot ${(wire.z[1] - wire.z[0]).toFixed(3)} wide, rest centred ${(at[1] - wire.restY).toFixed(3)} below the point, ${wire.restH.toFixed(3)} off the face`);
  ok((await stlShells()).shells === 1, 'hook and rest on the plate: one solid');
  await view('r'); await shot('p5-wire-side');
  await setField(bp.id, 'wall', 0.5);
  msg = (await bad()).join(' ');
  ok(/at least 0\.8 mm/i.test(msg), 'a thin slot wall: ' + msg);
  await setField(bp.id, 'wall', 1.6);
  await style('pegs');
  await setField(bp.id, 'spacing', 25.4);
  ok((await bad()).length === 0 && (await roots()).length === 4, 'pegs again');

  console.log('\n== MW.794 6: parameter, undo, suppress, save and reopen, STL, print check');
  const V1 = await volume();
  await pc(async (id) => { const P = await import('/assets/apps/partcraft/dev/params-part.js'); const w = window.partcraft; w.commit('param', () => { w.part.params = { vars: [{ name: 'pitch', expr: '20' }], links: [{ target: id + '.spacing', expr: 'pitch' }] }; P.applyPartParams(w.part); }); }, bp.id); await settle();
  r = await roots();
  ok((await last()).spacing === 20 && r.length === 4 && near(r[1].x - r[0].x, 20, 0.005) && near(r[0].y - r[2].y, 20, 0.005), 'a parameter drives the spacing: 20 apart');
  await page.keyboard.press('Control+z'); await settle();
  r = await roots();
  ok((await last()).spacing === 25.4 && near(r[1].x - r[0].x, 25.4, 0.005), 'Undo: 25.4 again');
  await page.keyboard.press('Control+y'); await settle();
  ok((await last()).spacing === 20, 'Redo: 20 (the parameter is back)');
  const press = async (label) => { await page.locator('[data-props] button', { hasText: new RegExp('^\\s*' + label + '\\s*$') }).first().click(); await settle(); };
  const V2 = await volume();
  await press('Suppress');
  ok((await last()).suppressed === true && near(await volume(), V0p, 1e-3), 'Suppress: the bare plate');
  await press('Unsuppress');
  ok(!(await last()).suppressed && near(await volume(), V2, 1e-3), 'Unsuppress: the pegs are back');
  const before = await feats(), st1 = await stlShells();
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), pc(() => document.querySelector('[data-cmd="export-stl"]').click())]);
  const stl = fs.readFileSync(await dl.path());
  ok(stl.length === 84 + 50 * st1.triangles && stl.readUInt32LE(80) === st1.triangles && st1.shells === 1, `the exported STL holds the pegs: ${st1.triangles} triangles, ${st1.shells} solid`);
  fs.writeFileSync(path.join(OUT, '../boardpegs.stl'), stl);
  const text = await save();
  fs.writeFileSync(path.join(OUT, '../boardpegs.partcraft.json'), text);
  await goto(); await open(text, 'saved.partcraft.json');
  const after = await feats();
  const hw = after.find((x) => x.type === 'hardware') || {}, was = before.find((x) => x.type === 'hardware');
  const diff = [...new Set([...Object.keys(was), ...Object.keys(hw)])].filter((k) => JSON.stringify(was[k]) !== JSON.stringify(hw[k])).map((k) => `${k}: ${JSON.stringify(was[k])} -> ${JSON.stringify(hw[k])}`);
  ok(!diff.length && (await bad()).length === 0 && near(await volume(), V2, 1e-3), `saved, reloaded and reopened: every field and the volume are kept (version ${JSON.parse(text).version}; spacing ${hw.spacing}, volume ${(await volume()).toFixed(3)} was ${V2.toFixed(3)}) ${diff.join('; ')} ${(await bad()).join(' ')}`);
  const report = await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/print3d.js'), m = window.partcraft.regen.mesh;
    const lay = (f) => { const p = new Float32Array(m.positions.length); for (let i = 0; i < p.length; i += 3) p.set(f(m.positions[i], m.positions[i + 1], m.positions[i + 2]), i); const c = P.printCheck({ positions: p, indices: m.indices, colors: null }); return { shells: c.shells, open: c.open, selfIntersections: c.selfIntersections, overhang: +c.overhangArea.toFixed(1), bed: +c.bedArea.toFixed(1), problems: c.problems.map((q) => q.kind), warnings: c.warnings.map((q) => q.kind) }; };
    return { standing: lay((x, y, z) => [x, -z, y]), flatPegsUp: lay((x, y, z) => [x, -y, 4 - z]), onItsSide: lay((x, y, z) => [y, z, x]) };
  });
  for (const [k, v] of Object.entries(report)) console.log(`  print check, ${k}: ${JSON.stringify(v)}`);
  ok(Object.values(report).every((v) => v.shells === 1 && v.open === 0 && v.selfIntersections === 0), 'print check: one closed shell, no self intersections, in every lay');
  await view('i'); await shot('p6-reloaded');
  console.log('  console errors: ' + problems.length + (problems.length ? ' (' + problems.join(' | ').slice(0, 400) + ')' : ''));
  if (limited.length) console.log('  turned away by the rate limit (429): ' + limited.join(' '));
  ok(!problems.filter((m) => !/status of 429/.test(m)).length, 'no console errors but the rate limit\'s');
  }

  // ------------------------------------------------------------ MW.805: Board joiner
  if (!PEGS_ONLY && !BOARD_ONLY && !SLOTS_ONLY) {
  console.log('\n== MW.805 1: the kind, plate and clip fields');
  await empty();
  await page.click('.pc-tools [data-features-menu] summary');
  const jmenu = await page.$$eval('.pc-tools [data-features-menu] [data-cmd^="hardware-"]', (b) => b.map((x) => x.textContent.trim()));
  ok(jmenu.includes('Board joiner'), 'the menu lists Board joiner: ' + jmenu.slice(-4).join(', '));
  await pc(() => { document.querySelector('.pc-tools [data-features-menu]').open = false; });
  await cmd('hardware-boardjoiner');
  let j = await last();
  ok(j.kind === 'boardjoiner' && j.op === 'new' && j.joinStyle === 'plate' && (await bad()).length === 0, 'Board joiner added with the starting sizes: ' + (await bad()).join(' '));
  const jk = () => pc((id) => [...document.querySelectorAll('[data-props] input[data-param-key]')].map((i) => i.dataset.paramKey).filter((k) => k.startsWith(id + '.')).map((k) => k.slice(id.length + 1)).filter((k) => k !== 'angle'), j.id);
  ok((await jk()).join() === 'holeD,spacing,boardT,clearance,holeEdge,seam,rows,thick,wall', 'Plate shows only its fields: ' + (await jk()).join(' '));
  const kl = await page.$$eval('[data-props] select option[value="boardjoiner"]', (o) => o.map((x) => x.textContent.trim()));
  ok(kl.includes('Board joiner'), 'the Kind list has Board joiner');
  const ops = await pc(() => { const s = [...document.querySelectorAll('[data-props] select')].find((x) => [...x.options].some((o) => o.value === 'new')); return [...s.options].map((o) => o.value); });
  ok(ops.join() === 'new', 'Operation offers New piece only: ' + ops.join());
  // Kind switched from another kind, in the panel
  await selectBy('boardjoiner', 'keyhole').catch(() => {}); await selectBy('boardjoiner', 'boardjoiner');
  j = await last();
  ok(j.kind === 'boardjoiner' && j.op === 'new' && j.rows === 2 && (await bad()).length === 0, 'Kind switched away and back gives the starting sizes: ' + (await bad()).join(' '));
  /** The mesh in the feature plane's own frame: [across the seam, along it, height]. */
  const local = () => pc(async () => {
    const K = await import('/assets/apps/partcraft/dev/kernel.js'), w = window.partcraft, f = w.part.features.at(-1), m = w.regen.mesh;
    const fr = K.planeFrame(f.plane, w.regen, w.part), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const out = [];
    for (let i = 0; i < m.positions.length; i += 3) { const d = [0, 1, 2].map((k) => m.positions[i + k] - fr.o[k]); out.push([dot(d, fr.x) - f.at[0], dot(d, fr.y) - f.at[1], dot(d, fr.n)]); }
    return out;
  });
  /** The peg ends (the far face, at height `z`). */
  const pegEnds = async (z) => {
    const groups = [];
    for (const p of (await local()).filter((q) => Math.abs(q[2] - z) < 2e-3)) { let g = groups.find((h) => Math.hypot(p[0] - h[0][0], p[1] - h[0][1]) < 7); if (!g) groups.push(g = []); g.push(p); }
    return groups.map((g) => { const x = g.map((p) => p[0]), y = g.map((p) => p[1]); return { x: (Math.min(...x) + Math.max(...x)) / 2, y: (Math.min(...y) + Math.max(...y)) / 2, d: Math.max(...x) - Math.min(...x) }; }).sort((a, b) => Math.round(b.y - a.y) || a.x - b.x);
  };
  const extent = async () => { const v = await local(); return [0, 1, 2].map((k) => Math.max(...v.map((p) => p[k])) - Math.min(...v.map((p) => p[k]))); };
  const pegText = (p) => p.map((q) => `(${q.x.toFixed(3)}, ${q.y.toFixed(3)}) d ${q.d.toFixed(3)}`).join(' ');

  console.log('\n== MW.805 2: the plate, edge 12.7, gap 0, 2 rows');
  let pp = await pegEnds(7);
  console.log('  pegs: ' + pegText(pp));
  let jn = await note('join-peg'), ja = await note('join-apart'), js = await stlShells();
  ok(jn && near(+jn.joinPeg, 6, 1e-9) && pp.length === 4 && pp.every((q) => near(q.d, 6, 0.01)), 'peg diameter 6.35 - 0.35 = 6, as the read-out says: ' + (jn && jn.text));
  ok(pp.length === 4 && near(pp[1].x - pp[0].x, 25.4, 0.002) && near(pp[3].x - pp[2].x, 25.4, 0.002) && near(pp[0].y - pp[2].y, 25.4, 0.002), 'columns 25.4 apart, rows one spacing apart');
  let ex = await extent();
  ok(ja && near(+ja.joinApart, 25.4, 1e-9) && near(ex[0], +ja.joinWidth, 0.01) && near(ex[1], +ja.joinHeight, 0.01) && near(ex[2], 7, 1e-3), `${ja && ja.text} (measured ${ex.map((v) => v.toFixed(3)).join(' x ')} with the pegs)`);
  ok(js.shells === 1, 'one solid: ' + js.shells);
  await view('i'); await pc(() => window.partcraft.view.fit?.()); await page.waitForTimeout(600); await shot('j2-plate');

  console.log('\n== MW.805 3: gap 1, edge 10');
  await setField(j.id, 'seam', 1); await setField(j.id, 'holeEdge', 10);
  pp = await pegEnds(7); ja = await note('join-apart');
  ok((await bad()).length === 0 && pp.length === 4 && near(pp[1].x - pp[0].x, 21, 0.002) && ja && near(+ja.joinApart, 21, 1e-9), `columns ${(pp[1].x - pp[0].x).toFixed(3)} apart; ${ja && ja.text}`);

  console.log('\n== MW.805 4: refusals');
  await setField(j.id, 'seam', 0); await setField(j.id, 'holeEdge', 3);
  let jm = (await bad()).join(' ');
  ok(/so they touch/i.test(jm), 'edge 3: ' + jm);
  await shot('j4-touch');
  await setField(j.id, 'holeEdge', 12.7); await setField(j.id, 'holeD', 2);
  jm = (await bad()).join(' ');
  ok(/least we print is 2 mm/i.test(jm), 'hole 2: ' + jm);
  await setField(j.id, 'holeD', 6.35); await setField(j.id, 'thick', 0.5);
  jm = (await bad()).join(' ');
  ok(/plate must be at least 0\.8 mm/i.test(jm), 'a thin plate: ' + jm);
  await setField(j.id, 'thick', 3);
  ok((await bad()).length === 0, 'the starting sizes build again');

  console.log('\n== MW.805 5: the clip, board 5, fit 0.2, reach 12, length 40');
  await selectBy('plate', 'clip');
  j = await last();
  ok(j.joinStyle === 'clip' && (await jk()).join() === 'boardT,clearance,reach,length,wall', 'Clip shows only its fields: ' + (await jk()).join(' '));
  await setField(j.id, 'boardT', 5); await setField(j.id, 'clearance', 0.2); await setField(j.id, 'reach', 12); await setField(j.id, 'length', 40);
  let jc = await note('join-inside');
  const lv = await local(), top = Math.max(...lv.map((p) => p[2]));
  const ys = [...new Set(lv.filter((p) => Math.abs(p[2] - top) < 1e-3).map((p) => +p[1].toFixed(4)))].sort((a, b) => a - b);
  ex = await extent();
  ok(ys.length === 4 && near(ys[2] - ys[1], 5.2, 1e-3) && jc && near(+jc.joinInside, 5.2, 1e-9), `inside width measures ${(ys[2] - ys[1]).toFixed(4)}; ${jc && jc.text}`);
  ok(near(ex[0], 40, 1e-3) && near(ex[1], +jc.joinOutW, 1e-3) && near(ex[2], +jc.joinOutH, 1e-3) && near(await volume(), 40 * (10 * 14.4 - 5.2 * 12), 0.05), `outside ${ex.map((v) => v.toFixed(3)).join(' x ')}, volume ${(await volume()).toFixed(3)}`);
  ok((await stlShells()).shells === 1, 'one solid');
  await view('i'); await pc(() => window.partcraft.view.fit?.()); await page.waitForTimeout(600); await shot('j5-clip');
  await setField(j.id, 'reach', 0);
  jm = (await bad()).join(' ');
  ok(/reach over the boards must be more than 0/i.test(jm), 'reach 0: ' + jm + ' (kept value ' + (await last()).reach + ')');
  await shot('j5-reach0');
  await setField(j.id, 'reach', 12); await setField(j.id, 'wall', 0.5);
  jm = (await bad()).join(' ');
  ok(/channel wall must be at least 0\.8 mm/i.test(jm), 'a thin channel wall: ' + jm);
  await setField(j.id, 'wall', 2.4);

  console.log('\n== MW.805 6: parameter, undo, suppress, save and reopen, STL, tampered file, print check');
  const clipText = await save();
  await selectBy('plate', 'plate');
  ok((await bad()).length === 0 && (await pegEnds(7)).length === 4, 'the plate again');
  const VP = await volume();
  await pc(async (id) => { const P = await import('/assets/apps/partcraft/dev/params-part.js'); const w = window.partcraft; w.commit('param', () => { w.part.params = { vars: [{ name: 'pitch', expr: '20' }], links: [{ target: id + '.spacing', expr: 'pitch' }] }; P.applyPartParams(w.part); }); }, j.id); await settle();
  pp = await pegEnds(7);
  ok((await last()).spacing === 20 && near(pp[0].y - pp[2].y, 20, 0.002), 'a parameter drives the spacing: rows 20 apart');
  await page.keyboard.press('Control+z'); await settle();
  pp = await pegEnds(7);
  ok((await last()).spacing === 25.4 && near(pp[0].y - pp[2].y, 25.4, 0.002) && near(await volume(), VP, 1e-3), 'Undo: 25.4 again');
  await page.keyboard.press('Control+y'); await settle();
  ok((await last()).spacing === 20, 'Redo: 20');
  const pressJ = async (label) => { await page.locator('[data-props] button', { hasText: new RegExp('^\\s*' + label + '\\s*$') }).first().click(); await settle(); };
  const VQ = await volume();
  await pressJ('Suppress');
  ok((await last()).suppressed === true && !((await pc(() => window.partcraft.regen.stats?.volume)) > 1e-6), 'Suppress: no solid');
  await pressJ('Unsuppress');
  ok(!(await last()).suppressed && near(await volume(), VQ, 1e-3), 'Unsuppress: back');
  const jb = await feats(), jst = await stlShells();
  const [jdl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), pc(() => document.querySelector('[data-cmd="export-stl"]').click())]);
  const jstl = fs.readFileSync(await jdl.path());
  ok(jstl.length === 84 + 50 * jst.triangles && jstl.readUInt32LE(80) === jst.triangles && jst.shells === 1, `the exported STL holds the joiner: ${jst.triangles} triangles, ${jst.shells} solid`);
  const jtext = await save();
  fs.writeFileSync(path.join(OUT, '../boardjoiner.partcraft.json'), jtext);
  await goto(); await open(jtext, 'saved.partcraft.json');
  const hwOf = (l) => l.find((x) => x.type === 'hardware') || {};
  const was = hwOf(jb), now = hwOf(await feats());
  // the keyhole fields are left over from the Kind switch in step 1; the joiner has no use for them and a reopened file need not hold them
  const jdiff = [...new Set([...Object.keys(was), ...Object.keys(now)])].filter((k) => !['keyD', 'keyS', 'travel', 'pocket'].includes(k) && JSON.stringify(was[k]) !== JSON.stringify(now[k]));
  ok(!jdiff.length && (await bad()).length === 0 && near(await volume(), VQ, 1e-3), `plate saved, reloaded and reopened: every field and the volume kept (version ${JSON.parse(jtext).version}) ${jdiff.join(' ')}`);
  await open(clipText, 'clip.partcraft.json');
  ok(hwOf(await feats()).joinStyle === 'clip' && (await bad()).length === 0 && near(await volume(), 40 * (10 * 14.4 - 5.2 * 12), 0.05), 'the saved clip reopens');
  for (const [k, v] of [['joinStyle', 'glue'], ['rows', 9]]) {
    const t2 = JSON.parse(jtext); t2.features.find((x) => x.type === 'hardware')[k] = v;
    // a refused file is told in a dialog that waits for OK, so the call is not awaited here
    await pc((x) => { window.partcraft.openText(x, 'bad.partcraft.json'); }, JSON.stringify(t2));
    await page.getByText(/board joiner settings are bad/i).first().waitFor({ timeout: 20000 }).catch(() => {});
    const shown = await pc(() => document.body.innerText.match(/[^\n]*board joiner settings are bad[^\n]*/i)?.[0] || '');
    ok(/board joiner settings are bad/i.test(shown) && hwOf(await feats()).joinStyle === 'clip', `tampered ${k} = ${v}: ${shown}`);
    await page.getByRole('button', { name: 'OK', exact: true }).click({ timeout: 10000 }); await page.waitForTimeout(400);
  }
  await open(jtext, 'saved.partcraft.json');
  const jrep = await pc(async () => { const P = await import('/assets/apps/partcraft/dev/print3d.js'), c = P.printCheck(window.partcraft.regen.mesh); return { shells: c.shells, open: c.open, selfIntersections: c.selfIntersections }; });
  ok(jrep.shells === 1 && jrep.open === 0 && jrep.selfIntersections === 0, 'print check of the plate: ' + JSON.stringify(jrep));
  console.log('  console errors: ' + problems.length + (problems.length ? ' (' + problems.join(' | ').slice(0, 400) + ')' : ''));
  if (limited.length) console.log('  turned away by the rate limit (429): ' + limited.length + ' ' + limited.join(' '));
  ok(!problems.filter((m) => !/status of 429/.test(m)).length, 'no console errors but the rate limit\'s');
  }
  // ------------------------------------------------------------ MW.1066: Board joiner, Made for: Slots
  if (SLOTS_ONLY || (!PEGS_ONLY && !BOARD_ONLY && !JOINER_ONLY)) {
  console.log('\n== MW.1066 1: Plate, Made for: Slots, starting sizes, 2 rows');
  await empty();
  await cmd('hardware-boardjoiner');
  let j = await last();
  const jk = () => pc((id) => [...document.querySelectorAll('[data-props] input[data-param-key]')].map((i) => i.dataset.paramKey).filter((k) => k.startsWith(id + '.')).map((k) => k.slice(id.length + 1)).filter((k) => k !== 'angle'), j.id);
  const roundFields = (await jk()).join();
  const madeFor = await pc(() => { const s = [...document.querySelectorAll('[data-props] select')].find((x) => [...x.options].some((o) => o.value === 'slots')); return s ? [...s.options].map((o) => o.textContent.trim()) : null; });
  ok(madeFor && madeFor.join() === 'Round holes,Slots', 'Made for lists Round holes and Slots: ' + (madeFor && madeFor.join()));
  await selectBy('slots', 'slots');
  j = await last();
  ok(j.joinFor === 'slots' && j.slotW === 5 && j.slotH === 15 && j.spacing === 40 && j.spacingUp === 40 && j.holeEdge === 20 && j.rows === 2 && (await bad()).length === 0, 'starting sizes build: ' + (await bad()).join(' '));
  const sf = (await jk()).join();
  ok(sf === 'slotW,slotH,spacing,spacingUp,boardT,clearance,holeEdge,seam,rows,thick,wall' || ['slotW', 'slotH', 'spacingUp'].every((k) => sf.includes(k)) && !sf.includes('holeD'), 'slot fields shown, the round-hole one hidden: ' + sf);
  const local = () => pc(async () => {
    const K = await import('/assets/apps/partcraft/dev/kernel.js'), w = window.partcraft, f = w.part.features.at(-1), m = w.regen.mesh;
    const fr = K.planeFrame(f.plane, w.regen, w.part), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const out = [];
    for (let i = 0; i < m.positions.length; i += 3) { const d = [0, 1, 2].map((k) => m.positions[i + k] - fr.o[k]); out.push([dot(d, fr.x) - f.at[0], dot(d, fr.y) - f.at[1], dot(d, fr.n)]); }
    return out;
  });
  const tips = async (z) => {
    const groups = [];
    for (const p of (await local()).filter((q) => Math.abs(q[2] - z) < 2e-3)) { let g = groups.find((h) => Math.abs(p[0] - h[0][0]) < 6 && Math.abs(p[1] - h[0][1]) < 14); if (!g) groups.push(g = []); g.push(p); }
    return groups.map((g) => { const x = g.map((p) => p[0]), y = g.map((p) => p[1]); return { x: (Math.min(...x) + Math.max(...x)) / 2, y: (Math.min(...y) + Math.max(...y)) / 2, w: Math.max(...x) - Math.min(...x), h: Math.max(...y) - Math.min(...y) }; }).sort((a, b) => Math.round(b.y - a.y) || a.x - b.x);
  };
  const extent = async () => { const v = await local(); return [0, 1, 2].map((k) => Math.max(...v.map((p) => p[k])) - Math.min(...v.map((p) => p[k]))); };
  const body = async () => { const v = (await local()).filter((p) => Math.abs(p[2] - 6.4) < 2e-3 && p[0] > 0 && p[1] > 0); return [Math.max(...v.map((p) => p[0])) - Math.min(...v.map((p) => p[0])), Math.max(...v.map((p) => p[1])) - Math.min(...v.map((p) => p[1]))]; };
  let tp = await tips(7), tn = await note('join-tongue-w'), pl = await note('join-apart'), ex = await extent();
  console.log('  tongues: ' + tp.map((q) => `(${q.x.toFixed(2)}, ${q.y.toFixed(2)})`).join(' '));
  ok(tp.length === 4 && tp[0].x < 0 && tp[1].x > 0 && tp[2].x < 0 && tp[3].x > 0, 'four tongues, two on each board: ' + tp.length);
  const bd = tp.length ? await body() : [0, 0];
  ok(near(bd[0], 4.65, 2e-3), `each tongue is 5 less the fit across (4.65): ${bd[0].toFixed(3)} and ${bd[1].toFixed(3)} high`);
  ok(tp.length === 4 && near(tp[1].x - tp[0].x, 40, 0.002) && near(tp[0].y - tp[2].y, 40, 0.002), 'the two columns 2 x holeEdge + seam = 40 apart, rows 40 apart');
  ok(tn && pl && near(+pl.joinApart, 40, 1e-9) && near(ex[0], +pl.joinWidth, 0.01) && near(ex[1], +pl.joinHeight, 0.01) && near(ex[2], 7, 1e-3), `read-out: ${pl && pl.text} (measured ${ex.map((v) => v.toFixed(3)).join(' x ')})`);
  const w2 = 4.65, h2 = 14.65, c = 0.6, a1 = w2 * h2, fr = c * (a1 + (w2 - 2 * c) * (h2 - 2 * c)) / 3 + c * (w2 * (h2 - 2 * c) + (w2 - 2 * c) * h2) / 6;
  const want = (rows) => (40 + w2 + 4.8) * ((rows - 1) * 40 + h2 + 4.8) * 3 + 2 * rows * (a1 * (4 - c) + fr);
  ok(near(await volume(), want(2), 0.01), `volume ${(await volume()).toFixed(4)} = hand sum ${want(2).toFixed(4)}`);
  ok((await stlShells()).shells === 1, 'one closed body');
  const grid = await panel();
  ok(/slot grid carries on across the seam/i.test(grid), 'the panel says the grid carries on');
  await view('i'); await pc(() => window.partcraft.view.fit?.()); await page.waitForTimeout(600); await shot('js1-iso');
  await view('b'); await pc(() => window.partcraft.view.fit?.()); await page.waitForTimeout(600); await shot('js1-behind');

  console.log('\n== MW.1066 2: refusals, rows 3');
  await setField(j.id, 'slotW', 3); await setField(j.id, 'clearance', 1.1);
  let jm = (await bad()).join(' ');
  ok(/tongue is 1\.9 mm at its thinnest.*at least 2 mm/i.test(jm), 'slot 3, fit 1.1: ' + jm);
  await shot('js2-thin');
  await setField(j.id, 'clearance', 0.35); await setField(j.id, 'slotW', 5);
  ok((await bad()).length === 0, 'the starting sizes build again');
  await setField(j.id, 'holeEdge', 2);
  jm = (await bad()).join(' ');
  ok(/from the board's edge.*at least 3\.3 mm/i.test(jm), 'holeEdge 2: ' + jm);
  await setField(j.id, 'holeEdge', 20);
  await setField(j.id, 'rows', 3);
  tp = await tips(7);
  ok((await bad()).length === 0 && tp.length === 6 && near(tp[0].y - tp[2].y, 40, 0.002) && near(tp[2].y - tp[4].y, 40, 0.002) && near(await volume(), want(3), 0.01), `rows 3: ${tp.length} tongues, spacingUp apart, volume ${(await volume()).toFixed(4)} = ${want(3).toFixed(4)}`);
  ok((await stlShells()).shells === 1, 'rows 3: one body');
  await setField(j.id, 'rows', 2);

  console.log('\n== MW.1066 3: Round holes is the MW.805 plate; the clip');
  const slotsText = await save();
  await selectBy('slots', 'round');
  j = await last();
  const MW805 = 36.2 * 36.2 * 3 + 4 * (32 * 9 * Math.sin(2 * Math.PI / 64)) * 4;
  ok(!('joinFor' in j) && !('slotW' in j) && !('spacingUp' in j) && j.spacing === 25.4 && j.holeEdge === 12.7 && (await bad()).length === 0 && near(await volume(), MW805, 0.02), `Round holes: volume ${(await volume()).toFixed(4)} = ${MW805.toFixed(4)}, fields as before`);
  ok((await jk()).join() === roundFields, 'the round-hole fields are back: ' + (await jk()).join(' '));
  await selectBy('plate', 'clip'); await setField(j.id, 'clearance', 0.2);
  ok((await bad()).length === 0 && near(await volume(), 40 * (10 * 14.4 - 5.2 * 12), 0.05), 'the clip is unchanged: ' + (await volume()).toFixed(3));
  ok(!(await pc(() => !!document.querySelector('[data-props] select option[value="slots"]'))), 'the clip has no Made for');

  console.log('\n== MW.1066 4: save, reopen, STL, console');
  await open(slotsText, 'slots.partcraft.json');
  const hw = (await feats()).find((x) => x.type === 'hardware');
  ok(hw.joinFor === 'slots' && hw.slotW === 5 && hw.slotH === 15 && hw.spacingUp === 40 && hw.rows === 2 && (await bad()).length === 0 && near(await volume(), want(2), 0.01), 'the slot joiner is back with its sizes: version ' + JSON.parse(slotsText).version);
  const st = await stlShells();
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), pc(() => document.querySelector('[data-cmd="export-stl"]').click())]);
  const stl = fs.readFileSync(await dl.path());
  ok(stl.length === 84 + 50 * st.triangles && st.shells === 1, `STL export: ${st.triangles} triangles, ${st.shells} body`);
  const rep = await pc(async () => { const P = await import('/assets/apps/partcraft/dev/print3d.js'), c = P.printCheck(window.partcraft.regen.mesh); return { shells: c.shells, open: c.open, selfIntersections: c.selfIntersections }; });
  ok(rep.shells === 1 && rep.open === 0 && rep.selfIntersections === 0, 'print check: ' + JSON.stringify(rep));
  console.log('  console errors: ' + problems.length + (problems.length ? ' (' + problems.join(' | ').slice(0, 400) + ')' : ''));
  ok(!problems.filter((m) => !/status of 429/.test(m)).length, 'no console errors but the rate limit\'s');
  }
  // ------------------------------------------------------------ Perforated board
  if (!PEGS_ONLY && !JOINER_ONLY && !SLOTS_ONLY) {
  console.log('\n== board 1: the kind from the More menu, starting sizes, top plane');
  await empty();
  await page.click('.pc-tools [data-features-menu] summary');
  const items = await page.$$eval('.pc-tools [data-features-menu] [data-cmd^="hardware-"]', (b) => b.map((x) => x.textContent.trim()));
  ok(items.includes('Perforated board'), 'the More menu lists Perforated board');
  await page.click('.pc-tools [data-cmd="hardware-boardpanel"]'); await settle();
  let f = await last();
  ok(f.kind === 'boardpanel' && f.op === 'new' && f.plane.name === 'top' && f.width === 200 && f.holeD === 6.35 && f.spacing === 25.4 && f.boardT === 5 && (await bad()).length === 0, `added on the ${f.plane.name} plane: ${f.width} x ${f.height}: ${(await bad()).join(' ')}`);
  let n = await note('board-across');
  ok(n && n.boardAcross === '7' && n.boardUp === '6' && n.boardHoles === '42', 'panel: ' + (n && n.text));
  await view('t'); await shot('b1-start');
  /** Holes seen on the front face (y = 0 on the top plane): centre and diameter of each. */
  const holesOn = () => pc(() => { const m = window.partcraft.regen.mesh, P = m.positions, g = [];
    for (let i = 0; i < P.length; i += 3) { if (Math.abs(P[i + 1]) > 1e-4) continue; const x = P[i], z = P[i + 2]; let h = g.find((q) => Math.hypot(x - q.p[0][0], z - q.p[0][1]) < 7); if (!h) g.push(h = { p: [] }); h.p.push([x, z]); }
    return g.map((q) => { const a = q.p.map((p) => p[0]), b = q.p.map((p) => p[1]); return { x: (Math.min(...a) + Math.max(...a)) / 2, z: (Math.min(...b) + Math.max(...b)) / 2, d: Math.max(...a) - Math.min(...a) }; }).filter((q) => q.d > 5 && q.d < 12); });
  console.log('\n== board 5: two neighboring holes, and a 30 mm hole');
  const hs = (await holesOn()).sort((a, b) => a.z - b.z || a.x - b.x), row = hs.filter((h) => Math.abs(h.z - hs[0].z) < 0.01).sort((a, b) => a.x - b.x);
  ok(hs.length >= 42 && near(row[1].x - row[0].x, 25.4, 1e-4) && near(row[0].d, 6.35, 1e-4), `measured ${(row[1].x - row[0].x).toFixed(4)} centre to centre, ${row[0].d.toFixed(4)} across`);
  await setField(f.id, 'holeD', 30);
  let msg = (await bad()).join(' ');
  ok(/smaller than the 25\.4 mm spacing/.test(msg), 'hole 30: ' + msg);
  await shot('b5-refused');
  await setField(f.id, 'holeD', 6.35);

  console.log('\n== board 2: screw holes, four corners');
  await page.locator('[data-props] label', { hasText: /^\s*Screw holes\s*$/ }).locator('input').check(); await settle();
  n = await note('board-screws');
  ok((await bad()).length === 0 && n && n.boardScrews === '4', 'panel: ' + (n && n.text));
  let boss = await note('board-boss');
  ok(boss && boss.boardBoss === '10', 'panel: ' + (boss && boss.text));
  const box = () => pc(() => { const P = window.partcraft.regen.mesh.positions, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], P[i + k]); hi[k] = Math.max(hi[k], P[i + k]); } return { lo, hi }; });
  let bx = await box();
  ok(near(bx.hi[1] - bx.lo[1], 15, 1e-4), `board 5 plus boss 10: ${(bx.hi[1] - bx.lo[1]).toFixed(3)} high`);
  await view('t'); await shot('b2-back-top');
  await view('i'); await shot('b2-back-iso');
  await view('f'); await shot('b2-front');

  console.log('\n== board 3: 400 x 300 with screw spacing 80');
  await setField(f.id, 'width', 400); await setField(f.id, 'height', 300); await setField(f.id, 'screwSpacing', 80);
  n = await note('board-screws');
  ok((await bad()).length === 0 && n && n.boardScrews === '20' && n.boardStepU === '[76.2,101.6]' && n.boardStepV === '[76.2,101.6]', 'panel: ' + (n && n.text));
  await view('t'); await shot('b3-spacing');

  console.log('\n== board 4: bed 220 x 220, then a joint that meets a screw');
  await setField(f.id, 'bedW', 220); await setField(f.id, 'bedD', 220);
  n = await note('board-pieces');
  let sh = await stlShells();
  ok((await bad()).length === 0 && n && n.boardPieces === '4' && sh.shells === 4 && !(await note('board-moved')), `${sh.shells} pieces; panel: ${n && n.text}`);
  const clearOf = async () => { const s = await note('board-screws'), c = await note('board-pieces'), at = JSON.parse(s.boardScrewAt), u = JSON.parse(c.boardCutsU), v = JSON.parse(c.boardCutsV), R = Math.max(Number((await note('board-boss')).boardBoss) / 2, 12.7); return at.every(([x, y]) => u.every((k) => Math.abs(x - k) >= R - 1e-6) && v.every((k) => Math.abs(y - k) >= R - 1e-6)); };
  ok(await clearOf(), 'no joint through a boss or a screw hole');
  await view('t'); await shot('b4-four');
  await setField(f.id, 'margin', 12); await setField(f.id, 'bossD', 30); await setField(f.id, 'screwSpacing', 120);
  n = await note('board-moved');
  ok((await bad()).length === 0 && n && n.boardMoved === 'v' && (await stlShells()).shells === 4 && await clearOf(), 'wide boss on a middle row: ' + (n && n.text) + ' ' + (await bad()).join(' '));
  await view('t'); await shot('b4-moved');
  await setField(f.id, 'bossD', 0); await setField(f.id, 'screwSpacing', 80); await setField(f.id, 'margin', 8);

  console.log('\n== board 6: STL, 3MF, save, reload, change the width, 600 x 600');
  const menu = async (c) => { await page.click('[data-export-menu] summary'); await page.click(`[data-export-menu] [data-cmd="${c}"]`); };
  const got = async (c) => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), menu(c)]); return { name: d.suggestedFilename(), data: fs.readFileSync(await d.path()) }; };
  /** Pieces of a triangle list, and whether every edge is shared by two triangles. */
  const pieces = (tris) => { const par = new Map(), edges = new Map(); const find = (a) => { while (par.get(a) !== a) { par.set(a, par.get(par.get(a))); a = par.get(a); } return a; };
    for (const t of tris) { for (const k of t) if (!par.has(k)) par.set(k, k); par.set(find(t[0]), find(t[1])); par.set(find(t[1]), find(t[2])); for (let i = 0; i < 3; i++) { const e = [t[i], t[(i + 1) % 3]].sort().join('|'); edges.set(e, (edges.get(e) || 0) + 1); } }
    return { shells: new Set([...par.keys()].map(find)).size, open: [...edges.values()].filter((v) => v !== 2).length }; };
  const stl = await got('export-stl'), nt = stl.data.readUInt32LE(80);
  const st = pieces(Array.from({ length: nt }, (_, t) => [0, 1, 2].map((v) => [0, 1, 2].map((c) => String(+stl.data.readFloatLE(84 + t * 50 + 12 + v * 12 + c * 4).toFixed(4))).join())));
  ok(st.shells === 4 && st.open === 0, `${stl.name}: ${nt} triangles, ${st.shells} closed bodies, ${st.open} open edges`);
  const unzip = (b) => { const out = {}; let o = 0; while (o + 30 <= b.length && b.readUInt32LE(o) === 0x04034b50) { const cs = b.readUInt32LE(o + 18), nl = b.readUInt16LE(o + 26), xl = b.readUInt16LE(o + 28); out[b.subarray(o + 30, o + 30 + nl).toString()] = b.subarray(o + 30 + nl + xl, o + 30 + nl + xl + cs).toString('utf8'); o += 30 + nl + xl + cs; } return out; };
  const mf = await got('export-3mf'), xml = unzip(mf.data)['3D/3dmodel.model'] || '';
  let base = 0; const all = [];
  for (const o of xml.split('<object ').slice(1)) { const t = [...o.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"/g)]; all.push(...t.map((m) => [1, 2, 3].map((i) => base + ':' + m[i]))); base++; }
  const m3 = pieces(all);
  ok(m3.shells === 4 && m3.open === 0, `${mf.name}: ${base} object(s), ${m3.shells} closed bodies, ${m3.open} open edges`);
  const prints = await pc(async () => { const P = await import('/assets/apps/partcraft/dev/print3d.js'), c = P.printCheck(window.partcraft.regen.mesh); return { shells: c.shells, open: c.open, selfIntersections: c.selfIntersections }; });
  ok(prints.shells === 4 && prints.open === 0 && prints.selfIntersections === 0, 'print check: ' + JSON.stringify(prints));
  const V = await volume(), before = await last(), text = await save();
  await goto(); await open(text, 'saved.partcraft.json');
  f = await last();
  const differ = [...new Set([...Object.keys(f), ...Object.keys(before)])].filter((k) => JSON.stringify(f[k]) !== JSON.stringify(before[k]));
  const V1 = await volume();
  ok(!differ.length && (await bad()).length === 0 && near(V1, V, 1e-3), 'saved, page reloaded, reopened: every field and the volume kept ' + differ.map((k) => `${k} ${JSON.stringify(before[k])} -> ${JSON.stringify(f[k])}`).join('; ') + ` (${V.toFixed(3)} / ${V1.toFixed(3)})`);
  await pc((id) => window.partcraft.select?.(id), f.id);
  if (!(await page.locator(`input[data-param-key="${f.id}.width"]`).count())) { await page.locator('[data-tree] >> text=/Hardware/').first().click(); await settle(); }
  await setField(f.id, 'width', 300);
  ok((await bad()).length === 0 && Math.abs((await volume()) - V) > 100, `width 300: rebuilt, ${(await volume()).toFixed(0)} mm³ (was ${V.toFixed(0)})`);
  await empty(); await page.click('.pc-tools [data-features-menu] summary'); await page.click('.pc-tools [data-cmd="hardware-boardpanel"]'); await settle();
  f = await last(); await setField(f.id, 'width', 600);
  const t0 = Date.now(); await setField(f.id, 'height', 600);
  const ms = Date.now() - t0, big = await stlShells(); n = await note('board-across');
  ok((await bad()).length === 0 && ms < 10000, `600 x 600: ${n && n.boardHoles} holes, ${big.triangles} triangles, rebuilt in ${ms} ms (with the settle pause)`);
  await view('t'); await shot('b6-600');
  console.log('  console errors: ' + problems.length + (problems.length ? ' (' + problems.join(' | ').slice(0, 400) + ')' : ''));
  ok(!problems.filter((m) => !/status of 429/.test(m)).length, 'no console errors but the rate limit\'s');
  }
} catch (e) {
  ok(false, 'run threw: ' + String(e && e.stack || e).split('\n').filter((l) => !/retrying|waiting|element is|scrolling|intercepts|attempting/.test(l)).slice(0, 8).join('\n'));
  await shot('threw').catch(() => {});
}
console.log('machine: ' + await machine(await browser.newPage()));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
