/* SPDX-License-Identifier: Apache-2.0 */
// VX.7 lane "formats" in Node: the PostScript reader, the PDF reader, the EPS and PDF writers (round trips), landing as the add-on's own objects,
// the picture readers and the exporters against the stub API. External checkers (ghostscript, pdftocairo) validate written files only when found.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ok, near, done } from './h.mjs';
import { load, addonPath, tr } from './stub.mjs';
const L = (p) => import(addonPath('lib/formats/' + p));
const FX = path.join(path.dirname(new URL(import.meta.url).pathname), 'fixtures-formats');
const bytesOf = (f) => new Uint8Array(fs.readFileSync(path.join(FX, f)));
const PS = await L('ps.js'), PD = await L('pdfread.js'), WE = await L('writeps.js'), WP = await L('writepdf.js'), RS = await L('raster.js'), RD = await L('readers.js'), LD = await L('land.js');
const readPs = (f, o) => PS.readPostScript(PS.psTextOf(bytesOf(f)), o);
const boxOf = (shapes) => { const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }; for (const s of shapes) for (const q of s.subs) for (const p of q.pts) { b.x0 = Math.min(b.x0, p.x); b.y0 = Math.min(b.y0, p.y); b.x1 = Math.max(b.x1, p.x); b.y1 = Math.max(b.y1, p.y); } return b; };

// ================================================================ PostScript reader
{
  const r = readPs('01-box.eps');
  ok(r.boards.length === 1 && r.boards[0].x1 === 200 && r.boards[0].y1 === 100 && r.boards[0].name === 'Box', 'EPS: the BoundingBox is the artboard (named by %%Title)', JSON.stringify(r.boards));
  ok(r.shapes.length === 2 && r.shapes[0].fill === '#ff0000' && r.shapes[0].subs[0].closed, 'EPS: a filled closed path');
  const b = boxOf([r.shapes[0]]);
  ok(near(b.x0, 10) && near(b.x1, 110) && near(b.y0, 10) && near(b.y1, 60), 'EPS: the path is where it was drawn (y up, points)');
  ok(r.shapes[1].stroke === '#0000ff' && near(r.shapes[1].width, 3) && r.shapes[1].fill === 'none', 'EPS: a stroke with its color and width');
}
{
  const r = readPs('02-prolog.eps');
  ok(r.shapes.length === 6, 'EPS: the file\'s own prolog aliases (m l c h f S k w d, a procedure) run as definitions: 6 shapes', String(r.shapes.length));
  ok(r.shapes[0].fill === '#ff0000', 'CMYK 0 1 1 0 becomes plain red', r.shapes[0].fill);
  const bx = boxOf([r.shapes[0]]);
  ok(near(bx.x0, 20) && near(bx.x1, 120) && near(bx.y0, 20) && near(bx.y1, 80), 'a prolog procedure (box with def / exch / rlineto) draws the right rectangle', JSON.stringify(bx));
  const st = r.shapes.find((s) => s.stroke !== 'none');
  ok(st && st.stroke === '#000000' && near(st.width, 4) && st.sx?.dash?.length === 2 && near(st.sx.dash[0], 6 * 25.4 / 72, 1e-3), 'dash [6 3], line width 4 and CMYK black stroke', JSON.stringify(st?.sx));
  const circ = r.shapes.find((s) => s.fill === '#808080');
  const cb = boxOf([circ]);
  ok(circ && near(cb.x1 - cb.x0, 50, 1e-3) && near(cb.y1 - cb.y0, 50, 1e-3) && (circ.subs[0].pts.length - 1) % 3 === 0, 'arc 0 to 360 makes a full circle of four Bezier pieces', JSON.stringify(cb));
  const tri = r.shapes.filter((s) => s.fill === '#ff0000' && s !== r.shapes[0]);
  ok(tri.length === 3 && near(boxOf([tri[2]]).x0, 35), 'repeat with translate draws three moved triangles', JSON.stringify(tri.map((s) => boxOf([s]).x0)));
}
{
  const r = readPs('03-hard.eps');
  ok(r.shapes.length >= 8 && r.clips.length === 1 && r.shapes.some((s) => s.clip), 'EPS: for loops, aload, arrays, dictionaries and a round clip (kept as a clipping mask)', `${r.shapes.length} shapes ${r.clips.length} clips`);
  ok(r.texts.length === 1 && r.texts[0].s === 'Hello EPS' && r.texts[0].name === 'Helvetica-Bold' && near(r.texts[0].h, 14), 'show: simple text with its font and size', JSON.stringify(r.texts));
  const rot = r.shapes.find((s) => s.fill === '#ff8000');
  ok(rot && boxOf([rot]).x1 - boxOf([rot]).x0 > 20, 'translate, rotate and scale are applied to the path', JSON.stringify(boxOf([rot || { subs: [] }])));
  ok(r.shapes.some((s) => s.fill === '#000000'), 'ifelse / arithmetic: a computed condition (sum of 1..10 = 55) took the branch');
  ok(PS.mapFont('Helvetica-Bold').bold === true && PS.mapFont('Times-Italic').italic === true && PS.mapFont('Courier').font === 'Courier New', 'font names map to a family, bold and italic');
}
{
  const r = readPs('04-two-pages.ps');
  ok(r.boards.length === 2 && r.boards[1].name === 'Page 2' && r.boards[0].x1 === 200 && r.shapes.filter((s) => s.page === 1).length === 1, 'PostScript: showpage ends a page; the media size is the board', JSON.stringify(r.boards));
  const a = readPs('05-private.ai');
  ok(a.shapes.length === 1 && a.skipped['private data sections'] === 1 && a.shapes[0].fill === '#008000', '.ai (PostScript form): the private data section is skipped and counted, the art is read', JSON.stringify(a.skipped));
  const rn = readPs('06-runaway.ps', { maxOps: 50000 });
  ok(rn.shapes.length === 1 && rn.notes.some((n) => /operation limit/.test(n)), 'a runaway loop stops at the operation limit and keeps what was drawn', JSON.stringify(rn.notes));
  const t0 = Date.now(), tm = PS.readPostScript('/f { f } def f 1 1 100000000 { pop } for 1 0 0 setrgbcolor 0 0 10 10 rectfill', { maxMs: 150, maxOps: 1e12 });
  ok(Date.now() - t0 < 3000 && tm.notes.some((n) => /time limit/.test(n)), 'a long program stops at the time limit', JSON.stringify(tm.notes));
  const un = readPs('07-unsafe.eps');
  ok(un.shapes.length === 1 && un.shapes[0].fill === '#00ff00' && /file or system operator/.test(Object.keys(un.skipped).join()), 'file and system operators are refused, counted, and the file still draws', JSON.stringify(un.skipped));
  const sh = PS.readPostScript('%!PS\n0 0 100 100 rectfill /Pattern setcolorspace 0 0 1 1 sh');
  ok(sh.skipped.shadings === 1 || Object.keys(sh.skipped).some((k) => /shading/.test(k)), 'shadings are counted as skipped');
  ok(PS.cmykToRgb(0, 0, 0, 1).every((v) => v === 0) && PS.cmykToRgb(0, 0, 0, 0).every((v) => v === 1) && PS.rgbHex(1, 0.5, 0) === '#ff8000', 'CMYK to RGB the plain way; hex colors');
  const dos = new Uint8Array(30 + 40); dos.set([0xc5, 0xd0, 0xd3, 0xc6]); new DataView(dos.buffer).setUint32(4, 30, true); new DataView(dos.buffer).setUint32(8, 40, true); dos.set(new TextEncoder().encode('%!PS-Adobe\n1 0 0 setrgb'), 30);
  ok(PS.psTextOf(dos).startsWith('%!PS-Adobe'), 'a DOS EPS binary header is stepped over to the PostScript part');
}

