#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-dim-cover.mjs: MW.1168 at /lab/modelcraft: Model info › Format › Dimensions behind the model. A box 4 x 3 x 2.5 m with
 * a dimension on the front and the back bottom edge and a leader on a back corner: what is drawn from the front and the back
 * (the view's own list and the pixels of its mark layer), 1 m and 200 m, picking, selection, hidden objects and tags, a
 * section cut, guides, picture / PDF / print, the file, and the time of a pass with 200 dimensions on 100,000 triangles.
 *   node tools/gpu-remote/run.sh --session mw1168 --lab --timeout 600 -- tools/modelcraft-test/browser-dim-cover.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE, remote } from '../gpu-remote/browser.mjs';

const OUT = path.resolve('tmp/shots/mw-1168'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0; const problems = [];
const ok = (c, m, d = '') => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d !== '' ? ' — ' + d : '')); };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', '1'); } catch {} window.print = () => {}; delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|favicon|status of 429/i.test(m.text())) problems.push(m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
const ev = (f, a) => page.evaluate(f, a);
const rest = () => ev(() => new Promise((r) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60))), 320)));
const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
await ev(async () => {
  window.ccInput.setStyle('modelcraft');
  const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  window.__M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))?.[1] || '/assets/apps/modelcraft/dev/model.js');
  document.querySelectorAll('[data-hint], .tour-toast').forEach((n) => { n.hidden = true; });
  const m = window.modelcraft.model, M = window.__M;
  m.change('box', (mm) => {
    M.addPolygon(mm.root, M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 4, 3)); M.pushPull(mm.root, [...mm.root.faces.keys()].pop(), 2.5);
  });
  m.change('dims', (mm) => {
    window.__ids = {
      front: mm.addDim([0, 0, 0], [4, 0, 0], [0, -0.5, 0]),
      back: mm.addDim([0, 3, 0], [4, 3, 0], [0, 0.5, 0]),
      lead: mm.addLeader([4, 3, 0], [-1.5, 0, 3.5], 'oak, oiled', 'arrow'),
    };
  });
  window.modelcraft.host.changed();
});
const look = async (eye, target = [2, 1.5, 1.25], persp = true) => {
  await ev(([eye, target, persp]) => { const c = window.modelcraft.cam; c.eye = eye; c.target = target; c.persp = persp; c.up = null; window.modelcraft.view.invalidate(); }, [eye, target, persp]);
  await rest();
};
/** What the view holds of each dimension, the share of the dimension line in the clear, and the ink at its parts (the mark layer's pixels). */
const state = () => ev(() => {
  const w = window.modelcraft, v = w.view, m = w.model, out = {};
  const g = v.over.getContext('2d');
  const ink = (x, y, r = 3) => { const d = g.getImageData(Math.round(x * v.dpr) - r, Math.round(y * v.dpr) - r, 2 * r + 1, 2 * r + 1).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 60) n++; return n; };
  for (const [name, id] of Object.entries(window.__ids)) {
    const dm = m.dims.get(id);
    if (!dm) continue;
    const c = v.coverFor(id), ends = m.dimEnds(dm);
    const P = (p) => w.cam.project(p);
    const add = (a, b) => a.map((x, i) => x + b[i]);
    const [a, b] = dm.kind === 'lead' ? [ends[0], add(ends[0], dm.off)] : [add(ends[0], dm.off), add(ends[1], dm.off)];
    const line = c ? c.lines[dm.kind === 'lead' ? 0 : 2] : [[0, 1]];
    const mid = dm.kind === 'lead' ? P(b) : [(P(a)[0] + P(b)[0]) / 2, (P(a)[1] + P(b)[1]) / 2];
    const at = (t) => P(a.map((x, i) => x + (b[i] - x) * t));
    const q = at(0.25);
    out[name] = { share: line.reduce((s, [x, y]) => s + y - x, 0), text: c ? c.text : true, tips: c ? c.tips : null, cover: !!c, textInk: ink(mid[0], mid[1], 8), quarterInk: ink(q[0], q[1]), endInk: ink(...P(a).slice(0, 2), 4) };
  }
  return out;
});
const png = () => ev(async () => { const b = await window.modelcraft.view.png(1, 'image/png'); const a = new Uint8Array(await b.arrayBuffer()); let h = 0; for (let i = 0; i < a.length; i++) h = (h * 31 + a[i]) >>> 0; return h + ':' + a.length; });
const overlay = async () => {   // the mark layer with nothing under the pointer and nothing chosen
  await page.mouse.move(2, 2);
  await ev(() => { window.modelcraft.host.setSel([]); window.modelcraft.host.overlay(null); window.modelcraft.view.invalidate(); });
  await rest();
  return ev(() => window.modelcraft.view.over.toDataURL());
};
const FRONT = [2, -14, 5.5], BACK = [2, 17, 5.5];

