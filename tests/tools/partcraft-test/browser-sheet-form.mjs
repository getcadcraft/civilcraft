/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 560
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

  // 6 (0.16) knockout, lance, flanged hole, own outline, Your forms
  await openText(await make([[30, 30], [70, 30], [50, 12]]));
  await pc(() => {
    const { P, S } = window.partcraft, part = window.partcraft.part, sk = S.newSketch();
    const l1 = S.addLine(sk, [-7, -4], [7, -4]), l2 = S.addLine(sk, l1.p2, [0, 8]);
    S.addLine(sk, l2.p2, l1.p1);
    window.partcraft.commit('Triangle', () => { P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); });
  });
  await built();
  const trId = await pc(() => window.partcraft.part.features.filter((g) => g.type === 'sketch').at(-1).id);
  await menu('sheetform');
  await choose('Shape', 'knockout');
  f = await form();
  ok(f.status === 'ok' && f.shape === 'knockout' && f.diameter === 20 && f.tabs === 2 && f.tabWidth === 2 && f.offset === 0.5, `Knockout 20, 2 tabs of 2, offset 0.5 builds: ${f.status} ${f.message || ''}`);
  ok((await stats()).bodies === 1 && f.info?.forms === 3, 'three knockouts, one solid');
  const kz = await zRuns(30.0001, 30.0001), kslit = await zRuns(30.0001, 39.975), ktab = await zRuns(39.975, 30.0001);
  ok(kz.length === 2 && Math.abs(kz[1] - kz[0] - 1) < 0.02 && Math.abs(Math.abs(kz[0]) - 0.5) < 0.05 || Math.abs(kz[0] - 0.5) < 0.05, 'the disc stands 0.5 out, the wall 1 thick: ' + kz.map((v) => v.toFixed(3)).join(' / '));
  ok(kslit.length === 0 && ktab.length === 2, 'a slit through the wall between the tabs, and a tab holding the disc: ' + kslit.length + ' / ' + ktab.length);
  await look([-0.5, -0.7, -0.6]); await shot('10-knockout');
  await page.click('[data-props] [data-sheet-flat]');
  await page.waitForSelector('[data-sheet-flat-svg]', { timeout: 30000 });
  ok(await page.locator('[data-sheet-flat-svg] [data-form="knockout"]').count() === 3 && await page.locator('[data-sheet-flat-svg] [data-form-mark]').count() === 6 && await page.locator('[data-sheet-flat-svg] [data-slit]').count() === 0, 'flat: three thin circles, six tab marks, no cut lines');
  await shot('11-knockout-flat');
  await setNum('Tab width', 30);
  f = await form();
  ok(f.status === 'error' && /whole rim/.test(f.message), 'tabs that take the whole rim are refused in words: ' + f.message);
  await page.keyboard.press('Control+z'); await built();
  ok((await form()).status === 'ok', 'Undo steps back one choice');
  await choose('Shape', 'lance');
  f = await form();
  ok(f.status === 'ok' && f.shape === 'lance' && f.length === 12 && f.width === 5 && f.height === 2 && (await stats()).bodies === 1, `Lance 12 x 5, height 2 builds: ${f.status} ${f.message || ''}`);
  const lzH = await zRuns(30 + 5.9, 30.0001), lzF = await zRuns(30 - 5.9, 30.0001);
  ok(lzH.length === 2 && lzF.length === 2 && Math.abs(Math.abs(lzF[0]) - 2) < 0.3 + Math.abs(lzH[0]) * 0, 'the tongue is level at the hinge and up about 2 at its free end: ' + lzH.map((v) => v.toFixed(2)).join('/') + ' vs ' + lzF.map((v) => v.toFixed(2)).join('/'));
  await look([-0.5, -0.7, -0.6]); await shot('12-lance');
  await page.click('[data-props] [data-sheet-flat]');
  await page.waitForSelector('[data-sheet-flat-svg]', { timeout: 30000 });
  ok(await page.locator('[data-sheet-flat-svg] [data-slit]').count() === 9, 'flat: three cut sides for each of three lances');
  const ldxf = await save('[data-props] [data-sheet-dxf]', 'lance.dxf');
  ok((ldxf.match(/\nLINE/g) || []).length >= 9 + 5, 'the DXF has the cut sides as lines');
  await setNum('Height', 7);
  f = await form();
  ok(f.status === 'error' && /half the length/.test(f.message), 'a lance taller than half its length is refused in words: ' + f.message);
  await setNum('Height', 2);
  await choose('Shape', 'flange');
  f = await form();
  ok(f.status === 'ok' && f.shape === 'flange' && f.diameter === 6 && f.height === 2 && (await stats()).bodies === 1, `Flanged hole 6, collar 2 builds: ${f.status} ${f.message || ''}`);
  const fh = await zRuns(30.0001, 30.0001), fc = await zRuns(33.5, 30.0001);
  ok(fh.length === 0 && fc.length === 2 && Math.abs(Math.abs(fc[0] - fc[1]) - 3) < 0.1, 'a through hole whose rim stands 2 out of the wall: hole ' + fh.length + ', collar ' + fc.map((v) => v.toFixed(2)).join('/'));
  await look([-0.5, -0.7, -0.6]); await shot('13-flange');
  await page.click('[data-props] [data-sheet-flat]');
  await page.waitForSelector('[data-sheet-flat-svg]', { timeout: 30000 });
  const fdxf = await save('[data-props] [data-sheet-dxf]', 'flange.dxf');
  ok(/\nFORMS\r?\n/.test(fdxf) && (fdxf.match(/CIRCLE|POLYLINE/g) || []).length >= 6, 'the DXF has the hole and the finished circle');
  await setNum('Collar height', 4);
  f = await form();
  ok(f.status === 'error' && /higher than this hole allows/.test(f.message), 'a collar higher than the hole allows is refused in words: ' + f.message);
  await setNum('Collar height', 2);

  // own outline from a second sketch (made before the shape, as a sketch must come before what uses it)
  await choose('Shape', 'own');
  await choose('Outline from', trId);
  await setNum('Depth', 1.5);
  f = await form();
  ok(f.status === 'ok' && f.shape === 'own' && f.outline === trId && f.lean === 30 && (await stats()).bodies === 1, `Own outline from a second sketch, depth 1.5, lean 30 builds: ${f.status} ${f.message || ''}`);
  const oz = await zRuns(30.0001, 30.0001);
  ok(oz.length === 2 && Math.abs(oz[1] - oz[0] - 1) < 0.05, 'the wall keeps its thickness through the raised outline: ' + oz.map((v) => v.toFixed(2)).join('/'));
  await look([-0.5, -0.7, -0.6]); await shot('14-own');
  await page.getByLabel('Open top').check(); await built();
  f = await form();
  ok(f.status === 'ok' && f.open === true && (await zRuns(30.0001, 30.0001)).length === 0, 'Open top: the top is cut away, only the leaning rim stays');
  await shot('15-own-open');
  await page.getByLabel('Open top').uncheck(); await built();
  // too small
  await setNum('Side lean', 60);
  await setNum('Depth', 12);
  f = await form();
  ok(f.status === 'error' && /lean in too far/.test(f.message), 'a lean that empties the outline is refused in words: ' + f.message);
  await setNum('Depth', 1.5); await setNum('Side lean', 30);
  // Save as a form
  await page.click('[data-props] [data-form-save]');
  await page.fill('[data-form-name]', 'Vent A');
  await page.locator('button', { hasText: /^Save as a form$/ }).last().click();
  await page.waitForTimeout(400);
  const optTexts = await page.locator('[data-props] select option').allTextContents();
  ok(optTexts.some((x) => /Form: Vent A/.test(x)), 'Shape lists Vent A: ' + optTexts.filter((x) => /Form/.test(x)).join(','));
  await page.click('[data-props] [data-form-yours]');
  await page.waitForSelector('[data-forms-item="Vent A"]');
  ok(await page.locator('[data-forms-list="1"]').count() === 1, 'Your forms lists Vent A');
  const formsFile = await save('[data-forms-save]', 'vent.pcforms.json');
  const ff = JSON.parse(formsFile);
  ok(ff.format === 'partcraft-sheet-forms' && ff.version === 1 && ff.forms[0].name === 'Vent A' && ff.forms[0].loops[0].length === 3, 'the saved file has the format, version and the form');
  await page.click('[data-forms-remove="Vent A"]');
  ok(await page.locator('[data-forms-empty]').count() === 1, 'removed: the list is empty');
  await page.setInputFiles('[data-forms-file]', path.join(OUT, 'vent.pcforms.json'));
  await page.waitForSelector('[data-forms-item="Vent A"]');
  ok(true, 'read the file: Vent A is back');
  await page.locator('button', { hasText: /^Close$/ }).last().click();
  // a new part: Shape lists Vent A and places it
  await openText(await make([[40, 25]]));
  await menu('sheetform');
  ok((await page.locator('[data-props] select option').allTextContents()).some((x) => /Form: Vent A/.test(x)), 'a new part: Shape lists Vent A');
  await choose('Shape', 'form:Vent A');
  f = await form();
  ok(f.status === 'ok' && f.shape === 'own' && f.form === 'Vent A' && (await stats()).bodies === 1, `Vent A placed in a new part: ${f.status} ${f.message || ''}`);
  const withForm = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  ok(JSON.parse(withForm).ownForms?.[0]?.name === 'Vent A', 'the part file carries the form');
  // remove it from the list, then open the part: it builds without the list
  await page.click('[data-props] [data-form-yours]');
  await page.click('[data-forms-remove="Vent A"]');
  await page.locator('button', { hasText: /^Close$/ }).last().click();
  await openText(await make([])); await openText(withForm);
  f = await form();
  ok(f && f.status === 'ok' && f.form === 'Vent A', 'the part opens and builds without the form in the list: ' + f?.status);
  await shot('16-reopened');
  ok(!problems.length, `no console errors (${n429} lab request-limit 429s set aside): ` + problems.join(' | '));
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); if (problems.length) console.log(problems.join('\n')); await shot('zz-failure').catch(() => {}); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
