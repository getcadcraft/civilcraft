#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-apps.mjs — MW.1614: the plan and drawing views in a real browser, inside the test host (apps-host.mjs); MW.1650: the 3D view
 * (--only=3d runs just that part; its screenshots go beside the others).
 *   node tools/mcp/test/browser-apps.mjs [--shots dir]
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { launch } from '../../gpu-remote/browser.mjs';
import { startHost } from './apps-host.mjs';
import { fixtures } from './apps-fixtures.mjs';

const at = process.argv.indexOf('--shots');
const SHOTS = at > 0 ? process.argv[at + 1] : 'tmp/mw1614-shots';
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d).slice(0, 500) + ')' : '')); } };

const DIR = fixtures();
const host = await startHost(DIR);
const browser = await launch();
const errors = [];
// another origin, for a message that must be dropped
const other = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<script>parent.frames[0].postMessage({jsonrpc:"2.0",method:"ui/notifications/tool-result",params:{structuredContent:{v:1,kind:"plan",g:[],o:[],layers:[],levels:[],box:[0,0,1,1],level:"x"}}},"*");parent.postMessage("sent","*")</script>'); });
await new Promise((r) => other.listen(0, '127.0.0.1', r));

async function open(tool, args, { width = 900, extra = '' } = {}) {
  const page = await browser.newPage({ viewport: { width, height: 800 } });
  const net = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', (r) => { if (r.frame() !== page.mainFrame()) net.push(r.url()); });
  await page.goto(host.url(tool, args, extra));
  const frame = await (await page.waitForSelector('#view')).contentFrame();
  await frame.waitForSelector('#cc-stage[data-ready="1"]', { timeout: 60000 });
  return { page, frame, net };
}
/** Page pixel of a point in the drawing's coordinates. */
async function pixel(v, x, y) {
  const p = await v.frame.evaluate(([x, y]) => { const s = document.getElementById('cc-svg'), m = s.getScreenCTM(), q = new DOMPoint(x, y).matrixTransform(m); return [q.x, q.y]; }, [x, y]);
  const b = await (await v.page.$('#view')).boundingBox();
  return [b.x + 1 + p[0], b.y + 1 + p[1]];
}
const click = async (v, x, y) => { const [px, py] = await pixel(v, x, y); await v.page.mouse.click(px, py); };
const box = (v) => v.frame.evaluate(() => document.getElementById('cc-svg').getAttribute('viewBox'));
const count = (v) => v.frame.evaluate(() => [...document.querySelectorAll('#cc-svg g[data-layer]')].filter((g) => g.style.display !== 'none').reduce((n, g) => n + g.querySelectorAll('path,text').length, 0));
const read = (v) => v.frame.textContent('#cc-read');

/** The 3D canvas: every 7th pixel, and how much of it is not the background. */
const shot = (v) => v.frame.evaluate(() => {
  const c = document.getElementById('cc-gl'), gl = c.getContext('webgl'), w = c.width, h = c.height, a = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, a);
  const bg = [a[0], a[1], a[2]];
  let hash = 0, filled = 0, n = 0;
  for (let i = 0; i < a.length; i += 28) { n++; hash = (hash * 31 + a[i] + a[i + 1] * 3 + a[i + 2] * 7) | 0; if (Math.abs(a[i] - bg[0]) + Math.abs(a[i + 1] - bg[1]) + Math.abs(a[i + 2] - bg[2]) > 6) filled++; }
  const mid = (Math.floor(h / 2) * w + Math.floor(w / 2)) * 4;
  return { hash, filled: filled / n, mid: [a[mid], a[mid + 1], a[mid + 2]] };
});
const settle = (v) => v.page.waitForTimeout(250);
/** Clicks the middle of the stage (or an offset from it, in parts of its size) and returns the info line. */
async function tap(v, fx = 0, fy = 0) {
  const b = await (await v.frame.$('#cc-stage')).boundingBox();
  await v.page.mouse.click(b.x + b.width * (0.5 + fx), b.y + b.height * (0.5 + fy));
  await settle(v);
  return (await v.frame.isVisible('#cc-info')) ? v.frame.textContent('#cc-info') : '';
}

