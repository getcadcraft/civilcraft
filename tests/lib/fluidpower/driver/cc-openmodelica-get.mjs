#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: a stand-alone Node script that Studio (or the person) starts outside any page; it has no language catalog, and its sentences go to its own log and result record. */
/**
 * cc-openmodelica-get.mjs: gets, checks, updates and removes the ONE pinned copy of OpenModelica the OpenModelica link add-on was tested with (FX.771).
 * Studio runs it with Node through engines.rs's add-on run (`engine.run`, declaration with `fetch` = the pin's hosts and the `{data}` folder):
 *     node <job>/engine/cc-openmodelica-get.mjs <job>/cc-engine-job.json <add-on data folder>
 * The job file is <job>/openmodelica-pin-job.json {format: "cadcraft-openmodelica-pin-job", version: 1, action: "status" | "get" | "remove"}; the pin is
 * <job>/engine/openmodelica-pin.json (the add-on's own file, sent in the package). The result goes back as one stored zip (`CCRESULT out/result.zip`) holding
 * cc-run.json, the record of the run, exactly like cc-openmodelica-run.mjs. Progress: `CCPROGRESS 0.4`. A refusal or a failed download is a finished job whose
 * record says `ok: false`, `code` and a plain `message`; `CCERROR <code>` only when the job itself is unusable.
 *
 * What it keeps (all inside <data>/openmodelica/, nothing anywhere else):
 *   current.json            {format: "cadcraft-openmodelica-current", version, dir, tag}: which unpacked copy is in use. Written LAST, by a rename.
 *   <version>-<tag>/        one unpacked copy (Linux: root/usr/bin/omc, root/linklibs/) and its receipt.json {complete: true, files: [...]}
 *   installer/              Windows: the verified installer and its receipt.json (it is run by the person, not by this script)
 *   tmp/                    downloads in progress, a new folder each `get`; the stage- folders hold the copy being unpacked. Both are removed at the start and the end.
 *
 * What it will and will not do:
 *   - https only (a test can allow http to its own server through the options of runPinJob, never through the job file, the pin or the environment), and only to
 *     the hosts in ALLOWED_HOSTS: a redirect to any other host is refused, at most 5 redirects, no credentials, no cookies;
 *   - every file is downloaded to a temp name, stopped when it grows past its pinned size, and its size and SHA-256 must equal the pin BEFORE anything is
 *     unpacked or started; a total size limit (the pin's total, never more than 3 GB) and a 60 s idle limit hold for the whole job;
 *   - a .deb is read with the allow-listed system programs dpkg-deb (or ar with xz, zstd, gzip or bzip2) and tar, never a shell; its listing is checked entry
 *     by entry BEFORE extracting (no absolute name, no `..`, no device, no symlink or hard link that leaves the folder, also not through another link, no
 *     size over the pin's limit) and the extracted tree is walked once more afterwards;
 *   - the new copy is started once (`omc --version`) in its stage folder; only when that answers does `current.json` switch to it and the older copy go.
 *     A stopped or failed job leaves the previous copy in use and no half-unpacked folder (Studio's Stop kills this process: the next job clears tmp/ and the stage- folders);
 *   - Windows: the installer is only downloaded and verified. The official installer is an NSIS program that asks for administrator rights and installs for
 *     the whole computer; this script does not run it or change anything else.
 * Self-contained apart from its sibling cc-openmodelica-run.mjs (found in the same folder) for the zip writer, the program probe and its environment.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import https from 'node:https';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const PIN_FILE = 'openmodelica-pin.json';
export const JOB_FILE = 'openmodelica-pin-job.json';
export const ALLOWED_HOSTS = Object.freeze(['build.openmodelica.org', 'archive.ubuntu.com']);
export const HARD_LIMIT_BYTES = 3 * 1024 * 1024 * 1024;
export const MAX_REDIRECTS = 5;
export const IDLE_SECONDS = 60;
const HERE = path.dirname(fileURLToPath(import.meta.url));

export class PinError extends Error { constructor(code, message) { super(message); this.code = code; } }
const fail = (code, message) => { throw new PinError(code, message); };

// ---------------------------------------------------------------- the pin
export const platformKey = (platform = process.platform, arch = process.arch) => (platform === 'linux' && arch === 'x64' ? 'linux-x64' : platform === 'win32' && arch === 'x64' ? 'windows-x64' : '');
const HEX64 = /^[0-9a-f]{64}$/;
const SAFE_FILE = /^[A-Za-z0-9][A-Za-z0-9._+~-]{0,120}$/;
const cmpVersion = (a, b) => {
  const pa = String(a).split(/[.-]/).map((x) => parseInt(x, 10) || 0), pb = String(b).split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return d < 0 ? -1 : 1; }
  return 0;
};
export { cmpVersion };

/** the pin's problems for one platform (an empty list = usable). `hosts` and `allowHttp` are the runner's own rules (a test passes others; the job never can). */
export function pinProblems(pin, key, { hosts = ALLOWED_HOSTS, allowHttp = false } = {}) {
  const out = [];
  if (!pin || pin.format !== 'cadcraft-openmodelica-pin' || pin.version !== 1) return ['The pin file is not an OpenModelica pin.'];
  const e = pin.platforms && pin.platforms[key];
  if (!e || !Array.isArray(e.files) || !e.files.length) return ['The pin has no files for this computer.'];
  if (typeof e.version !== 'string' || !/^[0-9][0-9A-Za-z.+~_-]{0,30}$/.test(e.version)) out.push('The pin has no version.');
  if (e.kind !== 'unpack' && e.kind !== 'installer') out.push('The pin does not say how to use its files.');
  if (e.files.length > 40) out.push('The pin lists too many files.');
  const seen = new Set();
  for (const f of e.files) {
    let u = null; try { u = new URL(f.url); } catch { /* checked below */ }
    if (!f || !SAFE_FILE.test(f.name || '')) out.push('A file name in the pin is not a plain name.');
    else if (seen.has(f.name)) out.push(f.name + ' is listed twice.'); else seen.add(f.name);
    if (!u || !(u.protocol === 'https:' || (allowHttp && u.protocol === 'http:'))) out.push((f && f.name) + ': the address must be https.');
    else if (!hosts.includes(u.hostname)) out.push((f && f.name) + ': the host ' + u.hostname + ' is not one this add-on may download from.');
    else if (u.username || u.password) out.push((f && f.name) + ': the address must not hold a password.');
    if (!Number.isInteger(f.bytes) || f.bytes < 1 || f.bytes > HARD_LIMIT_BYTES) out.push((f && f.name) + ': the size is missing or too big.');
    if (!HEX64.test(f.sha256 || '')) out.push((f && f.name) + ': the SHA-256 is missing.');
    if (f.unpack !== (e.kind === 'unpack' ? 'deb' : 'installer')) out.push((f && f.name) + ': it is not a ' + (e.kind === 'unpack' ? '.deb' : 'installer') + '.');
    if (f.omit !== undefined && (!Array.isArray(f.omit) || f.omit.length > 20 || !f.omit.every((x) => typeof x === 'string' && /^\.\/[A-Za-z0-9_+][A-Za-z0-9_./+-]{0,200}$/.test(x) && !x.includes('..')))) out.push((f && f.name) + ': the list of entries to leave out is not usable.');
  }
  if (e.files.reduce((s, f) => s + (Number(f.bytes) || 0), 0) > HARD_LIMIT_BYTES) out.push('The pin asks for more than 3 GB.');
  if (e.kind === 'unpack' && !/^[A-Za-z0-9_][A-Za-z0-9_./-]{0,80}$/.test(e.program || '')) out.push('The pin does not name the program.');
  return out;
}
export const totalBytes = (entry) => entry.files.reduce((s, f) => s + f.bytes, 0);
/** a short name for exactly this set of files: the same pin gives the same name, a changed file gives another */
export function pinTag(entry) {
  const h = crypto.createHash('sha256');
  for (const f of entry.files) h.update(f.name + '\n' + f.sha256 + '\n' + f.bytes + '\n' + JSON.stringify(f.omit || []) + '\n');
  return h.digest('hex').slice(0, 8);
}

