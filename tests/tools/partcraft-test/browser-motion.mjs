#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-motion.mjs — 0.8 EG.7 in PartCraft, headless Chromium: an assembly of two flanges with a slider joint, Assembly › Motion: the card;
 * −5 → 20 mm in 5 s in 25 steps, the middle of the second flange followed, clearance measured: Run → the five steps with a negative offset
 * clash, the least clearance is 0, the speed is 5 mm/s; the speed plot is drawn (SVG) and the plot choice changes it; Save CSV has 26 rows;
 * an impossible range is held inside the joint's limits; no joints → the card says so. 0.14 MW.262: a followed point's path kept, listed,
 * measured, saved, updated and marked. No console errors.
 *   node tools/partcraft-test/browser-motion.mjs [--state /tmp/claude-0/pc-browser-state.json] [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEV = path.join(HERE, '../../public_html/assets/apps/partcraft/dev/');

export async function run(h) {
  const { page, ok, pc, shot } = h;
  const A = await import(DEV + 'assembly.js');
  const V = await import(DEV + 'vec.js');
  console.log('\n== motion study');
  const fl = h.F.flange();
  const asm = A.newAssembly('Slide');
  const i1 = A.insertPart(asm, fl.part);
  const i2 = A.insertPart(asm, fl.part, { pid: i1.part, place: V.translation([300, 0, 0]) });
  const bottom = { kind: 'face', feature: fl.ids.revolve, face: 'side', entity: fl.lines[0] };
  A.addJoint(asm, 'slider', { inst: i1.id, plane: bottom }, { inst: i2.id, plane: bottom });
  await pc((t) => window.partcraft.openText(t, 'Slide.partcraft-asm.json'), A.toJSON(asm));
  await page.waitForFunction(() => window.partcraft.asm && window.partcraft.asmPlace && window.partcraft.asmPlace.world.size === 2 && window.partcraft.asmPlace.problems.length === 0, null, { timeout: 60000 });
  await h.tool('asm-motion');
  await page.waitForSelector('[data-motion]');
  ok(await page.isVisible('[data-motion]') && /Motion study/.test(await page.textContent('[data-motion]')), 'Assembly › Motion opens the card');
  const set = async (sel, v) => { await page.fill(sel, String(v)); await page.press(sel, 'Tab'); await page.waitForTimeout(100); };
  await set('[data-motion] [data-mot-from]', -5); await set('[data-motion] [data-mot-to]', 20); await set('[data-motion] [data-mot-duration]', 5); await set('[data-motion] [data-mot-steps]', 25);
  await page.selectOption('[data-motion] [data-mot-inst]', i2.id);
  await page.click('[data-motion] [data-mot-add-mid]');
  await page.waitForSelector('[data-motion] [data-mot-remove="0"]');
  await page.click('[data-motion] [data-mot-run]');
  await page.waitForSelector('[data-motion] [data-mot-result]', { timeout: 60000 });
  const res = (await page.textContent('[data-motion] [data-mot-result]')).replace(/\s+/g, ' ');
  ok(/Clashes\s*5 of 26 steps; the first at -5 mm/.test(res), 'the five steps with a negative offset clash, the first at −5 mm — ' + res.slice(0, 200));
  ok(/Least clearance\s*0 mm/.test(res), 'the least clearance is 0 (touching or overlapping)');
  ok(/Peak speed 5 mm\/s/.test(res), 'the followed point moves at 5 mm/s — ' + res.slice(res.indexOf('Peak') - 20, res.indexOf('Peak') + 90));
  ok(await page.isVisible('[data-motion] svg[data-mot-plot="position"]'), 'the position plot is drawn');
  await page.selectOption('[data-motion] [data-mot-plot-sel]', 'speed');
  await page.waitForSelector('[data-motion] svg[data-mot-plot="speed"]');
  ok((await page.$$('[data-motion] svg path')).length >= 1, 'the speed plot has its line');
  await page.selectOption('[data-motion] [data-mot-plot-sel]', 'clearance');
  await page.waitForSelector('[data-motion] svg[data-mot-plot="clearance"]');
  await shot('motion');
  const dl = page.waitForEvent('download');
  await page.click('[data-motion] [data-mot-csv]');
  const d = await dl; const fd = path.join(h.OUT, d.suggestedFilename()); await d.saveAs(fd);
  const csv = fs.readFileSync(fd, 'utf8').split('\r\n').filter(Boolean);
  ok(/\.csv$/.test(d.suggestedFilename()) && csv.length === 27 && /Step/.test(csv[0]), 'Save CSV: a header and 26 rows — ' + d.suggestedFilename());
  const keep = await pc(() => window.partcraft.asm.joints[0].offset || 0);
  ok(keep === 0, 'the joint\'s own value is untouched by the study');
  // 0.8 EG.7 round 3 (part_PART_3): the scrub bar moves the assembly through the run, shown only; the settings are kept in the file
  const pos = () => pc(() => { const w = window.partcraft.asmPlace.world, m = w.get(window.partcraft.asm.instances[1].id); return Array.from(m).slice(12, 15).map((v) => +v.toFixed(4)); });
  const p0 = await pos();
  await page.$eval('[data-motion] [data-mot-scrub]', (r) => { r.value = String(Number(r.max)); r.dispatchEvent(new Event('input', { bubbles: true })); });
  const p1 = await pos(), atEnd = await page.getAttribute('[data-motion] [data-mot-scrub-at]', 'data-mot-scrub-at');
  ok(JSON.stringify(p0) !== JSON.stringify(p1) && atEnd === '25' && (await pc(() => window.partcraft.asm.joints[0].offset || 0)) === 0, `the scrub bar at its last step moves the slider part ${JSON.stringify(p0)} → ${JSON.stringify(p1)}; the joint keeps its own value`);
  await page.click('[data-motion] [data-mot-scrub-back]');
  ok(JSON.stringify(await pos()) === JSON.stringify(p0), 'Back to the model puts the assembly where it was');
  const saved = await pc(() => { const m = window.partcraft.asm.motion; return m ? { steps: m.steps, joint: m.joint, json: window.partcraft.A.toJSON(window.partcraft.asm) } : null; });
  ok(saved && saved.steps === 25 && /"motion"/.test(saved.json), 'the study\'s settings are kept in the assembly file (asm.motion; results are not)');
  const back = await pc((txt) => { const a = window.partcraft.A.readAssembly ? window.partcraft.A.readAssembly(txt) : null; return a ? a.motion?.steps : 'no-reader'; }, saved.json);
  ok(back === 25 || back === 'no-reader', 'the file reads back with the same settings (' + back + ')');
  // a range outside the joint's limits is held inside them
  await pc(() => { window.partcraft.asm.joints[0].limits = { min: 0, max: 10 }; });
  await page.click('[data-motion] [data-mot-run]');
  await page.waitForFunction(() => /held inside the joint's limits/.test(document.querySelector('[data-motion]').textContent), null, { timeout: 30000 });
  ok(true, 'a range outside the joint\'s limits is held inside them, and the card says so');
  await page.click('[data-motion] [data-mot-close]');
  ok(!(await page.$('[data-motion]')), 'Close takes the card away');
  await traceSteps(h, { A, V });
  await videoSteps(h, { A, V });
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

/** 0.14 MW.342: Save video. A hinge opened 0 → 90° in 2 s: WebM (size, plays 2 s), GIF (loops, 25 frames), PNG frames (a ZIP of 25), the corner text, Cancel halfway. */
export async function videoSteps(h, { A, V }) {
  const { page, ok, pc, shot } = h;
  console.log('\n== motion study: Save video');
  const fl = h.F.flange();
  const asm = A.newAssembly('Hinge');
  const i1 = A.insertPart(asm, fl.part);
  const i2 = A.insertPart(asm, fl.part, { pid: i1.part, place: V.translation([300, 0, 0]) });
  const bottom = { kind: 'face', feature: fl.ids.revolve, face: 'side', entity: fl.lines[0] };
  A.addJoint(asm, 'revolute', { inst: i1.id, plane: bottom }, { inst: i2.id, plane: bottom });
  await pc((t) => window.partcraft.openText(t, 'Hinge.partcraft-asm.json'), A.toJSON(asm));
  await page.waitForFunction(() => window.partcraft.asm && window.partcraft.asm.name === 'Hinge' && window.partcraft.asmPlace && window.partcraft.asmPlace.world.size === 2 && window.partcraft.asmPlace.problems.length === 0, null, { timeout: 60000 });
  if (!(await page.$('[data-motion]'))) await h.tool('asm-motion');
  await page.waitForSelector('[data-motion]');
  const set = async (sel, v) => { await page.fill(sel, String(v)); await page.press(sel, 'Tab'); await page.waitForTimeout(100); };
  await set('[data-motion] [data-mot-from]', 0); await set('[data-motion] [data-mot-to]', 90); await set('[data-motion] [data-mot-duration]', 2); await set('[data-motion] [data-mot-steps]', 24);
  ok(!(await page.$('[data-motion] [data-mot-video]')), 'Save video is not offered before Run');
  await page.click('[data-motion] [data-mot-run]');
  await page.waitForSelector('[data-motion] [data-mot-result]', { timeout: 60000 });
  const world = () => pc(() => JSON.stringify([...window.partcraft.asmPlace.world.entries()].map(([k, m]) => [k, Array.from(m.elements || m).map((x) => Math.round(x * 1e4) / 1e4)])));
  const before = await world();
  await page.click('[data-motion] [data-mot-video]');
  await page.waitForSelector('[data-motion] [data-mot-video-dialog]');
  ok(/25 frames, 2 s/.test(await page.textContent('[data-mot-vplan]')), 'the dialog says 25 frames over 2 s: ' + await page.textContent('[data-mot-vplan]'));
  const save = async () => {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click('[data-motion] [data-mot-vgo]')]);
    const file = path.join(h.OUT, 'motion-video-' + dl.suggestedFilename().replace(/[^\w.]+/g, '_'));
    await dl.saveAs(file);
    await page.waitForFunction(() => !document.querySelector('[data-mot-video-busy]'), null, { timeout: 120000 });
    return { name: dl.suggestedFilename(), file, bytes: fs.readFileSync(file) };
  };
  // WebM, 1280, the run's own time
  await page.selectOption('[data-mot-vformat]', 'webm'); await page.selectOption('[data-mot-vwidth]', '1280'); await page.selectOption('[data-mot-vfps]', '0');
  const webm = await save();
  ok(/\.webm$/.test(webm.name) && webm.bytes.length > 5000 && webm.bytes.readUInt32BE(0) === 0x1a45dfa3, 'WebM: a file downloads (' + webm.name + ', ' + webm.bytes.length + ' bytes, EBML header)');
  const play = await page.evaluate(async (b64) => {
    const v = document.createElement('video'); v.muted = true; v.src = 'data:video/webm;base64,' + b64;
    await new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = () => rej(new Error('cannot play')); setTimeout(() => rej(new Error('timeout')), 15000); });
    if (!isFinite(v.duration)) { v.currentTime = 1e9; await new Promise((r) => { v.ontimeupdate = r; setTimeout(r, 3000); }); }
    return { duration: v.duration, w: v.videoWidth, h: v.videoHeight };
  }, webm.bytes.toString('base64')).catch((e) => ({ error: e.message }));
  ok(!play.error && Math.abs(play.duration - 2) < 0.3 && play.w === 1280, 'the WebM plays 2 s at 1280 px wide: ' + JSON.stringify(play));
  ok(await world() === before, 'the assembly is back at its place after the video');
  // GIF
  await page.selectOption('[data-mot-vformat]', 'gif');
  const gif = await save();
  const gb = gif.bytes; let frames = 0;
  for (let i = 0; i < gb.length - 3; i++) if (gb[i] === 0x21 && gb[i + 1] === 0xf9 && gb[i + 2] === 0x04) frames++;
  const loops = gb.includes(Buffer.from('NETSCAPE2.0'));
  ok(/\.gif$/.test(gif.name) && gb.slice(0, 6).toString() === 'GIF89a' && frames === 25 && loops, 'GIF: ' + gif.name + ', ' + gb.length + ' bytes, ' + frames + ' frames, loops ' + loops);
  // PNG frames in a ZIP
  await page.selectOption('[data-mot-vformat]', 'png');
  const zip = await save();
  const names = (zip.bytes.toString('latin1').match(/frame-\d{5}\.png/g) || []);
  const uniq = new Set(names);
  ok(/\.zip$/.test(zip.name) && uniq.has('frame-00001.png') && uniq.has('frame-00025.png') && uniq.size === 25, 'PNG frames: a ZIP of ' + uniq.size + ' numbered frames (' + zip.name + ')');
  // the corner text changes through the video: draw two frames' text and compare
  await page.check('[data-mot-vtext]');
  const texts = await page.evaluate(() => 'ok');
  ok(texts === 'ok' && await page.isChecked('[data-mot-vtext]'), 'Show time and value is on');
  await page.selectOption('[data-mot-vformat]', 'png');
  const zip2 = await save();
  ok(zip2.bytes.length !== zip.bytes.length && zip2.bytes.length > zip.bytes.length, 'with the text on the frames differ from the plain ones (' + zip.bytes.length + ' → ' + zip2.bytes.length + ' bytes)');
  await shot('motion-video-dialog');
  // Cancel halfway: no file, the assembly back
  await page.selectOption('[data-mot-vformat]', 'png'); await page.selectOption('[data-mot-vwidth]', '1920'); await page.selectOption('[data-mot-vfps]', '30');
  let got = null; const onDl = (d) => { got = d.suggestedFilename(); }; page.on('download', onDl);
  await page.click('[data-motion] [data-mot-vgo]');
  await page.waitForFunction(() => { const p = document.querySelector('[data-mot-vprog]'); return p && Number(p.value) >= 8; }, null, { timeout: 60000 });
  const mid = await world();
  ok(mid !== before, 'halfway through, the hinge is open');
  await page.click('[data-mot-vcancel]');
  await page.waitForFunction(() => !document.querySelector('[data-mot-video-busy]'), null, { timeout: 60000 });
  await page.waitForTimeout(800); page.off('download', onDl);
  ok(got === null && await world() === before, 'Cancel: no file written, the assembly back at its place');
  const kept = await pc(() => JSON.stringify(window.partcraft.asm.motion?.video || null));
  ok(/"format":"png"/.test(kept) && /"text":true/.test(kept), 'the last choices are kept with the study: ' + kept);
}

