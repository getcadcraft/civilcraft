// SPDX-License-Identifier: Apache-2.0
// MW.780 "Show me" in the lab: node tools/partcraft-test/browser-mw780.mjs [partcraft|modelcraft]
// on ws11a: tools/gpu-remote/run.sh --session mw780 --lab -- tools/partcraft-test/browser-mw780.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine } from '../gpu-remote/browser.mjs';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/mw780');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const browser = await launch({ webgl: true });
let limited = 0;
const problems = [];
const only = process.argv[2];

async function open(app, reducedMotion = 'no-preference') {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', reducedMotion });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(app + ': ' + e.message));
  page.on('console', (m) => { if (/status of 429|\b429\b/.test(m.text())) limited++; else if (m.type() === 'error' || /Show me:/.test(m.text())) problems.push(app + ': ' + m.text() + ' ' + (m.location()?.url || '')); });
  for (let i = 0; ; i++) {
    try {
      await page.goto('https://getcadcraft.com/lab/' + app, { waitUntil: 'load', timeout: 90000 });
      await page.waitForFunction((a) => window[a] && window.ccLessons?.state?.().lessons.length, app, { timeout: 60000 });
      break;
    } catch (e) { if (i >= 3) throw e; console.log('    (load retry ' + app + ': ' + e.message.split('\n')[0] + ')'); await page.waitForTimeout(45000); }
  }
  await page.evaluate((a) => localStorage.removeItem('cc-lessons:' + a), app);
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction((a) => window[a] && window.ccLessons?.state?.().lessons.length, app, { timeout: 90000 });
  await page.waitForTimeout(2500);
  return { ctx, page };
}
const cur = (page) => page.evaluate(() => window.ccLessons.state().current?.step || null);
async function start(page, id) {
  await page.evaluate(() => window.ccLessons.open());
  await page.evaluate((i) => window.ccLessons.start(i), id);
  await page.waitForTimeout(200);
  if (!(await cur(page))) await page.click(`[data-k="start-${id}"]`);   // finished earlier in this run: "Again"
  await page.waitForSelector('[data-k="showme"]', { timeout: 15000 });
}
async function skipTo(page, step) { for (let i = 0; i < 8 && (await cur(page)) !== step; i++) { await page.click('[data-k="skip"]'); await page.waitForTimeout(150); } }
/** press Show me and wait for the pointer to arrive */
async function showMe(page) {
  await page.click('[data-k="showme"]');
  await page.waitForSelector('svg[data-cc-pointer][data-arrived]', { timeout: 15000, state: 'attached' }).catch(() => {});
  return page.evaluate(() => {
    const s = document.querySelector('svg[data-cc-pointer]'); const say = document.querySelector('.cct-hint')?.textContent || '';
    if (!s) return { say };
    const x = +s.dataset.x, y = +s.dataset.y, el = document.elementFromPoint(x, y);
    const b = el?.closest('button, summary, a, input, label, [role="menuitem"]');
    return { x, y, say, pe: getComputedStyle(s).pointerEvents, arrow: s.querySelector('[data-cc-pointer-arrow]').getAttribute('transform'), tag: el?.tagName, on: b ? (b.dataset.cmd || b.dataset.tool || b.dataset.act || b.dataset.export || b.dataset.wsCommand || b.dataset.faceAction || b.textContent.trim().slice(0, 30)) : null };
  });
}
const snap = (page, app) => page.evaluate((a) => {
  const w = window[a];
  const doc = a === 'partcraft' ? JSON.stringify(w.part.features) : JSON.stringify([w.file().model ?? w.file(), w.model.version]);
  const undo = [...document.querySelectorAll('[data-cmd="undo"], [data-act="undo"], #btn-undo')].map((b) => b.disabled).join();
  return doc + '|' + undo;
}, app);
const shot = (page, n) => page.screenshot({ path: path.join(OUT, n + '.png') });

