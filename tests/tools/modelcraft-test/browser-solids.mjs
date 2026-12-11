#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-solids.mjs — 0.9 DC.54 (session nurbs-09) in ModelCraft's real page, headless Chromium at /lab/modelcraft (rule 49): the Surfaces
 * panel's Solids group — Box solid and Cylinder solid from typed sizes (mm), Subtract picked by one of the box's faces (what a click in the
 * view hands the session: display.pick → { id }) and from the Solids list (ModelCraft's own manifold-3d, loaded on the first Boolean), the measured result line, the panel's Undo; "Add to the model"
 * makes the solid one closed group of the model (ModelCraft's own solid check agrees, one model undo step); STEP and IGES out carry the
 * result's trimmed faces; the patch set keeps the solid in the file data. No console errors.
 * 0.14 MW.229: the Solids menu's Trim, Split and Outer shell on groups, clicked in the view (--tools-only runs just that part).
 *   node tools/modelcraft-test/browser-solids.mjs [--out <dir>]      (root; as browser-trim.mjs)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/solids')));
fs.mkdirSync(OUT, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };

const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function signedInContext(opts) {
  // a minted staff session (as tools/problems-test/*): sign-in by password races other sessions' test runs on the shared test admin
  const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session'], { encoding: 'utf8' }));
  const c = await browser.newContext(opts);
  await c.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  return c;
}

const modUrl = (page, re) => page.evaluate((src) => { const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports; return Object.entries(map).find(([k]) => new RegExp(src).test(k))?.[1] || null; }, re.source);
const problems = [];

// ---- 0.14 MW.229: Trim, Split and Outer shell (the Solids menu of the Organize group) ----
async function solidTools(ctx) {
  const fresh = async (eye, target) => {
    const pg = await ctx.newPage();
    pg.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|status of 429/i.test(m.text())) problems.push('console: ' + m.text()); });
    pg.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
    await pg.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'load' });
    await pg.waitForFunction(() => window.modelcraft?.model, null, { timeout: 60000 });
    await pg.selectOption('[data-units]', 'm');
    await pg.evaluate(([e, t]) => { const c = window.modelcraft.cam; c.eye = e; c.target = t; window.modelcraft.view.invalidate(); }, [eye, target]);
    await pg.locator('[data-over]').focus();
    await pg.waitForTimeout(300);
    return pg;
  };
  const xy = (pg, p) => pg.evaluate((pp) => { const s = window.modelcraft.cam.project(pp); const r = document.querySelector('[data-over]').getBoundingClientRect(); return [r.left + s[0], r.top + s[1]]; }, p);
  const click = async (pg, p, mod) => { const [x, y] = await xy(pg, p); await pg.mouse.move(x, y, { steps: 4 }); if (mod) await pg.keyboard.down(mod); await pg.mouse.click(x, y); if (mod) await pg.keyboard.up(mod); await pg.waitForTimeout(500); };
  const menu = async (pg, act) => { await pg.click('[data-solid-menu] summary'); await pg.click(`[data-solid-menu] [data-act="${act}"]`); await pg.waitForTimeout(150); };
  const msg = (pg) => pg.textContent('[data-msg]');
  const body = (pg) => pg.evaluate(() => document.body.innerText);
  const settled = (pg, re) => pg.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-msg]').textContent), re.source, { timeout: 30000 }).catch(() => {});
  /** Boxes as named groups: [name, [x, y, z], [w, d, h], hollow?] */
  const boxes = async (pg, list) => {
    const url = await modUrl(pg, /\/modelcraft\/dev\/model\.js/);
    await pg.evaluate(async ([u, items]) => {
      const M = await import(u), mc = window.modelcraft;
      for (const [name, o, size, hollow] of items) mc.model.change('box', (m) => {
        const def = m.root, hadF = new Set(def.faces.keys()), hadE = new Set(def.edges.keys());
        for (const [p, [w, d, h]] of [[o, size], ...(hollow ? [hollow] : [])]) {
          const had = new Set(def.faces.keys());
          M.addPolygon(def, [[p[0], p[1], p[2]], [p[0] + w, p[1], p[2]], [p[0] + w, p[1] + d, p[2]], [p[0], p[1] + d, p[2]]], [0, 0, 1]);
          M.pushPull(def, [...def.faces.keys()].find((id) => !had.has(id)), h);
        }
        const iid = m.makeGroup(def, [...[...def.faces.keys()].filter((i) => !hadF.has(i)).map((id) => ({ t: 'f', id })), ...[...def.edges.keys()].filter((i) => !hadE.has(i)).map((id) => ({ t: 'e', id }))], 'group');
        m.def(def.insts.get(iid).def).name = name;
      });
      mc.view.invalidate(); mc.host.setSel([]);
    }, [url, list]);
    await pg.waitForTimeout(300);
  };
  const groups = async (pg) => {
    const url = await modUrl(pg, /\/modelcraft\/dev\/model\.js/);
    return pg.evaluate(async (u) => { const M = await import(u), m = window.modelcraft.model; return [...m.root.insts].map(([id, i]) => { const d = m.def(i.def), n = M.solidInfo(d); return { id, name: d.name, volume: Math.abs(n.volume ?? 0), closed: n.closed, faces: n.faces, z: i.m[14] }; }); }, url);
  };

  console.log('== MW.229 Trim: a tenon pushed into a board');
  let pg = await fresh([3.4, -2.6, 2.2], [1, 0.5, 0.2]);
  await boxes(pg, [['Board', [0, 0, 0], [2, 1, 0.2]], ['Tenon', [0.8, 0.3, 0.1], [0.4, 0.4, 0.6]]]);
  const items = await pg.$$eval('[data-solid-menu] [data-act^="solid-"]', (b) => b.map((x) => x.textContent.trim() + (x.disabled ? ' (off)' : '')));
  ok(['Trim', 'Split', 'Outer shell (off)'].every((n) => items.includes(n)), 'the Solids menu has Trim, Split and Outer shell (Outer shell off with nothing selected): ' + items.join(', '));
  await menu(pg, 'solid-trim');
  ok(/Trim: click the solid that cuts/.test(await body(pg)), 'the status line asks for the solid that cuts');
  await click(pg, [1.0, 0.3, 0.55]);
  ok(/Click the solid to cut/.test(await body(pg)), '…then for the solid to cut');
  await click(pg, [0.3, 0, 0.1]);
  await settled(pg, /Trimmed/);
  let g = await groups(pg);
  const board = g.find((x) => x.name === 'Board'), tenon = g.find((x) => x.name === 'Tenon');
  ok(g.length === 2 && board && tenon && Math.abs(board.volume - (0.4 - 0.4 * 0.4 * 0.1)) < 1e-6 && Math.abs(tenon.volume - 0.096) < 1e-9, `Trim: ${await msg(pg)} Board ${board?.volume} m³, Tenon ${tenon?.volume} m³`);
  // move the tenon away with the Move tool and look into the mortise
  await pg.keyboard.press('Escape');
  await click(pg, [1.0, 0.3, 0.55]);
  await pg.keyboard.press('m'); await click(pg, [0.8, 0.3, 0.7]);
  { const [x, y] = await xy(pg, [0.8, 0.3, 1.2]); await pg.mouse.move(x, y, { steps: 6 }); await pg.keyboard.press('ArrowUp'); await pg.mouse.move(x, y - 3, { steps: 2 }); await pg.keyboard.type('1'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(400); }
  g = await groups(pg);
  const lifted = g.find((x) => x.name === 'Tenon');
  ok(lifted && Math.abs(lifted.z - tenon.z - 1) < 1e-6, `Move lifts the tenon 1 m (${(lifted?.z - tenon.z).toFixed(3)})`);
  await pg.keyboard.press('Escape'); await pg.keyboard.press('Space');
  await pg.screenshot({ path: path.join(OUT, '2-mortise.png') });
  await pg.keyboard.press('Control+z'); await pg.keyboard.press('Control+z'); await pg.waitForTimeout(300);
  g = await groups(pg);
  ok(g.length === 2 && Math.abs(g.find((x) => x.name === 'Board')?.volume - 0.4) < 1e-9, 'Undo (the move, then one for the Trim) gives the whole board back: ' + g.map((x) => x.name + ' ' + x.volume).join(', '));
  await pg.close();

  console.log('== MW.229 Split');
  pg = await fresh([8, -9, 8], [1.5, 1.5, 1.5]);
  await boxes(pg, [['A', [0, 0, 0], [2, 2, 2]], ['B', [1, 1, 1], [2, 2, 2]]]);
  await click(pg, [0.3, 0, 0.5]);
  await click(pg, [2.7, 1, 2.5], 'Control');
  await menu(pg, 'solid-split');
  await settled(pg, /Split\./);
  g = await groups(pg);
  ok(g.length === 3 && g.every((x) => x.closed) && Math.abs(g.reduce((n, x) => n + x.volume, 0) - 15) < 1e-6, `Split: ${await msg(pg)} ${g.map((x) => x.name + ' = ' + x.volume).join(', ')}`);
  const shown = [];
  for (const x of g) {
    await pg.evaluate((id) => window.modelcraft.host.setSel([{ t: 'i', id }]), x.id);
    await pg.waitForTimeout(400);
    shown.push(((await body(pg)).match(/Volume[^\n]*\n?[^\n]*/) || ['none'])[0].replace(/\s+/g, ' '));
  }
  ok(shown.length === 3 && /7/.test(shown[0]) && /7/.test(shown[1]) && /1/.test(shown[2]), 'Entity info shows each volume: ' + shown.join(' | '));
  await pg.screenshot({ path: path.join(OUT, '3-split.png') });
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(300);
  ok((await groups(pg)).length === 2, 'one Undo gives the two boxes back');
  // click one, then the other
  await pg.evaluate(() => window.modelcraft.host.setSel([]));
  await menu(pg, 'solid-split');
  ok(/Split: click the first solid/.test(await body(pg)), 'Split with nothing selected asks for the first solid');
  await click(pg, [0.3, 0, 0.5]);
  await click(pg, [2.7, 1, 2.5]);
  await settled(pg, /Split\./);
  ok((await groups(pg)).length === 3, 'Split by two clicks: ' + await msg(pg));
  // Subtract shares the two-click picking: it still takes the first away from the second
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(300);
  await pg.evaluate(() => window.modelcraft.host.setSel([]));
  await menu(pg, 'solid-subtract');
  await click(pg, [2.7, 1, 2.5]);
  await click(pg, [0.3, 0, 0.5]);
  await settled(pg, /Subtracted/);
  g = await groups(pg);
  ok(g.length === 1 && Math.abs(g[0].volume - 7) < 1e-6, 'Subtract by two clicks as before: ' + await msg(pg));
  await pg.close();

  console.log('== MW.229 Outer shell');
  pg = await fresh([11, -11, 8], [2.5, 1, 1]);
  await boxes(pg, [['Case', [0, 0, 0], [2, 2, 2], [[0.5, 0.5, 0.5], [1, 1, 1]]], ['C2', [1.5, 0, 0], [2, 2, 2]], ['C3', [3, 0, 0], [2, 2, 2]]]);
  await pg.keyboard.press('Control+a');
  await menu(pg, 'solid-shell');
  await settled(pg, /Outer shell/);
  g = await groups(pg);
  ok(g.length === 1 && g[0].closed && Math.abs(g[0].volume - 20) < 1e-6 && g[0].faces === 6 && g[0].name === 'Case', `Outer shell: ${await msg(pg)} one group "${g[0]?.name}", ${g[0]?.volume} m³, ${g[0]?.faces} faces`);
  await pg.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([]); mc.model.change('cut', (m) => m.addSection([1, 1, 1], [0, -1, 0])); mc.view.invalidate(); });
  // look straight at the cut, with the floating cards out of the way: one filled outline, no ring round a hollow
  await pg.evaluate(() => { const mc = window.modelcraft; mc.cam.eye = [2.5, -12, 1.4]; mc.cam.target = [2.5, 1, 1]; mc.view.invalidate(); });
  const card = pg.locator('button[aria-label="Close"]:visible:not([data-act])');
  for (let i = (await card.count()) - 1; i >= 0; i--) await card.nth(i).click({ timeout: 1000 }).catch(() => {});
  await pg.waitForTimeout(600);
  await pg.screenshot({ path: path.join(OUT, '4-shell-section.png') });
  await pg.close();

  console.log('== MW.229 Trim with a group that is not closed');
  pg = await fresh([6, -7, 5], [1.5, 0.5, 0.3]);
  await boxes(pg, [['Block', [0, 0, 0], [1, 1, 1]]]);
  const url = await modUrl(pg, /\/modelcraft\/dev\/model\.js/);
  await pg.evaluate(async (u) => { const M = await import(u), mc = window.modelcraft; mc.model.change('sheet', (m) => { M.addPolygon(m.root, [[2, 0, 0], [3, 0, 0], [3, 1, 0], [2, 1, 0]], [0, 0, 1]); const id = m.makeGroup(m.root, [...[...m.root.faces.keys()].map((i) => ({ t: 'f', id: i })), ...[...m.root.edges.keys()].map((i) => ({ t: 'e', id: i }))], 'group'); m.def(m.root.insts.get(id).def).name = 'Open sheet'; }); mc.view.invalidate(); }, url);
  await pg.waitForTimeout(300);
  const before = await groups(pg), steps = await pg.evaluate(() => window.modelcraft.model.undoStack.length);
  await menu(pg, 'solid-trim');
  await click(pg, [2.5, 0.5, 0]);
  await click(pg, [0.5, 0, 0.5]);
  await settled(pg, /not a solid/);
  const after = await groups(pg);
  ok(/^Open sheet is not a solid/.test(await msg(pg)) && JSON.stringify(after) === JSON.stringify(before) && steps === await pg.evaluate(() => window.modelcraft.model.undoStack.length), 'the message names it and nothing changes: ' + await msg(pg));
  await pg.keyboard.press('Control+k');
  await pg.waitForTimeout(300);
  await pg.keyboard.type('outer shell');
  await pg.waitForTimeout(400);
  ok(/Outer shell/.test(await pg.evaluate(() => [...document.querySelectorAll('[role="option"], [role="dialog"] li')].map((e) => e.textContent).join(' | '))), 'the command search finds Outer shell');
  await pg.close();
}

