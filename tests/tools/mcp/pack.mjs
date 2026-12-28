#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * pack.mjs — build the npm package @getcadcraft/mcp in a folder (docs/AGENTS-SPEC.md §8; session agents). Publishing it is the
 * owner's: this never runs npm publish.
 *
 *   node tools/mcp/pack.mjs [--out tmp/mcp-package] [--build 0.13] [--tgz]      (--tgz also runs `npm pack` in it → the .tgz beside it)
 *
 * Layout:  package.json (bins cadcraft-mcp → mcp/server.mjs, cadcraft → cli/cadcraft.mjs) · LICENSE · README.md · THIRD_PARTY.md
 *          mcp/{server,core,live-server,lib}.mjs + lib.d.ts · cli/cadcraft.mjs · cli/headless/*.mjs
 *          cli/apps/{cadcraft,takeoffcraft,markupcraft}/ — the dev builds' JavaScript + lang/en.json (no pages, styles or help)
 *          cli/apps/bimcraft/ — only what its assistant tools import (agents.js, ifc-edit.js, new-model.js and their imports;
 *          0.6 DF.25, session bim-draw) + lang/en.json
 *          cli/apps/civilcraft/ — project.js, points.js, civil-agent.js and their imports + lang/en.json + imports.json (0.7 AS.3);
 *          cli/vendor/{delaunator,robust-predicates,proj4}/<version>/ (ISC, Unlicense, MIT; LICENSE + SOURCE.txt each, as every vendor/ folder)
 *          cli/apps/partcraft/ — agents.js, part.js, script.js, kernel.js, params-part.js, cs-all.js and their imports + craftlib/ + lang/en.json
 *          (0.7 AS.4); cli/vendor/manifold-3d/<version>/ (Apache-2.0: manifold.js + .wasm) — Lua and Python runtimes are not packed;
 *          + usd-partcraft.js and illustrate/ (0.7 AS.6 illustrate_export), cli/vendor/three/<version>/ (MIT: the interactive manual's viewer)
 *          cli/lib/ifc/ (cc-ifc) · cli/vendor/pdf-lib/<version>/ (MIT) · cli/vendor/liberation-sans/<version>/ (OFL-1.1)  — pdfjs-dist is an optional dependency (PDF markups).
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { APP_KEYS } from './core.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const oi = args.indexOf('--out');
const OUT = path.resolve(oi >= 0 ? args[oi + 1] : path.join(ROOT, 'tmp/mcp-package'));
const APPS = ['cadcraft', 'takeoffcraft', 'markupcraft'];
// --build <x.y>: pack the frozen release folders (assets/apps/<app>/<x.y>/) so a published package holds no unreleased lab code; default dev
const bi = args.indexOf('--build');
const BUILD = bi >= 0 ? args[bi + 1] : 'dev';
process.env.CADCRAFT_BUILD = BUILD;   // contract-load.mjs reads the same folders for openapi.json

fs.rmSync(OUT, { recursive: true, force: true });
const mk = (p) => fs.mkdirSync(p, { recursive: true });
const cp = (src, dst) => { mk(path.dirname(dst)); fs.copyFileSync(src, dst); };
/** An add-on's folder (addons/<id>/): never in the package or the public repo (owner 2026-12-21); the host's own addons/*.js stay. */
const ADDON = /(^|[\\/])addons[\\/][^\\/]+[\\/]/;
/** Copy a folder's .js/.mjs files (and lang/en.json), skipping pages, styles, help, tests and add-on folders. */
function copyCode(src, dst) {
  for (const d of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, d.name), t = path.join(dst, d.name);
    if (d.isDirectory()) { if (['help', 'node_modules', 'tests', '.cc-test'].includes(d.name) || path.basename(src) === 'addons') continue; if (d.name === 'lang') { if (fs.existsSync(path.join(s, 'en.json'))) cp(path.join(s, 'en.json'), path.join(t, 'en.json')); continue; } copyCode(s, t); continue; }
    if (path.basename(src) === 'addons' && d.name === 'index.json') { mk(dst); fs.writeFileSync(t, JSON.stringify({ addons: [] }) + '\n'); continue; }   // nothing is bundled
    if (/\.(m?js|json)$/.test(d.name) && d.name !== 'manifest.json' && d.name !== 'release.json') cp(s, t);
  }
}

