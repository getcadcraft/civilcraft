/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — protocol and developer messages of the HTTP server; nothing here is shown in an app. */
/**
 * serve.mjs — `cadcraft serve`: the model tools over HTTP (docs/AGENTS-SPEC.md "Over HTTP"). A program the person starts on
 * their own machine or server; the tools and their permissions are the ones of the MCP server.
 *
 *   const srv = await startServer({ roots: ['/srv/models'], allow: ['read'], token, port: 8787 });
 *   srv.url · srv.port · await srv.close()
 *
 *   GET  /health          {ok, name, version}
 *   GET  /tools           {tools: […]}, those the permissions allow
 *   POST /call            {tool, arguments}                       → {ok, result}
 *   POST /convert         {id | input, to, options}               → {ok, file, files, report}
 *   POST /files?name=x    the file's bytes                        → {ok, id, name, size, path}
 *   POST /share           {path}: a file inside a root gets an id → {ok, id, name, size, path}
 *   GET  /files/{id}      the bytes · DELETE /files/{id} forgets an upload or a result
 *   GET  /openapi.json    this API as OpenAPI 3.1
 *   GET  /tools/{name}    one tool: its description and argument schema
 *   POST /tools/{name}    the arguments object as the body (none = {})  → the same answer and errors as /call
 *   GET  /events          text/event-stream: call.start, progress, log, call.end (no arguments, no results), a comment every 15 s;
 *                         `change {call, tool, group, file, kind, n}` after the call.end of a call that changed a file inside a root (kind edited,
 *                         saved or written; file with forward slashes, with `root` (its index) when several roots are given; n counts that file's changes
 *                         since the server started; no arguments, results, element ids or absolute path; not filtered by X-Event-Level);
 *                         `Last-Event-ID: n` replays what the ring (five minutes, 2,000 events) still holds, `gap` says what it no longer does;
 *                         `X-Event-Level: warning` keeps log events at that level and above. At most 8 streams (the ninth: 429).
 *                         Every call answers with `X-Call-Id`, the `call` of its events.
 *
 * Rules (as live-server.mjs): `Authorization: Bearer <token>` on every request, compared in constant time, never in a URL ·
 * on a loopback address a Host other than the server's own is refused (DNS rebinding) · a request with an Origin header is
 * refused unless that origin was named with `cors` · files only inside the roots and the server's own folder for uploads and
 * results (removed on close) · bodies and stored files are limited · a call that runs past `timeout` is stopped by ending
 * its thread, which also closes the open files.
 */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { TOOL_GROUPS } from './core.mjs';
import { tokenMatches, randomToken } from './live-server.mjs';
import { Roots } from '../cli/headless/paths.mjs';
import { PACKAGE_VERSION } from '../cli/headless/apps.mjs';

export { randomToken };
export const DEFAULT_PORT = 8787;
const MB = 1048576;
const MAX_JSON = 4 * MB;
const MAX_FILES = 1000;
const MAX_QUEUE = 16;
const MAX_STREAMS = 8, RING_MAX = 2000, RING_MS = 5 * 60 * 1000, STREAM_BUFFER = MB;
const LEVELS = ['debug', 'info', 'warning', 'error'];
const LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost']);
const STATUS = { invalid_argument: 400, not_found: 404, permission_needed: 403, outside_folders: 403, busy: 503, not_open: 409, unsupported: 422, too_large: 413, result_too_large: 413, conflict: 409, needs_person: 409, failed: 422 };
const TYPES = { pdf: 'application/pdf', svg: 'image/svg+xml', png: 'image/png', json: 'application/json', html: 'text/html; charset=utf-8', xml: 'application/xml', csv: 'text/csv; charset=utf-8' };
const CONVERT_OPTIONS = ['version', 'format', 'ap', 'paper', 'view', 'layout', 'instructions', 'scale', 'level', 'portrait', 'color', 'all', 'pen', 'setup'];
const BOOLEAN_OPTIONS = ['instructions', 'portrait', 'color', 'all'];

class HttpError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }

