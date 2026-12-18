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

export async function startServer({ roots = [], allow = ['read'], token = randomToken(), port = DEFAULT_PORT, host = '127.0.0.1', cors = [], timeout = 120, maxBody = 200, maxStore = 1024, log = null } = {}) {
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

  // ---- the tool thread: one call at a time, each with its own time limit ----
  let worker = null, ready = null, tools = [], seq = 0, current = null, waiting = 0, tail = Promise.resolve();
  function spawn() {
    const w = new Worker(new URL('./serve-worker.mjs', import.meta.url), { workerData: { roots: [...roots, own], allow }, stdout: true });
    w.stdout.pipe(process.stderr, { end: false });
    worker = w;
    ready = new Promise((resolve, reject) => {
      const gone = (why) => {
        if (worker === w) worker = null;
        reject(new Error(why));
        if (current && current.w === w) current.fail(new HttpError(500, 'failed', 'The call stopped the tool process (' + why + '). Open files were closed.'));
      };
      w.on('message', (m) => {
        if (m.ready) { tools = m.tools; resolve(); }
        else if (current && current.w === w && m.seq === current.seq) current.done(m);
      });
      w.on('error', (e) => gone(e.message));
      w.on('exit', (c) => gone('exit ' + c));
    });
    ready.catch(() => { /* reported by whoever waits for it */ });
  }
  async function run(op, message) {
    if (waiting >= MAX_QUEUE) throw new HttpError(503, 'busy', 'The server has ' + MAX_QUEUE + ' calls waiting. Try again shortly.');
    waiting++;
    const turn = tail.then(async () => {
      if (closed) throw new HttpError(503, 'busy', 'The server is closing.');
      if (!worker) spawn();
      await ready;
      const w = worker, id = ++seq;
      let timer;
      try {
        return await new Promise((done, fail) => {
          current = { w, seq: id, done, fail };
          timer = setTimeout(() => {
            worker = null; current = null;
            w.terminate();
            fail(new HttpError(504, 'busy', 'The call ran longer than ' + timeout + ' seconds and was stopped. Open files were closed: open them again.'));
          }, timeout * 1000);
          w.postMessage({ ...message, op, seq: id });
        });
      } finally { clearTimeout(timer); current = null; }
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
    const plot = (['dwg', 'dxf'].includes(from) && ['pdf', 'svg'].includes(ext)) || (from === 'ifc' && ['pdf', 'svg', 'png', 'dwg', 'dxf'].includes(ext));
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

  async function json(req) {
    if (!/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) throw new HttpError(415, 'invalid_argument', 'Content-Type must be application/json.');
    const limit = Math.min(MAX_JSON, maxUpload);
    if (Number(req.headers['content-length']) > limit) throw new HttpError(413, 'too_large', 'The request is too large.');
    let size = 0;
    const chunks = [];
    for await (const c of req) { size += c.length; if (size > limit) throw new HttpError(413, 'too_large', 'The request is too large.'); chunks.push(c); }
    let v;
    try { v = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new HttpError(400, 'invalid_argument', 'The body is not JSON.'); }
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
      Object.assign(corsHeaders, { 'Access-Control-Allow-Origin': origin, Vary: 'Origin', 'Access-Control-Expose-Headers': 'Content-Disposition' });
      for (const [k, v] of Object.entries(corsHeaders)) res.setHeader(k, v);
      if (req.method === 'OPTIONS') return send(res, 204, null, { 'Access-Control-Allow-Methods': 'GET, POST, DELETE', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '600' });
    }
    const m = /^Bearer (.+)$/.exec(String(req.headers.authorization || ''));
    if (!m || !tokenMatches(m[1], token)) { note({ refused: 'token' }); return send(res, 401, errorBody('permission_needed', 'A valid token is needed (Authorization: Bearer …).'), { 'WWW-Authenticate': 'Bearer realm="cadcraft serve"', Connection: 'close' }); }
    const p = url.pathname, method = req.method;
    if (url.search && !(p === '/files' && method === 'POST')) throw new HttpError(400, 'invalid_argument', 'No query strings here.');
    const only = (want) => { if (method !== want) { res.setHeader('Allow', want); throw new HttpError(405, 'invalid_argument', want + ' only.'); } };
    const answer = (r) => (r.error ? send(res, r.status || STATUS[r.error.code] || 422, { ok: false, error: r.error }) : send(res, 200, { ok: true, result: r.result }));
    note({ method, path: p });

    if (p === '/health') { only('GET'); return send(res, 200, { ok: true, name: 'cadcraft', version: PACKAGE_VERSION }); }
    if (p === '/tools') { only('GET'); return send(res, 200, { ok: true, tools }); }
    if (p === '/openapi.json') { only('GET'); return send(res, 200, openApi(tools)); }
    if (p === '/call') {
      only('POST');
      const b = await json(req);
      if (typeof b.tool !== 'string') throw new HttpError(400, 'invalid_argument', '"tool" names the tool to call.');
      return answer(await run('call', { name: b.tool, args: b.arguments === undefined ? {} : b.arguments }));
    }
    if (p === '/convert') {
      only('POST');
      const r = await convert(await json(req));
      return r.error ? answer(r) : send(res, 200, { ok: true, ...r.result });
    }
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
  return {
    openapi: '3.1.0',
    info: { title: 'cadcraft serve', version: PACKAGE_VERSION, description: 'The CadCraft model tools over HTTP, on your own machine or server.', license: { name: 'Apache-2.0', identifier: 'Apache-2.0' } },
    security: [{ bearer: [] }],
    paths: {
      '/health': { get: op('health', 'Is the server up?', jsonOf(object({ ok: { type: 'boolean' }, name: { type: 'string' }, version: { type: 'string' } }))) },
      '/tools': { get: op('tools', 'The tools the permissions allow.', jsonOf(object({ ok: { type: 'boolean' }, tools: { type: 'array', items: { type: 'object' } } }))) },
      '/call': { post: op('call', 'Run a tool.', jsonOf(object({ ok: { type: 'boolean' }, result: {} })), body({ oneOf: tools.map((t) => object({ tool: { const: t.name }, arguments: ref('args_' + t.name) }, ['tool'])) })) },
      '/convert': { post: op('convert', 'Turn a file into another kind; the result is downloaded by id.', jsonOf(object({ ok: { type: 'boolean' }, file: ref('File'), files: { type: 'array', items: ref('File') }, report: { type: 'object' } })), body(object({ id: { type: 'string', description: 'An uploaded file (or give input).' }, input: { type: 'string', description: 'A path inside a root (or give id).' }, to: { type: 'string', description: 'pdf, svg, png, dwg, dxf, step, stl, xml …' }, options: object(Object.fromEntries(CONVERT_OPTIONS.map((k) => [k, { type: BOOLEAN_OPTIONS.includes(k) ? 'boolean' : ['string', 'number'] }]))) }, ['to']))) },
      '/files': { post: op('upload', 'Upload a file.', jsonOf(ref('File')), { parameters: [{ name: 'name', in: 'query', required: true, schema: { type: 'string' } }], requestBody: { required: true, ...binary } }) },
      '/share': { post: op('share', 'Give a file inside a root an id, to download it.', jsonOf(ref('File')), body(object({ path: { type: 'string' } }, ['path']))) },
      '/files/{id}': { get: op('download', 'The bytes of a file.', binary, idParam), delete: op('forget', 'Forget a file; an upload or result is deleted.', jsonOf(object({ ok: { type: 'boolean' } })), idParam) },
      '/openapi.json': { get: op('openapi', 'This description.', jsonOf({ type: 'object' })) },
    },
    components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } }, schemas },
  };
}
