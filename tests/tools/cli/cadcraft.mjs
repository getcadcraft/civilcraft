#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * cadcraft — the CadCraft apps from the command line (docs/AGENTS-SPEC.md §1; 0.4 part 2 item X.3). Runs the apps' own
 * modules (headless/), no screen, no dependencies. Node 20.19+.
 *
 *   cadcraft render <model> -o <out.png|.exr> [--width n] [--height n] [--samples n] [--scene <name>] [--seconds n] [--threads n] [--no-denoise] [--denoise-on auto|processor|card]
 *                                                (a ModelCraft picture with no window and no graphics card, headless/model.mjs)
 *   cadcraft render <model> --frames <folder> [--fps n] [--from s] [--to s] [--every n] [--overwrite]   (the animation as numbered pictures)
 *   cadcraft ids <model.ifc…> <rules.ids…> [--json|--csv] [--html <out>] [--xlsx <out>] [--only failed]   (IDS check, no window; exit 0 pass, 1 fail, 2 unreadable)
 *   cadcraft eval <model.ifc> "<line>" [--csv|--json]   one query line (select … from walls …) or a plain sum (sum(walls.area) / count(spaces))
 *   cadcraft info <file…>                        a drawing (.dwg .dxf), an IFC model, a takeoff (.takeoff.json) or a PDF
 *   cadcraft run <script.scr|.lsp> <drawing> (-o <out.dwg|.dxf> | --in-place) [--version 2018]
 *   cadcraft run <script> <drawing…> (<folder> [--to dwg|dxf] | --in-place)  (many drawings, one exit code: 0 all passed, 1 some failed, 2 usage)
 *   cadcraft convert <in.dwg|.dxf> <out.dwg|.dxf> [--version 2018] [--format dwg|dxf2000|dxf2004..dxf2018|dxf2018b|dxf]
 *   cadcraft convert <in…> <folder> --to dwg|dxf  (several at once; 0.7 MCP-HEADLESS)
 *   cadcraft plot <drawing> <out.pdf|.svg|.png> [--layout <name> | --all] [--paper iso-a3] [--portrait] [--scale 1:50|fit] [--color] [--pen 0.25] [--dpi 150]
 *   cadcraft plot --dsd <list.dsd> <out.pdf>       a PUBLISH sheet list: many drawings in one PDF
  cadcraft plot <drawing…> <folder> [--to pdf|svg|png]
 *   cadcraft prerender <drawing…> <folder> [--size 1600] [--color] [--json]   (a folder per drawing: view.json, <n>.png, <n>.svg, <n>.snap.json; a finished one is kept)
 *   cadcraft plot <model.ifc> <out.pdf|.svg> [--level <name>] [--paper a3|a4|letter|tabloid] [--scale 1:50]   (one level's plan, no window)
 *   cadcraft plot <model.ifc> <out.pdf> --all-levels [--levels "L1,L2"] [--skip-empty] [--prefix A- --start 101]   (a numbered sheet per level, one PDF)
 *   cadcraft plot <model.ifc> <out.png>                                                                (the same plan as a picture, no lettering)
 *   cadcraft plot <model.ifc> <out.dwg|.dxf> [--setup <name>]                                          (true size; an export setup saved in the model)
 *   cadcraft bim <script.json> [--from model.ifc] -o <out.ifc> [--usd out.usdz] [--png out.png [--view iso]] [--plan out.pdf] [--overwrite] | --dry-run
 *                                                {"new":{"levels":2},"steps":[{"tool":"walls_add","args":{...}}]}: build an IFC model with no window (0.11 GH.6)
 *   cadcraft steps <model.ifc> -o <steps.json> [--from n] [--to n]                                      (the tool steps kept in the model; replay: cadcraft bim <steps.json> --from other.ifc)
 *   cadcraft query <model.ifc…> [--class IfcWall] [--level <name>] [--name <text>] [--where <Set.Property=value>]… [--show <columns>] [--limit 100] [--offset 0] [--all] [--csv <out.csv>]
 *   cadcraft props <model.ifc> <#id|id|GlobalId>                                                       (one element's attributes and property sets)
 *   cadcraft bim --step <tool> [name=value …] [--args '<json>'] --from <model.ifc> -o <out.ifc>          (one change, no script file)
 *   cadcraft bim <model.ifc> (--frames <folder> | --movie <file.gif|.png|.avi>) (--turntable | --path <keys.json> | --views <names|all> | --walk <name> | --build-up level|schedule|order)
 *   cadcraft check <drawing…> --rules <rules.json>
 *   cadcraft convert <city.cityjson|city.json> <out.ifc> [--buildings masses|surfaces]   MW.1063: a CityJSON city model as IFC
 *   cadcraft convert <manual.partcraft-manual.json> <out.pdf|.svg|.html> [--instructions] [--view <name>] [--paper a4] [--layout sheet]
 *   cadcraft count <drawing> (--block <name> | --text <text> | --layer <layer> [--type CIRCLE]) [--sheet <name>] [--drawing]
 *                                                (0.7 AS.6: a PartCraft manual exported; TakeoffCraft's exact counts on a DWG / DXF)
 *   cadcraft merge <base> <ours> <theirs> [-o <out>]   three-way merge for git, Fossil or Mercurial: a CadCraft drawing (.dwg .dxf) object by object,
                                             or a project .json file; writes over <ours> unless -o. Exit 0 clean, 1 conflicts (ours kept), 2 cannot run
  cadcraft tools                               the tools the MCP server offers (cadcraft-mcp)
 *
 * Every command takes --json (one JSON object on stdout). Exit codes: 0 ok · 1 problems (unreadable file, a script or
 * command error, check findings) · 2 bad usage.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { CadSession, extOf } from './headless/cad.mjs';
import { writeFileAtomic } from './headless/paths.mjs';
import { PACKAGE_VERSION } from './headless/apps.mjs';

const USAGE = `cadcraft ${PACKAGE_VERSION} — the CadCraft apps from the command line

  cadcraft render <model.modelcraft|.gltf|.glb|.obj> -o <out.png|.exr> [--width <px>] [--height <px>] [--samples <n>]
                 [--scene <name>] [--seconds <n>] [--threads <n>] [--no-denoise] [--denoise-on auto|processor|card]
                                             a ModelCraft picture by path tracing, with no window and no graphics card; --seconds stops early
                                             with what it has (a noisier picture); sky, sun and exposure are the file's Render settings
  cadcraft render <model…> --frames <folder> [--fps <n>] [--from <s>] [--to <s>] [--every <n>] [--overwrite] [--width …] [--samples …]
                                             the model's saved animation as frame-0001.png, …; with no keys, the path through its saved
                                             scenes; frames already there are kept (--overwrite writes them again); --seconds is per frame;
                                             --format exr writes EXR
  cadcraft ids <model.ifc…> <rules.ids…> [--html <out>] [--xlsx <out>] [--csv] [--only failed]   (IDS check; 0 pass, 1 fail, 2 unreadable)
  cadcraft eval <model.ifc> "<line>" [--csv]  select level, count from walls group by level  ·  sum(walls.area) / count(spaces)
  cadcraft info <file…>                      .dwg .dxf · .ifc .ifczip .ifcxml .ifcjson .sqlite .h5 · .takeoff.json · .civilcraft.json · .partcraft.json · .pdf
  cadcraft run <script.scr|.lsp> <drawing> (-o <out.dwg|.dxf> | --in-place) [--version 2018]
  cadcraft run <script.scr|.lsp> <drawing…> (<folder> [--to dwg|dxf] | --in-place)   one script over many drawings, one exit code
  cadcraft convert <in> <out.dwg|.dxf> [--version 2000|2004|2007|2010|2013|2018] [--format dwg|dxf2000|dxf2004..dxf2018|dxf2018b|dxf]
  cadcraft convert <site.civilcraft.json|points.csv> <out.xml>   LandXML 1.2 (CivilCraft)
  cadcraft convert <model.ifc|.ifczip|.ifcxml> <out.json> --as ifcjson   IFC as JSON
  cadcraft convert <model.json|.ifcjson> <out.ifc>     IFC written as JSON, back to IFC
  cadcraft convert <model.ifc|.ifczip|.ifcxml> <out.sqlite|.h5>   IFC in SQLite or HDF5
  cadcraft convert <model.sqlite|.h5> <out.ifc>        and back to IFC
  cadcraft convert <model.ifc|.ifczip> <out.ifcxml>    IFC as XML (IFC2X3, IFC4, IFC4x3), and <model.ifcxml> <out.ifc> back
  cadcraft convert <city.json|.cityjson> <out.ifc> [--buildings masses|surfaces]   a CityJSON city model as IFC: classes, attributes, colors
  cadcraft convert <x.ccfamily.json|model.ifc> <out.glb|.step> [--family <name>] [--size <name>]
                                             one size of a BimCraft family on its own (STEP: flat faces; without --size the first size)
  cadcraft convert <part.partcraft.json> <out.stl|.3mf|.obj|.glb|.gltf|.step|.usdz|.usda|.usdc> [--ap 203|214|242] [--step-mm] [--up y|z]
                                             [--unit mm|m|in] [--facets coarse|normal|fine|<mm>]   (mesh files)
                                             [--objects setup|each|one]   (.3mf: the bodies as set up in the part, each its own object, or one object)
                                             a PartCraft part, built (STEP: AP242 unless --ap says AP203 edition 2 or AP214; USD: --up is the
                                             file's up axis, default y for .usdz (viewers on phones) and z for .usda and .usdc;
                                             a .step is in the part's unit unless --step-mm)
  cadcraft convert <manual.partcraft-manual.json> <out.pdf|.svg|.html> [--instructions] [--view <name>] [--paper a4|a3|letter|tabloid] [--layout sheet]
                                             a PartCraft manual: its views as line art, the interactive 3D file, or its instructions
  cadcraft count <drawing> (--block <name> | --text <text> | --layer <layer> [--type CIRCLE]) [--sheet <name>] [--drawing]
                                             TakeoffCraft's exact count on a DWG / DXF (a sheet: what it shows; --drawing: every object once)
  cadcraft plot <model.ifc> <out.pdf> --all-levels [--levels "L1,L2"] [--skip-empty] [--prefix A- --start 101]   a numbered plan sheet per level, one PDF
  cadcraft plot <model.ifc> <out.dwg|.dxf> [--level <name>] [--setup <name>]   true size; with an export setup saved in the model
  cadcraft prerender <drawing…> <folder> [--size 1600] [--color]
                                             the views of a drawing as pictures for a light viewer: <folder>/<id>/view.json, <n>.png, <n>.svg (a group per layer),
                                             <n>.snap.json; the same drawing again answers at once ("kept") and writes nothing
  cadcraft plot --dsd <list.dsd> <out.pdf> [--color] [--pen 0.25]   a PUBLISH sheet list: many drawings into one PDF
  cadcraft plot <drawing> <out.pdf|.svg|.png> [--layout <sheet> | --all] [--paper iso-a3] [--portrait] [--scale 1:50|fit] [--color] [--pen 0.25] [--dpi 150]
  cadcraft bim <script.json> [--from model.ifc] -o <out.ifc> [--usd out.usda|.usdc|.usdz [--up y|z]] [--png out.png [--view iso|top|front|back|left|right]] [--plan out.pdf|.svg|.png [--level <name>]] [--overwrite]
                                             build or change an IFC model from a JSON script of BimCraft's edit tools, no window; save it, a picture, OpenUSD, a plan
                                             --dry-run: list what the steps would make, change and remove, with refusals by step; writes no file (exit 1 if a step is refused)
  cadcraft bim --step <tool> [name=value …] [--args '<json>'] --from <model.ifc> -o <out.ifc> [--dry-run]
                                             one change without a script file, e.g. --step element_set guid=<GlobalId> attribute=Name value="Garden wall"
  cadcraft bim --step building_generate width=12000 depth=8000 floors=3 floor_height=3000 roof=gable pitch=35 -o house.ifc
                                             a whole building from a few numbers, in a new model (or --from one)
                                             numbers and true / false are read as such, the rest as text; --args gives nested values and wins
  cadcraft bim <model.ifc> (--frames <folder> | --movie <film.gif|.png|.avi>) <motion> [--fps 24] [--seconds <n>]
                 [--width 1280] [--height 720] [--style shaded|edges|hidden|white] [--from <s>] [--to <s>] [--every <n>] [--loop <n>|once] [--overwrite]
                                             frames (frame-0001.png …, frames.json) and/or one film of a building, with no window.
                                             The motion: --turntable [--turns 1] [--elevation 20] [--around x,y,z]
                                               | --path <keys.json> [{ "t", "eye": [x,y,z], "target": [x,y,z], "up"?, "fov"? }]
                                               | --views <name,name|all> [--hold 2] [--move 2] | --walk <name>   (saved in the file)
                                             --build-up level|schedule|order makes the building appear; it goes with a motion or with
                                             a still --view iso|top|front|back|left|right. Metres, Z up. Films are a GIF, an animated
                                             PNG or a Motion JPEG AVI (--every also slows the film's frame rate to match); MP4 and WebM
                                             are not written. A frame already there is kept, so a stopped run goes on.
  cadcraft steps <model.ifc> -o <steps.json> [--from <n>] [--to <n>] [--overwrite]
                                             the steps the edit tools made in that model (its journal) as a steps file, at most 200; play it
                                             on another model with: cadcraft bim <steps.json> --from <other.ifc> -o <out.ifc> [--dry-run]
  cadcraft query <model.ifc…> [--class IfcWall] [--level <name>] [--name <text>] [--where <Set.Property=value>]… [--show <columns>]
                 [--limit 100] [--offset 0] [--all] [--csv <out.csv>]
                                             find the elements of an IFC model: #id, GlobalId, class, name, level (tab-separated), then "n of total"
                                             --where also takes Property=value or Property~text, several must all match; --show Tag,Pset_WallCommon.IsExternal
                                             --limit 0 or --all lists everything (as --csv does unless --limit is given)
  cadcraft props <model.ifc> <#id|id|GlobalId>   one element's attributes, property and quantity sets, and its type's (quote '#12' and GlobalIds with $)
  cadcraft fixup <set.json|id> <in.ifc…> <out.ifc|folder> [--inputs <json>] [--overwrite]
                                             an IFC fix-up (move-origin, keep-only, remove-sets, merge, split-storeys, change-unit, new-ids, header-only) or a saved set, to a NEW file
                                             merge also takes --place <file>=<x>,<y>,<z>,<turn> (repeatable; meters unless --units mm|cm|m|in|ft),
                                             --places-from <host.ifc> (the places kept in that model) or --by-map (each file's own map conversion)
  cadcraft check <drawing…> --rules <rules.json>

  Several files: cadcraft convert <in…> <folder> --to dwg|dxf · cadcraft plot <in…> <folder> [--to pdf|svg]
  cadcraft merge <base> <ours> <theirs> [-o <out>]   three-way merge for git, Fossil or Mercurial: a CadCraft drawing (.dwg .dxf) object by
                                             object, or a project .json file; writes over <ours> unless -o. Exit 0 clean, 1 conflicts (ours kept)
  cadcraft queue <folder> [--out <folder>] [--once] [--every <seconds>] [--state <file>] [--dry]
  cadcraft queue --run <file> [--out <folder>]
                                             watch a folder of PartCraft parts and assemblies and write each one's STEP, STL, 3MF, PDF, DXF and DWG
                                             files by the export-on-save rules kept in it, on this machine. A file with no rules is left alone.
                                             --once makes one pass (exit 2 when a file failed); --run writes one file's outputs now; --dry writes nothing
  cadcraft verify <file…> [--allow-missing]  is a saved file whole? .ifc (also in .ifczip, .ccbundle), .partcraft.json, .partcraft-asm.json, .modelcraft:
                                             one line a file: match, changed, no checksum or not readable. Exit 0 all match, 1 one is changed,
                                             2 one is not readable, 3 none changed but one has no checksum (0 with --allow-missing)
  cadcraft tools                             the tools the MCP server (cadcraft-mcp) offers
  cadcraft serve (--print-token | --token <t>) [--root <folder>]… [--allow read,edit,save,export] [--port 8787] [--host 127.0.0.1]
                 [--cors <origin>]… [--timeout <seconds>] [--max-body <MB>] [--max-store <MB>]
                 [--ask just-do-it|balanced|ask-me] [--ask-over <n>]   hold edits for the person (or CADCRAFT_ASK, CADCRAFT_ASK_OVER): ask-me holds
                                             every change; balanced holds deletions, more than n elements (default 10) and tools that cannot
                                             say what they would change; a held change is not made or stored, and the answer says so
                                             the same tools over HTTP, until you stop it: POST /tools/<name>, GET /events (progress and log lines, Last-Event-ID to catch up), GET /openapi.json

  --json    one JSON object on stdout          Exit codes: 0 ok, 1 problems, 2 bad usage.
`;

class Usage extends Error {}
/** --up y|z of a USD file (MW.1695); undefined = the default of the format. */
function upFlag(f) {
  if (f['--up'] === undefined) return undefined;
  const u = String(f['--up']).toLowerCase();
  if (u !== 'y' && u !== 'z') throw new Usage('--up is y or z.');
  return u;
}

const FLAGS_WITH_VALUE = new Set(['--state', '--run', '--width', '--height', '--samples', '--seconds', '--threads', '--scene', '--denoise-on', '-o', '--out', '--version', '--format', '--layout', '--paper', '--scale', '--pen', '--rules', '--to', '--as', '--dpi', '--size', '--view', '--block', '--text', '--layer', '--type', '--sheet', '--dsd', '--level', '--levels', '--prefix', '--start', '--from', '--usd', '--up', '--unit', '--facets', '--objects', '--png', '--plan', '--inputs', '--setup', '--class', '--name', '--where', '--show', '--limit', '--offset', '--csv', '--step', '--args', '--ap', '--buildings', '--port', '--root', '--allow', '--token', '--host', '--cors', '--timeout', '--max-body', '--max-store', '--ask', '--ask-over', '--places-from', '--units', '--html', '--xlsx', '--only', '--frames', '--movie', '--turns', '--elevation', '--around', '--path', '--views', '--walk', '--hold', '--move', '--build-up', '--fps', '--style', '--every', '--loop', '--family']);
const REPEATED = new Set(['--where', '--root', '--cors', '--place']);

function parse(argv) {
  const pos = [], f = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--') && a.includes('=')) { const [k, v] = a.split(/=(.*)/s); if (REPEATED.has(k)) (f[k] ||= []).push(v); else f[k] = v; continue; }
    if (REPEATED.has(a)) { if (i + 1 >= argv.length) throw new Usage(a + ' needs a value.'); (f[a] ||= []).push(argv[++i]); continue; }
    if (FLAGS_WITH_VALUE.has(a)) { if (i + 1 >= argv.length) throw new Usage(a + ' needs a value.'); f[a] = argv[++i]; continue; }
    if (a.startsWith('-') && a !== '-') { f[a] = true; continue; }
    pos.push(a);
  }
  if (f['--out'] !== undefined) f['-o'] = f['--out'];
  return { pos, f };
}

// MW.1377: the flags of `cadcraft bim … --frames / --movie` (--from, --to, --view and --overwrite are shared with the forms above)
const FRAME_FLAGS = ['--frames', '--movie', '--turntable', '--turns', '--elevation', '--around', '--path', '--views', '--walk', '--hold', '--move', '--build-up', '--fps', '--seconds', '--width', '--height', '--style', '--to', '--every', '--loop'];
const KNOWN = { render: ['-o', '--width', '--height', '--samples', '--seconds', '--threads', '--scene', '--no-denoise', '--denoise-on', '--frames', '--fps', '--from', '--to', '--every', '--overwrite', '--format'], info: [], run: ['-o', '--in-place', '--version', '--format', '--to'], convert: ['--version', '--format', '--to', '--as', '--instructions', '--view', '--paper', '--layout', '--ap', '--step-mm', '--buildings', '--family', '--size', '--up', '--unit', '--facets', '--objects'], count: ['--block', '--text', '--layer', '--type', '--sheet', '--drawing', '--include-hidden'], plot: ['--dsd', '--layout', '--all', '--paper', '--portrait', '--scale', '--color', '--pen', '--dpi', '--to', '--level', '--all-levels', '--levels', '--skip-empty', '--prefix', '--start', '--setup'], check: ['--rules'], tools: [], merge: ['-o'], steps: ['-o', '--from', '--to', '--overwrite'], bim: ['-o', '--from', '--usd', '--up', '--png', '--plan', '--view', '--level', '--all-levels', '--levels', '--skip-empty', '--prefix', '--start', '--overwrite', '--dry-run', '--setup', '--step', '--args', ...FRAME_FLAGS], query: ['--class', '--level', '--name', '--where', '--show', '--limit', '--offset', '--all', '--csv'], ids: ['--html', '--xlsx', '--csv', '--only'], eval: ['--csv'], props: [], serve: ['--port', '--root', '--allow', '--token', '--print-token', '--host', '--cors', '--timeout', '--max-body', '--max-store', '--ask', '--ask-over'], fixup: ['--inputs', '--overwrite', '--place', '--places-from', '--by-map', '--units'], prerender: ['--size', '--color'], queue: ['-o', '--once', '--every', '--state', '--dry', '--run'], verify: ['--allow-missing'] };

function readIn(p) {
  if (!fs.existsSync(p)) throw new Problem('There is no file ' + p + '.');
  if (!fs.statSync(p).isFile()) throw new Problem(p + ' is not a file.');
  return new Uint8Array(fs.readFileSync(p));
}
class Problem extends Error {}

/** MW.1377: frames and a film of a building file with no window (headless/ifc-frames.mjs). The model file comes first; here
 *  --from and --to are seconds into the motion (--from <model> still names the file when no file is given first). */
async function bimFrames(pos, f, out) {
  const other = ['-o', '--usd', '--png', '--plan', '--step', '--args', '--dry-run', '--level', '--all-levels', '--levels', '--setup', '--prefix', '--start', '--skip-empty'].find((k) => f[k] !== undefined);
  if (other) throw new Usage(other + ' does not go with --frames or --movie: run it as its own command.');
  const fromIsFile = f['--from'] !== undefined && !Number.isFinite(Number(f['--from']));
  const file = pos.length ? pos[0] : fromIsFile ? f['--from'] : null;
  if (!file || pos.length > 1 || (pos.length && fromIsFile)) throw new Usage('cadcraft bim <model.ifc> (--frames <folder> | --movie <file.gif|.png|.avi>) (--turntable | --path <keys.json> | --views <names|all> | --walk <name> | --build-up level|schedule|order)');
  if (!['ifc', 'ifczip', 'ifcxml', 'ifcjson', 'sqlite', 'sqlite3', 'db', 'h5', 'hdf5', 'json'].includes(extOf(file))) throw new Usage('A model is an .ifc, .ifczip, .ifcxml, .ifcjson, .sqlite or .h5 file: ' + file);
  for (const k of ['--frames', '--movie', '--path', '--views', '--walk', '--build-up']) if (f[k] === true || f[k] === '') throw new Usage(k + ' needs a value.');
  const o = {};
  const names = { '--turntable': 'turntable', '--turns': 'turns', '--elevation': 'elevation', '--around': 'around', '--views': 'views', '--walk': 'walk', '--view': 'view', '--hold': 'hold', '--move': 'move', '--build-up': 'buildUp', '--fps': 'fps', '--seconds': 'seconds', '--width': 'width', '--height': 'height', '--style': 'style', '--to': 'to', '--every': 'every', '--overwrite': 'overwrite', '--loop': 'loop' };
  for (const [flag, key] of Object.entries(names)) if (f[flag] !== undefined) o[key] = f[flag];
  if (!fromIsFile && f['--from'] !== undefined) o.from = f['--from'];
  if (f['--path'] !== undefined) {
    let text;
    try { text = Buffer.from(readIn(f['--path'])).toString('utf8'); o.cameraPath = JSON.parse(text); } catch (e) { if (e instanceof Problem) throw e; throw new Problem(f['--path'] + ' is not a JSON camera path: ' + e.message); }
  }
  const { renderFrames } = await import('./headless/ifc-frames.mjs');
  const { IfcSession } = await import('./headless/ifc.mjs');
  const folder = f['--frames'] === undefined ? null : path.resolve(f['--frames']);
  const movie = f['--movie'] === undefined ? null : path.resolve(f['--movie']);
  if (movie && !fs.existsSync(path.dirname(movie))) throw new Problem('The folder ' + path.dirname(movie) + ' does not exist.');
  let made = false;
  try {
    const bytes = extOf(file) === 'ifc' ? readIn(file) : await packagedIfc(file);
    const session = await IfcSession.open(bytes, file);
    const r = await renderFrames(session, o, {
      folder, movie,
      check: (p) => {
        if (folder && path.dirname(p) === folder && !made) { fs.mkdirSync(folder, { recursive: true }); made = true; }
        return p;
      },
      write: writeFileAtomic,
      progress: (i, n, ms) => { if (i === 1 || i === n || i % 25 === 0) process.stderr.write('frame ' + i + ' of ' + n + (i === 1 && n > 1 && ms ? ' (about ' + Math.ceil(ms * (n - 1) / 1000) + ' s more)' : '') + '\n'); },
    });
    out.json = { ok: true, from_file: file, ...r };
    out.text.push(r.frames + ' frame' + (r.frames === 1 ? '' : 's') + ' of ' + r.width + ' x ' + r.height + ' (' + r.style + '), ' + r.elements + ' elements.');
    if (folder) out.text.push('Wrote ' + r.wrote + ' frame' + (r.wrote === 1 ? '' : 's') + ' to ' + folder + (r.kept ? ', ' + r.kept + ' already there.' : '.'));
    if (r.movie) out.text.push('Wrote ' + r.movie.file + ' (' + r.movie.type + ', ' + r.movie.frames + ' frames at ' + r.movie.framesPerSecond + ' a second, ' + kb(r.movie.bytes) + ').');
    for (const n of r.notes) out.text.push('  ' + n);
    return 0;
  } catch (e) {
    if (e.usage) throw new Usage(e.message);
    if (e instanceof Problem || e instanceof Usage) throw e;
    throw new Problem(e.message);
  }
}

async function openModel(p) {
  if (extOf(p) !== 'ifc') throw new Usage('A model is an .ifc file: ' + p);
  const { IfcSession } = await import('./headless/ifc.mjs');
  try { return await IfcSession.open(readIn(p), p); } catch (e) { if (e instanceof Problem) throw e; throw new Problem(e.message); }
}

/** The STEP text of a zipped IFC (.ifczip) or an IFC written as XML (.ifcxml), by BimCraft's own readers. */
async function packagedIfc(p) {
  const { load } = await import('./headless/apps.mjs');
  let name = path.basename(p), data = readIn(p);
  if (isIfcJson(p)) return new TextEncoder().encode((await load('bimcraft', 'ifc/json.js')).ifcJsonToStep(new TextDecoder().decode(data), { name: name.replace(/\.[^.]+$/, '') }).text);
  if (ifcDbOf(p)) return new TextEncoder().encode((await (await ifcDbReader(p, load))(data)).text);
  if (extOf(p) === 'ifczip') ({ name, data } = await (await load('bimcraft', 'ifc-pack.js')).unpackIfcZip(data));
  if (!/\.ifcxml$/i.test(name)) return data;
  const xml = new TextDecoder().decode(data), opt = { name: name.replace(/\.[^.]+$/, '') };
  const two = await load('bimcraft', 'ifcxml2x3-read.js');   // the IFC2x3 form of ifcXML (root iso_10303_28)
  if (two.isIfcxml2x3(xml.slice(0, 4000))) return new TextEncoder().encode(two.ifcxml2x3ToStep(xml, opt).text);
  return new TextEncoder().encode((await load('bimcraft', 'ifcxml-read.js')).ifcxmlToStep(xml, opt).text);
}

/** 'sqlite' or 'hdf5' when `p` is named as IFC held in one of them. */
const ifcDbOf = (p) => ({ sqlite: 'sqlite', sqlite3: 'sqlite', db: 'sqlite', h5: 'hdf5', hdf5: 'hdf5' })[extOf(p)] || null;
const ifcDbReader = async (p, load) => (ifcDbOf(p) === 'sqlite' ? (await load('bimcraft', 'ifc-sqlite.js')).ifcSqliteToStep : (await load('bimcraft', 'ifc-hdf5.js')).ifcHdf5ToStep);
const DB_WHY = { 'ifcdb.err.notsqlite': 'it is not a SQLite database', 'ifcdb.err.nothdf': 'it is not an HDF5 file', 'ifcdb.err.notifc': 'it is a database, but not one that holds an IFC model in the layout BimCraft reads', 'ifcdb.err.h5notifc': 'it is an HDF5 file, but not one that holds an IFC model in the layout BimCraft reads', 'ifcdb.err.damaged': 'the file is damaged and could not be read' };
const dbWhy = (e) => DB_WHY[e.code] || e.code + (e.vars ? ' (' + Object.values(e.vars).join(', ') + ')' : '');

/** IFC → IFC in SQLite or HDF5, and back to .ifc (ifc-sqlite.js, ifc-hdf5.js). */
/** MW.1063: a CityJSON city model (.cityjson, or a .json that says "CityJSON" at its top) */
function isCityJson(p) {
  if (extOf(p) === 'cityjson') return true;
  if (extOf(p) !== 'json' || !fs.existsSync(p) || !fs.statSync(p).isFile()) return false;
  const fd = fs.openSync(p, 'r'), head = Buffer.alloc(65536);
  try { return /"type"\s*:\s*"CityJSON"/.test(head.toString('utf8', 0, fs.readSync(fd, head, 0, head.length, 0))); } finally { fs.closeSync(fd); }
}
async function convertCityJson(file, target, f, out) {
  const mode = f['--buildings'] === undefined ? 'masses' : f['--buildings'];
  if (mode !== 'masses' && mode !== 'surfaces') throw new Usage('--buildings is masses or surfaces.');
  const { load } = await import('./headless/apps.mjs');
  let r;
  try { r = (await load('bimcraft', 'cityjson-mass.js')).cityjsonToModel(Buffer.from(readIn(file)).toString('utf8'), { title: path.basename(file).replace(/(\.city)?\.(city)?json$/i, ''), buildings: mode }); } catch (e) {
    if (e instanceof Usage || e instanceof Problem) throw e;
    const words = { 'cityjson.err.json': 'the file is not valid JSON', 'cityjson.err.notcityjson': 'it is not a CityJSON file (no "type": "CityJSON", CityObjects and vertices)', 'cityjson.err.empty': 'the model holds no city object with surface geometry' };
    throw new Problem(file + ': ' + (words[e.code] || e.message));
  }
  const bytes = new TextEncoder().encode(r.text);
  writeFileAtomic(path.resolve(target), bytes);
  const notes = r.issues.map((i) => i.n + ' × ' + i.key + (i.names ? ' (' + i.names + ')' : ''));
  out.json = { ok: true, from: file, out: path.resolve(target), format: 'IFC4', buildings: mode, masses: r.masses, objects: r.facts.objects, classes: r.facts.counts, bytes: bytes.length, notes };
  out.text.push('Wrote ' + target + ' (IFC4, ' + kb(bytes.length) + '): ' + r.facts.objects + ' city objects (' + r.facts.counts + '), buildings as ' + mode + '.', ...notes.map((n) => '  ' + n));
  return 0;
}

async function convertIfcDb(file, target, out) {
  const { load } = await import('./headless/apps.mjs');
  const kind = ifcDbOf(target);
  let r;
  try {
    if (kind) {
      if (!['ifc', 'ifczip', 'ifcxml'].includes(extOf(file))) throw new Usage('cadcraft convert <model.ifc> <out.sqlite|.h5>');
      const bytes = extOf(file) === 'ifc' ? readIn(file) : await packagedIfc(file);
      r = kind === 'sqlite' ? await (await load('bimcraft', 'ifc-sqlite.js')).stepToIfcSqlite(bytes) : await (await load('bimcraft', 'ifc-hdf5.js')).stepToIfcHdf5(bytes);
      fs.writeFileSync(path.resolve(target), r.data);
    } else {
      if (extOf(target) !== 'ifc') throw new Usage('cadcraft convert <model.sqlite|.h5> <out.ifc>');
      r = await (await ifcDbReader(file, load))(readIn(file));
      fs.writeFileSync(path.resolve(target), r.text);
    }
  } catch (e) {
    if (e instanceof Usage || e instanceof Problem) throw e;
    throw new Problem(file + ': ' + (e.code ? dbWhy(e) : e.message));
  }
  const notes = (r.issues || []).map((i) => i.n + ' × ' + i.what + ' left out');
  const bytes = fs.statSync(path.resolve(target)).size;
  out.json = { ok: true, from: file, out: path.resolve(target), format: kind ? 'IFC ' + kind : 'IFC', schema: r.schema, entities: r.entities, bytes, notes };
  out.text.push('Wrote ' + target + ' (' + r.schema + ', ' + r.entities + ' entities, ' + kb(bytes) + ').', ...notes);
  return 0;
}

/** IFC ↔ IFC as XML, by BimCraft's writers and readers: an IFC2X3 model in the IFC2x3 form of ifcXML, IFC4 and IFC4x3 in theirs. */
async function convertIfcXml(file, target, out) {
  const from = extOf(file), to = extOf(target);
  if (to === 'ifcxml' ? !['ifc', 'ifczip'].includes(from) : to !== 'ifc') throw new Usage('cadcraft convert <model.ifc> <out.ifcxml> and <model.ifcxml> <out.ifc>');
  const { load } = await import('./headless/apps.mjs');
  let r;
  try {
    if (to === 'ifcxml') {
      const bytes = from === 'ifc' ? readIn(file) : await packagedIfc(file);
      r = await (await load('bimcraft', 'ifc-pack.js')).packIfc('ifcxml', bytes, path.basename(file).replace(/\.[^.]+$/, ''));
      fs.writeFileSync(path.resolve(target), r.data);
    } else fs.writeFileSync(path.resolve(target), await packagedIfc(file));
  } catch (e) {
    if (e instanceof Usage || e instanceof Problem) throw e;
    throw new Problem(file + ': ' + (e.code ? e.code + (e.vars?.why ? ' (' + e.vars.why + ')' : '') : e.message));
  }
  const notes = (r?.issues || []).map((i) => i.n + ' × ' + i.what + ' left out (' + i.code + ')');
  const bytes = fs.statSync(path.resolve(target)).size;
  out.json = { ok: true, from: file, out: path.resolve(target), format: to === 'ifcxml' ? 'ifcXML' : 'IFC', bytes, notes };
  out.text.push('Wrote ' + target + ' (' + kb(bytes) + ').', ...notes);
  return 0;
}

/** Is `p` IFC written as JSON (.ifcjson, or a .json whose head says so)? */
function isIfcJson(p) {
  if (extOf(p) === 'ifcjson') return true;
  if (extOf(p) !== 'json' || !fs.existsSync(p) || !fs.statSync(p).isFile()) return false;
  const fd = fs.openSync(p, 'r'), head = Buffer.alloc(65536);
  try { return /"ifcJSON"/i.test(head.toString('utf8', 0, fs.readSync(fd, head, 0, head.length, 0))); } finally { fs.closeSync(fd); }
}

/** IFC ↔ IFC as JSON (cc-ifc's json.js). The JSON is written piece by piece. */
async function convertIfcJson(file, target, f, out) {
  const { load } = await import('./headless/apps.mjs');
  const J = await load('bimcraft', 'ifc/json.js');
  const to = path.resolve(target), tmp = to + '.tmp-' + process.pid;
  const name = path.basename(file).replace(/\.[^.]+$/, '');
  let entities, issues, schema;
  try {
    if (isIfcJson(file)) {
      if (f['--as'] !== undefined || extOf(target) !== 'ifc') throw new Usage('IFC as JSON is converted back to .ifc: cadcraft convert <model.json> <out.ifc>');
      const r = J.ifcJsonToStep(new TextDecoder().decode(readIn(file)), { name: name.replace(/\.ifc$/i, '') });
      ({ entities, issues, schema } = r);
      fs.writeFileSync(tmp, r.text);
    } else {
      if (!['ifc', 'ifczip', 'ifcxml'].includes(extOf(file)) || !['json', 'ifcjson'].includes(extOf(target))) throw new Usage('cadcraft convert <model.ifc> <out.json> --as ifcjson');
      const bytes = extOf(file) === 'ifc' ? readIn(file) : await packagedIfc(file);
      const stats = {}, fd = fs.openSync(tmp, 'w');
      try { for (const piece of J.ifcJsonChunks(bytes, { name }, stats)) fs.writeSync(fd, piece); } finally { fs.closeSync(fd); }
      ({ entities, issues, schema } = stats);
    }
    fs.renameSync(tmp, to);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    if (e instanceof Usage || e instanceof Problem) throw e;
    throw new Problem(file + ': ' + (e.code ? e.code + (e.vars?.why ? ' (' + e.vars.why + ')' : '') : e.message));
  }
  const notes = issues.map((i) => i.n + ' × ' + i.what + ' left out (' + i.code + ')');
  const bytes = fs.statSync(to).size;
  out.json = { ok: true, from: file, out: to, format: extOf(target) === 'ifc' ? 'IFC' : 'ifcJSON', schema, entities, bytes, notes };
  out.text.push('Wrote ' + target + ' (' + schema + ', ' + entities + ' entities, ' + kb(bytes) + ').', ...notes);
  return 0;
}

/** MW.1622: one size of a family, from a family file or a model, as GLB or STEP (headless/family.mjs). */
async function convertFamily(file, target, f, out, famFile) {
  const FAM = await import('./headless/family.mjs');
  const format = extOf(target) === 'glb' ? 'glb' : 'step';
  const args = { family: f['--family'], size: f['--size'], format };
  const bytes = readIn(file);
  let r;
  try {
    if (famFile) r = await FAM.exportFromFamilyDocument(JSON.parse(new TextDecoder().decode(bytes)), args);
    else {
      const { IfcSession } = await import('./headless/ifc.mjs');
      const s = await IfcSession.open(bytes, path.basename(file));
      r = await FAM.exportFromEditor(await s.editor(), args);
    }
  } catch (e) { throw new Problem(path.basename(file) + ': ' + e.message); }
  writeFileAtomic(path.resolve(target), r.bytes);
  const first = r.sizeChosen ? ' No --size given: the first size.' : '';
  out.json = { ok: true, from: file, out: path.resolve(target), format, family: r.family, size: r.size, firstSize: r.sizeChosen, triangles: r.triangles, bodies: r.bodies, sizeMm: r.box, bytes: r.bytes.length };
  out.text.push('Wrote ' + target + ' (' + format.toUpperCase() + ', ' + r.family + ' ' + r.size + ', ' + r.triangles + ' triangles, ' + kb(r.bytes.length) + (format === 'step' ? ', flat faces' : '') + ').' + first);
  return 0;
}

/** A property value as one line of text (values come from the file, so control characters are dropped). */
function cellText(v) {
  if (v === null || v === undefined) return '';
  if (Array.isArray(v)) return v.map(cellText).join(', ');
  if (typeof v === 'object') return 'ref' in v ? '#' + v.ref : 'lower' in v ? cellText(v.lower) + '..' + cellText(v.upper) : Object.entries(v).map(([k, x]) => k + '=' + cellText(x)).join(', ');
  return String(v).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ');
}

const own = (o, key) => Object.keys(o).find((k) => k.toLowerCase() === key.toLowerCase());

/** --show: one column of one element: a column of the listing, Set.Property, an attribute, or a property of any set. */
async function column(s, row, col, cache) {
  const fixed = { id: row.id, guid: row.guid, globalid: row.guid, class: row.class, name: row.name, level: row.storey, storey: row.storey, type: row.type && row.type.name, objecttype: row.objectType };
  if (Object.hasOwn(fixed, col.toLowerCase())) return fixed[col.toLowerCase()] ?? null;
  cache.sets ||= await s.sets(row.id);
  const dot = col.indexOf('.');
  if (dot > 0) {
    const set = own(cache.sets, col.slice(0, dot));
    const k = set && own(cache.sets[set], col.slice(dot + 1));
    return k ? cache.sets[set][k] : null;
  }
  cache.attrs ||= (await s.properties(row.id)).attributes;
  const attr = own(cache.attrs, col);
  if (attr) return cache.attrs[attr];
  for (const vals of Object.values(cache.sets)) { const k = own(vals, col); if (k) return vals[k]; }
  return null;
}

/** --where "Set.Property=value", "Property=value" or "Property~text". */
function condition(text) {
  const m = /^([^=~]+)([=~])(.*)$/s.exec(text);
  if (!m) throw new Usage('--where is Set.Property=value, Property=value or Property~text: ' + text);
  const dot = m[1].indexOf('.');
  return { set: dot > 0 ? m[1].slice(0, dot) : undefined, name: m[1].slice(dot + 1), [m[2] === '=' ? 'equals' : 'contains']: m[3] };
}

/** name=value for --step: a number or true / false as such, anything else as text. */
function stepValue(t) {
  if (t === 'true' || t === 'false') return t === 'true';
  if (/^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/.test(t) && Math.abs(Number(t)) <= Number.MAX_SAFE_INTEGER) return Number(t);
  return t;
}

async function openDrawing(p) {
  const ext = extOf(p);
  if (ext !== 'dwg' && ext !== 'dxf') throw new Usage('Drawings are .dwg or .dxf: ' + p);
  try { return await CadSession.open(readIn(p), p); } catch (e) { if (e instanceof Problem) throw e; throw new Problem('Could not open ' + p + ': ' + e.message); }
}

function targetFormat(out, f) {
  const ext = extOf(out);
  if (!['dwg', 'dxf'].includes(ext)) throw new Usage('The output must end in .dwg or .dxf: ' + out);
  const format = f['--format'] || (ext === 'dxf' ? 'dxf2000' : 'dwg');
  if (!['dwg', 'dxf', ...['2000', '2004', '2007', '2010', '2013', '2018'].flatMap((v) => ['dxf' + v, 'dxf' + v + 'b'])].includes(format)) throw new Usage('--format is dwg, dxf (R12), dxf2000 to dxf2018 (text) or dxf2000b to dxf2018b (binary).');   // ORS3.4
  if ((format === 'dwg') !== (ext === 'dwg')) throw new Usage('--format ' + format + ' writes a .' + (format === 'dwg' ? 'dwg' : 'dxf') + ' file.');
  const version = f['--version'] || (/^dxf2000b?$/.test(format) ? '2000' : '2018');   // ORS3.4: DXF 2000 stays the default for a .dxf
  if (!['2000', '2004', '2007', '2010', '2013', '2018'].includes(String(version).replace(/^R/i, ''))) throw new Usage('--version is 2000, 2004, 2007, 2010, 2013 or 2018.');
  return { format, version: String(version).replace(/^R/i, '') };
}

const kb = (n) => (n < 1024 ? n + ' bytes' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB');

/** MW.1343: publish a .dsd sheet list. Drawings are read from the paths it names, else from the folder the list is in (by file name). */
async function plotDsd(list, target, f, out) {
  const { load } = await import('./headless/apps.mjs');
  const { cadModules } = await import('./headless/cad.mjs');
  await cadModules();
  const D = await load('cadcraft', 'dsd.js'), P = await load('cadcraft', 'publish-list.js');
  const dsd = D.parseDsd(readIn(list));
  if (!dsd.sheets.length) throw new Problem(list + ' holds no sheet list.');
  const here = path.dirname(path.resolve(list)), rows = P.rowsOfDsd(dsd), sources = [], pictures = [], tried = new Set();
  for (const row of rows) {
    for (const ref of [row.dwg, row.setup?.from]) {
      if (!ref || tried.has(ref) || !/\.(dwg|dxf)$/i.test(ref)) continue;
      tried.add(ref);
      const written = path.resolve(here, ref.replace(/\\/g, '/'));
      const found = [written, path.join(here, P.baseName(ref))].find((x) => !/^[\\/]{2}/.test(ref) && fs.existsSync(x) && fs.statSync(x).isFile());
      if (found && !sources.some((x) => x.path === found)) sources.push(P.sourceFromBytes(P.baseName(found), readIn(found), { path: found }));
    }
  }
  for (const dir of new Set([here, ...sources.map((x) => path.dirname(x.path))])) {
    for (const n of fs.readdirSync(dir)) if (/\.(png|jpe?g|bmp|gif|tiff?)$/i.test(n)) pictures.push({ name: n, bytes: readIn(path.join(dir, n)) });
  }
  const each = dsd.target.type === D.TYPE.PDF_EACH || dsd.target.type === D.TYPE.DWF_EACH;
  const { files, report } = await P.publishRows(rows, sources, { mode: each ? 'each' : 'one', bookmarks: dsd.pdf.bookmarks !== false, links: dsd.pdf.links !== false, pictureFiles: pictures, pen: f['--pen'] ? +f['--pen'] : 0.25, ink: f['--color'] ? 'color' : 'mono', name: path.basename(target).replace(/\.pdf$/i, '') });
  if (!files.length) throw new Problem('Nothing was published: ' + report.missing.map((m) => m.sheet + ' (' + m.dwg + ')').join(', '));
  const wrote = files.map((x) => { const to = each ? path.join(path.dirname(path.resolve(target)), x.name) : path.resolve(target); writeFileAtomic(to, x.bytes); return to; });
  out.json = { ok: true, out: wrote, pages: report.pages, bytes: report.bytes, links: report.links, bookmarks: report.bookmarks, missing: report.missing };
  out.text.push('Wrote ' + wrote.join(', ') + ' (' + kb(report.bytes) + '): ' + report.pages + ' pages.' + (report.missing.length ? ' Not published: ' + report.missing.map((m) => m.sheet + ' (' + m.dwg + ')').join(', ') + '.' : ''));
  return 0;
}

/** MW.1370: `cadcraft render --frames`: one line per frame on stderr, an estimate after the first, a summary. */
async function renderFramesCommand(M, file, o, out) {
  let r;
  try {
    r = await M.renderFrames(file, { ...o, write: writeFileAtomic, onFrame: (p) => {
      process.stderr.write('Frame ' + p.number + ' (' + p.index + ' of ' + p.of + ', ' + (p.ms / 1000).toFixed(1) + ' s)\n');
      if (p.index === 1 && p.of > 1) process.stderr.write('About ' + Math.ceil((p.ms * (p.of - 1)) / 1000) + ' s more.\n');
    } });
  } catch (e) { if (e.usage) throw new Usage(e.message); throw new Problem(e.message); }
  const { path: route, format, rebuilt, samples, notes, scene, ...info } = r;
  out.json = { ok: true, file: path.resolve(file), ...info, samples, path: route, notes };
  out.text.push(r.frames + ' frame' + (r.frames === 1 ? '' : 's') + ' of ' + r.width + ' × ' + r.height + ' at ' + r.fps + ' a second' + (route === 'scenes' ? ', along the saved scenes' : '') + ': wrote ' + r.wrote + ' to ' + r.folder + (r.kept ? ', ' + r.kept + ' already there.' : '.'));
  out.err.push(...notes);
  return 0;
}

const commands = {
  /** MW.1726: the content checksum of saved files (verify.mjs). */
  async verify(pos, f, out) {
    if (!pos.length) throw new Usage('cadcraft verify <file…> [--allow-missing]');
    const { verifyFiles, WORDS } = await import('./verify.mjs');
    const { results, code } = await verifyFiles(pos, { allowMissing: !!f['--allow-missing'] });
    out.json = { ok: code === 0, files: results.map((r) => ({ file: path.resolve(r.file), state: r.state, ...(r.why ? { why: r.why } : {}) })) };
    out.text.push(...results.map((r) => r.file + '\t' + WORDS[r.state] + (r.why ? ' (' + r.why + ')' : '')));
    return code;
  },
  /** MW.938: a picture of a ModelCraft model with no window and no graphics card (headless/model.mjs). */
  async render([file, ...rest], f, out) {
    const target = f['-o'], folder = f['--frames'];
    if (folder !== undefined && target !== undefined) throw new Usage('--frames writes a folder of pictures and -o one picture: give one of them.');
    if (!file || rest.length || typeof (folder ?? target) !== 'string' || (folder ?? target) === '') throw new Usage('cadcraft render <model.modelcraft|.gltf|.glb|.obj> (-o <out.png|.exr> | --frames <folder>)');
    if (folder === undefined) { const only = ['--fps', '--from', '--to', '--every', '--overwrite', '--format'].find((k) => f[k] !== undefined); if (only) throw new Usage(only + ' goes with --frames.'); }
    const M = await import('./headless/model.mjs');
    const format = folder === undefined ? extOf(target) : String(f['--format'] ?? 'png');
    if (!M.RENDER_OUTPUTS.includes(format)) throw new Usage(folder === undefined ? 'The picture is written as .png or .exr: ' + target : '--format is png or exr.');
    if (!M.MODEL_INPUTS.includes(extOf(file))) throw new Usage('A model is a .modelcraft, .gltf, .glb or .obj file: ' + file);
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) throw new Problem('There is no file ' + file + '.');
    const num = (k, min, max, whole = true) => { if (f[k] === undefined) return undefined; const n = Number(f[k]); if (!(whole ? /^\d+$/ : /^\d+(\.\d+)?$/).test(String(f[k])) || n < min || n > max) throw new Usage(k + ' is a ' + (whole ? 'whole ' : '') + 'number from ' + min + ' to ' + max + '.'); return n; };
    const o = { format, width: num('--width', 16, M.MAX_SIDE), height: num('--height', 16, M.MAX_SIDE), samples: num('--samples', 1, M.MAX_SAMPLES), seconds: num('--seconds', 0, 86400, false), threads: num('--threads', 1, 64), scene: f['--scene'], ...(f['--no-denoise'] ? { denoise: false } : {}) };
    // MW.1159: the Render dialog's "Denoise on" words; this command has no graphics card, so auto and processor are the same
    const on = f['--denoise-on'];
    if (on !== undefined && !['auto', 'processor', 'card'].includes(on)) throw new Usage('--denoise-on is auto, processor or card.');
    if (on === 'card') o.denoiseOn = 'gpu';
    if (folder !== undefined) return renderFramesCommand(M, file, { ...o, out: folder, fps: num('--fps', 1, 120, false), from: num('--from', 0, 3600, false), to: num('--to', 0, 3600, false), every: num('--every', 1, 100000), overwrite: !!f['--overwrite'] }, out);
    o.onProgress = (p) => process.stderr.write(p.stage === 'denoise' ? 'Smoothing the noise…\n' : 'Sample ' + p.samples + ' of ' + p.of + ' (' + Math.round(p.ms / 1000) + ' s)\n');
    let r;
    try { r = await M.renderModel(file, o); } catch (e) { throw new Problem(e.message); }
    const dest = path.resolve(target);
    if (!fs.existsSync(path.dirname(dest))) throw new Problem('There is no folder ' + path.dirname(dest) + '.');
    writeFileAtomic(dest, r.bytes);
    const { bytes, ...info } = r;
    out.json = { ok: true, file: path.resolve(file), out: dest, bytes: bytes.length, ...info };
    out.text.push(dest + ': ' + r.width + ' × ' + r.height + ', ' + r.samples + ' samples a pixel, ' + (r.ms / 1000).toFixed(1) + ' s' + (r.scene ? ', scene ' + r.scene : ''));
    out.err.push(...r.notes);
    return 0;
  },

  /** The model tools over HTTP (tools/mcp/serve.mjs); returns once it listens, and the server keeps the process running. */
  /** MW.1511: a folder watched; each part's outputs written by the rules in its file (queue.mjs). Lines are printed as they happen. */
  async queue([folder, ...more], f, out) {
    const usage = 'cadcraft queue <folder> [--out <folder>] [--once] [--every <seconds>] [--state <file>] [--dry]  ·  cadcraft queue --run <file>';
    if (more.length || (!folder && !f['--run'])) throw new Usage(usage);
    for (const k of ['-o', '--state', '--run', '--every']) if (f[k] === true || f[k] === '') throw new Usage((k === '-o' ? '--out' : k) + ' needs a value.');
    const every = f['--every'] === undefined ? 5 : Number(f['--every']);
    if (!(every >= 1 && every <= 86400)) throw new Usage('--every is a number of seconds from 1 to 86400. ' + usage);
    const { runQueue } = await import('./queue.mjs');
    try { return await runQueue({ folder, out: f['-o'], once: !!f['--once'], every, state: f['--state'], dry: !!f['--dry'], run: f['--run'], say: (line) => process.stdout.write(line + '\n') }); }
    catch (e) { throw new Problem(e.message); }
  },

  async serve(pos, f, out) {
    if (pos.length) throw new Usage('cadcraft serve takes options only; name folders with --root <folder>.');
    const num = (k, dflt, min, max) => { if (f[k] === undefined) return dflt; const n = Number(f[k]); if (!/^\d+(\.\d+)?$/.test(String(f[k])) || n < min || n > max) throw new Usage(k + ' is a number from ' + min + ' to ' + max + '.'); return n; };
    const S = await import('../mcp/serve.mjs');
    const given = typeof f['--token'] === 'string' ? f['--token'] : process.env.CADCRAFT_SERVE_TOKEN || '';
    if (!given && !f['--print-token']) throw new Usage('cadcraft serve needs a token: --print-token makes one and shows it, --token <t> or the CADCRAFT_SERVE_TOKEN variable gives your own.');
    if (given && given.length < 16) throw new Usage('The token needs at least 16 characters.');
    const port = num('--port', S.DEFAULT_PORT, 0, 65535);
    if (!Number.isInteger(port)) throw new Usage('--port is a whole number.');
    const host = typeof f['--host'] === 'string' ? f['--host'] : '127.0.0.1';
    const roots = f['--root'] || [];
    const allow = String(f['--allow'] || 'read').split(',').map((x) => x.trim()).filter(Boolean);
    const A = await import('../mcp/ask.mjs');
    let level;
    try { level = A.askLevel({ ask: f['--ask'], over: f['--ask-over'] }, process.env); } catch (e) { throw new Usage(e.message); }
    let srv;
    try {
      srv = await S.startServer({ roots, allow, host, ask: level, port, token: given || S.randomToken(), cors: f['--cors'] || [], timeout: num('--timeout', 120, 1, 3600), maxBody: num('--max-body', 200, 0.001, 2000), maxStore: num('--max-store', 1024, 0.001, 100000) });
    } catch (e) { throw new Problem(e.code === 'EADDRINUSE' ? 'Port ' + port + ' is already in use; give another with --port.' : e.message); }
    const stop = () => { srv.close().finally(() => process.exit(0)); };
    process.once('SIGINT', stop); process.once('SIGTERM', stop);
    out.json = { ok: true, url: srv.url, port: srv.port, allow, ...(level ? { ask: A.NAMES[level.mode], askOver: level.over } : {}), roots: roots.map((r) => path.resolve(r)), ...(given ? {} : { token: srv.token }) };
    out.text.push('Listening on ' + srv.url + ' (permissions: ' + allow.join(', ') + '; ' + (roots.length ? 'folders: ' + roots.map((r) => path.resolve(r)).join(', ') : 'no folders of yours, uploads only') + (level ? '; ask: ' + A.describeLevel(level) : '') + ')');
    if (!given) out.text.push('Token: ' + srv.token);
    out.text.push('Stop with Ctrl+C.');
    if (!['127.0.0.1', '::1', 'localhost'].includes(host)) out.err.push('note: ' + host + ' can be reached from other machines, and HTTP is not encrypted: put it behind a proxy with TLS, or keep it on a private network.');
    return 0;
  },

  /** 0.14 MW.432: an IFC fix-up (cc-ifc fixups.js, the engine BimCraft's IFC fix-ups panel runs) or a saved set, on IFC files; the source is never written. */
  async fixup(pos, f, out) {
    if (pos.length < 3) throw new Usage('cadcraft fixup <set.json|fix-up id> <in.ifc…> <out.ifc|folder> [--inputs \'{"storey":"Level 2"}\'] [--overwrite]');
    const [what, ...rest] = pos, target = rest.pop(), ins = rest;
    const { libDir } = await import('./headless/apps.mjs');
    const eng = await import(pathToFileURL(path.join(libDir('ifc'), 'fixups.js')).href);
    const files = ins.map((p) => { if (!fs.existsSync(p)) throw new Error(p + ': no such file.'); return { name: path.basename(p), bytes: new Uint8Array(fs.readFileSync(p)) }; });
    let inputs = {};
    if (f['--inputs']) { try { inputs = JSON.parse(f['--inputs']); } catch (e) { throw new Usage('--inputs is a JSON object.'); } }
    if (['--place', '--places-from', '--by-map', '--units'].some((k) => f[k] !== undefined)) {
      if (what !== 'merge') throw new Usage('--place, --places-from, --by-map and --units go with: cadcraft fixup merge');
      if (f['--by-map'] && (f['--place'] || f['--places-from'])) throw new Usage('--by-map uses each file\'s own map conversion: leave out --place and --places-from.');
      const unit = { mm: 0.001, cm: 0.01, m: 1, in: 0.0254, ft: 0.3048 }[f['--units'] ?? 'm'];
      if (!unit) throw new Usage('--units is mm, cm, m, in or ft.');
      const typed = (f['--place'] || []).map((v) => {
        const m = /^(.+)=([^=]+)$/.exec(String(v)), n = m ? m[2].split(',').map((x) => (x.trim() === '' ? NaN : Number(x))) : [];
        if (!m || n.length !== 4 || !n.every(Number.isFinite)) throw new Usage('--place <file>=<x>,<y>,<z>,<turn>');
        return { file: path.basename(m[1]), kind: 'model', x: n[0] * unit, y: n[1] * unit, z: n[2] * unit, turn: n[3], size: 0, hash: '' };
      });
      let kept = [];
      if (f['--places-from'] !== undefined) {
        const host = f['--places-from'];
        if (!fs.existsSync(host)) throw new Error(host + ': no such file.');
        kept = eng.placeRecords(new Uint8Array(fs.readFileSync(host)), path.basename(host)).filter((r) => r.kind === 'model');
        if (!kept.length) { out.json = { ok: false, refused: { code: 'fixup.merge.places.none', file: path.basename(host) } }; out.err.push('refused: fixup.merge.places.none ' + path.basename(host) + ' holds no kept places.'); return 1; }
      }
      inputs.records = [...typed, ...kept];
      inputs.typed = typed.map((r) => r.file);
      if (f['--by-map']) inputs.byMap = true;
    }
    let r;
    if (/\.json$/i.test(what) && fs.existsSync(what)) {
      const set = eng.parseSet(fs.readFileSync(what, 'utf8'));
      if (set.error) throw new Error(what + ': not a fix-up set file.');
      r = eng.runSet(set, files);
    } else r = eng.run(what, files, inputs);
    if (!r.ok) { out.json = { ok: false, refused: r.refused }; out.err.push('refused: ' + r.refused.code + ' ' + JSON.stringify(r.refused)); return 1; }
    const lines = r.report.lines.map((l) => l.code + ' ' + JSON.stringify(Object.fromEntries(Object.entries(l).filter(([k]) => k !== 'code'))));
    if (!r.files.length || r.none) { out.json = { ok: true, written: [], report: r.report.lines }; out.text.push('nothing to change', ...lines); return 0; }
    const several = r.files.length > 1;
    const written = [];
    if (several) fs.mkdirSync(target, { recursive: true });
    for (const o of r.files) {
      const dest = path.resolve(several ? path.join(target, o.name) : target);
      if (ins.some((p) => path.resolve(p) === dest) && !f['--overwrite']) throw new Error(dest + ' is a source file: give another name (or --overwrite).');
      if (fs.existsSync(dest) && !f['--overwrite']) throw new Error(dest + ' exists: --overwrite replaces it.');
      writeFileAtomic(dest, o.bytes); written.push(dest);
    }
    out.json = { ok: true, written, report: r.report.lines };
    out.text.push(...written.map((w) => 'wrote ' + w), ...lines);
    return 0;
  },
  async merge([base, ours, theirs], f, out) {   // 0.8 DC.27: tools/cli/merge.mjs is the same code with git's argument order
    if (!base || !ours || !theirs) throw new Usage('cadcraft merge <base> <ours> <theirs> [-o <out>]');
    const { spawnSync } = await import('node:child_process');
    const r = spawnSync(process.execPath, [new URL('./merge.mjs', import.meta.url).pathname, base, ours, theirs, ...(f['-o'] || f['--out'] ? ['--out', f['-o'] || f['--out']] : [])], { encoding: 'utf8', windowsHide: true });
    if (r.stdout) out.text.push(r.stdout.trimEnd());
    if (r.status === 2) throw new Problem((r.stderr || 'The files could not be merged.').trim());
    out.json = { ok: r.status === 0, conflicts: r.status === 1 };
    return r.status === 0 ? 0 : 1;
  },
  /** MW.909: the elements of an IFC model, one line each. */
  async query([file, ...more], f, out) {
    if (!file || more.length) throw new Usage('cadcraft query <model.ifc…> [--class IfcWall] [--level <name>] [--name <text>] [--where <Set.Property=value>]… [--show <columns>] [--limit 100] [--offset 0] [--all] [--csv <out.csv>]');
    const count = (k, dflt) => { if (f[k] === undefined) return dflt; if (!/^\d+$/.test(String(f[k]))) throw new Usage(k + ' is a whole number, 0 or more.'); return Number(f[k]); };
    const csv = f['--csv'];
    let limit = count('--limit', csv !== undefined ? 0 : 100);
    if (f['--all'] || limit === 0) limit = Infinity;
    const offset = count('--offset', 0);
    const where = (f['--where'] || []).map(condition);
    const show = f['--show'] === undefined ? [] : String(f['--show']).split(',').map((x) => x.trim()).filter(Boolean);
    if (csv !== undefined && (!csv || path.resolve(String(csv)) === path.resolve(file) || /\.ifc$/i.test(String(csv)))) throw new Usage('--csv needs a file name of its own, e.g. walls.csv.');
    const s = await openModel(file);
    if (f['--level'] !== undefined) {
      const levels = s.summary().storeys.map((x) => x.name);
      if (!levels.some((n) => String(n || '').toLowerCase() === String(f['--level']).toLowerCase())) throw new Problem('There is no level "' + f['--level'] + '" in ' + path.basename(file) + '; its levels are ' + (levels.map((n) => '"' + cellText(n) + '"').join(', ') || 'none') + '.');
    }
    let r;
    try { r = await s.query({ cls: f['--class'], storey: f['--level'], name: f['--name'], property: where, offset, limit }); } catch (e) { throw new Problem(e.message); }
    const elements = [];
    for (const row of r.elements) {
      if (!show.length) { elements.push(row); continue; }
      const cache = {}, values = {};
      for (const c of show) values[c] = await column(s, row, c, cache);
      elements.push({ ...row, values });
    }
    const cells = (x) => [x.id, x.guid, x.class, x.name, x.storey, ...show.map((c) => x.values[c])];
    let wrote = null;
    if (csv !== undefined) {
      const { load } = await import('./headless/apps.mjs');
      const { csvCell } = await load('bimcraft', 'util.js');
      // numbers stay numbers (a negative one is not a formula); text goes through the apps' guard
      const one = (v) => (typeof v === 'number' ? String(v) : csvCell(cellText(v)));
      const lines = [['id', 'GlobalId', 'class', 'name', 'level', ...show], ...elements.map(cells)];
      wrote = path.resolve(String(csv));
      writeFileAtomic(wrote, new TextEncoder().encode('\ufeff' + lines.map((l) => l.map(one).join(',')).join('\r\n') + '\r\n'));
    }
    out.json = { ok: true, total: r.total, offset, elements, ...(wrote ? { csv: wrote } : {}) };
    out.text.push(...elements.map((x) => cells(x).map((v, i) => (i === 0 ? '#' + v : cellText(v))).join('\t')), elements.length + ' of ' + r.total + (wrote ? '; wrote ' + String(csv) : ''));
    return 0;
  },

  /** MW.1666: IFC models against IDS files with no window, by the window's checker and report writer. Exit 0 all pass, 1 some fail, 2 a file unreadable. */
  async ids(args, f, out) {
    const use = 'cadcraft ids <model.ifc…> <rules.ids…> [--json | --csv] [--html <out.html>] [--xlsx <out.xlsx>] [--only failed]';
    const models = args.filter((a) => extOf(a) === 'ifc'), rules = args.filter((a) => ['ids', 'xml'].includes(extOf(a)));
    if (!models.length || !rules.length || models.length + rules.length !== args.length) throw new Usage(use);
    if (f['--only'] !== undefined && f['--only'] !== 'failed') throw new Usage('--only takes the word failed.');
    const failedOnly = f['--only'] === 'failed';
    const many = models.length * rules.length > 1;
    const reports = [];
    for (const [flag, ext] of [['--html', 'html'], ['--xlsx', 'xlsx']]) {
      if (f[flag] === undefined) continue;
      if (!f[flag] || extOf(String(f[flag])) !== ext) throw new Usage(flag + ' needs a file name ending in .' + ext + '.');
      reports.push([ext, String(f[flag])]);
    }
    const B = await import('./headless/bim-check.mjs');
    const { load } = await import('./headless/apps.mjs');
    const { csvCell } = await load('bimcraft', 'util.js');
    const checks = [], csv = [['model', 'ids', 'specification', 'result', 'class', 'name', 'GlobalId', 'requirement', 'found']], taken = new Set();
    let bad = false, fail = false;
    const unreadable = (file, e) => { bad = true; out.err.push('cadcraft: ' + file + ': ' + e.message); checks.push({ file, ok: false, error: e.message }); };
    const texts = [];
    for (const r of rules) { try { texts.push([r, new TextDecoder().decode(readIn(r))]); } catch (e) { unreadable(r, e); } }
    for (const m of models) {
      let s;
      try { s = await openModel(m); } catch (e) { unreadable(m, e); continue; }
      for (const [r, text] of texts) {
        let c;
        try { c = await B.checkIdsText(s, text); } catch (e) { unreadable(r, e); continue; }
        const res = c.result, rows = B.failureRows(res);
        const na = res.specs.filter((x) => x.status === 'pass' && !x.applicable).length;
        if (res.counts.fail) fail = true;
        const written = [];
        for (const [ext, name] of reports) {
          let to = path.resolve(name);
          if (many) to = to.slice(0, -ext.length - 1) + '-' + path.basename(m).replace(/\.[^.]+$/, '') + '-' + path.basename(r).replace(/\.[^.]+$/, '') + '.' + ext;
          if (to === path.resolve(m) || to === path.resolve(r) || taken.has(to)) throw new Usage('Two files would be written to ' + to + '.');
          taken.add(to);
          try { writeFileAtomic(to, await B.idsReport(c, { model: path.basename(m), file: path.basename(r), format: ext })); written.push(to); } catch (e) { bad = true; out.err.push('cadcraft: ' + to + ' could not be written: ' + e.message); }
        }
        const specs = res.specs.filter((x) => !failedOnly || x.status === 'fail');
        const counts = { specifications: res.counts.specs, passed: res.counts.pass - na, failed: res.counts.fail, notApplicable: na, objectsApplicable: res.counts.applicable, failingObjects: res.counts.failedElements };
        checks.push({ file: m, ids: r, ok: !res.counts.fail, schema: res.schema, counts,
          specifications: specs.map((x) => ({ name: x.name || '#' + (x.index + 1), result: x.status === 'fail' ? 'fail' : x.applicable ? 'pass' : 'not applicable', applicable: x.applicable, passed: x.passed, failed: x.failed })),
          failures: rows, ...(written.length ? { reports: written } : {}) });
        out.text.push(path.basename(m) + ' against ' + path.basename(r) + ' (' + res.schema + '): ' + counts.passed + ' passed, ' + counts.failed + ' failed, ' + counts.notApplicable + ' not applicable of ' + counts.specifications + ' specifications; ' + counts.failingObjects + ' failing object' + (counts.failingObjects === 1 ? '' : 's') + '.');
        for (const x of specs) {
          const word = x.status === 'fail' ? 'FAIL' : x.applicable ? 'PASS' : 'N/A ';
          out.text.push(word + '  ' + cellText(x.name || '#' + (x.index + 1)) + ': ' + x.applicable + ' applicable, ' + x.passed + ' passed, ' + x.failed + ' failed' + (x.specFailure ? ' (no object matched a required specification)' : ''));
          const mine = rows.filter((w) => w.specIndex === x.index);
          for (const w of mine.slice(0, 200)) out.text.push('      ' + [w.guid || '-', w.class, cellText(w.name) || '(no name)'].join('  ') + ': ' + w.failed.map((q) => cellText(q.requirement) + (q.found.length ? ' (found ' + q.found.map(cellText).join(', ') + ')' : '')).join('; '));
          if (x.failed > 200) out.text.push('      … ' + (x.failed - 200) + ' more: use --json, --csv or a report');
        }
        if (written.length) out.text.push('Wrote ' + written.join(', '));
        for (const w of rows) if (!failedOnly || res.specs[w.specIndex]?.status !== 'pass') for (const q of w.failed) csv.push([path.basename(m), path.basename(r), w.spec, 'fail', w.class || '', w.name || '', w.guid || '', q.requirement, q.found.join(', ')]);
        for (const x of res.specs) if (x.status === 'fail' && !rows.some((w) => w.specIndex === x.index)) csv.push([path.basename(m), path.basename(r), x.name || '#' + (x.index + 1), 'fail', '', '', '', 'no object matched a required specification', '']);
      }
    }
    const code = bad ? 2 : fail ? 1 : 0;
    out.json = { ok: code === 0, checks };
    if (f['--csv']) out.text = [csv.map((l) => l.map((v) => csvCell(cellText(v))).join(',')).join('\r\n')];
    return code;
  },

  /** MW.1666: one query line, or a plain sum, answered on a model with no window. Exit 0, or 2 when the line cannot be read. */
  async eval([file, line, ...more], f, out) {
    if (!file || line === undefined || more.length) throw new Usage('cadcraft eval <model.ifc> "<line>" [--csv | --json]');
    const B = await import('./headless/bim-check.mjs');
    let r;
    try { r = await B.runLine(await openModel(file), line); } catch (e) { if (e instanceof Usage) throw e; r = { ok: false, message: e.message }; }
    if (!r.ok) { out.json = { ok: false, error: r.message }; out.err.push('cadcraft: ' + r.message); return 2; }
    const res = r.res, columns = res.columns.map((c) => c.label);
    out.json = { ok: true, columns, column_kinds: res.columns.map((c) => c.kind), rows: res.rows, total: res.total, returned: res.rows.length, truncated: res.truncated };
    if (f['--csv']) out.text.push((await B.lineCsv(res)).replace(/\r\n$/, ''));
    else {
      const cells = [columns, ...res.rows.map((x) => x.map((v) => cellText(v)))].map((x) => x.map(String));
      const widths = columns.map((_, i) => cells.reduce((w, x) => Math.max(w, x[i].length), 0));
      out.text.push(...cells.map((x) => x.map((v, i) => (res.columns[i].kind === 'number' ? v.padStart(widths[i]) : v.padEnd(widths[i]))).join('  ').trimEnd()));
      out.text.push(res.rows.length + ' row' + (res.rows.length === 1 ? '' : 's') + (res.truncated ? ' of ' + res.total : ''));
    }
    return 0;
  },

  /** MW.909: one element's attributes, property sets and quantities. */
  async props([file, what, ...more], f, out) {
    if (!file || !what || more.length) throw new Usage('cadcraft props <model.ifc> <#id|id|GlobalId>');
    const s = await openModel(file);
    const byId = what.length !== 22 && /^#?\d+$/.test(what);
    const id = byId ? Number(what.replace('#', '')) : s.byGuid(what);
    if (id === null || !s.f.type(id)) throw new Problem('There is no element ' + (byId ? '#' + id : 'with GlobalId ' + what) + ' in ' + path.basename(file) + '.');
    const p = await s.properties(id);
    out.json = { ok: true, ...p };
    out.text.push(['#' + p.id, p.class, JSON.stringify(cellText(p.name)), p.guid || '', p.storey ? 'on ' + cellText(p.storey) : ''].filter(Boolean).join('  '));
    if (p.type) out.text.push('Type: #' + p.type.id + '  ' + p.type.class + '  ' + JSON.stringify(cellText(p.type.name)));
    const block = (title, vals) => {
      out.text.push(title);
      for (const [k, v] of Object.entries(vals)) if (v !== null && v !== undefined) out.text.push('  ' + cellText(k) + ': ' + cellText(v));
    };
    block('Attributes', p.attributes);
    for (const [name, vals] of Object.entries(p.propertySets)) block(cellText(name), vals);
    for (const [name, vals] of Object.entries(p.typePropertySets)) block(cellText(name) + ' (from the type)', vals);
    return 0;
  },

  async info([file], f, out) {
    if (!file) throw new Usage('cadcraft info <file>');
    const ext = extOf(file), lower = file.toLowerCase();
    if (ext === 'dwg' || ext === 'dxf') {
      const s = await openDrawing(file);
      const d = s.describe();
      out.json = d;
      out.text.push(d.name + ': ' + d.format, d.objects + ' objects on ' + d.layers.length + ' layers; units ' + d.units.insunits + ', ' + d.units.lengthFormat.toLowerCase() + ' lengths');
      if (d.extents) out.text.push('Extents ' + [d.extents.minX, d.extents.minY].join(', ') + ' to ' + [d.extents.maxX, d.extents.maxY].join(', '));
      out.text.push('By type: ' + Object.entries(d.byType).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ' ' + v).join(', '));
      if (d.layouts.length) out.text.push('Sheets: ' + d.layouts.map((l) => l.name + (l.paper ? ' (' + l.paper.w + ' × ' + l.paper.h + ' ' + l.paper.unit + ')' : '')).join(', '));
      const used = d.blocks.filter((b) => b.uses);
      if (d.blocks.length) out.text.push('Blocks: ' + d.blocks.length + ' (' + used.length + ' used)');
      for (const n of d.notes) out.text.push('  ' + n);
      return 0;
    }
    if (/\.partcraft\.json$/.test(lower)) {   // 0.7 AS.4: a PartCraft part, built by its mesh kernel
      const PT = await import('./headless/part.mjs');
      let s;
      try { s = await PT.PartSession.open(readIn(file), file); } catch (e) { throw new Problem(e.message); }
      const d = (await PT.partModules()).A.describePart(s.part, s.regen());
      out.json = d;
      out.text.push(d.name + ': PartCraft part, ' + d.features + ' features (' + Object.entries(d.byType).map(([k, v]) => k + ' ' + v).join(', ') + ')' + (d.material ? ', ' + d.material.name : ''));
      if (d.solid) out.text.push('Solid: ' + d.solid.volume + ' mm³, ' + d.solid.bodies + ' bod' + (d.solid.bodies === 1 ? 'y' : 'ies') + ', ' + d.solid.triangles + ' triangles (mesh kernel)');
      if (d.parameters) out.text.push(d.parameters + ' parameters, ' + d.equations + ' equations' + (d.configurations ? '; configurations ' + d.configurations.names.join(', ') : ''));
      for (const f of d.failing) out.text.push('  failing: ' + f.name + (f.message ? ': ' + f.message : ''));
      return d.failing.length ? 1 : 0;
    }
    if (/\.civilcraft(\.json)?$/.test(lower)) {   // 0.7 AS.3: a CivilCraft project   // DC.130: .civilcraft is the app's file name now; the older .civilcraft.json still reads
      const C = await import('./headless/civil.mjs');
      let s;
      try { s = await C.CivilSession.open(readIn(file), file); } catch (e) { throw new Problem(e.message); }
      const tools = (await C.civilModules()).civilTools({ project: () => s.project });
      const d = tools.find((t) => t.name === 'site_describe').run({});
      out.json = { ...d, notes: s.notes };
      out.text.push(d.name + ': CivilCraft project, units ' + d.units + (d.crs && d.crs.name ? ', ' + d.crs.name : ''));
      out.text.push(d.points.count + ' points (' + d.points.groups.map((g) => g.group + ' ' + g.count).join(', ') + ')');
      if (d.surfaces.existingGround) out.text.push('Existing ground: ' + d.surfaces.existingGround.triangles + ' triangles, z ' + d.surfaces.existingGround.minZ + ' to ' + d.surfaces.existingGround.maxZ);
      if (d.alignments.length) out.text.push('Alignments: ' + d.alignments.map((a) => a.name + (a.ok ? ' (' + a.length + ')' : ' (cannot be built)')).join(', '));
      out.text.push('Pads ' + d.pads + ', parcels ' + d.parcels + (d.network ? ', network ' + d.network.name + ': ' + d.network.structures + ' structures, ' + d.network.pipes + ' pipes' : ''));
      return 0;
    }
    if (ext === 'ifc' || ext === 'ifczip' || ext === 'ifcxml' || isIfcJson(file) || ifcDbOf(file)) {
      const { IfcSession } = await import('./headless/ifc.mjs');
      let s;
      try { s = await IfcSession.open(ext === 'ifc' ? readIn(file) : await packagedIfc(file), file); } catch (e) { throw new Problem(String(e.code || '').startsWith('ifcdb.') ? file + ': ' + dbWhy(e) : e.message); }
      const d = s.summary();
      out.json = d;
      out.text.push(path.basename(file) + ': ' + d.schema + (d.application ? ', from ' + d.application : '') + (d.project ? ', project "' + d.project.name + '"' : ''));
      out.text.push(d.elements + ' elements; storeys: ' + (d.storeys.map((x) => x.name + ' (' + x.elements + ')').join(', ') || 'none'));
      out.text.push('Classes: ' + Object.entries(d.classes).map(([k, v]) => k + ' ' + v).join(', '));
      return 0;
    }
    if (lower.endsWith('.takeoff.json') || lower.endsWith('.takeoffcraft')) {   // DC.130: the app's new file name or the older one
      const { TakeoffSession } = await import('./headless/takeoff.mjs');
      let s;
      try { s = await TakeoffSession.open(readIn(file), file); } catch (e) { throw new Problem(e.message); }
      const sum = s.summary(), q = s.quantities(), e = s.estimate();
      out.json = { ...sum, quantities: q.items, estimate: e };
      out.text.push(sum.name + ': ' + sum.items + ' items, ' + sum.marks + ' marks on ' + sum.files.map((x) => x.name).join(', '));
      for (const it of q.items) out.text.push('  ' + it.name + ': ' + it.quantity + ' ' + it.unit + (it.unscaledMarks ? ' (+ ' + it.unscaledMarks + ' unscaled mark' + (it.unscaledMarks === 1 ? '' : 's') + ' not counted)' : ''));
      out.text.push('Estimate: ' + e.total + (e.incomplete ? ' (incomplete)' : ''));
      return 0;
    }
    if (ext === 'pdf') {
      const { MarkupSession } = await import('./headless/markup.mjs');
      let s;
      try { s = await MarkupSession.open(readIn(file), file); } catch (e) { throw new Problem(e.message); }
      const sh = s.sheets(), m = s.markups({ limit: 100000 });
      out.json = { sheets: sh, markups: m.markups, total: m.total };
      out.text.push(path.basename(file) + ': ' + sh.length + ' sheet' + (sh.length === 1 ? '' : 's') + ', ' + m.total + ' markup' + (m.total === 1 ? '' : 's'));
      for (const x of sh) out.text.push('  ' + x.sheet + ': ' + x.markups + ' markup' + (x.markups === 1 ? '' : 's'));
      return 0;
    }
    throw new Usage('cadcraft info reads .dwg, .dxf, .ifc, .ifczip, .ifcxml, IFC as JSON, in SQLite or HDF5, .takeoff.json, .civilcraft.json, .partcraft.json and .pdf files.');
  },

  async run([script, file, batchOut, batchText], f, out) {   // batchOut, batchText: set by batchJobs when several drawings run in one call
    if (!script || !file) throw new Usage('cadcraft run <script.scr|.lsp> <drawing> (-o <out> | --in-place)');
    const target = batchOut || f['-o'] || (f['--in-place'] ? file : null);
    if (!target) throw new Usage('Say where to write the result: -o <out.dwg|.dxf>, or --in-place.');
    const tf = targetFormat(target, f);
    const text = batchText ?? new TextDecoder().decode(readIn(script));
    const s = await openDrawing(file);
    const lisp = /\.(lsp|lisp)$/i.test(script);
    const r = lisp ? await s.runLisp(text, { name: path.basename(script) }) : await s.run(text, { label: 'SCRIPT' });   // a .scr reads as typed: a space is Enter
    const saved = s.save(tf.format, { version: tf.version });
    const failed = !!r.error || (!!batchOut && !!r.waiting);   // in a batch, a script that stops for input fails that drawing
    if (!r.error && failed) r.error = 'the script stopped while ' + r.waiting.command + ' was waiting: ' + r.waiting.prompt;
    if (!failed) writeFileAtomic(path.resolve(target), saved.bytes);
    out.json = { ok: !failed, script, drawing: file, out: failed ? null : path.resolve(target), printed: r.printed, added: r.added.length, changed: r.changed.length, removed: r.removed.length, waiting: r.waiting, error: r.error, notes: saved.notes };
    out.text.push(...r.printed);
    if (r.waiting) out.text.push('(ended with Esc while ' + r.waiting.command + ' was waiting: ' + r.waiting.prompt + ')');
    if (failed) { out.err.push('error: ' + r.error, 'Nothing was written.'); return 1; }
    out.text.push('Wrote ' + target + ' (' + saved.format + ', ' + kb(saved.bytes.length) + '): ' + r.added.length + ' added, ' + r.changed.length + ' changed, ' + r.removed.length + ' removed.');
    for (const n of saved.notes) out.text.push('  ' + n);
    return 0;
  },

  async convert([file, target], f, out) {
    if (!file || !target) throw new Usage('cadcraft convert <in> <out.dwg|.dxf>');
    if (f['--as'] !== undefined && String(f['--as']).toLowerCase() !== 'ifcjson') throw new Usage('--as is ifcjson.');
    const famFile = /\.ccfamil(y|ies)\.json$/i.test(file);
    if (f['--objects'] !== undefined && !(/\.partcraft\.json$/i.test(file) && extOf(target) === '3mf' && ['setup', 'each', 'one'].includes(f['--objects']))) throw new Usage('--objects is setup, each or one, and goes with a PartCraft part written to a .3mf file.');   // MW.1761
    const meshOut = ['stl', '3mf', 'obj', 'glb', 'gltf'].includes(extOf(target)), isPart = /\.partcraft\.json$/i.test(file);
    if (f['--up'] !== undefined && !(isPart && (meshOut || /^usd[zac]$/.test(extOf(target))))) throw new Usage('--up goes with a PartCraft part written to a mesh file (.stl, .3mf, .obj, .glb, .gltf), or a .usdz, .usda or .usdc file.');
    if ((f['--unit'] !== undefined || f['--facets'] !== undefined) && !(isPart && meshOut)) throw new Usage('--unit and --facets go with a PartCraft part written to a .stl, .3mf, .obj, .glb or .gltf file.');   // MW.1714
    if (['glb', 'step', 'stp'].includes(extOf(target)) && (famFile || extOf(file) === 'ifc')) return convertFamily(file, target, f, out, famFile);   // MW.1622
    if (famFile) throw new Usage('cadcraft convert <x.ccfamily.json> <out.glb|.step> [--family <name>] [--size <name>]');
    if (f['--family'] !== undefined || f['--size'] !== undefined) throw new Usage('--family and --size go with a family file or an .ifc model written to a .glb or .step file.');
    if (extOf(target) === 'ifc' && (isCityJson(file) || (f['--buildings'] !== undefined && ['json', 'cityjson'].includes(extOf(file))))) return convertCityJson(file, target, f, out);   // MW.1063
    if (f['--buildings'] !== undefined) throw new Usage('--buildings goes with a CityJSON city model written to a .ifc file.');
    if (f['--as'] !== undefined || extOf(target) === 'ifcjson' || isIfcJson(file)) return convertIfcJson(file, target, f, out);
    if (ifcDbOf(target) || ifcDbOf(file)) return convertIfcDb(file, target, out);
    if (extOf(target) === 'ifcxml' || (extOf(file) === 'ifcxml' && extOf(target) === 'ifc')) return convertIfcXml(file, target, out);
    if (/\.partcraft\.json$/i.test(file)) {   // 0.7 AS.4: a part → STL, 3MF or (faceted) STEP; AS.6: OpenUSD
      const fmt = { stl: 'stl', '3mf': '3mf', obj: 'obj', glb: 'glb', gltf: 'gltf', step: 'step', stp: 'step', usdz: 'usdz', usda: 'usda', usdc: 'usdc' }[extOf(target)];
      if (!fmt) throw new Usage('A part is converted to .stl, .3mf, .obj, .glb, .gltf, .step, .usdz, .usda or .usdc.');
      const schema = f['--ap'] === undefined ? undefined : /^(AP)?(203|214|242)$/i.test(f['--ap']) ? 'AP' + String(f['--ap']).replace(/^AP/i, '') : null;
      if (schema === null) throw new Usage('--ap is 203, 214 or 242.');
      if (schema && fmt !== 'step') throw new Usage('--ap goes with a .step file.');
      if (f['--step-mm'] && fmt !== 'step') throw new Usage('--step-mm goes with a .step file.');
      const MF = await (await import('./headless/apps.mjs')).load('partcraft', 'mesh-flags.js');   // MW.1714
      let mesh = {};
      if (fmt.startsWith('usd')) mesh.up = upFlag(f);
      else try { mesh = MF.meshFlags({ unit: f['--unit'], up: f['--up'], facets: f['--facets'] }, fmt); } catch (e) { throw new Usage(e.message); }
      const PT = await import('./headless/part.mjs');
      let s;
      try { s = await PT.PartSession.open(readIn(file), file); } catch (e) { throw new Problem(e.message); }
      const PM = await PT.partModules();
      const shape = await MF.facetShape(s.part, s.regen(), mesh.tol, { mesh: async (copy, upTo) => PM.K.regenerate(copy, PM.man, { upTo, checkpoints: false }) });
      // MW.1740: a STEP file is in the part's unit; --step-mm keeps this one in millimeters
      const pref = f['--step-mm'] ? (await (await import('./headless/apps.mjs')).load('partcraft', 'step-unit.js')).stepUnitPref : null, was = pref?.keepMm;
      if (pref) pref.keepMm = () => true;
      let x;
      try { x = await PM.A.exportBytes(shape.regen, fmt, s.part.name || 'part', shape.part, { schema, up: mesh.up, unit: mesh.unit, objects: f['--objects'] }); } finally { if (pref) pref.keepMm = was; }
      writeFileAtomic(path.resolve(target), x.bytes);
      out.json = { ok: true, from: file, out: path.resolve(target), format: fmt, bytes: x.bytes.length, ...(x.note ? { note: x.note } : {}) };
      out.text.push('Wrote ' + target + ' (' + fmt.toUpperCase() + ', ' + kb(x.bytes.length) + ').' + (x.note ? ' ' + x.note : ''));
      return 0;
    }
    if (/\.partcraft-manual\.json$/i.test(file)) {   // 0.7 AS.6: a PartCraft manual (Illustrate) → PDF, SVG, the interactive file or its instructions
      const as = { pdf: 'pdf', svg: 'svg', html: 'html', htm: 'html' }[extOf(target)];
      if (!as) throw new Usage('A manual is converted to .pdf, .svg or .html.');
      const paper = f['--paper'] || 'a4';
      if (!['a4', 'a3', 'letter', 'tabloid'].includes(paper)) throw new Usage('A manual\'s --paper is a4, a3, letter or tabloid.');
      if (f['--layout'] && !['pages', 'sheet'].includes(f['--layout'])) throw new Usage('A manual\'s --layout is pages or sheet.');
      const { load } = await import('./headless/apps.mjs');
      const { manualSources } = await import('./headless/tools.mjs');
      const [MN, A] = await Promise.all([load('partcraft', 'illustrate/all.js'), load('partcraft', 'agents.js')]);
      let doc;
      try { doc = MN.readManual(readIn(file)); } catch (e) { if (e instanceof Problem) throw e; throw new Problem(file + ': ' + e.message); }
      const view = f['--view'] === undefined ? null : /^\d+$/.test(f['--view']) ? +f['--view'] : f['--view'];
      let r;
      try { r = await A.illustrateFiles(doc.m, doc.meshes, { as, what: f['--instructions'] ? 'instructions' : 'views', view, paper, layout: f['--layout'] || 'pages', ...manualSources() }); } catch (e) { throw new Problem(e.message); }
      const outs = r.files.length === 1 ? [[path.resolve(target), r.files[0]]] : r.files.map((x) => [path.join(path.dirname(path.resolve(target)), x.name), x]);
      for (const [p, x] of outs) writeFileAtomic(p, x.bytes);
      out.json = { ok: true, from: file, manual: doc.m.name, as, files: outs.map(([p, x]) => ({ out: p, bytes: x.bytes.length })), ...(r.pages ? { pages: r.pages } : {}), notes: r.notes };
      out.text.push('Wrote ' + outs.map(([p, x]) => path.basename(p) + ' (' + kb(x.bytes.length) + ')').join(', ') + (r.pages ? ': ' + r.pages + ' page' + (r.pages === 1 ? '' : 's') : '') + '.', ...r.notes);
      return 0;
    }
    if (extOf(target) === 'xml') {   // 0.7 AS.3: a CivilCraft project or points file → LandXML
      const C = await import('./headless/civil.mjs');
      if (!/\.civilcraft(\.json)?$/i.test(file) && !C.POINT_EXTS.includes(extOf(file))) throw new Usage('LandXML is written from a CivilCraft project (.civilcraft, or an older .civilcraft.json) or a points file.');   // DC.130
      let s;
      try { s = await C.CivilSession.open(readIn(file), file); } catch (e) { throw new Problem(e.message); }
      const xml = new TextEncoder().encode((await C.civilModules()).landXmlOf(s.project));
      writeFileAtomic(path.resolve(target), xml);
      out.json = { ok: true, from: file, out: path.resolve(target), format: 'LandXML 1.2', bytes: xml.length, points: s.project.points.length, notes: s.notes };
      out.text.push('Wrote ' + target + ' (LandXML 1.2, ' + kb(xml.length) + ', ' + s.project.points.length + ' points).');
      return 0;
    }
    if (f['--ap'] !== undefined) throw new Usage('--ap goes with a .partcraft.json part written to a .step file.');
    if (f['--step-mm'] !== undefined) throw new Usage('--step-mm goes with a .partcraft.json part written to a .step file.');
    const tf = targetFormat(target, f);
    const s = await openDrawing(file);
    const saved = s.save(tf.format, { version: tf.version });
    writeFileAtomic(path.resolve(target), saved.bytes);
    out.json = { ok: true, from: file, out: path.resolve(target), format: saved.format, bytes: saved.bytes.length, objects: s.doc.count(), notes: saved.notes };
    out.text.push('Wrote ' + target + ' (' + saved.format + ', ' + kb(saved.bytes.length) + ', ' + s.doc.count() + ' objects).');
    for (const n of saved.notes) out.text.push('  ' + n);
    return 0;
  },

  /** The tool steps a model keeps (bimcraft/dev/step-journal.js) as a steps file. */
  async steps([model, ...more], f, out) {
    const usage = 'cadcraft steps <model.ifc> -o <steps.json> [--from <n>] [--to <n>] [--overwrite]';
    if (!model || more.length || typeof f['-o'] !== 'string') throw new Usage(usage);
    const num = (k) => { if (f[k] === undefined) return undefined; const n = Number(f[k]); if (!Number.isInteger(n) || n < 1) throw new Usage(k + ' is a step number from 1. ' + usage); return n; };
    const from = num('--from'), to = num('--to');
    const target = path.resolve(f['-o']);
    if (fs.existsSync(target) && !f['--overwrite']) throw new Problem(f['-o'] + ' is there already: add --overwrite to replace it.');
    const { IfcSession } = await import('./headless/ifc.mjs');
    const { load } = await import('./headless/apps.mjs');
    const s = await IfcSession.open(readIn(model), path.basename(model));
    const [J, { ModelWriter }] = await Promise.all([load('bimcraft', 'step-journal.js'), load('bimcraft', 'model-write.js')]);
    const ed = await s.editor();
    const { entries, dropped } = J.readJournal(new ModelWriter(ed.W, ed.api, ed.mid));
    if (!entries.length) throw new Problem(model + ' has no tool steps in its journal.');
    const b = Math.min(to ?? entries.length, entries.length), a = from ?? Math.max(1, b - J.MAX_STEPS + 1);
    if (a > b) throw new Problem('The journal has ' + entries.length + ' steps: there is nothing from ' + a + ' to ' + b + '.');
    if (b - a >= J.MAX_STEPS) throw new Problem('A steps file holds at most ' + J.MAX_STEPS + ' steps: choose a smaller range with --from and --to.');
    const file = J.toStepsFile(entries, { from: a, to: b });
    file.notes.dropped = dropped;
    writeFileAtomic(target, new TextEncoder().encode(JSON.stringify(file, null, 1)));
    out.json = { ok: true, out: target, journal: entries.length, steps: file.steps.length, notes: file.notes };
    out.text.push('Wrote ' + f['-o'] + ': ' + file.steps.length + ' of ' + entries.length + ' steps.');
    if (file.notes.outside) out.text.push(file.notes.outside + ' reference(s) point at elements these steps did not make: a model without them refuses those steps.');
    if (file.notes.notReplayable) out.text.push('Left out, too long to keep: ' + file.notes.notReplayable.map((x) => 'step ' + x.n + ' (' + x.tool + ')').join(', ') + '.');
    return 0;
  },

  /** GH.6: build or change an IFC model with no window: a script of BimCraft's edit tools (one call, one undo step), saved, and optionally a plan, a picture and OpenUSD of it. */
  async bim([script, ...more], f, out) {
    if (f['--frames'] !== undefined || f['--movie'] !== undefined) return bimFrames([script, ...more].filter((x) => x !== undefined), f, out);
    const lone = FRAME_FLAGS.find((k) => k !== '--to' && f[k] !== undefined);
    if (lone) throw new Usage(lone + ' goes with --frames <folder> or --movie <file>.');
    if (f['--to'] !== undefined) throw new Usage('--to goes with --frames <folder> or --movie <file>.');
    const step = f['--step'];
    if (step === undefined && f['--args'] !== undefined) throw new Usage('--args goes with --step <tool>.');
    if (step !== undefined) {
      const pairs = script === undefined ? [] : [script, ...more];
      const stray = pairs.find((p) => !/^[A-Za-z_][A-Za-z0-9_]*=/.test(p));
      if (stray !== undefined) throw new Usage('--step takes name=value pairs, not a script file or other words: ' + stray);
      if (!step || step === true) throw new Usage('--step needs the name of an edit tool, e.g. --step element_set.');
      if (typeof f['--from'] !== 'string' && step !== 'building_generate') throw new Usage('--step changes a model: give it with --from <model.ifc>.');   // MW.966: building_generate can start a new one
    }
    let args = null;
    if (step !== undefined) {
      let given = {};
      if (f['--args'] !== undefined) {
        try { given = JSON.parse(f['--args']); } catch (e) { throw new Usage('--args is a JSON object.'); }
        if (!given || typeof given !== 'object' || Array.isArray(given)) throw new Usage('--args is a JSON object.');
      }
      const pairs = script === undefined ? [] : [script, ...more];
      args = { ...Object.fromEntries(pairs.map((p) => { const i = p.indexOf('='); return [p.slice(0, i), stepValue(p.slice(i + 1))]; })), ...given };
    }
    if (step === undefined && !script) throw new Usage('cadcraft bim <script.json> [--from model.ifc] -o <out.ifc> [--usd out.usda|.usdc|.usdz] [--png out.png [--view iso|top|front|back|left|right]] [--plan out.pdf|.svg|.png [--level <name>]] [--overwrite] [--dry-run]');
    let j;
    if (step !== undefined) j = { steps: [{ tool: step, args }], ...(step === 'building_generate' && !f['--from'] ? { new: { levels: Number(args.floors) || 2, height: Number(args.floor_height) || 3000 } } : {}) };
    else try { j = JSON.parse(Buffer.from(readIn(script)).toString('utf8')); } catch (e) { throw new Problem(script + ' is not a JSON script: ' + e.message); }
    if (j && j.format === 'cc-steps-1') {   // a steps file is from someone else's model: the same checks as the window's Replay
      const { load } = await import('./headless/apps.mjs');
      const r = (await load('bimcraft', 'step-journal.js')).readStepsFile(JSON.stringify(j));
      if (r.problems.length) throw new Problem(script + ' is not a steps file this can replay (' + r.problems[0].code + (r.problems[0].n ? ', step ' + r.problems[0].n : '') + ').');
      j = { steps: r.steps };
    }
    const steps = Array.isArray(j) ? j : j.steps;
    if (!Array.isArray(steps) || !steps.every((s) => s && typeof s.tool === 'string')) throw new Usage('The script is a list of steps [{ "tool": "walls_add", "args": {...} }, ...] or { "new": { "name", "levels", "height" }, "steps": [...] }.');
    const outs = ['-o', '--usd', '--png', '--plan'].filter((k) => typeof f[k] === 'string');
    const dryRun = !!f['--dry-run'];
    if (!outs.length && !dryRun) throw new Usage('Say what to write: -o <out.ifc>, --usd, --png or --plan.');
    if (f['--up'] !== undefined && typeof f['--usd'] !== 'string') throw new Usage('--up goes with --usd.');   // MW.1695
    const { headlessTools, createEnv } = await import('./headless/tools.mjs');
    const roots = [...new Set([process.cwd(), ...outs.map((k) => path.dirname(path.resolve(f[k]))), ...(f['--from'] ? [path.dirname(path.resolve(f['--from']))] : [])])];
    const T = Object.fromEntries(headlessTools(createEnv({ roots, undoPrefix: 'Assistant: ' })).map((x) => [x.name, x]));
    if (!T.ifc_batch) throw new Problem('This copy of the tools has no BimCraft modules (an older package).');
    const abs = (p) => path.resolve(p), ow = !!f['--overwrite'];
    try {
      const m = f['--from'] ? await T.ifc_open.run({ path: abs(f['--from']) }) : await T.ifc_new.run({ name: (j.new && j.new.name) || 'Building', levels: (j.new && j.new.levels) || 2, height: (j.new && j.new.height) || 3000 });
      if (dryRun) {   // MW.681: every output is left alone
        const d = steps.length ? await T.ifc_batch.run({ doc: m.doc, steps, label: j.label, dry_run: true, limit: 1e5 }) : null;
        if (!d) throw new Usage('The script has no steps.');
        out.json = { ok: !d.refused.length, wrote: [], ...d };
        const row = (x) => '  ' + x.kind + ' ' + JSON.stringify(x.name) + '  ' + x.guid + (x.step ? '  step ' + [x.step, ...(x.alsoSteps || [])].join(', ') : '') + (x.nameBefore !== undefined ? '  (was ' + JSON.stringify(x.nameBefore) + ')' : '');
        const note = (x) => '  step ' + x.step + ' (' + x.tool + '): ' + (x.why ?? (x.what + ': ' + (typeof x.detail === 'string' ? x.detail : JSON.stringify(x.detail))));
        out.text.push('Dry run of ' + d.steps + ' step' + (d.steps === 1 ? '' : 's') + ': nothing was written.');
        for (const [title, list, fmt] of [['Would make', d.made, row], ['Would change', d.changed, row], ['Would remove', d.removed, row], ['Would draw again, unchanged (new GlobalId)', d.remade, row], ['Warnings', d.warnings, note], ['Refused', d.refused, note]]) out.text.push(title + ' (' + list.length + (list.length ? '):' : ')'), ...list.map(fmt));
        return d.refused.length ? 1 : 0;
      }
      const r = steps.length ? await T.ifc_batch.run({ doc: m.doc, steps, label: j.label }) : { steps: [], undoSteps: 0 };
      const res = { ok: true, steps: r.steps.length, undoSteps: r.undoSteps, wrote: [] };
      if (typeof f['-o'] === 'string') res.wrote.push((await T.ifc_save.run({ doc: m.doc, path: abs(f['-o']), overwrite: ow })).path);
      if (typeof f['--usd'] === 'string') res.wrote.push((await T.usd_export.run({ doc: m.doc, path: abs(f['--usd']), up: upFlag(f), overwrite: ow })).path);
      if (typeof f['--png'] === 'string') res.wrote.push((await T.ifc_render_png.run({ doc: m.doc, out: abs(f['--png']), view: f['--view'] || 'iso', overwrite: ow })).out);
      if (typeof f['--plan'] === 'string') res.wrote.push((await T.ifc_plan_plot.run({ doc: m.doc, out: abs(f['--plan']), level: f['--level'], setup: f['--setup'], ...(f['--all-levels'] || f['--levels'] ? { levels: typeof f['--levels'] === 'string' ? f['--levels'].split(',').map((x) => x.trim()).filter(Boolean) : 'all', skipEmpty: !!f['--skip-empty'], prefix: typeof f['--prefix'] === 'string' ? f['--prefix'] : undefined, start: f['--start'] != null ? Number(f['--start']) : undefined } : {}), overwrite: ow })).out);
      out.json = res;
      out.text.push(res.steps + ' step' + (res.steps === 1 ? '' : 's') + ' applied (' + res.undoSteps + ' undo step' + (res.undoSteps === 1 ? '' : 's') + ').', ...res.wrote.map((w) => 'Wrote ' + w));
      return 0;
    } catch (e) {
      const els = e.elements ? ' Elements: ' + e.elements.map((x) => x.guid).join(', ') + '.' : '';
      throw new Problem(e.message + els);
    }
  },

  async plot([file, target], f, out) {
    if (f['--dsd']) {   // MW.1343: a PUBLISH sheet list: cadcraft plot --dsd <list.dsd> <out.pdf>
      if (!file || target || extOf(file) !== 'pdf') throw new Usage('cadcraft plot --dsd <list.dsd> <out.pdf>');
      return plotDsd(String(f['--dsd']), file, f, out);
    }
    if (!file || !target) throw new Usage('cadcraft plot <drawing> <out.pdf|.svg|.png> (a model: also .dwg, .dxf)');
    const svg = extOf(target) === 'svg';
    if (extOf(file) === 'ifc') {   // FIX-0101-PLAN-HEADLESS (bimcraft#21): one level of an IFC model, BimCraft's own plan drawing
      const png = extOf(target) === 'png';   // FX.377: a PNG is the SVG drawn by headless/ifc-raster.mjs (no lettering)
      const cad = ['dwg', 'dxf'].includes(extOf(target)) ? extOf(target) : null;   // SU.1994: the plan at true size as DWG (AutoCAD 2018) or DXF (2000)
      if (extOf(target) !== 'pdf' && !svg && !png && !cad) throw new Usage('The plan is written to a .pdf, .svg, .png, .dwg or .dxf file.');
      const { IfcSession } = await import('./headless/ifc.mjs');
      const { load } = await import('./headless/apps.mjs');
      const ratio = f['--scale'] ? Number(String(f['--scale']).replace(/^1:/, '')) : null;
      if (f['--scale'] && !(ratio >= 1)) throw new Usage('--scale is a ratio such as 1:50 (or 50).');
      const paper = String(f['--paper'] || 'a3').replace(/^iso-/, '');
      if (!['a3', 'a4', 'letter', 'tabloid'].includes(paper)) throw new Usage('--paper for a model plan is a3, a4, letter or tabloid.');
      const several = !!(f['--all-levels'] || f['--levels']);
      if (several && extOf(target) !== 'pdf') throw new Usage('Plan sheets for several levels go in one .pdf file; for ' + extOf(target) + ' plot one level with --level.');
      if (several && f['--level']) throw new Usage('Use --level (one level) or --all-levels / --levels (several), not both.');
      if (f['--setup'] && !cad) throw new Usage('--setup applies to a .dwg or .dxf file.');
      if (several) {   // MW.600: one numbered page per level
        let r;
        try {
          const sess = await IfcSession.open(readIn(file), file);
          const { planSheets } = await load('bimcraft', 'plan-export.js');
          const lv = typeof f['--levels'] === 'string' ? f['--levels'].split(',').map((x) => x.trim()).filter(Boolean) : 'all';
          r = planSheets(await sess.editor(), { levels: lv, skipEmpty: !!f['--skip-empty'], prefix: typeof f['--prefix'] === 'string' ? f['--prefix'] : 'A-', start: f['--start'] != null ? Number(f['--start']) : 101, paper, scale: ratio, name: path.basename(file).replace(/\.[^.]+$/, '') });
        } catch (e) { if (e instanceof Problem || e instanceof Usage) throw e; throw new Problem('Could not plot ' + file + ': ' + e.message); }
        writeFileAtomic(path.resolve(target), r.bytes);
        out.json = { ok: true, out: path.resolve(target), bytes: r.bytes.length, pages: r.pages, levels: r.sheets.map((x) => x.level), sheets: r.sheets, skippedEmpty: r.skipped };
        out.text.push('Wrote ' + target + ' (' + kb(r.bytes.length) + '): ' + r.pages + ' sheets: ' + r.sheets.map((x) => x.number + ' ' + x.level).join(', ') + '.' + (r.skipped.length ? ' Left out (empty): ' + r.skipped.join(', ') + '.' : ''));
        return 0;
      }
      let r;
      try {
        const sess = await IfcSession.open(readIn(file), file);
        const { planFile } = await load('bimcraft', 'plan-export.js');
        r = planFile(await sess.editor(), { level: f['--level'] || null, format: cad || (svg || png ? 'svg' : 'pdf'), paper, scale: ratio, name: path.basename(file).replace(/\.[^.]+$/, ''), setup: f['--setup'] || null });
        if (png) { const { svgToPng } = await import('./headless/ifc-raster.mjs'); r.bytes = svgToPng(new TextDecoder().decode(r.bytes)).bytes; }
      } catch (e) { if (e instanceof Problem || e instanceof Usage) throw e; throw new Problem('Could not plot ' + file + ': ' + e.message); }
      writeFileAtomic(path.resolve(target), r.bytes);
      out.json = { ok: true, out: path.resolve(target), bytes: r.bytes.length, level: r.level, walls: r.walls, openings: r.openings, sheets: [{ sheet: r.level, w: r.sheet.w, h: r.sheet.h, scale: r.scale }] };
      out.text.push('Wrote ' + target + ' (' + kb(r.bytes.length) + '): ' + r.level + ' ' + r.sheet.w + ' × ' + r.sheet.h + ' mm at ' + r.scale + '; ' + r.walls + ' walls, ' + r.openings + ' doors and windows.');
      if (!r.walls) out.err.push('note: this level has no walls drawn with BimCraft\'s tools, so the plan is empty.');
      return 0;
    }
    const png = extOf(target) === 'png';   // MW.1198: a picture of a sheet (headless/cad-raster.mjs)
    if (extOf(target) !== 'pdf' && !svg && !png) throw new Usage('The plot is written to a .pdf, .svg or .png file.');
    if (f['--dpi'] !== undefined && !png) throw new Usage('--dpi sets the size of a .png picture.');
    if (png && f['--all']) throw new Usage('--all writes one PDF with every sheet; for PNG plot one sheet at a time with --layout.');
    if (svg && f['--all']) throw new Usage('--all writes one PDF with every sheet; for SVG plot one sheet at a time with --layout.');
    const s = await openDrawing(file);
    const o = { paper: f['--paper'] || 'iso-a3', portrait: !!f['--portrait'], scale: f['--scale'] || 'fit', mono: !f['--color'], pen: f['--pen'] ? +f['--pen'] : 0.25 };
    if (png) { o.dpi = f['--dpi'] === undefined ? 150 : Number(f['--dpi']); if (!(o.dpi >= 50 && o.dpi <= 600)) throw new Usage('--dpi is a number from 50 to 600 (default 150).'); }
    if (!Number.isFinite(o.pen) || o.pen <= 0) throw new Usage('--pen is a width in mm, e.g. 0.25.');
    let bytes, sheets;
    try {
      if (f['--all']) {
        if (!s.doc.layouts.length) throw new Problem('This drawing has no sheets; plot the model without --all.');
        const P = (await import('./headless/cad.mjs')).cadModules;
        const m = await P();
        const lists = s.doc.layouts.map((l) => m.P.displayList(s.doc, m.P.layoutSheet(s.doc, l), m.A.plotStyleOptions(s.doc, l, o.mono)));
        ({ bytes } = await m.P.toPdfPages(lists, { pen: o.pen, title: s.doc.meta.name, names: s.doc.layouts.map((l) => l.name) }));
        sheets = s.doc.layouts.map((l, i) => ({ sheet: l.name, w: lists[i].w, h: lists[i].h }));
      } else {
        const r = await s.plot({ layout: f['--layout'] || null, ...o, svg, png });
        bytes = r.bytes;
        sheets = [{ sheet: f['--layout'] || 'Model', w: r.sheet.w, h: r.sheet.h, scale: r.sheet.scale, fits: r.sheet.fits, ...(png ? { pixels: [r.width, r.height], dpi: r.dpi, picturesLeftOut: r.pictures, missingGlyphs: r.missingGlyphs } : {}) }];
        if (png && r.pictures) out.err.push('note: ' + r.pictures + ' placed picture' + (r.pictures === 1 ? ' is' : 's are') + ' left out of the PNG.');
        if (png && r.missingGlyphs) out.err.push('note: ' + r.missingGlyphs + ' letter' + (r.missingGlyphs === 1 ? '' : 's') + ' the font has no shape for ' + (r.missingGlyphs === 1 ? 'is' : 'are') + ' left blank.');
        if (r.sheet.fits === false) out.err.push('note: at ' + r.sheet.scale + ' the drawing is bigger than the paper; its edges are cut off.');
      }
    } catch (e) { if (e instanceof Problem || e instanceof Usage) throw e; throw new Problem(e.message); }
    writeFileAtomic(path.resolve(target), bytes);
    out.json = { ok: true, out: path.resolve(target), bytes: bytes.length, sheets };
    out.text.push('Wrote ' + target + ' (' + kb(bytes.length) + '): ' + sheets.map((x) => x.sheet + ' ' + Math.round(x.w) + ' × ' + Math.round(x.h) + ' mm' + (x.scale ? ' at ' + x.scale : '')).join('; ') + '.');
    return 0;
  },

  /** MW.1198: the views of drawings written as pictures in a folder per drawing (headless/prerender.mjs); a finished folder answers at once. */
  async prerender(pos, f, out) {
    if (pos.length < 2) throw new Usage('cadcraft prerender <drawing…> <folder> [--size 1600] [--color]');
    const folder = pos[pos.length - 1], files = pos.slice(0, -1);
    const size = f['--size'] === undefined ? 1600 : Number(f['--size']);
    if (!(size >= 200 && size <= 4000)) throw new Usage('--size is the long side of the pictures in pixels, 200 to 4000 (default 1600).');
    for (const p of files) if (!['dwg', 'dxf'].includes(extOf(p))) throw new Usage('Drawings are .dwg or .dxf: ' + p);
    const { prerender, viewFiles } = await import('./headless/prerender.mjs');
    const views = [];
    let code = 0;
    for (const file of files) {
      try {
        const bytes = readIn(file);
        const r = await prerender(() => openDrawing(file), bytes, { out: path.resolve(folder), size, color: !!f['--color'], name: path.basename(file) });
        views.push({ file, ok: true, id: r.id, folder: r.dir, cached: r.cached, files: viewFiles(r.view), views: r.view.views.map((v) => ({ n: v.n, name: v.name, kind: v.kind, pixels: v.pixels, layers: v.layers.length, pictures: v.pictures, missingGlyphs: v.missingGlyphs })) });
        out.text.push(r.dir + (r.cached ? '  (kept from ' + r.view.made + ', nothing written)' : '  (' + r.view.views.length + ' view' + (r.view.views.length === 1 ? '' : 's') + ': ' + r.view.views.map((v) => v.name).join(', ') + ')'));
        const left = r.view.views.reduce((n, v) => n + (v.pictures || 0), 0);
        if (left && !r.cached) out.err.push(file + ': ' + left + ' placed picture' + (left === 1 ? ' is' : 's are') + ' left out.');
      } catch (e) {
        if (e instanceof Usage) throw e;
        code = 1;
        views.push({ file, ok: false, error: e.message });
        out.err.push(file + ': ' + e.message);
      }
    }
    out.json = { ok: code === 0, folder: path.resolve(folder), drawings: views };
    return code;
  },

  async check([file], f, out) {
    if (!file || !f['--rules']) throw new Usage('cadcraft check <drawing> --rules <rules.json>');
    let rules;
    try { rules = JSON.parse(new TextDecoder().decode(readIn(f['--rules']))); } catch (e) { if (e instanceof Problem) throw e; throw new Usage('The rules file is not JSON: ' + e.message); }
    const { checkSchema } = await import('../mcp/core.mjs');
    const { headlessTools, createEnv } = await import('./headless/tools.mjs');
    const schema = headlessTools(createEnv()).find((t) => t.name === 'drawing_check').inputSchema.properties.rules;
    const bad = checkSchema(schema, rules, 'rules');
    if (bad.length) throw new Usage(bad.join(' '));
    const s = await openDrawing(file);
    const r = s.check(rules);
    out.json = r;
    if (!r.findings.length) out.text.push(path.basename(file) + ': no findings.');
    for (const x of r.findings) out.text.push(x.severity + ' ' + x.rule + ': ' + x.message + (x.ids.length ? ' (ids ' + x.ids.slice(0, 12).join(', ') + (x.count > 12 ? ', …' : '') + ')' : ''));
    return r.ok ? 0 : 1;
  },

  async count([file], f, out) {   // 0.7 AS.6: TakeoffCraft's exact counting on a DWG / DXF (cadcount.js through agents.js)
    if (!file) throw new Usage('cadcraft count <drawing> (--block <name> | --text <text> | --layer <layer> [--type CIRCLE]) [--sheet <name>]');
    if (!['dwg', 'dxf'].includes(extOf(file))) throw new Usage('cadcraft count reads a .dwg or .dxf drawing.');
    if (!f['--block'] && !f['--text'] && !f['--layer'] && !f['--type']) throw new Usage('Say what to count: --block <name>, --text <text>, or --layer / --type (shapes).');
    const { TakeoffSession } = await import('./headless/takeoff.mjs');
    let s;
    try { s = await TakeoffSession.openDrawing(readIn(file), path.basename(file)); } catch (e) { if (e instanceof Problem) throw e; throw new Problem(e.message); }
    let x;
    try { x = s.cad(f['--sheet'] === undefined ? undefined : /^\d+$/.test(f['--sheet']) ? +f['--sheet'] : f['--sheet']); } catch (e) { throw new Usage(e.message); }
    const q = { block: f['--block'], text: f['--text'], layer: f['--layer'], type: f['--type'], scope: f['--drawing'] ? 'drawing' : 'sheet', hidden: f['--include-hidden'] ? 'include' : 'skip' };
    const r = await s.m.agents.cadCount(x.set, x.i, q);
    out.json = { file, sheet: x.name, ...r };
    out.text.push(path.basename(file) + (q.scope === 'drawing' ? ' (whole drawing)' : ', sheet ' + x.name) + ': ' + r.total + ' ' + (q.block || q.text || [q.layer, q.type].filter(Boolean).join(' ')) + (r.hiddenSkipped ? ' (+ ' + r.hiddenSkipped + ' on hidden layers, not counted; --include-hidden counts them)' : ''));
    for (const [st, n] of r.byState || []) out.text.push('  state ' + (st || '(unknown)') + ': ' + n);
    return 0;
  },

  async tools(_, f, out) {
    const { headlessTools, createEnv, WINDOW_ONLY } = await import('./headless/tools.mjs');
    const list = headlessTools(createEnv()).map((t) => ({ name: t.name, group: t.group, title: t.title, description: t.description }));
    // what only the app windows (Studio) offer, so nobody looks for it here (0.7 AS.1)
    const windowOnly = Object.entries(WINDOW_ONLY).map(([app, w]) => ({ app, tools: w.only === '*' ? 'all' : w.only, why: w.why }));
    out.json = { tools: list, windowOnly };
    for (const t of list) out.text.push(t.name.padEnd(20) + t.group.padEnd(8) + t.title);
    out.text.push('', 'Only with the app open in Studio (Settings › Assistants):');
    for (const w of windowOnly) out.text.push('  ' + w.app.padEnd(14) + (w.tools === 'all' ? 'every tool' : w.tools.join(', ')) + ' — ' + w.why + '.');
    return 0;
  },
};

