/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --bimfx` (2026-12-09 FX clean-up, lane bim-fx): FX.891 (the assistant's duct and pipe sizing tools) and FX.894 (supports).
 *   891a a size the fittings cannot hold is refused in words: the run and both sizes, never the key mep.err.short.at
 *   891b the proposals of ducts_check / pipes_check name the run `run` and go straight back into runs_sizes_set; `guid` still read
 *   891c a proposal keeps a shape no flatter than 4:1, and every proposal carries its check (velocity, friction, aspect)
 */
import path from 'node:path';
import fs from 'node:fs';

export async function bimFxMode({ APP, ROOT, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail ? ' (' + detail + ')' : '')); };
  const M = await import(path.join(APP, 'mep-model.js'));
  const C = await import(path.join(APP, 'mep-calc.js'));
  const I18N = await import(path.join(APP, 'i18n.js'));
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
  const AG = await import(path.join(APP, 'mep-agents.js'));
  const CT = await import(path.join(ROOT, 'tools/mcp/contract.mjs'));
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const N = await import(path.join(APP, 'new-model.js'));
  const E = await import(path.join(APP, 'mep/equipment.js'));

  const eng = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng.load(b))(new TextEncoder().encode(N.newBuilding({ name: 'FX891', levels: N.stackLevels(1, 6000, () => 'Level 1'), fileName: 'f.ifc', now: new Date('2026-12-09T12:00:00Z') })));
  const ed = new IfcEditor(WebIFC, eng);
  const lv = OPS.snapshotModel(ed).levels[0].guid;
  const w = () => new ModelWriter(WebIFC, ed.api, ed.mid);
  const go = (op, label) => ed.modelChange(op, { label });
  const env = { ed: () => ed, apply: async (label, op) => ed.modelChange(op, { label: 'Assistant: ' + label }) };
  const tools = AG.mepTools(env), T = Object.fromEntries(tools.map((x) => [x.name, x]));
  const fail = async (f) => { try { await f(); } catch (e) { return e; } return null; };

  console.log('== 891a a refused size names the run and both sizes');
  // a 200 wide duct with two elbows 500 apart: fine at 200, refused at 600 (the elbows of a 600 wide duct need more than 500 between them)
  go(M.placeRun({ storey: lv, kind: 'duct', system: 'supply', shape: 'rect', w: 200, h: 200, points: [[0, 0, 3000], [2000, 0, 3000], [2000, 500, 3000], [4000, 500, 3000]] }), 'bendy');
  const bendy = M.readRuns(w()).find((r) => r.kind === 'duct');
  ok(!!bendy && bendy.w === 200, 'the run is drawn (200 x 200 mm)');
  let err = await fail(() => T.runs_sizes_set.run({ changes: [{ run: bendy.guid, w: 600, h: 200 }] }));
  ok(err && err.code === 'invalid_argument', 'runs_sizes_set refuses 600 x 200', err && err.code);
  ok(err && !/mep\.err\./.test(err.message) && /200 x 200 mm/.test(err.message) && /600 x 200 mm/.test(err.message) && err.message.includes(bendy.guid) && /supply duct/.test(err.message) && /too short/.test(err.message), 'the words name the run (system, kind, id) and both sizes', err && err.message);
  ok(err && /Nothing was changed/.test(err.message) && err.next.length >= 1, 'it says nothing was changed and what to try', err && err.message);
  ok(M.readRuns(w()).find((r) => r.guid === bendy.guid).w === 200, 'and the run still has its old size');

  console.log('== 891b proposals use the name run; guid is still read');
  const ahu = go(E.placeEquipment({ storey: lv, kind: 'ahu', values: {}, x: -3000, y: 0, z: 0, rot: 0, tag: 'AHU-1', name: 'AHU' }), 'ahu');
  void ahu;
  const P = E.portsAt(E.readEquipment(w()).find((e) => e.kind === 'ahu')).find((p) => p.name === 'supply')?.at;
  const at = (x, y, z) => [x, y, z];
  // a narrow duct (h 100) that must carry a lot: the check proposes a bigger width
  go(M.placeRun({ storey: lv, kind: 'duct', system: 'supply', shape: 'rect', w: 200, h: 100, points: [[0, 6000, 3000], [8000, 6000, 3000]] }), 'narrow');
  const dk = T.ducts_check.run({ system: 'supply', source: at(0, 6000, 3000), terminals: [{ key: 'x', p: at(8000, 6000, 3000), lps: 500 }] });
  const prop = dk.proposals.find((p) => p.run === M.readRuns(w()).find((r) => r.h === 100)?.guid);
  ok(dk.proposals.length >= 1 && dk.proposals.every((p) => typeof p.run === 'string' && p.guid === undefined), 'ducts_check proposals name the run as run, not guid', JSON.stringify(dk.proposals));
  ok(!!prop && prop.w >= 100 && prop.h >= 100, 'a proposal for the narrow duct: ' + (prop ? prop.w + ' x ' + prop.h : 'none'), JSON.stringify(dk.proposals));
  console.log('== 891c shape and the check in the same pass');
  const asp = (p) => Math.max(p.w, p.h) / Math.min(p.w, p.h);
  ok(dk.proposals.every((p) => asp(p) <= 4 + 1e-9), 'every proposed size is no flatter than 4:1 (' + dk.proposals.map((p) => p.w + 'x' + p.h).join(', ') + ')');
  // the same flow with the old way (the fixed side kept) would have been flatter than 4:1
  const old = (await import(path.join(APP, 'mep-model.js'))).ductForFlow({ q: 500, rate: 0.8, shape: 'rect', h: 100, u: 'mm' });
  ok(old && old.w / old.h > 4, 'for this flow the old rule (keep the 100 mm side) gave ' + Math.round(old.w) + ' x 100, flatter than 4:1', JSON.stringify(old));
  ok(dk.proposals.every((p) => p.check && p.check.ok === true && p.check.velocityMs > 0 && p.check.aspect <= 4), 'each proposal carries its check (velocity, friction, aspect) and passes it', JSON.stringify(dk.proposals[0]));
  const sz = await T.runs_sizes_set.run({ changes: dk.proposals });
  ok(sz.changed === dk.proposals.length, 'the proposals go straight back into runs_sizes_set as they are (' + sz.changed + ' runs)');
  const after = M.readRuns(w()).find((r) => r.guid === prop.run);
  ok(after.w === prop.w && after.h === prop.h, 'the run has the proposed size now', after.w + 'x' + after.h);
  ed.undo();
  const sz2 = await T.runs_sizes_set.run({ changes: [{ guid: prop.run, w: prop.w, h: prop.h }] });
  ok(sz2.changed === 1, 'the old name guid is still accepted');
  ed.undo();
  err = await fail(() => T.runs_sizes_set.run({ changes: [{ w: 300 }] }));
  ok(err && err.code === 'invalid_argument' && /run/.test(err.message), 'a change with neither run nor guid is refused in words', err && err.message);
  // pipes: proposals named run, with a check
  go(M.placeRun({ storey: lv, ...M.runDefaults('pipe', 'cw', '1/2'), points: [[0, 9000, 2400], [10000, 9000, 2400]] }), 'cw');
  const pk = T.pipes_check.run({ system: 'cw', source: at(0, 9000, 2400), extraLoads: [{ key: 'a', fu: 40, p: at(10000, 9000, 2400) }] });
  ok(pk.proposals.length >= 1 && pk.proposals.every((p) => typeof p.run === 'string' && p.guid === undefined && p.check && p.check.ok === true && p.check.velocityMs > 0), 'pipes_check proposals: run, size and a passing check in the same pass', JSON.stringify(pk.proposals));
  const mixed = await T.runs_sizes_set.run({ changes: [...pk.proposals, ...dk.proposals] });
  ok(mixed.changed === pk.proposals.length + dk.proposals.length, 'pipe and duct proposals go back together in one call, one undo step');
  const checks = tools.map((x) => [x.name, CT.checkTool(x, { app: 'bimcraft' })]);
  ok(checks.every(([, r]) => !r.errors.length && !r.warnings.length), 'the contract checker still finds no error or warning in the tools', checks.filter(([, r]) => r.errors.length || r.warnings.length).map(([n, r]) => n + ': ' + r.errors.concat(r.warnings).join('; ')).join(' | '));

  console.log('== 894iii design values in the model file: written, saved, reopened, cleaned');
  {
    const DS = await import(path.join(APP, 'addons/plant/lib/design-store.js'));
    const sup = { Sh: 150, fraction: 0.4, defl: 3, contents: 1000, insulation: 5, over: { pvc: { E: 3100 } } };
    go(OPS.op((ww) => { DS.writeDesign(ww, { sup, hg: { fy: 235, kgm: { r1: 12 } }, parts: { arr: 'trapeze', channel: { h: 41 } } }); return { id: null, ids: [] }; }), 'design');
    ok(JSON.stringify(DS.readDesign(w()).sup) === JSON.stringify(sup), 'the supports\' values read back from the open model');
    const bytes = ed.save();
    const eng2 = await quiet(IfcModel.create)(WebIFC, null);
    await quiet((b) => eng2.load(b))(bytes);
    const ed2 = new IfcEditor(WebIFC, eng2);
    const w2 = new ModelWriter(WebIFC, ed2.api, ed2.mid), back = DS.readDesign(w2);
    ok(back.sup && back.sup.Sh === 150 && back.sup.over.pvc.E === 3100 && back.hg.fy === 235 && back.hg.kgm.r1 === 12 && back.parts.channel.h === 41, 'reopened after Save: all three kinds are still there', JSON.stringify(back));
    // a file with nonsense in it: the cleaner drops it and the values of the other kinds survive
    const projectId = [...ed.api.GetLineIDsWithType(ed.mid, WebIFC.IFCPROJECT)][0] ?? ed.api.GetLineIDsWithType(ed.mid, WebIFC.IFCPROJECT).get(0);
    go(OPS.op((ww) => { ww.upsertPset(projectId, DS.PSET, [['Supports', 'IFCTEXT', '[1,2,3]'], ['Hangers', 'IFCTEXT', 'not json']]); return { id: null, ids: [] }; }), 'bad');
    const bad = DS.readDesign(w());
    ok(bad.sup === undefined && bad.hg === undefined && bad.parts && bad.parts.arr === 'trapeze', 'text that is not an object, or does not parse, is dropped on load; the rest is kept', JSON.stringify(bad));
    ed.undo(); ed.undo();
    ok(DS.readDesign(w()).sup === undefined, 'each write is one undo step (undo removes it)', JSON.stringify(DS.readDesign(w())));
  }

  return fin();
  function fin() { console.log('\n' + good + ' passed, ' + bad + ' failed'); return bad ? 1 : 0; }
}
