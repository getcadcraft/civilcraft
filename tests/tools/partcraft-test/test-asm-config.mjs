#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-asm-config.mjs: MW.245 — a part placed in one of its configurations (asm-config.js), rows pasted from a spreadsheet
 *  (configs.js) and the configuration table of a drawing (drawing-config-table.js; assembly file version 13). Mesh kernel.
 *    node tools/partcraft-test/test-asm-config.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
(await import(DEV + 'i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const A = await import(DEV + 'assembly.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), K = await import(DEV + 'kernel.js');
const CF = await import(DEV + 'configs.js'), CFG = await import(DEV + 'asm-config.js'), R = await import(DEV + 'asm-config-read.js'), BOM = await import(DEV + 'bom.js');
const TB = await import(DEV + 'drawing-config-table.js'), DI = await import(DEV + 'drawing-items.js'), DD = await import(DEV + 'drawing-items-draw.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const throws = (f, re) => { try { f(); return false; } catch (e) { if (!re.test(e.message)) console.log('  got: ' + e.message); return re.test(e.message); } };
const top = { kind: 'base', name: 'top' };

/** A 40 × 30 × 5 plate with a through hole of diameter d and configurations M6, M8, M10. */
const plate = () => {
  const part = P.newPart('Plate');
  const sk = S.newSketch(); S.addRect(sk, [0, 0], [40, 30]);
  const s = P.addFeature(part, 'sketch', { plane: top, sketch: sk });
  const e = P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 5 });
  const sk2 = S.newSketch(); S.addPoint(sk2, 20, 15);
  const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e.id, face: 'end' }, sketch: sk2 });
  const h = P.addFeature(part, 'hole', { sketch: s2.id, kind: 'simple', d: 6.6, depth: 5, through: true });
  part.params = { vars: [{ name: 'd', expr: '6.6' }, { name: 't', expr: '5' }], links: [{ target: `${h.id}.d`, expr: 'd' }] };
  part.configs = { rows: [{ name: 'M6', values: { d: 6.6 } }, { name: 'M8', values: { d: 9 } }, { name: 'M10', values: { d: 11 } }], active: 'M6' };
  return part;
};
const builds = (asm) => new Map(Object.entries(asm.parts).map(([pid, p]) => [pid, K.regenerate(P.readPart(p.part), M, { checkpoints: false })]));
const holeD = (asm, inst) => { const pr = asm.parts[inst.part].part; return pr.features.find((f) => f.type === 'hole').d; };
const vol = (asm, inst) => builds(asm).get(inst.part).stats.volume;
const volFor = (d) => 40 * 30 * 5 - Math.PI * d * d / 4 * 5;

// ---- choices
const src = plate();
ok(CFG.canPick(src) && CFG.choices(src).map((c) => c.name).join() === 'M6,M8,M10', 'the choices, the shown one first');
const src10 = plate(); CF.applyRow(src10.params, src10.configs.rows[2]); src10.configs.active = 'M10';
ok(CFG.choices(src10)[0].name === 'M10', 'the active configuration is first');
const typed = plate(); typed.params.vars[0].expr = '7';
ok(CFG.choices(typed)[0].name === '', 'a part that shows no row offers "as saved" first');
const ruled = plate(); ruled.rules = [{ id: 'r1', when: 'd > 10', then: 'refuse', message: 'too wide' }];
ok(CFG.choices(ruled).find((c) => c.name === 'M10').refused.join().includes('too wide'), 'a row the rules refuse says why');
ok(throws(() => CFG.insertConfigured(A.newAssembly('x'), { name: 'Plate', part: ruled }, 'M10'), /too wide/), 'and cannot be placed');

// ---- two placements
const asm = A.newAssembly('Asm');
const file = JSON.stringify(src.params);
const a = CFG.insertConfigured(asm, { name: 'Plate', part: src }, 'M10');
const b = CFG.insertConfigured(asm, { name: 'Plate', part: src }, 'M6');
ok(JSON.stringify(src.params) === file && src.configs.active === 'M6', 'the part given is not changed');
ok(a.name === 'Plate (M10)<1>' && b.name === 'Plate (M6)<1>', `names say the configuration: ${a.name}, ${b.name}`);
ok(a.part !== b.part && holeD(asm, a) === 11 && holeD(asm, b) === 6.6, 'two placements, two sizes');
ok(Math.abs(vol(asm, a) - volFor(11)) < 3 && Math.abs(vol(asm, b) - volFor(6.6)) < 3, `built volumes ${vol(asm, a).toFixed(1)} / ${vol(asm, b).toFixed(1)}`);
const c = CFG.insertConfigured(asm, { name: 'Plate', part: src }, 'M6');
ok(c.part === b.part && c.name === 'Plate (M6)<2>', 'the same configuration shares the part');
let rows = BOM.bomRows(asm, builds(asm));
ok(rows.length === 2 && rows.map((r) => `${r.name}×${r.qty}`).join() === 'Plate (M10)×1,Plate (M6)×2', 'two lines in the parts list: ' + rows.map((r) => r.name + ' ' + r.qty));

