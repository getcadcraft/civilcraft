/* SPDX-License-Identifier: Apache-2.0 */
/**
 * gerbercheck.js — read the fabrication files back and compare them with the board they were written from (0.12 EC.1). DOM-free.
 *
 * compareFab(board, files, opts) reads every Gerber and drill file with the readers of gerber.js and checks, object by object:
 *   copper layers   every pad and via is a dark flash (or a region for a pad turned off the axes) at its place with its size, every track segment a dark
 *                   draw with its width and ends, every pour a region; the net written on each object (X2 object attribute N) is the board's net
 *   mask            one opening per pad on that side, grown by the mask margin (and one per via when vias are not tented)
 *   paste           one opening per surface-mount pad on that side
 *   profile         the closed outline through the board's corners, a curved edge as an arc with its centre and direction
 *   legend          every stroke of every part's reference, tagged with the part (X2 object attribute C)
 *   drill           every hole at its place with its diameter, plated and non-plated in their own files
 * It answers "do the files say what the board says", which catches a writer fault or a file that was changed or mixed up afterwards. It is not a
 * second opinion on the format: the reader and the writer are both ours (see the listing's limits).
 */
import { readGerber, readDrill, legendRefs, attrText } from './gerber.js';
import { pathEdges, outlinePathOf } from './geom.js';
import { msg as say } from './messages.js';
const u4 = (v) => Math.round(Math.round(v * 1e6) / 100);   // round as the file writes it (6 decimals) first, so a value on a half step reads the same on both sides
const key = (x, y) => u4(x) + ',' + u4(y);   // 0.1 micrometre: the files carry 6 decimals (Gerber) and 4 (drill)
const near = (a, b, tol = 2e-4) => Math.abs(a - b) <= tol;

function matchSets(want, got, same) {   // both: [{ k, … }]; → { missing, extra, wrong }
  const pool = new Map(); for (const g of got) { let l = pool.get(g.k); if (!l) pool.set(g.k, l = []); l.push(g); }
  const missing = [], wrong = [];
  for (const w of want) { const l = pool.get(w.k); if (!l || !l.length) { missing.push(w); continue; } const i = l.findIndex((g) => same(w, g)); if (i < 0) { wrong.push({ want: w, got: l.shift() }); } else l.splice(i, 1); }
  const extra = [...pool.values()].flat(); return { missing, extra, wrong };
}

