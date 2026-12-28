/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer messages of the JavaScript library; nothing here is shown in an app. */
/**
 * lib.mjs — the package as a JavaScript library (docs/AGENTS-SPEC.md "As a library"): the same tools as the MCP server and
 * the command line, called from your own program. Types: lib.d.ts.
 *
 *   import { open, convert } from '@getcadcraft/mcp';
 *   const model = await open('house.ifc');
 *   const walls = await model.call('ifc_query', { class: 'IfcWall' });
 *   await model.call('ifc_save', { path: 'out.ifc' });
 *   // on an IFC model also by name: query(), props(), checkIds(), eval(), edit(), save()
 *   await model.close();
 *
 * call() and close() on the module itself are for tools that need no opened file (ifc_new, files_list).
 * It is your own program, so every permission group is on unless `allow` narrows it. Files stay inside the current folder
 * and the opened file's folder unless `roots` names others. A failure is a CadCraftError with the tool's own sentence.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDispatcher, TOOL_GROUPS } from './core.mjs';
import { createEnv, headlessTools, headlessRollback } from '../cli/headless/tools.mjs';
import { PACKAGE_VERSION } from '../cli/headless/apps.mjs';

export const version = PACKAGE_VERSION;

export class CadCraftError extends Error {
  constructor(message, code = 'failed', next = []) { super(message); this.name = 'CadCraftError'; this.code = code; this.next = next; }
}

/** The file name ending → the tool that opens it, and the kind of handle it gives. First match wins. */
const OPENERS = [
  [/\.(dwg|dxf)$/i, 'drawing_open', 'drawing'],
  [/\.ifc(zip|xml)?$/i, 'ifc_open', 'ifc'],
  [/\.takeoff\.json$/i, 'takeoff_open', 'takeoff'],
  [/\.partcraft(\.json)?$/i, 'part_open', 'part'],
  [/\.(civilcraft(\.json)?|csv)$/i, 'site_open', 'site'],
  [/\.ccproject$/i, 'super_open', 'project'],
];

function dispatcher(env, allow) {
  const d = createDispatcher({
    server: { name: 'cadcraft', title: 'CadCraft', version: PACKAGE_VERSION },
    allowed: () => allow,
    rollback: headlessRollback(env),
    howToAllow: (g) => 'Add "' + g + '" to the allow option of open().',
  });
  for (const t of headlessTools(env)) d.tool(t);
  return d;
}

let listed = null;
/** Every tool call() accepts, with its input schema. */
export function tools() {
  if (!listed) listed = dispatcher(createEnv(), TOOL_GROUPS).list();
  return JSON.parse(JSON.stringify(listed));
}

/** An extension for bytes that came with no name, from their first characters. */
function sniff(bytes) {
  const head = Buffer.from(bytes.subarray(0, 64)).toString('latin1');
  if (head.startsWith('ISO-10303-21')) return 'ifc';
  if (/^AC10\d\d/.test(head)) return 'dwg';
  if (head.startsWith('AutoCAD Binary DXF') || /^\s*(999\r?\n.*\r?\n\s*)?0\r?\nSECTION/.test(head)) return 'dxf';
  return null;
}

/** A set of open files with its own dispatcher: what open() and the module's own call() work in. */
function workspace(options, roots) {
  const allow = options.allow || TOOL_GROUPS;
  for (const g of allow) if (!TOOL_GROUPS.includes(g)) throw new CadCraftError('Unknown permission "' + g + '". Groups: ' + TOOL_GROUPS.join(', ') + '.', 'invalid_argument');
  let env;
  try { env = createEnv({ roots, undoPrefix: 'Assistant: ' }); } catch (e) { throw new CadCraftError(e.message, 'not_found'); }
  env.mayExport = () => allow.includes('export');   // ids_check writing a report
  const d = dispatcher(env, allow);
  const w = {
    d, doc: null, closed: false,
    async call(name, args = {}) {
      if (w.closed) throw new CadCraftError('This file was closed.', 'not_open');
      const t = d.get(name);
      if (!t) throw new CadCraftError('There is no tool "' + name + '". tools() lists them.', 'not_found');
      // a tool that works on an open file gets this session's own unless another handle is named
      const a = w.doc && t.inputSchema.properties && t.inputSchema.properties.doc && args.doc === undefined ? { doc: w.doc, ...args } : args;
      const r = await d.call(name, a, { client: { name: 'library' } });
      if (r.isError) {
        const e = (r.structuredContent && r.structuredContent.error) || {};
        throw new CadCraftError(e.message || (r.content && r.content[0] && r.content[0].text) || name + ' failed.', e.code, e.next);
      }
      return r.structuredContent !== undefined ? r.structuredContent : { content: r.content };
    },
    close() { w.closed = true; env.docs.clear(); },
  };
  return w;
}