async function partcraft() {
  console.log('== partcraft');
  const { ctx, page } = await open('partcraft');
  await start(page, 'partcraft.first-part');
  let before = await snap(page, 'partcraft');
  let r = await showMe(page); await shot(page, 'pc1');
  ok(await cur(page) === 'sketch' && r.on === 'sketch' && r.pe === 'none', 'first lesson: pointer ends on Sketch', JSON.stringify(r));
  ok(await snap(page, 'partcraft') === before, 'design and Undo unchanged');
  await page.keyboard.press('Shift'); ok(!(await page.$('svg[data-cc-pointer]')), 'a key removes it');
  // click during the glide: pointer goes, the click still does its job
  await page.click('[data-k="showme"]');
  await page.waitForSelector('svg[data-cc-pointer]', { state: 'attached' });
  const gliding = await page.evaluate(() => !document.querySelector('svg[data-cc-pointer]').hasAttribute('data-arrived'));
  await page.click('[data-k="skip"]');
  ok(gliding && !(await page.$('svg[data-cc-pointer]')) && await cur(page) === 'solid', 'click during the glide removes the pointer and Skip still skips', String(gliding));
  // the Script workspace holds no Sketch button: Show me goes back to Design
  await start(page, 'partcraft.first-part');
  const moved = await page.evaluate(() => { try { window.partcraft.setWorkspace('script'); } catch (e) { return e.message; } return window.partcraft.workspace; });
  const step = await cur(page);
  r = await showMe(page); await shot(page, 'pc2');
  ok(await page.evaluate(() => window.partcraft.workspace) === 'design' && (r.on === 'sketch' || r.on === 'sketch.new'), 'from another workspace (' + moved + ', step ' + step + ') it opens Design and ends on the button', JSON.stringify(r));
  await page.evaluate(async () => {
    const url = (f) => performance.getEntriesByType('resource').map((e) => e.name).find((n) => new RegExp('/partcraft/[^?]*/' + f + '\\.js').test(n)) || '/assets/apps/partcraft/dev/' + f + '.js';
    const P = await import(url('part')), S = await import(url('sketch'));
    const part = P.newPart('Box'), sk = S.newSketch();
    S.addRect(sk, [-20, -20], [20, 20]);
    const f1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: f1.id, op: 'add', end: 'blind', depth: 20 });
    await window.partcraft.openText(P.toJSON(part), 'Box.partcraft.json');
  });
  await page.waitForTimeout(2500);
  await page.evaluate(() => window.partcraft.view.fit());
  await page.waitForTimeout(500);
  await start(page, 'partcraft.add-a-hole');
  before = await snap(page, 'partcraft');
  r = await showMe(page); await shot(page, 'pc3');
  const hit = await page.evaluate(([x, y]) => window.partcraft.view.pickAt(x, y, { planes: false })?.kind, [r.x, r.y]);
  ok(hit === 'face' && r.tag === 'CANVAS', 'click-a-face step ends on a face of the part', JSON.stringify(r) + ' ' + hit);
  ok(await snap(page, 'partcraft') === before, 'design unchanged');
  await page.mouse.click(r.x, r.y); await page.waitForTimeout(600);
  ok(!(await page.$('svg[data-cc-pointer]')) && await cur(page) === 'hole', 'clicking there picks the face and the step ticks', await cur(page));
  r = await showMe(page); await shot(page, 'pc4');
  console.log('    hole button: ' + JSON.stringify(r) + ' ' + JSON.stringify(await page.evaluate(() => { const b = document.querySelector('[data-face-action="hole"]'); if (!b) return null; const boxes = []; for (let p = b.parentElement; p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p); if (/auto|scroll/.test(s.overflowY + s.overflowX)) boxes.push([p.className, p.scrollHeight, p.clientHeight, p.scrollTop]); } const q = b.getBoundingClientRect(); return { at: [q.x, q.y], boxes }; })));
  if (/lies over/.test(r.say || '')) {   // a floating card is on the button: close it as the words say
    ok(true, 'covered button: the words say to close what lies over it');
    await page.getByRole('button', { name: 'No thanks' }).click(); await page.waitForTimeout(300);
    r = await showMe(page); await shot(page, 'pc4b');
  }
  ok(/hole/i.test(r.on || ''), 'hole step ends on Hole', JSON.stringify(r));
  await page.mouse.click(r.x, r.y); await page.waitForTimeout(2500);
  const c = await cur(page);
  ok(c === 'size' || c === 'through', 'a click where it points drills the hole', c);
  r = await showMe(page); await shot(page, 'pc5');
  ok(r.x !== undefined, c + ' step ends on the field or its row', JSON.stringify(r));
  await start(page, 'partcraft.round-edges'); await skipTo(page, 'edge');
  if (await cur(page) === 'edge') {
    r = await showMe(page); await shot(page, 'pc6');
    const k = await page.evaluate(([x, y]) => window.partcraft.view.pickAt(x, y, { planes: false })?.kind, [r.x, r.y]);
    ok(k === 'edge', 'edge step ends on an edge', k + ' ' + JSON.stringify(r));
  }
  await ctx.close();
  // every step of every lesson has a pointer or says what to do; on a ribbon layout the button's tab is opened
  const b = await open('partcraft');
  await b.page.goto('https://getcadcraft.com/lab/partcraft?workspace=pro-cad1', { waitUntil: 'load' });
  await b.page.waitForFunction(() => window.partcraft && window.ccLessons?.state?.().lessons.length, null, { timeout: 90000 });
  await b.page.waitForTimeout(3000);
  await sweep(b.page, 'partcraft');
  await start(b.page, 'partcraft.ready-to-print'); await skipTo(b.page, 'check');
  const tab0 = await b.page.evaluate(() => document.querySelector('[data-ws-tab][aria-selected="true"]')?.textContent.trim());
  r = await showMe(b.page); await shot(b.page, 'pc7');
  const tab1 = await b.page.evaluate(() => document.querySelector('[data-ws-tab][aria-selected="true"]')?.textContent.trim());
  ok(r.x !== undefined && r.on, 'ribbon layout: ends on the export command (tab ' + tab0 + ' -> ' + tab1 + ')', JSON.stringify(r));
  await b.ctx.close();
  const m = await open('partcraft', 'reduce');
  await start(m.page, 'partcraft.first-part');
  await m.page.click('[data-k="showme"]'); await m.page.waitForSelector('svg[data-cc-pointer]', { state: 'attached' });
  ok(await m.page.evaluate(() => { const s = document.querySelector('svg[data-cc-pointer]'); return s.hasAttribute('data-arrived') && s.querySelector('[data-cc-pointer-arrow]').getAttribute('transform') === `translate(${s.dataset.x} ${s.dataset.y})`; }), 'reduced motion: placed at once');
  await m.ctx.close();
}

