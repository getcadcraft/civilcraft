#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cam-holder.mjs — tool holders (0.15 MW.822) at /lab/partcraft by clicks: a block with a 40 mm deep narrow pocket, a
 * holder on the 6 mm end mill at 15 mm stickout, the pocket's warning, the red path and holder in the view and in the
 * simulation window, the suggested stickout clearing it, shallow facing, a tool without a holder, save and reopen, and
 * Holder from part on a turned part.
 *   tools/gpu-remote/run.sh --session mw822 --lab -- tools/partcraft-test/browser-cam-holder.mjs
 */
// gpu-with: public_html/assets/apps/partcraft/dev
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEV = new URL('../../public_html/assets/apps/partcraft/dev/', import.meta.url).href;

export async function run(h) {
  const { page, ok, pc, built, tool, shot } = h;
  const refused = [];
  page.on('response', (r) => { if (r.status() >= 400) refused.push(r.status() + ' ' + new URL(r.url()).pathname); });
  await import('./fixtures.mjs');
  const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js');
  const choose = async (id) => { await page.selectOption('[data-workspace]', id); await page.waitForFunction((id) => window.partcraft.workspace === id, id); };
  const study = () => pc(() => window.partcraft.part.studies.manufacture);
  const waitResult = async () => {
    await page.waitForTimeout(500);
    await page.waitForFunction(() => { const b = document.querySelector('[data-mprogram]'); return !!document.querySelector('[data-mgouges]') && !/Generating/.test(b?.textContent || ''); }, null, { timeout: 120000 });
  };
  const tab = async (name) => { await page.click(`[data-mtab="${name}"]`); };
  const set = async (sel, v) => { await page.fill(sel, String(v)); await page.press(sel, 'Tab'); await page.waitForTimeout(150); };
  const opText = () => page.evaluate(() => [...document.querySelectorAll('.pc-msg.is-warn, [data-mholderstate]')].map((e) => e.textContent).join(' | '));
  const selectOp = async (i) => { await tab('ops'); await page.locator('[data-mop]').nth(i).click(); await page.waitForTimeout(150); };
  const overlay = (id) => pc((id) => { const o = window.partcraft.view.overlays.get(id); if (!o) return null; let holder = null, verts = 0; o.traverse((x) => { if (x.userData.part === 'holder') holder = { hit: x.userData.hit }; verts += x.geometry?.attributes?.position?.count || 0; }); return { holder, verts }; }, id);

  // ---- the part: 60 x 60 x 50 with a 12 x 12 pocket 40 deep
  const part = P.newPart('Deep pocket');
  const s1 = S.newSketch(); S.addRect(s1, [0, 0], [60, 60]);
  const f1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: s1 });
  const e1 = P.addFeature(part, 'extrude', { sketch: f1.id, op: 'add', end: 'blind', depth: 50 });
  const s2 = S.newSketch(); S.addRect(s2, [24, 24], [36, 36]);
  const f2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: s2 });
  P.addFeature(part, 'extrude', { sketch: f2.id, op: 'cut', end: 'blind', depth: 40 });
  await pc(() => window.partcraft.exactReady());
  await pc((t) => window.partcraft.openText(t, 'DeepPocket.partcraft.json'), JSON.stringify(part));
  await built();
  await choose('manufacture');
  await page.click('[data-mnew]');
  await page.waitForFunction(() => !!window.partcraft.part.studies?.manufacture);

  console.log('\n== a holder on the 6 mm end mill');
  await tab('tools');
  await page.click('[data-mtool="em6"]');
  ok(/not checked/.test(await page.textContent('[data-mholdernone]')), 'a tool without a holder says holders are not checked for it (Tools tab)');
  await page.click('[data-mholderadd]');
  await page.waitForSelector('[data-mholder="stickout"]');
  await set('[data-mholder="stickout"]', 15);
  await set('[data-mholder="name"]', 'Chuck 40');
  const t0 = (await study()).tools.find((x) => x.id === 'em6');
  ok(t0.holder && t0.holder.stickout === 15 && t0.holder.segments[0].d0 === 40 && t0.holder.name === 'Chuck 40', 'holder stored: ' + JSON.stringify(t0.holder));
  await page.click('[data-mhsave]');
  await shot('holder-tools-tab');

  console.log('\n== the pocket warns');
  await tab('ops');
  await tool('manufacture-pocket');
  await page.waitForSelector('[data-mpick][aria-pressed="true"]');
  await page.click('[data-views-menu] summary');
  await page.click('[data-cmd="view-top"]');
  await page.waitForTimeout(300);
  const pt = await pc(() => {
    const pcw = window.partcraft, view = pcw.view, THREE = pcw.host.THREE, rg = pcw.regen, rect = view.canvas.getBoundingClientRect();
    for (let i = 0; i < rg.faces.length; i++) {
      const f = rg.faces[i];
      if (f.type !== 'plane' || !(f.n[1] > 0.9) || Math.abs(f.o[1] - 10) > 1e-6) continue;
      for (const [x, z] of [[30, -30], [27, -27], [33, -33], [30, 30], [27, 27]]) {
        const v = new THREE.Vector3(x, 10, z).project(view.camera), px = rect.left + (v.x + 1) / 2 * rect.width, py = rect.top + (1 - v.y) / 2 * rect.height;
        const hit = view.pickAt(px, py, { edges: false });
        if (hit && hit.kind === 'face' && hit.face === i) return { x: px, y: py };
      }
    }
    return null;
  });
  ok(!!pt, 'the pocket floor is found on screen');
  await page.mouse.click(pt.x, pt.y);
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops[0]?.geo.faces.length === 1);
  await page.click('[data-mpick]');
  await set('[data-mparam="stepdown"]', 10);
  await page.click('[data-views-menu] summary');
  await page.click('[data-cmd="view-iso"]');
  await tool('manufacture-simulate');
  await waitResult();
  let warn = await opText();
  const m = warn.match(/stands ([\d.]+) mm above the tool tip.*at least ([\d.]+) mm clears/);
  ok(/holder hits/i.test(warn) && !!m, 'the pocket operation warns: ' + warn);
  const depth = m ? Number(m[1]) : 0, clears = m ? Number(m[2]) : 0;
  ok(depth >= 39.9 && depth <= 41.1, 'it names the depth (' + depth + ' mm)');
  ok(clears >= 39.9 && clears <= 41.2, 'and suggests a stickout that clears (' + clears + ' mm)');

  console.log('\n== drawn: red moves, the holder');
  const red = await overlay('manufacture-holderhits');
  ok(red && red.verts > 0, 'the hit parts of the moves are drawn red (' + (red && red.verts) + ' points)');
  // step back from the end to a move that ends deep in the pocket, and to one that ends above the stock
  const moveTo = (bar, k) => page.evaluate(({ bar, k }) => { const s = document.querySelector(bar); s.value = String(k); s.dispatchEvent(new Event('input')); }, { bar, k });
  const zAt = async (k) => { await moveTo('[data-mplay]', k); const txt = await page.textContent('[data-mwhere]'); return Number((txt.match(/Z (-?[\d.]+)/) || [])[1]); };
  const n = Number(await page.getAttribute('[data-mplay]', 'max'));
  let deep = 0, high = 0;
  for (let k = n; k > 0 && !(deep && high); k--) { const z = await zAt(k); if (!deep && z < -30) deep = k; if (!high && z > 0) high = k; }
  await zAt(high);
  await page.waitForTimeout(200);
  const clearPose = await overlay('manufacture-tool');
  ok(clearPose && clearPose.holder && clearPose.holder.hit === false, 'playback at move ' + high + ' (above the stock): the holder is drawn, not red');
  await zAt(deep);
  await page.waitForTimeout(300);
  const tl = await overlay('manufacture-tool');
  ok(tl && tl.holder && tl.holder.hit === true, 'playback at move ' + deep + ' of ' + n + ' (deep in the pocket): the holder is red');
  await shot('holder-hit');
  await page.click('[data-msimwin-open]');
  await page.waitForSelector('[data-msimwin-canvas]');
  await moveTo('[data-msimwin-bar]', deep);
  await page.waitForTimeout(400);
  const win = await pc(() => { const c = document.querySelector('[data-msimwin-canvas]'); return { holder: c.dataset.holder, red: Number(c.dataset.holderHits) }; });
  ok(win.holder === 'hit' && win.red > 0, 'the simulation window draws the holder and the red moves: ' + JSON.stringify(win));
  await shot('holder-simwin');
  await page.click('[data-msimwin-close]');

  console.log('\n== that stickout: the warning goes');
  await tab('tools');
  await page.click('[data-mtool="em6"]');
  await set('[data-mholder="stickout"]', clears);
  await tab('ops');
  await selectOp(0);
  await tool('manufacture-simulate');
  await waitResult();
  await selectOp(0);
  warn = await opText();
  ok(!/holder hits|shank touches/i.test(warn) && (await page.getAttribute('[data-mholderstate]', 'data-mholderstate')) === 'clear', 'no warning at ' + clears + ' mm: ' + warn);
  ok((await overlay('manufacture-holderhits')) === null, 'no red moves');

  console.log('\n== facing, and a tool without a holder');
  await tool('manufacture-face');
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops.length === 2);
  await waitResult();
  await selectOp(1);
  warn = await opText();
  ok(/not checked/.test(warn) && (await page.getAttribute('[data-mholderstate]', 'data-mholderstate')) === 'none', 'facing with a tool without a holder says so: ' + warn);
  await tab('tools');
  await page.click('[data-mtool="' + (await study()).ops[1].tool + '"]');
  await page.selectOption('[data-mholderuse]', 'Chuck 40');
  await page.waitForSelector('[data-mholder="stickout"]');
  await tab('ops');
  await tool('manufacture-simulate');
  await waitResult();
  await selectOp(1);
  warn = await opText();
  ok((await page.getAttribute('[data-mholderstate]', 'data-mholderstate')) === 'clear' && !/hits|touches/i.test(warn), 'shallow facing with the named holder picked: no warning (' + warn + ')');

  console.log('\n== save and reopen');
  const json = await pc(() => JSON.stringify(window.partcraft.part));
  await choose('design');
  await pc((t) => window.partcraft.openText(t, 'DeepPocket2.partcraft.json'), json);
  await built();
  await choose('manufacture');
  await tab('tools');
  await page.click('[data-mtool="em6"]');
  ok((await page.inputValue('[data-mholder="name"]')) === 'Chuck 40' && Number(await page.inputValue('[data-mholder="stickout"]')) === clears, 'the reopened part keeps the holder');
  await page.click('[data-mtool="em3"]');
  ok(/not checked/.test(await page.textContent('[data-mholdernone]')), 'and the 3 mm mill without one says so');

  console.log('\n== Holder from part on a turned part');
  const turned = P.newPart('Turned');
  const sk = S.newSketch();
  const ax = S.addLine(sk, [0, -10], [0, 80], { construction: true });
  const pts = [[0, 0], [20, 0], [20, 30], [12, 30], [12, 45], [6, 55], [0, 55]];
  let prev = null, first = null;
  for (let i = 0; i < pts.length; i++) {
    const l = S.addLine(sk, prev || pts[i], i === pts.length - 1 ? first : pts[i + 1]);
    if (!first) first = l.p1;
    prev = l.p2;
  }
  const sf = P.addFeature(turned, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
  P.addFeature(turned, 'revolve', { sketch: sf.id, axis: ax.id, op: 'add', angle: 360 });
  await choose('design');
  await pc((t) => window.partcraft.openText(t, 'Turned.partcraft.json'), JSON.stringify(turned));
  await built();
  await choose('manufacture');
  await page.click('[data-mnew]');
  await page.waitForFunction(() => !!window.partcraft.part.studies?.manufacture);
  await tab('tools');
  await page.click('[data-mtool="em6"]');
  await page.click('[data-mholderpart]');
  await page.waitForSelector('[data-mholder="stickout"]');
  const segs = (await study()).tools.find((x) => x.id === 'em6').holder.segments;
  const want = [[40, 40, 30], [24, 24, 15], [24, 12, 10]];
  ok(segs.length === 3 && want.every((w, i) => Math.abs(segs[i].d0 - w[0]) < 0.05 && Math.abs(segs[i].d1 - w[1]) < 0.05 && Math.abs(segs[i].h - w[2]) < 0.05), 'the profile matches the part’s diameters 40, 24, 24→12: ' + JSON.stringify(segs));
  await shot('holder-from-part');
  await choose('design');
  const limited = refused.filter((x) => /^429 \/api\/(library\/connect-auto|account\/library-session)$/.test(x));
  const other = h.problems.filter((x) => !(limited.length && /status of 429/.test(x)));
  if (refused.length) console.log('  note refused requests: ' + refused.join(', '));
  ok(other.length === 0 && refused.length === limited.length, 'MW.822: no console errors (the account library\'s rate limit aside)' + (other.length ? ':\n    ' + other.join('\n    ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness({ ...cliArgs(), exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