// ---------------------------------------------------------------- what is kept
export const baseDir = (dataDir) => path.join(dataDir, 'openmodelica');
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const DIR_NAME = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,80}$/;
const COPY_DIR = /^[0-9][0-9A-Za-z.+~_-]*-[0-9a-f]{8}$/;

/** what is in the folder: { present, complete, version, dir, tag, program, kind, installer, why } (never throws) */
export function readManaged(dataDir) {
  const base = baseDir(dataDir);
  const cur = readJson(path.join(base, 'current.json'));
  if (cur && cur.format === 'cadcraft-openmodelica-current' && typeof cur.dir === 'string' && DIR_NAME.test(cur.dir) && !cur.dir.includes('..')) {
    const d = path.join(base, cur.dir), rc = readJson(path.join(d, 'receipt.json'));
    const program = rc && rc.program ? path.join(d, rc.program) : '';
    const complete = !!(rc && rc.format === 'cadcraft-openmodelica-receipt' && rc.complete === true && program && isFile(program));
    return { present: true, complete, kind: 'unpack', version: String(cur.version || (rc && rc.version) || ''), dir: cur.dir, tag: String(cur.tag || ''), program: complete ? program : '', installedAt: rc ? rc.finished : '', why: complete ? '' : 'The copy that was in use is not complete.' };
  }
  const irc = readJson(path.join(base, 'installer', 'receipt.json'));
  if (irc && irc.format === 'cadcraft-openmodelica-receipt' && irc.kind === 'installer') {
    const f = path.join(base, 'installer', String(irc.file || ''));
    const complete = irc.complete === true && SAFE_FILE.test(String(irc.file || '')) && isFile(f) && fs.statSync(f).size === irc.bytes;
    return { present: true, complete, kind: 'installer', version: String(irc.version || ''), dir: 'installer', tag: String(irc.tag || ''), program: '', installer: complete ? f : '', installedAt: irc.finished || '', why: complete ? '' : 'The downloaded installer is not complete.' };
  }
  return { present: false, complete: false, kind: '', version: '', dir: '', tag: '', program: '', why: '' };
}