/** A name safe to use as a file name on any system, or null. */
function safeName(name) {
  const n = String(name || '').replace(/[\u0000-\u001f\u007f\\/:*?"<>|]/g, '_').replace(/^\.+/, '').trim();
  return n && Buffer.byteLength(n) <= 200 ? n : null;
}

export async function startServer({ roots = [], allow = ['read'], token = randomToken(), port = DEFAULT_PORT, host = '127.0.0.1', cors = [], timeout = 120, maxBody = 200, maxStore = 1024, log = null, heartbeat = 15000, ask = null } = {}) {
  for (const g of allow) if (!TOOL_GROUPS.includes(g)) throw new Error('Unknown permission "' + g + '". Groups: ' + TOOL_GROUPS.join(', ') + '.');
  if (typeof token !== 'string' || token.length < 16) throw new Error('The token needs at least 16 characters.');
  const own = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'cadcraft-serve-')));   // uploads and results
  const dropOwn = () => fs.rmSync(own, { recursive: true, force: true });
  let guard;
  try { guard = new Roots([...roots, own]); } catch (e) { dropOwn(); throw e; }
  const files = new Map();   // id → {path, name, size, held: kept in our own folder}
  let stored = 0, actualPort = port, closed = false;
  const maxUpload = Math.floor(maxBody * MB), maxHeld = Math.floor(maxStore * MB);
  const note = (e) => { try { log && log(e); } catch { /* the log */ } };

  // ---- the event stream: numbered here, in the main thread (the tool thread is ended on a time limit and starts again) ----
  const ring = [];   // {id, at, kind, level, frame}
  const streams = new Set();   // {res, level}
  let lastId = 0;
  const callId = () => crypto.randomBytes(4).toString('hex');
  const frameOf = (id, kind, data) => (id ? 'id: ' + id + '\n' : '') + 'event: ' + kind + '\ndata: ' + JSON.stringify(data) + '\n\n';
  const levelNo = (l) => Math.max(0, LEVELS.indexOf(l));
  function writeTo(s, frame) {
    if (s.res.destroyed || s.res.writableEnded) return streams.delete(s);
    s.res.write(frame);   // never waited for: a slow reader must not hold a call
    if (s.res.writableLength > STREAM_BUFFER) { streams.delete(s); s.res.destroy(); }
  }
  function emit(kind, data) {
    const id = ++lastId, at = Date.now(), level = kind === 'log' ? data.level : null, frame = frameOf(id, kind, data);
    ring.push({ id, at, level, frame });
    while (ring.length > RING_MAX || (ring.length && at - ring[0].at > RING_MS)) ring.shift();
    for (const s of [...streams]) if (level === null || levelNo(level) >= s.level) writeTo(s, frame);
  }
  const changes = new Map();   // file → how many changes of it since the server started
  const countChange = (c) => { const k = (c.root === undefined ? '' : c.root + ':') + c.file, n = (changes.get(k) || 0) + 1; changes.set(k, n); return n; };
  const say = (level, message, call) => emit('log', { ...(call ? { call } : {}), level, message });
  const beat = setInterval(() => { for (const s of [...streams]) writeTo(s, ': keep-alive\n\n'); }, heartbeat);
  beat.unref();
  function openStream(req, res, corsHeaders) {
    const lvl = req.headers['x-event-level'];
    if (lvl !== undefined && !LEVELS.includes(String(lvl))) throw new HttpError(400, 'invalid_argument', 'X-Event-Level is one of ' + LEVELS.join(', ') + '.');
    const given = req.headers['last-event-id'];
    if (given !== undefined && !/^\d{1,15}$/.test(String(given))) throw new HttpError(400, 'invalid_argument', 'Last-Event-ID is the number of the last event you got.');
    if (streams.size >= MAX_STREAMS) throw new HttpError(429, 'busy', 'There are already ' + MAX_STREAMS + ' event streams open. Close one and try again.');
    const s = { res, level: lvl === undefined ? 0 : levelNo(String(lvl)) };
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Connection: 'keep-alive', 'X-Accel-Buffering': 'no', ...corsHeaders });
    res.write(': open\n\n');
    if (given !== undefined) {
      const n = Number(given), first = ring.length ? ring[0].id : lastId + 1;
      if (n > lastId) res.write(frameOf(0, 'gap', { from: 1, to: lastId }));   // the server was started again: its numbers began anew
      else if (n + 1 < first) res.write(frameOf(0, 'gap', { from: n + 1, to: first - 1 }));
      for (const e of ring) if ((n > lastId || e.id > n) && (e.level === null || levelNo(e.level) >= s.level)) res.write(e.frame);
    }
    streams.add(s);   // from here on, in the same tick: nothing falls between the replay and the live events
    res.on('close', () => streams.delete(s));
  }

  // ---- the tool thread: one call at a time, each with its own time limit ----
  let worker = null, ready = null, tools = [], known = [], seq = 0, current = null, waiting = 0, tail = Promise.resolve();
  function spawn() {
    const w = new Worker(new URL('./serve-worker.mjs', import.meta.url), { workerData: { roots: [...roots, own], allow, ask }, stdout: true });
    w.stdout.pipe(process.stderr, { end: false });
    worker = w;
    ready = new Promise((resolve, reject) => {
      const gone = (why) => {
        if (worker === w) worker = null;
        reject(new Error(why));
        if (current && current.w === w) current.fail(new HttpError(500, 'failed', 'The call stopped the tool process (' + why + '). Open files were closed.'));
      };
      w.on('message', (m) => {
        if (m.ready) { tools = m.tools; known = m.known || []; resolve(); }
        else if (m.note) { if (current && current.w === w && m.seq === current.seq && current.call) emit('progress', { call: current.call, done: m.done, ...(m.total !== undefined ? { total: m.total } : {}), ...(m.message ? { message: String(m.message).slice(0, 200) } : {}) }); }
        else if (current && current.w === w && m.seq === current.seq) current.done(m);
      });
      w.on('error', (e) => gone(e.message));
      w.on('exit', (c) => gone('exit ' + c));
    });
    ready.catch(() => { /* reported by whoever waits for it */ });
  }
  /** `meta.call` (an id) and `meta.tool`: the call is written to the event stream (name and ids only, never arguments or results). */
  async function run(op, message, meta = {}) {
    if (waiting >= MAX_QUEUE) throw new HttpError(503, 'busy', 'The server has ' + MAX_QUEUE + ' calls waiting. Try again shortly.');
    waiting++;
    const call = meta.call || null;
    const turn = tail.then(async () => {
      if (closed) throw new HttpError(503, 'busy', 'The server is closing.');
      if (!worker) spawn();
      await ready;
      const w = worker, id = ++seq, t0 = Date.now();
      let timer, outcome = { ok: false, code: 'failed' }, changed = null, inside = [];
      if (call) emit('call.start', { call, tool: meta.tool || null, at: new Date(t0).toISOString() });
      try {
        const r = await new Promise((done, fail) => {
          current = { w, seq: id, done, fail, call };
          timer = setTimeout(() => {
            worker = null; current = null;
            w.terminate();
            const e = new HttpError(504, 'busy', 'The call ran longer than ' + timeout + ' seconds and was stopped. Open files were closed: open them again.');
            e.timedOut = true;
            fail(e);
          }, timeout * 1000);
          w.postMessage({ ...message, op, seq: id });
        });
        outcome = r.error ? { ok: false, code: r.error.code } : { ok: true };
        if (!r.error && r.change) changed = r.change;
        if (!r.error && r.changes) inside = r.changes;   // MW.1721: the calls inside a batch
        if (call && r.error && ['permission_needed', 'outside_folders'].includes(r.error.code)) say('warning', 'The call was refused (' + r.error.code + ').', call);
        return r;
      } catch (e) {
        outcome = { ok: false, code: e.timedOut ? 'timeout' : e.code || 'failed' };
        if (call && e.timedOut) say('error', 'The call ran longer than ' + timeout + ' seconds and was stopped; open files were closed.', call);
        else if (call && e instanceof HttpError === false) say('error', 'The call stopped the tool process.', call);
        throw e;
      } finally {
        clearTimeout(timer); current = null;
        if (call) emit('call.end', { call, ok: outcome.ok, ...(outcome.ok ? {} : { code: outcome.code }), ms: Date.now() - t0 });
        if (call && changed) emit('change', { call, tool: meta.tool || changed.tool, group: changed.group, file: changed.file, ...(changed.root !== undefined ? { root: changed.root } : {}), kind: changed.kind, n: countChange(changed) });
        if (call) for (const c of inside) emit('change', { call, tool: c.tool, group: c.group, file: c.file, ...(c.root !== undefined ? { root: c.root } : {}), kind: c.kind, n: countChange(c) });
      }
    });
    tail = turn.catch(() => {});
    try { return await turn; } finally { waiting--; }
  }

  // ---- files ----
  const info = (id) => { const f = files.get(id); return { id, name: f.name, size: f.size, path: f.path }; };
  function register(file, held, size = fs.statSync(file).size) {
    if (files.size >= MAX_FILES) throw new HttpError(507, 'too_large', 'The server holds ' + MAX_FILES + ' files. Delete some (DELETE /files/{id}).');
    const id = crypto.randomBytes(16).toString('hex');
    files.set(id, { path: file, name: path.basename(file), size, held });
    return id;
  }
  const fileOf = (id) => { const f = typeof id === 'string' && files.get(id); if (!f) throw new HttpError(404, 'not_found', 'There is no file with that id.'); return f; };
  /** An existing file inside the roots (the real path), for /share and /convert. */
  function inRoots(p) {
    try { return guard.read(p); }
    catch (e) { const code = e.code === 'missing' ? 'not_found' : e.code === 'invalid' ? 'invalid_argument' : 'outside_folders'; throw new HttpError(STATUS[code], code, e.message); }
  }

  async function upload(req, name) {
    const declared = Number(req.headers['content-length']);
    if (declared > maxUpload) throw new HttpError(413, 'too_large', 'A file may be ' + maxBody + ' MB at most.');
    if (files.size >= MAX_FILES) throw new HttpError(507, 'too_large', 'The server holds ' + MAX_FILES + ' files. Delete some (DELETE /files/{id}).');
    const dir = fs.mkdtempSync(path.join(own, 'up-'));
    const file = path.join(dir, name);
    let size = 0, fd = null;
    try {
      fd = fs.openSync(file, 'wx', 0o600);
      for await (const c of req) {
        size += c.length; stored += c.length;
        if (size > maxUpload) throw new HttpError(413, 'too_large', 'A file may be ' + maxBody + ' MB at most.');
        if (stored > maxHeld) throw new HttpError(507, 'too_large', 'The server\'s space for uploads and results (' + maxStore + ' MB) is full. Delete some files.');
        fs.writeSync(fd, c);
      }
      fs.closeSync(fd); fd = null;
      return register(file, true, size);
    } catch (e) {
      if (fd !== null) fs.closeSync(fd);
      stored -= size;
      fs.rmSync(dir, { recursive: true, force: true });
      throw e;
    }
  }

  async function convert(body) {
    const { id, input, to, options = {} } = body;
    if ((id === undefined) === (input === undefined)) throw new HttpError(400, 'invalid_argument', 'Give one of "id" (an uploaded file) or "input" (a path inside a root).');
    if (typeof to !== 'string' || !/^[a-z0-9]{2,8}$/i.test(to)) throw new HttpError(400, 'invalid_argument', '"to" is the ending of the wanted file, such as "pdf" or "dxf".');
    if (!options || typeof options !== 'object' || Array.isArray(options)) throw new HttpError(400, 'invalid_argument', '"options" is an object.');
    const source = inRoots(id !== undefined ? fileOf(id).path : input);
    const ext = to.toLowerCase(), from = path.extname(source).slice(1).toLowerCase();
    // a drawing or a model to paper is what `cadcraft plot` does; everything else is `cadcraft convert`
    const plot = (['dwg', 'dxf'].includes(from) && ['pdf', 'svg', 'png'].includes(ext)) || (from === 'ifc' && ['pdf', 'svg', 'png', 'dwg', 'dxf'].includes(ext));
    const flags = {};
    for (const [k, v] of Object.entries(options)) {
      if (!CONVERT_OPTIONS.includes(k)) throw new HttpError(400, 'invalid_argument', 'There is no option "' + k + '". Options: ' + CONVERT_OPTIONS.join(', ') + '.');
      if (BOOLEAN_OPTIONS.includes(k) ? v !== true && v !== false : typeof v !== 'string' && typeof v !== 'number') throw new HttpError(400, 'invalid_argument', 'Option "' + k + '" takes ' + (BOOLEAN_OPTIONS.includes(k) ? 'true or false.' : 'text or a number.'));
      if (v !== false) flags['--' + k] = v === true ? true : String(v);
    }
    if (stored >= maxHeld) throw new HttpError(507, 'too_large', 'The server\'s space for uploads and results (' + maxStore + ' MB) is full. Delete some files.');
    const dir = fs.mkdtempSync(path.join(own, 'out-'));
    try {
      const output = path.join(dir, path.basename(source).replace(/(\.partcraft-manual\.json|\.partcraft\.json|\.civilcraft\.json|\.[^.]+)$/i, '') + '.' + ext);
      const r = await run('convert', { command: plot ? 'plot' : 'convert', input: source, output, flags });
      if (r.error) return r;
      const made = fs.readdirSync(dir).sort((a, b) => (path.join(dir, b) === output) - (path.join(dir, a) === output));
      if (!made.length) throw new HttpError(422, 'failed', 'Nothing was written.');
      const out = made.map((n) => { const f = path.join(dir, n), size = fs.statSync(f).size; stored += size; return info(register(f, true, size)); });
      const { from: _f, out: _o, files: _l, ok: _k, ...report } = r.result;
      return { result: { file: out[0], files: out, report: { ...report, ...(r.notes && r.notes.length ? { notes: r.notes } : {}) } } };
    } finally {
      if (!fs.readdirSync(dir).length) fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  // ---- MW.1198: prerendered views: a drawing read once, its views as pictures in a folder of the server's own (cadcraft prerender) ----
  const viewsDir = path.join(own, 'views'), viewSizes = new Map();
  const dirSize = (d) => fs.readdirSync(d).reduce((n, f) => n + fs.statSync(path.join(d, f)).size, 0);
  async function prerenderCall(body) {
    if (!allow.includes('export')) throw new HttpError(403, 'permission_needed', 'Prerendering writes files, so it needs the export permission. Start the server with --allow export.');
    const { id, input, size, color } = body;
    if ((id === undefined) === (input === undefined)) throw new HttpError(400, 'invalid_argument', 'Give one of "id" (an uploaded file) or "input" (a path inside a root).');
    if (size !== undefined && !(Number.isInteger(size) && size >= 200 && size <= 4000)) throw new HttpError(400, 'invalid_argument', '"size" is the long side in pixels, a whole number from 200 to 4000.');
    if (color !== undefined && typeof color !== 'boolean') throw new HttpError(400, 'invalid_argument', '"color" is true or false.');
    const source = inRoots(id !== undefined ? fileOf(id).path : input);
    if (!['dwg', 'dxf'].includes(path.extname(source).slice(1).toLowerCase())) throw new HttpError(422, 'unsupported', 'Prerendering reads a .dwg or .dxf drawing.');
    if (stored >= maxHeld) throw new HttpError(507, 'too_large', 'The server\'s space for uploads and results (' + maxStore + ' MB) is full. Delete some files.');
    fs.mkdirSync(viewsDir, { recursive: true });
    const r = await run('prerender', { input: source, out: viewsDir, size: size ?? 1600, color: color === true });
    if (r.error) return r;
    const v = r.result;
    if (!viewSizes.has(v.id)) { const n = dirSize(path.join(viewsDir, v.id)); viewSizes.set(v.id, n); stored += n; }
    return { result: { id: v.id, cached: v.cached, name: v.view.name, made: v.view.made, files: v.files.map((f) => ({ name: f, url: '/views/' + v.id + '/' + f })), views: v.view.views.map((x) => ({ n: x.n, name: x.name, kind: x.kind, png: x.png, svg: x.svg, snap: x.snap, pixels: x.pixels, layers: x.layers.length, picturesLeftOut: x.pictures })) } };
  }
  /** One file of a view, by the names view.json lists (never a path from the request). */
  function viewFile(res, id, name, corsHeaders = {}) {
    let list = null;
    try { list = JSON.parse(fs.readFileSync(path.join(viewsDir, id, 'view.json'), 'utf8')); } catch { /* not there */ }
    const ok = list && list.format === 'cadcraft-view' && (name === 'view.json' || list.views.some((v) => name === v.png || name === v.svg || name === v.snap));
    if (!ok) throw new HttpError(404, 'not_found', 'There is no such view file.');
    const real = path.join(viewsDir, id, name), ext = path.extname(name).slice(1).toLowerCase();
    const h = { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Content-Length': fs.statSync(real).size, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff', ...corsHeaders };
    if (ext === 'svg') h['Content-Security-Policy'] = "default-src 'none'; style-src 'unsafe-inline'";
    res.writeHead(200, h);
    const stream = fs.createReadStream(real);
    stream.on('error', () => res.destroy());
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  }

  function remove(id) {
    const f = fileOf(id);
    files.delete(id);
    if (f.held) {
      fs.rmSync(f.path, { force: true });
      stored -= f.size;
      try { fs.rmdirSync(path.dirname(f.path)); } catch { /* other results of the same conversion */ }
    }
  }

  // ---- HTTP ----
  const send = (res, status, body, headers = {}) => {
    if (res.headersSent || res.destroyed) return;
    const h = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers };
    if (body === null) { res.writeHead(status, h); res.end(); return; }
    const text = JSON.stringify(body);
    res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text), ...h });
    res.end(text);
  };
  const errorBody = (code, message, next = []) => ({ ok: false, error: { code, message, next } });

  async function json(req, lenient = false) {
    if (!lenient && !/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) throw new HttpError(415, 'invalid_argument', 'Content-Type must be application/json.');
    const limit = Math.min(MAX_JSON, maxUpload);
    if (Number(req.headers['content-length']) > limit) throw new HttpError(413, 'too_large', 'The request is too large.');
    let size = 0;
    const chunks = [];
    for await (const c of req) { size += c.length; if (size > limit) throw new HttpError(413, 'too_large', 'The request is too large.'); chunks.push(c); }
    let v;
    const text = Buffer.concat(chunks).toString('utf8');
    if (lenient && !text.trim()) return {};   // POST /tools/{name} with no body: no arguments
    try { v = JSON.parse(text); } catch { throw new HttpError(400, 'invalid_argument', 'The body is not JSON.'); }
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new HttpError(400, 'invalid_argument', 'The body is a JSON object.');
    return v;
  }

  async function onRequest(req, res) {
    const url = new URL(req.url, 'http://localhost');
    if (LOOPBACK.has(host)) {
      const given = String(req.headers.host || '').toLowerCase();
      if (!['127.0.0.1', 'localhost', '[::1]'].some((h) => given === h + ':' + actualPort)) return send(res, 403, errorBody('permission_needed', 'Forbidden host.'));
    }
    const origin = req.headers.origin;
    const corsHeaders = {};
    if (origin !== undefined) {
      if (!cors.includes(origin)) return send(res, 403, errorBody('permission_needed', 'Requests from web pages are refused. Start the server with --cors <origin> to allow one.'));
      Object.assign(corsHeaders, { 'Access-Control-Allow-Origin': origin, Vary: 'Origin', 'Access-Control-Expose-Headers': 'Content-Disposition, X-Call-Id' });
      for (const [k, v] of Object.entries(corsHeaders)) res.setHeader(k, v);
      if (req.method === 'OPTIONS') return send(res, 204, null, { 'Access-Control-Allow-Methods': 'GET, POST, DELETE', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, Last-Event-ID, X-Event-Level', 'Access-Control-Max-Age': '600' });
    }
    const m = /^Bearer (.+)$/.exec(String(req.headers.authorization || ''));
    if (!m || !tokenMatches(m[1], token)) { note({ refused: 'token' }); return send(res, 401, errorBody('permission_needed', 'A valid token is needed (Authorization: Bearer …).'), { 'WWW-Authenticate': 'Bearer realm="cadcraft serve"', Connection: 'close' }); }
    const p = url.pathname, method = req.method;
    if (url.search && !(p === '/files' && method === 'POST')) throw new HttpError(400, 'invalid_argument', 'No query strings here.');
    const only = (want) => { if (method !== want) { res.setHeader('Allow', want); throw new HttpError(405, 'invalid_argument', want + ' only.'); } };
    const answer = (r) => (r.error ? send(res, r.status || STATUS[r.error.code] || 422, { ok: false, error: r.error }) : send(res, 200, { ok: true, result: r.result }));
    note({ method, path: p });
    const allowHint = () => '--allow with the group the tool belongs to (' + TOOL_GROUPS.join(', ') + ')';
    /** /call and /tools/{name}: one path, the same permission checks and answers. */
    const callTool = (name, args) => {
      const call = callId();
      res.setHeader('X-Call-Id', call);
      return run('call', { name, args }, { call, tool: tools.some((t) => t.name === name) ? name : null });
    };

    if (p === '/health') { only('GET'); return send(res, 200, { ok: true, name: 'cadcraft', version: PACKAGE_VERSION }); }
    if (p === '/tools') { only('GET'); return send(res, 200, { ok: true, tools }); }
    if (p === '/openapi.json') { only('GET'); return send(res, 200, openApi(tools)); }
    if (p === '/call') {
      only('POST');
      const b = await json(req);
      if (typeof b.tool !== 'string') throw new HttpError(400, 'invalid_argument', '"tool" names the tool to call.');
      return answer(await callTool(b.tool, b.arguments === undefined ? {} : b.arguments));
    }
    if (p === '/events') { only('GET'); return openStream(req, res, corsHeaders); }
    const one_tool = /^\/tools\/([^/]{1,120})$/.exec(p);
    if (one_tool) {
      let name = '';
      try { name = decodeURIComponent(one_tool[1]); } catch { /* not a name */ }
      if (!/^[A-Za-z0-9_.-]{1,80}$/.test(name)) throw new HttpError(404, 'not_found', 'There is no such tool. GET /tools lists them.');
      if (method === 'GET') {
        const t = tools.find((x) => x.name === name);
        if (t) return send(res, 200, { ok: true, tool: t });
        if (known.includes(name)) throw new HttpError(403, 'permission_needed', 'The tool "' + name + '" needs a permission this server was not started with. Start the server with ' + allowHint('') + '.');
        throw new HttpError(404, 'not_found', 'There is no such tool. GET /tools lists them.');
      }
      only('POST');
      return answer(await callTool(name, await json(req, true)));
    }
    if (p === '/convert') {
      only('POST');
      const r = await convert(await json(req));
      return r.error ? answer(r) : send(res, 200, { ok: true, ...r.result });
    }
    if (p === '/prerender') {
      only('POST');
      const r = await prerenderCall(await json(req));
      return r.error ? answer(r) : send(res, 200, { ok: true, ...r.result });
    }
    const vf = /^\/views\/([0-9a-f]{32})\/([A-Za-z0-9._-]{1,64})$/.exec(p);
    if (vf) { only('GET'); return void viewFile(res, vf[1], vf[2], corsHeaders); }
    if (p === '/share') {
      only('POST');
      const b = await json(req);
      if (typeof b.path !== 'string') throw new HttpError(400, 'invalid_argument', '"path" is a file inside a root.');
      return send(res, 200, { ok: true, ...info(register(inRoots(b.path), false)) });
    }
    if (p === '/files') {
      only('POST');
      const name = safeName(url.searchParams.get('name'));
      if (!name) throw new HttpError(400, 'invalid_argument', 'Give the file\'s name: POST /files?name=house.ifc');
      return send(res, 200, { ok: true, ...info(await upload(req, name)) });
    }
    const one = /^\/files\/([0-9a-f]{32})$/.exec(p);
    if (one) {
      if (method === 'DELETE') { remove(one[1]); return send(res, 200, { ok: true }); }
      only('GET');
      const f = fileOf(one[1]);
      const real = inRoots(f.path);   // it may have been replaced by a link since
      const size = fs.statSync(real).size;
      const stream = fs.createReadStream(real);
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(real).slice(1).toLowerCase()] || 'application/octet-stream', 'Content-Length': size, 'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(f.name).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase()), 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      stream.on('error', () => res.destroy());
      res.on('close', () => stream.destroy());
      return void stream.pipe(res);
    }
    throw new HttpError(404, 'not_found', 'There is nothing here. GET /openapi.json describes the server.');
  }

  const server = http.createServer((req, res) => {
    onRequest(req, res).catch((e) => {
      const known = e instanceof HttpError;
      if (!known) process.stderr.write('cadcraft serve: ' + (e && e.stack || e) + '\n');
      send(res, known ? e.status : 500, errorBody(known ? e.code : 'failed', known ? e.message : 'Internal error.'), { Connection: 'close' });
    });
  });
  server.requestTimeout = 10 * 60 * 1000;   // a slow upload ends; calls have their own limit
  server.headersTimeout = 30 * 1000;

  async function close() {
    if (closed) return;
    closed = true;
    clearInterval(beat);
    for (const s of [...streams]) { streams.delete(s); try { s.res.end(); } catch { /* gone */ } }
    await new Promise((r) => { server.close(() => r()); server.closeAllConnections(); });
    if (worker) await worker.terminate();
    dropOwn();
  }

  try {
    spawn();
    await ready;
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, host, () => { actualPort = server.address().port; resolve(); }); });
  } catch (e) {
    closed = true;
    if (worker) await worker.terminate();
    dropOwn();
    throw e;
  }
  const shown = host === '::1' ? '[::1]' : host === '0.0.0.0' || host === '::' ? '127.0.0.1' : host;
  return { url: 'http://' + shown + ':' + actualPort, port: actualPort, token, folder: own, close };
}

