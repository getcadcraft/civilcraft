#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-addon-hatch.mjs: MW.1103 in the lab page: two sample add-ons (hatch patterns; model location) installed in developer mode,
 * the patterns in the hatch list and on the cut, the file keeping them without the add-on, the line drawing, the location calls, the permission checks.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1103 --lab --timeout 600 -- tools/modelcraft-test/browser-addon-hatch.mjs
 * (or on the VPS alone, one run, timeout 300: node tools/modelcraft-test/browser-addon-hatch.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/mw1103'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, what, d = '') => { if (c) { pass++; console.log('  ok    ' + what + (d ? ' (' + d + ')' : '')); } else { fail++; console.log('  FAIL  ' + what + (d ? ' — ' + d : '')); } };

const HATCHES = {
  manifest: { id: 'com.example.hatches', name: 'Hatch patterns sample', version: '0.1.0', apps: ['modelcraft'], api: '1.7', license: 'Apache-2.0', entry: './main.js', permissions: ['hatches'], description: 'Two hatch patterns.', author: 'Test' },
  files: { 'addon.json': '', 'main.js': `export function activate(api) {
  api.hatches.add({ id: 'herringbone', name: 'Herringbone', lines: [{ angle: 45, spacing: 40 }, { angle: -45, spacing: 40 }] });
  api.hatches.add({ id: 'dashed', name: 'Dashed', lines: [{ angle: 0, spacing: 30, dash: [60, 30] }] });
  api.hatches.add({ id: 'rows', name: 'Rows', lines: [{ angle: 0, spacing: 40 }] });
  window.__hatchApi = { list: api.hatches.list(), hasModelLoc: !!(api.model && api.model.location) };
  for (const bad of [{ id: 'sev', name: 'S', lines: Array.from({ length: 7 }, () => ({ angle: 0, spacing: 10 })) }, { id: 'zero', name: 'Z', lines: [{ angle: 0, spacing: 0 }] }]) { try { api.hatches.add(bad); window.__hatchRefused = (window.__hatchRefused || []).concat('accepted ' + bad.id); } catch (e) { window.__hatchRefused = (window.__hatchRefused || []).concat(e.message); } }
}
`, 'lang/en.json': '{}' },
};
HATCHES.files['addon.json'] = JSON.stringify(HATCHES.manifest);
const LOC = {
  manifest: { id: 'com.example.location', name: 'Location sample', version: '0.1.0', apps: ['modelcraft'], api: '1.7', license: 'Apache-2.0', entry: './main.js', permissions: ['location'], description: 'Location.', author: 'Test' },
  files: { 'main.js': `export function activate(api) {
  window.__loc = api.model;
  window.__locHears = [];
  api.model.onLocation((p) => window.__locHears.push(p));
}
`, 'lang/en.json': '{}' },
};
LOC.files['addon.json'] = JSON.stringify(LOC.manifest);
const PLAIN = {
  manifest: { id: 'com.example.plain', name: 'Plain sample', version: '0.1.0', apps: ['modelcraft'], api: '1.7', license: 'Apache-2.0', entry: './main.js', permissions: [], description: 'No permissions.', author: 'Test' },
  files: { 'main.js': `export function activate(api) { window.__plain = { hatches: typeof api.hatches, location: typeof (api.model && api.model.location), toLonLat: typeof (api.model && api.model.toLonLat), setLocation: typeof (api.model && api.model.setLocation) }; }\n`, 'lang/en.json': '{}' },
};
PLAIN.files['addon.json'] = JSON.stringify(PLAIN.manifest);

const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, locale: 'en-US', ignoreHTTPSErrors: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-addons-dev', '1'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('modelcraft.tour', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); delete window.showSaveFilePicker; } catch { /* storage */ } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(25000);
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGPU|webgpu|GPU|status of 429|favicon|Failed to load resource/.test(m.text())) errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  const ready = async () => { await page.waitForFunction(() => window.modelcraft?.model && window.modelcraft.view?.renderer && window.ccAddons, null, { timeout: 60000 }); };
  console.log(await (async () => { await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'load' }); await ready(); return machine(page); })());
  for (const a of [HATCHES, LOC, PLAIN]) { const r = await page.evaluate((p) => window.ccAddons.installPackage(p), { manifest: a.manifest, files: a.files }); ok(r.ok, 'installed ' + a.manifest.id, JSON.stringify(r)); }
  await page.reload({ waitUntil: 'load' }); await ready();
  await page.waitForFunction(() => ['com.example.hatches', 'com.example.location', 'com.example.plain'].every((id) => window.ccAddons.list().some((a) => a.id === id && a.state === 'active')), null, { timeout: 40000 });
  await page.evaluate(() => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); });
  const act = await page.evaluate(() => ({ list: window.__hatchApi?.list.map((p) => p.id), refused: window.__hatchRefused, plain: window.__plain }));
  ok(JSON.stringify(act.list) === '["herringbone","dashed","rows"]', 'api.hatches.list gives the patterns', JSON.stringify(act.list));
  ok(act.refused?.length === 2 && act.refused[0].includes('lines') && act.refused[1].includes('lines[0].spacing'), 'seven families and a spacing of 0 are refused with the field named', JSON.stringify(act.refused));
  ok(act.plain && act.plain.hatches === 'undefined' && act.plain.location === 'undefined' && act.plain.toLonLat === 'undefined' && act.plain.setLocation === 'undefined', 'an add-on without the permissions gets no api.hatches and no location calls', JSON.stringify(act.plain));
  ok(await page.evaluate(() => window.__hatchApi.hasModelLoc === false), 'the hatches add-on gets no location call either');

  // a 2 x 2 x 2 box cut by a section plane, front view
  await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const find = (re) => Object.entries(map).find(([k]) => re.test(k))[1];
    window.__h = { M: await import(find(/\/modelcraft\/dev\/model\.js/)), H: await import(find(/\/modelcraft\/dev\/section-hatch.js/)), L: await import(find(/\/modelcraft\/dev\/render\/materials.js/)) };
    const { M } = window.__h, mc = window.modelcraft, m = mc.model;
    m.change('solid', (mm) => { M.addPolygon(mm.root, [[0, 0, 0], [2, 0, 0], [2, 2, 0], [0, 2, 0]], [0, 0, 1]); M.pushPull(mm.root, [...mm.root.faces.keys()].at(-1), 2); });
    const fs_ = [...m.root.faces.keys()];
    const iid = m.change('group', (mm) => mm.makeGroup(mm.root, fs_.map((f) => ({ t: 'f', id: f })), 'group', 'Box'));
    m.change('paint', (mm) => M.paintInstance(mm.root, iid, 'mat:concrete'));
    m.addSection([0, 1, 0], [0, -1, 0], 'Cut');
    mc.cam.fit(m.bbox(), [-0.02, -1, 0.03]); mc.afterHistory();
  });
  await page.waitForTimeout(1500);
  // 1. the lists: One hatch and a material row, under the add-on's name
  await page.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([{ t: 's', id: mc.model.activeSection }]); });
  await page.waitForTimeout(700);
  await page.selectOption('[data-sh-mode]', 'one'); await page.waitForTimeout(500);
  const lists = await page.evaluate(() => [...document.querySelectorAll('[data-sh-one-kind], [data-sh-kind]')].map((s) => [...s.querySelectorAll('optgroup')].map((g) => g.label + ':' + [...g.querySelectorAll('option')].map((o) => o.textContent).join('/')).join(';')));
  ok(lists.length >= 1 && lists.every((l) => l === 'Hatch patterns sample:Herringbone/Dashed/Rows'), 'One hatch lists the add-on patterns under its name', JSON.stringify(lists));
  await page.selectOption('[data-sh-mode]', 'material'); await page.waitForTimeout(500);
  const rowList = await page.evaluate(() => [...document.querySelectorAll('[data-sh-kind="mat:concrete"] option')].map((o) => o.textContent).slice(9).join('/'));
  ok(rowList === 'Herringbone/Dashed/Rows', 'a material row lists them after the nine', rowList);
  const box = await page.evaluate(() => { const r = window.modelcraft.view.renderer.domElement.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; });
  const prep = (f) => page.evaluate((f) => { document.querySelectorAll('.tour-toast, [data-hint], [data-tour]').forEach((n) => { n.hidden = true; n.style.display = 'none'; }); const mc = window.modelcraft; mc.cam.fit(mc.model.bbox(), [-0.02, -1, 0.03]); mc.cam.zoomAt(f); mc.afterHistory(); }, f);
  await prep(0.3); await page.waitForTimeout(700);
  // red pixels = the ink; the cut is where most of them are (median), scanned down one column and along one row (percentiles leave the red axis line out)
  const analyse = (b64) => page.evaluate(({ b64 }) => new Promise((res) => { const im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); const W = im.width, H = im.height, d = g.getImageData(0, 0, W, H).data;
    const red = (x, y) => { const i = (y * W + x) * 4; return d[i] - (d[i + 1] + d[i + 2]) / 2 > 40; };
    const xs = [], ys = []; let ink = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (red(x, y)) { ink++; xs.push(x); ys.push(y); }
    const q = (a, f) => { const t = [...a].sort((m, n) => m - n); return t[Math.floor(t.length * f)]; };
    const cx = q(xs, 0.5), cy = q(ys, 0.5), x0 = q(xs, 0.12), x1 = q(xs, 0.88), y0 = q(ys, 0.12), y1 = q(ys, 0.88);
    const run = (n, a, b, at) => { const st = []; let prev = false; for (let k = a; k <= b; k++) { const on = at(k); if (on && !prev) st.push(k); prev = on; } return { n: st.length, gap: st.length > 1 ? (st.at(-1) - st[0]) / (st.length - 1) : 0 }; };
    const row = run(0, x0, x1, (x) => red(x, cy) || red(x, cy + 1)), col = run(0, y0, y1, (y) => red(cx, y) || red(cx + 1, y));
    res({ ink, cx, cy, x0, x1, y0, y1, startsRow: row.n, gapRow: row.gap, startsCol: col.n, gapCol: col.gap }); }; im.src = 'data:image/png;base64,' + b64; }), { b64 });
  const shot = async (name) => (await page.screenshot({ path: path.join(OUT, name + '.png'), clip: { x: box.x, y: box.y, width: box.w, height: box.h } })).toString('base64');
  const mmPerPx = () => page.evaluate(() => window.modelcraft.cam.pixelSize(window.modelcraft.cam.target) * 1000);
  const choose = async (kind) => { await page.selectOption('[data-sh-one-kind]', kind); await page.waitForTimeout(900); };
  const scaleTo = async (v) => { await page.fill('[data-sh-one-scale]', String(v)); await page.dispatchEvent('[data-sh-one-scale]', 'change'); await page.waitForTimeout(1000); };
  // 2. Herringbone as One hatch: both directions, the ink color
  await page.selectOption('[data-sh-mode]', 'one'); await page.waitForTimeout(500);
  await choose('addon:com.example.hatches/herringbone');
  await page.evaluate(() => { const i = document.querySelector('[data-sh-one-ink]'); i.value = '#cc0000'; i.dispatchEvent(new Event('change')); }); await page.waitForTimeout(900);
  const sh1 = await page.evaluate(() => JSON.stringify(window.modelcraft.model.sectionHatch.one));
  ok(/herringbone/.test(sh1) && /cc0000/.test(sh1), 'the file holds the choice and the ink color', sh1);
  const k1 = await mmPerPx(), h1 = await analyse(await shot('herringbone-1'));
  console.log('  herringbone:', JSON.stringify(h1), 'mm per pixel', k1.toFixed(3));
  ok(h1.ink > 1500 && h1.startsRow >= 8 && h1.startsCol >= 8, 'the cut shows the pattern in the typed ink color (red pixels ' + h1.ink + '; ' + h1.startsRow + ' lines cross a row, ' + h1.startsCol + ' a column)');
  const dirs = await page.evaluate(() => { const l = window.modelcraft.model.sectionHatch.patterns['addon:com.example.hatches/herringbone']; return l.map((f) => f.angle); });
  ok(dirs.includes(45) && dirs.includes(-45), 'the model holds both directions', JSON.stringify(dirs));
  // 3. Rows, 40 mm: down a column the lines are 40 mm apart at scale 1 and 80 mm at scale 2
  await choose('addon:com.example.hatches/rows');
  const r1 = await analyse(await shot('rows-1'));
  console.log('  rows scale 1:', JSON.stringify(r1));
  ok(r1.startsCol >= 8 && Math.abs(r1.gapCol * k1 - 40) < 3, 'Rows at scale 1: ' + r1.startsCol + ' lines down a column, ' + (r1.gapCol * k1).toFixed(2) + ' mm apart (typed 40)');
  await scaleTo(2);
  const r2 = await analyse(await shot('rows-2'));
  console.log('  rows scale 2:', JSON.stringify(r2));
  ok(r2.startsCol >= 4 && Math.abs(r2.gapCol * k1 - 80) < 5, 'at scale 2: ' + r2.startsCol + ' lines, ' + (r2.gapCol * k1).toFixed(2) + ' mm apart (80)');
  ok(Math.abs(r1.startsCol / r2.startsCol - 2) < 0.5, 'ten spacings at scale 1 are five at scale 2 across the same height (' + r1.startsCol + ' / ' + r2.startsCol + ' lines)');
  // 4. zoom and orbit: the pattern keeps its size in millimeters
  await scaleTo(1);
  await prep(0.2); await page.waitForTimeout(700);
  const k3 = await mmPerPx(), r3 = await analyse(await shot('rows-zoomed'));
  console.log('  rows zoomed in:', JSON.stringify(r3), 'mm per pixel', k3.toFixed(3));
  ok(k3 < k1 * 0.8 && Math.abs(r3.gapCol * k3 - 40) < 3, 'after zooming in (' + k1.toFixed(2) + ' to ' + k3.toFixed(2) + ' mm per pixel) the lines are still 40 mm apart (' + (r3.gapCol * k3).toFixed(2) + ' mm)');
  await page.evaluate(() => { const mc = window.modelcraft; mc.cam.orbit(30, 0); mc.afterHistory(); }); await page.waitForTimeout(900);
  const r4 = await analyse(await shot('rows-orbited'));
  ok(r4.ink > 1500, 'after an orbit the cut is still hatched (red pixels ' + r4.ink + ')');
  await choose('addon:com.example.hatches/herringbone');
  // 4. the line drawing holds the pattern as lines, dashes included
  const svg = await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const V = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/io\/view-svg\.js/.test(k))[1]);
    const mc = window.modelcraft, m = mc.model, { H, L } = window.__h, out = {};
    const D = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/view-svg-dialog\.js/.test(k))[1]);
    const planes = D.viewPlanes(m);
    for (const [key, kind] of [['herring', 'addon:com.example.hatches/herringbone'], ['dashed', 'addon:com.example.hatches/dashed']]) {
      m.change('k', (mm) => { H.setOne(mm, { kind, scale: 1 }); }, []);
      const r = await V.viewSvg(m, mc.cam.toJSON(), { scale: 20, planes, hatch: (id) => H.hatchFor(m.sectionHatch, id, L.material) });
      const mm = /data-hatch="([^"]*)"[^>]*>/.exec(r.svg), d = /<path d="([^"]*)"[^>]*data-hatch/.exec(r.svg);
      out[key] = { has: !!mm && mm[1] === kind, segs: d ? (d[1].match(/M/g) || []).length : 0 };
    }
    return out;
  });
  console.log('  svg:', JSON.stringify(svg));
  ok(svg.herring.has && svg.herring.segs > 10, 'the line drawing holds the herringbone as lines (' + svg.herring.segs + ' segments)');
  ok(svg.dashed.has && svg.dashed.segs > svg.herring.segs / 4, 'and the dashed pattern as dash segments (' + svg.dashed.segs + ')');
  // 5. save, remove the add-on, reload, open: the cut still shows the pattern; the list no longer offers it
  await page.evaluate(() => { const { H } = window.__h, m = window.modelcraft.model; m.change('k', (mm) => { H.setOne(mm, { kind: 'addon:com.example.hatches/herringbone', scale: 1 }); }, []); window.__file = JSON.stringify(m.toJSON()); localStorage.setItem('mw1103-file', window.__file); });
  const fileHas = await page.evaluate(() => /"patterns"/.test(window.__file));
  ok(fileHas, 'the saved file carries the lines of the pattern in use');
  await page.evaluate(() => window.ccAddons.uninstall('com.example.hatches'));
  await page.reload({ waitUntil: 'load' }); await ready();
  await page.evaluate(() => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); });
  const gone = await page.evaluate(() => !window.ccAddons.list().some((a) => a.id === 'com.example.hatches'));
  ok(gone, 'the hatch add-on is removed');
  await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))[1]);
    window.__M = M; const mc = window.modelcraft;
    mc.model.load(JSON.parse(localStorage.getItem('mw1103-file')));
    mc.cam.fit(mc.model.bbox(), [-0.02, -1, 0.03]); mc.afterHistory();
  });
  await page.waitForTimeout(1500);
  await prep(0.3); await page.waitForTimeout(800);
  const b1 = await analyse(await shot('reopened'));
  console.log('  reopened:', JSON.stringify(b1));
  ok(b1.ink > 1500 && b1.startsRow >= 8, 'opened without the add-on: the cut still shows the pattern (red pixels ' + b1.ink + ')');
  await page.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([{ t: 's', id: mc.model.activeSection }]); }); await page.waitForTimeout(700);
  await page.selectOption('[data-sh-mode]', 'material'); await page.waitForTimeout(500);
  const offers = await page.evaluate(() => [...document.querySelectorAll('[data-sh-kind="mat:concrete"] option')].map((o) => o.value));
  ok(offers.length === 9 || (offers.length === 10 && offers[9].startsWith('addon:')) && !offers.includes('addon:com.example.hatches/dashed'), 'the material list does not offer the removed add-on\'s patterns', JSON.stringify(offers.slice(8)));
  // 6. a plain model: the same file text
  const same = await page.evaluate(() => { const M = window.__M; const a = new M.Model(), b = new M.Model(); a.load(JSON.parse(JSON.stringify(b.toJSON()))); return JSON.stringify(a.toJSON()) === JSON.stringify(b.toJSON()) && !/patterns/.test(JSON.stringify(b.toJSON())); });
  ok(same, 'a plain model writes the same file text (no patterns key) after a round trip');
  // 7. location
  const loc = await page.evaluate(() => {
    const m = window.__loc, out = {};
    out.before = m.location();
    m.setLocation({ lat: 40, lon: -105, tz: -7 });
    out.here = m.location();
    const ll = m.toLonLat([1000000, 0]);
    out.dlon = ll[0] - (-105); out.dlat = ll[1] - 40;
    const back = m.fromLonLat(ll); out.back = back;
    out.heard = window.__locHears.length;
    return out;
  });
  ok(loc.here.lat === 40 && loc.here.lon === -105 && loc.here.tz === -7 && !('north' in loc.here), 'location() prints latitude, longitude and time zone', JSON.stringify(loc.here));
  ok(Math.abs(loc.dlon - 0.01171) < 0.00002 && Math.abs(loc.dlat) < 1e-9, '1,000 m east at latitude 40 is 0.01171 degrees more', String(loc.dlon));
  ok(Math.abs(loc.back[0] - 1000000) < 1 && Math.abs(loc.back[1]) < 1, 'and back within 1 mm', JSON.stringify(loc.back));
  const undo = await page.evaluate(async () => {
    const mc = window.modelcraft, m = window.__loc;
    const n0 = mc.model.undoStack.length;
    m.setLocation({ lat: 45.25, lon: 7.5, tz: 1 });
    const n1 = mc.model.undoStack.length, got = m.location();
    document.querySelector('[data-model-menu]').open = true; document.querySelector('[data-act="model-info"]').click(); await new Promise((r) => setTimeout(r, 700));
    document.querySelector('[data-mi-tab="location"]')?.click(); await new Promise((r) => setTimeout(r, 300));
    const shown = ['[data-mi-lat]', '[data-mi-lon]', '[data-mi-tz]'].map((s) => document.querySelector(s)?.value);
    document.querySelectorAll('dialog[open]').forEach((d) => d.close());
    mc.model.undo(); mc.afterHistory();
    return { n: n1 - n0, got, shown, after: m.location(), heard: window.__locHears.length };
  });
  ok(undo.n === 1 && undo.got.lat === 45.25 && undo.shown.join() === '45.25,7.5,1', 'setLocation is one undo step and Model info shows it', JSON.stringify(undo));
  ok(undo.after.lat === 40 && undo.after.lon === -105 && undo.heard >= 3, 'Undo takes it back and onLocation hears each change', JSON.stringify(undo.after) + ' heard ' + undo.heard);
  const refused = await page.evaluate(() => { const m = window.__loc, out = []; for (const bad of [{ lat: 95 }, { lon: 200 }, { tz: 20 }]) { try { m.setLocation(bad); out.push('accepted'); } catch (e) { out.push(e.message); } } return out; });
  ok(refused.every((r, i) => r.includes(['lat', 'lon', 'tz'][i])), 'setLocation outside the ranges of Model info is refused naming the field', JSON.stringify(refused));
  console.log('errors: ' + JSON.stringify(errs.slice(0, 5)));
  ok(errs.length === 0, 'no page errors');
  await page.close();
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
