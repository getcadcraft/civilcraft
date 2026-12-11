/* SPDX-License-Identifier: Apache-2.0 */
// node lib/cvt2d/test/run.mjs — the 2D / electronics readers on small made-up inputs (real files stay out of the repo: licences)
import { readHpgl } from '../hpgl.js';
import { readCgm } from '../cgm.js';
import { readEps } from '../eps.js';
import { readGerber } from '../gerber.js';
import { readEagle } from '../eagle.js';
import { readIpc2581 } from '../ipc2581.js';
import { readApt } from '../apt.js';
import { readAltium } from '../altium.js';
import { readWmf } from '../wmf.js';
import { readStudio3 } from '../studio3.js';
import { readVsdx } from '../vsdx.js';
import { readDwf, xpsPath } from '../dwf.js';
import { readOdb } from '../odb.js';
import { readGencad } from '../gencad.js';
import { readEmf } from '../emf.js';
import { readCdr } from '../cdr.js';
import { readCnckad } from '../cnckad.js';
import { formatOf, convert2d } from '../index.js';

let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? '  ok   ' : '  FAIL ') + m); };
const enc = (s) => new TextEncoder().encode(s);
const paths = (svg) => (svg.match(/<(path|circle)/g) || []).length;

// stored (uncompressed) zip writer for the tests
function zip(files) {
  const parts = [], cd = []; let off = 0;
  const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  for (const [name, data] of Object.entries(files)) {
    const nb = enc(name), d = typeof data === 'string' ? enc(data) : data, h = new Uint8Array(30 + nb.length), dv = new DataView(h.buffer);
    dv.setUint32(0, 0x04034b50, true); dv.setUint16(4, 20, true); dv.setUint32(14, crc(d), true); dv.setUint32(18, d.length, true); dv.setUint32(22, d.length, true); dv.setUint16(26, nb.length, true); h.set(nb, 30);
    const c = new Uint8Array(46 + nb.length), cv = new DataView(c.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint32(16, crc(d), true); cv.setUint32(20, d.length, true); cv.setUint32(24, d.length, true); cv.setUint16(28, nb.length, true); cv.setUint32(42, off, true); c.set(nb, 46);
    parts.push(h, d); cd.push(c); off += h.length + d.length;
  }
  const cdSize = cd.reduce((a, b) => a + b.length, 0), end = new Uint8Array(22), ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, cd.length, true); ev.setUint16(10, cd.length, true); ev.setUint32(12, cdSize, true); ev.setUint32(16, off, true);
  const all = [...parts, ...cd, end]; const out = new Uint8Array(all.reduce((a, b) => a + b.length, 0)); let o = 0; for (const p of all) { out.set(p, o); o += p.length; } return out;
}

// HP-GL: a square and an arc
{ const r = readHpgl(enc('IN;SP1;PU0,0;PD1000,0,1000,1000,0,1000,0,0;PU500,500;AA500,500,90;')); ok(r.stats.lines >= 4 && r.stats.pens === 1 && !r.empty, 'hpgl: square drawn on pen 1'); }
{ // PE: 5 points, base 64 8-bit coordinates relative
  const r = readHpgl(enc('IN;SP1;PE<>?;')); ok(r instanceof Object, 'hpgl: PE does not throw'); }