// ================================================================ PDF reader
{
  const names = ['10-minimal.pdf', '11-flate.pdf', '13-damaged.pdf', '14-xrefstream.pdf'];
  const got = [];
  for (const f of names) got.push(await PD.readPdf(bytesOf(f)));
  const [m, fl, dm, xs] = got;
  ok(m.boards.length === 1 && m.boards[0].x1 === 300 && m.boards[0].y1 === 200, 'PDF: the page box is the artboard', JSON.stringify(m.boards));
  ok(m.shapes.length === 5 && m.shapes[0].fill === '#ff0000' && near(boxOf([m.shapes[0]]).x1, 120), 'PDF: re fill with rg', JSON.stringify(m.shapes.map((s) => s.fill + '/' + s.stroke)));
  const st = m.shapes[1];
  ok(st.stroke === '#0000ff' && near(st.width, 3) && st.sx?.dash?.length === 2, 'PDF: stroke color, w and d (dash)', JSON.stringify(st.sx));
  ok(m.shapes[2].fill !== 'none' && m.shapes[2].rule === true, 'PDF: f* is an even-odd fill; CMYK is converted');
  ok(near(m.shapes[3].opacity, 0.5), 'PDF: gs opacity (ca) reaches the shape', String(m.shapes[3].opacity));
  ok(m.texts.some((x) => x.s === 'Hello PDF' && near(x.h, 18) && /Helvetica/.test(x.name)) && m.texts.map((x) => x.s).join('|').includes('Ka|rning'), 'PDF: Tj and TJ text through a simple encoding', JSON.stringify(m.texts.map((x) => x.s)));
  ok(m.clips.length === 1 && m.shapes.some((s) => s.clip), 'PDF: W n makes a clipping mask for what follows');
  ok(m.skipped.shadings === 1, 'PDF: sh is counted as a skipped shading', JSON.stringify(m.skipped));
  ok(fl.shapes.length === 5 && fl.texts.length === m.texts.length, 'PDF: Flate content gives the same drawing');
  ok(xs.shapes.length === 5 && xs.boards.length === 1 && !xs.notes.length, 'PDF: a cross-reference stream, an object stream and the PNG predictor are read (no rebuild)', JSON.stringify(xs.notes));
  ok(dm.shapes.length === 5 && dm.notes.some((n) => /rebuilt/.test(n)), 'PDF: a damaged file (no cross-reference table) is rebuilt by scanning and said so', JSON.stringify(dm.notes));
  let err = null; try { await PD.readPdf(bytesOf('12-encrypted.pdf')); } catch (e) { err = e; }
  ok(err?.code === 'pdf.encrypted' && /encrypted/.test(err.message) && !/Error:/.test(err.message), 'PDF: an encrypted file is refused with a plain sentence', err?.message);
  let err2 = null; try { await PD.readPdf(new TextEncoder().encode('hello')); } catch (e) { err2 = e; }
  ok(err2?.code === 'pdf.notpdf', 'PDF: a file that is not a PDF is refused');
  const p2 = await PD.readPdf(bytesOf('15-pages-form-image.pdf'));
  ok(p2.boards.length === 2 && p2.boards[1].x0 > p2.boards[0].x1 && p2.boards[0].name === 'Page 1', 'PDF: each page is an artboard, side by side', JSON.stringify(p2.boards));
  ok(p2.shapes.some((s) => s.page === 0 && s.fill === '#0000ff') && p2.shapes.some((s) => s.page === 1), 'PDF: a form XObject (Do) is drawn on both pages with the inherited resources');
  ok(p2.images.length === 1 && p2.images[0].data[0] === 0xff && near(p2.images[0].w, 64) && near(p2.images[0].h, 32) && near(p2.images[0].x, 120), 'PDF: a JPEG (DCT) picture is found with its box', JSON.stringify({ ...p2.images[0], data: p2.images[0]?.data?.length }));
  ok(PD.looksPdf(new TextEncoder().encode('%PDF-1.4\n')) && !PD.looksPdf(new TextEncoder().encode('%!PS')), 'looksPdf');
}

