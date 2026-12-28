/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — protocol and developer messages of the HTTP server; nothing here is shown in an app. */
/**
 * serve-worker.mjs — the thread of `cadcraft serve` (serve.mjs) that holds the open files and runs the tools, so that the
 * server keeps answering during a long call and can stop one that runs past its time.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parentPort, workerData } from 'node:worker_threads';
import { createDispatcher, TOOL_GROUPS } from './core.mjs';
import { askSeam } from './ask.mjs';
import { createEnv, headlessTools, headlessRollback } from '../cli/headless/tools.mjs';
import { PACKAGE_VERSION } from '../cli/headless/apps.mjs';
import { runFiles } from '../cli/cadcraft.mjs';

// what the apps' modules print belongs on stderr: stdout is the server's own
console.log = console.info = console.warn = (...a) => process.stderr.write(a.join(' ') + '\n');

const { roots, allow, ask = null } = workerData;
const env = createEnv({ roots, undoPrefix: 'Assistant: ' });
env.mayExport = () => allow.includes('export');   // MW.1666: ids_check writing a report
const d = createDispatcher({
  server: { name: 'cadcraft', title: 'CadCraft', version: PACKAGE_VERSION },
  allowed: () => allow.filter((g) => TOOL_GROUPS.includes(g)),
  rollback: headlessRollback(env, { ifc: !!ask }),
  ask: await askSeam(ask),   // MW.1376: the level cadcraft serve was started with
  howToAllow: (g) => 'Start the server with --allow ' + [...new Set([...allow, g])].join(',') + '.',
  allowNext: (g) => 'Start the server with ' + g + ' in --allow.',
  // MW.1721: the calls inside a batch change files as calls on their own do
  around: async ({ name, args }, run) => {
    const before = changeBefore(name, args), r = await run();
    const c = r && !r.isError ? changeAfter(before, r.structuredContent) : null;
    if (c && batchChanges) batchChanges.push(c);
    return r;
  },
});
let batchChanges = null;
for (const t of headlessTools(env)) d.tool(t);

// MW.1065: progress notices of the running call go to the main thread, which numbers them and writes the event stream.
// Every call gets a progress token of its own (its seq), so ctx.progress fires (the core thins it to ten a second).
let running = 0;
d.onNotify((n) => {
  if (n.method !== 'notifications/progress' || !running || n.params.progressToken !== running) return;
  const { progress, total, message } = n.params;
  parentPort.postMessage({ note: 'progress', seq: running, done: progress, ...(total !== undefined ? { total } : {}), ...(message ? { message } : {}) });
});

// A change note for the event stream: which file a call changed and how. Made here from the tool's group, the session's file and
// what the disk shows before and after the call (never from the arguments' values or the result text, which stay out of the stream).
// Only folders the person gave count (the last root is the server's own store for uploads and results).
const userRoots = Math.max(0, roots.length - 1);
function statOf(p) { try { const st = fs.statSync(p); return st.isFile() ? st.mtimeMs + ':' + st.size : null; } catch { return null; } }
function changeBefore(name, args) {
  const t = d.get(name), group = t && t.group;
  if (!t || !args || args.preview === true || !['edit', 'save', 'export'].includes(group)) return null;
  const doc = typeof args.doc === 'string' ? env.docs.get(args.doc) : null;
  const targets = new Map();
  if (group !== 'edit') for (const k of ['path', 'out']) {
    if (typeof args[k] !== 'string') continue;
    try { const a = env.roots.abs(args[k]); targets.set(a, statOf(a)); } catch { /* refused by the tool itself */ }
  }
  const own = doc && doc.path ? doc.path : null;
  if (group === 'save' && own && !targets.size) targets.set(own, statOf(own));   // a save without a path writes the model's own file
  return { name, group, doc, own, targets };
}
function shown(real) {
  let rr; try { rr = fs.realpathSync(real); } catch { return null; }
  const root = env.roots.rootOf(rr);
  if (!root) return null;
  const i = env.roots.list.indexOf(root);
  if (i < 0 || i >= userRoots) return null;
  const rel = path.relative(root, rr).split(path.sep).join('/');
  if (!rel || rel.startsWith('..')) return null;
  return { file: rel, ...(userRoots > 1 ? { root: i } : {}) };
}
function changeAfter(b, result) {
  if (!b || (result && (result.preview === true || result.applied === false))) return null;
  if (b.group === 'edit') {
    const real = b.own || (b.doc && b.doc.path);
    const f = real && shown(real);
    return f ? { group: 'edit', tool: b.name, ...f, kind: 'edited' } : null;
  }
  let hit = null;
  for (const [a, was] of b.targets) {
    const now = statOf(a);
    if (now === null) continue;
    let real = a; try { real = fs.realpathSync(a); } catch { /* as given */ }
    let isOwn = false; try { isOwn = !!b.own && was !== null && b.group === 'save' && fs.realpathSync(b.own) === real; } catch { /* gone */ }
    if (now === was && !isOwn) continue;   // a successful save of the model's own file counts even when the clock did not move
    const f = shown(a);
    if (!f) continue;
    hit = { group: b.group, tool: b.name, ...f, kind: isOwn ? 'saved' : 'written' };
    if (hit.kind === 'saved') break;
  }
  return hit;
}

