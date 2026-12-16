#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/scripts public_html/assets/vendor/manifold-3d
/**
 * browser-measure-mw736.mjs — 0.15 MW.736 on https://getcadcraft.com/lab/partcraft, by real clicks and keys: spots on two
 * faces of a cube; a plate with two holes (the lengths round it); metric and inches, the switch and a part in inches; the
 * arcs of a tube with a slit under Section view; the angles of a 30 degree edge and a point under the plate; the height of a
 * selected body or edge over the plate (the label beside it and Measure's row). First on the
 * mesh kernel, then with Exact Solids.
 *   tools/gpu-remote/run.sh --session mw736 --lab -- tools/partcraft-test/browser-measure-mw736.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/mw736/shots'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, permissions: ['clipboard-read', 'clipboard-write'] });
await ctx.addCookies([...labCookie(), { name: 'cc_lang', value: 'en', domain: 'getcadcraft.com', path: '/', secure: true }]);   // English whatever the shared test account last chose
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-workspace', 'standard'); localStorage.removeItem('cc-workspace-app'); localStorage.setItem('cc-hint-closed:partcraft', '1'); } catch { /* no storage */ } });
const page = await ctx.newPage();
const problems = [];
let limited = 0;   // the site's rate limit answering 429 is not the app's error
page.on('console', (m) => { if (m.type() !== 'error' || /\/api\/(library|account)\//.test(m.location()?.url || '')) return; if (/status of 429/.test(m.text())) limited++; else problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('response', (r) => { if (r.status() >= 400) console.log('  note: ' + r.status() + ' ' + r.url()); });
const pc = (fn, a) => page.evaluate(fn, a);
const settle = async () => { await pc(() => window.partcraft.built()); await page.waitForTimeout(350); await pc(() => window.partcraft.built()); };
const idle = () => page.waitForFunction(() => !document.querySelector('[data-measure]')?.textContent.includes('Working it out'), null, { timeout: 30000 });
const noRecover = async () => { await page.waitForTimeout(600); await pc(() => document.querySelector('dialog[data-autosave-dialog]')?.close()); };
const shot = async (n) => { await page.waitForTimeout(250); await page.screenshot({ path: path.join(OUT, n + '.png') }); };
const rows = () => pc(() => [...document.querySelectorAll('[data-measure] dt')].map((d) => [d.textContent, d.nextElementSibling.textContent]));
const all = (r, k) => r.filter(([x]) => x === k).map(([, v]) => v);
const row = (r, k) => all(r, k)[0];
const show = (r) => r.map((x) => x.join(': ')).join(' · ');
const num = (s) => parseFloat(String(s).replace(/^[^\d−-]*/, ''));

/** A part made of one sketch and one extrude, opened in the app. */
const openPart = async (plane, depth, kind) => {
  await pc(async ([plane, depth, kind]) => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('T'), sk = S.newSketch();
    if (kind === 'cube') S.addRect(sk, [0, 0], [20, 20]);
    if (kind === 'plate') { S.addRect(sk, [0, 0], [40, 30]); S.addCircle(sk, [10, 15], 4); S.addCircle(sk, [28, 15], 6); }
    if (kind === 'tube') {
      const at = (r, a) => [r * Math.cos(a), r * Math.sin(a)], oa = Math.PI + Math.asin(1 / 15), ob = Math.PI + Math.asin(1 / 10), ca = Math.PI - Math.asin(1 / 15), cb = Math.PI - Math.asin(1 / 10);
      S.addArc(sk, [0, 0], at(15, oa), at(15, ca)); S.addArc(sk, [0, 0], at(10, ob), at(10, cb));
      S.addLine(sk, at(15, oa), at(10, ob)); S.addLine(sk, at(15, ca), at(10, cb));
    }
    if (kind === 'ring') { S.addCircle(sk, [0, 0], 15); S.addCircle(sk, [0, 0], 10); }
    if (kind === 'slant') {
      const c = Math.cos(Math.PI / 6), s = Math.sin(Math.PI / 6), p = [[0, -5], [20 * c, -5 + 20 * s], [20 * c - 10 * s, -5 + 20 * s + 10 * c], [-10 * s, -5 + 10 * c]];
      p.forEach((q, i) => S.addLine(sk, q, p[(i + 1) % 4]));
    }
    // boxes 20 wide and 20 high on the front plane (sketch y is the world's Y): raised 10, crossing the plate by 4, standing on it
    const at = { raised: 10, crossing: -4, floor: 0 }[kind];
    if (at !== undefined) S.addRect(sk, [0, at], [20, at + 20]);
    const sf = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: plane }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: sf.id, depth });
    window.partcraft.openText(P.toJSON(part), 'T.partcraft.json');
  }, [plane, depth, kind]);
  if (await page.$('dialog[open] button[data-key="discard"]')) await page.click('dialog[open] button[data-key="discard"]');
  await settle(); await noRecover();
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await page.waitForTimeout(400);
};
const bbox = () => pc(() => { const b = window.partcraft.regen.stats.bbox; return { lo: [...b.min], hi: [...b.max] }; });
const measureOn = async () => { if (!(await page.$('[data-measure]'))) { await page.focus('.pc-stage canvas'); await page.keyboard.press('m'); } await page.waitForSelector('[data-measure]'); };
const clear = async () => { await pc(() => { const b = document.querySelector('[data-measure-clear]'); if (b && !b.disabled) b.click(); }); };
const screen = (p) => pc((p) => { const cam = window.partcraft.view.camera, v = cam.position.clone().set(...p).project(cam), r = window.partcraft.view.canvas.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }, p);
const still = async () => {
  let last = '';
  for (let i = 0; i < 40; i++) {
    const now = await pc(() => { const c = window.partcraft.view.camera; return [...c.position.toArray(), ...c.quaternion.toArray(), c.zoom].map((v) => v.toFixed(5)).join(); });
    if (now === last) return;
    last = now; await page.waitForTimeout(200);
  }
};
const click = async (p) => {
  await still();
  const [x, y] = await screen(p);
  const covered = await pc(([x, y]) => document.elementFromPoint(x, y) !== window.partcraft.view.canvas, [x, y]);
  if (covered) console.log('  note: a card covers ' + p.join(','));
  await page.mouse.move(x, y); await page.mouse.click(x, y); await page.waitForTimeout(150); await idle();
};
const marked = () => pc(() => { let n = 0; window.partcraft.view.overlays.get('measure')?.traverse((o) => { if (o.isPoints) n += o.geometry.attributes.position.count; }); return n; });

