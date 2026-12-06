#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// The exporter (archicad_bundle.py) against a stand-in JSON API (fake_archicad.py), then BimCraft's reader on its bundle.
//   node tools/archicad-bundle/test/test-exporter.mjs
// Needs python3 (standard library only). The stand-in's answers are our reading of Graphisoft's reference, not a real
// Archicad: a --probe run on a machine with Archicad is the real check.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '../../..');
const HOME = path.resolve(ROOT, '..');
const APP = path.join(ROOT, 'public_html/assets/apps/bimcraft/dev');
(await import(pathToFileURL(path.join(APP, 'i18n.js')).href)).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const B = await import(pathToFileURL(path.join(APP, 'bundle-open.js')).href);

let pass = 0, fail = 0;
const ok = (c, what, extra) => { if (c) pass++; else { fail++; console.log('  FAIL', what, extra ?? ''); } };
const ifc = fs.existsSync(path.join(HOME, 'testfiles/samples/AC20-FZK-Haus.ifc')) ? path.join(HOME, 'testfiles/samples/AC20-FZK-Haus.ifc') : path.join(ROOT, 'fixtures/showcase/bimcraft-house.ifc');
const pdf = path.join(ROOT, 'fixtures/pdf/kitchen-plan-sheet.pdf'), dwg = path.join(ROOT, 'fixtures/dwg/kitchen-equipment.dwg');
const py = path.join(ROOT, 'tools/archicad-bundle/archicad_bundle.py');

