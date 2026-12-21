#!/usr/bin/env node
// lane: browser
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.1054: a roof from a drawn profile in the real /lab/bimcraft page (acceptance 1 to 7): a 12 x 30 m hall, a triangle profile, Roof > From a profile,
 * the rise and the area in Properties, the profile redrawn (the roof follows, one Undo returns both), an S profile with ends at different heights, Flip, Springs from the short walls,
 * an overhang of 500, saved as IFC and opened again, and a barrel and a mansard roof as before.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1054 --lab --timeout 600 -- tools/bimcraft-test/browser-profile-roof.mjs */
import { start } from './mw-bim-harness.mjs';
const T = await start('mw1054', 'mw1054', { viewport: { width: 1900, height: 1050 } });
const { page, ok, shot } = T;
page.setDefaultTimeout(60000);
const near = (a, b, e = 1) => Math.abs(a - b) <= e;
const E = '/assets/apps/bimcraft/dev/';
const prof = (id, name, pts) => ({ id, name, insert: [0, 0], face: 'left', loops: [pts.map(([x, y]) => ({ x, y, bulge: 0 }))] });
const tri = (h) => prof('hump', 'Hump', [[0, 0], [1000, 0], [500, h]]);
const sShape = prof('hump', 'Hump', [[0, 0], [2000, 0], [2000, 600], [1500, 1100], [500, 300], [0, 300]]);
const save = (list) => page.evaluate(async ([E, list]) => { const SM = await import(E + 'sweeps-model.js'); window.bimcraftRes.api.commit(SM.saveProfilesOp(list), { label: 'Profiles' }); }, [E, list]);
const roofs = () => page.evaluate(async (E) => { const S = await import(E + 'model-slabs.js'), W = await import(E + 'model-write.js'), e = window.bimcraftLive?.editor || window.bimcraftRes.api.ed(); return S.readDerived(new W.ModelWriter(e.W, e.api, e.mid)).roofs.map((r) => ({ guid: r.guid, id: r.id, parts: r.parts.length, shape: r.shape && { kind: r.shape.kind, rise: r.shape.rise, profile: r.shape.profile, flip: r.shape.flip, springs: r.shape.springs, gone: r.shape.gone }, overhang: r.overhang })); }, E);
const geo = () => page.evaluate(async (E) => {
  const R = await import(E + 'res-roof.js'), M = await import(E + 'model-ops.js'), RM = await import(E + 'model-rooms.js');
  const D = window.bimcraftPlan.state.data, d = D.derived.roofs[0], wl = D.levels.find((l) => l.guid === d.walls), ed = window.bimcraftRes.api.ed();
  const o = RM.loopAt(M.loopsOf(ed, wl.id).outlines, d.seed);
  const g = R.roofGeometry(o.poly, R.edgeKinds(o.poly, D.walls.filter((x) => x.storey === wl.id), d), { thickness: d.thickness, plate: 0 });
  if (g.error) return { error: g.error };
  const xs = o.poly.map((p) => p[0]), ys = o.poly.map((p) => p[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  return { kind: g.kind, area: g.area, under: { south: R.heightAt(g, [cx, Math.min(...ys) + 1]), north: R.heightAt(g, [cx, Math.max(...ys) - 1]), mid: R.heightAt(g, [cx, cy]), west: R.heightAt(g, [Math.min(...xs) + 1, cy]), east: R.heightAt(g, [Math.max(...xs) - 1, cy]), pastSouth: R.heightAt(g, [cx, Math.min(...ys) - 400]), pastNorth: R.heightAt(g, [cx, Math.max(...ys) + 400]), pastEnd: R.heightAt(g, [Math.max(...xs) + 400, cy]), farEnd: R.heightAt(g, [Math.max(...xs) + 600, cy]) }, span: g.profile?.span, gables: g.gables.length, w, h, eaveW: Math.max(...g.eave.map((p) => p[0])) - Math.min(...g.eave.map((p) => p[0])), eaveH: Math.max(...g.eave.map((p) => p[1])) - Math.min(...g.eave.map((p) => p[1])) };
}, E);
const saveText = () => page.evaluate(() => new TextDecoder().decode(window.bimcraftLive.editor.save()));
const props = () => page.evaluate(() => document.querySelector('[data-model-props]')?.innerText || '');
const pickRoof = async () => {
  await page.evaluate(() => { const r = window.bimcraftPlan.state.data.derived.roofs[0]; window.bimcraftVis.pick([window.bimcraftRes.api.kb() + r.parts[0]]); });
  await page.click('[data-rtab="props"]').catch(() => {});
  await page.waitForSelector('[data-mp-rfshape]', { state: 'attached', timeout: 30000 });
  await page.waitForTimeout(400);
};
const act = async (fn) => { await pickRoof(); await fn(); await T.settled().catch(() => {}); await page.waitForTimeout(1200); };
const frame = (x0, y0, x1, y1) => page.evaluate((b) => { const pv = window.bimcraftPlan.view, c = pv.canvas.getBoundingClientRect(), bar = document.querySelector('[data-modelbar]').getBoundingClientRect(); pv.padTop = Math.max(0, bar.bottom - c.top) + 12; pv.fit(b); pv.render(); }, { x0, y0, x1, y1 });
try {
  await T.ctx.addInitScript(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  await T.newPlan();
  await page.evaluate(() => { for (const b of document.querySelectorAll('[data-rcpt-close]')) b.click(); });
  await page.click('[data-model-layout="plan"]').catch(() => {}); await page.waitForTimeout(600);
  let tries = 0;
  while (tries++ < 3 && (await page.evaluate(() => window.bimcraftPlan.state.data.walls.length)) !== 4) {   // the first clicks can land before the plan is ready: draw again
    await page.waitForTimeout(1500);
    await T.tool('wall');
    await frame(-3000, -3000, 33000, 15000); await page.waitForTimeout(500);
    for (const q of [[0, 0], [30000, 0], [30000, 12000], [0, 12000], [0, 0]]) { await T.planClick(q[0], q[1]); await page.waitForTimeout(350); }
    await page.keyboard.press('Escape'); await T.settled(); await page.waitForTimeout(800);
  }
  if ((await page.evaluate(() => window.bimcraftPlan.state.data.walls.length)) !== 4) {   // the clicks did not take on this machine: the same four walls through the model operation
    console.log('   (walls drawn through the model operation: the clicks did not land)');
    await page.evaluate(async (E) => {
      const OPS = await import(E + 'model-ops.js'), D = window.bimcraftPlan.state.data, P = [[0, 0], [30000, 0], [30000, 12000], [0, 12000]];
      window.bimcraftRes.api.commit(OPS.drawWalls({ storey: D.levels[0].guid, segs: P.map((p, i) => ({ a: p, b: P[(i + 1) % 4] })), typeKey: 'ext-2x6', topLevel: D.levels[1]?.guid || '', height: 3000, extSide: 'right' }), { label: 'Walls' });
    }, E);
    await T.settled(); await page.waitForTimeout(800);
  }
  const nw = await page.evaluate(() => window.bimcraftPlan.state.data.walls.length);
  await shot('0-walls');
  ok(nw === 4, 'four walls, 12 m by 30 m', String(nw));
  await save([tri(250)]); await T.settled(); await page.waitForTimeout(500);

  console.log('== 1. Roof, shape From a profile, the triangle profile');
  await T.tool('roof');
  const opts = await page.$$eval('[data-model-rfshape] option', (o) => o.map((x) => x.textContent));
  ok(opts.includes('From a profile'), 'the Roof tool offers From a profile', opts.join());
  await page.selectOption('[data-model-rfshape]', 'profile'); await page.waitForTimeout(400);
  const pk = await page.evaluate(() => ({ vis: !document.querySelector('[data-model-rfprofile]').closest('label').hidden, opts: [...document.querySelectorAll('[data-model-rfprofile] option')].map((o) => o.textContent) }));
  ok(pk.vis && pk.opts.includes('Hump'), 'a picker lists the project\'s profiles', pk);
  await page.selectOption('[data-model-rfprofile]', 'hump');
  await page.fill('[data-model-rfover]', '0'); await page.press('[data-model-rfover]', 'Enter');
  await shot('1-tool');
  await T.planClick(15000, 6000); await T.settled(); await page.waitForTimeout(1000);
  let r = await roofs();
  ok(r.length === 1 && r[0].shape?.kind === 'profile' && near(r[0].shape.rise, 250, 1e-6), 'a profile roof is placed, rise 250', JSON.stringify(r));
  await T.tool('select'); await pickRoof();
  let p = await props();
  ok(/From a profile/.test(p) && /^250( mm)?$/.test((await page.$eval('[data-mp-rfprise]', (e) => e.textContent)).trim()), 'Properties: shape From a profile, rise reads 250', await page.$eval('[data-mp-rfprise]', (e) => e.textContent));
  ok(/stretched to the span/.test(await page.$eval('[data-mp-rfpwide]', (e) => e.textContent)), 'Properties say how wide it was drawn and that it is stretched');
  let g = await geo();
  const span = g.h, hand = 2 * Math.hypot(span / 2, 250) * g.w;
  ok(!g.error && near(g.area, hand, 1) && near(g.under.mid, 250, 0.01) && near(g.under.south, 0, 5) && g.gables === 2, 'area = the line length x the length (hand ' + Math.round(hand / 1e4) / 100 + ' m2), crown 250, eaves on the plate, two end walls to fill', JSON.stringify(g));
  const areaText = await page.$eval('[data-mp-rfarea]', (e) => e.textContent);
  console.log('   area in Properties: ' + areaText);
  ok(Math.abs(parseFloat((areaText.match(/([0-9][0-9,.]*)\s*m/) || [0, '0'])[1].replace(/,/g, '')) - hand / 1e6) < 0.5, 'Properties area matches the hand figure ' + (hand / 1e6).toFixed(2) + ' m2', areaText);
  let txt = await saveText();
  ok(/IFCROOF\([^;]*\.FREEFORM\.\)/.test(txt) && (txt.match(/IFCWALL\([^;]*'Gable end'/g) || []).length === 2, 'saved as a FREEFORM roof with two filled end walls');
  await T.tool('select'); await page.click('[data-model-layout="3d"]').catch(() => {}); await page.waitForTimeout(1500); await shot('2-3d'); await page.click('[data-model-layout="plan"]').catch(() => {}); await page.waitForTimeout(500);

  console.log('== 2. the profile redrawn higher: the roof follows; one Undo returns both');
  await save([tri(1800)]); await T.settled(); await page.waitForTimeout(1500);
  r = await roofs();
  ok(near(r[0].shape.rise, 1800, 1e-6) && near((await geo()).under.mid, 1800, 0.01), 'redrawn 1800 high (the profile limit is 2 m): the roof is made again, rise 1800');
  await page.click('[data-act="undo"]'); await T.settled(); await page.waitForTimeout(1200);
  r = await roofs();
  ok(near(r[0].shape.rise, 250, 1e-6), 'Undo: the profile and the roof are back together (rise ' + r[0].shape.rise + ')');

  console.log('== 3. an S profile, ends at different heights');
  await save([sShape]); await T.settled(); await page.waitForTimeout(1500);
  g = await geo();
  ok(near(Math.min(g.under.south, g.under.north), 0, 5) && near(Math.max(g.under.south, g.under.north), 300, 8) && near(g.under.mid, 400, 5), 'the two long walls end at different heights (south ' + Math.round(g.under.south) + ', north ' + Math.round(g.under.north) + ', middle ' + Math.round(g.under.mid) + ')', JSON.stringify(g.under));
  const lowSouth = g.under.south < g.under.north;
  await page.evaluate(async (E) => {   // the long walls attach to the roof
    const WS = await import(E + 'wall-shape.js'), D = window.bimcraftPlan.state.data, roof = D.derived.roofs[0];
    const long = D.walls.filter((w) => Math.abs(w.a[1] - w.b[1]) < 1);
    window.bimcraftRes.api.commit(WS.setWallsShape(D.walls.map((w) => w.guid), { attachTop: roof.guid }), { label: 'Attach' });
  }, E); await T.settled(); await page.waitForTimeout(1200);
  await page.click('[data-model-layout="3d"]').catch(() => {}); await page.waitForTimeout(1800); await shot('3-s-3d'); await page.click('[data-model-layout="plan"]').catch(() => {}); await page.waitForTimeout(500);

  console.log('== 4. Flip and Springs from the short walls');
  await act(() => page.selectOption('[data-mp-rfprofile]', 'hump'));
  await act(() => page.check('[data-mp-rfflip]'));
  g = await geo();
  ok(near(g.under.south, lowSouth ? 300 : 0, 8) && near(g.under.north, lowSouth ? 0 : 300, 8), 'Flip: the high side changes walls (south ' + Math.round(g.under.south) + ', north ' + Math.round(g.under.north) + ')', JSON.stringify(g.under));
  await act(() => page.selectOption('[data-mp-rfsprings]', 'short'));
  g = await geo();
  ok(near(g.span, 30000, 400) && near(g.under.west + g.under.east, 300, 16), 'Springs from the short walls: the section spans the 30 m (span ' + Math.round(g.span) + ')', JSON.stringify(g.under));
  await act(() => page.selectOption('[data-mp-rfsprings]', 'long'));

  console.log('== 5. Overhang 500');
  await act(async () => { await page.fill('[data-mp-rfover]', '500'); await page.press('[data-mp-rfover]', 'Enter'); });
  g = await geo();
  ok(g.under.pastSouth !== null && g.under.pastNorth !== null && near(g.eaveW - g.w, 1000, 2) && near(g.eaveH - g.h, 1000, 2), 'the roof passes the long walls along the last slope and the end walls by 500 (eave outline ' + Math.round(g.eaveW) + ' x ' + Math.round(g.eaveH) + ' against ' + Math.round(g.w) + ' x ' + Math.round(g.h) + ')', JSON.stringify(g.under));
  await act(async () => { await page.fill('[data-mp-rfover]', '0'); await page.press('[data-mp-rfover]', 'Enter'); });

  console.log('== 6. a barrel and a mansard roof as before');
  await act(() => page.selectOption('[data-mp-rfshape]', 'barrel'));
  r = await roofs(); g = await geo();
  ok(r[0].shape.kind === 'barrel' && g.kind === 'barrel' && /\.BARREL_ROOF\./.test(await saveText()), 'Barrel: BARREL_ROOF, as before', JSON.stringify(r[0].shape));
  await act(() => page.selectOption('[data-mp-rfshape]', 'mansard'));
  r = await roofs();
  ok(r[0].shape.kind === 'mansard' && /\.MANSARD_ROOF\./.test(await saveText()), 'Mansard: MANSARD_ROOF, as before');
  await shot('4-mansard');
  await act(() => page.selectOption('[data-mp-rfshape]', 'profile'));
  await act(() => page.selectOption('[data-mp-rfprofile]', 'hump'));   // switching the shape picks the first profile
  await act(() => page.check('[data-mp-rfflip]'));
  console.log('== 7. saved as IFC and opened again');
  const riseBefore = (await roofs())[0].shape.rise;   // the S profile: peak 1100 over the higher end 300 = 800
  const bytes = await page.evaluate(() => Array.from(window.bimcraftLive.editor.save()));
  await T.load(Buffer.from(bytes), 'profile-roof.ifc');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.data?.derived?.roofs?.length === 1, null, { timeout: 60000 }).catch(() => {});
  r = await roofs();
  ok(r.length === 1 && r[0].shape?.kind === 'profile' && r[0].shape.profile === 'hump' && r[0].shape.flip === true && near(r[0].shape.rise, riseBefore, 1e-6) && near(riseBefore, 800, 1) && r[0].parts > 1, 'opened again: the same roof, still tied to its profile and flipped', JSON.stringify(r));

} catch (e) { console.log('  FAIL ' + e.message); await shot('x-error').catch(() => {}); T.problems.push('script: ' + e.message); }
await T.finish();