const ops = {
  async call({ name, args, seq }) {
    if (!d.get(name)) return { status: 404, error: { code: 'not_found', message: 'There is no tool "' + name + '". GET /tools lists them.', next: [] } };
    running = seq;
    batchChanges = [];
    const before = changeBefore(name, args);
    let r;
    try { r = await d.call(name, args, { client: { name: 'http' } }, { progressToken: seq }); } finally { running = 0; }
    if (r.isError) {
      const e = (r.structuredContent && r.structuredContent.error) || {};
      const message = e.message || (r.content && r.content[0] && r.content[0].text) || name + ' failed.';
      // the tools report a path refused by paths.mjs as a plain failure; a client should be able to tell it apart
      const code = (!e.code || e.code === 'failed') && /is outside the folders the assistant may use/.test(message) ? 'outside_folders' : e.code || 'failed';
      return { error: { code, message, next: e.next || [] } };
    }
    const result = r.structuredContent !== undefined ? r.structuredContent : { content: r.content };
    const change = changeAfter(before, result);
    return { result, ...(change ? { change } : {}), ...(batchChanges.length ? { changes: batchChanges } : {}) };
  },
  /** MW.1198: the views of a drawing as pictures in `out` (headless/prerender.mjs); a finished folder is kept. */
  async prerender({ input, out, size, color }) {
    const [{ prerender, viewFiles }, { CadSession }, fsm, pathm] = await Promise.all([import('../cli/headless/prerender.mjs'), import('../cli/headless/cad.mjs'), import('node:fs'), import('node:path')]);
    const bytes = new Uint8Array(fsm.readFileSync(input)), name = pathm.basename(input);
    const r = await prerender(() => CadSession.open(bytes, name), bytes, { out, size, color, name });
    return { result: { id: r.id, cached: r.cached, view: r.view, files: viewFiles(r.view) } };
  },
  async convert({ command, input, output, flags }) {
    let r;
    try { r = await runFiles(command, input, output, flags); }
    catch (e) { return { error: { code: e.constructor.name === 'Usage' ? 'invalid_argument' : 'failed', message: e.message, next: [] } }; }
    if (r.code || !r.json) return { error: { code: 'failed', message: r.err.join(' ') || 'The conversion failed.', next: [] } };
    return { result: r.json, notes: r.err };
  },
};

parentPort.on('message', async (m) => {
  let out;
  try { out = await ops[m.op](m); }
  catch (e) { out = { error: { code: 'failed', message: e.message, next: [] } }; }
  parentPort.postMessage({ seq: m.seq, ...out });
});
parentPort.postMessage({ ready: true, tools: d.list(), known: d.all().map((t) => t.name) });
