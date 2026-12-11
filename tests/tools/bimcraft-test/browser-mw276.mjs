#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw276.mjs — MW.276: click-and-type dimensions in elevations, sections and the 3D view, in the real page (/lab/bimcraft).
 *   flock /var/lock/cadcraft-browser.lock node tools/bimcraft-test/browser-mw276.mjs [--shots <dir>]   (as root)
 */
import { openLab } from './bk-page.mjs';

const L = await openLab({ tag: 'mw276', units: 'mm', viewport: { width: 1600, height: 1300 } });
const { page, ok, inPage } = L;
await inPage(() => localStorage.removeItem('bimcraft.tdim'));
const wait = async (ms = 500) => { await page.waitForTimeout(ms); await L.settled(); await page.waitForTimeout(450); };
const planClick = async (x, y) => { await inPage(([x, y]) => { window.bimcraftPlan.move([x, y]); window.bimcraftPlan.click([x, y]); }, [x, y]); await page.waitForTimeout(250); await L.settled(); };
const model = () => inPage(() => { const S = window.bimcraftPlan.state; return { walls: S.data.walls.map((w) => ({ guid: w.guid, id: w.id, h: w.height, len: w.len, a: w.a, base: w.baseOffset })), openings: S.data.openings.map((o) => ({ guid: o.guid, id: o.id, sill: o.sill, offset: o.offset, width: o.width, height: o.height })), n: window.bimcraftRes.api.ed().changes.length }; });
const figs = (where = 'elev') => inPage((w) => window.bimcraftTempDimViews.list(w), where);
const ids = (list) => list.map((d) => d.id).sort().join();
const status = () => inPage(() => document.querySelector('[data-status]')?.textContent || '');
async function press(id, where = 'elev') {
  const d = (await figs(where)).find((x) => x.id === id);
  if (!d) throw new Error('no figure ' + id + ' in ' + where);
  await page.mouse.click(d.x, d.y);
  await page.waitForTimeout(250);
  return d;
}
async function type(id, text, where = 'elev', key = 'Enter') {
  await press(id, where);
  const input = await page.$('[data-tdim-input="' + id + '"]');
  if (!input) throw new Error('no field for ' + id);
  await page.keyboard.type(text);
  await page.keyboard.press(key);
  await wait(700);
}
/** A real click in the middle of (fx, fy of) an element of the open view. */
async function evClick(sel, fx = 0.5, fy = 0.5) {
  const b = await page.locator(sel).first().boundingBox();
  await page.mouse.click(b.x + b.width * fx, b.y + b.height * fy);
  await page.waitForTimeout(500);
}
const undo = async () => { await inPage(() => document.querySelector('[data-undo]').click()); await wait(900); };
let code = 1;
try {
  await L.newBuilding({ name: 'Figures', levels: 2, height: '3000 mm' });
  await inPage(() => document.querySelector('[data-model-layout="plan"]').click()); await wait();   // the whole pane for the elevation (split: its drawing is below the fold)
  await page.getByText('No thanks').click().catch(() => {});
  await L.tool('wall');
  await L.frame(-2000, -4000, 8000, 4000);
  await planClick(0, 0); await planClick(6000, 0);
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await L.tool('window'); await planClick(2500, 0);
  await L.tool('select');
  let M = await model();
  ok(M.walls.length === 1 && M.openings.length === 1, 'one wall with one window, two levels', JSON.stringify(M));
  const sill0 = M.openings[0].sill, W = M.walls[0], O = M.openings[0];

  console.log('== 1. elevation: the window\'s figures');
  await inPage(() => window.bimcraftElevEdit.open('elevation:south')); await wait();
  ok((await figs()).length === 0, 'nothing picked: no figures');
  await evClick('[data-ev-opening]');
  let F = await figs();
  const val = (id) => F.find((d) => d.id === id)?.value;
  ok(ids(F) === 'fromend,fromstart,head,height,sill,width', 'click the window: sill, head, width, height and both ends', ids(F));
  ok(val('sill') === sill0 && val('head') === sill0 + O.height && val('width') === O.width && val('height') === O.height, 'their values are the window\'s', JSON.stringify(F.map((d) => [d.id, d.value])));
  await L.shot('1-elevation');

  console.log('== 2. type a sill');
  let n = (await model()).n;
  await type('sill', '1050');
  M = await model();
  ok(M.openings[0].sill === 1050 && M.n === n + 1, 'sill 1050, one change', JSON.stringify([M.openings[0].sill, M.n - n]));
  F = await figs();
  ok(val('sill') === 1050, 'the figure follows', String(val('sill')));
  await undo();
  M = await model();
  ok(M.openings[0].sill === sill0, 'one Undo restores it', String(M.openings[0].sill));
  await evClick('[data-ev-opening]');
  n = (await model()).n;
  await type('sill', '1234', 'elev', 'Escape');
  M = await model();
  ok(M.openings[0].sill === sill0 && M.n === n && !(await page.$('[data-tdim-input]')), 'Esc leaves it as it was');
  // a drag that starts on a figure neither opens it nor moves the window
  F = await figs();
  const s = F.find((d) => d.id === 'sill');
  await page.mouse.move(s.x, s.y); await page.mouse.down(); await page.mouse.move(s.x + 60, s.y, { steps: 5 }); await page.mouse.up(); await wait();
  M = await model();
  ok(!(await page.$('[data-tdim-input]')) && M.n === n, 'a drag on a figure does nothing');
  // dragging the window still moves it, and the figures come back at the new place
  const b = await page.locator('[data-ev-opening]').first().boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2 + 40, b.y + b.height / 2, { steps: 6 });
  await page.waitForTimeout(400);
  ok((await figs()).length === 0, 'the figures step aside while dragging');
  await page.mouse.up(); await wait(900);
  M = await model(); F = await figs();
  ok(M.openings[0].offset > O.offset && F.length === 6, 'the drag moved the window; the figures show again', JSON.stringify([M.openings[0].offset, F.length]));
  await undo();
  // the plan's Properties read the typed sill
  await evClick('[data-ev-opening]');
  await type('sill', '1050');
  await inPage(() => window.bimcraftElevEdit.close()); await wait();
  await inPage((id) => window.bimcraftRes.api.host.select([window.bimcraftRes.api.kb() + id]), O.id); await wait();
  const prop = await inPage(() => document.querySelector('[data-mp-osill]')?.value || '');
  ok(/1[,. ]?050/.test(prop), 'on the plan, Properties › Sill reads 1050', prop);
  await undo();

  console.log('== 3. the wall: height, top, pinned');
  await inPage(() => window.bimcraftElevEdit.open('elevation:south')); await wait();
  await evClick('[data-ev-wall]', 0.93, 0.5);
  F = await figs();
  ok(ids(F) === 'baselevel,baseoffset,height,length,toplevel', 'click the wall: height, base, top level and length', ids(F));
  ok(/Level 2/.test(F.find((d) => d.id === 'toplevel').text), 'the top level is named', F.find((d) => d.id === 'toplevel').text);
  await press('toplevel');
  ok(!(await page.$('[data-tdim-input]')) && /Properties/.test(await status()), 'a name is not typed: the status says where to change it', await status());
  await type('height', '2800');
  M = await model();
  ok(M.walls[0].h === 2800, 'the new height', String(M.walls[0].h));
  await L.shot('3-wall');
  await undo();
  await inPage(() => window.bimcraftElevEdit.close()); await wait();
  await inPage((id) => window.bimcraftRes.api.host.select([window.bimcraftRes.api.kb() + id]), W.id); await wait();
  await inPage(() => window.bimcraftModify.pinPicked(true)); await wait(900);
  // what the Properties Length field says for a pinned wall
  await page.fill('[data-mp-len]', '7000'); await page.press('[data-mp-len]', 'Enter'); await wait(900);
  const fromProps = await status();
  await inPage(() => window.bimcraftElevEdit.open('elevation:south')); await wait();
  await evClick('[data-ev-wall]', 0.93, 0.5);
  n = (await model()).n;
  await type('length', '7000');
  M = await model();
  const fromFig = await status();
  ok(/pinned/i.test(fromFig) && fromFig === fromProps && Math.abs(M.walls[0].len - W.len) < 0.01 && M.n === n, 'pinned: refused with the Properties field\'s own message', JSON.stringify([fromProps, fromFig]));
  await inPage(() => window.bimcraftElevEdit.close()); await wait();
  await inPage((id) => window.bimcraftRes.api.host.select([window.bimcraftRes.api.kb() + id]), W.id); await wait();
  await inPage(() => window.bimcraftModify.pinPicked(false)); await wait(900);

  console.log('== level lines');
  await inPage(() => window.bimcraftElevEdit.open('elevation:south')); await wait();
  await evClick('[data-ev-level] >> nth=0', 0.97, 0.5);
  F = await figs();
  ok(F.length === 1 && ['below', 'above'].includes(F[0].id) && F[0].value === 3000, 'a level line: the distance to the next one', JSON.stringify(F.map((d) => [d.id, d.value])));
  await inPage(() => window.bimcraftElevEdit.close()); await wait();

  console.log('== 4. section');
  await L.tool('section'); await L.frame(-2000, -4000, 8000, 4000);
  await planClick(-1000, -500); await planClick(7000, -500);
  await L.tool('select'); await wait();
  let sec = await inPage(() => window.bimcraftRes.state.secs.find((x) => x.kind === 'section')?.guid);
  await inPage((g) => window.bimcraftElevEdit.open('section:' + g), sec); await wait();
  if (!(await page.$('[data-ev-opening]'))) {   // it looks the other way: draw it from the other end
    await inPage(() => window.bimcraftElevEdit.close()); await undo();
    await L.tool('section'); await planClick(7000, -500); await planClick(-1000, -500); await L.tool('select'); await wait();
    sec = await inPage(() => window.bimcraftRes.state.secs.find((x) => x.kind === 'section')?.guid);
    await inPage((g) => window.bimcraftElevEdit.open('section:' + g), sec); await wait();
  }
  await evClick('[data-ev-opening]');
  F = await figs();
  ok(ids(F) === 'fromend,fromstart,head,height,sill,width', 'section: the window\'s figures', ids(F));
  await evClick('[data-ev-wall]', 0.93, 0.5);
  F = await figs();
  ok(F.some((d) => d.id === 'height') && F.some((d) => d.id === 'length'), 'section: the wall\'s figures', ids(F));
  await L.shot('4-section');
  await inPage(() => window.bimcraftElevEdit.close()); await wait();

  console.log('== 5. 3D');
  await inPage(() => document.querySelector('[data-model-layout="split"]').click()); await wait(1200);
  await inPage(() => window.bimcraftRes.api.host.viewer().view('front')); await wait(1500);
  await inPage((id) => window.bimcraftRes.api.host.select([window.bimcraftRes.api.kb() + id]), O.id); await wait(1200);
  F = await figs('d3');
  ok(['sill', 'head', 'width', 'height', 'fromstart', 'fromend'].every((k) => F.some((d) => d.id === k)), 'the picked window\'s figures lie on the wall', ids(F));
  const box = await page.locator('[data-canvas-wrap] canvas').first().boundingBox();
  ok(F.every((d) => d.x > box.x && d.x < box.x + box.width && d.y > box.y && d.y < box.y + box.height), 'inside the 3D view');
  const fs0 = F.find((d) => d.id === 'fromstart'), fe0 = F.find((d) => d.id === 'fromend');
  ok(fs0.x < fe0.x, 'seen from the front, the start end is on the left', JSON.stringify([fs0.x, fe0.x]));
  await L.shot('5-3d');
  n = (await model()).n;
  const delta = 1000 - fs0.value;
  await type('fromstart', '1000', 'd3');
  M = await model(); F = await figs('d3');
  ok(Math.abs(M.openings[0].offset - (O.offset + delta)) < 0.5 && M.n === n + 1, 'typing the distance to the wall end moves the window, one change', JSON.stringify([O.offset, M.openings[0].offset, fs0.value]));
  ok(F.find((d) => d.id === 'fromstart')?.value === 1000, 'the 3D figure reads 1000 afterwards', JSON.stringify(F.map((d) => [d.id, d.value])));
  await undo();
  // the camera moving hides them, at rest they are back
  await inPage((id) => window.bimcraftRes.api.host.select([window.bimcraftRes.api.kb() + id]), O.id); await wait(1200);
  ok((await figs('d3')).length > 0, 'picked again after the Undo');
  const moving = await inPage(async () => { const v = window.bimcraftRes.api.host.viewer(); let seen = 99; for (let i = 0; i < 8; i++) { v.camera.position.x += 0.2; v.camera.updateMatrixWorld(); v.render(); await new Promise((r) => setTimeout(r, 90)); seen = Math.min(seen, window.bimcraftTempDimViews.list('d3').length); } return seen; });
  await page.waitForTimeout(900);
  ok(moving === 0 && (await figs('d3')).length > 0, 'gone while the view moves, back when it rests', String(moving));
  // the switch: 3D only
  await inPage(() => [...document.querySelectorAll('[data-tdim-switch]')].find((x) => x.offsetParent).click()); await page.waitForTimeout(300);
  ok(await inPage(() => document.querySelectorAll('[data-tdim-menu] [data-tdim-kind]').length) === 3, 'the switch has Floor plans, Elevations and sections, 3D view');
  await L.shot('6-switch');
  await page.click('[data-tdim-menu] [data-tdim-kind="d3"]'); await page.waitForTimeout(600);
  await page.keyboard.press('Escape');
  ok((await figs('d3')).length === 0 && !(await page.$('[data-tdim-menu]')), '3D off: no figures in 3D');
  await inPage((id) => window.bimcraftRes.api.host.select([window.bimcraftRes.api.kb() + id]), W.id); await wait();
  const plan = await inPage(() => window.bimcraftTempDims.list().map((d) => d.id));
  ok(plan.length > 0 && (await figs('d3')).length === 0, 'the plan\'s figures work as before', JSON.stringify(plan));
  ok(await inPage(() => JSON.parse(localStorage.getItem('bimcraft.tdim')).d3 === false), 'the choice is kept');
  await inPage(() => [...document.querySelectorAll('[data-tdim-switch]')].find((x) => x.offsetParent).click());
  await page.click('[data-tdim-menu] [data-tdim-kind="plan"]'); await page.waitForTimeout(300);
  ok((await inPage(() => window.bimcraftTempDims.list().length)) === 0, 'Floor plans off: no plan figures');
  await page.click('[data-tdim-menu] [data-tdim-kind="plan"]'); await page.click('[data-tdim-menu] [data-tdim-kind="d3"]'); await page.keyboard.press('Escape'); await page.waitForTimeout(900);
  ok((await figs('d3')).length > 0, '3D on again');
  // the 3D view alone (Draw off)
  await inPage(() => document.querySelector('[data-model-layout="3d"]').click()); await wait(1500);
  await inPage((id) => window.bimcraftRes.api.host.select([window.bimcraftRes.api.kb() + id]), O.id); await wait(1500);
  F = await figs('d3');
  ok(F.some((d) => d.id === 'sill'), 'with the 3D view alone too', ids(F));
  ok(await inPage(() => [...document.querySelectorAll('[data-tdim-switch]')].some((x) => x.offsetParent)), 'and its toolbar has the switch');
  await L.shot('7-3d-alone');
  await inPage(() => localStorage.removeItem('bimcraft.tdim'));
  code = L.done();
} catch (e) { console.error(e); await L.shot('zz-error'); code = 1; }
await L.close();
process.exit(code);
