#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cam-fixes.mjs — Fix buttons (0.16 MW.1039) at /lab/partcraft by clicks: the deep pocket under a holder at 20 mm stickout
 * (the button with its figure, one click, toolpaths again, the line gone, one Undo and the warning is back after the toolpaths),
 * a deep hole under a drill with short flutes (the question, Cancel, then yes), the warning out of date when the tool was changed
 * by hand, the Tab and Enter keys, the overlap of a 2 × 2 pattern (and none for typed offsets), no console errors.
 *   tools/gpu-remote/run.sh --session mw1039 --lab -- tools/partcraft-test/browser-cam-fixes.mjs
 */
// gpu-with: public_html/assets/apps/partcraft/dev
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, tool, shot } = h;
  const refused = [];
  page.on('response', (r) => { if (r.status() >= 400) refused.push(r.status() + ' ' + new URL(r.url()).pathname); });
  await import('./fixtures.mjs');
  const u = '/assets/apps/partcraft/dev/';
  const S = await import(new URL('../../public_html/assets/apps/partcraft/dev/sketch.js', import.meta.url).href), P = await import(new URL('../../public_html/assets/apps/partcraft/dev/part.js', import.meta.url).href);
  const choose = async (id) => { await page.selectOption('[data-workspace]', id); await page.waitForFunction((id) => window.partcraft.workspace === id, id); };
  const study = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.studies.manufacture)));
  const setStudy = (fn, label = 'test') => pc(([src, label]) => { const st = JSON.parse(JSON.stringify(window.partcraft.part.studies.manufacture)); new Function('st', src)(st); window.partcraft.host.setStudy('manufacture', st, label); }, [fn, label]);
  const waitResult = async () => {
    await page.waitForTimeout(600);
    await page.waitForFunction(() => { const b = document.querySelector('[data-mprogram]'); return !!document.querySelector('[data-mgouges]') && !/Generating/.test(b?.textContent || ''); }, null, { timeout: 120000 });
  };
  const tab = async (name) => { await page.click(`[data-mtab="${name}"]`); };
  const set = async (sel, v) => { await page.fill(sel, String(v)); await page.press(sel, 'Tab'); await page.waitForTimeout(150); };
  const warns = () => page.evaluate(() => [...document.querySelectorAll('.pc-msg.is-warn')].map((e) => e.textContent).join(' | '));
  const selectOp = async (i) => { await tab('ops'); await page.locator('[data-mop]').nth(i).click(); await page.waitForTimeout(200); };
  const simulate = async () => { await tool('manufacture-simulate'); await waitResult(); };
  const fixBtn = (kind) => page.locator(`[data-mfix="${kind}"]`);
  const said = (re) => page.waitForFunction((src) => new RegExp(src).test(document.body.innerText), re.source, { timeout: 30000 });

  // ---- the part: 60 x 60 x 50 with a 12 x 12 pocket 40 deep and a 6 mm hole 30 deep
  const part = P.newPart('Fix buttons');
  const s1 = S.newSketch(); S.addRect(s1, [0, 0], [60, 60]);
  const f1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: s1 });
  const e1 = P.addFeature(part, 'extrude', { sketch: f1.id, op: 'add', end: 'blind', depth: 50 });
  const s2 = S.newSketch(); S.addRect(s2, [24, 24], [36, 36]);
  const f2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: s2 });
  P.addFeature(part, 'extrude', { sketch: f2.id, op: 'cut', end: 'blind', depth: 40 });
  const s3 = S.newSketch(); S.addCircle(s3, [8, 8], 3);
  const f3 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: s3 });
  P.addFeature(part, 'extrude', { sketch: f3.id, op: 'cut', end: 'blind', depth: 30 });
  await pc(() => window.partcraft.exactReady());
  await pc((t) => window.partcraft.openText(t, 'FixButtons.partcraft.json'), JSON.stringify(part));
  await built();
  await choose('manufacture');
  await page.click('[data-mnew]');
  await page.waitForFunction(() => !!window.partcraft.part.studies?.manufacture);

  console.log('\n== a holder at 20 mm stickout, the deep pocket');
  await tab('tools');
  await page.click('[data-mtool="em6"]');
  await page.click('[data-mholderadd]');
  await page.waitForSelector('[data-mholder="stickout"]');
  await set('[data-mholder="stickout"]', 20);
  await page.click('[data-mhsave]');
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
  await simulate();
  await selectOp(0);
  let w = await warns();
  ok(/holder hits/i.test(w), 'the pocket warns about the holder: ' + w.slice(0, 120));
  const btn = fixBtn('stickout');
  ok((await btn.count()) === 1, 'one Fix button beside it');
  const words = (await btn.textContent()).trim(), want = Number((words.match(/Set stickout to ([\d.]+) mm/) || [])[1]);
  ok(want > 20 && want <= 500, 'its words carry the figure: ' + words);
  ok((await btn.getAttribute('aria-label')) === words, 'its accessible name is its full words');
  ok(/this part only|Changes this tool/i.test((await btn.getAttribute('title')) || ''), 'its tooltip says it changes the tool: ' + (await btn.getAttribute('title')));
  await btn.scrollIntoViewIfNeeded();
  await shot('fix-stickout-button');
  const undo0 = await pc(() => window.partcraft.undoDepth);
  await btn.click();
  await said(/Undo brings the old value back/);
  await waitResult();
  ok((await study()).tools.find((x) => x.id === 'em6').holder.stickout === want, 'one click: the stickout is ' + want);
  ok((await pc(() => window.partcraft.undoDepth)) === undo0 + 1, 'as one undo step');
  await selectOp(0);
  w = await warns();
  ok(!/holder hits/i.test(w) && (await fixBtn('stickout').count()) === 0, 'toolpaths made again: the holder line and its button are gone: ' + w.slice(0, 100));
  await pc(() => window.partcraft.undoRedo(true));
  await page.waitForTimeout(300);
  ok((await study()).tools.find((x) => x.id === 'em6').holder.stickout === 20, 'one Undo: the stickout is 20 again');
  await simulate();
  await selectOp(0);
  ok(/holder hits/i.test(await warns()) && (await fixBtn('stickout').count()) === 1, 'after Make toolpaths the warning and its button return');

  console.log('\n== out of date');
  await setStudy("st.tools.find((x) => x.id === 'em6').holder.stickout = 21;", 'by hand');
  await page.waitForTimeout(300);
  ok((await fixBtn('stickout').count()) === 1, 'the old button still stands until the toolpaths are made again');
  const u1 = await pc(() => window.partcraft.undoDepth);
  await fixBtn('stickout').click();
  await said(/out of date: make the toolpaths again/);
  ok((await study()).tools.find((x) => x.id === 'em6').holder.stickout === 21 && (await pc(() => window.partcraft.undoDepth)) === u1, 'refused: nothing changed, no undo step');

  console.log('\n== keys');
  await simulate();
  await selectOp(0);
  const reached = await page.evaluate(() => {
    const b = document.querySelector('[data-mfix="stickout"]');
    const all = [...document.querySelectorAll('button, input, select, a[href], textarea, [tabindex]')].filter((e) => !e.disabled && e.tabIndex >= 0 && e.offsetParent !== null);
    const i = all.indexOf(b);
    if (i < 1) return { i };
    all[i - 1].focus();
    return { i, before: all[i - 1].tagName };
  });
  await page.keyboard.press('Tab');
  ok(reached.i > 0 && (await page.evaluate(() => document.activeElement?.dataset?.mfix === 'stickout')), 'Tab reaches the Fix button');
  await page.keyboard.press('Enter');
  await said(/Undo brings the old value back/);
  await waitResult();
  ok((await study()).tools.find((x) => x.id === 'em6').holder.stickout >= 40, 'Enter presses it: stickout ' + (await study()).tools.find((x) => x.id === 'em6').holder.stickout);

  console.log('\n== a hole deeper than the flutes');
  await pc(async () => {
    const C = await import('/assets/apps/partcraft/dev/cam.js');
    const rg = window.partcraft.regen, st = JSON.parse(JSON.stringify(window.partcraft.part.studies.manufacture));
    const cyl = rg.faces.filter((x) => x.type === 'cylinder' && x.r < 7);
    const d = st.tools.find((x) => x.kind === 'drill');
    d.fluteLen = 20; d.d = 6;
    st.ops.push(C.newOp('drill', { tool: d.id, geo: { faces: cyl.map((f) => ({ name: f.name, at: f.at.map((v) => +v.toFixed(6)) })), edges: [] } }));
    window.partcraft.host.setStudy('manufacture', st, 'drill');
  });
  await simulate();
  await selectOp(1);
  w = await warns();
  ok(/flute/i.test(w) && (await fixBtn('flute').count()) === 1, 'the drill warns about its flute length and has a button: ' + w.slice(0, 140));
  const fw = (await fixBtn('flute').textContent()).trim(), fwant = Number((fw.match(/Set flute length to ([\d.]+) mm/) || [])[1]);
  ok(fwant >= 30 && fwant <= 36 && Number.isInteger(fwant), 'the button words (the depth from the R plane, rounded up to 1 mm): ' + fw);
  const drillId = (await study()).ops[1].tool, flute = async () => (await study()).tools.find((x) => x.id === drillId).fluteLen;
  await fixBtn('flute').click();
  await page.waitForSelector('text=Do this only when the real tool has flutes that long');
  await shot('fix-flute-confirm');
  await page.getByRole('button', { name: 'Cancel' }).last().click();
  await page.waitForTimeout(300);
  ok((await flute()) === 20, 'Cancel changes nothing');
  await fixBtn('flute').click();
  await page.waitForSelector('text=Do this only when the real tool has flutes that long');
  await page.getByRole('button', { name: 'Change it' }).click();
  await said(/Undo brings the old value back/);
  await waitResult();
  ok((await flute()) === fwant, 'yes: the flute length is ' + fwant);
  await selectOp(1);
  ok(!/deeper than the flute|flute length/i.test(await warns()) && (await fixBtn('flute').count()) === 0, 'the warning is gone');

  console.log('\n== the same part at 2 × 2 places, too close');
  await setStudy("st.setup.pattern = { kind: 'grid', nx: 2, ny: 2, dx: 30, dy: 30, list: [], order: 'op', off: [] };", 'pattern');
  await simulate();
  const ow = page.locator('[data-mpatternwarn="overlap"]');
  ok((await ow.count()) === 1 && (await ow.locator('[data-mfix="spacing"]').count()) === 1, 'the overlap line has a Fix button');
  const sw = (await ow.locator('[data-mfix="spacing"]').textContent()).trim(), sm = sw.match(/Set spacing to ([\d.]+) × ([\d.]+) mm/);
  ok(!!sm && Number(sm[1]) >= 67 && Number(sm[2]) >= 67, 'its words: ' + sw);
  await shot('fix-spacing-button');
  await ow.locator('[data-mfix="spacing"]').click();
  await said(/Undo brings the old value back/);
  await waitResult();
  const pat = (await study()).setup.pattern;
  ok(pat.dx === Number(sm[1]) && pat.dy === Number(sm[2]) && Number(sm[1]) - 60 >= 6 + 1, 'the spacing is set: ' + pat.dx + ' × ' + pat.dy);
  ok((await page.locator('[data-mpatternwarn="overlap"]').count()) === 0, 'the places no longer overlap');
  await setStudy("st.setup.pattern = { kind: 'list', nx: 1, ny: 1, dx: 0, dy: 0, list: [[10, 0]], order: 'op', off: [] };", 'typed');
  await simulate();
  ok((await page.locator('[data-mpatternwarn="overlap"]').count()) === 1 && (await page.locator('[data-mpatternwarn="overlap"] [data-mfix]').count()) === 0, 'typed offsets: the warning stands with no button');


  console.log('\n== the travel check: a feed above the machine, a tool above the pockets');
  const pocketsText = () => page.locator('[data-mtravelrow="pockets"]');
  await pc(async () => {
    const M = await import('/assets/apps/partcraft/dev/cam-machlib.js');
    const st = JSON.parse(JSON.stringify(window.partcraft.part.studies.manufacture));
    delete st.setup.pattern;
    M.applyMachineDef(st.setup.machine, M.newMachineDef({ name: 'Bench', kind: 'mill', travel: [1000, 1000, 1000], rpmMax: 24000, rapid: 5000, feedMax: 200, toolChange: 0, pockets: 8, post: 'fanuc' }));
    st.tools.find((x) => x.kind === 'drill').number = 12;
    window.partcraft.host.setStudy('manufacture', st, 'machine');
  });
  await simulate();
  const fl = page.locator('[data-mtravelrow="feed"]');
  ok((await fl.count()) >= 1 && (await fl.first().locator('[data-mfix="feed"]').count()) === 1, 'a feed line has its button');
  const fwords = (await fl.first().locator('[data-mfix="feed"]').textContent()).trim();
  ok(/Use the machine's 200 mm\/min/.test(fwords), 'its words: ' + fwords);
  const nFeed = await fl.count();
  await fl.first().locator('[data-mfix="feed"]').click();
  await said(/Undo brings the old value back/);
  await waitResult();
  ok((await page.locator('[data-mtravelline="feed"]').count()) < nFeed, 'the travel line goes after the next check (' + nFeed + ' lines before)');
  ok((await pocketsText().count()) === 1, 'the drill (tool 12 of 8 pockets) has its line');
  const pw = (await pocketsText().locator('[data-mfix="pocket"]').textContent()).trim();
  ok(/Move to pocket 5/.test(pw), 'its words: ' + pw);
  await shot('fix-travel-buttons');
  await pocketsText().locator('[data-mfix="pocket"]').click();
  await said(/Undo brings the old value back/);
  await waitResult();
  ok((await study()).tools.find((x) => x.kind === 'drill').number === 5 && (await page.locator('[data-mtravelline="pockets"]').count()) === 0, 'the drill is tool 5 (the lowest pocket no tool uses) and the line is gone');
  await setStudy("st.setup.machine.def.pockets = 4; st.tools.find((x) => x.kind === 'drill').number = 12;", 'no free pocket');
  await simulate();
  ok((await page.locator('[data-mtravelline="pockets"]').count()) === 1 && (await page.locator('[data-mfix="pocket"]').count()) === 0, 'four pockets, tools 1 to 4 in them: the line has no button');

  const limited = refused.filter((x) => /^429 \/api\/(library\/connect-auto|account\/library-session)$/.test(x));
  const other = h.problems.filter((x) => !(limited.length && /status of 429/.test(x)));
  if (refused.length) console.log('  note refused requests: ' + refused.join(', '));
  ok(other.length === 0 && refused.length === limited.length, 'MW.1039: no console errors' + (other.length ? ':\n    ' + other.join('\n    ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness({ ...cliArgs(), exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