console.log('== 1 the row, Show as before');
await look(FRONT);
ok(await ev(() => !window.modelcraft.view.dimHide), 'a new model shows dimensions');
const shown = await overlay(), shownPng = await png();
let s = await state();
ok(s.back.textInk > 10 && s.front.textInk > 10, 'Show: both figures are drawn', JSON.stringify(s));
const openInfo = async () => {
  await ev(() => window.ccInput.run('file.model-info'));
  await page.waitForSelector('[data-mi-tab="format"]', { timeout: 20000 });
  await page.click('[data-mi-tab="format"]');
};
await openInfo();
const row = page.locator('[data-mi-dim-behind]');
ok(await row.count() === 1 && await row.isVisible(), 'Model info > Format has the row');
ok((await page.locator('dialog[open]').allTextContents()).join(' ').includes('Dimensions behind the model'), 'its label');
await row.selectOption('hide');
await shot('0-model-info');
await page.keyboard.press('Escape');
await rest();
ok(await ev(() => window.modelcraft.view.dimHide === true), 'choosing Hide turns it on');

console.log('== 2 from the front, a little above');
await look(FRONT);
s = await state();
await shot('1-front-hide');
ok(s.front.cover && s.front.share > 0.999 && s.front.text && s.front.textInk > 10 && s.front.quarterInk > 0, 'the front dimension is whole', JSON.stringify(s.front));
ok(s.back.share < 0.2 && !s.back.text && s.back.quarterInk === 0 && s.back.textInk === 0, 'the back dimension line is covered and its figure is not drawn', JSON.stringify(s.back));
ok(!s.lead.tips[0] && s.lead.share > 0.05 && s.lead.share < 0.95 && s.lead.text && s.lead.textInk > 10 && s.lead.endInk === 0, 'the leader: arrow end and covered part gone, words drawn', JSON.stringify(s.lead));
ok((await overlay()) !== shown, 'the mark layer differs from Show');
console.log('== 2b from the back: the reverse');
await look(BACK);
s = await state();
await shot('2-back-hide');
ok(s.back.share > 0.999 && s.back.text && s.back.textInk > 10, 'the back dimension is whole', JSON.stringify(s.back));
ok(s.front.share < 0.2 && !s.front.text && s.front.textInk === 0, 'the front one is covered', JSON.stringify(s.front));
ok(s.lead.tips[0] && s.lead.share > 0.999 && s.lead.endInk > 0, 'the leader is whole', JSON.stringify(s.lead));
console.log('== parallel view');
await look(FRONT, [2, 1.5, 1.25], false);
s = await state();
ok(s.front.share > 0.999 && s.back.share < 0.2 && !s.back.text, 'parallel view: the same', JSON.stringify([s.front.share, s.back.share]));

console.log('== 3 one meter and 200 meters');
for (const d of [1, 200]) {
  const eye = [2, -0.5 - d * 0.94, d * 0.34];
  await look(eye, [2, -0.5, 0]);
  s = await state();
  ok(s.front.share > 0.999 && s.front.text, `${d} m: the dimension on the model's edge is in the clear`, JSON.stringify(s.front));
}

