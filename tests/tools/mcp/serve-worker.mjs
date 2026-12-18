/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — protocol and developer messages of the HTTP server; nothing here is shown in an app. */
/**
 * serve-worker.mjs — the thread of `cadcraft serve` (serve.mjs) that holds the open files and runs the tools, so that the
 * server keeps answering during a long call and can stop one that runs past its time.
 */
import { parentPort, workerData } from 'node:worker_threads';
import { createDispatcher, TOOL_GROUPS } from './core.mjs';
import { createEnv, headlessTools, headlessRollback } from '../cli/headless/tools.mjs';
import { PACKAGE_VERSION } from '../cli/headless/apps.mjs';
import { runFiles } from '../cli/cadcraft.mjs';

// what the apps' modules print belongs on stderr: stdout is the server's own
console.log = console.info = console.warn = (...a) => process.stderr.write(a.join(' ') + '\n');

const { roots, allow } = workerData;
const env = createEnv({ roots, undoPrefix: 'Assistant: ' });
const d = createDispatcher({
  server: { name: 'cadcraft', title: 'CadCraft', version: PACKAGE_VERSION },
  allowed: () => allow.filter((g) => TOOL_GROUPS.includes(g)),
  rollback: headlessRollback(env),
  howToAllow: (g) => 'Start the server with --allow ' + [...new Set([...allow, g])].join(',') + '.',
  allowNext: (g) => 'Start the server with ' + g + ' in --allow.',
});
for (const t of headlessTools(env)) d.tool(t);

const ops = {
  async call({ name, args }) {
    if (!d.get(name)) return { status: 404, error: { code: 'not_found', message: 'There is no tool "' + name + '". GET /tools lists them.', next: [] } };
    const r = await d.call(name, args, { client: { name: 'http' } });
    if (r.isError) {
      const e = (r.structuredContent && r.structuredContent.error) || {};
      const message = e.message || (r.content && r.content[0] && r.content[0].text) || name + ' failed.';
      // the tools report a path refused by paths.mjs as a plain failure; a client should be able to tell it apart
      const code = (!e.code || e.code === 'failed') && /is outside the folders the assistant may use/.test(message) ? 'outside_folders' : e.code || 'failed';
      return { error: { code, message, next: e.next || [] } };
    }
    return { result: r.structuredContent !== undefined ? r.structuredContent : { content: r.content } };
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
parentPort.postMessage({ ready: true, tools: d.list() });
