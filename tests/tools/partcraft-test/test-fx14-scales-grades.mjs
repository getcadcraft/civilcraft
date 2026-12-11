#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-fx14-scales-grades.mjs — 0.14 FX.1033 (scales 1:2.5, 1:25, 1:75 pickable and valid; automatic fitting unchanged; the title block says
 * "(lab build)" only in the lab) and FX.1032 (the steel grade packs are valid cards, opt-in, and set the density).
 *   node tools/partcraft-test/test-fx14-scales-grades.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const D = await import(DEV + 'drawing.js'), DM = await import(DEV + 'drawing-model.js'), OM = await import(DEV + 'own-materials.js'), SG = await import(DEV + 'steel-grades.js');
const I18N = await import(DEV + 'i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
for (const [s, w] of [[0.4, '1:2.5'], [0.04, '1:25'], [1 / 75, '1:75'], [0.5, '1:2'], [1 / 100, '1:100'], [2, '2:1']]) ok(D.scaleLabel(s) === w, `scaleLabel ${s} reads ${w}`);
ok([0.4, 0.04, 1 / 75].every((s) => D.SCALES_ALL.some((q) => Math.abs(q - s) < 1e-12) && DM.validScale(s)), '1:2.5, 1:25 and 1:75 can be picked and are valid in a drawing file');
ok(D.SCALES.length === 13 && !D.SCALES.some((q) => Math.abs(q - 0.04) < 1e-12), 'automatic fitting keeps the ISO list: no sheet changes by itself');
ok(DM.validScale(1 / 25) && !DM.validScale(1 / 30), '1:30 is still not a scale');
ok(D.isLabBuild() === true && D.madeWith(false) === 'Drawn with PartCraft (lab build)' && /\(lab build\), uses Open CASCADE/.test(D.madeWith(true)), 'in the lab the title block says (lab build): ' + D.madeWith(false));
const rel = JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8'));
ok(rel['drawing.tb.made_rel'] === 'Drawn with PartCraft' && rel['xch.asmdwg.made_occt_rel'] === 'Drawn with PartCraft, uses Open CASCADE Technology', 'a released build has its own words without (lab build)');
const names = SG.PACKS.flatMap((p) => p.cards.map((c) => c.name));
ok(['AS/NZS 1163 C250L0', 'AS/NZS 1163 C350L0', 'AS/NZS 1163 C450L0', 'AS/NZS 3678-250', 'AS/NZS 3678-350'].every((n) => names.includes(n)) && SG.PACKS.length === 3, 'the packs: ' + names.length + ' grades, AS/NZS, EN and ASTM');
let bad = [];
for (const c of SG.PACKS.flatMap((p) => p.cards)) { try { OM.readCard(c); } catch (e) { bad.push(c.name + ': ' + e.message); } }
ok(!bad.length && new Set(names).size === names.length, 'every grade is a valid card, names unique ' + bad.join('; '));
const r = SG.addPack([], SG.packById('asnzs'), OM.readCard, OM.sameName), r2 = SG.addPack(r.cards, SG.packById('asnzs'), OM.readCard, OM.sameName);
ok(r.added === 5 && r2.added === 0 && r2.kept === 5, 'adding a pack twice adds once');
const pm = OM.partMaterial(r.cards.find((c) => c.name === 'AS/NZS 1163 C350L0'));
ok(Math.abs(pm.density - 7.85) < 1e-9 && pm.name === 'AS/NZS 1163 C350L0' && pm.card.yield === 350 && pm.card.tensile === 430, 'picking C350L0 sets density 7.85 g/cm³, yield 350, tensile 430');
// FX.1026: the structural members' cut list as table rows
{
  const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), CT = await import(DEV + 'drawing-cut-table.js');
  const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')); const M = await Module(); M.setup();
  const part = P.newPart('Frame'), sk = S.newSketch(), r = S.addRect(sk, [0, 0], [500, 300]);
  const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  P.addFeature(part, 'member', { segs: r.lines.map((l) => ({ sketch: s.id, line: l })), section: 'HSS2X2X1/4', caps: { t: 6 } });
  const g = K.regenerate(part, M), rows = CT.cutTableRows(part, g);
  ok(rows.length >= 3 && rows[0].length === 5 && rows[0][1] === 'Qty', 'cut list rows: a header and ' + (rows.length - 1) + ' lines: ' + JSON.stringify(rows.slice(1)));
  const qty = rows.slice(1).filter((x) => /HSS/.test(x[2])).map((x) => Number(x[1])).sort();
  ok(qty.reduce((a, b) => a + b, 0) === 4 && Math.max(...qty) === 2, 'four members of a 500 x 300 frame: two pairs of identical ones are counted together: ' + qty.join(','));
  ok(CT.cutTableRows(P.newPart('Empty'), K.regenerate(P.newPart('Empty'), M)).length === 0, 'a part with no structural member gives no rows');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