// ---- change configuration (a joint on the hole holds)
const hole = src.features.find((f) => f.type === 'hole').id;
const face = { kind: 'base', name: 'top' };
A.addJoint(asm, 'rigid', { inst: b.id, plane: face, axis: { feature: hole, index: 0 } }, { inst: a.id, plane: face, axis: { feature: hole, index: 0 } });
CFG.setConfig(asm, a.id, 'M8');
ok(a.name === 'Plate (M8)<1>' && holeD(asm, a) === 9, 'the first is M8 now: ' + a.name);
const held = A.placeAll(asm, builds(asm)).problems.filter((x) => x.joint);
ok(held.length === 0, 'its joint still holds ' + JSON.stringify(held));
CFG.setConfig(asm, c.id, 'M8');
ok(c.part === a.part && Object.keys(asm.parts).length === 2, 'changing to a size already there joins it');
CFG.setConfig(asm, c.id, 'M10');
ok(Object.keys(asm.parts).length === 3 && holeD(asm, c) === 11 && holeD(asm, a) === 9, 'one of two sharing a part changes alone');
CFG.setConfig(asm, c.id, '');
ok(holeD(asm, c) === 6.6 && c.name === 'Plate<1>', 'as saved goes back to the saved size: ' + c.name);
A.removeInstance(asm, c.id);

// ---- rows that set different parameters start from the saved part
const part2 = plate();
part2.configs.rows = [{ name: 'thin', values: { t: 3 } }, { name: 'wide', values: { d: 12 } }]; part2.configs.active = null;
const asm2 = A.newAssembly('y');
const x = CFG.insertConfigured(asm2, { name: 'Plate', part: part2 }, 'thin');
CFG.setConfig(asm2, x.id, 'wide');
const v2 = asm2.parts[x.part].part.params.vars;
ok(v2.find((v) => v.name === 't').expr === '5' && v2.find((v) => v.name === 'd').expr === '12', 'the earlier row\'s values do not stay behind');

// ---- file
const json = A.toJSON(asm);
const back = A.readAssembly(json);
ok(JSON.parse(json).version === 13 && back.instances.map((i) => i.name).join() === asm.instances.map((i) => i.name).join(), 'version 13, names kept');
ok(back.instances.every((i) => back.parts[i.part].cfg.name === asm.parts[i.part].cfg.name && holeD(back, i) === holeD(asm, i)), 'configuration and size survive save and open');
ok(A.toJSON(A.readAssembly(A.toJSON(back))) === A.toJSON(back), 'open and save again is the same file');
const old = A.newAssembly('old'); A.insertPart(old, plate());
const oldJson = A.toJSON(old);
const oldBack = A.readAssembly(oldJson);
ok(JSON.parse(oldJson).version === 2 && JSON.parse(A.toJSON(oldBack)).version === 2 && !Object.values(oldBack.parts)[0].cfg && oldBack.instances[0].name === 'Plate<1>', 'a file without configurations is unchanged (version 2)');

// ---- copy and paste keeps the configuration (also into another assembly)
const C = await import(DEV + 'clipboard.js');
const other = A.newAssembly('other');
const clip = C.readClip ? C.readClip(JSON.stringify(C.copyInstance(asm, a.id))) : C.copyInstance(asm, a.id);
const pasted = C.pasteInstance(other, clip, a.place);
ok(pasted.name === 'Plate (M8)<1>' && other.parts[pasted.part].cfg.name === 'M8' && holeD(other, pasted) === 9, 'pasted elsewhere it is still M8: ' + pasted.name);
ok(C.pasteInstance(asm, C.copyInstance(asm, a.id), a.place).part === a.part, 'pasted here it shares the part');
asm.instances.pop();

// ---- a name the part no longer has
const gone = JSON.parse(json);
const gp = Object.values(gone.parts).find((p) => p.cfg.name === 'M8');
gp.part.configs.rows = gp.part.configs.rows.filter((r) => r.name !== 'M8'); gp.part.configs.active = null;
const g = A.readAssembly(gone);
const miss = R.missingConfigs(g);
ok(miss.length === 1 && miss[0].name === 'M8' && g.parts[miss[0].pid].part.params.vars[0].expr === '6.6', 'a missing name is named and the part is built as saved');