/** This server's API as OpenAPI 3.1, with one argument schema per allowed tool. */
export function openApi(tools) {
  const ref = (n) => ({ $ref: '#/components/schemas/' + n });
  const jsonOf = (schema) => ({ content: { 'application/json': { schema } } });
  const object = (properties, required = []) => ({ type: 'object', properties, required });
  const op = (operationId, summary, response, extra = {}) => ({
    operationId, summary, ...extra,
    responses: { 200: { description: 'Done.', ...response }, 401: { description: 'No token or a wrong one.', ...jsonOf(ref('Failure')) }, default: { description: 'Refused or failed.', ...jsonOf(ref('Failure')) } },
  });
  const body = (schema) => ({ requestBody: { required: true, ...jsonOf(schema) } });
  const idParam = { parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', pattern: '^[0-9a-f]{32}$' } }] };
  const binary = { content: { 'application/octet-stream': { schema: { type: 'string', format: 'binary' } } } };
  const schemas = {
    Failure: object({ ok: { const: false }, error: object({ code: { type: 'string' }, message: { type: 'string' }, next: { type: 'array', items: { type: 'string' } } }, ['code', 'message']) }, ['ok', 'error']),
    File: object({ id: { type: 'string' }, name: { type: 'string' }, size: { type: 'integer' }, path: { type: 'string', description: 'Where the server keeps it; tools take it as a path argument.' } }, ['id', 'name', 'size', 'path']),
  };
  for (const t of tools) schemas['args_' + t.name] = { description: t.description, ...t.inputSchema };
  const perTool = {};
  for (const t of tools) {
    const summary = String(t.description || t.name).split(/(?<=[.!?])\s/)[0].slice(0, 200);
    perTool['/tools/' + t.name] = {
      get: op('tool_' + t.name + '_schema', 'Describe ' + t.name + ': its argument schema.', jsonOf(object({ ok: { type: 'boolean' }, tool: { type: 'object' } }))),
      post: op('tool_' + t.name, summary, jsonOf(object({ ok: { type: 'boolean' }, result: {} })), { description: t.description, ...{ requestBody: { required: false, ...jsonOf(ref('args_' + t.name)) } } }),
    };
  }
  return {
    openapi: '3.1.0',
    info: { title: 'cadcraft serve', version: PACKAGE_VERSION, description: 'The CadCraft model tools over HTTP, on your own machine or server.', license: { name: 'Apache-2.0', identifier: 'Apache-2.0' } },
    security: [{ bearer: [] }],
    paths: {
      '/health': { get: op('health', 'Is the server up?', jsonOf(object({ ok: { type: 'boolean' }, name: { type: 'string' }, version: { type: 'string' } }))) },
      '/tools': { get: op('tools', 'The tools the permissions allow.', jsonOf(object({ ok: { type: 'boolean' }, tools: { type: 'array', items: { type: 'object' } } }))) },
      '/call': { post: op('call', 'Run a tool.', jsonOf(object({ ok: { type: 'boolean' }, result: {} })), body({ oneOf: tools.map((t) => object({ tool: { const: t.name }, arguments: ref('args_' + t.name) }, ['tool'])) })) },
      '/prerender': { post: op('prerender', 'A drawing read once and its views written as pictures in a folder of the server\'s own (needs the export permission): view.json, and for the model and each layout <n>.png, <n>.svg, <n>.snap.json. A second call for the same drawing is answered from the folder (cached: true).', jsonOf(object({ ok: { type: 'boolean' }, id: { type: 'string' }, cached: { type: 'boolean' }, name: { type: 'string' }, made: { type: 'string' }, files: { type: 'array', items: object({ name: { type: 'string' }, url: { type: 'string' } }) }, views: { type: 'array', items: { type: 'object' } } })), body(object({ id: { type: 'string', description: 'An uploaded drawing (or give input).' }, input: { type: 'string', description: 'A .dwg or .dxf path inside a root (or give id).' }, size: { type: 'integer', minimum: 200, maximum: 4000, description: 'Long side of the pictures in pixels (default 1600).' }, color: { type: 'boolean', description: 'Layer colors instead of black on white.' } }))) },
      '/views/{id}/{file}': { get: op('view_file', 'One file of a prerendered view, by a name view.json lists. Sent as unchanging (immutable, a year); an SVG carries a Content-Security-Policy that allows no script.', { content: { '*/*': { schema: { type: 'string', format: 'binary' } } } }, { parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', pattern: '^[0-9a-f]{32}$' } }, { name: 'file', in: 'path', required: true, schema: { type: 'string' } }] }) },
      '/convert': { post: op('convert', 'Turn a file into another kind; the result is downloaded by id.', jsonOf(object({ ok: { type: 'boolean' }, file: ref('File'), files: { type: 'array', items: ref('File') }, report: { type: 'object' } })), body(object({ id: { type: 'string', description: 'An uploaded file (or give input).' }, input: { type: 'string', description: 'A path inside a root (or give id).' }, to: { type: 'string', description: 'pdf, svg, png, dwg, dxf, step, stl, xml …' }, options: object(Object.fromEntries(CONVERT_OPTIONS.map((k) => [k, { type: BOOLEAN_OPTIONS.includes(k) ? 'boolean' : ['string', 'number'] }]))) }, ['to']))) },
      '/files': { post: op('upload', 'Upload a file.', jsonOf(ref('File')), { parameters: [{ name: 'name', in: 'query', required: true, schema: { type: 'string' } }], requestBody: { required: true, ...binary } }) },
      '/share': { post: op('share', 'Give a file inside a root an id, to download it.', jsonOf(ref('File')), body(object({ path: { type: 'string' } }, ['path']))) },
      '/files/{id}': { get: op('download', 'The bytes of a file.', binary, idParam), delete: op('forget', 'Forget a file; an upload or result is deleted.', jsonOf(object({ ok: { type: 'boolean' } })), idParam) },
      '/openapi.json': { get: op('openapi', 'This description.', jsonOf({ type: 'object' })) },
      '/events': { get: op('events', 'The event stream (text/event-stream): call.start, progress, log, call.end, and change {call, tool, group, file, kind: edited|saved|written, n, root?} after a call that changed a file inside a root (a path with forward slashes, never an absolute one; no arguments or results; X-Event-Level does not filter it). Headers: Last-Event-ID to catch up, X-Event-Level for the log level.', { content: { 'text/event-stream': { schema: { type: 'string' } } } }, { parameters: [{ name: 'Last-Event-ID', in: 'header', required: false, schema: { type: 'string', pattern: '^[0-9]+$' } }, { name: 'X-Event-Level', in: 'header', required: false, schema: { type: 'string', enum: LEVELS } }] }) },
      ...perTool,
    },
    components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } }, schemas },
  };
}