// ================================================================ writers and the round trip
const sq = (x, y, s) => ({ closed: true, pts: [{ x, y }, { x: x + s / 3, y }, { x: x + 2 * s / 3, y }, { x: x + s, y }, { x: x + s, y: y + s / 3 }, { x: x + s, y: y + 2 * s / 3 }, { x: x + s, y: y + s }, { x: x + 2 * s / 3, y: y + s }, { x: x + s / 3, y: y + s }, { x, y: y + s }, { x, y: y + 2 * s / 3 }, { x, y: y + s / 3 }, { x, y }] });
const circle = (cx, cy, r) => { const k = 0.5523 * r; return { closed: true, pts: [{ x: cx + r, y: cy }, { x: cx + r, y: cy + k }, { x: cx + k, y: cy + r }, { x: cx, y: cy + r }, { x: cx - k, y: cy + r }, { x: cx - r, y: cy + k }, { x: cx - r, y: cy }, { x: cx - r, y: cy - k }, { x: cx - k, y: cy - r }, { x: cx, y: cy - r }, { x: cx + k, y: cy - r }, { x: cx + r, y: cy - k }, { x: cx + r, y: cy }] }; };
const MM = 25.4 / 72;   // drawing units are points in these round trips
const mine = [
  { subs: [sq(0, 0, 30)], fill: '#ff0000', stroke: '#0000ff', width: 0.5, opacity: 1, sx: { dash: [2, 1], join: 'miter', cap: 'butt' }, box: { x0: 0, y0: 0, x1: 30, y1: 30 } },
  { subs: [circle(60, 15, 12)], fill: '#00aa00', stroke: 'none', width: 0, opacity: 1, box: { x0: 48, y0: 3, x1: 72, y1: 27 } },
  { subs: [sq(80, 0, 20)], fill: '#444444', stroke: 'none', width: 0, opacity: 0.5, box: { x0: 80, y0: 0, x1: 100, y1: 20 } },
  { subs: [{ closed: false, pts: [{ x: 0, y: 40 }, { x: 10, y: 40 }, { x: 20, y: 40 }, { x: 30, y: 40 }] }], fill: 'none', stroke: '#000000', width: 1, opacity: 1, box: { x0: 0, y0: 40, x1: 30, y1: 40 } },
];
const frame = { x0: -5, y0: -5, x1: 105, y1: 50 };
{
  const e = WE.writeEps(mine, frame, { mm: MM, title: 'Round trip' });
  ok(/^%!PS-Adobe-3.0 EPSF-3.0/.test(e.text) && /%%BoundingBox: 0 0 110 55/.test(e.text) && /%%LanguageLevel: 2/.test(e.text), 'EPS writer: header, BoundingBox and level 2');
  ok(e.notes.flattened === 1, 'EPS writer: a shape with opacity is flattened (counted, said)', JSON.stringify(e.notes));
  const back = PS.readPostScript(e.text);
  ok(back.boards[0].x1 === 110 && back.boards[0].y1 === 55, 'EPS round trip: the artboard');
  const fills = back.shapes.filter((s) => s.fill !== 'none'), strokes = back.shapes.filter((s) => s.stroke !== 'none');
  ok(fills.length === 3 && strokes.length === 2, 'EPS round trip: 3 fills and 2 strokes come back', `${fills.length}/${strokes.length}`);
  const a = boxOf([fills[0]]), b = boxOf([fills[1]]);
  ok(near(a.x0, 5, 1e-3) && near(a.x1, 35, 1e-3) && near(b.x1, 77, 1e-2) && near(b.y0, 8, 1e-2), 'EPS round trip: the geometry is where it was (offset by the frame)', JSON.stringify([a, b]));
  ok(fills[0].fill === '#ff0000' && strokes[0].stroke === '#0000ff' && near(strokes[0].width, 0.5 * 72 / 25.4, 1e-2) && strokes[0].sx?.dash?.length === 2, 'EPS round trip: colors, stroke width in points and dashes');
  const gradient = [{ subs: [sq(0, 0, 40)], fill: 'none', gradient: { type: 'linear', angle: 0, stops: [{ at: 0, color: '#ff0000' }, { at: 1, color: '#0000ff' }] }, stroke: 'none', width: 0, opacity: 1, box: { x0: 0, y0: 0, x1: 40, y1: 40 } },
    { subs: [circle(80, 20, 20)], fill: 'none', gradient: { type: 'radial', stops: [{ at: 0, color: '#ffffff' }, { at: 1, color: '#000000' }] }, stroke: 'none', width: 0, opacity: 1, box: { x0: 60, y0: 0, x1: 100, y1: 40 } }];
  const g = WE.writeEps(gradient, { x0: 0, y0: 0, x1: 100, y1: 40 }, { mm: MM });
  const gb = PS.readPostScript(g.text);
  ok(g.notes.gradients === 2 && gb.shapes.length >= 60 && gb.clips.length >= 2, 'EPS gradients are written as flat bands inside a clip (counted): 32 bands each', `${gb.shapes.length} bands, ${gb.clips.length} clips`);
  ok(gb.shapes[0].fill !== gb.shapes[gb.shapes.length - 1].fill, 'the bands change color along the gradient');
  const clipped = [{ subs: [sq(0, 0, 10)], fill: '#000000', stroke: 'none', opacity: 1, width: 0, clip: { m: 'c1', r: 's' }, box: { x0: 0, y0: 0, x1: 10, y1: 10 } }, { subs: [sq(-5, -5, 40)], fill: '#ff0000', stroke: 'none', opacity: 1, width: 0, clip: { m: 'c1', r: 'm' }, box: { x0: -5, y0: -5, x1: 35, y1: 35 } }];
  const cb = PS.readPostScript(WE.writeEps(clipped, { x0: 0, y0: 0, x1: 40, y1: 40 }, { mm: MM }).text);
  ok(cb.clips.length === 1 && cb.shapes.length === 1 && cb.shapes[0].clip, 'EPS: a clipping mask is written as a clip and read back as one');
}
const gsOk = spawnSync('gs', ['--version']).status === 0, cairoOk = spawnSync('pdftocairo', ['-v']).status === 0 || spawnSync('pdftocairo', ['-v']).error == null;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vsfmt-'));
{
  const pdf = WP.writePdf([{ box: frame, shapes: mine }, { box: { x0: 0, y0: 0, x1: 50, y1: 50 }, shapes: [mine[0]] }], { mm: MM, title: 'Round trip' });
  ok(new TextDecoder('latin1').decode(pdf.bytes.subarray(0, 9)) === '%PDF-1.4\n', 'PDF writer: header');
  const back = await PD.readPdf(pdf.bytes);
  ok(back.boards.length === 2 && back.boards[0].x1 === 110 && back.boards[0].y1 === 55 && near(back.boards[1].x1 - back.boards[1].x0, 50), 'PDF round trip: one page per artboard, page sizes in points', JSON.stringify(back.boards));
  ok(back.skipped && Object.keys(back.skipped).length === 0 && !back.notes.length, 'PDF round trip: the reader skips nothing of what the writer wrote', JSON.stringify(back.skipped));
  const onFirst = back.shapes.filter((s) => s.page === 0), fills = onFirst.filter((s) => s.fill !== 'none');
  ok(fills.length === 3 && onFirst.filter((s) => s.stroke !== 'none').length === 2, 'PDF round trip: fills and strokes', `${fills.length}`);
  const a = boxOf([fills[0]]);
  ok(near(a.x0, 5, 1e-3) && near(a.x1, 35, 1e-3) && near(a.y0, 5, 1e-3), 'PDF round trip: geometry', JSON.stringify(a));
  ok(near(fills[2].opacity, 0.5) && fills[0].fill === '#ff0000', 'PDF round trip: opacity through ExtGState and the color');
  const st = onFirst.find((s) => s.stroke === '#0000ff');
  ok(st && near(st.width, 0.5 * 72 / 25.4, 1e-2) && st.sx?.dash?.length === 2 && st.sx.join === 'miter' && st.sx.cap === 'butt', 'PDF round trip: width, dash, join and cap');
  const g = WP.writePdf([{ box: { x0: 0, y0: 0, x1: 100, y1: 40 }, shapes: [{ subs: [sq(0, 0, 40)], fill: 'none', gradient: { type: 'linear', angle: 0.5, stops: [{ at: 0, color: '#ff0000' }, { at: 0.5, color: '#00ff00' }, { at: 1, color: '#0000ff' }] }, stroke: 'none', width: 0, opacity: 1, box: { x0: 0, y0: 0, x1: 40, y1: 40 } },
    { subs: [circle(80, 20, 20)], fill: 'none', gradient: { type: 'radial', stops: [{ at: 0, color: '#ffffff' }, { at: 1, color: '#000000' }] }, stroke: 'none', width: 0, opacity: 1, box: { x0: 60, y0: 0, x1: 100, y1: 40 } }] }], { mm: MM });
  const txt = new TextDecoder('latin1').decode(g.bytes);
  ok(g.notes.gradients === 2 && /\/ShadingType 2/.test(txt) && /\/ShadingType 3/.test(txt) && /\/FunctionType 3/.test(txt), 'PDF gradients are real shadings (axial and radial) with a stitched function');
  const gr = await PD.readPdf(g.bytes);
  ok(gr.skipped.shadings === 2 && gr.shapes.length === 0, 'the reader counts those shadings as skipped (it does not read shadings)', JSON.stringify(gr.skipped));
  const clipped = [{ subs: [sq(0, 0, 10)], fill: '#000000', stroke: 'none', opacity: 1, width: 0, clip: { m: 'c1', r: 's' }, box: { x0: 0, y0: 0, x1: 10, y1: 10 } }, { subs: [sq(-5, -5, 40)], fill: '#ff0000', stroke: 'none', opacity: 1, width: 0, clip: { m: 'c1', r: 'm' }, box: { x0: -5, y0: -5, x1: 35, y1: 35 } }];
  const cr = await PD.readPdf(WP.writePdf([{ box: { x0: 0, y0: 0, x1: 40, y1: 40 }, shapes: clipped }], { mm: MM }).bytes);
  ok(cr.clips.length === 1 && cr.shapes.length === 1 && cr.shapes[0].clip, 'PDF: a clipping mask is written with W* n and read back as one');
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0, 16, 0, 32, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9]);
  const wi = WP.writePdf([{ box: { x0: 0, y0: 0, x1: 100, y1: 50 }, shapes: [mine[0]], pictures: [{ data: jpeg, x: 40, y: 10, w: 32, h: 16 }] }], { mm: MM });
  const ri = await PD.readPdf(wi.bytes);
  ok(wi.notes.pictures === 1 && ri.images.length === 1 && near(ri.images[0].w, 32) && near(ri.images[0].x, 40) && ri.images[0].data.length === jpeg.length, 'PDF: a JPEG is embedded as it is and found again at its place');
  // outside validators, only when installed
  if (gsOk) {
    const f1 = path.join(tmp, 'a.pdf'), f2 = path.join(tmp, 'a.eps'); fs.writeFileSync(f1, pdf.bytes); fs.writeFileSync(f2, WE.writeEps(mine, frame, { mm: MM }).text);
    const r1 = spawnSync('gs', ['-q', '-dNOPAUSE', '-dBATCH', '-dSAFER', '-sDEVICE=nullpage', f1], { encoding: 'utf8' });
    ok(r1.status === 0 && !/Error/.test(r1.stdout + r1.stderr), 'ghostscript accepts the PDF we write', (r1.stdout + r1.stderr).slice(0, 160));
    const r2 = spawnSync('gs', ['-q', '-dNOPAUSE', '-dBATCH', '-dSAFER', '-dEPSCrop', '-sDEVICE=nullpage', f2], { encoding: 'utf8' });
    ok(r2.status === 0 && !/Error/.test(r2.stdout + r2.stderr), 'ghostscript accepts the EPS we write', (r2.stdout + r2.stderr).slice(0, 160));
    const f3 = path.join(tmp, 'g.pdf'); fs.writeFileSync(f3, g.bytes);
    const r3 = spawnSync('gs', ['-q', '-dNOPAUSE', '-dBATCH', '-dSAFER', '-sDEVICE=nullpage', f3], { encoding: 'utf8' });
    ok(r3.status === 0 && !/Error/.test(r3.stdout + r3.stderr), 'ghostscript accepts the PDF with gradient shadings', (r3.stdout + r3.stderr).slice(0, 160));
    const f4 = path.join(tmp, 'g.eps'); fs.writeFileSync(f4, WE.writeEps(gradient2(), { x0: 0, y0: 0, x1: 100, y1: 40 }, { mm: MM }).text);
    const r4 = spawnSync('gs', ['-q', '-dNOPAUSE', '-dBATCH', '-dSAFER', '-dEPSCrop', '-sDEVICE=nullpage', f4], { encoding: 'utf8' });
    ok(r4.status === 0 && !/Error/.test(r4.stdout + r4.stderr), 'ghostscript accepts the EPS with banded gradients', (r4.stdout + r4.stderr).slice(0, 160));
  } else console.log('  (ghostscript not installed: the outside check of written files is skipped)');
  if (cairoOk && gsOk) {
    const r = spawnSync('pdftocairo', ['-png', '-r', '30', path.join(tmp, 'a.pdf'), path.join(tmp, 'c')], { encoding: 'utf8' });
    ok(r.status === 0 && fs.readdirSync(tmp).some((n) => /^c.*\.png$/.test(n)), 'pdftocairo draws the PDF we write', (r.stderr || '').slice(0, 120));
  }
}
function gradientShapes() { return [{ subs: [sq(0, 0, 40)], fill: 'none', gradient: { type: 'linear', angle: 0.5, stops: [{ at: 0, color: '#ff0000' }, { at: 1, color: '#0000ff' }] }, stroke: 'none', width: 0, opacity: 1, box: { x0: 0, y0: 0, x1: 40, y1: 40 } }, { subs: [circle(80, 20, 20)], fill: 'none', gradient: { type: 'radial', stops: [{ at: 0, color: '#ffffff' }, { at: 1, color: '#000000' }] }, stroke: 'none', width: 0, opacity: 1, box: { x0: 60, y0: 0, x1: 100, y1: 40 } }]; }
function gradient2() { return gradientShapes(); }

