#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw-416-1209.mjs: Leader text (MW.416) at /lab/modelcraft: the tool (click the point, click beside, type, Enter), following a move and a
 * push/pull, double click to change the words, dragging the words and the arrow end, the end mark in Entity info, undo of each, the PDF of the view
 * (the page shows it), save and reopen. One Chromium; here or on the workstation:
 *   node tools/gpu-remote/run.sh --session mw416 --lab -- tools/modelcraft-test/browser-mw-416-1209.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE, remote } from '../gpu-remote/browser.mjs';

const OUT = path.resolve('tmp/shots/mw-416'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0; const problems = [];
const ok = (c, m, d = '') => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d ? ' — ' + d : '')); };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch {} });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|favicon/i.test(m.text())) problems.push(m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
const ev = (f, a) => page.evaluate(f, a);
const frame = () => ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 80)))));
await ev(async () => {
  window.ccInput.setStyle('modelcraft');
  const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  window.__M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))?.[1] || '/assets/apps/modelcraft/dev/model.js');
  const h = document.querySelector('[data-hint]'); if (h) h.hidden = true;
  const m = window.modelcraft.model, M = window.__M;
  m.change('box', (mm) => { M.addPolygon(mm.root, M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 4, 3)); M.pushPull(mm.root, [...mm.root.faces.keys()].pop(), 2.5); });
  window.ccInput.run('camera.iso'); window.ccInput.run('camera.extents');
});
await frame();
const mc = () => ev(() => {
  const m = window.modelcraft.model, L = [...m.dims].filter(([, d]) => d.kind === 'lead');
  const d = L[0]?.[1];
  return { n: L.length, id: L[0]?.[0], text: d?.text, end: d?.end, off: d?.off, pt: d ? m.dimEnds(d)[0] : null, undo: m.undoStack.map((s) => s.label), msg: document.querySelector('[data-msg]')?.textContent, tool: window.modelcraft.tools.name };
});
const box = await ev(() => { const r = window.modelcraft.ui.over.getBoundingClientRect(); return { x: r.left, y: r.top }; });
const scr = async (p) => { const s = await ev((p) => window.modelcraft.cam.project(p), p); return { x: box.x + s[0], y: box.y + s[1] }; };
const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });

console.log('== 1 draw it');
const corner = [4, 3, 2.5];
await page.click('.mc-tools [data-tool="leader"]');
ok((await mc()).tool === 'leader', 'the Leader text button chooses the tool');
const c = await scr(corner), beside = { x: c.x + 120, y: c.y - 60 };
await page.mouse.move(c.x, c.y); await page.mouse.click(c.x, c.y);
await page.mouse.move(beside.x, beside.y, { steps: 4 }); await frame();
await page.mouse.click(beside.x, beside.y);
await page.waitForSelector('#mc-ask-input');
await page.fill('#mc-ask-input', 'oak, oiled'); await page.keyboard.press('Enter');
await page.waitForSelector('#mc-ask-input', { state: 'detached' }); await frame();
let s = await mc();
ok(s.n === 1 && s.text === 'oak, oiled' && s.end === 'arrow', 'a leader was made with the words and an arrow', JSON.stringify(s));
ok(Math.hypot(s.pt[0] - 4, s.pt[1] - 3, s.pt[2] - 2.5) < 1e-6, 'its point is the clicked corner', JSON.stringify(s.pt));
ok(/oak, oiled/.test(s.msg || ''), 'the status bar confirms', s.msg);
await shot('1-made');
const id = s.id, off0 = s.off;

console.log('== 2 follows');
await ev(() => { const m = window.modelcraft.model, M = window.__M; const top = [...m.root.faces].find(([, f]) => f.loops[0].every((v) => m.root.verts.get(v)[2] > 2.4))[0]; m.change('pull', (mm) => M.pushPull(mm.root, top, 1)); window.modelcraft.host.changed(); });
s = await mc();
ok(Math.abs(s.pt[2] - 3.5) < 1e-6 && Math.abs(s.pt[0] - 4) < 1e-6, 'push/pull the top: the point stays on the corner', JSON.stringify(s.pt));
await ev(() => { window.modelcraft.model.undo(); window.modelcraft.host.changed(); });
await ev(() => { const m = window.modelcraft.model; m.change('move', (mm) => { for (const [v, q] of mm.root.verts) mm.root.verts.set(v, [q[0] + 2, q[1], q[2]]); }); window.modelcraft.host.changed(); });
s = await mc();
ok(Math.abs(s.pt[0] - 6) < 1e-6 && s.off.every((x, i) => Math.abs(x - off0[i]) < 1e-9), 'move the box: the point follows, the words keep their offset', JSON.stringify(s));
await ev(() => { window.modelcraft.model.undo(); window.modelcraft.host.changed(); });
await frame();

