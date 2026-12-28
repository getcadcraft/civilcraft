#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * apps-host.mjs — MW.1614: a chat app stand-in for the tool views (a test tool, not a page of the site). It starts the stdio
 * server, serves apps-host.html on 127.0.0.1, reads the view resource through the server and serves it into a sandboxed frame
 * with a policy made from the resource's _meta.ui.csp (no outside address).
 *
 *   node tools/mcp/test/apps-host.mjs <folder> [tool] [json arguments]      → prints the address to open
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const UI_CAPS = { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } } };

/** The server over stdio. capabilities: what the client says at initialize. */
export async function startServer(root, { capabilities = UI_CAPS, allow = 'read' } = {}) {
  const p = spawn(process.execPath, [path.join(HERE, '../server.mjs'), '--root', root, '--allow', allow], { stdio: ['pipe', 'pipe', 'pipe'] });
  let buf = '', err = '', n = 0;
  const waiting = new Map();
  p.stderr.on('data', (d) => { err += d; });
  p.stdout.setEncoding('utf8');
  p.stdout.on('data', (d) => {
    buf += d;
    for (let i; (i = buf.indexOf('\n')) >= 0;) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); waiting.get(m.id)?.(m); waiting.delete(m.id); }
  });
  const request = (method, params) => new Promise((ok, no) => {
    const id = ++n, t = setTimeout(() => no(new Error(method + ' timed out: ' + err.slice(-500))), 90000);
    waiting.set(id, (m) => { clearTimeout(t); ok(m); });
    p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
  const init = await request('initialize', { protocolVersion: '2025-06-18', capabilities, clientInfo: { name: 'apps-host', version: '1' } });
  return { request, init: init.result, close: () => p.kill() };
}

const cspOf = (meta) => {
  const c = (meta && meta.ui && meta.ui.csp) || {}, list = (a) => (a && a.length ? ' ' + a.join(' ') : '');
  return "default-src 'none'; script-src 'unsafe-inline'" + list(c.resourceDomains) + "; style-src 'unsafe-inline'; img-src data:; connect-src " + (list(c.connectDomains) || " 'none'").trim();
};

export async function startHost(root, opts) {
  const server = await startServer(root, opts);
  const web = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    try {
      if (url.pathname === '/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(fs.readFileSync(path.join(HERE, 'apps-host.html'))); return; }
      if (url.pathname === '/view') {
        const r = await server.request('resources/read', { uri: url.searchParams.get('uri') });
        const c = r.result.contents[0];
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': cspOf(c._meta) }); res.end(c.text); return;
      }
      if (url.pathname === '/rpc' && req.method === 'POST') {
        let body = '';
        for await (const d of req) body += d;
        const { method, params } = JSON.parse(body);
        const r = await server.request(method, params);
        res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(r)); return;
      }
      res.writeHead(url.pathname === '/favicon.ico' ? 204 : 404); res.end();
    } catch (e) { res.writeHead(500); res.end(String(e && e.message || e)); }
  });
  await new Promise((ok) => web.listen(0, '127.0.0.1', ok));
  const base = 'http://127.0.0.1:' + web.address().port;
  return { server, base, url: (tool, args, extra = '') => base + '/?tool=' + tool + '&args=' + encodeURIComponent(JSON.stringify(args)) + extra, close: () => { server.close(); web.close(); web.closeAllConnections?.(); } };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [root, tool = 'plan_show', args = '{"file":"house.ifc"}'] = process.argv.slice(2);
  if (!root) { console.error('usage: apps-host.mjs <folder> [tool] [json arguments]'); process.exit(2); }
  const h = await startHost(root);
  console.log(h.url(tool, JSON.parse(args)));
}