async function withFake(port, extra, fn) {
  const srv = spawn('python3', ['-I', path.join(here, 'fake_archicad.py'), '--port', String(port), '--ifc', ifc, '--pdf', pdf, '--dwg', dwg, ...extra], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((res, rej) => { srv.stdout.once('data', res); srv.once('exit', (c) => rej(new Error('fake exited ' + c))); });
  try { return await fn(); } finally { srv.kill(); }
}
const run = (args) => spawnSync('python3', ['-I', py, ...args], { encoding: 'utf8' });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-bundle-test-'));

try {
  console.log('== syntax: Python 3.8 grammar');
  const c = spawnSync('python3', ['-I', '-c', `import ast,sys; ast.parse(open(sys.argv[1]).read(), feature_version=(3,8)); print('ok')`, py], { encoding: 'utf8' });
  ok(c.stdout.trim() === 'ok', 'archicad_bundle.py parses as Python 3.8', c.stderr);
  const imports = fs.readFileSync(py, 'utf8').match(/^(?:import|from) (\S+)/gm).map((s) => s.split(/\s+/)[1].split('.')[0]);
  ok(imports.every((m) => ['argparse', 'datetime', 'json', 'os', 'shutil', 'sys', 'tempfile', 'time', 'urllib', 'zipfile'].includes(m)), 'standard library only', imports);
  const src = fs.readFileSync(py, 'utf8');
  ok(!/\.pln['"]\)?\s*,\s*['"]rb/.test(src) && !/open\([^)]*\.(pln|tpl|pla)/.test(src), 'never opens a .pln/.tpl itself');

  console.log('== a current Archicad (stand-in)');
  await withFake(19731, [], async () => {
    const p = run(['--probe', '--port', '19731', '--out', tmp]);
    ok(p.status === 0, '--probe ran', p.stderr);
    const probe = JSON.parse(fs.readFileSync(path.join(tmp, 'probe.json'), 'utf8'));
    ok(probe.format === 'cadcraft-archicad-probe' && probe.results['API.GetProductInfo']?.ok, 'probe lists answers');
    ok(probe.results['API.GetLayerCombinationAttributes']?.ok && probe.results['API.GetDetailsOfNavigatorItems']?.ok && probe.results['Tapir.GetStories']?.ok, 'probe asked the newer commands');
    const r = run(['--port', '19731', '--out', tmp, '--translator', 'IFC4 Reference View']);
    ok(r.status === 0, 'bundle written', r.stderr);
    const zipPath = path.join(tmp, 'FZK-Haus.ccbundle.zip');
    ok(fs.existsSync(zipPath), 'named after the project');
    ok(spawnSync('unzip', ['-tq', zipPath]).status === 0, 'unzip -t clean');
    const ob = await B.openBundle(new Blob([fs.readFileSync(zipPath)]));
    const m = ob.manifest;
    ok(ob.notes.length === 0, 'manifest passes the reader with no notes', ob.notes);
    ok(ob.missing.length === 0, 'every named file is in the zip', ob.missing);
    ok(m.model.file === 'model/FZK-Haus.ifc' && m.model.translator === 'IFC4 Reference View', 'model + translator', m.model);
    ok(m.generator.host.program === 'Archicad' && m.generator.host.version === '27', 'host version');
    ok(m.project.name === 'FZK-Haus' && m.project.file === 'FZK-Haus.pln', 'project from Tapir');
    ok(m.stories.length === 2 && m.stories[1].elevation === 2.7, 'stories');
    const eg = m.views.find((v) => v.name === '00 Erdgeschoss');
    ok(eg && eg.kind === 'plan' && eg.story === 0 && eg.scale === 100 && eg.layer_combination === 'Entwurf ohne Umgebung' && eg.path.join('/') === 'Grundrisse', 'plan view with its settings', eg);
    ok(m.views.find((v) => v.name === 'S-01 Schnitt A')?.kind === 'section' && m.views.find((v) => v.name === '3D Gesamt')?.kind === '3d', 'section and 3D kinds');
    ok(m.views.length === 4, 'folders are not views', m.views.map((v) => v.name));
    const a101 = m.layouts.find((l) => l.number === 'A-101');
    ok(a101 && a101.pdf === 'layouts/A-101.pdf' && a101.dwg === 'layouts/A-101.dwg' && a101.drawings[0].view === eg.id, 'layout with PDF, DWG and its placed view', a101);
    ok(m.layouts.find((l) => l.number === 'A-102')?.dwg === undefined, 'a layout without DWG has none');
    ok(m.masters[0]?.name === 'A3 quer', 'master layout');
    ok(m.notes.some((n) => /did not match a layout/.test(n) && /unmatched sheet/.test(n)), 'unmatched published file noted', m.notes);
    ok(m.standards.layers.length === 7 && m.standards.layer_combinations[1].layers['Grundstück & Umgebung'].hidden === true, 'layers and combinations by name');
    ok(m.standards.pen_sets[0].pens[1].color === '#ff0000' && m.standards.composites[0].skins[0].material === 'Ziegel', 'pens and composites');
    ok(m.properties.groups.length === 2 && m.properties.definitions[0].type === 'enum' && m.properties.definitions[0].values.join() === 'F30,F90', 'property definitions in detail');
    ok(m.classifications[0].items[0].children[0].code === 'Wall.Partition', 'classification tree');
    const probeIn = JSON.parse(await ob.index.text('probe.json'));
    ok(probeIn.calls.length > 10 && probeIn.calls.every((x) => 'ok' in x), 'the call log rides along');
    const bad = run(['--port', '19731', '--out', tmp, '--publisher-set', 'Nope']);
    ok(bad.status !== 0 && /No IFC file was published/.test(bad.stderr + bad.stdout), 'a missing publisher set stops with a clear message', bad.stderr);
  });

  console.log('== files that land after Archicad has answered, and a set with its own folder');
  fs.rmSync(path.join(tmp, 'Old.ccbundle.zip'), { force: true });
  await withFake(19733, ['--late', '2'], async () => {
    const r = run(['--port', '19733', '--out', tmp, '--name', 'Late']);
    ok(r.status === 0 && fs.existsSync(path.join(tmp, 'Late.ccbundle.zip')), 'files written 2 s after the answer are still packed', r.stderr);
  });
  const own = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-own-'));
  await withFake(19734, ['--own', own], async () => {
    const no = run(['--port', '19734', '--out', tmp, '--name', 'Own0', '--wait', '1']);
    ok(no.status !== 0 && /No IFC file was published/.test(no.stderr) && /--publish-dir/.test(no.stderr) && /Archicad answered/.test(no.stderr), 'a set that ignores our folder: stops, names --publish-dir and what Archicad answered', no.stderr);
    const yes = run(['--port', '19734', '--out', tmp, '--name', 'Own1', '--wait', '1', '--publish-dir', own]);
    ok(yes.status === 0 && fs.existsSync(path.join(tmp, 'Own1.ccbundle.zip')), 'with --publish-dir the files the set writes to its own folder are packed', yes.stderr);
  });
  fs.rmSync(own, { recursive: true, force: true });

  console.log('== --files: folders, patterns, and a missing path (bim-project-bundle#1)');
  const exp = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-exp-'));
  fs.copyFileSync(ifc, path.join(exp, 'house.ifc')); fs.copyFileSync(pdf, path.join(exp, 'kitchen-plan-sheet.pdf')); fs.copyFileSync(dwg, path.join(exp, 'kitchen-equipment.dwg'));
  await withFake(19735, ['--nopublish'], async () => {
    const np = run(['--port', '19735', '--out', tmp, '--name', 'NoPub']);
    ok(np.status !== 0 && /does not offer the publish command/.test(np.stderr) && /--no-publish/.test(np.stderr) && /27/.test(np.stderr), 'no publish command: says so, with the Archicad version and the by-hand steps', np.stderr);
    const dir = run(['--port', '19735', '--out', tmp, '--name', 'ByDir', '--no-publish', '--files', exp]);
    ok(dir.status === 0 && fs.existsSync(path.join(tmp, 'ByDir.ccbundle.zip')), '--files <folder> packs the IFC, PDFs and DWGs in it', dir.stderr);
    const pat = run(['--port', '19735', '--out', tmp, '--name', 'ByPat', '--no-publish', '--files', exp, '*.ifc', exp, '*.pdf']);
    ok(pat.status === 0 && fs.existsSync(path.join(tmp, 'ByPat.ccbundle.zip')), '--files <folder> "*.ifc" <folder> "*.pdf" (the unexpanded pattern after its folder) works', pat.stderr);
    const gone = run(['--port', '19735', '--out', tmp, '--name', 'Gone', '--no-publish', '--files', path.join(exp, 'nope.ifc')]);
    ok(gone.status !== 0 && /cannot use: .*nope\.ifc/.test(gone.stderr) && !/Traceback/.test(gone.stderr), 'a path that does not exist is named, with no traceback', gone.stderr);
  });
  fs.rmSync(exp, { recursive: true, force: true });

  console.log('== an older Archicad (stand-in: fewer commands, no Tapir)');
  fs.rmSync(path.join(tmp, 'FZK-Haus.ccbundle.zip'), { force: true });
  await withFake(19732, ['--old'], async () => {
    const r = run(['--port', '19732', '--out', tmp, '--name', 'Old']);
    ok(r.status === 0, 'bundle written without the newer commands', r.stderr);
    const ob = await B.openBundle(new Blob([fs.readFileSync(path.join(tmp, 'Old.ccbundle.zip'))]));
    const m = ob.manifest;
    ok(ob.notes.length === 0, 'still reads clean', ob.notes);
    const notes = m.notes.join('\n');
    for (const w of ['View settings', 'Attributes: LayerCombination', 'Property definitions in detail', 'Stories (Tapir GetStories)', 'Project name'])
      ok(notes.includes(w), 'noted: ' + w, notes);
    ok(m.views.length === 4 && m.views.every((v) => v.scale === undefined && v.layer_combination === undefined), 'views keep names and kinds only');
    ok(m.properties.definitions.length === 1 && m.properties.definitions[0].name === 'Feuerwiderstand', 'property names from GetAllPropertyNames');
    ok(!m.standards.layer_combinations?.length, 'no layer combinations invented');
  });
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
