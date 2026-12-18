/* SPDX-License-Identifier: Apache-2.0 */
/**
 * families-script.mjs — `families-test.mjs`'s "script" section (MW.968): families built by a Lua script, on the real Lua engine
 * (lib/pyhost/lua-runner.js): declarations, builds, sizes per element, save and reopen without the runner, an endless loop.
 */
import path from 'node:path';
import fs from 'node:fs';

export async function scriptSection({ APP, ROOT, ok, building, editorFor }) {
  const FM = await import(path.join(APP, 'family-model.js'));
  const FO = await import(path.join(APP, 'family-ops.js'));
  const FE = await import(path.join(APP, 'family-edit.js'));
  const S = await import(path.join(APP, 'family-script.js'));
  const R = await import(path.join(APP, 'family-script-run.js'));
  const { runLua } = await import(path.join(ROOT, 'lib/pyhost/lua-runner.js'));
  const V = path.join(ROOT, 'public_html/assets/vendor/wasmoon/current/');
  console.log('== families from a script');
  if (process.env.MW968_IFC) {   // a file saved by the browser test: reopened here with no runner
    const C = await editorFor(new Uint8Array(fs.readFileSync(process.env.MW968_IFC)));
    const g = [...FM.familyIndex(C.w()).groups.values()].find((x) => x.fam?.script), els = FO.readFamilyElements(C.w());
    ok(!!g && els.length === 2 && els.map((e) => e.values.shelves).sort().join() === '3,5' && els.every((e) => FM.evaluateFamily(g.fam, e.values).ok), 'the browser-saved file: the script family, both shelves with their values, each size still draws', JSON.stringify(els.map((e) => e.values)));
  }
  if (!fs.existsSync(V + 'index.js')) { console.log('  --   no Lua engine: skipped'); return; }
  const { runScript, jspiAvailable } = await import(path.join(ROOT, 'lib/pyhost/runner.js'));
  const W = path.join(ROOT, 'public_html/assets/vendor/cpython-wasi/current/');
  const lua = async (job) => {
    let out = '';
    if (job.lang === 'python') {
      const res = await runScript({ ...job, app: 'BimCraft', tools: [] }, { runtime: { wasm: W + 'python.wasm', stdlib: W + 'python-stdlib.zip' }, out: (s, t) => { if (s === 'out') out += t; }, call: async () => { throw new Error('no tools'); } });
      return { ...res, out };
    }
    const res = await runLua({ ...job, app: 'BimCraft', tools: [] }, { runtime: { luaJs: V + 'index.js', luaWasm: V + 'glue.wasm' }, out: (s, t) => { if (s === 'out') out += t; }, call: async () => { throw new Error('no tools'); } });
    return { ...res, out };
  };
  const recipe = (text) => ({ format: 'cadcraft-family', version: 1, key: 'fam-shelftest', name: 'Shelf', kind: 'furniture', host: 'none', ifc: { class: 'IfcFurniture' }, script: { lang: 'lua', text } });

  const read = FM.readFamily(recipe(S.STARTER_SCRIPT));
  ok(read.ok && read.family.params.map((p) => p.key).join() === 'width,depth,shelves' && read.family.hotspots[0].drives === 'width', 'the declarations give three parameters and a width handle, without running', JSON.stringify(read.errors));
  const bad = FM.readFamily(recipe('-- input width = nine\nbox(0,0,0,1,1,1)'));
  ok(!bad.ok && bad.errors[0].key === 'fam.err.script.declare' && bad.errors[0].fill.line === 1, 'a declaration that cannot be read names its line');

  R.setRunner(null);
  const none = await R.ensureBuilt(read.family, { width: 901 });
  ok(!none.ok && none.error.key === 'fam.err.script.noaddon', 'without the add-on the script does not run and says why');
  R.setRunner(lua);
  const fam = read.family;
  const b3 = await R.ensureBuilt(fam, {});
  ok(b3.ok && b3.built.solids.length === 7, 'the shelf builds: two sides, top, bottom, three shelves', JSON.stringify(b3));
  const err = await R.ensureBuilt({ ...fam, script: { lang: 'lua', text: fam.script.text + '\nnope()\n' } }, {});
  const at = fam.script.text.split('\n').length + 1;
  ok(!err.ok && err.error.key === 'fam.err.script.line' && err.error.fill.line === at, 'a runtime error names the script\'s own line', JSON.stringify(err) + ' want ' + at);
  const loop = await R.ensureBuilt({ ...fam, script: { lang: 'lua', text: fam.script.text + '\nwhile true do end\n' } }, {});
  ok(!loop.ok && loop.error.key === 'fam.err.script.stopped', 'an endless loop is stopped', JSON.stringify(loop));

  const B = await building(), { ed, levels } = B, L1 = levels[0].guid;
  ed.modelChange(FO.importFamily(recipe(S.STARTER_SCRIPT), { key: 'fam-shelftest' }));
  ed.modelChange(FO.placeFamily({ storey: L1, family: 'fam-shelftest', x: 0, y: 0 }));
  ed.modelChange(FO.placeFamily({ storey: L1, family: 'fam-shelftest', x: 3000, y: 0 }));
  const els = () => FO.readFamilyElements(B.w());
  const [a, b] = els();
  await R.ensureBuilt(fam, { ...a.values, shelves: 5 });
  ed.modelChange(FO.resizeFamilyElements([a.guid], { ...a.values, shelves: 5 }));
  let now = els();
  ok(now.find((e) => e.guid === a.guid).values.shelves === 5 && now.find((e) => e.guid === b.guid).values.shelves === 3 && now.find((e) => e.guid === a.guid).typeId !== now.find((e) => e.guid === b.guid).typeId, 'shelves 3 → 5 on one element: only it changes size');
  const drag = FE.dragHotspot(fam, a.values, 'h1', [1200, 0, 900]);
  ok(drag.ok && Math.abs(drag.values.width - 1200) < 0.01, 'the width handle drags the width', JSON.stringify(drag));
  const far = FE.dragHotspot(fam, a.values, 'h1', [9000, 0, 900]);
  ok(far.ok && far.values.width === 1500, 'held inside the declared range');
  await R.ensureBuilt(fam, drag.values);
  ed.modelChange(FO.resizeFamilyElements([b.guid], drag.values));
  ok(els().find((e) => e.guid === b.guid).values.width === 1200, 'the dragged element takes the new width');
  ed.undo();
  ok(els().find((e) => e.guid === b.guid).values.width === 900, 'one undo restores it');

  // save, reopen with no runner: the family, its builds and both elements are back
  const bytes = ed.save();
  R.setRunner(null);
  const C = await editorFor(bytes);
  const g = FM.familyIndex(C.w()).groups.get('fam-shelftest');
  ok(g?.fam?.script?.text === S.STARTER_SCRIPT && Object.keys(g.fam.script.builds || {}).length >= 2, 'reopened: the script and what it built are in the file', JSON.stringify(g?.errors));
  const back = FO.readFamilyElements(C.w());
  ok(back.length === 2 && back.some((e) => e.values.shelves === 5), 'reopened: both elements with their values');
  const again = back.find((e) => e.values.shelves === 5);
  const ev = FM.evaluateFamily(g.fam, again.values);
  ok(ev.ok && ev.solids.size === 9, 'reopened without the add-on: a built size still evaluates (nine solids)');
  ok(FM.evaluateFamily(g.fam, { ...again.values, shelves: 7 }).error?.key === 'fam.err.script.notbuilt', 'a size never built says so');
  R.setRunner(lua);
  await R.ensureBuilt(g.fam, { ...again.values, shelves: 7 });
  C.ed.modelChange(FO.resizeFamilyElements([again.guid], { ...again.values, shelves: 7 }));
  ok(FO.readFamilyElements(C.w()).some((e) => e.values.shelves === 7), 'still editable after reopening');
  // choices, materials, and the same tools in Python
  const pick = recipe('-- input style = "open" of open, closed\n-- input finish = "" material\nmaterial(finish)\nbox(0,0,0,100,100,100)\nif style == "closed" then box(0,0,100,100,100,120) end\n');
  const pf = FM.readFamily(pick);
  ok(pf.ok && pf.family.params[0].choices.join() === 'open,closed' && pf.family.params[1].kind === 'material', 'a choice input and a material input', JSON.stringify(pf.errors));
  R.setRunner(lua);
  const o = await R.ensureBuilt(pf.family, {}), c = await R.ensureBuilt(pf.family, { style: 'closed', finish: 'mat-oak' });
  ok(o.ok && o.built.solids.length === 1 && c.ok && c.built.solids.length === 2 && c.built.solids[0].material === 'mat-oak', 'the choice changes the shape, the material reaches the solids', JSON.stringify([o, c]).slice(0, 300));
  ok(FM.sizeValues(pf.family, { style: 'nonsense' }).style === 'open', 'a value outside the choices falls back to the default');
  if (!jspiAvailable() || !fs.existsSync(W + 'python.wasm')) console.log('  --   Python: needs node --experimental-wasm-jspi: skipped');
  else {
    const py = (text) => FM.readFamily({ ...recipe(text), script: { lang: 'python', text } }).family;
    const shelf = py(S.STARTER_SCRIPT_PY);
    const r = await R.ensureBuilt(shelf, { width: 1000, shelves: 4 });
    ok(r.ok && r.built.solids.length === 8, 'the Python shelf builds: eight solids with four shelves', JSON.stringify(r).slice(0, 300));
    const bad = await R.ensureBuilt(py(S.STARTER_SCRIPT_PY + 'nope()\n'), {});
    const want = S.STARTER_SCRIPT_PY.split('\n').length;
    ok(!bad.ok && bad.error.key === 'fam.err.script.line' && bad.error.fill.line === want, 'a Python error names the script\'s own line', JSON.stringify(bad) + ' want ' + want);
    const spin = await R.ensureBuilt(py(S.STARTER_SCRIPT_PY + 'while True:\n    pass\n'), {});
    ok(!spin.ok && spin.error.key === 'fam.err.script.stopped', 'an endless Python loop is stopped', JSON.stringify(spin));
  }
  R.setRunner(null);
}