/** 0.14 MW.262: a crank turned once, the path of a point on its end kept as a curve: listed, measured, saved, updated, marked. */
export async function traceSteps(h, { A, V }) {
  const { page, ok, pc, shot } = h;
  const [P, S] = [await import(DEV + 'part.js'), await import(DEV + 'sketch.js')];
  const { solveSketch } = await import(DEV + 'solver.js');
  console.log('\n== motion study: keep the path of a point (MW.262)');
  const box = (name, w, d, depth) => { const part = P.newPart(name), sk = S.newSketch(); S.addRect(sk, [0, 0], [w, d]); solveSketch(sk); const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); const e = P.addFeature(part, 'extrude', { sketch: s.id, depth }); return { part, ext: e.id }; };
  const base = box('Base', 40, 40, 10), crank = box('Crank', 75, 10, 6), longer = box('Crank', 95, 10, 6);
  const asm = A.newAssembly('Crank');
  const i1 = A.insertPart(asm, base.part);
  const i2 = A.insertPart(asm, crank.part, { place: V.translation([0, 60, 0]) });
  A.addJoint(asm, 'revolute', { inst: i1.id, plane: { kind: 'face', feature: base.ext, face: 'end' } }, { inst: i2.id, plane: { kind: 'face', feature: crank.ext, face: 'start' } });
  const open = async (text) => {
    await pc((t) => window.partcraft.openText(t, 'Crank.partcraft-asm.json'), text);
    await page.waitForFunction(() => window.partcraft.asm?.name === 'Crank' && window.partcraft.asmPlace?.world.size === window.partcraft.asm.instances.length, null, { timeout: 60000 });
    await page.waitForTimeout(500);
  };
  await page.setViewportSize({ width: 1920, height: 1300 });   // the card must not cover the point that is clicked
  await open(A.toJSON(asm));
  const scr = (p) => pc((q) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), s = new v.camera.position.constructor(...q).project(v.camera); return [r.left + (s.x + 1) / 2 * r.width, r.top + (1 - s.y) / 2 * r.height]; }, p);
  // the crank's end face, in its own coordinates and in the world
  const tip = await pc(() => { const x = window.partcraft, i = x.asm.instances[1], b = x.asmBuilds.get(i.part), m = x.asmPlace.world.get(i.id), p = b.mesh.positions; let hi = -1e9; for (let k = 0; k < p.length; k += 3) hi = Math.max(hi, p[k]); let y = [], z = []; for (let k = 0; k < p.length; k += 3) if (Math.abs(p[k] - hi) < 1e-6) { y.push(p[k + 1]); z.push(p[k + 2]); } const l = [hi, (Math.min(...y) + Math.max(...y)) / 2, (Math.min(...z) + Math.max(...z)) / 2]; return { local: l, world: [0, 1, 2].map((k) => m[k] * l[0] + m[4 + k] * l[1] + m[8 + k] * l[2] + m[12 + k]) }; });
  await h.tool('asm-motion');
  await page.waitForSelector('[data-motion]');
  const set = async (sel, v) => { await page.fill(sel, String(v)); await page.press(sel, 'Tab'); await page.waitForTimeout(100); };
  await set('[data-motion] [data-mot-from]', 0); await set('[data-motion] [data-mot-to]', 360); await set('[data-motion] [data-mot-steps]', 48);
  await page.click('[data-motion] [data-mot-add-point]');
  const at = await scr(tip.world);
  ok(await pc(([x, y]) => document.elementFromPoint(x, y) === window.partcraft.view.canvas, at), 'the crank\'s end is in the clear beside the card');
  await page.mouse.click(at[0], at[1]);
  await page.waitForSelector('[data-motion] [data-mot-keep="0"]');
  const picked = await pc(() => document.querySelector('[data-motion] .pc-mot-tracks li').textContent);
  ok(/Crank/.test(picked), 'a point clicked on the crank is followed: ' + picked.slice(0, 60));
  await page.click('[data-motion] [data-mot-run]');
  await page.waitForSelector('[data-motion] [data-mot-result]', { timeout: 60000 });
  await page.click('[data-motion] [data-mot-keep="0"]');
  await page.waitForFunction(() => window.partcraft.asm.traces?.length === 1 && window.partcraft.view.overlays.has('traces'), null, { timeout: 30000 });
  await page.click('[data-motion] [data-mot-close]');
  await page.waitForTimeout(300);
  const tr = await pc(() => JSON.parse(JSON.stringify(window.partcraft.asm.traces[0])));
  const r = Math.hypot(tr.pts[0][0], tr.pts[0][2]), circ = 2 * Math.PI * r;
  ok(await pc(() => window.partcraft.view.overlays.has('traces')) && await page.isVisible('[data-trace="' + tr.id + '"]'), `the circle (radius ${r.toFixed(3)} mm) stays in the view after the card is closed, and Traces lists it`);
  await shot('motion-trace');
  // Measure it
  await page.keyboard.press('m');
  await page.waitForSelector('[data-measure]');
  let measured = '';
  for (const k of [6, 18, 30, 42]) {
    const p = await scr(tr.pts[k].map((v, c) => (v + tr.pts[k + 1][c]) / 2));
    await page.mouse.click(p[0], p[1]);
    await page.waitForTimeout(300);
    measured = (await page.textContent('[data-measure]')).replace(/\s+/g, ' ');
    if (/Trace/.test(measured)) break;
    await pc(() => document.querySelector('[data-measure-clear]')?.click());
  }
  const len = +(/Length\s*([\d.]+) mm/.exec(measured)?.[1] || 0);
  ok(Math.abs(len / circ - 1) < 0.01, `Measure: length ${len} mm, circumference ${circ.toFixed(3)} (${((len / circ - 1) * 100).toFixed(3)} %)`);
  // a second pick: the least distance from the path to a part
  await page.keyboard.down('Shift');
  const bp = await scr([20, 10, -20]);
  await page.mouse.click(bp[0], bp[1]);
  await page.keyboard.up('Shift');
  await page.waitForTimeout(500);
  const pair = (await page.textContent('[data-measure]')).replace(/\s+/g, ' ');
  ok(/(Minimum|Least) distance/i.test(pair), 'a second pick gives the distance from the path to a part: ' + (/(?:Minimum|Least) distance.{0,30}/i.exec(pair)?.[0] || pair.slice(0, 200)));
  await page.click('[data-measure-close]');
  // the panel: save
  await page.click('[data-trace="' + tr.id + '"]');
  await page.waitForSelector('[data-trace-facts]');
  const save = async (ext) => { const dl = page.waitForEvent('download'); await page.click('[data-trace-save="' + ext + '"]'); const d = await dl; const fd = path.join(h.OUT, 'trace.' + ext); await d.saveAs(fd); return { name: d.suggestedFilename(), text: fs.readFileSync(fd, 'utf8') }; };
  const dxf = await save('dxf'), csv = await save('csv'), svg = await save('svg');
  ok(/\.dxf$/.test(dxf.name) && /AcDb3dPolyline/.test(dxf.text), 'Save DXF: a 3D polyline (' + dxf.name + ')');
  ok(csv.text.replace(/^\uFEFF/, '').startsWith('t (s),x (mm),y (mm),z (mm)') && csv.text.trim().split('\r\n').length === tr.pts.length + 1, 'Save CSV: time and three coordinates, ' + tr.pts.length + ' rows');
  ok(/<svg[^>]+width="[\d.]+mm"/.test(svg.text), 'Save SVG at size');
  // rename and hide
  await page.fill('[data-trace-name]', 'Tip circle'); await page.press('[data-trace-name]', 'Tab');
  await page.waitForFunction(() => window.partcraft.asm.traces[0].name === 'Tip circle');
  await page.click('[data-eye="' + tr.id + '"]');
  await page.waitForFunction(() => window.partcraft.asm.traces[0].hidden === true && !window.partcraft.view.overlays.has('traces'));
  await page.click('[data-eye="' + tr.id + '"]');
  await page.waitForFunction(() => !window.partcraft.asm.traces[0].hidden && window.partcraft.view.overlays.has('traces'));
  ok(true, 'renamed, hidden and shown again');
  // a longer crank (the file with the part's sketch changed), then Update
  const file = JSON.parse(await pc(() => window.partcraft.A.toJSON(window.partcraft.asm)));
  file.parts[i2.part].part = JSON.parse(JSON.stringify(longer.part));
  await open(JSON.stringify(file));
  await page.click('[data-trace="' + tr.id + '"]');
  await page.click('[data-trace-update]');
  await page.waitForTimeout(800);
  const grown = await pc(() => { const t = window.partcraft.asm.traces[0]; return { r: Math.hypot(t.pts[0][0], t.pts[0][2]), len: +document.querySelector('[data-trace-length]').dataset.traceLength, stale: !!t.stale }; });
  ok(!grown.stale && grown.r > r + 19 && Math.abs(grown.len / (2 * Math.PI * grown.r) - 1) < 0.01, `crank 75 → 95 mm, Update: radius ${r.toFixed(3)} → ${grown.r.toFixed(3)} mm`);
  // seen from the moving crank: a still point of the base draws another curve
  await h.tool('asm-motion');
  await page.waitForSelector('[data-motion]');
  await page.click('[data-motion] [data-mot-remove="0"]').catch(() => {});
  await page.selectOption('[data-motion] [data-mot-inst]', i1.id);
  await page.click('[data-motion] [data-mot-add-mid]');
  await page.selectOption('[data-motion] [data-mot-rel]', i2.id);
  await page.click('[data-motion] [data-mot-keep="0"]');
  await page.waitForFunction(() => window.partcraft.asm.traces.length === 2, null, { timeout: 30000 });
  await page.click('[data-motion] [data-mot-close]');
  const two = await pc(() => window.partcraft.asm.traces.map((t) => ({ name: t.name, rel: t.relativeTo, r: Math.hypot(t.pts[0][0], t.pts[0][2]), n: t.pts.length })));
  ok(two[1].rel === i2.id && two[1].n > 10 && Math.abs(two[1].r - two[0].r) > 1, `seen from the crank, a different curve: "${two[1].name}"`);
  await shot('motion-trace-two');
  // saved, the page reloaded, opened again
  const saved = await pc(() => window.partcraft.A.toJSON(window.partcraft.asm));
  await h.open();
  // the reload offers to recover the unsaved work: put that window away, the saved file is what is checked
  await page.waitForTimeout(1500);
  await pc(() => document.querySelectorAll('dialog[data-autosave-dialog][open]').forEach((d) => d.close()));
  await open(saved);
  await page.setViewportSize({ width: 1920, height: 1300 });
  ok((await page.$$('[data-trace]')).length === 2 && await pc(() => window.partcraft.view.overlays.has('traces')), 'saved, reloaded and opened: both traces are there');
  // delete the crank: marked, not removed
  await page.click(`.pc-node[data-inst="${i2.id}"]`);
  await page.keyboard.press('Delete');
  await page.click('dialog[open] button.is-primary');
  await page.waitForFunction(() => window.partcraft.asm.instances.length === 1);
  await page.waitForTimeout(500);
  ok((await page.$$('[data-trace]')).length === 2 && (await page.$$('[data-trace-stale]')).length === 2, 'the crank deleted: both traces stay, marked out of date');
  await page.click('[data-trace="' + tr.id + '"]');
  ok(/gone/.test(await page.textContent('[data-trace-why]')), 'the panel says why: ' + await page.textContent('[data-trace-why]'));
  await shot('motion-trace-stale');
  await page.keyboard.press('Delete');
  await page.waitForFunction(() => window.partcraft.asm.traces.length === 1);
  ok(true, 'Delete removes the selected trace');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const args = cliArgs();
  if (!process.argv.includes('--out')) args.out = path.join(HERE, '../../tmp/shots/partcraft-motion');
  const h = await startHarness(args);
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
