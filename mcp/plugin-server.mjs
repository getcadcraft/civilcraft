#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: MCP server diagnostics are read by assistants, not shown on the page. */
/**
 * plugin-server.mjs — headless MCP server for ТЗ-007 (FR-6.1–6.4).
 *
 * Serves the 18 plugin_* tools from app/plugin-mcp/ plus plugin:// resources and the plugin_workflow
 * prompt, without opening CivilCraft's GUI. In --connect mode it reports Disabled (not Error) while
 * the desktop host is unavailable, preserving window-mcp-gate.ts semantics.
 *
 *   node mcp/plugin-server.mjs [--root <agent folder>] [--allow read,edit,save,export] [--connect] [--version 0.16.0]
 */
import fs from 'node:fs/promises';
import nodePath from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createPluginHub, pluginResources, PLUGIN_WORKFLOW_PROMPT } from '../app/plugin-mcp/index.js';

export { pluginResources, PLUGIN_WORKFLOW_PROMPT };

const APP_DIR = nodePath.resolve(nodePath.dirname(fileURLToPath(import.meta.url)), '..', 'app');
const args = process.argv.slice(2);
const opt = (k, def = null) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : def; };
const CONNECT = args.includes('--connect');
const ROOT = nodePath.resolve(opt('--root', nodePath.join(process.env.HOME || '', 'Documents', 'ArtCraft', 'Agents')));
const ALLOW = String(opt('--allow', 'read')).split(',').map((x) => x.trim()).filter(Boolean);
const CAN_EDIT = ALLOW.includes('edit') || ALLOW.includes('save');
const HOST_VERSION = opt('--version', '0.16.0');

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

const hub = createPluginHub({
  fs, path: nodePath, sha256, home: process.env.HOME, hostVersion: HOST_VERSION,
  hasEdit: () => CAN_EDIT, pluginRoots: [],
});
const resources = pluginResources(hub);

const RESULT = (id, result) => ({ jsonrpc: '2.0', id, result });
const ERROR = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

async function handle(msg) {
  const id = msg && msg.id !== undefined ? msg.id : null;
  const p = (msg && msg.params) || {};
  if (!msg || typeof msg.method !== 'string') return ERROR(id, -32600, 'Invalid request');
  if (CONNECT) {
    // Bridge semantics (FR-6.4): while no host is connected, show Disabled, not Error.
    if (!await hostAvailable()) {
      if (msg.method === 'initialize') return RESULT(id, {
        protocolVersion: p.protocolVersion || '2025-03-26',
        capabilities: { tools: {}, resources: {}, prompts: {}, logging: {} },
        serverInfo: { name: 'civilcraft-plugin', title: 'CivilCraft Plugins (Disabled)', version: HOST_VERSION },
        instructions: 'Disabled: CadCraft Studio is not running. Start Studio, open CivilCraft and enable assistants.',
      });
      if (msg.method === 'tools/list') return RESULT(id, { tools: [] });
      if (msg.method === 'resources/list') return RESULT(id, { resources: [] });
      if (msg.method === 'prompts/list') return RESULT(id, { prompts: [] });
      if (['notifications/initialized', 'notifications/cancelled', 'ping', 'shutdown'].includes(msg.method)) return id === null ? null : RESULT(id, {});
      return RESULT(id, { content: [{ type: 'text', text: 'Disabled: CadCraft Studio is not running.' }],
        structuredContent: { isError: true, disabled: true, error: { code: 'not_open', message: 'Disabled: CadCraft Studio is not running.' } }, isError: true });
    }
  }
  switch (msg.method) {
    case 'initialize':
      return RESULT(id, {
        protocolVersion: p.protocolVersion || '2025-03-26',
        capabilities: { tools: { listChanged: true }, resources: { listChanged: true }, prompts: { listChanged: true }, logging: {} },
        serverInfo: { name: 'civilcraft-plugin', title: 'CivilCraft Plugins', version: HOST_VERSION },
        instructions: 'Read plugin:// resources or call plugin_workflow to drive installed CivilCraft plugins safely.',
      });
    case 'notifications/initialized': case 'notifications/cancelled': return null;
    case 'ping': return RESULT(id, {});
    case 'shutdown': return id === null ? null : RESULT(id, {});
    case 'tools/list':
      return RESULT(id, { tools: hub.tools.map((t) => ({ name: t.name, title: t.title, description: t.description, inputSchema: t.inputSchema,
        annotations: { readOnlyHint: !!t.looksOnly, untrustedContentHint: true } })) });
    case 'tools/call': {
      const tool = hub.tools.find((t) => t.name === p.name);
      if (!tool) return ERROR(id, -32602, 'Unknown tool: ' + p.name);
      try {
        const r = await tool.run(p.arguments || {});
        return RESULT(id, { content: [{ type: 'text', text: JSON.stringify(r, null, 2) }], structuredContent: r, ...(r && r.ok === false ? { isError: true } : {}) });
      } catch (e) { return RESULT(id, { content: [{ type: 'text', text: e.message || String(e) }], isError: true }); }
    }
    case 'resources/list': return RESULT(id, { resources: await resources.list() });
    case 'resources/templates/list': return RESULT(id, { resourceTemplates: resources.templates });
    case 'resources/read':
      try { return RESULT(id, await resources.read(p.uri)); }
      catch (e) { return ERROR(id, -32602, e.message); }
    case 'prompts/list': return RESULT(id, { prompts: [PLUGIN_WORKFLOW_PROMPT] });
    case 'prompts/get':
      if (p.name !== 'plugin_workflow') return ERROR(id, -32602, 'Unknown prompt: ' + p.name);
      return RESULT(id, { description: PLUGIN_WORKFLOW_PROMPT.description, messages: PLUGIN_WORKFLOW_PROMPT.messages });
    default: return ERROR(id, -32601, 'Method not found: ' + msg.method);
  }
}

/** Look for the Studio control/bridge socket file (no GUI needed for read/check; Disabled in --connect if absent). */
async function hostAvailable() {
  const candidates = [
    nodePath.join(process.env.HOME || '', '.config', 'civilcraft', 'bridge.json'),
    nodePath.join(process.env.HOME || '', '.config', 'cadcraft', 'studio.json'),
  ];
  for (const c of candidates) {
    try { const st = await fs.stat(c); if (st && st.size > 0) return true; } catch { /* not there */ }
  }
  return false;
}

if (process.argv[1] && nodePath.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let buf = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => {
    buf += chunk;
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).trim(); buf = buf.slice(idx + 1);
      if (!line) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { continue; }
      Promise.resolve().then(() => handle(msg)).then((out) => {
        if (out !== null) process.stdout.write(JSON.stringify(out) + '\n');
      }).catch((e) => {
        if (msg && msg.id !== undefined) process.stdout.write(JSON.stringify(ERROR(msg.id, -32603, e.message || String(e))) + '\n');
      });
    }
  });
}