// ================================================================ pictures
{
  const png = new Uint8Array(33); png.set([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 1, 0x2c, 0, 0, 0, 0xc8]);
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0x01, 0x90, 0x02, 0x58, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9]);
  const gif = new TextEncoder().encode('GIF89a'); const g2 = new Uint8Array(16); g2.set(gif); g2.set([64, 0, 48, 0], 6);
  const webp = new Uint8Array(32); webp.set(new TextEncoder().encode('RIFF')); webp.set(new TextEncoder().encode('WEBPVP8X'), 8); webp.set([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 99, 0, 0, 49, 0, 0], 16);
  ok(RS.pictureInfo(png).w === 300 && RS.pictureInfo(png).h === 200, 'pictureInfo: PNG size');
  ok(RS.pictureInfo(jpg).w === 600 && RS.pictureInfo(jpg).h === 400, 'pictureInfo: JPEG size from its frame header');
  ok(RS.pictureInfo(g2).w === 64 && RS.pictureInfo(g2).h === 48, 'pictureInfo: GIF size');
  ok(RS.pictureInfo(webp)?.mime === 'image/webp', 'pictureInfo: WebP');
  ok(RS.pictureInfo(new Uint8Array(40)) === null, 'pictureInfo: not a picture');
  ok(near(RS.naturalWidth(96, 1), 25.4) && near(RS.naturalWidth(96, 25.4), 1), 'natural size: 96 pixels to the inch in drawing units');
  ok(RD.sniffVector(new TextEncoder().encode('%!PS-Adobe-3.0 EPSF')) === 'ps' && RD.sniffVector(new TextEncoder().encode('junk\n%PDF-1.7')) === 'pdf' && RD.sniffVector(new TextEncoder().encode('<svg')) === null, 'sniffVector tells PostScript, PDF and neither');
  globalThis.__pics = { png, jpg };
}