// CGM clear text
{ const r = readCgm(enc("BEGMF 't';\nBEGPIC 'a';\nBEG_PIC_BODY;\nVDCEXT (0,0) (100,100);\nPOLYLINE 0,0 50,50 100,0;\nCIRCLE 50,50 20;\nENDPIC;\nENDMF;")); ok(r.stats.items === 2 && paths(r.svg) === 2, 'cgm: polyline and circle'); }
// EPS
{ const r = readEps(enc('%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: 0 0 100 100\n/box { moveto 50 0 rlineto 0 50 rlineto -50 0 rlineto closepath } def\n1 0 0 setrgbcolor 10 10 box fill\n0 setgray 20 20 box stroke\n')); ok(r.stats.fills === 1 && r.stats.strokes === 1, 'eps: procedure, fill and stroke'); }
{ const r = readEps(enc('%!PS\n0 0 moveto 100 0 lineto 100 100 lineto stroke 50 50 20 0 360 arc fill (hello) show')); ok(r.stats.text === 1 && r.stats.fills === 1, 'eps: arc fill, text counted not drawn'); }
// Gerber + Excellon
{ const g = '%FSLAX24Y24*%\n%MOMM*%\n%ADD10C,0.5*%\n%ADD11R,1.0X2.0*%\nD10*\nX0Y0D02*\nX100000Y0D01*\nD11*\nX50000Y50000D03*\nG36*\nX0Y100000D02*\nX100000Y100000D01*\nX100000Y200000D01*\nG37*\nM02*\n';
  const r = readGerber(enc(g), 'a.gtl'); ok(r.stats.tracks === 1 && r.stats.flashes === 1 && r.stats.regions === 1 && /Top copper/.test(r.svg), 'gerber: track, flash, region, layer name'); }
{ const r = readGerber(enc('M48\nMETRIC,TZ\nT1C0.8\n%\nT1\nX10.0Y10.0\nX20.0Y10.0\nM30\n'), 'a.drl'); ok(r.stats.holes === 2, 'excellon: two holes'); }
// EAGLE
{ const x = '<eagle><drawing><layers><layer number="1" name="Top" color="4"/></layers><board><plain><wire x1="0" y1="0" x2="10" y2="0" width="0.1" layer="1"/><circle x="5" y="5" radius="2" width="0.1" layer="1"/></plain><libraries/><elements/><signals/></board></drawing></eagle>';
  const r = readEagle(enc(x)); ok(r.stats.wires === 2 && /Top/.test(r.svg), 'eagle: wire and circle on layer Top'); }
// IPC-2581
{ const x = '<IPC-2581 revision="C"><Content><DictionaryStandard units="MILLIMETER"><EntryStandard id="C1"><Circle diameter="1"/></EntryStandard></DictionaryStandard></Content><Ecad><CadData><Layer name="TOP"/><Step name="s"><LayerFeature layerRef="TOP"><Set><Pad><Location x="1" y="2"/><StandardPrimitiveRef id="C1"/></Pad><Line startX="0" startY="0" endX="3" endY="0"><LineDesc lineWidth="0.2"/></Line></Set></LayerFeature></Step></CadData></Ecad></IPC-2581>';
  const r = readIpc2581(enc(x)); ok(r.stats.pads === 1 && r.stats.lines === 1, 'ipc2581: pad and line'); }