/**
 * Copy the files these entry modules import, recursively (static, side-effect and quoted dynamic imports of './…'), + lang/en.json.
 * `staticOnly`: files whose dynamic imports are not followed (they load window-only code on use: render-tools.js, 0.7 AS.6).
 */
function copyClosure(src, dst, entries, { staticOnly = [] } = {}) {
  const seen = new Set(), todo = [...entries];
  while (todo.length) {
    const f = path.normalize(todo.pop());
    if (seen.has(f) || ADDON.test(f) || !fs.existsSync(path.join(src, f))) continue;
    seen.add(f);
    const text = fs.readFileSync(path.join(src, f), 'utf8');
    const re = staticOnly.includes(f) ? /(?:from\s*|^\s*import\s+)['"](\.{1,2}\/[^'"]+\.m?js)['"]/gm : /(?:from\s*|import\(\s*|^\s*import\s+)['"](\.{1,2}\/[^'"]+\.m?js)['"]/gm;
    for (const m of text.matchAll(re)) todo.push(path.join(path.dirname(f), m[1]));   // + bare `import './x.js'` (cs-all.js)
  }
  for (const f of seen) cp(path.join(src, f), path.join(dst, f));
  if (fs.existsSync(path.join(src, 'lang/en.json'))) cp(path.join(src, 'lang/en.json'), path.join(dst, 'lang/en.json'));
  return seen.size;
}

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/mcp/package.json'), 'utf8'));
delete pkg.private;   // the source package.json is private so nothing publishes the unpacked tools/ folder; the packed one is the publishable copy
pkg.bin = { mcp: 'mcp/server.mjs', 'cadcraft-mcp': 'mcp/server.mjs', cadcraft: 'cli/cadcraft.mjs' };   // a bin named like the package (mcp) is what makes `npx @getcadcraft/mcp` work with several bins
// the library (import '@getcadcraft/mcp'): in the package it sits in mcp/
pkg.main = './mcp/lib.mjs';
pkg.types = './mcp/lib.d.ts';
pkg.exports = { '.': { types: './mcp/lib.d.ts', default: './mcp/lib.mjs' }, './package.json': './package.json' };
pkg.files = ['mcp/', 'cli/', 'LICENSE', 'README.md', 'THIRD_PARTY.md', 'Containerfile', 'README-CONTAINER.md'];
pkg.keywords = ['mcp', 'model-context-protocol', 'cad', 'dwg', 'dxf', 'ifc', 'takeoff', 'cli'];
mk(OUT);
fs.writeFileSync(path.join(OUT, 'package.json'), JSON.stringify(pkg, null, 2) + '\n');
for (const f of ['server.mjs', 'core.mjs', 'live-server.mjs', 'bridge.mjs', 'setup.mjs', 'clients.mjs', 'contract.mjs', 'openapi.mjs', 'packs.mjs', 'lib.mjs', 'lib.d.ts', 'serve.mjs', 'serve-worker.mjs', 'ask.mjs', 'views.mjs']) cp(path.join(ROOT, 'tools/mcp', f), path.join(OUT, 'mcp', f));
cp(path.join(ROOT, 'devkit/plugin/skills/author-a-model/SKILL.md'), path.join(OUT, 'mcp/plugin/skills/author-a-model/SKILL.md'));   // MW.940: `setup --skills`
// AC.5 / AC.14: the skill packs and the firm-standards reader beside the server (server.mjs finds them next to itself)
for (const f of ['skill-packs.js', 'ai-standards.js']) cp(path.join(ROOT, 'public_html/assets/scripts', f), path.join(OUT, 'mcp', f));
// BK.145 / BK.57: the model-data-only filter and the knowledge-pack reader beside the server, and the knowledge pack of this package's release
// (mcp/knowledge/<version>/, when tools/packs/build.mjs --knowledge <x.y> has built one): server.mjs serves it and says when versions differ.
for (const f of ['ai-model-only.js', 'knowledge-pack.js', 'assist-perms.js', 'ai-suggest.js']) cp(path.join(ROOT, 'public_html/assets/scripts', f), path.join(OUT, 'mcp', f));
{
  const kdir = path.join(ROOT, 'public_html/assets/packs/knowledge');
  const mm = pkg.version.split('.').slice(0, 2).join('.');
  let list = []; try { list = JSON.parse(fs.readFileSync(path.join(kdir, 'index.json'), 'utf8')).versions || []; } catch { /* no pack built */ }
  const v = list.find((x) => x.channel === 'release' && x.version.split('.').slice(0, 2).join('.') === mm);
  if (v) {
    const index = JSON.parse(fs.readFileSync(path.join(kdir, v.version, 'index.json'), 'utf8'));
    for (const f of ['index.json', 'README.txt', ...index.documents.map((x) => x.path)]) cp(path.join(kdir, v.version, f), path.join(OUT, 'mcp/knowledge', v.version, f));
    fs.writeFileSync(path.join(OUT, 'mcp/knowledge/index.json'), JSON.stringify({ format: 'cadcraft-knowledge-packs', formatVersion: 1, versions: [v] }, null, 1) + '\n');
  }
}
// AC.10: the OpenAPI description of the live tools, generated from their definitions at pack time (`cadcraft-mcp openapi` prints it)
{
  const { loadTools } = await import('./contract-load.mjs');
  const { openApiFor, checkOpenApi } = await import('./openapi.mjs');
  const entries = [];
  for (const app of Object.keys(APP_KEYS)) for (const def of await loadTools(app)) entries.push({ app, def });
  const doc = openApiFor(entries, { version: pkg.version });
  const bad = checkOpenApi(doc);
  if (bad.length) throw new Error('The OpenAPI description has problems: ' + bad.slice(0, 5).join('; '));
  fs.writeFileSync(path.join(OUT, 'mcp', 'openapi.json'), JSON.stringify(doc) + '\n');
  console.log('openapi.json: ' + entries.length + ' tools');
}
// `cadcraft serve` in a container: the file and its short README sit at the package's top, which is the build context
for (const f of ['Containerfile', 'README-CONTAINER.md']) cp(path.join(ROOT, 'tools/mcp/container', f), path.join(OUT, f));
cp(path.join(ROOT, 'tools/cli/cadcraft.mjs'), path.join(OUT, 'cli/cadcraft.mjs'));
for (const f of fs.readdirSync(path.join(ROOT, 'tools/cli/headless'))) if (f.endsWith('.mjs')) cp(path.join(ROOT, 'tools/cli/headless', f), path.join(OUT, 'cli/headless', f));
for (const f of ['queue.mjs', 'queue-make.mjs', 'verify.mjs']) cp(path.join(ROOT, 'tools/cli', f), path.join(OUT, 'cli', f));   // 0.17 MW.1511
for (const a of APPS) copyCode(path.join(ROOT, 'public_html/assets/apps', a, BUILD), path.join(OUT, 'cli/apps', a));
copyClosure(path.join(ROOT, 'public_html/assets/apps/bimcraft', BUILD), path.join(OUT, 'cli/apps/bimcraft'), ['agents.js', 'ifc-edit.js', 'new-model.js', 'plan-export.js', 'usd-bimcraft.js', 'trust-agents.js', 'batch-run.js', 'ifc-pack.js', 'ifcxml-read.js', 'ifcxml-write.js', 'ifcxml2x3-read.js', 'ifc/json.js', 'ifc-save-unit.js', 'ifc-save-rooms.js', 'bundle/read.js', 'views-bim.js', 'cost5d-ifc.js', 'gif-write.js', 'model-ops.js', 'model-rooms.js', 'model-columns.js', 'res-stair.js', 'model-write.js', 'family-export.js', 'family-ifc.js', 'family-ops.js', 'ifc-model.js', 'query.js', 'query-ui.js', 'ifc-props.js', 'load-bearing.js', 'ifc-util.js', 'expr.js', 'util.js', 'ids/ids.js', 'ids/check.js', 'ids-results-ui.js'], { staticOnly: ['render-tools.js'] });   // 0.11: plan-export.js (ifc_plan_plot, FIX-0101-PLAN-HEADLESS) and usd-bimcraft.js (usd_export on a model, FX.377) are loaded by name, so they are roots
// SuperCad Studio (0.10 BK.59): the project tools (super-agents.js) and the project file reader they import
copyClosure(path.join(ROOT, 'public_html/assets/apps/supercadcraft', BUILD), path.join(OUT, 'cli/apps/supercadcraft'), ['super-agents.js', 'super-project.js']);
// CivilCraft (0.7 AS.3): its project and assistant tools, the libraries they import by name (as its import map maps them)
const CIVIL = path.join(ROOT, 'public_html/assets/apps/civilcraft', BUILD);
copyClosure(CIVIL, path.join(OUT, 'cli/apps/civilcraft'), ['project.js', 'points.js', 'civil-agent.js', 'landscape/ls-agent.js', 'landscape/plants.js', 'powerline/pl-agent.js', 'powerline/library.js', 'water-agent.js']);
cp(path.join(CIVIL, 'landscape/plants-seed.json'), path.join(OUT, 'cli/apps/civilcraft/landscape/plants-seed.json'));   // 0.8 LD.8: the seed plant list the landscape tools read
const civilImports = JSON.parse(fs.readFileSync(path.join(CIVIL, 'manifest.json'), 'utf8')).imports || {};
const CIVIL_LIBS = ['delaunator', 'robust-predicates', 'proj4'];
fs.writeFileSync(path.join(OUT, 'cli/apps/civilcraft/imports.json'), JSON.stringify(Object.fromEntries(Object.entries(civilImports).filter(([k]) => CIVIL_LIBS.includes(k))), null, 1) + '\n');
// PartCraft (0.7 AS.4): its part, mesh kernel, assistant functions and CraftScript (+ craftlib/), manifold-3d (Apache-2.0)
const PARTC = path.join(ROOT, 'public_html/assets/apps/partcraft', BUILD);
// 0.7 AS.6 (illustrate_export): the Illustrate writers and the interactive file's own modules; agents.js's other dynamic imports load
// window-only code (the Illustrate workspace, the script worker client), so only the ones the headless tools use are listed here
copyClosure(PARTC, path.join(OUT, 'cli/apps/partcraft'), ['agents.js', 'part.js', 'script.js', 'kernel.js', 'params-part.js', 'cs-all.js', 'cs-lib-io.js', 'usd-partcraft.js',
  // 0.17 MW.1511: what `cadcraft queue` loads by name (queue-make.mjs)
  'export-on-save.js', 'bodies.js', 'export.js', 'export-mesh.js', 'drawing.js', 'drawing-files.js', 'asm-files.js', 'addon-features.js', 'drawing-model.js', 'drawing-dwg.js', 'drawing-dxf.js', 'step-exact.js', 'step-names.js', 'face-colors.js', 'step-face-names.js', 'part-pmi-out.js', 'export-threads.js', 'threemf-part.js', 'print-objects.js', 'emboss.js', 'step-asm-write.js',
  ...['all', 'lineart', 'pdf', 'svg', 'instructions', 'viewer-data', 'viewer-app', 'anim'].map((f) => 'illustrate/' + f + '.js')], { staticOnly: ['agents.js'] });
for (const f of fs.readdirSync(path.join(PARTC, 'craftlib'))) if (/\.(craft|m|lua|json)$/.test(f)) cp(path.join(PARTC, 'craftlib', f), path.join(OUT, 'cli/apps/partcraft/craftlib', f));
// ModelCraft (MW.938: `cadcraft render` / render_still): its model and file readers, scene adapter and reference path tracer
const MODEL = path.join(ROOT, 'public_html/assets/apps/modelcraft', BUILD);
copyClosure(MODEL, path.join(OUT, 'cli/apps/modelcraft'), ['i18n.js', 'model.js', 'camera.js', 'render-mc.js', 'raster/png.js', 'raster/jpeg.js', 'io/obj.js', 'io/gltf-read.js', 'io/gltf-import.js', 'shading/doc.js', 'shading/images.js',
  ...['looks', 'materials', 'pt-pack', 'pt-ref', 'pt-ref-job', 'pt-sampler', 'pt-spec', 'pt-mix', 'pt-camera', 'pt-output', 'pt-denoise'].map((f) => 'render/' + f + '.js')]);
fs.writeFileSync(path.join(OUT, 'cli/apps/modelcraft/imports.json'), JSON.stringify({ three: '/assets/vendor/three/current/three.module.js' }, null, 1) + '\n');
// third-party libraries as the site keeps them: cli/vendor/<lib>/<version>/ with LICENSE and SOURCE.txt (the license gate's
// layout; apps.mjs vendorDir() takes the one version folder)
const vend = (lib, pick) => {
  const real = fs.realpathSync(path.join(ROOT, 'public_html/assets/vendor', lib, 'current'));
  const dst = path.join(OUT, 'cli/vendor', lib, path.basename(real));
  const take = (rel) => { for (const e of fs.readdirSync(path.join(real, rel), { withFileTypes: true })) { const r = path.join(rel, e.name); if (e.isDirectory()) take(r); else if ((pick ? pick.includes(r) : /\.(m?js)$/.test(e.name)) || /^(LICENSE|SOURCE\.txt$)/i.test(e.name)) cp(path.join(real, r), path.join(dst, r)); } };
  take('');
  if (!fs.existsSync(path.join(dst, 'SOURCE.txt'))) fs.writeFileSync(path.join(dst, 'SOURCE.txt'), lib + ' ' + path.basename(real) + ' from npm (https://www.npmjs.com/package/' + lib + '), unmodified; copied from CadCraft\'s assets/vendor/' + lib + '/' + path.basename(real) + '/.\n');
  return real;
};
const manifoldDir = vend('manifold-3d', ['manifold.js', 'manifold.wasm']);
const threeDir = vend('three', ['three.module.js', 'three.core.js', path.join('addons', 'controls', 'OrbitControls.js')]);   // MIT: the interactive manual carries it (0.7 AS.6)
const oidnDir = vend('oidn-weights', ['rt_hdr_alb_nrm_small.tza']);   // Apache-2.0: the denoiser's trained weights
const libDirs = {};
for (const lib of CIVIL_LIBS) libDirs[lib] = vend(lib);   // robust-predicates' index.js imports its esm/ folder
copyCode(path.join(ROOT, 'lib/ifc'), path.join(OUT, 'cli/lib/ifc'));
copyCode(path.join(ROOT, 'lib/checksum'), path.join(OUT, 'cli/lib/checksum'));   // MW.1726: cadcraft verify and the headless saves
const pl = vend('pdf-lib', ['pdf-lib.esm.js']);
// the font CadCraft's plotted PDFs embed for text outside Windows-1252 (0.6.1; plot.js, headless/cad.mjs)
const lf = vend('liberation-sans', ['LiberationSans-Regular.ttf']);
const lic = ['/var/www/CADCRAFT/repos/cadcraft/LICENSE', path.join(ROOT, 'LICENSE')].find((p) => fs.existsSync(p));
if (!lic) { console.error('No Apache-2.0 LICENSE found to ship.'); process.exit(1); }
cp(lic, path.join(OUT, 'LICENSE'));
fs.writeFileSync(path.join(OUT, 'THIRD_PARTY.md'), '# Third-party code in @getcadcraft/mcp\n\n'
  + '## pdf-lib ' + path.basename(pl) + ' (MIT) — cli/vendor/pdf-lib/\n\n' + fs.readFileSync(path.join(pl, 'LICENSE.md'), 'utf8').trim() + '\n\n'
  + '## Liberation Sans ' + path.basename(lf) + ' (SIL Open Font License 1.1) — cli/vendor/liberation-sans/\n\n' + fs.readFileSync(path.join(lf, 'LICENSE'), 'utf8').trim() + '\n\n'
  + '## three.js ' + path.basename(threeDir) + ' (MIT) — cli/vendor/three/ (the render command reads ModelCraft\'s scene with it; also copied into the interactive manuals illustrate_export writes, its notice kept)\n\n' + fs.readFileSync(path.join(threeDir, 'LICENSE'), 'utf8').trim() + '\n\n'
  + '## Open Image Denoise weights ' + path.basename(oidnDir) + ' (Apache-2.0) — cli/vendor/oidn-weights/ (smoothing a rendered picture\'s noise)\n\n' + fs.readFileSync(path.join(oidnDir, fs.readdirSync(oidnDir).find((f) => /^LICENSE/i.test(f))), 'utf8').trim() + '\n\n'
  + '## manifold-3d ' + path.basename(manifoldDir) + ' (Apache-2.0) — cli/vendor/manifold-3d/ (PartCraft\'s mesh kernel)\n\n' + fs.readFileSync(path.join(manifoldDir, 'LICENSE'), 'utf8').trim() + '\n\n'
  + CIVIL_LIBS.map((lib) => { const lf = fs.readdirSync(libDirs[lib]).find((f) => /^LICENSE/i.test(f)); return '## ' + lib + ' ' + path.basename(libDirs[lib]) + ' — cli/vendor/' + lib + '/ (CivilCraft)\n\n' + fs.readFileSync(path.join(libDirs[lib], lf), 'utf8').trim() + '\n\n'; }).join('')
  + '## pdfjs-dist (Apache-2.0) — optional dependency, installed by npm, used to read PDF markups\n\nSee its own LICENSE in node_modules/pdfjs-dist.\n');
fs.writeFileSync(path.join(OUT, 'README.md'), `# @getcadcraft/mcp

CadCraft's tools for AI assistants and scripts: an MCP server (\`cadcraft-mcp\`, stdio) and a command line (\`cadcraft\`). They run the
CadCraft apps' own code with no window: DWG and DXF drawings (CadCraft), IFC models (BimCraft), CivilCraft sites, PartCraft parts,
takeoffs (TakeoffCraft) and PDF markups (MarkupCraft). The apps contain no AI; your assistant brings its own, and you decide what it
may touch. Node.js 20.19 or newer.

## MCP server

    npx -y @getcadcraft/mcp --root ~/Drawings --allow read,edit

- \`--root <folder>\` (repeat for more): the only folders it opens files in and writes to. Without one, no file is reachable.
- \`--allow\`: read (default) · edit (run commands and scripts; each call one undo step) · save (write files) · export (PDF, SVG, conversions, CSV/XLSX, LandXML, STL/3MF/STEP, OpenUSD, PartCraft manuals).
- \`--log activity.jsonl\`: every call as a JSON line. Environment: \`CADCRAFT_MCP_ROOTS\`, \`CADCRAFT_MCP_ALLOW\`.

## A plan, a drawing or a 3D model shown in the chat

\`plan_show\` (an IFC model) and \`drawing_show\` (a DWG or DXF) answer with a text summary and a picture. In a chat app that shows tool views
(MCP Apps, \`io.modelcontextprotocol/ui\`) they also open a viewer: pan, zoom, levels, layers, measure, and "Ask about this". The two pages
(\`ui://cadcraft/plan-viewer.html\`, \`ui://cadcraft/drawing-viewer.html\`) load nothing from anywhere. Read permission is enough. Tried with a
test host of our own, not yet inside a chat product.

\`model_show\` (an IFC model) answers with the levels, the element counts by kind, the size and a picture, and in such a chat app opens a 3D
view (\`ui://cadcraft/model-viewer.html\`): turn, move and zoom, show and hide levels and kinds, cut with a level plane (nothing is drawn
above it, and the cut has no caps), click an element and ask about it. It is drawn by our own small WebGL code, with no library. A large
model sends its most detailed elements as boxes and says how many; if even boxes do not fit, only the summary and the picture come.

## Connect to CadCraft Studio (the apps' windows)

    npx -y @getcadcraft/mcp setup           # finds your AI apps, shows what it will write, asks first
    npx -y @getcadcraft/mcp setup --list    # what it looked for
    npx -y @getcadcraft/mcp unsetup         # takes CadCraft out of their settings again
    npx -y @getcadcraft/mcp openapi > cadcraft-tools.openapi.json   # the same tools as an OpenAPI 3.1 description

\`setup\` adds one entry, \`npx -y @getcadcraft/mcp connect\`, to the settings of the AI apps it finds on your computer (the setup cards on
getcadcraft.com/connect-ai list them). That entry holds no password; CadCraft Studio keeps its connection secret in a file only you
can read, and \`connect\` reads it each time. Open CadCraft Studio, then ask your AI: "Use the CadCraft tools: list the apps you can
reach." The tools are named by app (\`cad_…\`, \`bim_…\`, \`model_…\`, \`markup_…\`, \`takeoff_…\`, \`civil_…\`, \`detail_…\`, \`part_…\`); each app
has its own Read / Suggest / Edit / Save / Export switches in Studio.

In your assistant's MCP settings, add it as a stdio server: \`{"mcpServers": {"cadcraft": {"command": "npx", "args": ["-y", "@getcadcraft/mcp", "--root", "/Users/me/Drawings"]}}}\`

What your assistant reads goes to whoever runs that assistant: a cloud assistant's maker sees the parts of the files it is shown.
Keep folders out of \`--root\` when that matters.

## Command line

    cadcraft info plan.dwg
    cadcraft run cleanup.scr plan.dwg -o plan-clean.dwg
    cadcraft convert plan.dwg plan.dxf --version 2018
    cadcraft convert *.dwg out --to dxf
    cadcraft plot plan.dwg plan.pdf --all
    cadcraft render house.modelcraft -o house.png --width 1280 --height 720 --samples 64
    cadcraft plot house.ifc sheets.pdf --all-levels --skip-empty --prefix A- --start 101
    cadcraft check *.dwg --rules rules.json
    cadcraft convert site.civilcraft.json site.xml
    cadcraft convert bracket.partcraft.json bracket.stl
    cadcraft convert bracket.partcraft.json bracket.usdz
    cadcraft convert linkage.partcraft-manual.json linkage.pdf
    cadcraft count kitchen.dwg --block SHELF-18X48 --sheet K-101
    cadcraft query house.ifc --class IfcWall --where Pset_WallCommon.IsExternal=true
    cadcraft props house.ifc 3bb6Xoydz179JpRYcr31QX
    cadcraft bim --step element_set guid=3bb6Xoydz179JpRYcr31QX attribute=Name value="Garden wall" --from house.ifc -o new.ifc
    cadcraft tools

\`--json\` on any command; exit codes 0 ok, 1 problems, 2 bad usage. \`cadcraft tools\` lists every tool and which ones need the app
open in CadCraft Studio.

## JavaScript library

    import { open, convert } from '@getcadcraft/mcp';   // types included

    const model = await open('house.ifc');
    const walls = await model.call('ifc_query', { class: 'IfcWall' });
    await model.call('element_set', { guid: walls.elements[0].guid, attribute: 'Name', value: 'Garden wall' });
    await model.call('ifc_save', { path: 'out.ifc' });
    await model.close();
    await convert('plan.dwg', 'plan.dxf', { version: '2018' });

## Over HTTP

    cadcraft serve --print-token --root ~/Drawings

The same tools for any language: \`GET /health\`, \`GET /tools\`, \`POST /call\`, \`POST /convert\`, file upload and download,
\`GET /openapi.json\`. It listens on 127.0.0.1 unless \`--host\` says otherwise. A container file: README-CONTAINER.md.

Apache-2.0. https://getcadcraft.com
`);
// the version each packed app says it is (stamped into IFC files it writes); only the two fields, nothing else from the release record
if (BUILD !== 'dev') for (const a of fs.readdirSync(path.join(OUT, 'cli/apps'))) fs.writeFileSync(path.join(OUT, 'cli/apps', a, 'release.json'), JSON.stringify({ app: a, version: BUILD }) + '\n');
let files = 0, bytes = 0;
const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else { files++; bytes += fs.statSync(p).size; } } };
walk(OUT);
console.log('packed ' + OUT + ': ' + files + ' files, ' + (bytes / 1048576).toFixed(1) + ' MB (not published: publishing is the owner\'s)');
if (args.includes('--tgz')) console.log(execFileSync('npm', ['pack', '--pack-destination', path.dirname(OUT)], { cwd: OUT, encoding: 'utf8' }).trim().split('\n').pop());
