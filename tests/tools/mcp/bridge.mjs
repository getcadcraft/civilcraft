/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — protocol and developer messages. */
/**
 * bridge.mjs — `cadcraft-mcp connect`: MCP over stdio on one side, CadCraft Studio's local hub on the other
 * (docs/AI-CONNECT-SPEC.md § 1.4, § 6). It is what an AI app's settings launch, so the settings hold no secret:
 *
 *   { "mcpServers": { "cadcraft": { "command": "npx", "args": ["-y", "@getcadcraft/mcp", "connect"] } } }
 *
 * Studio writes {url, token, pid, startedAt} to a file only the person can read (connectFile()); the bridge reads it again on
 * every request, so "New token" and a restarted Studio need no new set-up. Each stdio message becomes one POST to the hub:
 * a 2026-07-28 request (params._meta carries the protocol version) with the MCP-Protocol-Version / Mcp-Method / Mcp-Name headers,
 * a legacy request with the Mcp-Session-Id Studio issued at `initialize` (and a transparent re-initialize when Studio restarted).
 * FX.898: the same when there is no session at all (the AI app's `initialize` was answered while Studio was away, or Studio came back
 * after a stop): the bridge opens one first with what the AI app said, instead of sending a request Studio refuses with
 * "Mcp-Session-Id is required (initialize first)".
 * While Studio is not running the bridge still answers `initialize`, `server/discover` and `tools/list` (one tool, studio_status,
 * which says so) and sends tools/list_changed when Studio appears, so the AI app shows CadCraft as connected and starts working
 * when Studio is opened.
 *
 * Start-up race (0.12, suggestion #1985): while Studio is starting (its hub page not loaded yet) or busy, it answers -32603
 * ("Studio's hub is not listening", "Internal error", "No answer"). The bridge then tries again by itself, after 0.5, 1.5 and 3 s,
 * for the messages that change nothing (initialize, tools/list, ping …) and for any message the hub never received; a tools/call
 * the hub may have received is not sent twice. An error that is left is said in plain words, with what to do.
 *
 * AC.20 (the tool list updates by itself): Studio's HTTP server cannot push, so the bridge watches. Every few seconds (`watchMs`, 5 s; one cheap request,
 * stops with the bridge) it asks the hub for a fingerprint of the tool list (`cadcraft/tools/revision`; an older Studio without it: a hash of tools/list)
 * and sends notifications/tools/list_changed to the AI app only when that fingerprint really changed. The initialize answer says tools.listChanged: true
 * (the hub's own says false: HTTP cannot deliver it, the bridge can). The 2026-07-28 server/discover answer is left as the hub gives it.
 *
 * AC.24 (cancel): notifications/cancelled for a request the bridge is still waiting on ends that wait at once, the request is not answered (the protocol: the
 * AI app stopped waiting), and the notice is passed on to Studio, whose hub stops waiting for the app window and tells the window to stop the call (a window
 * built before this change finishes the call, nobody waits for it). notifications/progress: Studio 0.13 answers a tools/call that carries a progressToken
 * as a stream (text/event-stream) once the app window reports progress; the bridge writes each note to the AI app as it arrives, then the answer.
 * An older Studio answers with JSON only, as before (no notes).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

export const BRIDGE_VERSION = '0.8.0';
const META_V = 'io.modelcontextprotocol/protocolVersion';
const LEGACY_DEFAULT = '2025-11-25';

/** Where Studio writes the address and token (CADCRAFT_CONNECT_FILE overrides; the AI app's settings never hold the token). */
export function connectFile(env = process.env, platform = process.platform, home = os.homedir()) {
  if (env.CADCRAFT_CONNECT_FILE) return env.CADCRAFT_CONNECT_FILE;
  if (platform === 'win32') return path.win32.join(env.APPDATA || path.win32.join(home, 'AppData', 'Roaming'), 'CadCraft Studio', 'connect.json');
  if (platform === 'darwin') return path.posix.join(home, 'Library', 'Application Support', 'CadCraft Studio', 'connect.json');
  return path.posix.join(env.XDG_CONFIG_HOME || path.posix.join(home, '.config'), 'cadcraft-studio', 'connect.json');
}