async function model3d() {
  const v = await open('model_show', { file: 'house.ifc' });
  await settle(v);
  const first = await shot(v);
  ok(first.filled > 0.04, '3D: the model appears (' + (first.filled * 100).toFixed(1) + ' % of the view)', first);
  ok((await v.frame.isVisible('#cc-side')) && (await v.frame.locator('#cc-side input[type=checkbox]').count()) === 9, '3D: lists of levels and kinds with ticks (3 levels, 6 kinds)', await v.frame.textContent('#cc-side'));
  await v.page.screenshot({ path: SHOTS + '/model.png' });
  const idle = await v.frame.getAttribute('#cc-stage', 'data-draws');
  await v.page.waitForTimeout(600);
  ok((await v.frame.getAttribute('#cc-stage', 'data-draws')) === idle, '3D: nothing is redrawn while nothing changes (' + idle + ' frames)');
  const b = await (await v.frame.$('#cc-stage')).boundingBox(), cx = b.x + b.width / 2, cy = b.y + b.height / 2;
  const drag = async (button) => { await v.page.mouse.move(cx, cy); await v.page.mouse.down({ button }); await v.page.mouse.move(cx + 90, cy + 40, { steps: 5 }); await v.page.mouse.up({ button }); await settle(v); };
  await drag('left');
  const turned = await shot(v);
  await v.frame.click('[data-do=fit]'); await settle(v);
  ok(turned.hash !== first.hash && (await shot(v)).hash === first.hash, '3D: a drag turns the model and Fit brings the view back');
  await drag('right');
  ok((await shot(v)).hash !== first.hash, '3D: a right drag moves it');
  await v.frame.click('[data-do=fit]'); await settle(v);
  await v.page.mouse.move(cx, cy); await v.page.mouse.wheel(0, -500); await settle(v);
  ok((await shot(v)).filled > first.filled * 1.2, '3D: the wheel zooms in');
  await v.frame.click('[data-do=persp]'); await v.frame.click('[data-do=fit]'); await settle(v);
  const flat = await shot(v);
  ok((await v.frame.getAttribute('[data-do=persp]', 'aria-pressed')) === 'false' && flat.hash !== first.hash && flat.filled > 0.04, '3D: the parallel view');
  await v.frame.click('[data-do=persp]');

  await v.frame.selectOption('[data-do=view]', 'top'); await settle(v);
  const top = await shot(v), roof = await tap(v);
  // the roof's color is the model's dark gray (92, 95, 97), lit from above
  const k = top.mid.map((c, i) => c / [92, 95, 97][i]);
  ok(/^Roof: /.test(roof) && Math.max(...k) - Math.min(...k) < 0.08 && k[0] > 0.6 && k[0] <= 1.02, '3D: the Top view shows the roof from above, in its color, and a click says Roof', [roof, top.mid, k]);
  await v.page.screenshot({ path: SHOTS + '/model-top.png' });
  await v.frame.click('#cc-info');
  await v.page.keyboard.press('Escape'); await settle(v);
  ok(!(await v.frame.isVisible('#cc-info')), '3D: Esc clears the pick');
  await v.frame.click('#cc-side label:has-text("Roofs") input'); await settle(v);
  const noRoof = await shot(v), under = await tap(v);
  ok(noRoof.hash !== top.hash && noRoof.mid.join() !== top.mid.join() && !/^Roof/.test(under), '3D: unticking Roofs takes the roof away', [top.mid, noRoof.mid, under]);
  await v.frame.click('#cc-side label:has-text("Roofs") input');

  const all = +(await v.frame.getAttribute('#cc-stage', 'data-shown'));
  await v.frame.click('#cc-side .lv:has-text("Level 1") button'); await settle(v);
  const ticked = await v.frame.$$eval('#cc-side .lv', (rows) => rows.filter((r) => r.querySelector('input').checked).map((r) => r.querySelector('span').textContent));
  const one = +(await v.frame.getAttribute('#cc-stage', 'data-shown'));
  ok(JSON.stringify(ticked) === '["Level 1"]' && one > 0 && one < all, '3D: "Only this level" leaves one level (' + one + ' of ' + all + ' elements)', ticked);
  for (const row of await v.frame.$$('#cc-side .lv input')) if (!(await row.isChecked())) await row.click();

  await v.frame.click('[data-do=cut]'); await settle(v);
  const cutShot = await shot(v), cutPick = await tap(v);
  ok((await v.frame.inputValue('[data-do=cutat]')) === '500' && cutShot.hash !== top.hash && !/^Roof/.test(cutPick), '3D: cut at mid height, the roof is gone and a point on it no longer picks it', [cutPick]);
  await v.frame.$eval('[data-do=cutat]', (r) => { r.value = '650'; r.dispatchEvent(new Event('input')); }); await settle(v);
  await v.page.screenshot({ path: SHOTS + '/model-cut.png' });
  await v.frame.click('[data-do=cut]'); await v.page.keyboard.press('Escape'); await settle(v);
  ok((await shot(v)).hash === top.hash, '3D: without the cut the whole model is back');

  await v.frame.click('#cc-side label:has-text("Roofs") input');
  await v.frame.selectOption('[data-do=view]', 'front'); await settle(v);
  let wall = '';
  for (let x = -0.3; x <= 0.3 && !/^Wall: /.test(wall); x += 0.04) for (let y = -0.08; y <= 0.08 && !/^Wall: /.test(wall); y += 0.03) wall = await tap(v, x, y);
  ok(/^Wall: .+ +· +Level 1$/.test(wall), '3D: a click on a wall says Wall and its level', wall);
  await v.page.screenshot({ path: SHOTS + '/model-picked.png' });
  await v.frame.click('[data-do=ask]');
  await v.page.waitForFunction(() => window.received.length === 1);
  const msg = await v.page.evaluate(() => window.received[0]);
  ok(msg.role === 'user' && /^Tell me about the wall ".+" on Level 1 \(element #\d+\)$/.test(msg.content[0].text), '3D: Ask about this names the wall with its id and level', msg.content);

  await v.frame.click('[data-do=fit]'); await settle(v);
  const before = await shot(v);
  await v.frame.focus('#cc-stage');
  await v.page.keyboard.press('ArrowRight'); await settle(v);
  const arrowed = await shot(v);
  await v.page.keyboard.press('f'); await settle(v);
  const back = await shot(v);
  await v.page.keyboard.press('+'); await settle(v);
  const plus = await shot(v);
  await v.page.keyboard.press('-'); await settle(v);
  ok(arrowed.hash !== before.hash && back.hash === before.hash && plus.filled > back.filled, '3D: arrows turn, F fits, + and - zoom', [before.filled, plus.filled]);
  const reached = new Set();
  await v.frame.focus('[data-do=fit]');
  for (let i = 0; i < 30; i++) { reached.add(await v.frame.evaluate(() => { const e = document.activeElement; return e.getAttribute('data-do') || (e.getAttribute('data-only') !== null ? 'only' : e.type || e.id); })); await v.page.keyboard.press('Tab'); }
  ok(['fit', 'view', 'persp', 'panel', 'cut', 'ask', 'cc-stage', 'checkbox', 'only'].every((n) => reached.has(n)), '3D: Tab reaches every control', [...reached]);
  const outline = await v.frame.evaluate(() => { document.querySelector('[data-do=fit]').focus(); return getComputedStyle(document.activeElement).outlineStyle; });
  ok(outline !== 'none', '3D: the focus shows', outline);
  ok(v.net.length === 1 && /\/view\?uri=/.test(v.net[0]), '3D: the frame requested nothing but the page', v.net);

  // a large model's answer: an element sent as its box, and the line that says so
  await v.page.evaluate(() => {
    const r = JSON.parse(JSON.stringify(window.toolResult)), d = r.structuredContent;
    d.tiles = 1; d.simplified = 1; d.ground = []; d.g = [{ i: 7, l: 0, k: 0, n: 'Block', c: 'IfcWall', r: [200, 60, 60, 255], b: [0, 0, 0, 20000, 9000, 20000] }]; d.box = [20000, 9000, 20000];
    send({ jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: r });
  });
  await v.frame.waitForFunction(() => document.getElementById('cc-stage').getAttribute('data-shown') === '1');
  await settle(v);
  const block = await tap(v);
  ok((await v.frame.textContent('#cc-note')) === 'Large model: 1 of 48 elements are shown as boxes.' && /^Wall: Block/.test(block), '3D: a box element is drawn and picked, and the large-model line shows', [await v.frame.textContent('#cc-note'), block]);
  // an answer with no model data (too large even as boxes): the picture and the words
  await v.page.evaluate(() => {
    const r = JSON.parse(JSON.stringify(window.toolResult));
    r.structuredContent = { kind: 'model', tooLarge: true };
    send({ jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: r });
  });
  await settle(v);
  ok((await v.frame.isVisible('#cc-pic')) && !(await v.frame.isVisible('#cc-nogl')) && (await v.frame.textContent('#cc-note')).includes('house.ifc: 2 levels'), '3D: an answer without model data shows the picture and the summary');
  await v.page.close();

  const n = await open('model_show', { file: 'house.ifc' }, { width: 340, extra: '&theme=dark' });
  await settle(n);
  const dark = await n.frame.evaluate(() => ({ theme: document.documentElement.getAttribute('data-theme'), over: document.documentElement.scrollWidth > document.documentElement.clientWidth, stage: document.getElementById('cc-stage').getBoundingClientRect(), side: document.getElementById('cc-side').hidden, width: document.documentElement.clientWidth }));
  const ds = await shot(n);
  ok(dark.theme === 'dark' && dark.width <= 325 && !dark.over && dark.stage.height > 200 && dark.side && ds.filled > 0.04, '3D: at 320 px wide, dark from the host: nothing runs over, the lists are folded away', [dark, ds.filled]);
  await n.page.screenshot({ path: SHOTS + '/model-narrow-dark.png' });
  await n.frame.evaluate(() => {
    const s = document.getElementById('cc-stage'); s.setPointerCapture = () => {};
    const r = s.getBoundingClientRect(), y = r.top + r.height / 2, m = r.left + r.width / 2, ev = (type, id, x) => s.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
    ev('pointerdown', 1, m - 30); ev('pointerdown', 2, m + 30); ev('pointermove', 1, m - 70); ev('pointermove', 2, m + 70); ev('pointerup', 1, m - 70); ev('pointerup', 2, m + 70);
  });
  await settle(n);
  ok((await shot(n)).filled > ds.filled * 1.15, '3D: two fingers zoom', [ds.filled, (await shot(n)).filled]);
  await n.page.close();

  // no WebGL in this browser
  const off = await browser.newPage({ viewport: { width: 700, height: 800 } });
  off.on('pageerror', (e) => errors.push(e.message));
  await off.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/.test(t) ? null : g.call(this, t, ...a); }; });
  await off.goto(host.url('model_show', { file: 'house.ifc' }));
  const of = await (await off.waitForSelector('#view')).contentFrame();
  await of.waitForFunction(() => { const i = document.getElementById('cc-pic'); return i && !i.hidden && i.naturalWidth > 0; }, null, { timeout: 60000 });
  ok((await of.textContent('#cc-nogl')) === '3D cannot be drawn here.' && (await of.isVisible('#cc-pic')) && !(await of.isVisible('#cc-bar')), '3D: with WebGL switched off the picture and one line are shown');
  await off.screenshot({ path: SHOTS + '/model-no-webgl.png' });
  await off.close();
}