const LIB_DIRS = ['/usr/lib/x86_64-linux-gnu', '/usr/lib/x86_64-linux-gnu/blas', '/usr/lib/x86_64-linux-gnu/lapack', '/lib/x86_64-linux-gnu', '/usr/lib64', '/usr/lib', '/lib64', '/usr/local/lib'];
const onPath = (names, env = process.env, platform = process.platform) => names.some((n) => String(env.PATH || '').split(path.delimiter).some((d) => d && isFile(path.join(d, platform === 'win32' ? n + '.exe' : n))));
/** what the person's computer must already have (the pin's `needs`), as the labels of what is missing; empty on a computer that has it all */
export function missingNeeds(entry, { env = process.env, platform = process.platform, libDirs = LIB_DIRS } = {}) {
  const out = [];
  for (const n of entry.needs || []) {
    const ok = n.kind === 'command' ? onPath(n.names, env, platform) : n.kind === 'library' ? n.names.some((x) => libDirs.some((d) => isFile(path.join(d, x)) || (() => { try { return fs.lstatSync(path.join(d, x)).isSymbolicLink(); } catch { return false; } })())) : true;
    if (!ok) out.push(n.label);
  }
  return out;
}

export function statusRecord(dataDir, pin, key, deps = {}) {
  const e = pin && pin.platforms && pin.platforms[key];
  const rec = { platform: key || (process.platform + '-' + process.arch), supported: !!e, pin: null, managed: readManaged(dataDir), needs: { missing: [] } };
  if (!e) { rec.message = 'The OpenModelica copy this add-on manages is available for 64-bit Linux and 64-bit Windows only. Use an OpenModelica you installed yourself.'; return rec; }
  rec.pin = { version: e.version, kind: e.kind, bytes: totalBytes(e), files: e.files.length, hosts: [...new Set(e.files.map((f) => new URL(f.url).hostname))].sort(), tag: pinTag(e), label: e.label || '' };
  const m = rec.managed;
  m.matchesPin = !!(m.complete && m.version === e.version && m.tag === rec.pin.tag);
  m.older = !!(m.complete && cmpVersion(m.version, e.version) < 0);
  m.differs = !!(m.complete && !m.matchesPin && !m.older);
  rec.needs.missing = e.kind === 'unpack' ? missingNeeds(e, deps) : [];
  return rec;
}