console.log('== 4 picking and selection');
await look(FRONT);
await page.click('.mc-tools [data-tool="select"]');
const spot = await ev(() => { const r = window.modelcraft.ui.over.getBoundingClientRect(), c = window.modelcraft.cam, a = c.project([0, 3.5, 0]), b = c.project([4, 3.5, 0]); return { x: r.left + (a[0] + b[0]) / 2, y: r.top + (a[1] + b[1]) / 2 }; });
await page.mouse.click(spot.x, spot.y); await rest();
let sel = await ev(() => window.modelcraft.host.sel.map((x) => x.t));
ok(sel.length === 1 && sel[0] !== 'd', 'a click where the hidden dimension would be picks the model', JSON.stringify(sel));
await ev(() => window.modelcraft.host.setSel([{ t: 'd', id: window.__ids.back }])); await rest();
s = await state();
await shot('3-selected');
ok(s.back.textInk > 10 && s.back.quarterInk > 0, 'a selected dimension is drawn whole', JSON.stringify(s.back));
await page.mouse.click(spot.x, spot.y); await rest();
sel = await ev(() => window.modelcraft.host.sel.map((x) => x.t));
ok(sel[0] === 'd', 'and stays clickable while selected', JSON.stringify(sel));
await ev(() => window.modelcraft.host.setSel([])); await rest();
const fspot = await ev(() => { const r = window.modelcraft.ui.over.getBoundingClientRect(), c = window.modelcraft.cam, a = c.project([0, -0.5, 0]), b = c.project([4, -0.5, 0]); return { x: r.left + (a[0] + b[0]) / 2, y: r.top + (a[1] + b[1]) / 2 }; });
await page.mouse.click(fspot.x, fspot.y); await rest();
sel = await ev(() => window.modelcraft.host.sel.map((x) => x.t));
ok(sel[0] === 'd', 'a dimension in the clear is picked', JSON.stringify(sel));
await ev(() => window.modelcraft.host.setSel([])); await rest();

console.log('== 5 what does not cover');
await look(FRONT);
const wall = await ev(() => {
  const m = window.modelcraft.model, M = window.__M;
  const id = m.change('wall', (mm) => {
    const f0 = new Set(mm.root.faces.keys()), e0 = new Set(mm.root.edges.keys()), i0 = new Set(mm.root.insts.keys());
    M.addPolygon(mm.root, M.rectPts([-1, -3, 0], [1, 0, 0], [0, 1, 0], 6, 0.2)); M.pushPull(mm.root, [...mm.root.faces.keys()].find((k) => !f0.has(k)), 2);
    mm.makeGroup(mm.root, [...mm.root.faces.keys()].filter((k) => !f0.has(k)).map((id) => ({ t: 'f', id })).concat([...mm.root.edges.keys()].filter((k) => !e0.has(k)).map((id) => ({ t: 'e', id }))), 'group');
    return [...mm.root.insts.keys()].find((k) => !i0.has(k));
  });
  window.modelcraft.host.changed();
  return id;
});
await rest(); s = await state();
ok(s.front.share < 0.2 && !s.front.text, 'a wall in front covers the front dimension', JSON.stringify(s.front));
const wallIs = async (change) => { await ev(([id, change]) => { const m = window.modelcraft.model; m.change('w', (mm) => { const i = mm.root.insts.get(id); if (change === 'hide') i.hidden = true; else if (change === 'tag') { delete i.hidden; i.tag = mm.addTag('wall'); mm.setTagHidden(i.tag, true); } else { mm.setTagHidden('wall', false); } }, []); window.modelcraft.host.changed(); }, [wall, change]); await rest(); return state(); };
s = await wallIs('hide'); ok(s.front.share > 0.999, 'a hidden object does not cover', JSON.stringify(s.front));
s = await wallIs('tag'); ok(s.front.share > 0.999, 'an object on a hidden tag does not cover', JSON.stringify(s.front));
s = await wallIs('show'); ok(s.front.share < 0.2, 'shown again it covers', JSON.stringify(s.front));
const sec = await ev(() => { const m = window.modelcraft.model; const id = m.change('section', (mm) => mm.addSection([0, -1, 0], [0, -1, 0])); window.modelcraft.host.changed(); return id; });
await rest(); s = await state();
await shot('4-section');
ok(s.front.share > 0.999 && s.front.text, 'what a section cut took away does not cover', JSON.stringify(s.front));
await ev((id) => { const m = window.modelcraft.model; m.change('x', (mm) => { mm.deleteSection(id); mm.root.insts.delete([...mm.root.insts.keys()].pop()); mm.addGuideLine([0, -2, 0.6], [1, 0, 0]); }, []); window.modelcraft.host.changed(); }, sec);
await rest(); s = await state();
ok(s.front.share > 0.999, 'a guide does not cover', JSON.stringify(s.front));
await ev(() => { window.modelcraft.model.change('g', (mm) => { mm.guides.clear(); }, []); window.modelcraft.host.changed(); });