const only3d = process.argv.includes('--only=3d');
try {
  if (!only3d) {
  const v = await open('plan_show', { file: 'house.ifc' });
  const n0 = await count(v);
  ok(n0 > 50 && (await v.frame.textContent('#cc-labels')).includes('101 Room 1'), 'the plan appears in the frame (' + n0 + ' shapes, room names on it)');
  await v.page.screenshot({ path: SHOTS + '/plan.png' });
  const b0 = await box(v);
  await v.page.mouse.move(450, 300); await v.page.mouse.wheel(0, -400);
  await v.page.waitForTimeout(200);
  const b1 = await box(v);
  await v.frame.click('[data-do=fit]');
  ok(+b1.split(' ')[2] < +b0.split(' ')[2] * 0.8 && (await box(v)) === b0, 'the wheel zooms in and Fit brings the whole plan back', [b0, b1]);
  await v.page.mouse.move(450, 300); await v.page.mouse.down(); await v.page.mouse.move(520, 340, { steps: 4 }); await v.page.mouse.up();
  ok((await box(v)) !== b0, 'a drag pans');
  await v.frame.click('[data-do=fit]');

  await v.frame.selectOption('[data-do=level]', 'Level 2');
  await v.frame.waitForFunction(() => document.querySelector('#cc-labels') && document.querySelector('#cc-labels').childElementCount === 0, null, { timeout: 30000 });
  ok((await v.frame.inputValue('[data-do=level]')) === 'Level 2', 'a second level through view_data');
  await v.frame.selectOption('[data-do=level]', 'Level 1');
  await v.frame.waitForFunction(() => document.querySelector('#cc-labels') && document.querySelector('#cc-labels').childElementCount === 5);

  const layer = (name) => v.frame.evaluate((n) => { const g = document.querySelector('#cc-svg g[data-layer="' + n + '"]'); return [g.querySelectorAll('path').length, g.style.display]; }, name);
  await v.frame.click('[data-do=layers]');
  const before = await count(v), doors = await layer('Doors');
  await v.frame.click('#cc-layers label:has-text("Doors") input');
  const after = await count(v);
  ok(doors[0] > 0 && after === before - doors[0] && (await layer('Doors'))[1] === 'none', 'a layer ticked off takes its lines away', [before, after, doors[0]]);
  await v.frame.click('#cc-layers label:has-text("Doors") input');
  await v.frame.click('[data-do=layers]');

  // two corners of the outer walls: the model's wall 1 is 7000 mm; its outer face runs from x -92.075 to 7092.075 at y -92.075
  const half = 184.15 / 2, q = 2;
  await v.frame.click('[data-do=measure]');
  await click(v, -half * q, half * q);
  await click(v, (7000 + half) * q, half * q);
  const text = await read(v);
  const dist = Number((/Distance ([\d.]+) mm/.exec(text) || [])[1]);
  ok(Math.abs(dist - (7000 + 184.15)) <= 1, 'Measure between two wall corners: the model\'s distance within 1 mm (' + dist + ' for ' + (7000 + 184.15) + ')', text);
  await v.page.keyboard.press('Escape');
  ok((await v.frame.getAttribute('[data-do=measure]', 'aria-pressed')) === 'false', 'Esc ends Measure');

  // the middle of room 101 (seed 3505, 3521)
  await click(v, 2000 * q, -2000 * q);
  const info = await v.frame.textContent('#cc-info');
  ok(/Room: 101 Room 1/.test(info) && /Area: 46\.8 m²/.test(info), 'a click on a room marks it and shows name and area', info);
  await v.frame.click('[data-do=ask]');
  await v.page.waitForFunction(() => window.received.length === 1);
  const msg = await v.page.evaluate(() => window.received[0]);
  ok(msg.role === 'user' && msg.content[0].text === 'Tell me about room 101 Room 1, 46.8 m²', 'Ask about this sends the question naming the room', msg);
  await v.page.screenshot({ path: SHOTS + '/plan-picked.png' });
  ok(v.net.length === 1 && /\/view\?uri=/.test(v.net[0]), 'the frame fetched nothing but the page itself', v.net);

  const held = await v.frame.evaluate(() => document.querySelectorAll('#cc-svg path').length);
  await v.page.evaluate((u) => new Promise((done) => { window.addEventListener('message', (e) => { if (e.data === 'sent') done(); }); const f = document.createElement('iframe'); f.src = u; document.body.appendChild(f); }), 'http://127.0.0.1:' + other.address().port + '/');
  await v.page.waitForTimeout(300);
  ok((await v.frame.evaluate(() => document.querySelectorAll('#cc-svg path').length)) === held && (await v.frame.evaluate(() => document.querySelector('#cc-labels').childElementCount)) === 5, 'a message from another origin changes nothing');
  await v.page.close();

  const n = await open('plan_show', { file: 'house.ifc' }, { width: 340, extra: '&theme=dark' });
  const dark = await n.frame.evaluate(() => ({ theme: document.documentElement.getAttribute('data-theme'), bg: getComputedStyle(document.body).backgroundColor, over: document.documentElement.scrollWidth > document.documentElement.clientWidth, stage: document.getElementById('cc-stage').getBoundingClientRect().height }));
  ok(dark.theme === 'dark' && dark.bg !== 'rgb(255, 255, 255)' && !dark.over && dark.stage > 200, 'at 320 px wide, dark from the host: nothing runs over, the plan has room', dark);
  ok((await n.page.evaluate(() => window.size && window.size.height)) >= 420, 'the view tells the host the size it wants', await n.page.evaluate(() => window.size));
  await n.page.screenshot({ path: SHOTS + '/plan-narrow-dark.png' });
  // pinch with two touches
  const zb = await box(n);
  await n.frame.evaluate(() => {
    const s = document.getElementById('cc-stage'); s.setPointerCapture = () => {};
    const r = s.getBoundingClientRect(), ev = (type, id, x) => s.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: r.left + x, clientY: r.top + 100, bubbles: true }));
    ev('pointerdown', 1, 100); ev('pointerdown', 2, 160); ev('pointermove', 2, 240); ev('pointerup', 1, 100); ev('pointerup', 2, 240);
  });
  ok(+(await box(n)).split(' ')[2] < +zb.split(' ')[2], 'a pinch zooms');
  await n.page.close();

  const d = await open('drawing_show', { file: 'three.dxf' });
  const dn = await count(d);
  ok(dn === 5, 'drawing_show: the drawing appears (' + dn + ' shapes)');
  const bx = await box(d);
  await d.page.mouse.move(450, 300); await d.page.mouse.wheel(0, -400); await d.page.waitForTimeout(200);
  const zoomed = await box(d);
  await d.frame.click('[data-do=fit]');
  ok(+zoomed.split(' ')[2] < +bx.split(' ')[2] * 0.8 && (await box(d)) === bx, 'drawing: wheel zoom and Fit');
  await d.frame.click('[data-do=layers]');
  const names = await d.frame.$$eval('#cc-layers span', (s) => s.map((x) => x.textContent));
  ok(JSON.stringify(names) === '["Walls","Doors","Notes"]', 'drawing: the three layers', names);
  const walls = await d.frame.evaluate(() => document.querySelectorAll('#cc-svg g[data-layer="Walls"] path').length);
  await d.frame.click('#cc-layers label:has-text("Walls") input');
  ok(walls > 0 && (await count(d)) === dn - walls, 'drawing: a layer ticked off takes its lines away', [dn, walls, await count(d)]);
  await d.frame.click('#cc-layers label:has-text("Walls") input');
  await d.frame.click('[data-do=layers]');
  // the rectangle's corners, read from the page: bottom left and bottom right
  const c = await d.frame.evaluate(() => { const b = document.querySelector('#cc-svg g[data-layer="Walls"]').getBBox(); return [b.x, b.y, b.x + b.width, b.y + b.height]; });
  await d.frame.click('[data-do=measure]');
  await click(d, c[0], c[3]); await click(d, c[2], c[3]);
  const t2 = await read(d), dd = Number((/Distance ([\d.]+) units/.exec(t2) || [])[1]);
  ok(Math.abs(dd - 6000) <= 1, 'drawing: Measure between two corners is 6000 units within 1 (' + dd + ')', t2);
  await d.page.keyboard.press('Escape');
  await click(d, (c[0] + c[2]) / 2, c[3]);
  const di = await d.frame.textContent('#cc-info');
  ok(/Walls/.test(di) && /Length/.test(di), 'drawing: a click marks an object and shows its kind, layer and size', di);
  await d.frame.click('[data-do=ask]');
  await d.page.waitForFunction(() => window.received.length === 1);
  const dm = await d.page.evaluate(() => window.received[0].content[0].text);
  ok(/^Tell me about the .* on layer Walls/.test(dm), 'drawing: Ask about this names it', dm);
  ok((await d.frame.evaluate(() => document.querySelector('#cc-svg b'))) === null && (await d.frame.textContent('#cc-svg')).includes('<b>room</b>'), 'text from the file is shown as text, never as markup');
  ok(d.net.length === 1, 'drawing: the frame fetched nothing but the page itself', d.net);
  await d.page.screenshot({ path: SHOTS + '/drawing.png' });
  await d.page.close();

  // a large drawing comes in parts, which the view asks for
  const big = ['0', 'SECTION', '2', 'ENTITIES'];
  for (let i = 0; i < 9000; i++) big.push('0', 'LINE', '8', 'L' + (i % 4), '10', String((i % 100) * 60), '20', String(Math.floor(i / 100) * 60), '11', String((i % 100) * 60 + 40), '21', String(Math.floor(i / 100) * 60 + 40));
  big.push('0', 'ENDSEC', '0', 'EOF');
  fs.writeFileSync(path.join(DIR, 'big.dxf'), big.join('\n') + '\n');
  const g = await open('drawing_show', { file: 'big.dxf' });
  const parts = await g.page.evaluate(() => window.toolResult.structuredContent.tiles);
  const asked = await g.page.evaluate(() => window.fromView.filter((m) => m === 'tools/call').length);
  const segs = await g.frame.evaluate(() => document.querySelectorAll('#cc-svg g[data-layer] path').length);
  ok(parts > 1 && asked === parts - 1 && segs === 9000, 'a large drawing comes in ' + parts + ' parts: all 9000 lines drawn', [parts, asked, segs]);
  await g.page.close();
  }

  // ---------------- MW.1650: the model in 3D
  await model3d();
  ok(errors.length === 0, 'no page errors', errors);
} finally {
  await browser.close(); host.close(); other.close(); fs.rmSync(DIR, { recursive: true, force: true });
}
console.log('\nbrowser-apps: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