// ---------------------------------------------------------------- downloading
const sleepless = () => {};
/** one file: https only, only the allowed hosts at every hop, to <dest>.part, stopped past `bytes`, size and SHA-256 compared before it is named `dest`. */
export function download(url, dest, { bytes, sha256, hosts = ALLOWED_HOSTS, allowHttp = false, onBytes = sleepless, idleSeconds = IDLE_SECONDS, redirects = MAX_REDIRECTS, shared = null } = {}) {
  return new Promise((resolve, reject) => {
    const part = dest + '.part';
    let req = null, out = null, settled = false;
    const end = (err, val) => {
      if (settled) return; settled = true;
      try { req && req.destroy(); } catch { /* gone */ }
      const done = () => { if (err) { try { fs.rmSync(part, { force: true }); } catch { /* gone */ } reject(err); } else resolve(val); };
      if (out) out.end(done); else done();
    };
    const go = (u, left) => {
      let url2 = null; try { url2 = new URL(u); } catch { return end(new PinError('bad_address', 'A download address is not an address.')); }
      if (!(url2.protocol === 'https:' || (allowHttp && url2.protocol === 'http:'))) return end(new PinError('not_https', 'A download address is not https, so it was refused.'));
      if (!hosts.includes(url2.hostname)) return end(new PinError('host_refused', 'The download was sent to ' + url2.hostname + ', which this add-on may not download from, so it was refused.'));
      if (url2.username || url2.password) return end(new PinError('bad_address', 'A download address holds a password, so it was refused.'));
      const mod = url2.protocol === 'https:' ? https : http;
      req = mod.get(url2, { headers: { 'Accept-Encoding': 'identity' }, agent: false });
      req.setTimeout(idleSeconds * 1000, () => end(new PinError('timeout', 'The download stopped answering for ' + idleSeconds + ' seconds.')));
      req.on('error', (e) => end(new PinError('network', 'The download failed: ' + (e && e.code ? e.code : String(e && e.message || e)).slice(0, 120))));
      req.on('response', (res) => {
        const st = res.statusCode || 0;
        if (st >= 300 && st < 400 && res.headers.location) {
          res.resume();
          if (left <= 0) return end(new PinError('too_many_redirects', 'The download was passed on too many times, so it was stopped.'));
          let next = null; try { next = new URL(res.headers.location, url2).toString(); } catch { return end(new PinError('bad_address', 'A redirect went to something that is not an address.')); }
          return go(next, left - 1);
        }
        if (st !== 200) { res.resume(); return end(new PinError(st === 404 ? 'not_found' : 'http_status', st === 404 ? 'The file is no longer at its address (404). The pinned files are out of date: a newer version of the add-on carries a new pin.' : 'The server answered ' + st + '.')); }
        const len = Number(res.headers['content-length']);
        if (Number.isFinite(len) && len !== bytes) { res.resume(); return end(new PinError('size_mismatch', 'The server says the file is ' + len + ' bytes; the pin says ' + bytes + '. It was not downloaded.')); }
        out = fs.createWriteStream(part, { flags: 'w', mode: 0o600 });
        out.on('error', (e) => end(new PinError('disk', 'The file could not be written: ' + String(e && e.code || e).slice(0, 80))));
        const h = crypto.createHash('sha256');
        let n = 0;
        res.on('data', (c) => {
          n += c.length;
          if (n > bytes) return end(new PinError('size_mismatch', 'The file is bigger than the pin says (' + bytes + ' bytes), so it was stopped.'));
          if (shared) { shared.n += c.length; if (shared.n > shared.limit) return end(new PinError('too_big', 'The downloads are bigger than the pin says, so they were stopped.')); }
          h.update(c); out.write(c); onBytes(c.length);
        });
        res.on('error', (e) => end(new PinError('network', 'The download failed: ' + String(e && e.code || e).slice(0, 80))));
        res.on('end', () => {
          if (n !== bytes) return end(new PinError('size_mismatch', 'The file is ' + n + ' bytes; the pin says ' + bytes + '.'));
          const got = h.digest('hex');
          if (got !== sha256) return end(new PinError('hash_mismatch', 'The file does not match its fingerprint (SHA-256), so it was thrown away and nothing was unpacked.'));
          out.end(() => { try { fs.renameSync(part, dest); } catch (e) { return end(new PinError('disk', 'The file could not be kept: ' + String(e && e.code || e))); } settled = true; resolve({ bytes: n, sha256: got }); });
        });
      });
    };
    go(url, redirects);
  });
}

// ---------------------------------------------------------------- reading a .deb (allow-listed programs, no shell)
function chain(cmds, { maxOut = 64e6, cwd } = {}) {
  return new Promise((resolve, reject) => {
    const procs = [];
    let out = '', over = false, bad = null, closed = 0;
    const killAll = () => { for (const p of procs) { try { p.kill('SIGKILL'); } catch { /* gone */ } } };
    for (let i = 0; i < cmds.length; i++) {
      const [c, a] = cmds[i];
      const p = spawn(c, a, { stdio: ['pipe', 'pipe', 'pipe'], shell: false, cwd, windowsHide: true });
      procs.push(p);
      p.stderr.on('data', (d) => { p.errText = ((p.errText || '') + d).slice(0, 600); });
      p.on('error', (e) => { bad = bad || new PinError(e && e.code === 'ENOENT' ? 'tool_missing' : 'tool_failed', e && e.code === 'ENOENT' ? 'This computer has no program called "' + c + '", which is needed to open the downloaded packages.' : 'The program "' + c + '" could not be started.'); killAll(); });
      p.stdin.on('error', () => {});
      p.stdout.on('error', () => {});
    }
    procs[0].stdin.end();
    for (let i = 0; i < procs.length - 1; i++) procs[i].stdout.pipe(procs[i + 1].stdin);
    procs[procs.length - 1].stdout.on('data', (d) => { if (over) return; out += d; if (out.length > maxOut) { over = true; bad = bad || new PinError('too_big', 'The package lists more than it should.'); killAll(); } });
    procs.forEach((p, i) => p.on('close', (code) => {
      closed++;
      if (code !== 0 && !bad) bad = new PinError('tool_failed', 'The program "' + cmds[i][0] + '" did not finish (' + (p.errText || 'exit ' + code).trim().slice(0, 160) + ').');
      if (closed === procs.length) bad ? reject(bad) : resolve(out);
    }));
  });
}
const which = (name) => { for (const d of String(process.env.PATH || '').split(path.delimiter)) if (d && isFile(path.join(d, name))) return path.join(d, name); return ''; };