/**
 * Several files in one run (0.7 MCP-HEADLESS): info and check take any number; convert and plot take inputs then a
 * folder (made if missing) and --to; each output is named after its input. → the per-file arguments, or null (one file).
 */
function batchJobs(cmd, pos, f) {
  if (cmd === 'query' && pos.length > 1 && f['--csv'] !== undefined) throw new Usage('--csv writes one model\'s list: query one file at a time.');
  if (cmd === 'info' || cmd === 'check' || cmd === 'query') return pos.length > 1 ? pos.map((p) => [p]) : null;
  if (cmd === 'run') {   // run <script> <drawing…> (<folder> [--to dwg|dxf] | --in-place): one script, each drawing on its own
    const [script, ...rest] = pos;
    if (rest.length < 2) return null;
    if (f['-o']) throw new Usage('With several drawings, -o does not apply: give a folder for the results, or --in-place.');
    const text = new TextDecoder().decode(readIn(script));   // read once; a missing script stops the whole call before anything runs
    let jobs;
    if (f['--in-place']) {
      if (f['--to']) throw new Usage('--in-place keeps each drawing\'s own format; leave out --to.');
      jobs = rest.map((p) => [script, p, p, text]);
    } else {
      const dir = rest[rest.length - 1], ins = rest.slice(0, -1);
      const isDir = /[\\/]$/.test(dir) || (fs.existsSync(dir) && fs.statSync(dir).isDirectory());
      if (!isDir && /\.(dwg|dxf)$/i.test(dir)) throw new Usage('With several drawings, the last argument is the folder for the results, not ' + dir + '.');
      const exts = [...new Set(ins.map(extOf))];
      const to = String(f['--to'] || (exts.length === 1 ? exts[0] : '')).replace(/^\./, '').toLowerCase();
      if (!['dwg', 'dxf'].includes(to)) throw new Usage(exts.length > 1 || !exts[0] ? 'The drawings are not all the same kind: say --to dwg or --to dxf.' : 'cadcraft run <script> <drawing…> <folder> --to dwg|dxf');
      jobs = ins.map((p) => [script, p, path.join(dir, path.basename(p).replace(/\.[^.]+$/, '') + '.' + to), text]);
    }
    // every refusal comes before the first drawing is touched, so a wrong call writes nothing and makes no folder
    const seen = new Map();
    for (const [, p, o] of jobs) {
      if (!['dwg', 'dxf'].includes(extOf(p))) throw new Usage('Drawings are .dwg or .dxf: ' + p);
      const k = path.resolve(o); if (seen.has(k)) throw new Usage(p + ' and ' + seen.get(k) + ' would both write ' + o + '.'); seen.set(k, p);
    }
    targetFormat(jobs[0][2], f);
    if (!f['--in-place']) fs.mkdirSync(rest[rest.length - 1], { recursive: true });
    return jobs;
  }
  if (cmd !== 'convert' && cmd !== 'plot') return null;
  const last = pos[pos.length - 1];
  const isDir = !!last && (/[\\/]$/.test(last) || (fs.existsSync(last) && fs.statSync(last).isDirectory()));
  if (!(pos.length > 2 || (pos.length === 2 && isDir))) return null;
  if (!isDir && /\.(dwg|dxf|pdf|svg|png)$/i.test(last)) throw new Usage('With several drawings, the last argument is the folder for the results, not ' + last + '.');
  const to = String(f['--to'] || (cmd === 'plot' ? 'pdf' : '')).replace(/^\./, '').toLowerCase();
  if (cmd === 'convert' && !['dwg', 'dxf'].includes(to)) throw new Usage('cadcraft convert <in…> <folder> --to dwg|dxf');
  if (cmd === 'plot' && !['pdf', 'svg', 'png'].includes(to)) throw new Usage('--to is pdf, svg or png.');
  fs.mkdirSync(last, { recursive: true });
  const jobs = pos.slice(0, -1).map((p) => [p, path.join(last, path.basename(p).replace(/\.[^.]+$/, '') + '.' + to)]);
  const seen = new Map();
  for (const [p, o] of jobs) { if (seen.has(o)) throw new Usage(p + ' and ' + seen.get(o) + ' would both write ' + o + '.'); seen.set(o, p); }
  return jobs;
}