/** → { ok, layers: [{ file, kind, expected, found, missing[], extra[], wrong[], notes[] }], problems: [{ code, file, … }], totals: { files, objects, differences } } */
export function compareFab(board, files, opts = {}) {
  const items = board.items(), layers = [], problems = [], tent = opts.tentVias !== false, R = board.rules;
  const names = Object.keys(files), find = (suffix) => names.find((n) => n.endsWith(suffix));
  const orthoRot = (p) => Math.abs(p.rot - Math.round(p.rot / 90) * 90) < 1e-9, swapped = (p) => { const r = ((Math.round(p.rot) % 360) + 360) % 360; return r === 90 || r === 270; };
  const padFlash = (p, grow) => (p.shape === 'circle' ? { w: p.w + 2 * grow, h: p.w + 2 * grow } : { w: (swapped(p) ? p.h : p.w) + 2 * grow, h: (swapped(p) ? p.w : p.h) + 2 * grow });
  const flashable = (p) => !p.pts && (p.shape === 'circle' || orthoRot(p));
  const sameFlash = (w, g) => near(w.w, g.w) && near(w.h, g.h) && (w.net === undefined || g.net === undefined || w.net === g.net);
  const sameDraw = (w, g) => near(w.width, g.width) && (w.net === undefined || g.net === undefined || w.net === g.net);
  const report = (file, kind, want, got, same, notes = []) => {
    const m = matchSets(want, got, same), row = { file, kind, expected: want.length, found: got.length, missing: m.missing.slice(0, 20), extra: m.extra.slice(0, 20), wrong: m.wrong.slice(0, 20), differences: m.missing.length + m.extra.length + m.wrong.length, notes };
    layers.push(row); return row;
  };
  const read = (file) => { const g = readGerber(files[file]); for (const p of g.problems) if (p.severity === 'error') problems.push({ code: 'compare.read', file, message: p.message }); return g; };
  const netOf = (o) => (o.attrs && o.attrs.ON !== undefined ? (o.attrs.ON === 'N/C' ? '' : o.attrs.ON) : undefined);
  for (const i of items) if (i.net) i.net = attrText(i.net);   // a name as the files can carry it
  const flashes = (g) => g.objects.filter((o) => o.type === 'flash' && o.polarity === 'D').map((o) => ({ k: key(o.at[0], o.at[1]), w: o.shape === 'C' ? o.w : o.w, h: o.shape === 'C' ? o.w : o.h, net: netOf(o), at: o.at }));
  const drawKey = (a, b) => { const ka = key(a[0], a[1]), kb = key(b[0], b[1]); return ka < kb ? ka + '>' + kb : kb + '>' + ka; };

  // copper
  for (const layer of board.layers) {
    const file = find('-' + layer.replace(/\./g, '_') + '.gbr'); if (!file) { problems.push({ code: 'compare.nofile', what: layer }); continue; }
    const g = read(file), here = items.filter((i) => i.layers.includes(layer));
    const wantF = [], wantR = [];
    for (const o of here) { if (o.kind === 'pad') { if (flashable(o.pad)) wantF.push({ k: key(o.pad.x, o.pad.y), ...padFlash(o.pad, 0), net: o.net, id: o.id }); else wantR.push({ id: o.id }); } else if (o.kind === 'via') wantF.push({ k: key(o.prim.a[0], o.prim.a[1]), w: o.prim.r * 2, h: o.prim.r * 2, net: o.net, id: o.id }); else if (o.kind === 'zone') { const fill = board.fillsCurrent() && board.zones[o.zone].fill; for (let n = fill ? fill.length : 1; n > 0; n--) wantR.push({ id: o.id }); } }
    const wantD = here.filter((o) => o.kind === 'track').map((o) => ({ k: drawKey(o.prim.a, o.prim.b), width: o.width, net: o.net, id: o.id }));
    const gotD = g.objects.filter((o) => o.type === 'draw' && o.polarity === 'D').map((o) => ({ k: drawKey(o.a, o.b), width: o.width, net: netOf(o) }));
    const fn = String(g.fileAttrs.FileFunction || ''), notes = []; if (!fn.startsWith('Copper,L' + (board.layers.indexOf(layer) + 1) + ',')) problems.push({ code: 'compare.function', file, found: fn });
    report(file, 'copper-flash', wantF, flashes(g), sameFlash, notes); report(file, 'copper-draw', wantD, gotD, sameDraw);
    const gotR = g.objects.filter((o) => o.type === 'region' && o.polarity === 'D').length; layers.push({ file, kind: 'copper-region', expected: wantR.length, found: gotR, missing: [], extra: [], wrong: [], differences: Math.abs(wantR.length - gotR), notes: [] });
  }
  // mask and paste per side
  for (const [tag, copperLayer] of [['F', board.layers[0]], ['B', board.layers[board.layers.length - 1]]]) {
    const pads = items.filter((i) => i.kind === 'pad' && i.layers.includes(copperLayer));
    const mf = find('-' + tag + '_Mask.gbr');
    if (mf) { const g = read(mf), want = pads.filter((o) => flashable(o.pad)).map((o) => ({ k: key(o.pad.x, o.pad.y), ...padFlash(o.pad, R.maskMargin), id: o.id })); if (!tent) for (const o of items) if (o.kind === 'via') want.push({ k: key(o.prim.a[0], o.prim.a[1]), w: o.prim.r * 2 + 2 * R.maskMargin, h: o.prim.r * 2 + 2 * R.maskMargin, id: o.id }); report(mf, 'mask', want, flashes(g).map((f) => ({ ...f, net: undefined })), sameFlash); } else problems.push({ code: 'compare.nofile', what: tag + ' mask' });
    const pf = find('-' + tag + '_Paste.gbr');
    if (pf) { const g = read(pf), want = pads.filter((o) => o.pad.smd && flashable(o.pad)).map((o) => ({ k: key(o.pad.x, o.pad.y), ...padFlash(o.pad, -(opts.pasteMargin || 0)), id: o.id })); report(pf, 'paste', want, flashes(g).map((f) => ({ ...f, net: undefined })), sameFlash); } else problems.push({ code: 'compare.nofile', what: tag + ' paste' });
  }
  // profile
  const ef = find('-Edge_Cuts.gbr');
  if (ef) {
    const g = read(ef), o = board.outline, path = outlinePathOf(board);
    const arcKey = (p, q, c, cw) => (cw ? '2:' : '3:') + key(p[0], p[1]) + '>' + key(q[0], q[1]);
    const want = path ? pathEdges(path).map((e) => ({ k: e.c ? arcKey(e.a, e.b, e.c, e.cw) : drawKey(e.a, e.b), c: e.c || null })) : o.map((p, i) => ({ k: drawKey(p, o[(i + 1) % o.length]) }));
    for (const c of board.cutouts || []) c.forEach((p, i) => want.push({ k: drawKey(p, c[(i + 1) % c.length]) }));
    const got = g.objects.filter((q) => q.type === 'draw' || q.type === 'arc').map((q) => ({ k: q.type === 'arc' ? arcKey(q.a, q.b, q.c, q.cw) : drawKey(q.a, q.b), c: q.type === 'arc' ? q.c : null }));
    report(ef, 'profile', want, got, (w, g2) => !w.c || !g2.c || (near(w.c[0], g2.c[0], 2e-3) && near(w.c[1], g2.c[1], 2e-3)));   // the same arc: the same ends, turn and centre
  } else problems.push({ code: 'compare.nofile', what: 'profile' });
  // legend references
  if (opts.silkRefs !== false) for (const [tag, side] of [['F', 'Top'], ['B', 'Bot']]) {
    const file = find('-' + tag + '_Silkscreen.gbr'); if (!file) { problems.push({ code: 'compare.nofile', what: tag + ' legend' }); continue; }
    const want = legendRefs(board, side).flatMap((r) => r.strokes.flatMap((l) => l.slice(1).map((q, i) => ({ k: attrText(r.ref) + ' ' + drawKey(l[i], q), id: r.ref }))));
    const g = read(file), got = g.objects.filter((q) => q.type === 'draw' && q.attrs.OC !== undefined).map((q) => ({ k: q.attrs.OC + ' ' + drawKey(q.a, q.b) }));
    if (want.length || got.length) report(file, 'legend', want, got, () => true);
  }
  // drill
  const hs = board.drills();
  for (const [plated, suffix] of [[true, '-PTH.drl'], [false, '-NPTH.drl']]) {
    // the drill file carries 4 decimals
    const want = hs.filter((h) => h.plated === plated).map((h) => ({ k: key(+h.x.toFixed(4), +h.y.toFixed(4)), w: +h.drill.toFixed(3), h: +h.drill.toFixed(3), id: h.id })), file = find(suffix);
    if (!file) { if (want.length) problems.push({ code: 'compare.nofile', what: plated ? say('boardlink.m.gerbercheck.plated_drill') : 'non-plated drill' }); continue; }
    const d = readDrill(files[file]); for (const p of d.problems) if (p.severity === 'error') problems.push({ code: 'compare.read', file, message: p.message });
    report(file, plated ? 'drill-plated' : 'drill-nonplated', want, d.holes.map((h) => ({ k: key(h.x, h.y), w: h.dia, h: h.dia })), (w, g2) => near(w.w, g2.w, 1e-3));
  }
  const differences = layers.reduce((s, l) => s + l.differences, 0);
  return { ok: differences === 0 && problems.length === 0, layers, problems, totals: { files: new Set(layers.map((l) => l.file)).size, objects: layers.reduce((s, l) => s + l.expected, 0), differences } };
}