async function acceptance(label, exact) {
  const tag = label + ' ';
  console.log(`\n== ${label}: 1. two spots on a cube`);
  await openPart('top', 20, 'cube');
  if (exact) ok(await pc(() => !!window.partcraft.regen.krn), tag + 'built on Exact Solids');
  await measureOn(); await clear();
  let b = await bbox();
  const onTop = [b.lo[0] + 13, b.hi[1], b.lo[2] + 9], onSide = [b.hi[0], b.lo[1] + 9, b.lo[2] + 12];
  await click(onTop);
  let r = await rows();
  ok(row(r, 'Picked') === 'Spot on a face' && row(r, 'Face') === 'Flat' && /^400 mm²/.test(row(r, 'Area')), tag + 'a click on the top is a spot, with its face: ' + show(r));
  await click(onSide);
  r = await rows();
  const want = Math.hypot(...onTop.map((v, i) => v - onSide[i]));
  ok(Math.abs(num(row(r, 'Minimum distance')) - want) < 0.15 && /in\)/.test(row(r, 'Minimum distance')), `${tag}distance between the spots ${row(r, 'Minimum distance')} (about ${want.toFixed(3)})`);
  ok(/^0 mm/.test(row(r, 'Between the faces') || '') && row(r, 'Angle') === '90°', tag + 'between the faces 0 (they touch), angle 90°: ' + row(r, 'Between the faces') + ' ' + row(r, 'Angle'));
  ok((await marked()) >= 4, tag + 'both spots and the closest points are marked (' + await marked() + ')');
  await shot(label + '-1-cube');

  console.log(`\n== ${label}: 2. a plate with two holes`);
  await openPart('top', 5, 'plate');
  await measureOn(); await clear();
  b = await bbox();
  await click([b.lo[0] + 19, b.hi[1], b.hi[2] - 4]);
  r = await rows();
  const outer = row(r, 'Outer boundary'), in1 = row(r, 'Inner boundary 1'), in2 = row(r, 'Inner boundary 2');
  const tol = exact ? 0.01 : 0.2;
  ok(Math.abs(num(outer) - 140) < 0.01, tag + 'outer boundary ' + outer);
  ok(in1 && in2 && Math.abs(num(in1.replace(/^about /, '')) - 8 * Math.PI) < tol && Math.abs(num(in2) - 12 * Math.PI) < tol, `${tag}inner boundaries ${in1} and ${in2}`);
  ok(/approximate/.test(in1) === !exact, tag + (exact ? 'exact, not marked approximate' : 'marked approximate on the facets'));
  await shot(label + '-2-plate');

  console.log(`\n== ${label}: 3. both unit systems`);
  r = await rows();
  const lengths = r.filter(([k]) => /boundary|X, Y, Z|plate/i.test(k));
  ok(lengths.length >= 4 && lengths.every(([, v]) => /mm.*\(.* in\)|mm.*\(.*in/.test(v)), tag + 'every length reads mm and inches: ' + show(lengths));
  await page.click('[data-measure-copy]');
  ok(/Outer boundary\t140 mm \(5\.5118 in\)/.test(await pc(() => navigator.clipboard.readText())), tag + 'Copy takes both');
  await page.uncheck('[data-measure-both]');
  r = await rows();
  ok(row(r, 'Outer boundary') === '140 mm' && !r.some(([, v]) => / in\b/.test(v)), tag + 'switched off: ' + show(r.slice(0, 4)));
  ok(await pc(() => JSON.parse(localStorage.getItem('partcraft.settings')).measureBoth === false), tag + 'the switch is remembered in the settings');
  await page.check('[data-measure-both]');
  await page.selectOption('[data-measure-units]', 'in'); await page.waitForTimeout(200);
  r = await rows();
  ok(/^5\.5118 in \(140 mm\)/.test(row(r, 'Outer boundary')), tag + 'a part in inches shows mm second: ' + row(r, 'Outer boundary'));
  await shot(label + '-3-inches');
  await page.selectOption('[data-measure-units]', 'mm');

  console.log(`\n== ${label}: 4. the arcs of a tube with a slit, Section view on`);
  await openPart('top', 20, 'tube');
  const onSolids = await pc(() => window.partcraft.regen.krn?.method === 'exact');   // this slit profile may be handed to the mesh kernel
  console.log('  note: the tube is built on ' + (onSolids ? 'Exact Solids' : 'the mesh kernel'));
  await measureOn(); await clear();
  await page.focus('.pc-stage canvas'); await page.keyboard.press('x');
  await page.waitForSelector('[data-section]');
  await page.selectOption('[data-section-plane]', 'top');
  await page.fill('[data-section-at]', '10'); await page.press('[data-section-at]', 'Enter');
  await pc(() => { window.partcraft.view.view('top'); window.partcraft.view.fit(); });
  await page.waitForTimeout(500);
  ok((await page.$('[data-measure]')) && (await page.$('[data-section]')), tag + 'Measure and Section view are both open');
  const a = -0.6;   // a place on the right of the ring
  for (const [which, radius] of [['outer', 15], ['inner', 10]]) {
    await clear();
    await click([radius * Math.cos(a), 10, radius * Math.sin(a)]);
    r = await rows();
    ok(row(r, 'Cut outline') === 'Arc' && Math.abs(num(row(r, 'Diameter')) - 2 * radius) < 0.01, `${tag}the ${which} arc: diameter ${row(r, 'Diameter')}`);
    ok(/^0, 10, 0 mm/.test(row(r, 'Center')), `${tag}its center ${row(r, 'Center')}`);
    const across = (row(r, 'Point across') || '').split(',').map((s) => parseFloat(s));
    ok(Math.abs(across[0] + radius * Math.cos(a)) < 0.2 && Math.abs(across[2] + radius * Math.sin(a)) < 0.2, `${tag}the point across ${row(r, 'Point across')}`);
    ok(r.some(([, v]) => /fitted to the facets/.test(v)) === !onSolids, tag + (onSolids ? 'the cylinder’s own figures' : 'says approximate'));
    await shot(`${label}-4-tube-${which}`);
  }
  await page.fill('[data-section-at]', '12'); await page.press('[data-section-at]', 'Enter'); await page.waitForTimeout(300);
  r = await rows();
  ok(!r.length, tag + 'moving the section drops the arc picked on the old cut');
  await page.click('[data-section-close]'); await page.waitForTimeout(200);
  if (exact) {   // a whole ring is built on Exact Solids: its cut takes the cylinders' own figures
    await openPart('top', 20, 'ring');
    await measureOn(); await clear();
    await page.focus('.pc-stage canvas'); await page.keyboard.press('x');
    await page.waitForSelector('[data-section]');
    await page.selectOption('[data-section-plane]', 'top');
    await page.fill('[data-section-at]', '10'); await page.press('[data-section-at]', 'Enter');
    await pc(() => { window.partcraft.view.view('top'); window.partcraft.view.fit(); });
    await click([15 * Math.cos(a), 10, 15 * Math.sin(a)]);
    r = await rows();
    ok(row(r, 'Cut outline') && Math.abs(num(row(r, 'Diameter')) - 30) < 0.01 && !r.some(([, v]) => /fitted/.test(v)), tag + 'the ring: the cylinder’s own figures ' + show(r.slice(0, 4)));
    await shot(label + '-4-ring');
    await page.click('[data-section-close]'); await page.waitForTimeout(200);
  }

  console.log(`\n== ${label}: 5. a 30 degree edge, and a point under the plate`);
  await openPart('front', 8, 'slant');
  await measureOn(); await clear();
  await pc(() => { window.partcraft.view.view('front'); window.partcraft.view.fit(); });
  await page.waitForTimeout(400);
  b = await bbox();
  const c = Math.cos(Math.PI / 6), s = Math.sin(Math.PI / 6);
  if (exact) {
    await click([20 * c * 0.3, -5 + 20 * s * 0.3, b.hi[2]]);
    r = await rows();
    ok(row(r, 'Angle to X') === '30°' && row(r, 'Angle to Y') === '60°' && row(r, 'Angle to Z') === '90°', `${tag}the edge: ${show(r)}`);
    await shot(label + '-5-edge');
    await clear();
  }
  await click([0, -5, b.hi[2]]);
  r = await rows();
  ok(/^5 mm \(/.test(row(r, 'Below plate') || ''), tag + 'the low corner: Below plate ' + row(r, 'Below plate'));
  await click([20 * c, -5 + 20 * s, b.hi[2]]);
  r = await rows();
  ok(/^30°$/.test(row(r, 'Angle to X')) && /^60°$/.test(row(r, 'Angle to Y')), `${tag}two points on the slant: ${row(r, 'Angle to X')} ${row(r, 'Angle to Y')}`);
  ok(/^5 mm/.test(row(r, 'Above plate') || ''), tag + 'the other corner is above the plate: ' + row(r, 'Above plate'));
  await shot(label + '-5-corners');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
}

// ---------------------------------------------------------------- the height of a selected body or edge
const tagText = () => pc(() => document.querySelector('[data-plate-height]')?.textContent || '');
const tagBecomes = async (re, m) => { await page.waitForTimeout(350); const x = await tagText(); ok(re.test(x), `${m}: "${x}"`); };
const bodiesOnly = async (on) => {
  await page.click('[data-sf-button]');
  const box = page.locator('input[data-sf="bodies"]');
  if ((await box.isChecked()) !== on) await box.click();
  await page.click('[data-sf-button]');
};
const clickAt = async (p) => { await still(); const [x, y] = await screen(p); await page.mouse.move(x, y); await page.mouse.click(x, y); await page.waitForTimeout(250); };
const clickNothing = async () => { const r = await pc(() => { const b = window.partcraft.view.canvas.getBoundingClientRect(); return [b.right - 60, b.bottom - 60]; }); await page.mouse.click(...r); await page.waitForTimeout(250); };

async function heights(label) {
  const tag = label + ' ';
  console.log(`\n== ${label}: height of a selected body or edge`);
  await openPart('front', 20, 'raised');
  await pc(() => document.querySelector('[data-measure-close]')?.click());
  let b = await bbox();
  const face = () => [10, (b.lo[1] + b.hi[1]) / 2, b.hi[2]], topEdge = () => [10, b.hi[1], b.hi[2]];
  ok((await tagText()) === '', tag + 'nothing selected: no label');
  await bodiesOnly(true);
  await clickAt(face());
  await tagBecomes(/^10 mm above the plate$/, tag + 'the selected body, raised 10');
  await shot(label + '-h1-body');
  // it takes no click and no drag: a drag that starts on it turns the view, and it follows
  const box = await page.locator('[data-plate-height]').boundingBox();
  const mid = [box.x + box.width / 2, box.y + box.height / 2];
  ok(await pc(([x, y]) => document.elementFromPoint(x, y) === window.partcraft.view.canvas, mid), tag + 'under the label is the view itself');
  const cam = () => pc(() => window.partcraft.view.camera.position.toArray().map((v) => v.toFixed(2)).join());
  const before = await cam();
  await page.mouse.move(...mid); await page.mouse.down(); await page.mouse.move(mid[0] + 120, mid[1] + 10, { steps: 8 }); await page.mouse.up(); await still();
  const after = await page.locator('[data-plate-height]').boundingBox();
  ok((await cam()) !== before && !!after && Math.hypot(after.x - box.x, after.y - box.y) > 2, tag + 'a drag starting on the label turns the view and the label moves with the body');
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  // units: the status bar's switch
  await page.selectOption('[data-unit-switch]', 'in'); await settle();
  await tagBecomes(/^0\.3937 in above the plate$/, tag + 'in inches');
  await page.selectOption('[data-unit-switch]', 'mm'); await settle();
  await tagBecomes(/^10 mm above the plate$/, tag + 'back in millimeters');
  await clickNothing();
  ok((await tagText()) === '', tag + 'the selection cleared: the label goes');
  // Measure shows the same row for the body; the label stands aside while it is open
  await measureOn(); await clear();
  await still(); const f = await screen(face());
  await page.keyboard.down('Shift'); await page.mouse.click(...f); await page.keyboard.up('Shift'); await page.waitForTimeout(300); await idle();
  let r = await rows();
  ok(row(r, 'Picked') === 'Body' && /^10 mm \(/.test(row(r, 'Above plate') || ''), `${tag}Measure, the body: Above plate ${row(r, 'Above plate')} (${row(r, 'Picked')})`);
  ok((await tagText()) === '', tag + 'no label while Measure is open');
  await shot(label + '-h2-measure-body');
  await clear(); await click([b.hi[0], b.hi[1], b.lo[2] + (b.hi[2] - b.lo[2]) * 0.7]);   // the right top edge (the card covers the front one), off its midpoint
  r = await rows();
  ok(row(r, 'Edge') === 'Straight' && /^30 mm \(/.test(row(r, 'Above plate') || ''), `${tag}Measure, the top edge: Above plate ${row(r, 'Above plate')} (${row(r, 'Picked')}, ${row(r, 'Edge')})`);
  await pc(() => document.querySelector('[data-measure-close]').click());
  // the edge outside Measure
  await bodiesOnly(false);
  await clickAt(topEdge());
  await tagBecomes(/^30 mm above the plate$/, tag + 'the selected top edge');
  await shot(label + '-h3-edge');
  await clickNothing();
  ok((await tagText()) === '', tag + 'cleared: no label');
  // a drawing of the part has no label, with the body still picked before it was opened
  await bodiesOnly(true); await clickAt(face());
  await pc(() => document.querySelector('[data-cmd="drawing"]').click()); await page.waitForTimeout(900);
  ok((await tagText()) === '', tag + 'no label over the drawing');
  await shot(label + '-h3b-drawing');
  await openPart('front', 20, 'raised');
  ok((await tagText()) === '', tag + 'another part opened: no label left over');
  // crossing the plate, and on it
  await openPart('front', 20, 'crossing'); b = await bbox();
  await bodiesOnly(true); await clickAt(face());
  await tagBecomes(/^4 mm below the plate$/, tag + 'a body crossing the plate');
  await shot(label + '-h4-below');
  await openPart('front', 20, 'floor'); b = await bbox();
  await clickAt(face());
  ok((await pc(() => window.partcraft.view.hl !== null)) && (await tagText()) === '', tag + 'a body on the plate is selected and has no label');
  await bodiesOnly(false);
}

/** With Exact Solids: the body is moved down with its Move step's own box, then selected again. */
async function moved() {
  console.log('\n== exact: the body moved across the plate');
  await openPart('front', 20, 'floor');
  await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js');
    const p = JSON.parse(P.toJSON(window.partcraft.part));
    P.addFeature(p, 'movebody', { bodies: [window.partcraft.regen.bodies[0].id], dy: 10 });
    window.partcraft.openText(P.toJSON(p), 'T.partcraft.json');
  });
  if (await page.$('dialog[open] button[data-key="discard"]')) await page.click('dialog[open] button[data-key="discard"]');
  await settle(); await noRecover();
  const move = await pc(() => window.partcraft.part.features.find((f) => f.type === 'movebody')?.id);
  for (const [dy, re] of [[10, /^10 mm above the plate$/], [-5, /^5 mm below the plate$/], [0, /^$/]]) {
    await page.click(`[data-id="${move}"]`);
    const box = page.getByLabel(/^ΔY/);
    await box.fill(String(dy)); await box.press('Enter'); await settle();
    await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
    await clickNothing();
    await bodiesOnly(true);
    const b = await bbox();
    await clickAt([10, (b.lo[1] + b.hi[1]) / 2, b.hi[2]]);
    await tagBecomes(re, `exact Move ΔY ${dy}`);
    await shot('exact-h5-move' + dy);
    await bodiesOnly(false);
  }
}

try {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await settle(); await noRecover();
  console.log('machine: ' + await machine(page));
  await acceptance('mesh', false);
  await heights('mesh');

  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 90000 });
  await noRecover(); await pc(() => window.partcraft.exactReady()); await settle();
  await acceptance('exact', true);
  await heights('exact');
  await moved();

  console.log('\n== help');
  const help = await pc(async () => (await (await fetch('/assets/apps/partcraft/dev/help/help.js', { cache: 'no-store' })).text()));
  ok(/Arcs in a section cut/.test(help), 'the Measure help topic tells about the section arcs');
  ok(!problems.length, 'no errors on the page: ' + problems.slice(0, 4).join(' | '));
  console.log('  note: ' + limited + ' rate-limit (429) console lines set aside');
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message));
  await shot('error').catch(() => {});
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