export function readConnect(file) {
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (typeof j.url !== 'string' || typeof j.token !== 'string' || !/^http:\/\/(127\.0\.0\.1|localhost):\d+\/mcp$/.test(j.url)) return null;   // local hub only
    return { url: j.url, token: j.token };
  } catch { return null; }
}

/** Why readConnect found nothing, in words a person can act on (shown by studio_status; the token is never printed). */
export function connectProblem(file) {
  let raw;
  try { raw = fs.readFileSync(file, 'utf8'); } catch (e) { return 'the file ' + file + ' is not there' + (e && e.code && e.code !== 'ENOENT' ? ' (' + e.code + ')' : '') + '. Studio writes it only while an app window takes assistants, which is off until you switch it on: open an app from Studio, then Settings, the tab with the app\'s name, Assistants, turn on "Let AI assistants and scripts use" that app, and keep the window open. If that is already done, this program may be looking in a different user folder than Studio'; }
  let j; try { j = JSON.parse(raw); } catch { return 'the file ' + file + ' is not readable (not JSON)'; }
  if (!j || typeof j.url !== 'string' || typeof j.token !== 'string') return 'the file ' + file + ' has no address or token';
  return 'the address in ' + file + ' is not Studio\'s local one (http://127.0.0.1:<port>/mcp)';
}

const ascii = (v) => (/^[\x21-\x7e]([\x20-\x7e]*[\x21-\x7e])?$/.test(v) && !/^=\?base64\?.*\?=$/.test(v) ? v : '=?base64?' + Buffer.from(v, 'utf8').toString('base64') + '?=');

/** Methods that change nothing in Studio: safe to send again when Studio could not answer. */
const SAFE_AGAIN = new Set(['initialize', 'ping', 'server/discover', 'tools/list', 'prompts/list', 'resources/list', 'resources/templates/list']);
const NOT_LISTENING = /hub is not listening/i;
const BUSY = 'CadCraft Studio did not answer: it is still starting, or busy with something else. Try again in a moment; if it keeps happening, restart CadCraft Studio.';

/** Studio's answer is "could not pass this on" (-32603: the hub not loaded yet, busy, or no answer in time). */
export function studioBusy(a) {
  return !!(a && a.error && a.error.code === -32603 && /hub is not listening|^Internal error|^No answer$|could not pass this on/i.test(String(a.error.message || '')));
}