console.log('== 3 edit, drag, end mark, undo');
await page.click('.mc-tools [data-tool="select"]');
const lay = () => ev((id) => { const m = window.modelcraft.model, d = m.dims.get(id), p = m.dimEnds(d)[0], T = p.map((x, i) => x + d.off[i]); return { A: window.modelcraft.cam.project(p), B: window.modelcraft.cam.project(T) }; }, id);
let L = await lay();
await page.mouse.dblclick(box.x + L.B[0], box.y + L.B[1]);
await page.waitForSelector('#mc-ask-input');
await page.fill('#mc-ask-input', 'ash, waxed'); await page.keyboard.press('Enter');
await page.waitForSelector('#mc-ask-input', { state: 'detached' }); await frame();
s = await mc(); ok(s.text === 'ash, waxed', 'double click: the words changed', s.text);
L = await lay();
await page.mouse.move(box.x + L.B[0], box.y + L.B[1]); await page.mouse.down(); await page.mouse.move(box.x + L.B[0] + 60, box.y + L.B[1] + 30, { steps: 6 }); await page.mouse.up(); await frame();
const s2 = await mc();
ok(Math.hypot(...s2.off.map((x, i) => x - s.off[i])) > 1e-3 && Math.hypot(s2.pt[0] - s.pt[0], s2.pt[1] - s.pt[1], s2.pt[2] - s.pt[2]) < 1e-9, 'drag the words: they move, the arrow end stays', JSON.stringify(s2));
await ev(() => window.modelcraft.host.setSel([{ t: 'd', id: window.modelcraft.model.dims.keys().next().value }]));
await frame();
await page.selectOption('#mc-leadend', 'dot'); await frame();
s = await mc(); ok(s.end === 'dot', 'Entity info: the end is a dot', s.end);
await shot('3-dot');
const labels = s.undo.slice(-3);
await ev(() => window.modelcraft.model.undo()); s = await mc(); ok(s.end === 'arrow', 'undo: the end is an arrow again');
await ev(() => window.modelcraft.model.undo()); s = await mc(); ok(Math.hypot(...s.off.map((x, i) => x - s2.off[i])) > 1e-3, 'undo: the words are back where they were');
await ev(() => window.modelcraft.model.undo()); s = await mc(); ok(s.text === 'oak, oiled', 'undo: the first words are back', s.text);
// the arrow end re-snaps on a drag
L = await lay();
const other = await ev(() => { const r = window.modelcraft.ui.over.getBoundingClientRect(), p = window.modelcraft.cam.project([0, 3, 2.5]); return { x: r.left + p[0], y: r.top + p[1] }; });
const bx = await ev(() => { const r = window.modelcraft.ui.over.getBoundingClientRect(); return { x: r.left, y: r.top }; }); await page.mouse.move(bx.x + L.A[0], bx.y + L.A[1]); await page.mouse.down(); await page.mouse.move(other.x, other.y, { steps: 8 }); await page.mouse.up(); await frame();
s = await mc(); ok(Math.hypot(s.pt[0] - 0, s.pt[1] - 3, s.pt[2] - 2.5) < 1e-6, 'drag the arrow end: it re-snaps to the other corner', JSON.stringify(s.pt));
await ev(() => window.modelcraft.model.undo()); s = await mc(); ok(Math.abs(s.pt[0] - 4) < 1e-6, 'undo: the end is back on its corner');

console.log('== 5 page, save, reopen');
await ev(() => window.modelcraft.host.setSel([])); await frame();
const png = (draw) => ev(async () => { const b = await window.modelcraft.view.png(1, 'image/png'); const a = new Uint8Array(await b.arrayBuffer()); let h = 0; for (let i = 0; i < a.length; i++) h = (h * 31 + a[i]) >>> 0; return { size: a.length, h }; });
const withL = await png();
const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), ev(() => window.ccInput.run('export.pdf'))]);
const pdfPath = path.join(OUT, 'view.pdf'); await dl.saveAs(pdfPath);
ok(fs.statSync(pdfPath).size > 2000 && fs.readFileSync(pdfPath).subarray(0, 4).toString() === '%PDF', 'PDF of the view downloaded', String(fs.statSync(pdfPath).size));
await ev((id) => { window.modelcraft.model.change('delete', (m) => { m.dims.delete(id); }, []); window.modelcraft.view.invalidate(); }, id);
const noL = await png();
ok(withL.h !== noL.h, 'the picture the page is made from differs with the leader (it is drawn in it)');
await ev(() => window.modelcraft.model.undo());
const json = await ev(() => JSON.stringify(window.modelcraft.model.toJSON()));
await ev((j) => { window.modelcraft.model.load(JSON.parse(j)); window.modelcraft.host.changed(); }, json);
s = await mc(); ok(s.n === 1 && s.text === 'oak, oiled' && Math.abs(s.pt[0] - 4) < 1e-6, 'saved and reopened: the leader is kept', JSON.stringify(s));
ok(problems.length === 0, 'no console errors', problems.slice(0, 3).join(' | '));
console.log(`mw-416: ${pass} ok, ${fail} failed` + (remote ? ' (workstation)' : ' (here)'));
await browser.close();
process.exit(fail ? 1 : 0);