try {
  const ctx = await signedInContext({ viewport: { width: 1600, height: 1000 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block', acceptDownloads: true });
  await solidTools(ctx);
  if (process.argv.includes('--tools-only')) throw 'done';   // i18n-ignore
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|status of 429/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.addInitScript(() => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; });
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model, null, { timeout: 60000 });
  if (await page.evaluate(() => document.querySelector('[data-nurbs]').classList.contains('af-collapsed'))) await page.click('#mc-nurbs-h');   // the right panel folds its sections (0.9; nurbs-s3-09)
  await page.evaluate(() => document.querySelector('[data-nurbs-open]').scrollIntoView());
  await page.click('[data-nurbs-open]');
  await page.waitForSelector('[data-nurbs-panel]');
  const S = () => page.evaluate(() => { const s = window.modelcraft.surfaces.session; return { solids: (s.doc.solids || []).map((b) => ({ id: b.id, n: b.faces.length })), trims: s.doc.items.filter((i) => i.trim).length }; });
  const opt = async (name, v) => { await page.fill(`[data-nurbs-opt="${name}"]`, v); await page.dispatchEvent(`[data-nurbs-opt="${name}"]`, 'change'); };
  const note = () => page.evaluate(() => [...document.querySelectorAll('[data-nurbs-panel] .nui-note[aria-live]')].map((e) => e.textContent).join(' '));

  console.log('== the Solids group');
  const names = await page.$$eval('[data-nurbs-start^="solid."]', (b) => b.map((x) => x.dataset.nurbsStart));
  ok(names.length === 10, 'the panel has the Solids group: ' + names.join(', '));   // 10 since 0.9 SU.747c (nurbs-s3-09): + Fillet between faces, Fillet several edges, Thicken into a solid
  await page.click('[data-nurbs-start="solid.box"]');
  await opt('size', '1000, 600, 400');
  await page.click('[data-nurbs-run]');
  await page.waitForSelector('[data-nurbs-solid="b1"]');
  ok(/Volume 240000000 mm³/.test(await note()), 'Box solid (1 m × 0.6 m × 0.4 m): made, volume measured — ' + (await note()).slice(0, 110));
  await page.click('[data-nurbs-start="solid.cylinder"]');
  await opt('base', '500, 300, -100'); await opt('radius', '150'); await opt('height', '600');
  await page.click('[data-nurbs-run]');
  await page.waitForSelector('[data-nurbs-solid="b2"]');
  const meshes = await page.evaluate(() => [...window.modelcraft.surfaces.display.cache.values()].filter((c) => c.obj.isMesh).length);
  ok(meshes === 9, 'the nine faces are drawn (box 6, cylinder 3): ' + meshes);

  console.log('== Subtract: the box picked by one of its faces, the cylinder from the list');
  await page.click('[data-nurbs-start="solid.subtract"]');
  ok((await page.getAttribute('[data-nurbs-need]', 'data-nurbs-need')) === 'solid', 'Subtract asks for a solid');
  const picked = await page.evaluate(() => window.modelcraft.surfaces.session.pick({ id: 's2' }));   // what a click on face s2 hands the session (display.pick → { id })
  ok(picked && (await page.evaluate(() => window.modelcraft.surfaces.session.picks[0]?.id)) === 'b1', 'a face of the box picks the box');
  await page.evaluate(() => window.modelcraft.surfaces.refresh());
  await page.click('[data-nurbs-pick="b2"]');
  await page.click('[data-nurbs-run]');
  await page.waitForFunction(() => /Subtract: done/.test([...document.querySelectorAll('[data-nurbs-panel] .nui-note')].map((e) => e.textContent).join(' ')), null, { timeout: 30000 });
  const line = await note();
  const vol = Number((line.match(/volume ([\d.]+) mm³/) || [])[1]), want = 1000 * 600 * 400 - Math.PI * 150 * 150 * 400;
  ok(/7 faces/.test(line) && Math.abs(vol - want) / want < 5e-4 && /close again/.test(line), 'Subtract: 7 faces, volume ' + vol + ' vs ' + want.toFixed(0) + ', the faces close again — ' + line.slice(0, 240));
  const st = await S();
  ok(st.solids.length === 1 && st.solids[0].n === 7 && st.trims === 2 && /Exact:/.test(line), 'one solid of 7 faces, built exact (KRN.1): the two holed faces carry new trims, the hole wall is a whole exact patch');
  await page.screenshot({ path: path.join(OUT, '1-subtract.png') });
  await page.click('[data-nurbs-undo]');
  ok((await S()).solids.length === 2, 'the panel Undo brings the box and the cylinder back');
  await page.click('[data-nurbs-redo]');
  const sid = (await S()).solids[0].id;

  console.log('== Add to the model');
  const solidsUrl = await modUrl(page, /\/modelcraft\/dev\/solids\.js/), modelUrl = await modUrl(page, /\/modelcraft\/dev\/model\.js/);
  const count = () => page.evaluate(() => window.modelcraft.model.root.insts.size);
  const n0 = await count();
  await page.click(`[data-nurbs-bake="${sid}"]`);
  await page.waitForFunction((n) => window.modelcraft.model.root.insts.size === n + 1, n0, { timeout: 15000 });
  const g = await page.evaluate(async ([su, mu]) => {
    const L = await import(su), Mo = await import(mu), m = window.modelcraft.model;
    const iid = [...m.root.insts.keys()].at(-1), def = m.def(m.root.insts.get(iid).def), info = Mo.solidInfo(def);
    return { solid: L.isSolid(m, m.root, iid), closed: info.closed, volume: Math.abs(info.volume), name: def.name };
  }, [solidsUrl, modelUrl]);
  ok(g.solid && g.closed && Math.abs(g.volume * 1e9 - vol) / vol < 1e-3, 'Add to the model: one closed group (ModelCraft\'s own solid check), volume ' + (g.volume * 1e9).toFixed(0) + ' mm³ — ' + JSON.stringify(g));
  ok(/is in the model as a closed group/.test(await page.evaluate(() => document.body.textContent)), 'the status line says what was added');
  await page.evaluate(() => window.modelcraft.model.undo());
  ok((await count()) === n0, 'one model Undo takes the group back');

  console.log('== STEP and IGES out, the file data');
  const [stp] = await Promise.all([page.waitForEvent('download'), page.click('[data-nurbs-export="step"]')]);
  const stText = fs.readFileSync(await stp.path(), 'utf8');
  const nf = (stText.match(/ADVANCED_FACE\(/g) || []).length, nh = (stText.match(/=FACE_BOUND\(/g) || []).length;
  const cyl = (stText.match(/=CYLINDRICAL_SURFACE\(/g) || []).length, circ = (stText.match(/=CIRCLE\(/g) || []).length;
  ok(nf === 7 && nh === 3 && cyl === 1 && circ === 2, 'STEP, exact (KRN.1 phase 2): 7 faces, the hole wall a CYLINDRICAL_SURFACE between two CIRCLE edges (its second circle and the two holes are the 3 inner bounds): ' + nf + ' faces, ' + nh + ' inner bounds, ' + cyl + ' cylinder, ' + circ + ' circles');
  const [ig] = await Promise.all([page.waitForEvent('download'), page.click('[data-nurbs-export="iges"]')]);
  const igText = fs.readFileSync(await ig.path(), 'utf8');
  // a solid is ONE manifold solid B-rep in IGES since nurbs-s3-09 (186 over a closed shell of 7 faces, the 2 holes inside their loops), no loose trimmed faces
  ok((igText.match(/^ {5}186 /mg) || []).length === 2 && (igText.match(/^ {5}510 /mg) || []).length === 14 && !/^ {5}144 /m.test(igText), 'IGES: the solid as one entity 186 over 7 faces (510), no loose trimmed faces');
  const kept = await page.evaluate(() => { const j = JSON.parse(window.modelcraft.surfaces.session.N.doc.toJSON(window.modelcraft.surfaces.session.doc)); return (j.solids || []).length; });
  ok(kept === 1, 'the patch set saved with the file carries the solid');
} catch (e) {
  if (e !== 'done') { fail++; console.log('  FAIL threw: ' + (e && e.stack || e)); }
} finally {
  for (const p of problems) { fail++; console.log('  FAIL ' + p); }
  await browser.close();
  console.log((fail ? 'FAILED' : 'ok') + ' — ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}