async function sweep(page, app) {
  const lessons = await page.evaluate(() => window.ccLessons.state().lessons.map((l) => ({ id: l.id, n: l.steps })));
  for (const l of lessons) {
    await page.evaluate((i) => { window.ccLessons.stop(); window.ccLessons.start(i); window.ccLessons.open(); }, l.id);
    for (let i = 0; i < l.n; i++) {
      const step = await cur(page);
      if (!step) break;
      const r = await showMe(page);
      console.log('    ' + l.id + '/' + step + ' -> ' + (r.x === undefined ? 'words: ' + r.say : r.tag + ' ' + r.on + ' @' + Math.round(r.x) + ',' + Math.round(r.y) + (r.say ? ' "' + r.say + '"' : '')));
      if (r.x === undefined && !r.say) ok(false, l.id + '/' + step + ' has neither pointer nor words');
      // the sweep skips steps without doing them, so there is no solid: the words must not ask for a side of it
      if (app === 'partcraft' && /is in sight/.test(r.say || '')) ok(false, l.id + '/' + step + ': no solid yet, but asks for a face or edge', r.say);
      await page.keyboard.press('Shift');
      await page.click('[data-k="skip"]'); await page.waitForTimeout(150);
    }
  }
}

async function modelcraft() {
  console.log('== modelcraft');
  const { ctx, page } = await open('modelcraft');
  await start(page, 'modelcraft.first-model');
  let before = await snap(page, 'modelcraft');
  let r = await showMe(page); await shot(page, 'mc1');
  ok(await cur(page) === 'face' && r.on === 'rect' && r.pe === 'none', 'first lesson: pointer ends on Rectangle', JSON.stringify(r));
  ok(await snap(page, 'modelcraft') === before, 'design and Undo unchanged');
  await page.click('[data-k="showme"]'); await page.waitForSelector('svg[data-cc-pointer]', { state: 'attached' });
  await page.click('.mc-tools [data-tool="rect"]');
  ok(!(await page.$('svg[data-cc-pointer]')) && await page.evaluate(() => window.modelcraft.tools.name) === 'rect', 'click during the glide removes the pointer and picks the tool');
  r = await showMe(page);
  ok(r.x === undefined && /ground/i.test(r.say), 'rectangle tool on: says where to click', JSON.stringify(r));
  const box = await page.evaluate(() => { const b = window.modelcraft.ui.over.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; });
  await page.mouse.click(box.x + box.w * 0.35, box.y + box.h * 0.65); await page.mouse.move(box.x + box.w * 0.55, box.y + box.h * 0.6, { steps: 4 }); await page.mouse.click(box.x + box.w * 0.55, box.y + box.h * 0.6);
  await page.waitForTimeout(500);
  ok(await cur(page) === 'solid', 'rectangle drawn', await cur(page));
  r = await showMe(page); ok(r.on === 'push', 'pull step ends on Push/Pull', JSON.stringify(r));
  await page.mouse.click(r.x, r.y);
  before = await snap(page, 'modelcraft');
  r = await showMe(page); await shot(page, 'mc3');
  const pick = async (p) => page.evaluate(([x, y]) => { const b = window.modelcraft.ui.over.getBoundingClientRect(); return window.modelcraft.tools.pickAt({ x: x - b.left, y: y - b.top })?.t; }, p);
  ok(r.x !== undefined && await pick([r.x, r.y]) === 'f', 'push tool on: ends on a face', JSON.stringify(r));
  ok(await snap(page, 'modelcraft') === before, 'design unchanged');
  await page.mouse.click(r.x, r.y); await page.mouse.move(r.x, r.y - 90, { steps: 6 }); await page.mouse.click(r.x, r.y - 90);
  await page.waitForTimeout(800);
  ok(await cur(page) === 'group', 'clicking there and pulling makes the solid', await cur(page));
  await page.keyboard.press('Space');
  r = await showMe(page); await shot(page, 'mc4');
  ok(r.x !== undefined, 'group step: ends on the box first', JSON.stringify(r));
  await page.mouse.click(r.x, r.y, { clickCount: 3 }); await page.waitForTimeout(400);
  r = await showMe(page); ok(r.on === 'group', 'then on Group', JSON.stringify(r));
  await page.mouse.click(r.x, r.y); await page.waitForTimeout(600);
  ok(await cur(page) === 'print', 'grouped', await cur(page) + ' ' + JSON.stringify(await page.evaluate(() => [window.modelcraft.host.sel, window.modelcraft.model.root.insts.size])));
  r = await showMe(page); await shot(page, 'mc5');
  ok(r.on === 'print3d' && await page.evaluate(() => document.querySelector('[data-export-menu]').open), 'print step opens the Export menu and ends on the command', JSON.stringify(r));
  const bar = await page.evaluate(() => ({ top: document.querySelector('.mc-tools').scrollTop, y: document.querySelector('[data-export-menu] > summary').getBoundingClientRect().top, page: window.scrollY }));
  ok(bar.top === 0 && bar.y > 0 && bar.page === 0, 'the toolbar stays where it was: only the menu scrolls', JSON.stringify(bar));
  await start(page, 'modelcraft.cut-a-hole');
  await skipTo(page, 'circle');
  r = await showMe(page); ok(r.on === 'circle', 'circle step ends on Circle', JSON.stringify(r));
  await page.mouse.click(r.x, r.y);
  r = await showMe(page); await shot(page, 'mc6');
  if (/open it/i.test(r.say || '')) {   // the box is a closed group by now: open it as the words say
    ok(await pick([r.x, r.y]) === 'i', 'closed group: ends on the group and says to open it', JSON.stringify(r));
    await page.keyboard.press('Space'); await page.mouse.dblclick(r.x, r.y); await page.waitForTimeout(600);
    await page.keyboard.press('c'); await page.waitForTimeout(300);
    r = await showMe(page); if (r.on === 'circle') { await page.mouse.click(r.x, r.y); r = await showMe(page); }
    await shot(page, 'mc6b');
  }
  ok(r.x !== undefined && await pick([r.x, r.y]) === 'f', 'circle tool on: ends on a face', JSON.stringify(r));
  await page.mouse.click(r.x, r.y); await page.mouse.move(r.x + 12, r.y, { steps: 3 }); await page.mouse.click(r.x + 12, r.y); await page.waitForTimeout(800);
  ok(await cur(page) === 'through', 'a circle drawn there ticks the step', await cur(page));
  await ctx.close();
  const b = await open('modelcraft');
  await b.page.goto('https://getcadcraft.com/lab/modelcraft?workspace=pro-cad1', { waitUntil: 'load' });
  await b.page.waitForFunction(() => window.modelcraft && window.ccLessons?.state?.().lessons.length, null, { timeout: 90000 });
  await b.page.waitForTimeout(3000);
  await sweep(b.page, 'modelcraft');
  await shot(b.page, 'mc7');
  await b.ctx.close();
}

try {
  console.log('machine: ' + (await (async () => { const c = await browser.newContext(); const p = await c.newPage(); const m = await machine(p).catch((e) => e.message); await c.close(); return m; })()));
  if (!only || only === 'partcraft') await partcraft().catch((e) => { fail++; console.log('  FAIL partcraft ' + e.message.split('\n').slice(0, 6).join(' | ')); });
  if (!only || only === 'modelcraft') await modelcraft().catch((e) => { fail++; console.log('  FAIL modelcraft ' + e.message.split('\n').slice(0, 6).join(' | ')); });
} finally { await browser.close(); }
console.log('429 (rate limit) console lines set aside: ' + limited);
console.log('problems:', JSON.stringify(problems.slice(0, 12)));
console.log(pass + ' passed, ' + fail + ' failed');