async function main() {
  const argv = process.argv.slice(2);
  const json = argv.includes('--json');
  const out = { text: [], err: [], json: null };
  let code;
  try {
    if (!argv.length || argv[0] === '--help' || argv[0] === '-h' || argv[0] === 'help') { process.stdout.write(USAGE); return 0; }
    if (argv[0] === '--version') { process.stdout.write(PACKAGE_VERSION + '\n'); return 0; }
    const cmd = argv[0];
    if (!commands[cmd]) throw new Usage('Unknown command "' + cmd + '".');
    // ids and eval write CSV to the output: their --csv takes no file name
    const bare = (cmd === 'ids' || cmd === 'eval') && argv.includes('--csv');
    const { pos, f } = parse(argv.slice(1).filter((a) => a !== '--json' && !(bare && a === '--csv')));
    if (bare) f['--csv'] = true;
    for (const k of Object.keys(f)) if (!KNOWN[cmd].includes(k) && !(k === '--out' && KNOWN[cmd].includes('-o'))) throw new Usage('cadcraft ' + cmd + ' has no option ' + k + '.');
    // what the app's modules print goes to stderr, never into --json output
    const log = console.log; console.log = (...a) => process.stderr.write(a.join(' ') + '\n'); console.warn = console.log; console.info = console.log;
    try {
      const jobs = batchJobs(cmd, pos, f);
      if (!jobs) code = await commands[cmd](pos, f, out);
      else {   // several files (0.7 MCP-HEADLESS): each on its own; one that fails does not stop the others
        code = 0;
        const files = [];
        for (const job of jobs) {
          const one = { text: [], err: [], json: null };
          let c;
          try { c = await commands[cmd](job, f, one); } catch (e) { if (e instanceof Usage) throw e; c = 1; one.json = { ok: false, error: e.message }; one.err.push(job[cmd === 'run' ? 1 : 0] + ': ' + e.message); }
          code = Math.max(code, c);
          const lead = cmd === 'run' ? 1 : 0;   // run's first argument is the script
          files.push({ file: job[lead], ...(job[lead + 1] ? { out: path.resolve(job[lead + 1]) } : {}), ...(one.json && typeof one.json === 'object' ? ('ok' in one.json ? one.json : { ok: c === 0, ...one.json }) : { ok: c === 0 }) });
          if (one.text.length) out.text.push('== ' + job[lead], ...one.text);
          out.err.push(...one.err);
        }
        out.json = { ok: code === 0, files, failed: files.filter((x) => !x.ok).length };
        out.text.push(jobs.length + ' file' + (jobs.length === 1 ? '' : 's') + ', ' + out.json.failed + ' with problems.');
      }
    } finally { console.log = log; }
  } catch (e) {
    if (e instanceof Usage) {
      if (json) process.stdout.write(JSON.stringify({ ok: false, error: e.message, usage: true }) + '\n');
      else process.stderr.write('cadcraft: ' + e.message + '\n\n' + USAGE);
      return 2;
    }
    if (json) process.stdout.write(JSON.stringify({ ok: false, error: e.message }) + '\n');
    else process.stderr.write('cadcraft: ' + e.message + '\n');
    return 1;
  }
  if (json) process.stdout.write(JSON.stringify(out.json && typeof out.json === 'object' && !('ok' in out.json) ? { ok: code === 0, ...out.json } : out.json) + '\n');
  else { if (out.text.length) process.stdout.write(out.text.join('\n') + '\n'); }
  if (out.err.length) process.stderr.write(out.err.join('\n') + '\n');
  return code;
}

/** `cadcraft convert` or `plot` for code in this package, in the caller's process: → { code, json, err }; nothing is printed. */
export async function runFiles(command, input, output, flags = {}) {
  const out = { text: [], err: [], json: null };
  const code = await commands[command === 'plot' ? 'plot' : 'convert']([input, output], flags, out);
  return { code, json: out.json, err: out.err };
}

/** MW.927: `cadcraft convert` for the library (tools/mcp/lib.mjs). */
export const convertFiles = (input, output, flags = {}) => runFiles('convert', input, output, flags);

// run as a command only when this file is what Node was started with (the npm bin is a link to it)
const started = () => { try { return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (started()) main().then((c) => { process.exitCode = c; }, (e) => { process.stderr.write('cadcraft: ' + (e && e.stack || e) + '\n'); process.exitCode = 1; });