export function runBridge({ input, output, log = () => {}, read = () => readConnect(connectFile()), doFetch = globalThis.fetch, pollMs = 3000, version = BRIDGE_VERSION, retryMs = [500, 1500, 3000], watchMs = 5000 } = {}) {
  let sessionId = null, initParams = null, wasUp = null, closed = false, why = '';   // why: what the last check found, for studio_status
  const flights = new Map();   // AC.24: request id → { ac, cancelled } while the bridge waits for Studio's answer
  const write = (msg) => { if (msg && !closed) output.write(JSON.stringify(msg) + '\n'); };
  const err = (id, code, message, data) => (id === undefined ? null : { jsonrpc: '2.0', id, error: { code, message, ...(data !== undefined ? { data } : {}) } });
  const isModern = (m) => m && m.params && m.params._meta && m.params._meta[META_V];
  const wrapModern = (m, result) => (isModern(m) ? { resultType: 'complete', ...result, _meta: { 'io.modelcontextprotocol/serverInfo': { name: 'cadcraft-bridge', version } } } : result);
  const reply = (m, result) => (m.id === undefined ? null : { jsonrpc: '2.0', id: m.id, result: wrapModern(m, result) });

  const DOWN = 'CadCraft Studio is not running, or no open CadCraft app takes assistants. Open CadCraft Studio, open an app from it, turn on Settings, Assistants in that app (off by default), keep it open, then ask again.';
  const downTool = { name: 'studio_status', title: 'Is CadCraft Studio running?', description: 'Says whether CadCraft Studio is running. The CadCraft tools appear here when it is open.', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, annotations: { readOnlyHint: true } };
  function offline(m) {
    switch (m.method) {
      case 'initialize': return reply(m, { protocolVersion: m.params && typeof m.params.protocolVersion === 'string' && m.params.protocolVersion !== '2026-07-28' ? m.params.protocolVersion : LEGACY_DEFAULT, capabilities: { tools: { listChanged: true } }, serverInfo: { name: 'cadcraft-bridge', title: 'CadCraft', version }, instructions: DOWN });
      case 'server/discover': return reply(m, { supportedVersions: ['2026-07-28', '2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'], capabilities: { tools: { listChanged: false } }, instructions: DOWN, ttlMs: 2000, cacheScope: 'private' });
      case 'ping': return reply(m, {});
      case 'tools/list': return reply(m, { tools: [downTool], ...(isModern(m) ? { ttlMs: 2000, cacheScope: 'private' } : {}) });
      case 'tools/call': {
        const text = m.params && m.params.name === 'studio_status' && why ? DOWN + ' Check: ' + why + '.' : DOWN;
        return reply(m, { content: [{ type: 'text', text }], ...(m.params && m.params.name === 'studio_status' ? { structuredContent: { running: false, ...(why ? { reason: why } : {}) } } : { structuredContent: { isError: true, error: { code: 'not_open', message: DOWN, next: ['Open CadCraft Studio, open an app, turn on Settings, Assistants in it, then call tools/list again.'], retry: 'after_change' } }, isError: true }) });
      }
      default: return m.id === undefined ? null : err(m.id, -32601, 'Method not found: ' + m.method);
    }
  }

  let opening = null;   // FX.898: one `initialize` for however many messages arrive while there is no session
  function openSession(c, signal) {
    if (!opening) opening = (async () => {
      const re = await post(c, { jsonrpc: '2.0', id: 'bridge-reinit', method: 'initialize', params: initParams }, true, signal);
      if (re && re.result) await post(c, { jsonrpc: '2.0', method: 'notifications/initialized' }, true, signal);
      return re;
    })().finally(() => { opening = null; });
    return opening;
  }

  async function post(c, m, retried = false, signal = undefined) {
    if (!isModern(m) && !sessionId && initParams && m.method !== 'initialize' && !retried) {
      const re = await openSession(c, signal);
      if (re && re.error && m.id !== undefined) return { ...re, id: m.id };   // Studio busy: said about this request, so it is tried again
      if (m.method === 'notifications/initialized') return null;
    }
    const headers = { Authorization: 'Bearer ' + c.token, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };
    const meta = isModern(m);
    if (meta) {
      headers['MCP-Protocol-Version'] = String(m.params._meta[META_V]);
      headers['Mcp-Method'] = ascii(String(m.method));
      if (['tools/call', 'prompts/get'].includes(m.method) && m.params && typeof m.params.name === 'string') headers['Mcp-Name'] = ascii(m.params.name);
      if (m.method === 'resources/read' && m.params && typeof m.params.uri === 'string') headers['Mcp-Name'] = ascii(m.params.uri);
    } else if (sessionId && m.method !== 'initialize') headers['Mcp-Session-Id'] = sessionId;
    const res = await doFetch(c.url, { method: 'POST', headers, body: JSON.stringify(m), ...(signal ? { signal } : {}) });
    const sid = res.headers.get('mcp-session-id');
    if (m.method === 'initialize' && sid) { sessionId = sid; initParams = m.params; }
    if (res.status === 400 && !meta && !retried && initParams && m.method !== 'initialize') {   // a Studio that lost the session says it is required
      const t = await res.text();
      if (/Mcp-Session-Id is required/.test(t)) {
        sessionId = null;
        const re = await openSession(c, signal);
        if (!sessionId) return m.id === undefined ? null : (re && re.error ? { ...re, id: m.id } : err(m.id, -32603, 'Studio could not open a session: Internal error'));   // FX.983: no session: say so (the plain busy text), never send it out again to get the same refusal
        return post(c, m, true, signal);
      }
      try { return JSON.parse(t); } catch { return m.id === undefined ? null : err(m.id, -32603, 'Studio answered with something that is not JSON (HTTP 400).'); }
    }
    if (res.status === 202) return null;
    if (res.status === 404 && !meta && sessionId && m.method !== 'initialize' && !retried && initParams) {   // Studio restarted: a new session, silently
      sessionId = null;
      const re = await post(c, { jsonrpc: '2.0', id: 'bridge-reinit', method: 'initialize', params: initParams }, false, signal);
      if (re && re.result) { await post(c, { jsonrpc: '2.0', method: 'notifications/initialized' }, true, signal); return post(c, m, true, signal); }
      if (m.id !== undefined) return re && re.error ? { ...re, id: m.id } : err(m.id, -32603, 'Studio could not open a session: Internal error');   // FX.983: Studio is busy: the busy text, not the same refusal
    }
    const type = String(res.headers.get('content-type') || '');
    if (/text\/event-stream/.test(type)) {   // AC.24: Studio 0.13 streams a call that reports progress: each note goes to the AI app as it comes; the last JSON message with an id is the answer
      let last = null, buf = '';
      const take = (line) => {
        if (!line.startsWith('data:')) return;
        try {
          const j = JSON.parse(line.slice(5));
          if (j && j.method === 'notifications/progress' && j.id === undefined) { if (!(signal && signal.aborted)) write(j); } else if (j && (j.result !== undefined || j.error)) last = j;
        } catch { /* a comment */ }
      };
      if (res.body && typeof res.body.getReader === 'function') {
        const rd = res.body.getReader(), dec = new TextDecoder();
        for (;;) {
          const { value, done } = await rd.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf('\n')) >= 0) { take(buf.slice(0, i).replace(/\r$/, '')); buf = buf.slice(i + 1); }
        }
        take(buf.replace(/\r$/, ''));
      } else for (const line of (await res.text()).split(/\r?\n/)) take(line);
      return last;
    }
    const text = await res.text();
    try { return JSON.parse(text); } catch { return m.id === undefined ? null : err(m.id, -32603, 'Studio answered with something that is not JSON (HTTP ' + res.status + ').'); }
  }

  async function handle(m, flight = null) {
    if (!m || typeof m !== 'object' || Array.isArray(m)) return err(null, -32600, 'Invalid request');
    if (m.method === 'initialize') { watchWanted = true; if (!isModern(m) && m.params) { initParams = m.params; sessionId = null; } }   // a legacy client that was told listChanged: true; what it said is kept even while Studio is away
    const c = read();
    if (!c) { try { why = connectProblem(connectFile()); } catch { why = 'its address file could not be read'; } if (wasUp !== false) { wasUp = false; poll(); } return offline(m); }
    const gone = () => !!(flight && flight.cancelled);
    try {
      let a = await post(c, m, false, flight ? flight.ac.signal : undefined);
      if (gone()) return null;
      // Studio could not pass it on: again after a pause, when sending it twice cannot do anything twice (#1985)
      for (let i = 0; i < retryMs.length && !gone() && studioBusy(a) && (SAFE_AGAIN.has(m.method) || NOT_LISTENING.test(a.error.message)); i++) {
        log('Studio busy (' + a.error.message + '), trying ' + m.method + ' again in ' + retryMs[i] + ' ms');
        await new Promise((r) => setTimeout(r, retryMs[i]));
        if (gone()) return null;
        a = await post(read() || c, m, false, flight ? flight.ac.signal : undefined);
      }
      if (gone()) return null;
      if (studioBusy(a)) a = { ...a, id: m.id, error: { ...a.error, message: BUSY, data: { studio: a.error.message, retry: 'soon' } } };   // Studio's "not listening" carries id null
      if (wasUp === false) { wasUp = true; write({ jsonrpc: '2.0', method: 'notifications/tools/list_changed' }); } else wasUp = true;
      if (m.method === 'initialize' && a && a.result && a.result.capabilities && typeof a.result.capabilities === 'object') {   // AC.20: this transport can deliver it
        a = { ...a, result: { ...a.result, capabilities: { ...a.result.capabilities, tools: { ...(a.result.capabilities.tools || {}), listChanged: true } } } };
      }
      if (watchWanted) watch();
      return a;
    } catch (e) {
      if (gone()) return null;   // the AI app cancelled: Studio is not down
      log('hub unreachable: ' + (e && e.message));
      why = 'Studio\'s address file was found (' + c.url.replace(/^http:\/\//, '') + ') but nothing answered there: ' + String((e && (e.cause && e.cause.code || e.message)) || 'no answer') + '. Studio may still be starting, or a firewall blocks local connections';
      if (wasUp !== false) { wasUp = false; poll(); }
      return offline(m);
    }
  }

  // AC.20: the fingerprint of the tool list, from the hub's light method, else (an older Studio) from tools/list itself
  let revMode = 'method', lastRev = null, watchTimer = null, asking = false, watchWanted = false;
  const modernMsg = (id, method) => ({ jsonrpc: '2.0', id, method, params: { _meta: { [META_V]: '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {} } } });
  async function fetchRevision(c) {
    if (revMode === 'method') {
      const a = await post(c, modernMsg('bridge-rev', 'cadcraft/tools/revision'));
      if (a && a.result && typeof a.result.revision === 'string') return a.result.revision;
      if (a && a.error && a.error.code === -32601) revMode = 'list'; else return null;
    }
    const a = await post(c, modernMsg('bridge-rev', 'tools/list'));
    if (!a || !a.result || !Array.isArray(a.result.tools)) return null;
    return crypto.createHash('sha1').update(JSON.stringify(a.result.tools.map((t) => [t.name, t.description, t.inputSchema]))).digest('hex').slice(0, 16);
  }
  async function tick() {
    if (closed || asking) return;
    const c = read();
    if (!c) { lastRev = null; return; }   // Studio is away: the "Studio is back" notice (poll) covers it
    asking = true;
    try {
      const r = await fetchRevision(c);
      if (r === null || closed) return;
      if (lastRev !== null && r !== lastRev) write({ jsonrpc: '2.0', method: 'notifications/tools/list_changed' });
      lastRev = r;
    } catch { /* Studio is busy or gone: the next look */ } finally { asking = false; }
  }
  function watch() {
    if (watchTimer || closed || !(watchMs > 0)) return;
    watchTimer = setInterval(tick, watchMs);
    watchTimer.unref?.();
    tick();   // the first answer is the baseline
  }

  let timer = null;
  function poll() {
    if (timer || closed) return;
    timer = setInterval(async () => {
      const c = read();
      if (!c) return;
      try {
        const res = await doFetch(c.url, { method: 'POST', headers: { Authorization: 'Bearer ' + c.token, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'MCP-Protocol-Version': '2026-07-28', 'Mcp-Method': 'server/discover' }, body: JSON.stringify({ jsonrpc: '2.0', id: 'bridge-poll', method: 'server/discover', params: { _meta: { [META_V]: '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {} } } }) });
        if (res.status === 200 || res.status === 400) { wasUp = true; clearInterval(timer); timer = null; sessionId = null; write({ jsonrpc: '2.0', method: 'notifications/tools/list_changed' }); }
      } catch { /* still down */ }
    }, pollMs);
    timer.unref?.();
  }

  let buf = '';
  let gate = null;
  const pending = new Set();
  const onLine = (line) => {
    if (!line.trim()) return;
    let m;
    try { m = JSON.parse(line); } catch { write(err(null, -32700, 'Parse error')); return; }
    // `initialize` goes first: the messages behind it wait for its answer (they need the session id it brings)
    let flight = null;
    if (m && typeof m === 'object' && m.id !== undefined && m.id !== null && m.method === 'tools/call') { flight = { ac: new AbortController(), cancelled: false }; flights.set(JSON.stringify(m.id), flight); }
    if (m && typeof m === 'object' && m.method === 'notifications/cancelled' && m.params && m.params.requestId !== undefined) {   // AC.24
      const f = flights.get(JSON.stringify(m.params.requestId));
      if (f && !f.cancelled) { f.cancelled = true; f.ac.abort(); }
    }
    const run = Promise.resolve(gate).then(() => handle(m, flight));
    if (m && m.method === 'initialize') gate = run.catch(() => {});
    const p = run.then((a) => (m && m.id === undefined ? null : a)).then(write, (e) => write(m && m.id !== undefined ? err(m.id, -32603, 'Internal error: ' + (e && e.message)) : null)).finally(() => { pending.delete(p); if (flight && flights.get(JSON.stringify(m.id)) === flight) flights.delete(JSON.stringify(m.id)); });
    pending.add(p);
  };
  input.setEncoding?.('utf8');
  input.on('data', (chunk) => { buf += chunk; let i; while ((i = buf.indexOf('\n')) >= 0) { onLine(buf.slice(0, i)); buf = buf.slice(i + 1); } });
  return new Promise((resolve) => input.on('end', async () => { if (buf.trim()) onLine(buf); await Promise.allSettled([...pending]); closed = true; if (timer) clearInterval(timer); if (watchTimer) clearInterval(watchTimer); resolve(); }));
}