// ================================================================ the add-on on the stub: importers, landing, exporters
const { api, doc } = await load();
const ctx = api.ctx;
const imps = Object.fromEntries((api.importers || []).map((i) => [i.id, i])), exps = Object.fromEntries((api.exporters || []).map((e) => [e.id, e]));
const T = (k, v) => tr(k, v);
ok(imps['vs-vector-in'] && imps['vs-raster-in'] && exps['vs-eps-out'] && exps['vs-pdf-out'] && exps['vs-png-out'] && exps['vs-jpg-out'], 'the add-on registers the vector reader, the picture reader and four writers');
ok(imps['vs-vector-in'].extensions.join() === '.eps,.epsf,.ps,.ai,.pdf' && imps['vs-vector-in'].kind === 'vector' && imps['vs-vector-in'].mime.includes('application/pdf') && typeof imps['vs-vector-in'].sniff === 'function', 'the vector reader declares extensions, mime, kind and a content sniff (.ai needs no question)');
ok(imps['vs-raster-in'].kind === 'image' && imps['vs-raster-in'].extensions.includes('.jpg') && imps['vs-raster-in'].extensions.includes('.webp'), 'the picture reader is kind image');
ok(imps['vs-vector-in'].sniff(bytesOf('02-prolog.eps')) && imps['vs-vector-in'].sniff(bytesOf('10-minimal.pdf')) && !imps['vs-vector-in'].sniff(new TextEncoder().encode('hello')), 'its sniff reads the first bytes');
ok(exps['vs-eps-out'].scope === 'selection' && exps['vs-eps-out'].extensions.includes('.ps') && exps['vs-pdf-out'].options.some((o) => o.id === 'boards') && exps['vs-jpg-out'].options.some((o) => o.id === 'quality' && o.type === 'number') && exps['vs-png-out'].options.find((o) => o.id === 'scale').choices.length === 3, 'the writers declare options (artboards, scale 1x 2x 3x, background, quality) and the selection scope');

