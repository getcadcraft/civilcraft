/* SPDX-License-Identifier: Apache-2.0 */
/** pens-test.mjs — pen overrides per view (0.8 SU.1055, session bim-08):  node bin/test-bimcraft.mjs --pens */
import path from 'node:path';

export async function pensMode({ APP }) {
  let bad = 0;
  const ok = (c, m, d = '') => { if (!c) bad++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d ? ' (' + d + ')' : '')); };
  const P = await import(path.join(APP, 'pens.js'));
  const o = (by, value, extra = {}) => P.cleanOverride({ id: by + value, scope: { by, value }, weight: 2.5, dash: 'solid', color: '', ...extra });
  const wall = { kind: 'wall', typeKey: 'ext-2x6', guid: 'G1' };
  ok(P.penFor([], wall) === null, 'no overrides: no pen');
  ok(P.penFor([o('category', 'wall')], wall)?.w === 2.5, 'a category reaches its walls');
  ok(P.penFor([o('category', 'door')], wall) === null, '…and not other categories');
  ok(P.penFor([o('category', 'wall', { weight: 1 }), o('type', 'ext-2x6', { weight: 4 })], wall).w === 4, 'a type beats the category');
  ok(P.penFor([o('type', 'ext-2x6', { weight: 4 }), o('element', 'G1', { weight: 6 })], wall).w === 6, 'an element beats the type');
  ok(P.penFor([o('element', 'G1', { weight: 6 }), o('category', 'wall', { weight: 1 })], wall).w === 6, 'order of the list does not matter');
  ok(P.penFor([o('element', 'G1', { dash: 'dash', color: '--layer-red', weight: 0 })], wall).dash === 'dash', 'dash and colour without a weight');
  ok(P.cleanOverride({ scope: { by: 'category', value: 'roof' }, weight: 2 }) === null, 'an unknown category is dropped');
  ok(P.cleanOverride({ scope: { by: 'bogus', value: 'x' }, weight: 2 }) === null, 'an unknown scope is dropped');
  ok(P.cleanOverride({ scope: { by: 'category', value: 'wall' }, weight: 99 }).weight === 8, 'weight is clamped to 8');
  ok(P.cleanOverride({ scope: { by: 'category', value: 'wall' }, weight: 2, color: 'javascript:1' }).color === '', 'an unknown colour is dropped');
  ok(P.cleanOverride({ scope: { by: 'category', value: 'wall' } }) === null, 'an override that changes nothing is dropped');
  // on the printed plan (model-pdf.js): the wall's override outline and a door's weight and colour reach the PDF
  const PDF = await import(path.join(APP, 'model-pdf.js'));
  const text = (sc) => new TextDecoder('latin1').decode(PDF.planPdf(sc, { title: 'Pens', units: 'mm', paper: 'a4' }).bytes);
  const poly = [[0, 0], [4000, 0], [4000, 200], [0, 200]];
  const plain = text({ walls: [{ key: 'w1', poly, pieces: [poly] }], symbols: [], cut: [], below: [] });
  const penned = text({ walls: [{ key: 'w1', poly, pieces: [poly], pen: { w: 4, dash: 'dash', color: '--layer-red' } }], symbols: [], cut: [], below: [] });
  ok(!plain.includes('0.702 0.071 0.18 RG') && penned.includes('0.702 0.071 0.18 RG'), 'the PDF draws a wall\'s override outline in its colour (and not without one)');
  const mm = PDF.penMm(4);
  ok(Math.abs(mm - 4 * 0.5 / 1.75) < 1e-9 && PDF.penMm(0.01) === 0.1 && PDF.penMm(100) === 2 && PDF.penMm(1.75) === 0.5, 'a pen\'s screen weight on paper: the default 1.75 px is 0.5 mm, clamped to 0.1–2 mm');
  ok(/\[[0-9. ]+\] 0 d\n?[^]*0\.702 0\.071 0\.18 RG/.test(penned) || penned.split('\n').some((l) => /^\S+ w 0 G \[/.test(l)), 'a dashed pen prints as a dash pattern');
  const dsym = { lines: [[0, 0, 900, 0]], lw: 6, color: '--layer-blue' };
  const sym = text({ walls: [], symbols: [dsym], cut: [], below: [] });
  const sym0 = text({ walls: [], symbols: [{ lines: [[0, 0, 900, 0]] }], cut: [], below: [] });
  ok(sym.includes('0.118 0.282 0.784 RG') && !sym0.includes('0.118 0.282 0.784 RG') && sym.includes('0 G'), 'a door or window keeps its pen weight and colour on paper; the next one is black again');
  // MW.69: hand-drawn line styles (hand-lines.js) and the per-view store
  const HL = await import(path.join(APP, 'hand-lines.js'));
  const seg = [1000, 2000, 6000, 2400], ro = { key: 'plan:G', paper: 1 / 50 };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  for (const h of HL.HAND_KEYS) {
    ok(same(HL.handPath(seg, h, 1, ro), HL.handPath(seg, h, 1, ro)), h + ': the same line gives the same path');
    ok(!same(HL.handPath(seg, h, 1, ro), HL.handPath([1000, 2001, 6000, 2400], h, 1, ro)), h + ': a moved line gets another path');
    ok(!same(HL.handPath(seg, h, 1, ro), HL.handPath(seg, h, 1, { ...ro, key: 'plan:H' })), h + ': another view, another path');
    ok(same(HL.handPath(seg, h, 0, ro), [[[1000, 2000], [6000, 2400]]]), h + ': strength 0 is the true line');
    const len = Math.hypot(5000, 400), ux = 5000 / len, uy = 400 / len, H = HL.HANDS[h];
    const bound = HL.maxDev(h, 1, len / 50) * 50 + 1e-6;
    let worst = 0, along = 0;
    for (const pl of HL.handPath(seg, h, 1, ro)) for (const [x, y] of pl) { worst = Math.max(worst, Math.abs((x - 1000) * -uy + (y - 2000) * ux)); const t = (x - 1000) * ux + (y - 2000) * uy; along = Math.max(along, -t, t - len); }
    ok(worst <= bound && worst > 0, h + ': stays within ' + bound.toFixed(1) + ' mm of the true line (worst ' + worst.toFixed(1) + ')');
    ok(along <= H.over * 50 + 1e-6, h + ': overshoot at most ' + H.over + ' paper mm');
    ok(HL.handPath(seg, h, 1, ro).length === (H.second ? 2 : 1), h + ': second pass ' + (H.second ? 'yes' : 'no'));
  }
  ok(!same(HL.handPath(seg, 'loose', 1, ro), HL.handPath(seg, 'ink', 1, ro)) && !same(HL.handPath(seg, 'steady', 1, ro), HL.handPath(seg, 'loose', 1, ro)), 'the hands differ from each other');
  const worstMm = (pl, sg, p) => { const L = Math.hypot(sg[2] - sg[0], sg[3] - sg[1]), ux = (sg[2] - sg[0]) / L, uy = (sg[3] - sg[1]) / L; return Math.max(...pl.flat().map(([x, y]) => Math.abs((x - sg[0]) * -uy + (y - sg[1]) * ux))) * p; };
  const seg4 = seg.map((v) => v * 4), a50 = worstMm(HL.handPath(seg, 'loose', 1, ro)[0] ? HL.handPath(seg, 'loose', 1, ro) : [], seg, 1 / 50), a200 = worstMm(HL.handPath(seg4, 'loose', 1, { key: 'plan:G', paper: 1 / 200 }), seg4, 1 / 200);
  ok(a50 > 0.2 && a50 <= 1.8001 && a200 > 0.2 && a200 <= 1.8001, 'waver is sized in paper mm: 1:50 worst ' + a50.toFixed(2) + ' mm, 1:200 worst ' + a200.toFixed(2) + ' mm, both under the 1.8 mm cap');
  ok(HL.handPath([0, 0, 100, 0], 'loose', 1, { key: 'k', paper: 1 / 50 }).length === 1 && HL.handPath([0, 0, 100, 0], 'loose', 1, { key: 'k', paper: 1 / 50 })[0].length === 2, 'a short line (2 paper mm) stays straight');
  const circ = HL.handArc(0, 0, 3000, 0, Math.PI * 2, 'loose', 1, ro);
  ok(circ[0].length > 12 && same(circ[0][0], circ[0][circ[0].length - 1]), 'a circle stays closed');
  ok(HL.handArc(0, 0, 3000, 0, Math.PI / 2, 'loose', 0, ro)[0].every(([x, y]) => Math.abs(Math.hypot(x, y) - 3000) < 1e-6), 'arc, strength 0: on the true arc');
  ok(HL.handPoly([[0, 0], [4000, 0], [4000, 3000]], true, 'steady', 1, ro).length === 3, 'a closed triangle is three edges');
  // the store: pens and hand in one text; an older reader sees format + pens only
  const store = {};
  const fakeW = { api: { GetLineIDsWithType: () => ({ size: () => 1, get: () => 1 }), GetTypeCodeFromName: () => 1 }, mid: 0, readPset: () => store, upsertPset: (id, n, rows) => { for (const [k, , v] of rows) store[k] = v; } };
  const vk = 'plan:' + 'A'.repeat(22), vk2 = 'plan:' + 'B'.repeat(22);
  store[vk] = JSON.stringify({ format: 'cadcraft-viewpens', version: 1, pens: [], hand: { hand: 'pencil', strength: 0.6 } });
  ok(P.readViewHands(fakeW).get(vk)?.hand === 'pencil' && P.readViewHands(fakeW).get(vk).strength === 0.6, 'the view\'s hand reads back');
  ok(P.readViewPens(fakeW).size === 0, 'a hand-only view has no pens (an older build ignores the key)');
  ok(P.copyViewPensIn(fakeW, vk, vk2) > 0 && P.readViewHands(fakeW).get(vk2)?.hand === 'pencil', 'a copied view keeps the hand');
  store[vk] = JSON.stringify({ format: 'cadcraft-viewpens', version: 1, pens: [], hand: { hand: 'bogus', strength: 1 } });
  ok(!P.readViewHands(fakeW).has(vk), 'an unknown hand reads as ruled');
  // MW.69 lane 2: sections and elevations keep a style; callouts follow their parent; a template's wins over the view's own
  ok(P.isPenViewKey('elevation:north') && P.isPenViewKey('section:' + 'C'.repeat(22)) && !P.isPenViewKey('elevation:up'), 'elevation and section views can keep a line style');
  ok(HL.normHand({ hand: 'ruled' })?.hand === 'ruled' && HL.drawnHand({ hand: 'ruled', strength: 0 }) === null && HL.drawnHand({ hand: 'ink', strength: 0 }) === null, '"ruled" and strength 0 draw ruled');
  const pl = 'plan:' + 'A'.repeat(22), ectx = { hands: new Map([[pl, { hand: 'loose', strength: 0.8 }]]), callouts: [{ id: 'callout-1', parent: pl }, { id: 'callout-2', parent: 'callout:callout-1' }], templates: [{ name: 'T', hand: { hand: 'ink', strength: 1 } }, { name: 'U' }], templateOf: () => '' };
  const eff = (k) => P.effectiveHand(k, ectx);
  ok(eff('callout:callout-2')?.hand === 'loose' && eff('callout:callout-2').from === 'parent' && eff('callout:callout-2').key === pl, 'a callout inside a callout follows the plan, with the plan\'s waver');
  ectx.hands.set('callout:callout-1', { hand: 'ruled', strength: 0 });
  ok(eff('callout:callout-2').hand === 'ruled' && HL.drawnHand(eff('callout:callout-1')) === null, 'a callout set Ruled stays ruled, and so does the one inside it');
  ectx.templateOf = (k) => (k === pl ? 'T' : '');
  ok(eff(pl).hand === 'ink' && eff(pl).from === 'template', 'a view template that sets a style wins over the view\'s own');
  ectx.templateOf = () => 'U';
  ok(eff(pl).hand === 'loose', 'a template that sets none leaves the view its own');
  // paper: the strokes the sheet and the PDF draw are the screen's, sized by the drawing's own ratio
  const MP = await import(path.join(APP, 'model-pdf.js')), RS = await import(path.join(APP, 'res-sheets.js'));
  const scene = { walls: [{ poly: [[0, 0], [6000, 0], [6000, 200], [0, 200]] }], symbols: [{ lines: [[1000, 0, 1900, 0]], arcs: [{ c: [1000, 0], r: 900, a0: 0, a1: Math.PI / 2 }] }], cut: [], below: [], rooms: [{ at: [3000, 1000], label: ['Room'] }], dims: [{ a: [0, 0], b: [6000, 0], off: 800, text: '6000' }] };
  const bytes = (sc) => Buffer.from(MP.planPdf(sc, { title: 'T', units: 'mm', paper: 'a4', scale: 50 }).bytes).toString('latin1');
  const ruledPdf = bytes(scene), handPdf = bytes({ ...scene, hand: { hand: 'loose', strength: 1, key: pl } });
  ok(bytes({ ...scene, hand: null }) === ruledPdf && handPdf !== ruledPdf && handPdf.length > ruledPdf.length, 'plan PDF: ruled is unchanged, by hand is drawn with more points');
  const texts = (x) => (x.match(/BT .*? ET/g) || []).join('|');
  ok(texts(handPdf) === texts(ruledPdf) && texts(ruledPdf).includes('(6000)'), 'plan PDF: names and dimension figures are where they were');
  const sheetOf = (sc, view) => RS.composeSheet({ number: '1', title: 'S', views: [{ kind: 'plan', ref: 'p', x: 150, y: 150, ratio: 50 }, { kind: 'section', ref: 's', x: 300, y: 150, ratio: 50 }] }, { plans: [{ ref: 'p', title: 'P', scene: sc }], sections: [{ ref: 's', title: 'S1', view }] }, { paper: 'a3', units: 'mm' });
  const view = { bounds: { x0: 0, y0: 0, x1: 4000, y1: 3000 }, lines: [[0, 0, 4000, 0], [0, 3000, 4000, 3000]], cuts: [{ cls: 'IfcWall', loops: [[[0, 0], [200, 0], [200, 3000], [0, 3000]]] }] };
  const lineCount = (s) => s.items.filter((i) => i.t === 'line' && i.pts.length > 4).length;
  const a = sheetOf(scene, view), b = sheetOf({ ...scene, hand: { hand: 'loose', strength: 1, key: pl } }, view), c = sheetOf(scene, { ...view, hand: { hand: 'pencil', strength: 1, key: 'section:x' } });
  ok(lineCount(b) > lineCount(a) && lineCount(c) > lineCount(a), 'sheet: the plan and the section each get uneven paths');
  ok(same(a.items.filter((i) => i.t === 'text' || i.t === 'fill'), c.items.filter((i) => i.t === 'text' || i.t === 'fill')), 'sheet: fills and text stay as ruled');
  ok(c.items.some((i) => i.t === 'line' && i.g > 0.2 && i.g < 1 && i.pts.length > 4), 'sheet: pencil\'s passes print lighter');
  const P50 = HL.handSegStrokes([0, 0, 4000, 0], { hand: 'loose', strength: 1, key: 'section:x', paper: 1 / 50 })[0].pts;
  const printed = sheetOf(scene, { ...view, hand: { hand: 'loose', strength: 1, key: 'section:x' } }).items.find((i) => i.t === 'line' && i.pts.length === P50.length && Math.abs((i.pts.at(-1)[0] - i.pts[0][0]) - (P50.at(-1)[0] - P50[0][0]) / 50) < 1e-9);
  ok(!!printed && P50.every((q, j) => Math.abs((printed.pts[j][1] - printed.pts[0][1]) - (q[1] - P50[0][1]) / 50) < 1e-9), 'sheet: the same path as the screen\'s, at the sheet\'s scale');
  ok(RS.planSheet('Q-1', 'Takeoff', { ...scene, hand: { hand: 'loose', strength: 1, key: pl } }, { paper: 'a3', units: 'mm' }).items.length === RS.planSheet('Q-1', 'Takeoff', scene, { paper: 'a3', units: 'mm' }).items.length, 'a takeoff sheet stays ruled');
  // MW.345: pen sets by scale, palettes, the colour vision preview (pen-sets.js)
  const PS = await import(path.join(APP, 'pen-sets.js'));
  ok(['s200:300', 's200:200', 's200:150', 's100:100', 's100:75', 's50:74', 's50:50', 's50:30', 's20:25', 's20:20'].every((x) => PS.setForRatio(Number(x.split(':')[1])).id === x.split(':')[0]) || (console.log('   ratio picks:', [300, 200, 150, 100, 75, 74, 50, 30, 20].map((r) => PS.setForRatio(r).id).join(' ')), false), 'follow the view scale picks 1:200 and smaller, 1:100, 1:50, 1:20 and larger');
  ok(PS.SET_KEYS.length === 4 && PS.PALETTE_KEYS.length === 6 && PS.SET_KEYS.every((k) => PS.CLASSES.every((c) => PS.PEN_SETS[k].mm[c] > 0)), 'four shipped sets and six palettes; every class has a weight');
  ok(PS.CLASSES.every((c) => PS.PEN_SETS.s200.mm[c] <= PS.PEN_SETS.s100.mm[c] && PS.PEN_SETS.s100.mm[c] <= PS.PEN_SETS.s50.mm[c] && PS.PEN_SETS.s50.mm[c] <= PS.PEN_SETS.s20.mm[c]), 'weights grow as the scale gets larger');
  ok(PS.resolveBase(null, 100) === null && PS.resolveBase({ set: '', palette: '' }, 100) === null && PS.resolveBase({ set: 'nope', palette: '' }, 100) === null, 'an older model (no choice) resolves to no base: today\'s pens exactly');
  const wallItem = { kind: 'wall', typeKey: 't', guid: 'G1' };
  const b100 = PS.resolveBase({ set: PS.FOLLOW, palette: '' }, 100), b50 = PS.resolveBase({ set: PS.FOLLOW, palette: '' }, 50), s50 = PS.resolveBase({ set: 's50', palette: 'blueprint' }, 100);
  ok(PS.basePen(b50, 'cutWall').mm > PS.basePen(b100, 'cutWall').mm && PS.basePen(s50, 'cutWall').mm === 0.7, 'pen set 1:50 makes cut walls heavier than 1:100; follow-the-scale on a 1:100 view goes back');
  ok(PS.basePen(s50, 'cutWall').color === '#ffffff' && PS.PALETTES.blueprint.paper === '#1b4a9a', 'Blueprint: white lines on a blue paper');
  const base = PS.basePen(s50, 'openings');
  const merged = PS.mergePen(s50 && base, P.penFor([o('category', 'door', { weight: 0, color: '--layer-red' })], { kind: 'door', typeKey: 'x', guid: 'D' }));
  ok(merged.color === '--layer-red' && merged.w === base.w, 'resolution order: a view override\'s colour wins, the weight it does not set comes from the set');
  ok(PS.mergePen(s50 && base, P.penFor([o('category', 'door', { weight: 4 })], { kind: 'door', guid: 'D' })).w === 4 && PS.mergePen(null, null) === null && PS.mergePen(null, { w: 2, dash: 'solid', color: '' }).w === 2, 'an override\'s weight wins; with no base the override is today\'s pen');
  ok(PS.classOfItem(wallItem) === 'cutWall' && PS.classOfItem({ kind: 'door' }) === 'openings' && PS.classOfItem({ kind: '', cls: 'IfcStair' }) === 'stairs' && PS.classOfItem({ kind: '', cls: 'IfcFurniture' }) === 'furniture' && PS.classOfItem({ kind: 'dimension' }) === 'dimension', 'scene items map to line classes');
  // a plot style at print wins over both: the table maps colours at print time (print-style.js tableItems), so a hex palette colour is a plain colour to it
  const PC = await import(path.join(APP, 'pen-colors.js'));
  ok(PC.penHex('#1e48c8') === '#1e48c8' && PC.penHex('--layer-red') === '#b3122e' && PC.penHex('javascript:1') === '#000000', 'a palette hex prints as itself; tokens as before; junk is black');
  // own sets: duplicate, edit, export, import round trip
  const dup = PS.duplicateSet(PS.PEN_SETS.s50, 'My 1:50');
  const edited = PS.cleanSet({ ...dup, mm: { ...dup.mm, cutWall: 0.9 } });
  const back = PS.importSet(PS.exportSet(edited));
  ok(back.ok && back.set.name === 'My 1:50' && back.set.mm.cutWall === 0.9 && back.set.mm.hatch === PS.PEN_SETS.s50.mm.hatch && back.set.id !== edited.id, 'duplicate a set, change the cut wall weight, export, import: the same table under a new id');
  ok(!PS.importSet('{').ok && !PS.importSet('{"format":"x"}').ok && !PS.importSet('{"format":"cadcraft-penset-file","name":"","mm":{}}').ok, 'a bad pen set file is refused');
  ok(PS.cleanSet({ name: 'x', mm: { cutWall: 99, text: -1 } }).mm.cutWall === 3 && PS.cleanSet({ name: 'x', mm: { text: -1 } }).mm.text === PS.PEN_SETS.s100.mm.text, 'own weights are kept between 0.05 and 3 mm; a bad one falls back');
  ok(PS.resolveBase({ set: edited.id, palette: 'sepia' }, 100, [edited]).set.mm.cutWall === 0.9, 'an own set is chosen by its id');
  // the file: choices kept in the model
  const VK = 'plan:' + 'A'.repeat(22), enc = (o) => JSON.stringify({ format: 'cadcraft-pensets', version: 1, ...o });
  const rd = PS.readPenSetsFrom({ project: enc({ set: 'follow', palette: 'ink' }), ['view:' + VK]: enc({ set: 's20', palette: 'bogus' }), own: enc({ sets: [edited, { name: '' }] }), junk: 'x', 'view:bad': enc({ set: 's20' }) });
  ok(rd.project.set === 'follow' && rd.views.get(VK)?.set === 's20' && rd.views.get(VK)?.palette === '' && rd.views.size === 1 && rd.own.length === 1 && PS.choiceFor(rd, 'plan:' + 'B'.repeat(22)).palette === 'ink' && PS.choiceFor(rd, VK).set === 's20', 'saved choices read back: project, a view, own sets; a view with none follows the project; junk is dropped');
  ok(PS.readPenSetsFrom(null).project === null && PS.readPenSetsFrom({}).own.length === 0 && PS.choiceFor(PS.readPenSetsFrom(null), VK) === null, 'an older model has no pen set property: nothing chosen');
  // the palette on a sheet and on the printed plan (pen-colors.js drawingPalette)
  PC.setDrawingPalette({ paper: '#1b4a9a', ink: '#ffffff' });
  const bp = sheetOf(scene, view), bpPdf = RS.setPdf([bp], { paper: 'tabloid', title: 'T' }), bpTxt = Buffer.from(bpPdf).toString('latin1'), planBp = bytes(scene);
  ok(bp.items[0].t === 'fill' && bp.items[0].color === '#1b4a9a' && bp.items.filter((i) => i.t === 'line').every((i) => i.color === '#ffffff') && bpPdf.length > 100, 'Blueprint on a sheet: the paper fill first, every line white, and the PDF is made');
  ok(planBp.includes('0.106 0.29 0.604 rg 0 0 ') && planBp.includes('1 1 1 RG'), 'Blueprint on the printed plan: blue paper, white lines');
  PC.setDrawingPalette(null);
  ok(sheetOf(scene, view).items[0].t !== 'fill' || sheetOf(scene, view).items[0].color === undefined, 'no palette: the sheet is as before');
  // MW.345: room names, areas and the north mark take the palette's ink (model-planview.js draw), not the page's fixed ink
  const PV = (await import('node:fs')).readFileSync(path.join(APP, 'model-planview.js'), 'utf8');
  ok(/fillStyle = sel\(r\.key\) \? action : this\.scene\.inkColor \|\| inkA; g\.fillText\(t, s\.x/.test(PV) && PV.includes('this.drawNorth(g, this.scene.inkColor || inkA, sheet)'), 'plan: room text and the north mark use the palette ink when there is one');
  ok(PS.colorFor(PS.PALETTES.blueprint, 'text') === '#ffffff' && PS.PALETTES.blueprint.paper === '#1b4a9a', 'Blueprint: text is white on blue paper');
  const mix = PS.choiceFor({ project: { set: 'follow', palette: 'blueprint' }, views: new Map([['v', { set: 's200', palette: '' }]]) }, 'v');
  ok(mix.set === 's200' && mix.palette === 'blueprint', 'a view with only a pen set keeps the project palette (field by field)');
  // colour vision matrices: rows keep white white (sum 1), and the three kinds differ
  const sums = PS.CVD_KINDS.map((k) => PS.cvdMatrix(k)).map((m) => [m[0] + m[1] + m[2], m[3] + m[4] + m[5], m[6] + m[7] + m[8]]);
  ok(sums.every((r) => r.every((v) => Math.abs(v - 1) < 0.01)) && new Set(PS.CVD_KINDS.map((k) => PS.cvdSvgValues(k))).size === 3 && PS.cvdMatrix('x') === null && PS.cvdMatrix('green', 0).join() === '1,0,0,0,1,0,0,0,1', 'colour vision matrices keep white white, differ by kind, and severity 0 is the identity');
  console.log(bad ? `\n${bad} failed` : '\nall ok');
  return bad ? 1 : 0;
}