/** the commands that print a .deb's file system as a tar stream: dpkg-deb when there is one, else ar + xz, zstd, gzip or bzip2 */
async function debTarCmds(deb, { noDpkgDeb = false } = {}) {
  if (!noDpkgDeb && which('dpkg-deb')) return [['dpkg-deb', ['--fsys-tarfile', deb]]];
  const names = (await chain([['ar', ['t', deb]]])).split('\n').map((x) => x.trim());
  const member = names.find((n) => /^data\.tar(\.(gz|xz|zst|bz2))?$/.test(n));
  if (!member) fail('bad_package', 'A downloaded package has no file data in it.');
  const dec = member.endsWith('.xz') ? [['xz', ['-dc']]] : member.endsWith('.zst') ? [['zstd', ['-dc']]] : member.endsWith('.gz') ? [['gzip', ['-dc']]] : member.endsWith('.bz2') ? [['bzip2', ['-dc']]] : [];
  return [['ar', ['p', deb, member]], ...dec];
}
const LINE = /^([-dlhcbps])\S{9}\s+\d+\/\d+\s+(\d+(?:,\d+)?)\s+\d{4}-\d\d-\d\d\s+\d\d:\d\d(?::\d\d)?\s(.*)$/;
/** the entries of a .deb: [{ type: 'f'|'d'|'l'|'h'|'x', name, target, size }] */
export async function listDeb(deb, opts = {}) {
  const text = await chain([...(await debTarCmds(deb, opts)), ['tar', ['--numeric-owner', '--absolute-names', '-tvf', '-']]]);
  const entries = [];
  for (const line of text.split('\n')) {
    if (!line) continue;
    const m = LINE.exec(line);
    if (!m) fail('bad_package', 'A downloaded package could not be read.');
    const t = m[1], size = Number(m[2].split(",")[0]);
    let name = m[3], target = '';
    if (t === 'l' || t === 'h') {
      const sep = t === 'l' ? ' -> ' : ' link to ';
      const i = name.indexOf(sep);
      if (i < 0 || name.indexOf(sep, i + 1) >= 0) fail('bad_package', 'A downloaded package has a link that cannot be read safely.');
      target = name.slice(i + sep.length); name = name.slice(0, i);
    }
    entries.push({ type: t === '-' ? 'f' : t === 'd' || t === 'l' || t === 'h' ? t : 'x', name, target, size });
  }
  return entries;
}