console.log('== 6 pictures, PDF, print, the file');
await ev(() => window.modelcraft.host.setSel([])); await look(FRONT);
const hidPng = await png();
ok(hidPng !== shownPng, 'the saved picture differs from Show');
await ev(async () => { const b = await window.modelcraft.view.png(1, 'image/png'); window.__png = URL.createObjectURL(b); });
const pic = await ev(async () => { const i = new Image(); i.src = window.__png; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; c.getContext('2d').drawImage(i, 0, 0); return c.toDataURL(); });
fs.writeFileSync(path.join(OUT, '5-picture-hide.png'), Buffer.from(pic.split(',')[1], 'base64'));
// taken straight after a move, before the view has rested: the picture still shows this view's result
const early = await ev(async () => { const w = window.modelcraft; w.cam.eye = [2, 17, 5.5]; w.view.invalidate(); await w.view.png(1, 'image/png'); return [w.view.dimCovers.get(window.__ids.front)?.text, w.view.dimCovers.get(window.__ids.back)?.text]; });
ok(early[0] === false && early[1] === true, 'a picture taken before the view rests is worked out for its own view', JSON.stringify(early));
await look(FRONT);
const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), ev(() => window.ccInput.run('export.pdf'))]);
const pdfPath = path.join(OUT, 'view.pdf'); await dl.saveAs(pdfPath);
ok(fs.statSync(pdfPath).size > 2000 && fs.readFileSync(pdfPath).subarray(0, 4).toString() === '%PDF', 'PDF of the view downloaded', String(fs.statSync(pdfPath).size));
await ev(() => window.ccInput.run('export.print'));
await page.waitForFunction(() => [...document.querySelectorAll('iframe')].some((f) => f.contentDocument?.querySelector('img')?.complete), null, { timeout: 30000 }).catch(() => {});
ok(await ev(() => [...document.querySelectorAll('iframe')].some((f) => f.contentDocument?.querySelector('img')?.naturalWidth > 100)), 'Print the view makes its page');
await ev(() => { window.ccInput.run('file.saveas'); });
await page.waitForSelector('dialog[open]', { timeout: 20000 });
const [sd] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }).catch(() => null), page.locator('dialog[open] button.btn-plot').first().click()]);
let file = null;
if (sd) { const p = path.join(OUT, 'saved.modelcraft'); await sd.saveAs(p); file = fs.readFileSync(p, 'utf8'); }
if (!file) await page.keyboard.press('Escape');
const viaInfo = await ev(() => window.modelcraft.view.dimHide);
ok(viaInfo === true, 'still Hide');
if (file) ok(JSON.parse(file).numberFormat?.dimBehind === 'hide', 'the saved file holds the choice', JSON.stringify(JSON.parse(file).numberFormat));
else ok(false, 'Save as gave no file');

console.log('== back to Show');
await openInfo();
await page.locator('[data-mi-dim-behind]').selectOption(''); await page.keyboard.press('Escape'); await rest();
await look(FRONT);
// the saved picture draws the marks on a fresh canvas each time (the view's own canvas changes how it rounds once a test reads its pixels)
await overlay();
const againPng = await png();
ok(againPng === shownPng, 'Show again: the picture, with its marks, is byte for byte as before', againPng + ' ' + shownPng);
const openText = async (name, text) => {
  await page.setInputFiles('[data-file-open]', { name, mimeType: 'application/json', buffer: Buffer.from(text) });
  await rest();
  const q = page.locator('dialog[open] button:has-text("Discard"), dialog[open] button:has-text("Open anyway")').first();
  if (await q.count()) await q.click();
  await rest(); await rest();
};
if (file) {
  await openText('saved.modelcraft', file);
  ok(await ev(() => window.modelcraft.view.dimHide === true && window.modelcraft.model.dims.size === 3), 'opening the saved file turns Hide on');
  const old = JSON.parse(file); delete old.numberFormat;
  await openText('old.modelcraft', JSON.stringify(old));
  ok(await ev(() => window.modelcraft.view.dimHide === false && window.modelcraft.model.dims.size === 3), 'a file from before opens with Show');
}

