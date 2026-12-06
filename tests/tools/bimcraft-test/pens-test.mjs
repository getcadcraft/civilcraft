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
  console.log(bad ? `\n${bad} failed` : '\nall ok');
  return bad ? 1 : 0;
}