// ---------------------------------------------------------------- the entry check (before anything is extracted)
const parts = (p) => String(p).split('/').filter((x) => x !== '' && x !== '.');
/** resolve segments through the links seen so far; null = it leaves the folder. A link met on the way is followed, so `a -> b/..` tricks are seen. */
function resolveVirtual(segs, tree, hops = { n: 0 }) {
  let cur = [];
  const stack = [...segs];
  while (stack.length) {
    const s = stack.shift();
    if (s === '..') { if (!cur.length) return null; cur.pop(); continue; }
    const next = [...cur, s], node = tree.get(next.join('/'));
    if (node && node.type === 'l') {
      if (++hops.n > 40) return null;
      if (node.target.startsWith('/')) return null;
      stack.unshift(...parts(node.target).length ? node.target.split('/').filter((x) => x !== '' && x !== '.') : []);
      continue;
    }
    cur = next;
    if (stack.length && node && node.type === 'f') return null;
  }
  return cur;
}
/** `tree` carries what earlier packages put in the folder (a Map: relative path -> {type, target}). Returns a list of refusals (empty = fine). */
export function checkEntries(entries, tree, { maxBytes = 600e6, maxEntries = 30000 } = {}) {
  const bad = [];
  let total = 0;
  if (entries.length > maxEntries) return ['The package lists more than ' + maxEntries + ' entries.'];
  for (const e of entries) {
    const raw = e.name;
    if (!raw || raw.length > 600 || /[\u0000-\u001f]/.test(raw) || raw.startsWith('/') || raw.includes('\\')) { bad.push('"' + raw.slice(0, 60) + '" is not a plain name.'); continue; }
    const segs = parts(raw);
    if (!segs.length) { if (e.type === 'd') continue; bad.push('An entry has no name.'); continue; }
    if (segs.includes('..')) { bad.push('"' + raw.slice(0, 60) + '" goes up out of the folder.'); continue; }
    if (e.type === 'x') { bad.push('"' + raw.slice(0, 60) + '" is a device or a pipe.'); continue; }
    const parent = resolveVirtual(segs.slice(0, -1), tree);
    if (!parent) { bad.push('"' + raw.slice(0, 60) + '" would be written outside the folder.'); continue; }
    const key = [...parent, segs[segs.length - 1]].join('/');
    const old = tree.get(key);
    if (e.type === 'd') {
      if (old && old.type === 'l') { bad.push('"' + raw.slice(0, 60) + '" would replace a link with a folder.'); continue; }
      if (!old) tree.set(key, { type: 'd' });
    } else if (e.type === 'f') {
      total += e.size;
      tree.set(key, { type: 'f' });
    } else if (e.type === 'l') {
      const tgt = e.target;
      if (!tgt || tgt.startsWith('/') || tgt.length > 600 || /[\u0000-\u001f]/.test(tgt) || tgt.includes('\\')) { bad.push('"' + raw.slice(0, 60) + '" is a link to ' + (tgt.startsWith('/') ? 'a place outside the folder (' + tgt.slice(0, 60) + ')' : 'something that is not a plain path') + '.'); continue; }
      tree.set(key, { type: 'l', target: tgt });
      if (resolveVirtual([...parent, ...tgt.split('/').filter((x) => x !== '' && x !== '.')], tree) === null) { bad.push('"' + raw.slice(0, 60) + '" is a link that points outside the folder.'); tree.delete(key); }
    } else if (e.type === 'h') {
      const tgt = e.target;
      if (!tgt || tgt.startsWith('/') || tgt.includes('\\') || /[\u0000-\u001f]/.test(tgt) || parts(tgt).includes('..')) { bad.push('"' + raw.slice(0, 60) + '" is a hard link to a place outside the folder.'); continue; }
      const node = tree.get(parts(tgt).join('/'));
      if (!node || node.type !== 'f') { bad.push('"' + raw.slice(0, 60) + '" is a hard link to something not in the package.'); continue; }
      tree.set(key, { type: 'f' });
    }
  }
  if (total > maxBytes) bad.push('The package would unpack to ' + Math.round(total / 1e6) + ' MB, more than the ' + Math.round(maxBytes / 1e6) + ' MB the pin allows.');
  return bad;
}
/** after extracting: every symlink in the tree must stay inside it (realpath), and nothing but files, folders and links may be there. Returns refusals. */
export function walkTree(root) {
  const bad = [];
  const real = fs.realpathSync(root);
  const inside = (p) => p === real || p.startsWith(real + path.sep);
  const walk = (d) => {
    for (const n of fs.readdirSync(d)) {
      const f = path.join(d, n), st = fs.lstatSync(f);
      if (st.isSymbolicLink()) {
        let r = null; try { r = fs.realpathSync(f); } catch { r = null; }
        if (r === null) { const t = fs.readlinkSync(f); if (t.startsWith('/') || path.resolve(d, t).indexOf(real + path.sep) !== 0 && path.resolve(d, t) !== real) bad.push(path.relative(root, f) + ' is a link that leaves the folder.'); }
        else if (!inside(r)) bad.push(path.relative(root, f) + ' is a link that leaves the folder.');
      } else if (st.isDirectory()) walk(f);
      else if (!st.isFile()) bad.push(path.relative(root, f) + ' is not a file.');
    }
  };
  walk(root);
  return bad;
}

