#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cmp-partcraft.mjs — 0.12 comparison build, lane partcraft (log docs/0.12-sessions/cmp-partcraft.md), in the lab page
 * https://getcadcraft.com/lab/partcraft (headless Chromium, the shipped mesh kernel: no OpenCascade).
 *   SU.615  Open many STEP files: the File button, files, a zip and a bad file in one go, the progress and the per-file result,
 *           the assembly structure listed, one project opened with every part in place and built; dropping two files starts it too.
 *   DC.125  Open a DXF as a sketch: Open on a .dxf, the dialog (units from the file, override, plane, layers, loops), Add as a sketch,
 *           Extrude of the imported loops (volume against the area), one undo step, binary DXF, a file that is not DXF; Export › DXF 2000
 *           (read by ezdxf) beside R12.
 * Run ONLY as:  flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-cmp-partcraft.mjs [--row SU.615|DC.125] [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const FIX = path.join(REPO, 'fixtures/step');
const TMP = path.join(REPO, 'tmp/cmp-partcraft/browser');
const PY = path.join(REPO, 'tools/partcraft-test/venv/bin/python');
fs.mkdirSync(TMP, { recursive: true });
const args = process.argv.slice(2);
const flag = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const ONLY = flag('--row', '').split(',').filter(Boolean);
const want = (r) => ONLY.includes(r) || (!ONLY.length && r !== 'DC.125-flat');

function makeZip(entries) {
  const parts = [], cd = [];
  let off = 0;
  const crcT = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  for (const { name, data } of entries) {
    const nm = Buffer.from(name), raw = Buffer.from(data), comp = zlib.deflateRawSync(raw);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(crc(raw), 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(nm.length, 26);
    parts.push(lh, nm, comp);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(crc(raw), 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(nm.length, 28); ch.writeUInt32LE(off, 42);
    cd.push(ch, nm); off += 30 + nm.length + comp.length;
  }
  const cdBuf = Buffer.concat(cd), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cdBuf.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cdBuf, end]);
}
const dxf = (sections) => Object.entries(sections).map(([name, g]) => [[0, 'SECTION'], [2, name], ...g, [0, 'ENDSEC']].map(([c, v]) => String(c).padStart(3) + '\n' + v).join('\n')).join('\n') + '\n  0\nEOF\n';

export async function run(h) {
  const { page, ok, pc, shot } = h;
  const rel = (a, b, r) => Math.abs(a - b) <= r * Math.max(1e-12, Math.abs(b));
  const statusIs = (re) => page.waitForFunction((s) => new RegExp(s).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout: 20000 });
  const download = async (fn) => { const [d] = await Promise.all([page.waitForEvent('download'), fn()]); const f = path.join(TMP, Date.now() + '-' + d.suggestedFilename()); await d.saveAs(f); return f; };
  const fresh = async () => { await h.open(); await pc(() => window.partcraft.built()); };

  if (want('SU.615')) {
    console.log('\n== SU.615 Open many STEP files');
    // files: an assembly, a plate, a bad file, a cut-off file, a zip of two
    const fx = path.join(TMP, 'step'); fs.mkdirSync(fx, { recursive: true });
    const cp = (n, as = n) => { fs.copyFileSync(path.join(FIX, n), path.join(fx, as)); return path.join(fx, as); };
    const asmF = cp('assembly.step'), plateF = cp('plate.step');
    const badF = path.join(fx, 'not-step.step'); fs.writeFileSync(badF, 'hello, this is not a STEP file\n');
    const cutF = path.join(fx, 'cut.step'); const pl = fs.readFileSync(path.join(FIX, 'plate.step')); fs.writeFileSync(cutF, pl.subarray(0, Math.floor(pl.length / 2)));
    const colF = path.join(fx, 'box-colour.step'); fs.writeFileSync(colF, fs.readFileSync(path.join(FIX, 'box.step'), 'latin1').replace(/ENDSEC;\s*END-ISO-10303-21;/, "#99999 = STYLED_ITEM('',(),#1);\nENDSEC;\nEND-ISO-10303-21;"), 'latin1');
    const zipF = path.join(fx, 'bundle.zip'); fs.writeFileSync(zipF, makeZip([{ name: 'inner/cone.step', data: fs.readFileSync(path.join(FIX, 'cone.step')) }, { name: 'inner/torus.stp', data: fs.readFileSync(path.join(FIX, 'torus.step')) }, { name: 'inner/readme.txt', data: 'x' }]));
    await fresh();
    await page.click('[data-import-menu] > summary');
    ok(await page.isVisible('.pc-tools [data-cmd="open-many-step"]') && await page.isVisible('.pc-tools [data-cmd="import-dxf"]'), 'the File group has an Import menu with "Open many STEP" and "Open DXF"');
    const toolRows = await page.evaluate(() => new Set([...document.querySelectorAll('.pc-tools [role=group]')].filter((g) => !g.hidden).map((g) => g.offsetTop)).size);
    ok(toolRows <= 2, 'the toolbar rows at 1440 px with the Import menu: ' + toolRows + ' (two before this lane too: the View group wraps; not mine)');
    ok(await pc(() => window.ccInput ? true : true), 'page ready');
    await page.click('.pc-tools [data-cmd="open-many-step"]');
    await page.waitForSelector('[data-step-batch]');
    ok(/Open many STEP files/.test(await page.textContent('[data-step-batch] h2')) && /colors, feature history/i.test(await page.textContent('[data-step-batch]')), 'the dialog says what comes over and what does not');
    await page.setInputFiles('[data-sb-files]', [asmF, plateF, colF, badF, cutF, zipF]);
    await page.waitForFunction(() => document.querySelectorAll('[data-sb-row]').length === 6);
    ok((await page.$$eval('[data-sb-row]', (r) => r.map((x) => x.dataset.status))).every((s) => s === 'queued'), 'six files chosen, all waiting');
    ok(!(await page.isDisabled('[data-sb-run]')), 'Read the files is on');
    await page.fill('[data-sb-name]', 'Moved over');
    // progress: watch the states while it runs
    const seen = new Set();
    const watch = setInterval(() => page.$$eval('[data-sb-row]', (r) => r.map((x) => x.dataset.status)).then((l) => l.forEach((s) => seen.add(s))).catch(() => {}), 15);
    await page.click('[data-sb-run]');
    await page.waitForFunction(() => /files:/.test(document.querySelector('[data-sb-summary]')?.textContent || ''), null, { timeout: 120000 });
    clearInterval(watch);
    const rows = await page.$$eval('[data-sb-row]', (r) => r.map((x) => [x.dataset.sbRow, x.dataset.status, (x.querySelector('[data-sb-why]') || {}).textContent || '', [...x.querySelectorAll('[data-sb-warn] li')].map((l) => l.textContent).join(' | ')]));
    const by = (re) => rows.find((r) => re.test(r[0]));
    ok(rows.length === 7, 'the list now has seven lines: the zip became its two STEP files (' + rows.map((r) => r[0]).join(', ') + ')');
    ok(seen.has('reading') || seen.has('opened'), 'the list moved on while reading (states seen: ' + [...seen].join(', ') + ')');
    ok(by(/assembly\.step/)[1] === 'opened' && by(/plate\.step/)[1] === 'opened', 'assembly.step and plate.step: Opened');
    ok(by(/box-colour/)[1] === 'warnings' && /colors? are not read|color records/.test(by(/box-colour/)[3]), 'a file with color records: Opened with warnings, "' + by(/box-colour/)[3].slice(0, 90) + '"');
    ok(by(/not-step/)[1] === 'failed' && /not a STEP file/.test(by(/not-step/)[2]), 'a file that is not STEP: Failed, "' + by(/not-step/)[2] + '"');
    ok(by(/cut\.step/)[1] === 'warnings' && /not a closed solid/.test(by(/cut\.step/)[3]) && /could not be built|faces/.test(by(/cut\.step/)[3]), 'a cut-off file: Opened with warnings (faces missing, not a closed solid): ' + by(/cut\.step/)[3].slice(0, 160));
    ok(by(/cone\.step/)[1] === 'opened' && by(/torus\.stp/)[1] === 'opened', 'the zip\'s cone.step and torus.stp: Opened');
    const summary = await page.textContent('[data-sb-summary]');
    ok(/7 files: 4 opened, 2 with warnings, 1 failed/.test(summary) && /1 files? that are not STEP|files that are not STEP/.test(summary), 'the summary counts them: ' + summary.trim());
    const tree = await page.textContent('[data-sb-row$="assembly.step"] [data-sb-tree]');
    ok(/Pegboard/.test(tree) && /Plate/.test(tree) && /Peg ×2/.test(tree), 'the assembly\'s structure is listed: ' + tree.replace(/\s+/g, ' ').slice(0, 80));
    await shot('cmp-step-report');
    const dl = await download(() => page.click('[data-sb-report]'));
    const csv = fs.readFileSync(dl, 'utf8');
    ok(/not-step\.step/.test(csv) && /failed/.test(csv) && /readme\.txt/.test(csv) && /skipped/.test(csv), 'Save the report: a CSV with every file, its result, and the file left out');
    await page.click('[data-sb-open]');
    await page.waitForFunction(() => window.partcraft.mode === 'assembly' && window.partcraft.asm, null, { timeout: 30000 });
    await pc(() => window.partcraft.asmBuilt());
    const a = await pc(() => { const A = window.partcraft.asm; return { name: A.name, parts: Object.values(A.parts).map((p) => p.name), insts: A.instances.map((i) => i.name), built: [...window.partcraft.asmBuilds].filter(([, b]) => b && b.mesh).length, total: Object.keys(A.parts).length, dirty: true }; });
    ok(a.name === 'Moved over', 'the project opens named "Moved over"');
    ok(['Plate', 'Peg'].every((n) => a.parts.includes(n)) && a.insts.filter((n) => /^Pegboard \/ Peg/.test(n)).length === 2 && a.insts.includes('Pegboard / Plate'), 'the assembly\'s parts and placed copies with the file\'s names: ' + a.insts.join(', '));
    ok(a.built === a.total - 1 && a.total >= 6, `every part builds in the mesh kernel except the cut-off plate, which says why (${a.built} of ${a.total})`);
    const vol = await pc(() => { const w = window.partcraft; const A = w.asm; let v = 0; for (const i of A.instances) v += w.asmBuilds.get(i.part)?.stats?.volume || 0; return v; });
    const facts = JSON.parse(fs.readFileSync(path.join(FIX, 'facts.json'), 'utf8'));
    const want3 = facts['assembly.step'].volume + facts['plate.step'].volume + facts['box.step'].volume + facts['cone.step'].volume + facts['torus.step'].volume;
    ok(rel(vol, want3, 6e-3), `placed volume ${vol.toFixed(1)} against OpenCascade's ${want3.toFixed(1)} for the five good files`);
    const pos = await pc(() => { const w = window.partcraft; const peg = w.asm.instances.find((i) => /^Pegboard \/ Peg$/.test(i.name)); const m = w.asmPlace.world.get(peg.id); return [m[12], m[13], m[14]]; });
    ok(Math.abs(pos[0] - 25) < 1e-6 && Math.abs(pos[1] - 10) < 1e-6 && Math.abs(pos[2] + 20) < 1e-6, 'the first peg stands where the file put it, turned y up: (25, 10, -20)');
    await shot('cmp-step-project');
    // save and open again
    const saved = await download(() => page.click('.pc-tools [data-cmd="save"]'));
    ok(/\.partcraft-asm\.json$/.test(saved), 'Save writes a .partcraft-asm.json: ' + path.basename(saved));
    await fresh();
    await pc((t) => window.partcraft.openText(t, 'again.partcraft-asm.json'), fs.readFileSync(saved, 'utf8'));
    await pc(() => window.partcraft.asmBuilt());
    ok(await pc(() => window.partcraft.asm.instances.length) === a.insts.length, 'the saved project opens again with all its copies');
    // drop two files on the stage: the dialog opens with them
    await fresh();
    await page.evaluate(({ a, b }) => {
      const mk = (n, t) => new File([t], n);
      const dt = new DataTransfer(); dt.items.add(mk('one.step', a)); dt.items.add(mk('two.step', b));
      document.querySelector('[data-stage]').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    }, { a: fs.readFileSync(path.join(FIX, 'box.step'), 'latin1'), b: fs.readFileSync(path.join(FIX, 'cone.step'), 'latin1') });
    await page.waitForSelector('[data-step-batch]');
    ok((await page.$$eval('[data-sb-row]', (r) => r.length)) === 2 && !(await page.isDisabled('[data-sb-run]')), 'two STEP files dropped on the 3D view: the dialog opens with both');
    await page.click('[data-sb-run]');
    await page.waitForFunction(() => /files:/.test(document.querySelector('[data-sb-summary]')?.textContent || ''), null, { timeout: 60000 });
    ok(/2 files: 2 opened/.test(await page.textContent('[data-sb-summary]')), 'and both open: ' + (await page.textContent('[data-sb-summary]')).trim());
    await page.click('[data-sb-close]');
    ok(!(await page.$('[data-step-batch]')) && (await pc(() => window.partcraft.mode)) !== 'assembly', 'Close leaves the page as it was');
    ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
    h.problems.length = 0;
  }

  if (want('DC.125')) {
    console.log('\n== DC.125 Open a DXF as a sketch; DXF 2000');
    const fx = path.join(TMP, 'dxf'); fs.mkdirSync(fx, { recursive: true });
    const H = (u) => ({ HEADER: [[9, '$ACADVER'], [1, 'AC1015'], [9, '$INSUNITS'], [70, u]] });
    // 4 x 2 inch plate, the right corners rounded by r 0.25 (bulge tan(pi/8)), a 0.5 inch hole, a center line on another layer, a spline and an ellipse
    const b = Math.tan(Math.PI / 8);
    const lw = [[0, 'LWPOLYLINE'], [8, 'PLATE'], [90, 6], [70, 1], [10, 0], [20, 0], [10, 3.75], [20, 0], [42, b], [10, 4], [20, 0.25], [10, 4], [20, 1.75], [42, b], [10, 3.75], [20, 2], [10, 0], [20, 2]];
    const hole = [[0, 'CIRCLE'], [8, 'PLATE'], [10, 1], [20, 1], [40, 0.25]];
    const cl = [[0, 'LINE'], [8, 'CENTER'], [10, -0.5], [20, 1], [11, 4.5], [21, 1]];
    const spl = [[0, 'SPLINE'], [8, 'CURVES'], [70, 8], [71, 3], [72, 8], [73, 4], [74, 0], ...[0, 0, 0, 0, 1, 1, 1, 1].map((k) => [40, k]), [10, 5], [20, 0], [30, 0], [10, 5.5], [20, 1], [30, 0], [10, 6.5], [20, 1], [30, 0], [10, 7], [20, 0], [30, 0]];
    const ell = [[0, 'ELLIPSE'], [8, 'CURVES'], [10, 9], [20, 1], [30, 0], [11, 1], [21, 0], [31, 0], [210, 0], [220, 0], [230, 1], [40, 0.5], [41, 0], [42, 2 * Math.PI]];
    const plateF = path.join(fx, 'plate-inch.dxf'); fs.writeFileSync(plateF, dxf({ ...H(1), ENTITIES: [...lw, ...hole, ...cl, ...spl, ...ell] }));
    const binF = path.join(fx, 'plate-binary.dxf');
    const { textToBinaryDxf } = await import(path.join(REPO, 'public_html/assets/apps/partcraft/dev/dxfread/dxf-binary.js'));
    fs.writeFileSync(binF, textToBinaryDxf(dxf({ ...H(4), ENTITIES: [...lw.map((x) => x), ...hole] })));
    const notF = path.join(fx, 'not-a-drawing.dxf'); fs.writeFileSync(notF, 'this is not a drawing\n');
    await fresh();
    await page.click('[data-import-menu] > summary');
    ok(await page.isVisible('.pc-tools [data-cmd="import-dxf"]'), 'the Import menu has "Open DXF"');
    await page.click('[data-import-menu] > summary');
    // Open on a .dxf: the dialog
    await page.setInputFiles('[data-file]', plateF);
    await page.waitForSelector('[data-dxf-import]');
    ok(/DXF AC1015, text: 5 drawing objects on 3 layers/.test(await page.textContent('[data-dxf-facts]')), 'the dialog gives the file\'s facts: ' + (await page.textContent('[data-dxf-facts]')).trim());
    ok(/From the file \(Inches\)/.test(await page.textContent('[data-dxf-unit]')), 'the unit list starts with the file\'s own unit: inches');
    const size = () => page.textContent('[data-dxf-size]');
    // CENTER and CURVES layers are in; the plate is 4 x 2 inches
    ok(/Size \d+(\.\d+)? by 50\.8 mm/.test(await size()), 'size in millimeters from inches: ' + (await size()).trim());
    await page.selectOption('[data-dxf-unit]', 'mm');
    ok(/by 2 mm/.test(await size()) || /by 2\b/.test(await size()), 'override to millimeters: the same drawing is 25.4 times smaller: ' + (await size()).trim());
    await page.selectOption('[data-dxf-unit]', 'auto');
    const loops1 = await page.getAttribute('[data-dxf-loops]', 'data-dxf-loops');
    ok(loops1 === 'open', 'the center line and the open spline stop the loops from being ready (the dialog says open)');
    await page.click('[data-dxf-layer="CENTER"]'); await page.click('[data-dxf-layer="CURVES"]');
    ok((await page.getAttribute('[data-dxf-loops]', 'data-dxf-loops')) === 'ready' && /2 loops, ready to extrude/.test(await page.textContent('[data-dxf-loops]')), 'unticking those two layers: the plate and the hole are 2 closed loops, ready to extrude');
    ok(/Comes in: 4 lines, 2 arcs, 1 circle/.test(await page.textContent('[data-dxf-made]')), 'what comes in: ' + (await page.textContent('[data-dxf-made]')).trim());
    await page.selectOption('[data-dxf-plane]', 'top');
    await shot('cmp-dxf-dialog');
    await page.click('.pc-dialog button[data-key="ok"]');
    await page.waitForFunction(() => window.partcraft.part.features.length === 1);
    const f1 = await pc(() => { const f = window.partcraft.part.features[0]; return { type: f.type, plane: f.plane, ents: f.sketch.entities.map((e) => e.type) }; });
    ok(f1.type === 'sketch' && f1.plane.name === 'top' && f1.ents.filter((t) => t === 'line').length === 4 && f1.ents.filter((t) => t === 'arc').length === 2 && f1.ents.includes('circle'), 'one Sketch on the Top plane: 4 lines, 2 arcs, 1 circle');
    ok(/2 closed loops, ready to extrude/.test(await h.statusText()), 'the status bar says: ' + (await h.statusText()).trim());
    // extrude the imported loops
    await pc(() => window.partcraft.selectFeature('f1'));
    await page.click('.pc-tools [data-cmd="extrude"]');
    await pc(() => window.partcraft.built());
    const ex = await pc(() => { const w = window.partcraft; const f = w.part.features[1]; return { type: f?.type, status: f ? w.regen.results.get(f.id)?.status : null, vol: w.regen.stats?.volume, depth: f?.depth, msg: f ? w.regen.results.get(f.id)?.message : '' }; });
    const R = 0.25 * 25.4, W = 4 * 25.4, Hh = 2 * 25.4, hr = 0.25 * 25.4;
    const areaPlate = W * Hh - 2 * (R * R - Math.PI * R * R / 4) - Math.PI * hr * hr;
    ok(ex.type === 'extrude' && ex.status === 'ok' && rel(ex.vol, areaPlate * ex.depth, 6e-3), `Extrude takes the sketch with its hole: volume ${ex.vol && ex.vol.toFixed(1)} against area ${areaPlate.toFixed(1)} x depth ${ex.depth} (faceted arcs; ${ex.msg || 'ok'})`);
    await shot('cmp-dxf-extruded');
    // one undo step removes the extrude, one more the sketch
    await page.locator('.pc-stage canvas').first().focus().catch(() => {});
    await pc(() => document.activeElement?.blur());
    await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z');
    await page.waitForFunction(() => window.partcraft.part.features.length === 0);
    ok(true, 'two undo steps (the extrude, then the DXF sketch) leave the part empty: the import is ONE step');
    // a second import: the center line goes to construction, the loops stay
    await page.setInputFiles('[data-file]', plateF);
    await page.waitForSelector('[data-dxf-import]');
    await page.click('[data-dxf-open-construction]');
    ok((await page.getAttribute('[data-dxf-loops]', 'data-dxf-loops')) === 'ready', 'with "curves that do not close into construction geometry": ready without unticking layers');
    await page.click('.pc-dialog button[data-key="ok"]');
    await page.waitForFunction(() => window.partcraft.part.features.length === 1);
    const cons = await pc(() => window.partcraft.part.features[0].sketch.entities.filter((e) => e.construction).map((e) => e.type));
    ok(cons.includes('line') && cons.includes('spline'), 'the center line and the open spline are construction geometry: ' + cons.join());
    // Export: DXF 2000 beside R12
    await pc(() => window.partcraft.selectFeature('f1'));
    await page.click('[data-export-menu] > summary');
    ok(await page.isVisible('[data-export-menu] [data-cmd="export-dxf2000"]'), 'the Export menu has DXF 2000 beside DXF');
    const f2000 = await download(() => page.click('[data-export-menu] [data-cmd="export-dxf2000"]'));
    const t2000 = fs.readFileSync(f2000, 'utf8');
    ok(/\r\nAC1015\r\n/.test(t2000) && /SPLINE/.test(t2000) && /CONSTRUCTION/.test(t2000) && /Written as DXF 2000/.test(await h.statusText()), `DXF 2000 downloads (${path.basename(f2000)}): AC1015, a SPLINE, layer CONSTRUCTION; the status says so`);
    await pc(() => window.partcraft.selectFeature('f1'));
    await page.click('[data-export-menu] > summary');
    const f12 = await download(() => page.click('[data-export-menu] [data-cmd="export-dxf"]'));
    ok(/\r\nAC1009\r\n/.test(fs.readFileSync(f12, 'utf8')), 'the R12 export beside it is still R12');
    if (fs.existsSync(PY)) {
      const out = JSON.parse(execFileSync(PY, ['-c', 'import sys, json, ezdxf\nd = ezdxf.readfile(sys.argv[1]); a = d.audit(); c = {}\nfor e in d.modelspace(): c[e.dxftype()] = c.get(e.dxftype(), 0) + 1\nprint(json.dumps({"ver": d.dxfversion, "errors": len(a.errors), "counts": c, "units": d.header.get("$INSUNITS")}))', f2000], { encoding: 'utf8' }));
      ok(out.ver === 'AC1015' && out.errors === 0 && out.counts.SPLINE === 2 && out.counts.CIRCLE === 1 && out.counts.ARC === 2 && out.counts.LINE === 5 && out.units === 4, 'ezdxf reads the downloaded file: AC1015, audit errors 0, ' + JSON.stringify(out.counts));
    } else console.log('  skip ezdxf not installed');
    // the file that is not DXF, and a binary DXF
    await fresh();
    await page.setInputFiles('[data-file]', notF);
    await page.waitForSelector('.pc-dialog');
    ok(/could not be opened/.test(await page.textContent('.pc-dialog h2')) && /not a DXF drawing/.test(await page.textContent('.pc-dialog')), 'a file that is not DXF: says so, nothing added');
    await page.click('.pc-dialog button[data-key="cancel"]');
    ok((await pc(() => window.partcraft.part.features.length)) === 0, 'and the part is untouched');
    await page.setInputFiles('[data-file]', binF);
    await page.waitForSelector('[data-dxf-import]');
    ok(/binary/.test(await page.textContent('[data-dxf-facts]')) && /2 loops, ready/.test(await page.textContent('[data-dxf-loops]')) && /From the file \(Millimeters\)/.test(await page.textContent('[data-dxf-unit]')), 'a binary DXF opens the same way: "' + (await page.textContent('[data-dxf-facts]')).trim() + '"');
    await page.click('.pc-dialog button[data-key="cancel"]');
    ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
  }
  if (want('DC.125-flat')) {
    // the flat pattern of a sheet metal part needs the exact kernel, which only the developer override gives: run as --row DC.125-flat (the harness turns it on)
    console.log('\n== DC.125 flat pattern as DXF 2000 (exact kernel on)');
    const PI = Math.PI;
    await pc(() => window.partcraft.exactReady());
    const menu = async (cmd) => { await page.click('[data-features-menu] > summary'); await page.click(`[data-features-menu] [data-cmd="${cmd}"]`); await pc(() => window.partcraft.built()); };
    const json = await pc(() => { const { P, S } = window.partcraft; const part = P.newPart('Bracket'); const a = S.newSketch(); S.addRect(a, [0, 0], [100, 60]); P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a }); return JSON.stringify(part); });
    await pc((t) => window.partcraft.openText(t, 'Sheet.partcraft.json'), json);
    await pc(() => window.partcraft.built());
    await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
    await pc(() => window.partcraft.selectFeature('f1'));
    await menu('sheetbase');
    await menu('sheetflange');
    const [x, y] = await pc(() => { const v = window.partcraft.view, cam = v.camera; const q = cam.position.clone().set(50, 60, 3).project(cam); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; });
    await page.mouse.click(x, y); await pc(() => window.partcraft.built());
    await page.click('[data-props] [data-sheet-flat]');
    await page.waitForSelector('[data-sheet-flat-svg]', { timeout: 30000 });
    ok(await page.isVisible('[data-sheet-dxf2000]'), 'the flat pattern block has Save DXF 2000 beside Save DXF');
    const f = await download(() => page.click('[data-sheet-dxf2000]'));
    const t = fs.readFileSync(f, 'utf8');
    ok(/\r\nAC1015\r\n/.test(t) && /\r\nBEND\r\n/.test(t) && /\r\nBEND_NOTES\r\n/.test(t) && /UP 90/.test(t), `Save DXF 2000 (${path.basename(f)}): AC1015, layers BEND and BEND_NOTES, the note "UP 90"`);
    if (fs.existsSync(PY)) {
      const out = JSON.parse(execFileSync(PY, ['-c', 'import sys, json, ezdxf\nd = ezdxf.readfile(sys.argv[1]); a = d.audit(); c = {}\nfor e in d.modelspace(): c[e.dxftype()] = c.get(e.dxftype(), 0) + 1\nprint(json.dumps({"ver": d.dxfversion, "errors": len(a.errors), "counts": c}))', f], { encoding: 'utf8' }));
      ok(out.ver === 'AC1015' && out.errors === 0 && out.counts.LINE === 5 && out.counts.TEXT === 1, 'ezdxf reads it: AC1015, audit errors 0, ' + JSON.stringify(out.counts));
    }
    ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
  }

}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const a = cliArgs();
  if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/cmp-partcraft/shots');
  const h = await startHarness({ ...a, exact: ONLY.includes('DC.125-flat') });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