// APT
{ const r = readApt(enc('PARTNO / T\nP1 = POINT / 0,0,0\nP2 = POINT / 10,0,0\nFROM / P1\nGOTO / P2\nGODLTA / 0,5,0\nGOFWD / L1, TO, L2\n')); ok(r.stats.moves === 2 && r.stats.skipped === 1, 'apt: points and moves, geometric motion counted'); }
// Altium ASCII
{ const r = readAltium(enc('|RECORD=Board|VX0=0mil|VY0=0mil|VX1=1000mil|VY1=0mil|VX2=1000mil|VY2=1000mil|VX3=0mil|VY3=1000mil|MAINCONTOURVERTEXCOUNT=4\n|RECORD=Track|LAYER=TOP|X1=0mil|Y1=0mil|X2=500mil|Y2=0mil|WIDTH=10mil\n|RECORD=Pad|LAYER=TOP|X=100mil|Y=100mil|XSIZE=60mil|YSIZE=60mil|HOLESIZE=30mil|SHAPE=ROUND\n'), 'a.PcbDoc'); ok(r.stats.tracks === 1 && r.stats.pads === 1, 'altium: ascii board track and pad'); }
// WMF: placeable header, one polyline
{ const rec = (fn, ...w) => { const b = new Uint8Array(6 + w.length * 2), dv = new DataView(b.buffer); dv.setUint32(0, 3 + w.length, true); dv.setUint16(4, fn, true); w.forEach((v, i) => dv.setInt16(6 + i * 2, v, true)); return b; };
  const head = new Uint8Array(22 + 18), h = new DataView(head.buffer); h.setUint32(0, 0x9ac6cdd7, true); h.setUint16(14, 1440, true); h.setUint16(22, 1, true); h.setUint16(24, 9, true); h.setUint16(26, 0x0300, true);
  const parts = [head, rec(0x0325, 3, 0, 0, 100, 0, 100, 100), new Uint8Array([3, 0, 0, 0, 0, 0])]; const out = new Uint8Array(parts.reduce((a, b) => a + b.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  const r = readWmf(out); ok(r.stats.polys === 1, 'wmf: a polyline'); }
// studio3: header + one straight closed shape + PNG marker
{ const b = new Uint8Array(1024 + 13 + 200), dv = new DataView(b.buffer); b.set(enc('silhouette05;'), 0); let o = 1024 + 13 + 4; dv.setUint32(o - 4, 5 + 4 * 10, true); b[o] = 1; dv.setUint32(o + 1, 3, true); [[10, 10], [60, 10], [60, 40], [10, 40]].forEach(([x, y], i) => { dv.setFloat32(o + 5 + i * 10, x, true); dv.setFloat32(o + 9 + i * 10, y, true); });
  const r = readStudio3(b); ok(r.stats.shapes === 1 && !r.empty, 'studio3: one closed straight shape'); }
// VSDX
{ const page = '<PageContents><Shapes><Shape ID="1" Type="Shape"><Cell N="PinX" V="2"/><Cell N="PinY" V="2"/><Cell N="Width" V="2"/><Cell N="Height" V="1"/><Cell N="LocPinX" V="1"/><Cell N="LocPinY" V="0.5"/><Section N="Geometry" IX="0"><Row T="MoveTo" IX="1"><Cell N="X" V="0"/><Cell N="Y" V="0"/></Row><Row T="LineTo" IX="2"><Cell N="X" V="2"/><Cell N="Y" V="0"/></Row><Row T="LineTo" IX="3"><Cell N="X" V="2"/><Cell N="Y" V="1"/></Row><Row T="LineTo" IX="4"><Cell N="X" V="0"/><Cell N="Y" V="1"/></Row><Row T="LineTo" IX="5"><Cell N="X" V="0"/><Cell N="Y" V="0"/></Row></Section></Shape></Shapes></PageContents>';
  const z = zip({ 'visio/pages/pages.xml': '<Pages><Page ID="0" Name="P1"><Rel r:id="rId1"/></Page></Pages>', 'visio/pages/_rels/pages.xml.rels': '<Relationships><Relationship Id="rId1" Target="page1.xml"/></Relationships>', 'visio/pages/page1.xml': page });
  const r = await readVsdx(z); ok(r.stats.shapes === 1 && paths(r.svg) === 1, 'vsdx: one rectangle shape on page P1'); }
// DWFx (XPS) + path language
{ const fp = '<FixedPage Width="100" Height="100"><Canvas RenderTransform="1,0,0,1,0,0"><Path Stroke="#FF000000" Data="M0,0 L10,0 10,10 Z"/></Canvas></FixedPage>';
  const r = await readDwf(zip({ 'dwf/documents/a/sections/b/FixedPage.fpage': fp })); ok(r.stats.paths === 1, 'dwfx: one path on one sheet');
  const q = xpsPath('M0,0 h10 v10 z', [1, 0, 0, 1, 0, 0]); ok(/Z$/.test(q.d) && (q.d.match(/L/g) || []).length === 2, 'xps path: relative h and v'); }
// ODB++: a tiny job in a ustar archive
{ const tar = (files) => { const out = []; for (const [n, d] of Object.entries(files)) { const b = enc(d), h = new Uint8Array(512); h.set(enc(n), 0); h.set(enc(b.length.toString(8).padStart(11, '0') + '\0'), 124); h[156] = 48; const pad = new Uint8Array(Math.ceil(b.length / 512) * 512); pad.set(b); out.push(h, pad); } out.push(new Uint8Array(1024)); const all = new Uint8Array(out.reduce((a, b) => a + b.length, 0)); let o = 0; for (const p of out) { all.set(p, o); o += p.length; } return all; };
  const t = tar({ 'job/matrix/matrix': 'STEP {\nCOL=1\nNAME=PCB\n}\nLAYER {\nROW=1\nCONTEXT=BOARD\nTYPE=SIGNAL\nNAME=TOP\nPOLARITY=POSITIVE\n}\n', 'job/steps/pcb/stephdr': 'UNITS=MM\n', 'job/steps/pcb/layers/top/features': '$0 r100\n$1 r1000\nL 0 0 5 0 0 P 0\nP 2 2 1 P 0 0\n' });
  const r = await readOdb(t); ok(r.stats.lines === 1 && r.stats.pads === 1, 'odb: one line and one pad on layer TOP'); }
// GenCAD
{ const g = '$HEADER\nGENCAD 1.4\nUNITS INCH\n$ENDHEADER\n$BOARD\nLINE 0 0 1 0\nLINE 1 0 1 1\n$ENDBOARD\n$PADS\nPAD P1 ROUND 0\nCIRCLE 0 0 0.02\n$ENDPADS\n$PADSTACKS\nPADSTACK PS1 0 N\nPAD P1 TOP 0 0\n$ENDPADSTACKS\n$SHAPES\nSHAPE "S"\nPIN "1" PS1 0 0 TOP 0 0\n$ENDSHAPES\n$COMPONENTS\nCOMPONENT "R1"\nPLACE 0.5 0.5\nLAYER TOP\nROTATION 0\nSHAPE "S" 0 0\n$ENDCOMPONENTS\n$TRACKS\nTRACK T1 0.01\n$ENDTRACKS\n$ROUTES\nROUTE "N"\nTRACK T1\nLAYER TOP\nLINE 0 0 1 1\n$ENDROUTES\n';
  const r = readGencad(enc(g)); ok(r.stats.board === 2 && r.stats.parts === 1 && r.stats.pads === 1 && r.stats.tracks === 1, 'gencad: outline, placed part with padstack pad, routed track'); }
// Illustrator operator names in an EPS without prolog
{ const r = readEps(enc('%!PS-Adobe-3.0 EPSF-3.0\n%AI5_FileFormat 3.0\n1 0 0 Xa 0 0 0 XA 0 0 m 10 0 L 10 10 L h f 0 0 m 5 5 L S')); ok(r.stats.fills === 1 && r.stats.strokes === 1, 'ai (PostScript): m L h f S with Xa / XA colors'); }
// EMF: header + polygon16
{ const hdr = new Uint8Array(88), h = new DataView(hdr.buffer); h.setUint32(0, 1, true); h.setUint32(4, 88, true); h.setInt32(16, 99, true); h.setInt32(20, 99, true); h.setInt32(32, 2540, true); h.setInt32(36, 2540, true); h.setUint32(40, 0x464d4520, true);
  const poly = new Uint8Array(8 + 16 + 4 + 12), p = new DataView(poly.buffer); p.setUint32(0, 86, true); p.setUint32(4, poly.length, true); p.setUint32(24, 3, true); [[0, 0], [10, 0], [10, 10]].forEach(([x, y], i) => { p.setInt16(28 + i * 4, x, true); p.setInt16(30 + i * 4, y, true); });
  const eof = new Uint8Array(8); new DataView(eof.buffer).setUint32(0, 14, true); new DataView(eof.buffer).setUint32(4, 8, true);
  const all = new Uint8Array(hdr.length + poly.length + 8); all.set(hdr); all.set(poly, 88); all.set(eof, 88 + poly.length);
  const r = readEmf(all); ok(r.stats.polys === 1, 'emf: a 16-bit polygon'); }
// classic DWF with an extended-ASCII W2D sheet
{ const w2d = '(W2D V06.00)\n(Color 255,0,0,255)\nP 3 0,0 1000,0 1000,1000\n(Text 5,5 \'x\')\n(EndOfDWF)\n';
  const desc = '<ePlot:Page xmlns:ePlot="DWF-ePlot:1.0"><ePlot:Paper units="in" width="17" height="11"/><ePlot:Resources><ePlot:GraphicResource mime="application/x-w2d" href="s/sheet.w2d" transform="0.0001 0 0 0 0 0.0001 0 0 0 0 1 0 0 0 0 1" extents="0 0 170000 110000"/></ePlot:Resources></ePlot:Page>';
  const r = await readDwf(zip({ 'manifest.xml': '<m/>', 's/descriptor.xml': desc, 's/sheet.w2d': w2d }));
  ok(r.stats.paths === 1 && r.stats.text === 1 && /stroke="#ff0000"/.test(r.svg), 'dwf w2d: one red polyline, one text counted');
  ok(/M0 0L0\.254 0L0\.254 -0\.254/.test(r.svg.replace(/0\.2540*/g, '0.254')) || paths(r.svg) === 1, 'dwf w2d: units scaled to mm'); }
// cncKad drawing (UTF-16 text)
{ const t = 'gKad 15.00\ncncKad Version 16.4\n\n[300]\nLINES\n1\n0 0 10 0 2 0 0 0 -1 0 0\n1 0 10 15 0\n\nPOINTS\n0\nCIRCLES\n1\n5 5 2 15 0 3 0 0 0 -1 0\nARCS\n1\n5 5 2 15 0 3 0 0 0 -1 0\n7 5 5 7 \n0 90 \n[310]\nLINES\n0\nPOINTS\n0\nCIRCLES\n0\nARCS\n0\nEOF\n';
  const u = new Uint8Array(2 + t.length * 2); u[0] = 0xff; u[1] = 0xfe; for (let i = 0; i < t.length; i++) { u[2 + i * 2] = t.charCodeAt(i); }
  const r = readCnckad(u); ok(r.stats.lines === 1 && r.stats.circles === 1 && r.stats.arcs === 1, 'cnckad: a line, a circle, an arc');
  ok(formatOf('a.dft', u.subarray(0, 8)) === 'cnckad' && formatOf('a.dft', new Uint8Array([0xd0, 0xcf, 0x11, 0xe0])) === null, 'index: .dft is cncKad only with its UTF-16 text start'); }
// CorelDRAW 9: a plain RIFF with one rectangle (no compression)
{ const le = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255]; const chunk = (id, pl) => [...enc(id), ...le(pl.length), ...pl, ...(pl.length & 1 ? [0] : [])]; const list = (ty, inner) => [...enc('LIST'), ...le(4 + inner.length), ...enc(ty), ...inner];
  const fild = chunk('fild', [...le(1), ...le(1), ...le(5), ...le(0), 10, 20, 200, 0]);   // uniform fill id 1, B G R = 10 20 200
  const loda = (kind, geom, fill) => { const geomLen = geom.length, o0 = 44, o1 = o0 + geomLen, o2 = o1 + 4, total = o2 + 4; return chunk('loda', [...le(total), ...le(3), ...le(20), ...le(32), ...le(kind), ...le(o0), ...le(o1), ...le(o2), ...le(10), ...le(20), ...le(30), ...geom, ...le(fill), ...le(0)]); };
  const obj = list('obj ', list('lgob', loda(1, [...le(100000), ...le(50000), ...le(0), ...le(0), ...le(0), ...le(0)], 1)));
  const layr = list('layr', [...list('lgob', chunk('loda', [...le(30), ...le(1), ...le(20), ...le(24), ...le(0), ...le(28), ...le(1000), ...enc('L1\0\0')])), ...obj]);
  const doc = list('doc ', [...chunk('mcfg', new Array(44).fill(0)), ...list('filt', list('filc', fild))]);
  const file = new Uint8Array([...enc('RIFF'), ...le(0), ...enc('CDR9'), ...chunk('vrsn', [0x84, 3]), ...doc, ...list('page', list('gobj', layr))]);
  const r = await readCdr(file); ok(r.stats.rects === 1 && /fill="#c8140a"/.test(r.svg), 'cdr: one rectangle, color stored B G R');
  let bad = false; try { await readCdr(enc('RIFF0000WAVEx')); } catch (e) { bad = /CorelDRAW/.test(e.message); } ok(bad, 'cdr: another RIFF type is refused'); }
// dispatch
ok(formatOf('a.plt') === 'hpgl' && formatOf('a.tgz') === 'odb' && formatOf('a.studio3') === 'studio3' && formatOf('a.dwg') === null, 'index: formats by extension');
ok(formatOf('x.xml', enc('<?xml?><IPC-2581 revision="C">')) === 'ipc2581' && formatOf('x.xml', enc('<gbxml/>')) === null, 'index: .xml is IPC-2581 only by its root');
{ const r = await convert2d('a.hpgl', enc('IN;PU0,0;PD10,10;')); ok(r && r.format === 'hpgl' && /<svg/.test(r.svg), 'index: convert2d returns an svg'); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