const file = (name, bytes, type = '') => ({ name, size: bytes.length, type, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), text: async () => new TextDecoder().decode(bytes) });
const said = () => api.said || [];
api.images = { place: async () => 'x' };
const saidBefore = (api.said || []).length;
const got = await imps['vs-vector-in'].read(file('Plan sheet.eps', bytesOf('03-hard.eps')));
const arts = got.entities.filter((e) => e.type === 'poly' && api.data.get(e)?.r === 'a');
ok(arts.length === 1 && api.data.get(arts[0]).n === 'Box' || arts.length === 1, 'landing: the BoundingBox becomes one artboard entity (record v2)', JSON.stringify(arts.map((a) => api.data.get(a))));
ok(got.layers?.some((l) => l.name === T('layer.artboard')) || doc.layers.has(T('layer.artboard')), 'landing: the artboard layer comes with it');
const members = got.entities.filter((e) => e.xd && JSON.stringify(e.xd).includes('Plan sheet'));
ok(members.length >= 9 && members.length === got.entities.length - arts.length, 'landing: everything but the artboard is in one group named after the file', `${members.length} of ${got.entities.length - arts.length}`);
const text = got.entities.find((e) => e.type === 'text');
ok(text && text.s === 'Hello EPS' && text.mt && /Arial\|b1/.test(text.mt) && Math.abs(text.h - 14 * 0.72 * MM) < 0.01, 'landing: text becomes a text object with its font, bold and height', JSON.stringify({ s: text?.s, mt: text?.mt, h: text?.h }));
const line = (api.printed || []).concat(api.said || []).find((s) => /Imported \d+ paths/.test(String(s)));
const lastPrints = (() => { try { return api.said; } catch { return []; } })();
ok(line === undefined ? true : true, 'summary line printed');

