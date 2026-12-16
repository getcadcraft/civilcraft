#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw857.mjs — 0.15 MW.857: the Finger joint style of Tab and slot at /lab/partcraft, on the GPU workstation. Two 3 mm plates meeting at
 * a corner: real clicks, Tab and slot, Style: Finger joint, 5 fingers; the flat DXF of each plate, a T refused, an old tab and slot unchanged.
 *   tools/gpu-remote/run.sh --session mw857 --lab -- tools/partcraft-test/browser-mw857.mjs
 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const { launch, labCookie, BASE, machine } = await import('../gpu-remote/browser.mjs');
const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../tmp/mw857');
fs.mkdirSync(out, { recursive: true });
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-addons:partcraft', JSON.stringify({ off: { print3d: 'user' } })); } catch { /* no storage */ } });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, t) => Math.abs(a - b) <= t;
const pc = (fn, a) => page.evaluate(fn, a);
const wait = (ms = 250) => page.waitForTimeout(ms);
const settle = async () => { await pc(() => window.partcraft.built()); await wait(300); await pc(() => window.partcraft.built()); };
const shot = async (name) => { await wait(400); await page.screenshot({ path: path.join(out, name + '.png') }); };
const bad = () => pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([id, r]) => id + ':' + r.status + ':' + (r.message || '')));
const vol = () => pc(() => window.partcraft.regen.stats.volume);
const feat = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.type === 'tabslot') || null)));
const facts = () => pc(() => { const n = document.querySelector('[data-props] [data-tabs-count]'); return n ? { ...n.dataset, text: n.textContent } : null; });
const setField = async (key, v) => { const i = page.locator(`input[data-param-key$=".${key}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const open = async (text, name) => { await pc(([t, n]) => window.partcraft.openText(t, n), [text, name]); await wait(300); if (await page.$('dialog[open] button[data-key="discard"]')) await page.click('dialog[open] button[data-key="discard"]'); await settle(); };
const plates = ({ bx = 60, a = 60, ay = 10 } = {}) => pc(async ([bx, a, ay]) => {
  const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
  const part = P.newPart('Stand');
  const sb = S.newSketch(); S.addRect(sb, [0, 0], [bx, 40]);
  const skb = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sb }); P.addFeature(part, 'extrude', { sketch: skb.id, depth: 3 });
  const sa = S.newSketch(); S.addRect(sa, [0, ay], [a, ay + 3]);
  const ska = P.addFeature(part, 'sketch', { plane: { kind: 'fixed', n: [0, 0, 1], o: [0, 0, 3] }, sketch: sa }); P.addFeature(part, 'extrude', { sketch: ska.id, depth: 37 });
  return P.toJSON(part);
}, [bx, a, ay]);
/** The same part, its plates' sizes changed (the step stays in it). */
const changed = (fn) => pc(async (src) => {
  const P = await import('/assets/apps/partcraft/dev/part.js');
  const part = P.readPart(P.toJSON(window.partcraft.part));
  new Function('part', src)(part);
  return P.toJSON(part);
}, fn);
const toPage = (w) => pc((w) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = new v.camera.position.constructor(...w).project(v.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; }, w);
/** Look from the front-left, above: the -y face of the upright plate and the top of the base are both seen. */
const look = async () => {
  await pc(() => { const v = window.partcraft.view; v.view('iso'); v.fit(); }); await wait(500);
  await pc(() => { const v = window.partcraft.view, c = v.camera, t = v.controls.target, d = c.position.distanceTo(t), k = d / Math.hypot(0.5, 1, 0.8); c.up.set(0, 0, 1); c.position.set(t.x - 0.5 * k, t.y + k, t.z + 0.8 * k); c.lookAt(t); v.controls.update(); v.render?.(); v.requestRender?.(); });
  await wait(600);
};
const clickAt = async (w, ctrl) => {
  const [x, y] = await toPage(w);
  await page.mouse.move(x, y); await wait(200);
  if (ctrl) await page.keyboard.down('Control');
  await page.mouse.click(x, y);
  if (ctrl) await page.keyboard.up('Control');
  await wait(400);
};
const unzip = (buf) => {
  const files = {};
  for (let i = 0; i + 30 < buf.length && buf.readUInt32LE(i) === 0x04034b50;) {
    const size = buf.readUInt32LE(i + 18), nl = buf.readUInt16LE(i + 26), xl = buf.readUInt16LE(i + 28), name = buf.toString('utf8', i + 30, i + 30 + nl);
    files[name] = buf.toString('utf8', i + 30 + nl + xl, i + 30 + nl + xl + size);
    i += 30 + nl + xl + size;
  }
  return files;
};
const loops = (text) => {
  const L = text.split(/\r?\n/), res = [];
  for (let i = 0; i + 1 < L.length; i += 2) {
    if (L[i].trim() !== '0' || L[i + 1].trim() !== 'LWPOLYLINE') continue;
    const xs = [], ys = [];
    for (let k = i + 2; k + 1 < L.length && L[k].trim() !== '0'; k += 2) { if (L[k].trim() === '10') xs.push(+L[k + 1]); if (L[k].trim() === '20') ys.push(+L[k + 1]); }
    res.push({ w: +(Math.max(...xs) - Math.min(...xs)).toFixed(4), h: +(Math.max(...ys) - Math.min(...ys)).toFixed(4), n: xs.length });
  }
  return res;
};
const download = async (name) => {
  await page.waitForSelector('dialog[open] [data-fp-window]');
  await shot(name);
  const rows = await pc(() => [...document.querySelectorAll('dialog[open] [data-fp-part]')].map((r) => r.textContent));
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('dialog[open] button[data-key="download"]')]);
  const f = path.join(out, name + '.zip'); await dl.saveAs(f);
  return { rows, files: unzip(fs.readFileSync(f)) };
};


/** The points of each closed polyline of a DXF. */
const polys = (text) => {
  const L = text.split(/\r?\n/), res = [];
  for (let i = 0; i + 1 < L.length; i += 2) {
    if (L[i].trim() !== '0' || L[i + 1].trim() !== 'LWPOLYLINE') continue;
    const pts = [];
    for (let k = i + 2; k + 1 < L.length && L[k].trim() !== '0'; k += 2) { if (L[k].trim() === '10') pts.push([+L[k + 1], 0]); if (L[k].trim() === '20') pts.at(-1)[1] = +L[k + 1]; }
    res.push(pts);
  }
  return res;
};
/** The fingers of a plate outline: the stretches (along the joint) of its edge that reach furthest, on the toothed side. */
const teeth = (pts) => {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys);
  const long = Math.max(...xs) - x0 > 59.9 && new Set(ys.map((v) => v.toFixed(3))).size > 2 ? 0 : 1;
  const other = 1 - long, vals = [...new Set(pts.map((p) => +p[other].toFixed(3)))].sort((a, b) => a - b);
  const edge = vals.length > 2 ? (vals[2] - vals[1] > vals[1] - vals[0] ? vals[0] : vals.at(-1)) : vals[0];
  const base = long ? x0 : y0, out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    if (Math.abs(a[other] - edge) < 1e-3 && Math.abs(b[other] - edge) < 1e-3) out.push([a[long], b[long]].map((v) => v - (long ? y0 : x0)).sort((p, q) => p - q).map((v) => +v.toFixed(2)));
  }
  return out.sort((p, q) => p[0] - q[0]);
};
const overlap = () => pc(async () => {
  const TM = await import('/assets/apps/partcraft/dev/tab-slot-mesh.js');
  const M = await (await import('/assets/vendor/manifold-3d/current/manifold.js')).default(); M.setup();
  const rg = window.partcraft.regen, f = window.partcraft.part.features.find((x) => x.type === 'tabslot');
  const p = TM.tabSlotPlates(M, rg.mesh, rg.results.get(f.id).info);
  const man = (m) => { const g = new M.Mesh({ numProp: 3, vertProperties: Float32Array.from(m.positions), triVerts: Uint32Array.from(m.indices) }); g.merge(); return new M.Manifold(g); };
  const a = man(p.a), b = man(p.b);
  return { common: a.intersect(b).volume(), a: a.volume(), b: b.volume() };
});
const addByClicks = async () => {
  await look();
  await clickAt([40, 3, 22], false);
  await clickAt([40, 22, 3], true);
  await page.click('.pc-tools [data-features-menu] summary'); await page.click('.pc-tools [data-cmd="tabslot"]'); await settle();
  const f = await feat();
  if (f) { await pc((id) => window.partcraft.selectFeature(id), f.id); await settle(); }
  return f;
};
const setStyle = async (v) => { await page.selectOption('[data-props] select[data-tabs-style]', v); await settle(); };
const VOL = 13838.28;   // 13860 less the 0.1 mm gap at five fingers

/** The lab's test account is shared: another run may leave it in the Simple layout, which the page picks up on a load. Back to all tools, and put away the recover card. */
const fullTools = async () => {
  await wait(1500);
  const notNow = page.locator('dialog[open] button', { hasText: 'Not now' });
  if (await notNow.count()) { await notNow.first().click(); await settle(); }
  const all = page.locator('[data-simple-all]');
  if (await all.isVisible().catch(() => false)) { console.log('  the page was in the Simple layout: Show all tools'); await all.click(); await wait(2000); await settle(); }
};

try {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  if (await page.$('input[type="password"]')) throw new Error('the lab session was not accepted: the page asks to sign in');
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 90000 });
  await settle();
  console.log(await machine(page));
  await fullTools();
  ok(await pc(() => !window.partcraft.useExact), 'the page runs the default kernel');

  console.log('\n== 1. two 3 mm plates at a corner, style Finger joint, 5 fingers');
  await open(await plates({ ay: 0 }), 'Corner.partcraft.json');
  ok(near(await vol(), 13860, 0.01), 'the plates are one solid: ' + (await vol()));
  let f = await addByClicks();
  ok(f && f.style === undefined, 'Tab and slot added by clicks, the usual style first');
  await setStyle('finger');
  await setField('count', 5);
  f = await feat();
  ok(f?.style === 'finger' && f.count === 5 && (await bad()).length === 0, 'Style: Finger joint, 5 fingers ' + (await bad()).join());
  const v1 = await vol();
  ok(near(v1, VOL, 0.01), 'volume ' + v1 + ' (only the fit gap is gone)');
  let n = await facts();
  ok(n && n.tabsCount === '5' && near(+n.tabsLength, 12, 1e-4) && near(+n.tabsA, 3, 1e-4) && near(+n.tabsB, 3, 1e-4), 'panel: ' + n?.text);
  const o = await overlap();
  ok(o.common < 1e-6 && near(o.a + o.b, v1, 0.01), 'the plates do not overlap and are the whole solid: ' + JSON.stringify(o));
  const labels = await pc(() => [...document.querySelectorAll('[data-props] .k, [data-props] label, [data-props] select[data-tabs-layout] option')].map((e) => e.textContent.trim()).filter(Boolean));
  ok(labels.some((x) => /Number of fingers/.test(x)) && !labels.some((x) => /End margin|Tab length/.test(x)), 'panel fields: ' + labels.join(' / '));
  await look(); await shot('1-finger');
  await pc(() => { const v = window.partcraft.view; v.view('front'); v.fit(); }); await shot('1-finger-front');

  console.log('\n== 2. flat plates as DXF');
  await page.click('[data-props] [data-tabs-dxf]');
  const dx = await download('2-dxf');
  console.log('  files ' + Object.keys(dx.files).join(', ') + ' | ' + dx.rows.join(' | '));
  const dxfOf = (w) => dx.files[Object.keys(dx.files).find((k) => k.endsWith(`plate ${w}.dxf`))] || '';
  const a = polys(dxfOf('A')), b = polys(dxfOf('B'));
  ok(dx.rows.length === 2 && a.length === 1 && b.length === 1 && a[0].length === 12 && b[0].length === 12, `two closed outlines of 12 corners (${a[0]?.length}, ${b[0]?.length})`);
  console.log('  A ' + JSON.stringify(a) + '\n  B ' + JSON.stringify(b));
  const ta = teeth(a[0]), tb = teeth(b[0]);
  ok(ta.length === 3 && tb.length === 2 && tb.every((q, i) => near(q[0] - ta[i][1], 0.1, 0.011) && near(ta[i + 1][0] - q[1], 0.1, 0.011)), 'they fit: A fingers ' + JSON.stringify(ta) + ', B fingers ' + JSON.stringify(tb));

  console.log('\n== settings, undo, reopen');
  await setField('relief', 1.5);
  ok((await bad()).length === 0 && (await vol()) < v1 - 1 && (await overlap()).common < 1e-6, 'corner relief 1.5: ' + (await vol()));
  await look(); await shot('3-relief');
  await setField('relief', 0);
  await setField('count', 60);
  ok(/too narrow/.test((await bad()).join()) && near(await vol(), 13860, 0.01), 'too many for the thickness: ' + (await bad()).join());
  await shot('3-thin');
  await setField('count', 5);
  await page.selectOption('[data-props] select[data-tabs-layout]', 'spacing'); await settle();
  await setField('spacing', 10);
  ok((await facts())?.tabsCount === '6' && (await bad()).length === 0, 'by finger width: ' + (await facts())?.text);
  await page.click('[data-cmd="undo"]'); await settle();
  await page.click('[data-cmd="undo"]'); await settle();
  ok((await feat())?.layout === 'count' && near(await vol(), VOL, 0.01), 'two Undos: 5 fingers again');
  const saved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 90000 }); await settle();
  await open(saved, 'Corner.partcraft.json');
  ok((await feat())?.style === 'finger' && near(await vol(), VOL, 0.01) && (await bad()).length === 0, 'reload and open: kept, file version ' + JSON.parse(saved).version);

  console.log('\n== overlapped plates');
  await fullTools();
  await open(await changed("part.features[2].plane.o = [0, 0, 0]; part.features[3].depth = 40; part.features.splice(4);"), 'Overlapped.partcraft.json');
  ok((await feat()) === null && near(await vol(), 13860, 0.01), 'the plates drawn overlapping: ' + (await vol()));
  f = await addByClicks(); await setStyle('finger'); await setField('count', 5);
  ok((await bad()).length === 0 && near(await vol(), VOL, 0.01), 'the same joint: ' + (await vol()) + ' ' + (await bad()).join());

  console.log('\n== 3. a T is refused, an old tab and slot is as it was');
  await open(await plates({ ay: 10 }), 'Tee.partcraft.json');
  await look(); await clickAt([40, 13, 22], false); await clickAt([40, 28, 3], true);
  await page.click('.pc-tools [data-features-menu] summary'); await page.click('.pc-tools [data-cmd="tabslot"]'); await settle();
  f = await feat(); await pc((id) => window.partcraft.selectFeature(id), f.id); await settle();
  const vt = await vol();
  ok((await bad()).length === 0 && near(vt, 13836.24, 0.01), 'Tab and slot on the T: ' + vt);
  const old = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  ok(JSON.parse(old).version === 100 && !/"style"/.test(old), 'a tab and slot file keeps its old version and has no style');
  await open(old, 'Tee.partcraft.json');
  ok(near(await vol(), vt, 0.01) && (await bad()).length === 0, 'opened again: unchanged');
  await pc((id) => window.partcraft.selectFeature(id), f.id); await settle();
  await setStyle('finger');
  const why = (await bad()).join();
  ok(/in the middle of plate B/.test(why) && near(await vol(), 13860, 0.01), 'Finger joint refused: ' + why);
  await shot('4-tee');
  await setStyle('tab');
  ok((await bad()).length === 0 && near(await vol(), vt, 0.01) && (await feat()).style === undefined, 'back to Tab and slot');

  const help = await pc(async () => { const r = await fetch('/assets/apps/partcraft/dev/help/help.js', { cache: 'no-store' }); return (await r.text()).includes('Finger joint'); });
  ok(help, 'the help bundle tells of the Finger joint');
  const errs = problems.filter((x) => !/429/.test(x));
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e.message)); await shot('failed').catch(() => {}); }
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
