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
  // connectors declared in the script (MW.1030)
  {
    const head = (m) => '-- input width = 900 in 600..1500\n-- input depth = 300 in 200..600\n' + m + '\nbox(0,0,0,width,depth,100)\n';
    const L1 = '-- connector supply pipe chw_supply at (0, depth / 2, 150) toward -x size 20 in "Supply"', L2 = '-- connector ret pipe chw_return at (0, depth / 2 + 50, 150) toward -x size 20 out';
    const rc = FM.readFamily(recipe(head(L1 + '\n' + L2)));
    ok(rc.ok && rc.family.connectors.length === 2 && rc.family.connectors[0].name === 'Supply' && rc.family.connectors[0].flow === 'in' && rc.family.connectors[1].flow === 'out' && rc.family.connectors[0].dir === '-x', 'a script family declares two connectors (in by default, a name, out)', JSON.stringify(rc.errors));
    const rp = FM.readFamily({ ...recipe(''), script: { lang: 'python', text: head(L1.replace('--', '#') + '\n' + L2.replace('--', '#')).replace(/^box\(.*$/m, 'box(0,0,0,width,depth,100)') } });
    ok(rp.ok && rp.family.connectors.length === 2 && rp.family.connectors[1].system === 'chw_return', 'the same two lines after # (Python)', JSON.stringify(rp.errors));
    const built = { solids: [{ id: 's1', op: 'box', x0: '0', y0: '0', z0: '0', x1: '900', y1: '300', z1: '100' }], booleans: [] };
    const rb = FM.readFamily({ format: 'cadcraft-family', version: 1, key: 'fam-shelftest', name: 'Shelf', kind: 'furniture', host: 'none', params: [], solids: built.solids });
    ok(rb.ok, 'built stand-in reads', JSON.stringify(rb.errors));
    if (rb.ok) {
      S.rememberBuild(S.stampOf(rc.family.script.text, FM.sizeValues(rc.family, {})), { solids: rb.family.solids, booleans: [] });
      S.rememberBuild(S.stampOf(rc.family.script.text, FM.sizeValues(rc.family, { depth: 500 })), { solids: rb.family.solids, booleans: [] });
      const e1 = FM.evaluateFamily(rc.family, {}), e2 = FM.evaluateFamily(rc.family, { depth: 500 });
      ok(e1.ok && e1.connectors[0].p.join() === '0,150,150' && e1.connectors[0].size === 20 && e1.connectors[0].dir.join() === '-1,0,0' && e1.connectors[1].p.join() === '0,200,150', 'evaluated at the defaults: place, size, direction', JSON.stringify(e1.connectors));
      ok(e2.ok && e2.connectors[0].p[1] === 250 && e2.connectors[1].p[1] === 300, 'evaluated at depth 500 the connectors moved');
    }
    const refused = (m, why, line = 3) => { const r = FM.readFamily(recipe(head(m))); ok(!r.ok && r.errors[0].key === 'fam.err.script.declare' && r.errors[0].fill.line === line, 'refused with its line: ' + why, JSON.stringify(r.errors)); };
    refused('-- connector a wire s at (0,0,0) toward -x size 20', 'unknown kind wire');
    refused('-- connector a pipe s at (0,0,0) toward up size 20', 'toward up');
    refused('-- connector a pipe s at (0,nope,0) toward -x size 20', 'a place naming a missing input');
    refused('-- connector a pipe s at (0,0,0) toward -x size height', 'a size naming a missing input');
    refused('-- connector A pipe s at (0,0,0) toward -x size 20', 'an id out of the rule');
    refused('-- connector a pipe s at (0,0,0) toward -x size 20\n-- connector a duct s at (0,0,0) toward +x size 20', 'a repeated id', 4);
    const many = Array.from({ length: 25 }, (_, i) => '-- connector c' + i + ' pipe s at (0,0,0) toward +z size 20').join('\n');
    const rm = FM.readFamily(recipe(head(many)));
    ok(!rm.ok && rm.errors[0].fill.line === 3 + 24, 'a 25th connector is refused with its line', JSON.stringify(rm.errors));
    const rh = FM.readFamily({ ...recipe(head(L1)), host: 'wall' });
    ok(!rh.ok, 'a wall-hosted script family is still refused');
  }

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
  // sealed builds (MW.1030): the same solids every time, in both languages
  R.setRunner(lua);
  {
    const lf = FM.readFamily(recipe('-- input depth = 300 in 200..600\nbox(0, 0, 0, 600 + math.random(1, 300), depth, 100)\n')).family;
    const a = await R.ensureBuilt(lf, {}), b = await R.ensureBuilt(lf, { depth: 301 }), c = await R.ensureBuilt(lf, {});
    ok(a.ok && b.ok && JSON.stringify(a.built) === JSON.stringify(c.built) && a.built.solids[0].x1 === b.built.solids[0].x1, 'sealed Lua: math.random in a family gives the same width at every build', JSON.stringify(a.built?.solids?.[0]) + JSON.stringify(b.built?.solids?.[0]));
    ok(a.ok && String(a.built.solids[0].x1) === '853', 'the width the test fixes: ' + a.built?.solids?.[0]?.x1);
    const t = await R.ensureBuilt(FM.readFamily(recipe('local n = os.time()\nbox(0, 0, 0, 100, 100, 100)\n')).family, {});
    ok(!t.ok && t.error.key === 'fam.err.script.line' && t.error.fill.line === 1 && /os\.time is not available here/.test(t.error.fill.why), 'sealed Lua: os.time stops the build with its line', JSON.stringify(t));
  }
  if (jspiAvailable() && fs.existsSync(W + 'python.wasm')) {
    const p1 = FM.readFamily({ ...recipe(''), script: { lang: 'python', text: 'import random, time\nw = 600 + random.randint(1, 300)\nbox(0, 0, 0, w + (time.time() - 946684800), 100, 100)\n' } }).family;
    const a = await R.ensureBuilt(p1, {});
        const q = FM.readFamily({ ...recipe(''), script: { lang: 'python', text: 'import random, time\nw = 600 + random.randint(1, 300)\nbox(0, 0, 0, w + (time.time() - 946684800), 100, 100)\n# again\n' } }).family;
    const b = await R.ensureBuilt(q, {});
    ok(a.ok && b.ok && a.built.solids[0].x1 === b.built.solids[0].x1 && !String(a.built.solids[0].x1).includes('.'), 'sealed Python: random and time repeat; time.time() is the fixed instant', JSON.stringify(a.built?.solids?.[0]) + JSON.stringify(b.built?.solids?.[0]));
  }
  R.setRunner(null);
}