console.log('== 7 200 dimensions on 100,000 triangles');
const built = await ev(() => {
  const w = window.modelcraft, m = w.model, M = window.__M, t0 = performance.now();
  m.change('many', (mm) => {
    // one mesh of 58 x 58 x 10 small boxes would be one object; here: 8,400 placements of one box (12 triangles each)
    mm.root.faces.clear(); mm.root.edges.clear(); mm.root.verts.clear(); mm.root.insts.clear(); mm.dims = new Map(); mm.guides.clear();
    M.addPolygon(mm.root, M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 0.4, 0.4)); M.pushPull(mm.root, [...mm.root.faces.keys()].pop(), 0.8);
    mm.makeGroup(mm.root, [...mm.root.faces.keys()].map((id) => ({ t: 'f', id })).concat([...mm.root.edges.keys()].map((id) => ({ t: 'e', id }))), 'component');
    const [first, inst] = [...mm.root.insts][0];
    let n = 1;
    for (let k = 0; k < 10; k++) for (let i = 0; i < 29; i++) for (let j = 0; j < 29; j++) {
      if ((!i && !j && !k) || n >= 8400) continue;
      mm.place(mm.root, inst.def, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, i * 0.6, j * 0.6, k * 1.2, 1]); n++;
    }
    for (let i = 0; i < 200; i++) { const x = (i % 20) * 0.85, y = (i % 7) * 2.4, z = (i % 10) * 1.2; mm.addDim([x, y, z], [x + 0.4, y, z], [0, -0.3, 0]); }
  }, []);
  w.host.changed();
  return { ms: performance.now() - t0, insts: m.root.insts.size, dims: m.dims.size };
});
console.log('  built', JSON.stringify(built));
ok(built.insts === 8400 && built.dims === 200, 'the large model is there', JSON.stringify(built));
await ev(() => { window.modelcraft.view.lod?.set('off'); });
await ev(() => window.ccInput.run('camera.iso')); await ev(() => window.ccInput.run('camera.extents'));
// Hide (set directly: the row was tried above)
await ev(() => { const v = window.modelcraft.view; v.dimHide = true; v.coverKey = null; v.invalidate(); });
await rest(); await rest();
const first = await ev(() => window.modelcraft.view.dimCoverStats);
console.log('  first pass', JSON.stringify(first));
const times = [];
for (const dx of [4, -3, 6]) {
  await ev((dx) => { const c = window.modelcraft.cam; c.orbit(dx * 8, 2); window.modelcraft.view.invalidate(); }, dx);
  await rest(); await rest();
  times.push(await ev(() => window.modelcraft.view.dimCoverStats));
}
console.log('  after a turn', JSON.stringify(times));
await shot('6-many');
ok(times.every((t) => t.dims === 200 && t.skipped === 0 && t.triangles >= 100000), 'every pass did 200 dimensions on 100,000 triangles', JSON.stringify(times));
ok(Math.max(...times.map((t) => t.ms)) < 100, 'a pass after a rest takes under 100 ms', String(Math.max(...times.map((t) => t.ms))));
// a turn that goes on (a new frame asked for in every frame, as a drag does): the last result stays until it stops
const moving = await ev(() => new Promise((done) => {
  const w = window.modelcraft, v = w.view, key = v.coverKey, gaps = [];
  let i = 0, during = 0, last = performance.now();
  const step = () => {
    if (v.coverKey !== key) during++;
    gaps.push(Math.round(performance.now() - last)); last = performance.now();
    if (++i > 30) { done({ during, frameMs: Math.max(...gaps.slice(1)) }); return; }
    w.cam.orbit(3, 0); v.invalidate(); requestAnimationFrame(step);
  };
  w.cam.orbit(3, 0); v.invalidate(); requestAnimationFrame(step);
}));
ok(moving.during === 0, 'nothing is worked out while the view is moving', JSON.stringify(moving));
console.log('  frames while turning', JSON.stringify(moving));
await rest(); await rest();
ok(await ev(() => window.modelcraft.view.coverKey === window.modelcraft.view.coverKeyNow()), 'and worked out once it rests');
ok(problems.length === 0, 'no console errors', problems.slice(0, 3).join(' | '));
console.log(`dim-cover browser: ${pass} ok, ${fail} failed` + (remote ? ' (workstation)' : ' (here)'));
await browser.close();
process.exit(fail ? 1 : 0);
