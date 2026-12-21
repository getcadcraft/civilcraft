#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-krn-bodies.mjs — 0.13 ORS4.45 / ORS4.28 / MW.16: the body tools on the EXACT SOLIDS add-on, in the page as it ships:
 * https://getcadcraft.com/lab/partcraft (headless Chromium). The OpenCascade test-only oracle is OFF (PC_EXACT=0 is required: the
 * script refuses to run without it) and the Exact Solids add-on is switched on the way a person's choice is kept
 * (localStorage cc-addons:partcraft), so every number here is built by krn-build.js on the kernel contract.
 *
 *   PC_EXACT=0 node tools/partcraft-test/browser-krn-bodies.mjs [--state <file>] [--out <dir>] [--default-kernel]
 *     (no flag)          the add-on ON: chip text, bodies, Split (mid plane, angled plane, flat face, line), Combine, Move, Scale,
 *                        Remove body, hide, undo/redo, suppress, save and open again, one body exported alone, the part's own export
 *     --default-kernel   the add-on OFF: the honest words ("needs Exact Solids"), the part still builds
 *   (Split's offset and the drag arrow on the cut, MW.703, are checked by browser-split-offset.mjs, which also runs on the GPU workstation.)
 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const ARGS = process.argv.slice(2);
export async function run(h) {
  const { page, ok, pc, built, shot, nearRel } = h;
  if (process.env.PC_EXACT !== '0') throw new Error('Run with PC_EXACT=0: this check is of Exact Solids WITHOUT the OpenCascade oracle.');
  const DEFAULT = ARGS.includes('--default-kernel');
  const setAddon = (on) => pc((on) => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}) }; if (on) p.on['exact-solids'] = true; else delete p.on['exact-solids']; localStorage.setItem(k, JSON.stringify(p)); }, on);
  await setAddon(!DEFAULT);
  await h.open();
  const near = (a, b, r = 1e-9) => nearRel(a, b, r);
  page.on('response', (r) => { if (r.status() === 429) console.log('    (429 from the site: ' + r.url().replace(/^https:\/\/getcadcraft.com/, '') + ')'); });
  const chip = () => pc(() => { const c = document.querySelector('[data-kernel], .pc-chip[data-krn]'); const k = document.querySelector('.pc-chip[data-krn]'); return { text: (k || c)?.textContent || '', krn: k?.dataset.krn || '', title: (k || c)?.title || '' }; });
  const vol = () => pc(() => window.partcraft.regen.stats?.volume ?? null);
  const bodies = () => pc(() => (window.partcraft.regen.bodies || []).map((b) => ({ id: b.id, volume: b.volume, box: [...b.bbox.min, ...b.bbox.max] })));
  const quiet = () => { const all = h.problems.join(' | ').match(/status of 429/g)?.length || 0; const bad = h.problems.filter((p) => !/status of 429/.test(p)); ok(bad.length === 0, 'no console errors' + (bad.length ? ': ' + bad.join(' | ') : '') + (all ? ` (not counted: ${all} "429 Too Many Requests" answers of the site's rate limit to this machine's repeated page loads)` : '')); };
  const sum = (bs) => bs.reduce((a, b) => a + b.volume, 0);
  const results = () => pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([k, r]) => k + ': ' + r.status + ' ' + (r.message || '')).join('; '));
  // ------------------------------------------------------------------ helpers shared with browser-split.mjs
  const menu = async (cmd) => { await page.click('[data-features-menu] > summary'); await page.click(`[data-features-menu] [data-cmd="${cmd}"]`); await built(); };
  const last = () => pc(() => window.partcraft.part.features.at(-1));
  const control = (label) => page.locator('[data-props] label', { hasText: label }).first().locator('xpath=following-sibling::*[1]/descendant-or-self::*[self::input or self::select][1]');
  const choose = async (label, v) => { await control(label).selectOption(v); await built(); };
  const screenOf = (p) => pc((p) => {
    const v = window.partcraft.view, cam = v.camera;
    const q = cam.position.clone().set(p[0], p[1], p[2]).project(cam);
    const r = v.canvas.getBoundingClientRect();
    return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height];
  }, p);
  const clickWorld = async (p) => { const [x, y] = await screenOf(p); await page.mouse.click(x, y); await page.waitForTimeout(80); };
  const openPart = async (build, arg) => {
    const json = await pc(build, arg);
    await pc((t) => window.partcraft.openText(t, 'Split.partcraft.json'), json);
    await built();
    await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
    await page.waitForTimeout(100);
  };
  // box 100 × 60 × 20 (Extrude1 = f2), with the mid plane (right plane + 50) and an angled plane about a fixed axis, both as reference planes
  const boxBuild = (src) => {
    const extra = src ? (0, eval)(src) : null;
    const { P, S } = window.partcraft;
    const part = P.newPart('Split');
    const a = S.newSketch(); S.addRect(a, [0, 0], [100, 60]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    P.addFeature(part, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'right' }], d: 50 });
    P.addFeature(part, 'plane', { mode: 'angle', planes: [{ kind: 'base', name: 'front' }], axis: { kind: 'fixed', o: [40, 30, 10], d: [0, 1, 0] }, angle: 45 });
    if (extra) extra(part, P, S);
    return JSON.stringify(part);
  };
  const src = (fn) => fn.toString();
  const fid = (type, nth = 0) => pc(([t, n]) => window.partcraft.part.features.filter((x) => x.type === t)[n]?.id, [type, nth]);


  if (DEFAULT) {
    console.log('\n== the default kernel (the add-on is off): the honest words');
    await openPart(boxBuild);
    const c = await chip();
    ok(!(await pc(() => !!window.ccExactSolids)) && /mesh/i.test(c.text || 'mesh'), `the add-on is off: chip "${c.text}"`);
    const btn = await page.evaluate(() => { const b = document.querySelector('[data-features-menu] [data-cmd="split"]'); return b ? { notBuilt: b.hasAttribute('data-not-built'), title: b.title } : null; });
    ok(btn && btn.notBuilt && /needs Exact Solids/.test(btn.title), `More › Split is marked: "${btn && btn.title}"`);
    await page.click('[data-features-menu] > summary'); await page.click('[data-features-menu] [data-cmd="split"]');
    const said = await h.statusText();
    ok(/needs Exact Solids/.test(said), `clicking it says: "${said}"`);
    const nbAll = await page.evaluate(() => ['cells', 'web'].map((c) => { const b = document.querySelector(`[data-features-menu] [data-cmd="${c}"]`); return b && b.hasAttribute('data-not-built'); }));
    ok(nbAll.every(Boolean), 'More › Cells and Web are marked "needs Exact Solids" too');
    const eb0 = await page.evaluate(() => { const b = document.querySelector('[data-features-menu] [data-cmd="envelope"]'); return b ? { nb: b.hasAttribute('data-not-built'), title: b.title } : null; });
    ok(eb0 && eb0.nb && /needs Exact Solids/.test(eb0.title), `More › Bounding body on the default kernel: "${eb0 && eb0.title.slice(-60)}"`);
    ok(near(await vol(), 120000, 1e-6), `the box still builds on the default kernel: ${await vol()}`);
    await openPart(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Grid');
    const a = S.newSketch(); S.addRect(a, [0, 0], [200, 100]);
    const s0 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s0.id, depth: 4 });
    const b = S.newSketch(); S.addRect(b, [10, 10], [20, 20]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'fixed', o: [0, 0, 4], n: [0, 0, 1] }, sketch: b });
    const boss = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 5 });
    P.addFeature(part, 'lpattern', { seeds: [boss.id], dir: { kind: 'world', axis: 'x' }, count: 3, spacing: 30, count2: 2, dir2: { kind: 'world', axis: 'y' }, spacing2: 25 });
    return JSON.stringify(part);
  });
    ok(near(await vol(), 83000, 1e-6) && !(await results()), `a 3 x 2 linear pattern builds on the default kernel too: ${await vol()} (83000)`);
    quiet();
    return;
  }

  console.log('\n== phase 0: a box built exact on the Exact Solids add-on, no OpenCascade');
  ok(await pc(() => !!window.ccExactSolids), 'window.ccExactSolids is set (the add-on is on)');
  ok(await pc(() => !localStorage.getItem('partcraft.exactKernel')), 'the OpenCascade oracle is not switched on (partcraft.exactKernel is empty)');
  await openPart(boxBuild);
  const st = await pc(() => ({ krn: window.partcraft.regen.krn, vol: window.partcraft.regen.stats.volume, oc: !!window.partcraft.regen.exact }));
  ok(st.krn && st.krn.engine === 'nurbs' && st.krn.method === 'exact' && !st.krn.fallback && !st.oc, `built by the nurbs engine, exact, no fallback (krn ${JSON.stringify({ e: st.krn.engine, m: st.krn.method })})`);
  const c0 = await chip();
  ok(/Exact Solids/.test(c0.text) && c0.krn === 'nurbs', `the kernel chip reads "${c0.text}" (data-krn ${c0.krn})`);
  ok(near(st.vol, 120000, 1e-12), `box 100 x 60 x 20: volume ${st.vol}`);

  // ------------------------------------------------------------------ the body tools, from the menu, with their panels
  const edit = async (id, patch) => { await pc(([i, pt]) => { const f = window.partcraft.part.features.find((x) => x.id === i); Object.assign(f, pt); window.partcraft.rebuild(); }, [id, patch]); await built(); };
  const panelText = () => page.evaluate(() => document.querySelector('[data-props]')?.textContent || '');
  const fidOf = (type, nth = 0) => pc(([t, n]) => window.partcraft.part.features.filter((x) => x.type === t)[n]?.id, [type, nth]);
  console.log('\n== New body, Combine, Move body, Scale body, Remove body from More (Exact Solids)');
  await openPart(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Two');
    const a = S.newSketch(); S.addRect(a, [0, 0], [100, 50]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    const b = S.newSketch(); S.addRect(b, [60, 10], [140, 40]);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: b });
    P.addFeature(part, 'extrude', { sketch: s2.id, depth: 30, op: 'new' });
    return JSON.stringify(part);
  });
  let bs = await bodies();
  ok(bs.length === 2 && near(bs[0].volume, 100000) && near(bs[1].volume, 72000) && near(await vol(), 172000, 1e-12), `New body: two bodies ${bs.map((b) => b.id + ' ' + b.volume).join(', ')}, part volume ${await vol()}`);
  const listed = await pc(() => { window.partcraft.selectFeature(null); return null; }); await page.waitForTimeout(150);
  const rowsTxt = await page.evaluate(() => [...document.querySelectorAll('[data-body-list] li')].map((li) => (li.querySelector('input')?.value || '') + ' ' + li.textContent).join(' | '));
  ok(/Extrude1/.test(rowsTxt) && /Extrude2/.test(rowsTxt) && /100,?000/.test(rowsTxt), `the Part panel lists both bodies with their volumes (${rowsTxt.slice(0, 160)})`);
  await shot('krn-two-bodies');
  // Combine
  await menu('combine');
  if (await page.locator('[data-combine-apply]').count()) { await page.click('[data-combine-apply]'); await built(); }   // 0.16 MW.1152: Combine waits for Apply
  let f = await last();
  ok(f.type === 'combine' && f.target && f.tools.length === 1, `More › Combine: target ${f.target}, tools ${f.tools}`);
  ok(/Operation/.test(await panelText()) && /Tool bodies/.test(await panelText()), 'its panel has Operation, Target and Tool bodies');
  const cid = f.id;
  await edit(cid, { op: 'cut' });
  ok(near(await vol(), 76000, 1e-9) && (await bodies()).length === 1, `Combine cut: ${await vol()} (76000), one body ${await results()}`);
  await edit(cid, { op: 'join' });
  ok(near(await vol(), 148000, 1e-9), `Combine join: ${await vol()} (148000)`);
  await edit(cid, { op: 'intersect' });
  ok(near(await vol(), 24000, 1e-9), `Combine intersect: ${await vol()} (24000)`);
  await edit(cid, { op: 'cut', keep: true });
  bs = await bodies();
  ok(bs.length === 2 && near(bs[0].volume, 76000) && near(bs[1].volume, 72000), `Combine cut keeping the tool: ${bs.map((b) => b.volume)}`);
  await pc((id) => { const P = window.partcraft.P; P.deleteFeatures(window.partcraft.part, [id]); window.partcraft.rebuild(); }, cid); await built();
  // Move body: copy translated
  await menu('movebody');
  f = await last();
  ok(f.type === 'movebody' && f.bodies.length === 1 && /Move/.test(await panelText()), `More › Move body: ${f.bodies}`);
  await edit(f.id, { mode: 'translate', dx: 10, dy: -5, dz: 50, copy: true });
  bs = await bodies();
  const cpy = bs.find((b) => /@/.test(b.id));
  ok(bs.length === 3 && cpy && cpy.box.every((v, i) => near(v, [70, 5, 50, 150, 35, 80][i], 1e-6)) && near(await vol(), 100000 + 2 * 72000, 1e-9), `Move body, a copy by (10, -5, 50): ${bs.length} bodies, the copy ${cpy && cpy.id} at [${cpy && cpy.box.map((v) => +v.toFixed(6))}]`);
  await edit(f.id, { copy: false });
  bs = await bodies();
  ok(bs.length === 2 && bs.find((b) => b.id === f.bodies[0]).box.every((v, i) => near(v, [70, 5, 50, 150, 35, 80][i], 1e-6)), 'moved without a copy: the same body id, now at [70,150] x [5,35] x [50,80]');
  await edit(f.id, { mode: 'rotate', axis: { kind: 'fixed', o: [60, 0, 0], d: [0, 1, 0] }, angle: 90, copy: false });
  ok(near(bs.find((b) => b.id === f.bodies[0]).volume, (await bodies()).find((b) => b.id === f.bodies[0]).volume, 1e-9) && (await bodies()).find((b) => b.id === f.bodies[0]).box.every((v, i) => near(v, [60, 10, -80, 90, 40, 0][i], 1e-6)), 'rotate 90 degrees about the line x 60, z 0: [60,90] x [10,40] x [-80,0], volume unchanged');
  await pc((id) => { window.partcraft.P.deleteFeatures(window.partcraft.part, [id]); window.partcraft.rebuild(); }, f.id); await built();
  // Scale body
  await menu('scalebody');
  f = await last();
  await edit(f.id, { uniform: true, s: 2, point: { kind: 'fixed', p: [0, 0, 0] } });
  bs = await bodies();
  const sc = bs.find((b) => b.id === f.bodies[0]);
  ok(sc && near(sc.volume, 72000 * 8, 1e-9) && sc.box.every((v, i) => near(v, [120, 20, 0, 280, 80, 60][i], 1e-6)), `Scale body x2 about the origin: volume ${sc && sc.volume} (576000), box [${sc && sc.box.map((v) => +v.toFixed(6))}]`);
  await edit(f.id, { uniform: false, sx: 2, sy: 0.5, sz: 3, point: null });
  const sn = (await bodies()).find((b) => b.id === f.bodies[0]);
  ok(sn && near(sn.volume, 72000 * 3, 1e-9) && sn.box.every((v, i) => near(v, [20, 17.5, -30, 180, 32.5, 60][i], 1e-6)), `Scale body 2 x 0.5 x 3 about its centre (a box: exact): volume ${sn && sn.volume} (216000)`);
  await pc((id) => { window.partcraft.P.deleteFeatures(window.partcraft.part, [id]); window.partcraft.rebuild(); }, f.id); await built();
  // Remove body
  await menu('removebody');
  f = await last();
  ok(f.type === 'removebody' && f.bodies.length === 1 && /Bodies to remove/.test(await panelText()), `More › Remove body: ${f.bodies}`);
  bs = await bodies();
  ok(bs.length === 1 && near(await vol(), 100000, 1e-9) && !(await pc(() => window.partcraft.regen.faces.some((fc) => /^f4\./.test(fc.name)))), `Remove body: one body left (${bs[0]?.id}), ${await vol()} (100000), no face of the removed body in the part ${await results()}`);
  const verR = await pc(() => JSON.parse(window.partcraft.P.toJSON(window.partcraft.part)).version);
  ok(verR === 8, `a part with a Remove body saves as file version ${verR} (8)`);
  await page.click('[data-features-menu] > summary'); await page.click('[data-features-menu] > summary');
  await pc((id) => { window.partcraft.part.features.find((x) => x.id === id).suppressed = true; window.partcraft.rebuild(); }, f.id); await built();
  ok((await bodies()).length === 2, 'suppress the Remove body step: the body is back');
  await shot('krn-bodies-menu');

  console.log('\n== Split (exact kernel): the mid plane from More › Split');
  const items = await page.evaluate(() => [...document.querySelectorAll('[data-features-menu] [data-cmd]')].map((b) => b.dataset.cmd).join());
  ok(/combine,movebody,scalebody,pathpattern,split,removebody/.test(items), `More holds Split and Remove body after Path pattern (${items.match(/combine[a-z,]*/)?.[0]})`);
  const nb = await pc(() => [...document.querySelectorAll('[data-features-menu] [data-cmd]')].filter((b) => ['combine','movebody','scalebody','split','removebody'].includes(b.dataset.cmd)).map((b) => b.disabled || b.hasAttribute('data-not-built')));
  ok(nb.length === 5 && nb.every((x) => !x), 'with Exact Solids on, the five body tools are not marked "not built"');
  await openPart(boxBuild, null);
  ok(near(await vol(), 120000) && (await bodies()).length === 1, 'box 100 × 60 × 20: one body, 120000');
  const A = await fid('extrude'), MID = await fid('plane', 0), ANG = await fid('plane', 1);
  await pc((id) => window.partcraft.selectFeature(id), A);
  await menu('split');
  f = await last();
  ok(f.type === 'split' && f.keep === 'both', `More › Split makes a Split feature (${f.type}, keep ${f.keep})`);
  // pick the mid plane (Plane1 = f4) as the cutting plane in the panel
  await choose('Cutting plane', `ref:${MID}`);
  f = await last();
  bs = await bodies();
  ok(f.tool.kind === 'ref' && f.tool.feature === MID && bs.length === 2 && bs.every((b) => near(b.volume, 60000)) && near(sum(bs), 120000, 1e-12), `Cutting plane = the mid plane: two bodies ${bs.map((b) => b.id + ' ' + b.volume.toFixed(4)).join(', ')}, sum ${sum(bs).toFixed(6)} ${await results()}`);
  await pc(() => window.partcraft.selectFeature(null)); await page.waitForTimeout(150);   // nothing selected: the Part panel, with the list of bodies
  const listText = await page.evaluate(() => [...document.querySelectorAll('[data-body-list] li')].map((li) => (li.querySelector('input')?.value || '') + ' ' + li.textContent).join(' | '));
  ok(/positive side of Split1/.test(listText) && /negative side of Split1/.test(listText), `the Part panel lists both pieces by name (${listText.slice(0, 200)})`);
  await shot('split-mid-plane');
  const tris = await pc(() => window.partcraft.regen.mesh.triFace.length);
  ok(tris > 0, `closed: exact solids, ${bs.length} bodies, ${tris} triangles drawn`);

  console.log('\n== keep one side, an angled plane');
  await pc((id) => window.partcraft.selectFeature(id), await fid('split'));
  await choose('Keep', 'positive');
  bs = await bodies();
  ok(bs.length === 1 && near(bs[0].volume, 60000), `keep the positive side: one body, ${bs[0]?.volume}`);
  await choose('Keep', 'both');
  await choose('Cutting plane', `ref:${ANG}`);
  bs = await bodies();
  const vs = bs.map((b) => b.volume).sort((a, b) => a - b);
  ok(bs.length === 2 && near(vs[0], 48000, 1e-8) && near(vs[1], 72000, 1e-8) && near(sum(bs), 120000, 1e-12), `angled plane (45°, through (40, 30, 10)): ${vs.map((v) => v.toFixed(6)).join(' + ')} = 120000 (closed form 48000 + 72000) ${await results()}`);
  await choose('Keep', 'negative');
  bs = await bodies();
  ok(bs.length === 1 && (near(bs[0].volume, 48000, 1e-8) || near(bs[0].volume, 72000, 1e-8)), `angled plane, keep one side: one body ${bs[0]?.volume.toFixed(6)}`);
  await choose('Keep', 'both');

  console.log('\n== hide a piece, Undo / Redo, suppress, save and open again');
  await choose('Cutting plane', `ref:${MID}`);
  await pc(() => window.partcraft.selectFeature(null)); await page.waitForTimeout(150);
  const hideBtn = page.locator('[data-body-hide]').first();
  await hideBtn.click(); await built();
  const hid = await pc(() => window.partcraft.part.bodyInfo);
  ok(hid && Object.values(hid).some((e) => e.hidden === true), `Hide on one piece (view only): ${JSON.stringify(hid)}`);
  ok(near(await vol(), 120000, 1e-12), 'hidden but still counted: volume 120000');
  await page.click('[data-body-show-all]'); await built();
  // Undo / Redo of a change to the Split: keep the positive side only, undo (two bodies), redo (one body)
  const sid = await fid('split');
  await pc((id) => window.partcraft.selectFeature(id), sid);
  await choose('Keep', 'positive');
  const nk = (await bodies()).length;
  await pc(() => document.activeElement?.blur?.());
  await page.keyboard.press('Control+z'); await built();
  const nb1 = (await bodies()).length;
  await page.keyboard.press('Control+y'); await built();
  const nb2 = (await bodies()).length;
  ok(nk === 1 && nb1 === 2 && nb2 === 1, `Keep positive side = ${nk} body; Undo = ${nb1} bodies; Redo = ${nb2} body`);
  await pc(() => window.partcraft.selectFeature(window.partcraft.part.features.find((x) => x.type === 'split').id));
  await choose('Keep', 'both');
  const idSplit = await pc(() => window.partcraft.part.features.find((x) => x.type === 'split').id);
  await pc((id) => window.partcraft.selectFeature(id), idSplit);
  await pc((id) => { const p = window.partcraft.part; const ft = p.features.find((x) => x.id === id); ft.suppressed = true; window.partcraft.rebuild(); }, idSplit);
  await built();
  ok((await bodies()).length === 1 && near(await vol(), 120000), 'suppress the Split: one body again, 120000');
  await pc((id) => { const ft = window.partcraft.part.features.find((x) => x.id === id); delete ft.suppressed; window.partcraft.rebuild(); }, idSplit);
  await built();
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  const ver = JSON.parse(saved).version;
  await pc((t) => window.partcraft.openText(t, 'Split-saved.partcraft.json'), saved);
  await built();
  ok(ver === 8 && (await bodies()).length === 2, `saved (file version ${ver}) and opened again: ${(await bodies()).length} bodies`);

  console.log('\n== a flat face clicked in the view');
  await openPart(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('SplitFace');
    const a = S.newSketch(); S.addRect(a, [0, 0], [100, 60]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    const b = S.newSketch(); S.addRect(b, [200, 0], [220, 10]);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: b });
    P.addFeature(part, 'extrude', { sketch: s2.id, depth: 10, op: 'new' });
    return JSON.stringify(part);
  });
  await pc((id) => window.partcraft.selectFeature(id), await fid('extrude', 1));
  await menu('split');
  f = await last();
  await page.click('[data-props] [data-bslot="splitBody"]');
  await clickWorld([50, 30, 20]);   // the top of the box
  await page.click('[data-props] [data-bslot="splitTool"]');
  await clickWorld([210, 5, 10]);   // the top (end face) of the small block: z = 10
  await built();
  f = await last();
  bs = await bodies();
  const big = bs.filter((b) => b.box[3] < 150);
  console.log('    split feature: ' + JSON.stringify(f));
  ok(f.tool.kind === 'face' && big.length === 2 && big.every((b) => near(b.volume, 60000, 1e-8)), `body and the block's top face clicked: ${big.map((b) => b.id + ' ' + b.volume.toFixed(4)).join(', ')} and the block ${bs.find((b) => b.box[0] >= 199)?.volume} ${await results()}`);

  console.log('\n== a sketch as the cutter: a straight line, an S-curve, two lines (three pieces)');
  const skId = async () => pc(() => window.partcraft.part.features.filter((x) => x.type === 'sketch').at(-1).id);
  // the sketch must be a feature: add it (and the box) through the page's own API, then use More > Split
  const withSketch = async (draw) => {
    await openPart((d) => {
      const { P, S } = window.partcraft;
      const part = P.newPart('SplitSketch');
      const a = S.newSketch(); S.addRect(a, [0, 0], [100, 60]);
      const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
      P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
      const c = S.newSketch(); (0, eval)(d)(c, S);
      P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: c });
      return JSON.stringify(part);
    }, draw);
    await pc((id) => window.partcraft.selectFeature(id), await fid('extrude'));
    await menu('split');
    await choose('Cutting plane', `sketch:${await skId()}`);
    return bodies();
  };
  bs = await withSketch('(q, S) => { S.addLine(q, [50, -10], [50, 70]); }');
  ok(bs.length === 2 && bs.every((b) => near(b.volume, 60000)), `a sketched straight line: two bodies ${bs.map((b) => b.volume.toFixed(4)).join(' + ')} ${await results()}`);
  // a sketched curve, and two lines: not cut on Exact Solids (the contract has no sheet to cut with): the whole part falls back, saying so
  bs = await withSketch('(q, S) => { S.addSpline(q, [[50, -10], [30, 15], [70, 45], [50, 70]]); }');
  const fb = await pc(() => ({ krn: window.partcraft.regen.krn, chip: document.querySelector('.pc-chip[data-krn]')?.dataset.krn, status: document.querySelector('[data-status]').textContent, msg: window.partcraft.regen.results.get(window.partcraft.part.features.at(-1).id) }));
  ok(fb.krn && fb.krn.fallback && fb.krn.fallback.why === 'split_curve' && fb.chip === 'fallback' && /Split by several lines/.test(fb.status), `a sketched curve is not cut on Exact Solids: the part falls back and says so ("${fb.status.slice(0, 160)}")`);
  ok(fb.msg.status === 'skipped' && /Split by several lines/.test(fb.msg.message) && !/needs Exact Solids/.test(fb.msg.message) && near(await vol(), 120000, 1e-6), `the Split step is left out, in the add-on's words ("${(fb.msg.message || '').slice(0, 130)}"), the box is still built (120000)`);

  console.log('\n== export one piece alone');
  await openPart(boxBuild, src((part, P) => { P.addFeature(part, 'split', { body: part.features.find((x) => x.type === 'extrude').id, tool: { kind: 'ref', feature: part.features.find((x) => x.type === 'plane').id }, keep: 'both' }); }));
  await pc(() => window.partcraft.selectFeature(null)); await page.waitForTimeout(200);
  const exportSel = page.locator('[data-body-export]');
  ok((await exportSel.count()) === 2, `each piece has an Export menu (${await exportSel.count()})`);
  const grab = async (loc, fmt) => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), loc.selectOption(fmt)]); const fs = await import('node:fs'); const pth = await dl.path(); return { name: dl.suggestedFilename(), bytes: fs.readFileSync(pth) }; };
  const stlVol = (b) => { const dv = new DataView(b.buffer, b.byteOffset, b.byteLength); const n = dv.getUint32(80, true); let vol = 0; for (let t = 0; t < n; t++) { const o = 84 + t * 50 + 12; const v = [0, 1, 2].map((k) => [0, 1, 2].map((c) => dv.getFloat32(o + k * 12 + c * 4, true))); vol += (v[0][0] * (v[1][1] * v[2][2] - v[1][2] * v[2][1]) + v[0][1] * (v[1][2] * v[2][0] - v[1][0] * v[2][2]) + v[0][2] * (v[1][0] * v[2][1] - v[1][1] * v[2][0])) / 6; } return { n, vol }; };
  const g1 = await grab(exportSel.first(), 'stl');
  const sv = stlVol(g1.bytes);
  ok(near(sv.vol, 60000, 1e-5) && /\.stl$/.test(g1.name), `Export › STL on one piece: ${g1.name}, ${sv.n} triangles, volume read back ${sv.vol.toFixed(4)} (60000)`);
  await page.waitForTimeout(200);
  const g2 = await grab(page.locator('[data-body-export]').nth(1), 'step');
  const text = g2.bytes.toString('utf8');
  const nSolids = (text.match(/MANIFOLD_SOLID_BREP\(/g) || []).length;
  ok(nSolids === 1 && /ADVANCED_FACE\(/.test(text), `Export › STEP on the other piece (Exact Solids): ${g2.name}, ${nSolids} solid, ${(text.match(/ADVANCED_FACE\(/g) || []).length} faces`);
  const [dlw] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.evaluate(() => document.querySelector('[data-cmd="export-step"]').click())]);
  const whole = (await import('node:fs')).readFileSync(await dlw.path(), 'utf8');
  ok((whole.match(/MANIFOLD_SOLID_BREP\(/g) || []).length === 2, 'the part\'s own STEP export still holds both bodies (2 solids)');
  // hide one piece, export the other from the same menu
  await page.locator('[data-body-hide]').first().click(); await built();
  const g3 = await grab(page.locator('[data-body-export]').nth(1), '3mf');
  ok(g3.bytes.length > 100 && g3.bytes[0] === 0x50 && /\.3mf$/.test(g3.name), `Export › 3MF on the visible piece: ${g3.name}, ${g3.bytes.length} bytes`);
  await page.click('[data-body-show-all]'); await built();

  console.log('\n== a shelled box split: the cavity stays');
  await openPart(boxBuild, src((part, P) => {
    const top = { name: part.features.find((x) => x.type === 'extrude').id + '.end', at: [50, 30, 20] };
    P.addFeature(part, 'shell', { faces: [top], t: 2, outward: false });
  }));
  ok(near(await vol(), 120000 - 96 * 56 * 18, 1e-9), `shelled tray: ${await vol()} (23232)`);
  await pc((id) => window.partcraft.selectFeature(id), await pc(() => window.partcraft.part.features.at(-1).id));
  await menu('split');
  await choose('Cutting plane', `ref:${MID}`);
  bs = await bodies();
  ok(bs.length === 2 && bs.every((b) => near(b.volume, 11616, 1e-9)) && near(sum(bs), 23232, 1e-12), `split in two: ${bs.map((b) => b.volume.toFixed(4)).join(' + ')} = 23232 ${await results()}`);
  await shot('split-shelled');

  console.log('\n== a fillet on one piece, then a longer box: the same ids');
  await openPart(boxBuild, src((part, P) => { P.addFeature(part, 'split', { body: part.features.find((x) => x.type === 'extrude').id, tool: { kind: 'ref', feature: part.features.find((x) => x.type === 'plane').id }, keep: 'both' }); }));
  const ids0 = (await bodies()).map((b) => b.id).sort().join();
  const edge = await pc(() => {
    const r = window.partcraft.regen;
    const i = r.edges.findIndex((x) => x.type === 'line' && x.faces.length === 2 && x.faces.every((n) => /#1$/.test(n)) && Math.abs(x.a[1] - x.b[1]) < 1e-9 && Math.abs(x.a[2] - 20) < 1e-9 && Math.abs(x.b[2] - 20) < 1e-9 && Math.abs(x.len - 50) < 1e-9);
    return i < 0 ? null : window.partcraft.regen.edges[i].faces;
  });
  ok(!!edge, `an edge of piece 1 is there to round (${edge && edge.join(' | ')})`);
  await pc((faces) => {
    const { P } = window.partcraft; const r = window.partcraft.regen;
    const e = r.edges.find((x) => x.faces.join() === faces.join());
    const B = window.partcraft; void B;
    const ref = { faces: [...e.faces], at: e.at ? [...e.at] : undefined };
    P.addFeature(window.partcraft.part, 'fillet', { edges: [ref], r: 2 });
    window.partcraft.rebuild();
  }, edge);
  await built();
  bs = await bodies();
  const lost = (1 - Math.PI / 4) * 4 * 50;
  const p1 = bs.find((b) => /#1$/.test(b.id)), p2 = bs.find((b) => /#2$/.test(b.id));
  ok(p1 && p2 && near(p1.volume, 60000 - lost, 1e-8) && near(p2.volume, 60000, 1e-9), `fillet on piece 1 only: ${p1?.volume.toFixed(6)} and ${p2?.volume.toFixed(6)} ${await results()}`);
  await pc(() => {
    const part = window.partcraft.part;
    const sk = part.features.find((x) => x.type === 'sketch').sketch;
    sk.entities.filter((q) => q.type === 'point' && Math.abs(q.x - 100) < 1e-9).forEach((q) => { q.x = 140; });
    window.partcraft.rebuild();
  });
  await built();
  bs = await bodies();
  const lost2 = (1 - Math.PI / 4) * 4 * 90;
  ok((await bodies()).map((b) => b.id).sort().join() === ids0 && near(bs.find((b) => /#1$/.test(b.id)).volume, 108000 - lost2, 1e-8) && near(bs.find((b) => /#2$/.test(b.id)).volume, 60000, 1e-9), `box lengthened to 140: ids unchanged (${ids0}), the fillet stays on piece 1 (${bs.find((b) => /#1$/.test(b.id)).volume.toFixed(6)}) ${await results()}`);
  await shot('split-fillet-longer');

  console.log('\n== path pattern and rib from More (Exact Solids)');
  await openPart(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Path');
    const a = S.newSketch(); S.addRect(a, [45, -5], [55, 5]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
    const b = S.newSketch(); S.addArc(b, [0, 0], [50, 0], [0, 50]);
    P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: b });
    return JSON.stringify(part);
  });
  await pc(() => window.partcraft.selectFeature(null));
  await menu('pathpattern');
  f = await last();
  ok(f.type === 'pathpattern' && f.bodies.length === 1 && f.path.length === 1, `More › Path pattern takes the newest body and the newest sketch as the path (${JSON.stringify({ b: f.bodies, p: f.path })})`);
  bs = await bodies();
  const ctr = (b) => b.box.slice(0, 3).map((v, i) => (v + b.box[i + 3]) / 2);
  ok(bs.length === 4 && near(await vol(), 4000, 1e-9) && bs.every((b, i) => ctr(b).every((v, k) => near(v, [50 * Math.cos(i * Math.PI / 6), 50 * Math.sin(i * Math.PI / 6), 5][k], 1e-6))), `a path pattern of a body along a quarter arc: 4 bodies every 30 degrees, volume ${await vol()} ${await results()}`);
  ok(/Path/.test(await panelText()) && /Count/.test(await panelText()), 'its panel has Copy, Path, Count, Spacing');
  await shot('krn-path-pattern');
  await openPart(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Bracket');
    const poly = (sk, pts) => { let prev = null, first = null; for (let i = 0; i + 1 < pts.length; i++) { prev = S.addLine(sk, prev ? prev.p2 : pts[i], pts[i + 1]); if (!first) first = prev; } S.addLine(sk, prev.p2, first.p1); };
    const a = S.newSketch(); poly(a, [[0, 0], [100, 0], [100, 10], [10, 10], [10, 100], [0, 100]]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 40 });
    const pl = P.addFeature(part, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'front' }], d: 20 });
    const b = S.newSketch(); S.addLine(b, [10, 60], [60, 10]);
    P.addFeature(part, 'sketch', { plane: { kind: 'ref', feature: pl.id }, sketch: b });
    return JSON.stringify(part);
  });
  await pc(() => window.partcraft.selectFeature(window.partcraft.part.features.at(-1).id));
  await menu('rib');
  f = await last();
  ok(f.type === 'rib' && near(await vol(), 76000 + 1250 * 3, 1e-9), `More › Rib: a gusset in the L-bracket corner, default thickness 3: volume ${await vol()} (76000 + 50 x 50 / 2 x 3 = 79750) ${await results()}`);
  const kk = await pc(() => window.partcraft.regen.krn);
  ok(kk && kk.engine === 'nurbs' && kk.method === 'exact' && !kk.fallback, 'the rib is built by the nurbs engine, exact, no fallback');
  await shot('krn-rib');

  console.log('\n== two-direction linear pattern (Exact Solids)');
  await openPart(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Grid');
    const a = S.newSketch(); S.addRect(a, [0, 0], [200, 100]);
    const s0 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s0.id, depth: 4 });
    const b = S.newSketch(); S.addRect(b, [10, 10], [20, 20]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'fixed', o: [0, 0, 4], n: [0, 0, 1] }, sketch: b });
    const boss = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 5 });
    P.addFeature(part, 'lpattern', { seeds: [boss.id], dir: { kind: 'world', axis: 'x' }, count: 3, spacing: 30, count2: 2, dir2: { kind: 'world', axis: 'y' }, spacing2: 25 });
    return JSON.stringify(part);
  });
  ok(near(await vol(), 83000, 1e-9) && (await pc(() => !window.partcraft.regen.krn.fallback)), `a 3 x 2 grid of bosses on Exact Solids: volume ${await vol()} (83000) ${await results()}`);
  const fid2 = await fidOf('lpattern');
  await pc((id) => window.partcraft.selectFeature(id), fid2); await page.waitForTimeout(250);
  const ptxt = await panelText();
  ok(/Second direction: copies/.test(ptxt) && /Second direction: spacing/.test(ptxt) && /6 places in all/.test(ptxt), 'the panel has Second direction: copies, direction, spacing and the note "6 places in all"');
  const c2 = async (v) => { const inp = page.locator(`input[data-param-key="${fid2}.count2"]`); await inp.fill(String(v)); await inp.press('Enter'); await built(); await page.waitForTimeout(150); };
  await c2(3);
  ok(near(await vol(), 80000 + 9 * 500, 1e-9), `count 3 in the second direction typed in the panel: 3 x 3, volume ${await vol()} (84500)`);
  await c2(1);
  const f1 = await pc((id) => window.partcraft.part.features.find((x) => x.id === id), fid2);
  ok(near(await vol(), 81500, 1e-9) && f1.count2 === undefined && f1.dir2 === undefined, `1 = no second direction: back to one row (${await vol()}), no extra fields in the part`);
  await shot('krn-grid');

  console.log('\n== bounding body from More (Exact Solids)');
  await openPart(boxBuild);
  await pc(() => window.partcraft.selectFeature(null));
  await menu('envelope');
  f = await last();
  ok(f.type === 'envelope' && f.bodies.length === 0 && f.shape === 'box', `More › Bounding body: the whole part, a box (${f.type}, bodies ${f.bodies.length})`);
  const ptx = await panelText();
  ok(/Shape/.test(ptx) && /Margin \(mm\)/.test(ptx) && /Different margin on each side/.test(ptx), 'its panel has Bodies, Shape, Margin and "Different margin on each side"');
  await edit(f.id, { margin: 5 });
  bs = await bodies();
  const eb = bs.find((b) => b.id === f.id);
  ok(bs.length === 2 && eb && near(eb.volume, 231000, 1e-12) && eb.box.every((v, i) => near(v, [-5, -5, -5, 105, 65, 25][i], 1e-9)), `box 100 x 60 x 20 + margin 5: a new body of ${eb && eb.volume} = 110 x 70 x 30 (231000), the part body stays ${bs[0].volume}`);
  await edit(f.id, { shape: 'cylinder', axis: 'z', margin: 0 });
  const cb = (await bodies()).find((b) => b.id === f.id);
  ok(cb && near(cb.volume, 68000 * Math.PI, 1e-12), `cylinder about Z, margin 0: ${cb && cb.volume.toFixed(6)} = 68000 pi (${(68000 * Math.PI).toFixed(6)})`);
  await edit(f.id, { shape: 'box', margin: 5, sides: [1, 2, 3, 4, 5, 6] });
  ok(near((await bodies()).find((b) => b.id === f.id).volume, 103 * 67 * 31, 1e-12), 'a margin per side: 103 x 67 x 31');
  await pc(() => { const sk = window.partcraft.part.features.find((x) => x.type === 'sketch').sketch; sk.entities.filter((q) => q.type === 'point' && Math.abs(q.x - 100) < 1e-9).forEach((q) => { q.x = 140; }); window.partcraft.rebuild(); }); await built();
  ok(near((await bodies()).find((b) => b.id === f.id).volume, 143 * 67 * 31, 1e-12), 'the box lengthened to 140: the bounding body follows (143 x 67 x 31)');
  await shot('krn-envelope');

  console.log('\n== cells from planes from More (Exact Solids)');
  await openPart(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Cells');
    const a = S.newSketch(); S.addRect(a, [0, 0], [100, 60]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    P.addFeature(part, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'right' }], d: 50 });
    P.addFeature(part, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'top' }], d: 30 });
    return JSON.stringify(part);
  });
  await pc(() => window.partcraft.selectFeature(null));
  await menu('cells');
  f = await last();
  ok(f.type === 'cells' && f.planes.length === 2 && f.planes.every((p2) => p2.kind === 'ref'), `More › Cells takes the last two reference planes (${JSON.stringify(f.planes.map((p2) => p2.feature))})`);
  const ctxt = await panelText();
  ok(/Planes \(2\)/.test(ctxt) && /Plane 1/.test(ctxt) && /Pick in the view/.test(ctxt), 'its panel lists Plane 1, Plane 2 and has Add a plane and Pick in the view');
  bs = await bodies();
  ok(bs.length === 4 && bs.every((b) => near(b.volume, 30000, 1e-12)) && near(sum(bs), 120000, 1e-12), `a box 100 x 60 x 20 cut by the two mid planes: four cells of 30000 (${bs.map((b) => b.id).join(', ')}) ${await results()}`);
  await pc(() => window.partcraft.selectFeature(null)); await page.waitForTimeout(200);
  const lbl = await page.evaluate(() => [...document.querySelectorAll('[data-body-list] input')].map((i) => i.value).join(' | '));
  ok(/Extrude1, cell 1 of Cells1/.test(lbl) && /cell 4 of Cells1/.test(lbl), `the cells are listed as "${lbl.slice(0, 90)}"`);
  await pc((id) => window.partcraft.selectFeature(id), f.id); await page.waitForTimeout(200);
  await page.locator('[data-cells-add]').selectOption('base:front'); await built();
  bs = await bodies();
  ok(bs.length === 8 && bs.every((b) => near(b.volume, 15000, 1e-12)) || bs.length === 4, `a third plane added in the panel (the Front plane at z 0 only touches the box): ${bs.length} bodies`);
  await shot('krn-cells');

  console.log('\n== web from More (Exact Solids)');
  await openPart(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Tray');
    const a = S.newSketch(); S.addRect(a, [0, 0], [100, 60]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    const ex = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    P.addFeature(part, 'shell', { faces: [{ name: ex.id + '.end', at: [50, 30, 20] }], t: 2 });
    const b = S.newSketch(); S.addLine(b, [50, -10], [50, 70]);
    P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: b });
    return JSON.stringify(part);
  });
  ok(near(await vol(), 23232, 1e-9), `a tray (a box shelled 2 mm, open at the top): ${await vol()}`);
  await pc(() => window.partcraft.selectFeature(window.partcraft.part.features.at(-1).id));
  await menu('web');
  f = await last();
  ok(f.type === 'web' && f.sketch && f.join === true && f.side === 'mid', `More › Web takes the selected sketch (${f.type}, ${f.t} mm, ${f.side}, join ${f.join})`);
  ok(near(await vol(), 23232 + 3 * 56 * 18, 1e-8), `one line across the tray, 3 mm centered: a wall 3 x 56 x 18 joins it: ${await vol()} (26256) ${await results()}`);
  const wtx = await panelText();
  ok(/Thickness \(mm\)/.test(wtx) && /Centered on the curve/.test(wtx) && /Join to the body/.test(wtx), 'its panel has Sketch, Thickness, side and Join to the body');
  await edit(f.id, { t: 4, side: 'both' });
  ok(near(await vol(), 23232 + 8 * 56 * 18, 1e-8), `4 mm on both sides: ${await vol()} (31296)`);
  await edit(f.id, { join: false, side: 'mid' });
  bs = await bodies();
  ok(bs.length === 2 && near(bs[1].volume, 4 * 56 * 18, 1e-8), `not joined: a body of its own, ${bs[1] && bs[1].volume}`);
  await shot('krn-web');

  console.log('\n== leave hidden bodies out of the exports (off by default)');
  await openPart(boxBuild, src((part, P) => { P.addFeature(part, 'split', { body: part.features.find((x) => x.type === 'extrude').id, tool: { kind: 'ref', feature: part.features.find((x) => x.type === 'plane').id }, keep: 'both' }); }));
  await pc(() => window.partcraft.selectFeature(null)); await page.waitForTimeout(200);
  await page.locator('[data-body-hide]').first().click(); await built();
  const wholeStl = async () => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.evaluate(() => document.querySelector('[data-cmd="export-stl"]').click())]); const fs = await import('node:fs'); return { name: dl.suggestedFilename(), bytes: fs.readFileSync(await dl.path()), said: await h.statusText() }; };
  let w = await wholeStl();
  ok(near(stlVol(w.bytes).vol, 120000, 1e-5), `the option off (default): the part's STL holds both bodies, one hidden: volume read back ${stlVol(w.bytes).vol.toFixed(4)} (120000)`);
  const note = await page.evaluate(() => [...document.querySelectorAll('.pc-note')].map((n) => n.textContent).find((x) => /Leave|Off \(the default\)/.test(x)) || '');
  ok(/STL, 3MF and STEP write every body/.test(note), `the Part panel says what the option changes: "${note.slice(0, 150)}"`);
  await page.locator('label', { hasText: 'Leave hidden bodies out of exports' }).locator('input').check(); await built();
  const flag = await pc(() => window.partcraft.part.exportVisibleOnly);
  ok(flag === true && (await pc(() => JSON.parse(window.partcraft.P.toJSON(window.partcraft.part)).version)) === 8, `ticked: part.exportVisibleOnly = ${flag}, file version 8`);
  w = await wholeStl();
  ok(near(stlVol(w.bytes).vol, 60000, 1e-5) && /Hidden bodies left out: 1/.test(w.said), `the option on: the STL holds the visible piece only, ${stlVol(w.bytes).vol.toFixed(4)} (60000); the status line says "${w.said.slice(0, 120)}"`);
  const [dlS] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.evaluate(() => document.querySelector('[data-cmd="export-step"]').click())]);
  const stepTxt = (await import('node:fs')).readFileSync(await dlS.path(), 'utf8');
  ok((stepTxt.match(/MANIFOLD_SOLID_BREP\(/g) || []).length === 1, `the part's STEP leaves the hidden body out: ${(stepTxt.match(/MANIFOLD_SOLID_BREP\(/g) || []).length} solid`);
  ok(near(await vol(), 120000, 1e-12) && (await bodies()).length === 2, 'the volume and the body list do not change (120000, two bodies)');
  await page.locator('label', { hasText: 'Leave hidden bodies out of exports' }).locator('input').uncheck(); await built();
  ok((await pc(() => window.partcraft.part.exportVisibleOnly)) === undefined, 'unticked: the part is as it was (no flag)');
  console.log('\n== Split into equal pieces with pegs and dowels (MW.640)');
  {
    const num = async (label, v) => { const inp = control(label); await inp.fill(String(v)); await inp.press('Enter'); await built(); await page.waitForTimeout(150); };
    const stlV = (b) => { const dv = new DataView(b.buffer, b.byteOffset, b.byteLength); const n = dv.getUint32(80, true); let vol = 0; for (let t = 0; t < n; t++) { const o = 84 + t * 50 + 12; const v = [0, 1, 2].map((k) => [0, 1, 2].map((c) => dv.getFloat32(o + k * 12 + c * 4, true))); vol += (v[0][0] * (v[1][1] * v[2][2] - v[1][2] * v[2][1]) + v[0][1] * (v[1][2] * v[2][0] - v[1][0] * v[2][2]) + v[0][2] * (v[1][0] * v[2][1] - v[1][1] * v[2][0])) / 6; } return vol; };
    await openPart(() => {
      const { P, S } = window.partcraft;
      const part = P.newPart('Beam');
      const a = S.newSketch(); S.addRect(a, [0, 0], [300, 40]);
      const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
      P.addFeature(part, 'extrude', { sketch: s1.id, depth: 40 });
      return JSON.stringify(part);
    });
    ok(near(await vol(), 480000) && (await bodies()).length === 1, 'box 300 x 40 x 40: one body, 480000');
    await pc((id) => window.partcraft.selectFeature(id), await fid('extrude'));
    await menu('split');
    await choose('Cutting plane', 'base:right');
    await num('Pieces', 3);
    let bs = await bodies();
    ok(bs.length === 3 && bs.every((b) => near(b.volume, 160000, 1e-8)) && near(await vol(), 480000, 1e-8), `Right plane, Pieces 3: ${bs.map((b) => b.id + ' ' + b.volume.toFixed(2)).join('; ')}; total ${await vol()}`);
    ok(bs.every((b) => near(b.box[3] - b.box[0], 100, 1e-8)), 'each piece is 100 mm along X');
    const hasKeep = await page.locator('[data-props] label', { hasText: /^Keep$/ }).count();
    ok(hasKeep === 0, 'Keep is hidden when Pieces is more than 1');
    await pc(() => window.partcraft.selectFeature(null)); await page.waitForTimeout(150);
    const list = await page.evaluate(() => [...document.querySelectorAll('[data-body-list] li')].map((li) => (li.querySelector('input')?.value || '')).join(' | '));
    ok(/piece 1 of Split1/.test(list) && /piece 3 of Split1/.test(list), `the body list names the pieces: ${list.slice(0, 160)}`);
    await shot('split-pieces-3');
    await pc((id) => window.partcraft.selectFeature(id), await fid('split'));
    await page.waitForTimeout(150);
    await choose('Connector', 'peg');
    bs = await bodies();
    const pegV = Math.PI * 2.5 * 2.5 * 6, holeV = Math.PI * 2.7 * 2.7 * 6.2;
    const v1 = bs.find((b) => /#1$/.test(b.id)).volume, v2 = bs.find((b) => /#2$/.test(b.id)).volume, v3 = bs.find((b) => /#3$/.test(b.id)).volume;
    ok(near(v1, 160000 - 2 * holeV, 1e-6) && near(v2, 160000 + 2 * pegV - 2 * holeV, 1e-6) && near(v3, 160000 + 2 * pegV, 1e-6), `Peg, 2 per face: piece volumes ${v1.toFixed(3)}, ${v2.toFixed(3)}, ${v3.toFixed(3)} (holes d 5.4 x 6.2 deep, pegs d 5 x 6) ${await results()}`);
    await shot('split-pieces-pegs');
    await pc(() => window.partcraft.selectFeature(null)); await page.waitForTimeout(200);
    const sel = page.locator('[data-body-export]');
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), sel.nth(1).selectOption('stl')]);
    const stl2 = stlV((await import('node:fs')).readFileSync(await dl.path()));
    ok(near(stl2, v2, 1e-4), `Export › STL of Piece 2 alone carries its pegs and holes: ${stl2.toFixed(3)} (${v2.toFixed(3)})`);
    await pc((id) => window.partcraft.selectFeature(id), await fid('split')); await page.waitForTimeout(150);
    await choose('Connector', 'dowel');
    bs = await bodies();
    ok(bs.length === 3 + 4 && bs.filter((b) => /:\d$/.test(b.id)).length === 4, `Dowel: ${bs.length} bodies, four dowels (${bs.map((b) => b.id).join(', ')})`);
    await pc(() => window.partcraft.selectFeature(null)); await page.waitForTimeout(200);
    const list2 = await page.evaluate(() => [...document.querySelectorAll('[data-body-list] li')].map((li) => (li.querySelector('input')?.value || '')).join(' | '));
    ok(/Dowel 1/.test(list2) && /Dowel 4/.test(list2), `the body list holds the dowels: ${list2.slice(0, 200)}`);
    // the bar: faces too small, said by name, pieces built
    await openPart(() => {
      const { P, S } = window.partcraft;
      const part = P.newPart('Bar');
      const a = S.newSketch(); S.addRect(a, [0, 0], [20, 20]);
      const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
      const ex = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 300 });
      P.addFeature(part, 'split', { body: null, tool: { kind: 'base', name: 'front' }, keep: 'both', pieces: 10, connector: 'peg', connD: 8, connL: 6, clearance: 0.2, perFace: 2, wall: 2 });
      return JSON.stringify(part);
    });
    bs = await bodies();
    const warn = await pc(() => { const f = window.partcraft.part.features.at(-1); const r = window.partcraft.regen.results.get(f.id); return r.warning || r.message || ''; });
    ok(bs.length === 10 && near(await vol(), 120000, 1e-6) && /piece 1 of Split1/.test(warn), `20 x 20 x 300 bar, 10 pieces, Peg 8: ten bodies, faces named: ${warn.slice(0, 140)}`);
    await shot('split-bar-refused');
    // save and reopen
    const txt = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
    ok(JSON.parse(txt).version >= 56, `saved file version ${JSON.parse(txt).version} (56 or later)`);
    await pc((t) => window.partcraft.openText(t, 'Bar.partcraft.json'), txt); await built();
    ok((await bodies()).length === 10 && near(await vol(), 120000, 1e-6), 'reopened: the same ten pieces');
  }
  quiet();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness({ ...cliArgs(), exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
