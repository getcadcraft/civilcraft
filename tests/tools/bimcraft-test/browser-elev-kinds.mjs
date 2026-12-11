#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-elev-kinds.mjs — MW.515: floors, roofs, beams, columns and stairs picked, dragged and deleted in an elevation, in the real page
 * (/lab/bimcraft, headless). Cases 2, 3, 5 and 6 of the row's acceptance list, with real mouse presses on the grips.
 *   node tools/bimcraft-test/browser-elev-kinds.mjs [--shots <dir>]   (as root; or through tools/gpu-remote/run.sh --lab on workstation11a)
 */
import { openLab } from './bk-page.mjs';

const L = await openLab({ tag: 'bkelevkinds', units: 'mm' });
const { page, ok, inPage } = L;
page.on('response', (r) => { if (r.status() >= 400) console.log('  note ' + r.status() + ': ' + r.url().slice(0, 140)); });
let code = 1;
const D = '/assets/apps/bimcraft/dev/';
/** Run in the page with the modules loaded: fn({ OPS, EV, BM, CL, ST, A }, arg). */
const run = (fn, arg) => page.evaluate(async ([src, a]) => {
  const D = '/assets/apps/bimcraft/dev/';
  const M = { OPS: await import(D + 'model-ops.js'), EV: await import(D + 'elev-edit.js'), BM: await import(D + 'model-beams.js'), CL: await import(D + 'model-columns.js'), ST: await import(D + 'res-stair.js'), PIN: await import(D + 'pin.js'), MW: await import(D + 'model-write.js') };
  M.A = window.bimcraftRes.api;
  M.W = () => { const ed = M.A.ed(); return new M.MW.ModelWriter(ed.W, ed.api, ed.mid); };
  // eslint-disable-next-line no-new-func
  return await (new Function('M', 'a', 'return (' + src + ')(M, a);'))(M, a);
}, [fn.toString(), arg]);
const settle = async () => { await page.waitForTimeout(900); await L.settled(); };
const hint = () => inPage(() => document.querySelector('[data-ev-hint]')?.textContent || '');
const scale = () => inPage(() => document.querySelector('[data-ev-svg]').getScreenCTM().a);
const scr = (x, y) => inPage(([x, y]) => { const p = new DOMPoint(x, -y).matrixTransform(document.querySelector('[data-ev-svg]').getScreenCTM()); return [p.x, p.y]; }, [x, y]);
const items = () => inPage(() => window.bimcraftElevKinds.items());
const grip = async (name) => (await inPage(() => window.bimcraftElevKinds.grips())).find((g) => g.name === name);
/** Press at a view point and let go (a click). */
const clickAt = async (x, y) => { const [px, py] = await scr(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(400); };
/** Drag a grip by name to a view height (mm in the view) and, if asked, read the hint before letting go. */
const dragGrip = async (name, toY, { dx = 0, alt = false } = {}) => {
  const g = await grip(name), s = await scale();
  await page.mouse.move(g.x, g.y, { steps: 2 });
  if (alt) await page.keyboard.down('Alt');
  await page.mouse.down();
  const [, ty] = await scr(0, toY);
  await page.mouse.move(g.x + dx * s, ty, { steps: 8 });
  const during = await hint();
  await page.mouse.up();
  if (alt) await page.keyboard.up('Alt');
  await settle();
  return during;
};
const undo = async () => { await inPage(() => document.querySelector('[data-undo]').click()); await settle(); };
try {
  await L.newBuilding({ name: 'ElevKinds', levels: 2, height: '3000 mm' });
  const made = await run(async ({ OPS, BM, CL, ST, A }) => {
    const wait = () => new Promise((r) => setTimeout(r, 700));
    const snap = () => OPS.snapshotModel(A.ed());
    const [L1, L2] = snap().levels;
    A.commit(OPS.newLevel({ name: 'Roof', elevation: 6000, height: 3000 }), { label: 'Level' }); await wait();
    const ring = [[0, 0], [8000, 0], [8000, 6000], [0, 6000], [0, 0]], segs = ring.slice(1).map((p, i) => ({ a: ring[i], b: p }));
    for (const lv of [L1, L2]) { A.commit(OPS.drawWalls({ storey: lv.guid, segs, height: 3000 }), { label: 'Walls' }); await wait(); }
    A.commit(OPS.placeFloor({ storey: L2.guid, seed: [4000, 3000], mode: 'building' }), { label: 'Floor' }); await wait();
    A.commit(OPS.placeRoof({ storey: L2.guid, seed: [4000, 3000], pitch: 30 }), { label: 'Roof' }); await wait();
    A.commit(BM.placeBeams({ storey: L1.guid, segs: [{ a: [1500, 2000], b: [5000, 2000] }, { a: [6500, 1000], b: [6500, 4000] }] }), { label: 'Beams' }); await wait();
    A.commit(CL.placeColumns({ storey: L1.guid, points: [[1500, 2000], [5000, 2000]] }), { label: 'Columns' }); await wait();
    A.commit(ST.placeStair({ level: L1.guid, start: [2500, 4500], angle: 0, kind: 'straight' }), { label: 'Stair' }); await wait();
    const s = snap();
    return { levels: s.levels.map((l) => [l.name, l.elevation]), floors: s.derived.floors.length, roofs: s.derived.roofs.length };
  });
  ok(made.floors === 1 && made.roofs === 1 && made.levels.length === 3, 'a sample with three levels, a floor, a roof, two beams on two columns and a stair', JSON.stringify(made));

  await inPage(() => { document.querySelector('[data-model-layout="plan"]')?.click(); });
  await inPage(() => window.bimcraftElevEdit.open('elevation:south'));
  await page.waitForSelector('[data-ev-svg] [data-ev-level]', { state: 'attached' });
  await page.locator('[data-ev-svg]').scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  await L.shot('1-elevation');
  let it = await items();
  const fl = it.slabs.find((x) => x.kind === 'floor');
  ok(fl && it.slabs.some((x) => x.kind === 'roof') && it.beams.length === 2 && it.columns.length === 2 && it.stairs.length === 1, 'the elevation offers the floor, roof, beams, columns and stair', JSON.stringify([it.slabs.length, it.beams.length, it.columns.length, it.stairs.length]));

  // ---- case 2: the upper floor
  console.log('== 2 the upper floor');
  const fo = () => run(({ OPS, A }) => OPS.snapshotModel(A.ed()).derived.floors[0].offset);
  await clickAt(7200, (fl.y0 + fl.y1) / 2);
  const grips = await inPage(() => window.bimcraftElevKinds.grips().map((g) => g.name));
  ok(await page.locator('[data-ev-ksel="floor"]').count() === 1 && grips.includes('mid') && grips.includes('top'), 'click the upper floor: it is picked and its grips show', JSON.stringify(grips));
  await L.shot('2-floor-grips');
  const during = await dragGrip('mid', (fl.y0 + fl.y1) / 2 - 200);
  const off = await fo();
  ok(/-?200|offset/i.test(during) && /offset/i.test(during), 'while dragging the status line shows the offset', during);
  ok(Math.abs(off + 200) <= 15, 'dragged down 200 mm: the floor\'s offset is -200', String(off));
  await undo();
  ok(Math.abs(await fo()) < 1, 'Ctrl+Z (Undo) puts it back in one step', String(await fo()));

  // ---- case 3: a column's top toward the roof level
  console.log('== 3 a column\'s top');
  it = await items();
  const col = it.columns[0];
  await clickAt((col.x0 + col.x1) / 2, 1200);
  ok(await page.locator('[data-ev-ksel="column"]').count() === 1, 'click a column: picked');
  const cdur = await dragGrip('top', 6000);
  const c1 = await run(({ CL, W }) => { const c = CL.readColumns(W())[0]; return { h: c.h, top: c.topLevel }; });
  ok(/Roof/.test(cdur), 'it catches the Roof level line and says so', cdur);
  ok(Math.abs(c1.h - 6000) < 2 && !!c1.top, 'the column is 6000 tall in the model and runs to that level', JSON.stringify(c1));
  await L.shot('3-column');
  await undo();

  // ---- case 5: the stair's top
  console.log('== 5 the stair');
  it = await items();
  const st = it.stairs[0];
  await clickAt((st.x0 + st.x1) / 2, 600);
  ok(await page.locator('[data-ev-ksel="stair"]').count() === 1, 'click the stair: picked');
  const n0 = await run(({ ST, W }) => { const s = ST.readStairs(W())[0]; return ST.stairLayout({ ...s, height: 3000 }).n; });
  await dragGrip('top', 2400, { alt: true });
  const s1 = await run(({ ST, W }) => { const s = ST.readStairs(W())[0], h = ST.stairHeight(W(), s).height; return { top: s.top, rise: s.rise, n: ST.stairLayout({ ...s, height: h }).n }; });
  ok(s1.top === 'rise' && Math.abs(s1.rise - 2400) < 15 && s1.n < n0, 'the top dragged lower: the stair goes up less and the risers are recounted', JSON.stringify([n0, s1]));
  await dragGrip('top', 40, { alt: true });
  const refused = await hint();
  ok(/stair|rise|riser|tall/i.test(refused) && /(refus|not|must|at least|small|short|low)/i.test(refused), 'a height the stair\'s rules refuse is refused and the message says why', refused);
  await dragGrip('top', 3000);
  const s2 = await run(({ ST, W }) => { const s = ST.readStairs(W())[0]; return { top: s.top, level: s.topLevel }; });
  ok(s2.top === 'level' && !!s2.level, 'dropped on Level 2\'s line the stair runs to that level again', JSON.stringify(s2));

  // ---- case 6: pin, delete
  console.log('== 6 pin and delete');
  it = await items();
  const fl2 = it.slabs.find((x) => x.kind === 'floor');
  await run(({ A, PIN, OPS }, g) => { A.commit(PIN.setPinned([g], true), { label: 'Pin' }); }, fl2.guid); await settle();
  await clickAt(7200, (fl2.y0 + fl2.y1) / 2);
  await dragGrip('mid', (fl2.y0 + fl2.y1) / 2 - 200);
  const pin = await hint();
  ok(/pin/i.test(pin) && Math.abs(await fo()) < 1, 'a pinned floor refuses to move, with the pin\'s message', pin);
  await run(({ A, PIN }, g) => { A.commit(PIN.setPinned([g], false), { label: 'Unpin' }); }, fl2.guid); await settle();
  it = await items();
  const bAcross = it.beams.find((b) => !b.inPlane);
  await inPage(() => { window.bimcraftElevEdit.state.sel = null; window.bimcraftElevEdit.draw(); }); await page.waitForTimeout(500);   // the floor's figures stand over the drawing: put them away first
  await clickAt((bAcross.x0 + bAcross.x1) / 2, (bAcross.y0 + bAcross.y1) / 2);
  ok(await page.locator('[data-ev-ksel="beam"]').count() === 1, 'click a beam: picked', JSON.stringify(await inPage(() => window.bimcraftElevEdit.state.sel)) + ' ' + JSON.stringify([bAcross.x0, bAcross.x1, bAcross.y0, bAcross.y1]));
  const nBeams = () => run(({ BM, W }) => BM.readBeams(W()).length);
  await page.keyboard.press('Delete'); await settle();
  ok(await nBeams() === 1, 'Delete: the beam is gone', String(await nBeams()));
  await undo();
  ok(await nBeams() === 2, 'one Undo brings it back', String(await nBeams()));
  await L.shot('6-after');
  await inPage(() => window.bimcraftElevEdit.close());
  code = L.done();
} catch (e) { console.error(e); code = 1; }
await L.close();
process.exit(code);