// ---- edit part: the other configurations follow
const asm3 = A.newAssembly('z');
const m6 = CFG.insertConfigured(asm3, { name: 'Plate', part: plate() }, 'M6'), m10 = CFG.insertConfigured(asm3, { name: 'Plate', part: plate() }, 'M10');
let edit = asm3.parts[m6.part].part;
edit.features.find((f) => f.type === 'extrude').depth = 8;
edit.configs.rows[2].values.d = 12;
ok(CFG.followEdit(asm3, m6.part).dropped === null && asm3.parts[m10.part].part.features.find((f) => f.type === 'extrude').depth === 8 && holeD(asm3, m10) === 12 && holeD(asm3, m6) === 6.6, 'an edit reaches the other size, which keeps its row');
asm3.parts[m6.part].part.params.vars[0].expr = '5';
ok(CFG.followEdit(asm3, m6.part).dropped === 'M6' && !asm3.parts[m6.part].cfg && asm3.parts[m10.part].cfg.name === 'M10', 'a size typed over leaves the configuration');

// ---- paste
const params = plate().params;
const got = CF.rowsFromPaste('name\td\tt\nM12\t13.5\t\nM6\t6.4\t4\n', params);
ok(got.length === 2 && got[0].name === 'M12' && JSON.stringify(got[0].values) === '{"d":13.5}' && got[1].values.t === 4, 'tab separated rows; an empty cell keeps');
ok(CF.rowsFromPaste('name\td\t\nM4\t4.5\t\n', params)[0].values.d === 4.5, 'a trailing empty column is dropped');
ok(throws(() => CF.rowsFromPaste('name\td\tdia\twid\nM6\t1\t2\t3', params), /dia, wid/), 'every unknown column is named');
ok(throws(() => CF.rowsFromPaste('d\tt\n1\t2', params), /first row/), 'no name column is refused');
ok(throws(() => CF.rowsFromPaste('name\td\n\t4', params), /row 2/), 'a row with no name');
ok(throws(() => CF.rowsFromPaste('name\td\nA\t4\na\t5', params), /twice/), 'a name twice');
ok(throws(() => CF.rowsFromPaste('name\td\nA\t6,5', params), /6,5/), 'a decimal comma is refused as the CSV reader refuses it, not split into two cells');

// ---- the table on a drawing
const tp = plate();
const cfg = TB.readTableCfg({ cols: ['d', 'd', '__x y'], h: 99 });
ok(cfg.cols.join() === 'd' && cfg.h === 2.5, 'the table settings are cleaned');
const cell = (r) => r.cells.map((row) => row.map((c) => (typeof c === 'string' ? c : c?.s ?? c?.t ?? '')).join('|'));
let made = TB.configRecord(tp, cfg);
ok(JSON.stringify(cell(made.rec)) === JSON.stringify(['Configuration|d', '» M6|6.6', 'M8|9', 'M10|11']) && made.marked === 1, 'three rows, the shown one marked: ' + JSON.stringify(cell(made.rec)));
tp.configs.rows[1].values.d = 8.4;
ok(cell(TB.configRecord(tp, cfg).rec)[2] === 'M8|8.4', 'the table follows the row');
tp.params.vars[0].expr = '7';
ok(TB.configRecord(tp, cfg).marked === -1, 'no row is marked when the part shows none');
tp.params.vars[0].expr = '6.6';
const drawing = {};
DI.addItem(drawing, { kind: 'table', sheet: 's1', at: [20, 100], table: made.rec, cfg });
const read = {}; DI.readItems(drawing, read);
ok(read.items[0].cfg.cols.join() === 'd', 'the drawing keeps the table settings');
const drawn = DD.composeItems(read, { maps: {}, sheetId: 's1', sheetOfRef: () => 's1', sheetOfView: () => 's1', model: { part: tp }, paper: [297, 210] });
const words = drawn.texts.map((q) => q.text);
ok(words.includes('» M6') && words.includes('8.4') && drawn.strokes.some((s) => s.width === 0.6 && s.segs.length === 4), 'the sheet draws the part\'s rows, with a heavy frame on the shown one');
TB.followColumns(read.items, { vars: [{ name: 'd' }] }, { vars: [{ name: 'dia' }] });
ok(read.items[0].cfg.cols.join() === 'dia', 'a renamed parameter keeps its column');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