/** Open a file (a path, or its bytes) → a session: call() the tools on it, then close(). */
export async function open(source, options = {}) {
  const bytes = source instanceof Uint8Array ? source : source instanceof ArrayBuffer ? new Uint8Array(source) : null;
  if (!bytes && typeof source !== 'string' && !(source instanceof URL)) throw new CadCraftError('open() takes a file path or the file\'s bytes.', 'invalid_argument');

  let temp = null, file;
  if (bytes) {
    const ext = options.name ? null : sniff(bytes);
    if (!options.name && !ext) throw new CadCraftError('These bytes do not say what they are: pass { name: "file.ext" } with them.', 'invalid_argument');
    temp = fs.mkdtempSync(path.join(os.tmpdir(), 'cadcraft-lib-'));
    file = path.join(temp, path.basename(options.name || 'model.' + ext));
    fs.writeFileSync(file, bytes);
  } else file = path.resolve(source instanceof URL ? fileURLToPath(source) : source);
  const drop = () => { if (temp) fs.rmSync(temp, { recursive: true, force: true }); temp = null; };

  try {
    const opener = OPENERS.find(([re]) => re.test(file));
    if (!opener) throw new CadCraftError('CadCraft cannot open ' + path.basename(file) + '. It opens DWG, DXF, IFC, takeoff, part, civil site and project files.', 'unsupported');
    // relative paths in call() are taken from the first folder: the current one, as everywhere in Node
    let roots = options.roots;
    if (!roots) roots = [process.cwd(), ...(fs.existsSync(path.dirname(file)) ? [path.dirname(file)] : [])];
    else if (temp) roots = [...roots, temp];
    const w = workspace(options, roots);
    const info = await w.call(opener[1], { path: file });
    w.doc = info.doc;
    return {
      ...(opener[2] === 'ifc' ? modelCalls(w.call) : {}),
      doc: w.doc, kind: opener[2], path: temp ? null : info.path || file, info,
      tools: () => (w.closed ? [] : w.d.list()),
      call: w.call,
      async close() { w.close(); drop(); },
    };
  } catch (e) {
    drop();
    throw e;
  }
}

/** MW.1666: the named calls of an IFC model's session, each one headless tool (lib.d.ts ModelSession). */
function modelCalls(call) {
  return {
    query: (filter = {}) => call('ifc_query', filter),
    props: (id) => call('ifc_properties', { id }),
    checkIds(idsPathOrText, options = {}) {
      const s = idsPathOrText instanceof URL ? fileURLToPath(idsPathOrText) : String(idsPathOrText);
      return call('ids_check', { ...options, ...(s.trimStart().startsWith('<') ? { idsText: s } : { idsPath: s }) });
    },
    eval: (line, options = {}) => call('model_query', { ...options, query: line }),
    edit: (steps, options = {}) => call('ifc_batch', { ...options, steps }),
    save: (path, options = {}) => call('ifc_save', { ...options, ...(path === undefined ? {} : { path: path instanceof URL ? fileURLToPath(path) : path }) }),
  };
}

let shared = null;
/** Run a tool with no file opened by open(): new drawings and buildings, listing files. Handles last until close(). */
export async function call(name, args = {}) {
  shared ||= workspace({}, [process.cwd()]);
  return shared.call(name, args);
}

/** Drop what call() opened. A session from open() has its own close(). */
export async function close() {
  if (shared) shared.close();
  shared = null;
}

const CONVERT_FLAGS = { version: '--version', format: '--format', ap: '--ap', paper: '--paper', view: '--view', layout: '--layout' };

/** Convert one file into another, as `cadcraft convert` does (it runs the same code). */
export async function convert(input, output, options = {}) {
  const asPath = (p) => path.resolve(p instanceof URL ? fileURLToPath(p) : String(p));
  if (!input || !output) throw new CadCraftError('convert() takes an input path and an output path.', 'invalid_argument');
  const flags = {};
  for (const [k, v] of Object.entries(options)) {
    if (v === undefined || v === false) continue;
    if (k === 'instructions') flags['--instructions'] = true;
    else if (CONVERT_FLAGS[k]) flags[CONVERT_FLAGS[k]] = String(v);
    else throw new CadCraftError('convert() has no option "' + k + '".', 'invalid_argument');
  }
  const { convertFiles } = await import('../cli/cadcraft.mjs');
  let r;
  try { r = await convertFiles(asPath(input), asPath(output), flags); }
  catch (e) { throw new CadCraftError(e.message, e.constructor.name === 'Usage' ? 'invalid_argument' : 'failed'); }
  if (r.code || !r.json) throw new CadCraftError(r.err.join(' ') || 'The conversion failed.');
  return { ok: true, ...r.json };
}
