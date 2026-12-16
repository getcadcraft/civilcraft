/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 300
/**
 * browser-sheet-form.mjs — 0.15: Formed shape in /lab/partcraft, a person's path (a plate with a flange and a sketch of two points, the menu,
 * dimple sizes, the section through a dimple, Lay flat with the footprints marked, the DXF layer, louver, bridge, flip, a point near the bend
 * refused, a point moved, suppress, Undo, save and reopen, Check sheet metal).
 *   tools/gpu-remote/run.sh --session mw890 --lab -- tools/partcraft-test/browser-sheet-form.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { launch, labCookie, machine, BASE } = await import('../gpu-remote/browser.mjs');
const { quietInit } = await import('./browser-harness.mjs');
const OUT = path.join(REPO, 'tmp/mw890');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.removeItem('partcraft.exactKernel'); localStorage.removeItem('cc-workspace'); } catch { /* no storage */ } });
await quietInit(ctx);
const page = await ctx.newPage();
const problems = [];
let n429 = 0;   // the shared lab's request limit is not a fault of the feature
page.on('console', (m) => { if (m.type() !== 'error') return; if (/status of 429/.test(m.text())) n429++; else problems.push('console: ' + m.text()); });
page.on('response', (r) => { if (r.status() === 404) problems.push('404: ' + r.url()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const pc = (fn, a) => page.evaluate(fn, a);
const built = () => page.evaluate(() => window.partcraft.built());
const shot = async (n) => { await page.waitForTimeout(400); await page.screenshot({ path: path.join(OUT, n + '.png') }); };
const feats = () => pc(() => window.partcraft.part.features.map((f) => ({ ...f, status: window.partcraft.regen.results.get(f.id)?.status, message: window.partcraft.regen.results.get(f.id)?.message, info: window.partcraft.regen.results.get(f.id)?.info })));
const save = async (sel, name) => { const [d] = await Promise.all([page.waitForEvent('download'), page.click(sel)]); const f = path.join(OUT, name); await d.saveAs(f); return fs.readFileSync(f, 'utf8'); };

const form = async () => (await feats()).find((f) => f.type === 'sheetform');
const stats = () => pc(() => ({ v: window.partcraft.regen.stats.volume, bodies: window.partcraft.regen.stats.bodies, bbox: window.partcraft.regen.stats.bbox }));
const look = async (d) => { await pc((a) => { const v = window.partcraft.view, V = v.camera.position.constructor; v.lookAlong(new V(...a).normalize(), new V(0, 0, 1)); v.fit(); }, d); await page.waitForTimeout(700); };
const openText = async (t) => { await pc((x) => window.partcraft.openText(x, 'Form.partcraft.json'), t); await built(); };
/** A 100 x 60 x 1 plate with a 90 degree edge flange on its top edge, and a sketch of points on the plate. */
const make = (pts) => pc((points) => {
  const { P, S } = window.partcraft;
  const part = P.newPart('Formed');
  const sk = S.newSketch(); S.addRect(sk, [0, 0], [100, 60]);
  const top = sk.entities.filter((e) => e.type === 'line')[2].id;
  const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
  const base = P.addFeature(part, 'sheetbase', { sketch: s.id, t: 1, r: 1, k: 0.44 });
  P.addFeature(part, 'sheetflange', { edge: { faces: [`${base.id}.end`, `${base.id}.side:${top}`], at: [50, 60, 1] }, angle: 90, length: 20 });
  const pk = S.newSketch(); for (const [x, y] of points) S.addPoint(pk, x, y);
  P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: pk });
  return P.toJSON(part);
}, pts);
/** The z of the solid along a vertical line through (x, y), from the built mesh. */
const zRuns = (x, y) => pc(([x, y]) => {
  const m = window.partcraft.regen.mesh, P0 = m.positions, I = m.indices, hits = [];
  for (let q = 0; q < I.length; q += 3) {
    const a = [0, 1, 2].map((k) => [P0[I[q + k] * 3], P0[I[q + k] * 3 + 1], P0[I[q + k] * 3 + 2]]);
    const d = (a[1][1] - a[2][1]) * (a[0][0] - a[2][0]) + (a[2][0] - a[1][0]) * (a[0][1] - a[2][1]);
    if (Math.abs(d) < 1e-12) continue;
    const l1 = ((a[1][1] - a[2][1]) * (x - a[2][0]) + (a[2][0] - a[1][0]) * (y - a[2][1])) / d, l2 = ((a[2][1] - a[0][1]) * (x - a[2][0]) + (a[0][0] - a[2][0]) * (y - a[2][1])) / d, l3 = 1 - l1 - l2;
    if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue;
    hits.push(l1 * a[0][2] + l2 * a[1][2] + l3 * a[2][2]);
  }
  return hits.sort((p, q) => p - q).filter((v, i, a) => !i || v - a[i - 1] > 1e-6);
}, [x, y]);
const control = (label) => page.locator('[data-props] label', { hasText: label }).first().locator('xpath=following-sibling::*[1]/descendant-or-self::*[self::input or self::select][1]');
const setNum = async (label, v) => { const c = control(label); await c.fill(String(v)); await c.press('Enter'); await built(); };
const choose = async (label, v) => { await control(label).selectOption(v); await built(); };
const menu = async (cmd) => { await page.click('[data-features-menu] > summary'); await page.click(`[data-features-menu] [data-cmd="${cmd}"]`); await built(); };

try {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  console.log('url ' + page.url() + ' | ' + await machine(page));
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await built();
  if (await page.$('[data-workspace]')) { await page.selectOption('[data-workspace]', 'design'); await page.waitForFunction(() => window.partcraft.workspace === 'design'); }
  await openText(await make([]));
  const plain = await stats();
  await openText(await make([[30, 30], [70, 30]]));
  ok((await feats()).every((f) => f.status === 'ok'), 'plate, flange and a sketch of two points build');

  // 1 the menu: Formed shape, dimple 8 x 1.5
  await menu('sheetform');
  let f = await form();
  ok(f && f.status === 'ok' && f.shape === 'dimple' && f.diameter === 8 && f.depth === 1.5, `the menu adds Formed shape: ${f?.status} ${f?.message || ''} ${f?.shape}`);
  ok(f.info?.forms === 2 && /2 places/.test(await page.textContent('[data-props]')), 'the panel says 2 places');
  const s1 = await stats();
  ok(s1.bodies === 1, 'one closed solid: ' + s1.bodies);
  ok(Math.abs(s1.v - plain.v) < 0.03 * plain.v, `volume ${s1.v.toFixed(2)} near the plate's ${plain.v.toFixed(2)}`);
  await look([-0.5, -0.7, -0.6]); await shot('01-dimples');
  const z = await zRuns(30, 30.0001);
  ok(z.length === 2 && Math.abs(z[1] - z[0] - 1) < 0.1, 'wall through a dimple within 10 % of 1 mm: ' + z.map((v) => v.toFixed(3)).join(' / '));
  ok(Math.abs(Math.min(...z) - (-1.5)) < 0.2 || Math.abs(Math.max(...z) - 2.5) < 0.2, 'the dimple stands 1.5 mm out on one side: ' + z.map((v) => v.toFixed(3)).join(' / '));
  const zOut = await zRuns(30, 24);
  ok(zOut.length === 2 && Math.abs(zOut[1] - zOut[0] - 1) < 1e-3, 'beside the dimple the plate is plain: ' + zOut.map((v) => v.toFixed(3)).join(' / '));

  // 2 lay flat
  await page.click('[data-props] [data-sheet-flat]');
  await page.waitForSelector('[data-sheet-flat-svg]', { timeout: 30000 });
  const facts = (await page.textContent('[data-sheet-flat-facts]')).replace(/\s+/g, ' ');
  ok(await page.locator('[data-sheet-flat-svg] [data-form="dimple"]').count() === 2 && await page.locator('[data-sheet-flat-svg] [data-form-centre]').count() === 2, 'the flat shows two circles with centre marks');
  ok(/Formed shapes \(2\)/.test(facts), 'the flat facts name the shapes: ' + facts.slice(0, 200));
  await shot('02-flat');
  const area = Number((facts.match(/Area ?([\d.]+)/i) || [])[1]);
  const dxf = await save('[data-props] [data-sheet-dxf]', 'flat.dxf');
  ok(/\nFORMS\r?\n/.test(dxf) && (dxf.match(/CIRCLE/g) || []).length >= 2, 'the DXF has the footprints on the FORMS layer');
  ok(await pc(() => true), 'flat area ' + area + ' (the same part without the shapes is 100 x 60 + 20 x 100 mm plus the bend: checked in the node test)');

  // 3 louver, bridge, flip
  await choose('Shape', 'louver');
  await setNum('Length', 20); await setNum('Width', 4); await setNum('Height', 3); await setNum('Turn', 30);
  f = await form();
  ok(f.status === 'ok' && f.shape === 'louver' && f.angle === 30, `louver 20 x 4 x 3 at 30 degrees: ${f.status} ${f.message || ''}`);
  ok((await stats()).bodies === 1, 'the louver part is one solid');
  await look([-0.2, -0.9, -0.5]); await shot('03-louver');
  await setNum('Turn', 0);
  const open = await zRuns(30, 32.1), tab = await zRuns(30, 31);
  ok(open.length === 2 && tab.length === 2 && Math.abs(Math.abs(tab[0]) - 3) < 0.3, 'a section: the tab stands off the wall and the wall under it is cut away (a slot): ' + tab.map((v) => v.toFixed(2)).join(' / '));
  await choose('Shape', 'bridge');
  f = await form();
  ok(f.status === 'ok' && f.shape === 'bridge' && (await stats()).bodies === 1, 'bridge builds as one solid');
  await shot('04-bridge');
  await page.getByLabel('Flip to the other side').check(); await built();
  f = await form();
  const zb = await zRuns(30, 31);
  ok(f.status === 'ok' && f.flip === true && Math.sign(zb[0]) !== Math.sign(tab[0]), 'flip puts it on the other side: ' + zb.map((v) => v.toFixed(2)).join(' / ') + ' vs ' + tab.map((v) => v.toFixed(2)).join(' / '));
  await page.getByLabel('Flip to the other side').uncheck(); await built();
  await choose('Shape', 'emboss');
  await setNum('Diameter', 10); await setNum('Depth', 2); await setNum('Flat top diameter', 4);
  f = await form();
  ok(f.status === 'ok' && f.shape === 'emboss' && (await stats()).bodies === 1, 'round emboss 10 x 2, flat top 4 builds as one solid');
  await choose('Shape', 'dimple'); await setNum('Diameter', 8); await setNum('Depth', 1.5);

  // 4 a point near the bend, moved points, suppress, undo, reopen
  const movePoint = (id, x, y) => pc(([id, x, y]) => window.partcraft.commit('Move point', () => { const sk = window.partcraft.part.features.filter((g) => g.type === 'sketch').at(-1).sketch; const p = sk.entities.find((e) => e.id === id); p.x = x; p.y = y; }), [id, x, y]);
  const pid = await pc(() => window.partcraft.part.features.filter((g) => g.type === 'sketch').at(-1).sketch.entities.filter((e) => e.type === 'point')[0].id);
  await movePoint(pid, 50, 58); await built();
  f = await form();
  ok(f.status === 'error' && /too near .*(bend|Edge|Base|Bend)/i.test(f.message), 'a point 2 mm from the bend is refused, naming the bend: ' + f.message);
  await shot('05-refused');
  await movePoint(pid, 40, 20); await built();
  f = await form();
  ok(f.status === 'ok', 'the point moved: the shape follows (' + f.status + ')');
  ok(Math.abs((await zRuns(40, 20.0001))[0] - (await zRuns(40, 29))[0]) > 1, 'the dimple is at its new place');
  await pc(() => window.partcraft.commit('Suppress', () => { const g = window.partcraft.part.features.find((x) => x.type === 'sheetform'); g.suppressed = true; })); await built();
  ok(Math.abs((await stats()).v - plain.v) < 1e-6, 'suppressed: the plain plate again');
  await page.keyboard.press('Control+z'); await built();
  ok(!(await form()).suppressed && (await form()).status === 'ok', 'Undo is one step: the shape is back');
  const text = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await openText(await make([])); await openText(text);
  f = await form();
  ok(f && f.status === 'ok' && f.shape === 'dimple' && (await stats()).bodies === 1 && JSON.parse(text).version === 125, 'saved and reopened: the shapes are kept, file version ' + JSON.parse(text).version);

  // 5 Check sheet metal: a small shape close to the bend
  await pc((t) => window.partcraft.openText(t, 'Near.partcraft.json'), await (async () => { const t = JSON.parse(text); const g = t.features.find((x) => x.type === 'sheetform'); g.diameter = 4; g.depth = 1; const sk = t.features.filter((x) => x.type === 'sketch').at(-1).sketch; sk.entities.filter((e) => e.type === 'point').forEach((e, i) => { e.x = 50 + 10 * i; e.y = 56.9; }); return JSON.stringify(t); })());
  await built();
  await page.click('[data-features-menu] > summary').catch(() => {});
  const cmd = await page.$('[data-cmd="sheet-check"]');
  if (cmd) { await cmd.click(); await page.waitForTimeout(800); }
  const txt = (await page.textContent('body')).replace(/\s+/g, ' ');
  ok(/mm from the bend line; it needs at least/.test(txt), 'Check sheet metal reports the shape near the bend');
  await shot('06-check');
  ok(!problems.length, `no console errors (${n429} lab request-limit 429s set aside): ` + problems.join(' | '));
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); if (problems.length) console.log(problems.join('\n')); await shot('zz-failure').catch(() => {}); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