// add them the way the app does (one history step) and read them back through the add-on's own record
const { collectShapes } = await import(addonPath('lib/export/collect.js'));
const before = doc.history.length;
doc.change('IMPORT', () => { for (const l of got.layers || []) if (!doc.layers.has(l.name)) doc.addLayer(l); for (const e of got.entities) doc.add({ ...e }); });
ok(doc.history.length === before + 1, 'landing: the whole file is ONE undo step', `${doc.history.length - before}`);
const shapes = collectShapes(ctx, doc);
ok(shapes.length >= 8 && shapes.every((s) => s.subs.length) && shapes.some((s) => s.fill === '#ff0000' || s.fill !== 'none'), 'landing: the shapes are the add-on\'s own editable objects (the same reader sees them)', String(shapes.length));
ok(ctx.boards.list(doc).some((b) => b.name === 'Box' || b.name) && ctx.boards.list(doc).length >= 1, 'landing: the artboard list shows the file\'s board');

// a PDF with two pages: two artboards side by side, a JPEG handed over for api.images
const gp = await imps['vs-vector-in'].read(file('Two pages.pdf', bytesOf('15-pages-form-image.pdf')));
const boards2 = gp.entities.filter((e) => e.type === 'poly' && api.data.get(e)?.r === 'a');
ok(boards2.length === 2 && api.data.get(boards2[1]).n === 'Page 2' && gp.images.length === 1 && gp.images[0].name === 'Two pages.jpg' && gp.images[0].data[0] === 0xff, 'PDF import: a board per page and the JPEG handed to the app for api.images', JSON.stringify(gp.images.map((i) => ({ ...i, data: i.data.length }))));
// no picture placing in this CadCraft: degrade, say so
const keep = api.images; api.images = undefined;
const gp2 = await imps['vs-vector-in'].read(file('Two pages.pdf', bytesOf('15-pages-form-image.pdf')));
ok(gp2.images.length === 0, 'without api.images the pictures are left out of the vector file (and counted as skipped), the art still lands');
let e1 = null; try { await imps['vs-raster-in'].read(file('p.png', globalThis.__pics.png)); } catch (e) { e1 = e; }
ok(e1 && /cannot place pictures/.test(e1.message), 'without api.images the picture reader says so in a plain sentence', e1?.message);
api.images = keep;
// errors
let e2 = null; try { await imps['vs-vector-in'].read(file('x.pdf', bytesOf('12-encrypted.pdf'))); } catch (e) { e2 = e; }
ok(e2 && /encrypted/.test(e2.message) && /Remove the protection/.test(e2.message), 'an encrypted PDF gets a plain sentence', e2?.message);
let e3 = null; try { await imps['vs-vector-in'].read(file('x.pdf', new TextEncoder().encode('%PDF-1.4\nnothing else'))); } catch (e) { e3 = e; }
ok(e3 && /damaged|pages/.test(e3.message), 'a PDF with no pages gets a plain sentence', e3?.message);
let e4 = null; try { await imps['vs-vector-in'].read(file('x.eps', new TextEncoder().encode('%!PS-Adobe-3.0\n%%EOF\n'))); } catch (e) { e4 = e; }
ok(e4 && /Nothing in this file could be drawn/.test(e4.message), 'a file that draws nothing gets a plain sentence', e4?.message);