// ---------------------------------------------------------------- the job
const rmrf = (p) => { try { fs.rmSync(p, { recursive: true, force: true }); } catch { /* gone */ } };
const hr = (b) => (b >= 1e9 ? (b / 1e9).toFixed(2) + ' GB' : b >= 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB');
const writeJsonAtomic = (f, obj) => { const t = f + '.new'; fs.writeFileSync(t, JSON.stringify(obj, null, 2)); fs.renameSync(t, f); };

/**
 * Runs the job in `dir` (the unpacked package) against the add-on's data folder.
 * options: log, dataDir (required), pinFile, platform, arch, env (all for tests); hosts, allowHttp, idleSeconds, noDpkgDeb (TESTS ONLY: they are options of this function,
 * and nothing in the job, the pin or the environment can set them).
 */
export async function runPinJob(dir, o = {}) {
  const log = o.log || ((s) => process.stdout.write(s + '\n'));
  const run = await import(pathToFileURL(path.join(HERE, 'cc-openmodelica-run.mjs')).href);
  const job = JSON.parse(fs.readFileSync(path.join(dir, JOB_FILE), 'utf8'));
  if (job.format !== 'cadcraft-openmodelica-pin-job' || job.version !== 1 || !['status', 'get', 'remove'].includes(job.action)) throw new Error('not an OpenModelica pin job');
  const out = path.join(dir, 'out');
  fs.mkdirSync(out, { recursive: true });
  const record = { format: 'cadcraft-openmodelica-pin-run', version: 1, action: job.action, ok: false, started: new Date().toISOString(), steps: [] };
  const finish = (extra = {}) => {
    Object.assign(record, extra);
    record.ended = new Date().toISOString();
    fs.writeFileSync(path.join(out, 'result.zip'), run.zipStored([['cc-run.json', Buffer.from(JSON.stringify(record, null, 2))]]));
    log('CCPROGRESS 1');
    log('CCRESULT out/result.zip');
    return record;
  };
  const dataDir = o.dataDir;
  if (!dataDir || !path.isAbsolute(dataDir) || !isDir(dataDir)) return finish({ code: 'no_data_folder', message: 'This needs a newer CadCraft Studio: it did not give the add-on a folder of its own to keep files in.' });
  const key = platformKey(o.platform, o.arch);
  const pin = readJson(o.pinFile || path.join(HERE, PIN_FILE));
  const hosts = o.hosts || ALLOWED_HOSTS;
  const base = baseDir(dataDir);
  log('CCPROGRESS 0.02');

  if (job.action === 'remove') {
    const before = readManaged(dataDir);
    rmrf(base);
    return finish({ ok: true, removed: before.present, version: before.version, message: before.kind === 'installer' ? 'The downloaded installer was removed. A copy you installed with it stays installed: remove it with Windows (Settings, Apps).' : 'Our copy was removed.', managed: readManaged(dataDir) });
  }
  const st = statusRecord(dataDir, pin, key, { env: o.env, platform: o.platform, libDirs: o.libDirs });
  if (job.action === 'status') return finish({ ok: true, ...st });
  // ---- get
  if (!pin) return finish({ code: 'bad_pin', message: 'The add-on\'s list of files could not be read.', ...st });
  if (!st.supported) return finish({ code: 'unsupported_platform', message: st.message, ...st });
  const e = pin.platforms[key];
  const probs = pinProblems(pin, key, { hosts, allowHttp: !!o.allowHttp });
  if (probs.length) return finish({ code: 'bad_pin', message: 'The add-on\'s list of files is not usable: ' + probs[0], problems: probs, ...st });
  const m = st.managed;
  if (m.complete && m.matchesPin && !job.force) return finish({ ok: true, code: 'already', message: 'The copy is already here and is the one this add-on was tested with.', ...st });
  const tmp = path.join(base, 'tmp');
  const stage = path.join(base, 'stage-' + crypto.randomBytes(4).toString('hex'));
  const cleanStale = () => { for (const n of isDir(base) ? fs.readdirSync(base) : []) if (n === 'tmp' || n.startsWith('stage-')) rmrf(path.join(base, n)); };
  try {
    fs.mkdirSync(base, { recursive: true });
    cleanStale();
    fs.mkdirSync(tmp, { recursive: true });
    const total = totalBytes(e), shared = { n: 0, limit: Math.min(HARD_LIMIT_BYTES, total) };
    let lastP = 0, lastT = 0;
    const progress = (b) => { const f = 0.03 + 0.8 * (shared.n / total), now = Date.now(); if (f - lastP >= 0.004 && now - lastT >= 250) { lastP = f; lastT = now; log('CCPROGRESS ' + f.toFixed(3)); } void b; };
    log('downloading ' + e.files.length + ' file' + (e.files.length === 1 ? '' : 's') + ', ' + hr(total) + ' in all, from ' + st.pin.hosts.join(' and '));
    let i = 0;
    for (const f of e.files) {
      i++;
      log('downloading ' + f.name + ' (' + i + ' of ' + e.files.length + ', ' + hr(f.bytes) + ')');
      await download(f.url, path.join(tmp, f.name), { bytes: f.bytes, sha256: f.sha256, hosts, allowHttp: !!o.allowHttp, idleSeconds: o.idleSeconds, onBytes: progress, shared });
      record.steps.push({ step: 'download', name: f.name, bytes: f.bytes, sha256: f.sha256 });
      log('checked ' + f.name + ': size and SHA-256 match the pin');
    }
    log('CCPROGRESS 0.85');
    const finished = new Date().toISOString();
    const receipt = { format: 'cadcraft-openmodelica-receipt', version: 1, platform: key, kind: e.kind, pinVersion: e.version, tag: pinTag(e), files: e.files.map((f) => ({ name: f.name, url: f.url, bytes: f.bytes, sha256: f.sha256 })), finished, complete: false };
    if (e.kind === 'installer') {
      const f = e.files[0], idir = path.join(base, 'installer');
      rmrf(idir); fs.mkdirSync(idir, { recursive: true });
      fs.renameSync(path.join(tmp, f.name), path.join(idir, f.name));
      Object.assign(receipt, { version: e.version, file: f.name, bytes: f.bytes, sha256: f.sha256, complete: true });
      writeJsonAtomic(path.join(idir, 'receipt.json'), receipt);
      rmrf(path.join(base, 'current.json'));
      for (const n of fs.readdirSync(base)) if (COPY_DIR.test(n)) rmrf(path.join(base, n));
      rmrf(tmp);
      log('the verified installer is at ' + path.join(idir, f.name));
      return finish({ ok: true, code: 'installer_ready', installer: path.join(idir, f.name), message: 'The OpenModelica installer was downloaded and checked. Run it, then press Check.', ...statusRecord(dataDir, pin, key, { env: o.env, platform: o.platform }) });
    }
    // ---- unpack: stage/root
    const root = path.join(stage, 'root');
    fs.mkdirSync(root, { recursive: true });
    const tree = new Map();
    for (const f of e.files) {
      const deb = path.join(tmp, f.name);
      // `omit`: entries the pin says to leave out (named exactly as the listing shows them, e.g. a link to an absolute path on the system); they are never extracted
      const omit = new Set(f.omit || []);
      const entries = (await listDeb(deb, { noDpkgDeb: !!o.noDpkgDeb })).filter((x) => !omit.has(x.name));
      const refused = checkEntries(entries, tree, { maxBytes: e.maxUnpackedBytes || 600e6 });
      if (refused.length) fail('unsafe_package', f.name + ' was refused: ' + refused[0] + (refused.length > 1 ? ' (and ' + (refused.length - 1) + ' more)' : ''));
      log('unpacking ' + f.name);
      await chain([...(await debTarCmds(deb, { noDpkgDeb: !!o.noDpkgDeb })), ['tar', ['--no-same-owner', '--anchored', '--no-wildcards', ...(f.omit || []).map((x) => '--exclude=' + x), '-xf', '-', '-C', root]]], { maxOut: 4e6 });
      const after = walkTree(root);
      if (after.length) fail('unsafe_package', f.name + ' was refused after unpacking: ' + after[0]);
    }
    log('CCPROGRESS 0.93');
    for (const a of e.after || []) {
      if (a.op !== 'link-system-lib' || !SAFE_FILE.test(a.name || '') || !/^root\/[A-Za-z0-9_/-]{1,40}$/.test(a.into || '')) fail('bad_pin', 'The add-on\'s list of files has a step this runner does not know.');
      const found = (a.find || []).find((p) => path.isAbsolute(p) && isFile(p));
      if (!found) fail('needs_library', 'This computer has no ' + path.basename((a.find || ['that library'])[0]) + ', which OpenModelica needs to build and run a model. Install your system\'s BLAS and LAPACK packages (on Ubuntu: libblas3 and liblapack3), then try again.');
      const d = path.join(stage, a.into);
      fs.mkdirSync(d, { recursive: true });
      fs.symlinkSync(found, path.join(d, a.name));
    }
    const program = path.join(stage, e.program);
    if (!isFile(program)) fail('no_program', 'The unpacked files do not hold the OpenModelica program.');
    try { fs.chmodSync(program, 0o755); } catch { /* the package set it */ }
    const probe = await run.probe(program, 'managed', { ...(o.env || process.env) });
    if (!probe.ok) {
      const need = missingNeeds(e, { env: o.env, platform: o.platform, libDirs: o.libDirs });
      fail('program_failed', 'The new copy would not start (' + probe.why + ').' + (need.length ? ' This computer is missing: ' + need.join(', ') + '.' : ''));
    }
    log('the new copy answers: ' + probe.text);
    // ---- switch: the new folder gets its final name and receipt, current.json moves by a rename, only then does the old copy go
    Object.assign(receipt, { version: e.version, program: e.program, programVersion: probe.version, complete: true });
    writeJsonAtomic(path.join(stage, 'receipt.json'), receipt);
    const finalName = e.version + '-' + pinTag(e);
    const final = path.join(base, finalName);
    rmrf(final);
    fs.renameSync(stage, final);
    writeJsonAtomic(path.join(base, 'current.json'), { format: 'cadcraft-openmodelica-current', version: e.version, dir: finalName, tag: pinTag(e), switched: new Date().toISOString() });
    for (const n of fs.readdirSync(base)) if ((COPY_DIR.test(n) && n !== finalName) || n === 'installer') rmrf(path.join(base, n));
    rmrf(tmp);
    log('CCPROGRESS 0.99');
    return finish({ ok: true, code: 'installed', message: 'OpenModelica ' + e.version + ' is ready.', programVersion: probe.version, ...statusRecord(dataDir, pin, key, { env: o.env, platform: o.platform }) });
  } catch (err) {
    rmrf(tmp); rmrf(stage);
    const code = err instanceof PinError ? err.code : 'get_failed';
    return finish({ ok: false, code, message: err instanceof PinError ? err.message : 'The download could not be finished: ' + String(err && err.message || err).slice(0, 160), ...statusRecord(dataDir, pin, key, { env: o.env, platform: o.platform }) });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const arg = process.argv[2], dataDir = process.argv[3] || '';
  if (!arg) { console.log('usage: node cc-openmodelica-get.mjs <job folder>/openmodelica-pin-job.json <add-on data folder>   (Studio passes <job folder>/cc-engine-job.json and {data})'); process.exit(2); }
  const dir = fs.existsSync(arg) && fs.statSync(arg).isDirectory() ? path.resolve(arg) : path.dirname(path.resolve(arg));
  runPinJob(dir, { dataDir }).then(() => process.exit(0), (e) => { console.log('CCERROR job_failed'); console.error(String(e.stack || e)); process.exit(3); });
}