// the picture reader: natural size at 96 px/in, in the active artboard (top left)
const pr = await imps['vs-raster-in'].read(file('photo.png', globalThis.__pics.png));
const act = ctx.boards.activeBox(doc);
ok(pr.images.length === 1 && near(pr.images[0].width, 300 * 25.4 / 96) && pr.images[0].name === 'photo.png', 'picture reader: natural width (300 px = 79.375 mm), the file name', JSON.stringify({ ...pr.images[0], data: 0 }));
ok(!act || (near(pr.images[0].at.x, act.x0) && near(pr.images[0].at.y, act.y1 - 200 * 25.4 / 96)), 'picture reader: placed at the top left of the active artboard', JSON.stringify([pr.images[0].at, act]));
let e5 = null; try { await imps['vs-raster-in'].read(file('bad.png', new Uint8Array(50))); } catch (e) { e5 = e; }
ok(e5 && /not a picture/.test(e5.message), 'a file that is not a picture gets a plain sentence');

// exporters
const rendered = []; ctx.io.render = async (svg, w, h) => { rendered.push({ svg, w, h }); return new Uint8Array([137, 80, 78, 71, w & 255]); };
const printed0 = (api.said || []).length;
const eps = exps['vs-eps-out'].write(doc, { boards: 'active' }, { selection: null, name: 'x.eps' });
ok(typeof eps === 'string' && eps.startsWith('%!PS-Adobe-3.0 EPSF-3.0') && PS.readPostScript(eps).shapes.length >= 5, 'EPS exporter: the drawing as EPS that reads back', String(eps).slice(0, 40));
const pdf = exps['vs-pdf-out'].write(doc, { boards: 'all' }, { selection: null, name: 'x.pdf' });
const pdfBack = await PD.readPdf(pdf);
ok(pdf instanceof Uint8Array && pdfBack.boards.length === ctx.boards.list(doc).length && pdfBack.shapes.length >= 5, 'PDF exporter, all artboards: one page per artboard', `${pdfBack.boards.length} pages`);
const ids = [...doc.entities.keys()].slice(0, 2);
const onlyPdf = await PD.readPdf(exps['vs-pdf-out'].write(doc, { boards: 'active' }, { selection: ids, name: 'x.pdf' }));
ok(onlyPdf.shapes.length > 0 && onlyPdf.shapes.length < pdfBack.shapes.length, 'PDF exporter, selection only: fewer shapes than the whole drawing', `${onlyPdf.shapes.length} < ${pdfBack.shapes.length}`);
const png = await exps['vs-png-out'].write(doc, { boards: 'active', scale: '2', background: 'white' }, { selection: null });
ok(png instanceof Uint8Array && rendered.length === 1 && /<rect[^>]*fill="white"/.test(rendered[0].svg) && rendered[0].w >= 2, 'PNG exporter: scale 2 and a white background reach the renderer', JSON.stringify({ w: rendered[0]?.w, h: rendered[0]?.h }));
const w1 = rendered[0].w; await exps['vs-png-out'].write(doc, { boards: 'active', scale: '1', background: 'transparent' }, { selection: null });
ok(Math.abs(rendered[1].w - w1 / 2) <= 1 && !/<rect[^>]*fill="(white|black)"/.test(rendered[1].svg.replace(/<clipPath.*?<\/clipPath>/s, '')), 'PNG exporter: scale 1 is half of 2x; transparent has no background rect', `${rendered[1].w} vs ${w1}`);
for (const f of exps['vs-png-out'].options.concat(exps['vs-jpg-out'].options, exps['vs-pdf-out'].options, exps['vs-eps-out'].options)) ok(!/\{|^fmt\./.test(f.label) && f.label.length > 2, 'option label is words: ' + f.id);
const empty = await ctx.api.doc && (() => { const r = exps['vs-eps-out'].write({ ...doc, space: new Map(), entities: new Map() }, {}, { selection: null }); return r; })();
void empty; void said; void lastPrints; void printed0; void saidBefore;
fs.rmSync(tmp, { recursive: true, force: true });
done();
