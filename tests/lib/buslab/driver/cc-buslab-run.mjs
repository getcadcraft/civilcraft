#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * cc-buslab-run.mjs — the run script of the Bus analysis and Test bench add-ons (0.12 EC.20 / EC.21). CadCraft Studio runs it with
 * Node through the add-on run (`engine.run`, docs/ADDONS-SPEC.md § 16):   node <folder>/engine/cc-buslab-run.mjs <folder>/cc-engine-job.json
 * It reads <folder>/buslab-job.json, does ONE batch job on this computer and writes out/result.zip (result.json inside).
 * By hand:  node engine/cc-buslab-run.mjs buslab-job.json
 *
 * Job kinds (buslab-job.json: { format: 'cadcraft-buslab-job', version: 1, kind, … }):
 *   scpi   { host, port = 5025, commands: ['*IDN?', 'MEAS:VOLT?', …], timeoutMs = 3000 }
 *          Opens ONE plain TCP connection to an instrument on the network (the "raw socket" SCPI service most instruments offer;
 *          port 5025 is the usual number, not a standard), sends each command with a line feed, and for a query (a command with '?')
 *          waits for one answer line, or one IEEE 488.2 definite-length block (#<n><length><bytes>). → { answers: [{ command, answer | block (base64) | error }] }
 *          Private and loopback addresses only, unless the job says allowPublic (the panel asks the person first).
 *   can    { program = 'candump', iface: 'can0', seconds = 5 }
 *          Starts the person's OWN `candump -L <iface>` (can-utils, a separate program on Linux; nothing is bundled) for the given time
 *          and brings its log lines back. → { log: text }      { program: 'cansend', iface, frames: ['123#DEADBEEF', …] } sends frames.
 *   usbtmc { vendor, product, serial, commands, timeoutMs }   USB test-and-measurement class through the kernel's usbtmc node (Linux). → { answers }
 *   visa   { resource, commands, timeoutMs }   any other VISA resource string through the person's own python3 + pyvisa. → { answers }
 * Not a sandbox, no shell, no imports beyond Node's own. Not run by us against a real instrument or a real bus interface.
 */
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';

const log = (s) => console.log(s);
let TABLE = null;
function crc32(b) {
  if (!TABLE) { TABLE = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; TABLE[n] = c >>> 0; } }
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function zipOne(name, data) {
  const nb = Buffer.from(name), crc = crc32(data), h = Buffer.alloc(30), c = Buffer.alloc(46), e = Buffer.alloc(22);
  h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(nb.length, 26);
  c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(nb.length, 28);
  const off = 30 + nb.length + data.length;
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(1, 8); e.writeUInt16LE(1, 10); e.writeUInt32LE(46 + nb.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([h, nb, data, c, nb, e]);
}

/** Private, link-local and loopback IPv4 addresses and 'localhost' (RFC 1918, RFC 3927, RFC 1122 § 3.2.1.3). */
export function isPrivateHost(host) {
  if (host === 'localhost') return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  if ([m[1], m[2], m[3], m[4]].some((x) => Number(x) > 255)) return false;
  return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
}

export function scpiJob(job) {
  const host = String(job.host || ''), port = Number(job.port || 5025), timeoutMs = Math.max(100, Math.min(60000, Number(job.timeoutMs || 3000)));
  const commands = (Array.isArray(job.commands) ? job.commands : []).map(String).slice(0, 500);
  if (!/^[A-Za-z0-9.-]{1,253}$/.test(host)) return Promise.reject(new Error('bad_host'));
  if (!(port >= 1 && port <= 65535)) return Promise.reject(new Error('bad_port'));
  if (!isPrivateHost(host) && !job.allowPublic) return Promise.reject(new Error('public_host'));
  return new Promise((resolve, reject) => {
    const answers = [];
    let buf = Buffer.alloc(0), i = -1, timer = null, waiting = false, done = false, eatNl = false;   // eatNl: the line end that follows a block may arrive later
    const sock = net.createConnection({ host, port });
    const finish = (err) => { if (done) return; done = true; clearTimeout(timer); sock.destroy(); err ? reject(err) : resolve({ answers }); };
    const next = () => {
      i++;
      if (i >= commands.length) { finish(); return; }
      log('CCPROGRESS ' + (i / commands.length).toFixed(3));
      const cmd = commands[i].replace(/[\r\n]+/g, ' ');
      sock.write(cmd + '\n');
      if (cmd.includes('?')) { waiting = true; timer = setTimeout(() => { waiting = false; answers.push({ command: cmd, error: 'timeout' }); buf = Buffer.alloc(0); next(); }, timeoutMs); pump(); } else { answers.push({ command: cmd, answer: null }); setImmediate(next); }
    };
    const pump = () => {
      if (!waiting || !buf.length) return;
      if (buf[0] === 0x23 && buf.length >= 2) {            // IEEE 488.2 § 8.7.9 definite-length block: '#', a digit n, n digits of length, the bytes
        const n = buf[1] - 0x30;
        if (n >= 1 && n <= 9) {
          if (buf.length < 2 + n) return;
          const len = Number(buf.subarray(2, 2 + n).toString('latin1'));
          if (buf.length < 2 + n + len) return;
          const block = buf.subarray(2 + n, 2 + n + len);
          let rest = buf.subarray(2 + n + len); if (rest[0] === 0x0d) rest = rest.subarray(1); if (rest[0] === 0x0a) rest = rest.subarray(1);
          eatNl = rest.length === 0; buf = rest; waiting = false; clearTimeout(timer); answers.push({ command: commands[i], block: block.toString('base64') }); next(); return;
        }
      }
      const nl = buf.indexOf(0x0a);
      if (nl < 0) return;
      const line = buf.subarray(0, nl).toString('utf8').replace(/\r$/, '');
      buf = buf.subarray(nl + 1); waiting = false; clearTimeout(timer); answers.push({ command: commands[i], answer: line }); next();
    };
    sock.setTimeout(timeoutMs + 2000, () => finish(new Error('connect_timeout')));
    sock.on('connect', () => { sock.setTimeout(0); next(); });
    sock.on('data', (d) => { buf = Buffer.concat([buf, d]); if (eatNl && buf.length) { if (buf[0] === 0x0d) buf = buf.subarray(1); if (buf.length && buf[0] === 0x0a) buf = buf.subarray(1); eatNl = false; } pump(); });
    sock.on('error', (e) => finish(new Error('socket_' + (e.code || 'error'))));
    sock.on('close', () => { if (!done) { if (waiting) answers.push({ command: commands[i], error: 'closed' }); finish(); } });
  });
}

const IFACE = /^[A-Za-z0-9_-]{1,15}$/, FRAME = /^[0-9A-Fa-f]{3,8}#{1,2}[0-9A-Fa-fR.]*$/;
export function canJob(job, env = process.env) {
  const program = job.program === 'cansend' ? 'cansend' : 'candump';
  if (!IFACE.test(String(job.iface || ''))) return Promise.reject(new Error('bad_interface'));
  const run = (args, ms) => new Promise((resolve, reject) => {
    let out = '', err = '';
    const p = spawn(program, args, { shell: false, env, stdio: ['ignore', 'pipe', 'pipe'] });
    const t = ms ? setTimeout(() => p.kill('SIGTERM'), ms) : null;
    p.stdout.on('data', (d) => { if (out.length < 64e6) out += d; });
    p.stderr.on('data', (d) => { if (err.length < 1e5) err += d; });
    p.on('error', (e) => { clearTimeout(t); reject(new Error(e.code === 'ENOENT' ? 'not_found' : 'spawn_failed')); });
    p.on('close', (code) => { clearTimeout(t); resolve({ out, err, code }); });
  });
  if (program === 'cansend') {
    const frames = (Array.isArray(job.frames) ? job.frames : []).map(String).filter((f) => FRAME.test(f)).slice(0, 2000);
    return (async () => { let sent = 0; for (const f of frames) { const r = await run([job.iface, f]); if (r.code !== 0) throw new Error('send_failed'); sent++; } return { sent }; })();
  }
  const seconds = Math.max(0.1, Math.min(600, Number(job.seconds || 5)));
  return run(['-L', job.iface], seconds * 1000).then((r) => ({ log: r.out, stderr: r.err.slice(0, 2000) }));
}

/**
 * USB test-and-measurement class through the kernel's usbtmc driver (Linux): finds the /dev/usbtmcN node whose USB vendor, product and
 * serial match (sysfs: /sys/class/usbmisc/usbtmcN/device/../idVendor …), writes each command with a line feed and, for a query, reads one answer.
 * io = { open(devicePath) → { write(Buffer), read(max) → Promise<Buffer>, close() } } is replaceable for tests; sysRoot / devRoot likewise.
 */
export function findUsbtmc({ vendor, product, serial }, { sysRoot = '/sys/class/usbmisc', devRoot = '/dev' } = {}) {
  let names = []; try { names = fs.readdirSync(sysRoot).filter((n) => /^usbtmc\d+$/.test(n)); } catch { return null; }
  const rd = (p) => { try { return fs.readFileSync(p, 'utf8').trim(); } catch { return null; } };
  for (const n of names) {
    let up; try { up = path.dirname(fs.realpathSync(path.join(sysRoot, n, 'device'))); } catch { continue; }
    const v = rd(path.join(up, 'idVendor')), p = rd(path.join(up, 'idProduct')), sn = rd(path.join(up, 'serial'));
    if (v !== null && parseInt(v, 16) === Number(vendor) && parseInt(p, 16) === Number(product) && (sn === null || sn === String(serial) || serial === undefined)) return path.join(devRoot, n);
  }
  return null;
}
export async function usbtmcJob(job, { sysRoot, devRoot, io = null } = {}) {
  const timeoutMs = Math.max(100, Math.min(60000, Number(job.timeoutMs || 3000)));
  const commands = (Array.isArray(job.commands) ? job.commands : []).map(String).slice(0, 500);
  const dev = findUsbtmc(job, { sysRoot, devRoot });
  if (!dev) throw new Error('no_usbtmc');
  const open = io ? io.open : async (p) => { const h = await fs.promises.open(p, 'r+'); return { write: (b) => h.write(b), read: async (max) => { const b = Buffer.alloc(max); const r = await h.read(b, 0, max, null); return b.subarray(0, r.bytesRead); }, close: () => h.close() }; };
  let h; try { h = await open(dev); } catch { throw new Error('usbtmc_open_failed'); }
  const answers = [];
  try {
    for (const raw of commands) {
      const cmd = raw.replace(/[\r\n]+/g, ' ');
      await h.write(Buffer.from(cmd + '\n'));
      if (!cmd.includes('?')) { answers.push({ command: cmd, answer: null }); continue; }
      let t; const a = await Promise.race([h.read(1 << 20), new Promise((r) => { t = setTimeout(() => r(null), timeoutMs); })]); clearTimeout(t);
      if (a === null) { answers.push({ command: cmd, error: 'timeout' }); break; }
      if (a[0] === 0x23 && a.length >= 2 && a[1] >= 0x31 && a[1] <= 0x39) { const n = a[1] - 0x30, len = Number(a.subarray(2, 2 + n).toString('latin1')); answers.push({ command: cmd, block: a.subarray(2 + n, 2 + n + len).toString('base64') }); }
      else answers.push({ command: cmd, answer: a.toString('utf8').replace(/\r?\n$/, '') });
    }
  } finally { try { await h.close(); } catch { /* closed */ } }
  return { answers };
}

/**
 * Any other resource string through the person's OWN Python and pyvisa (and the VISA library they installed): a fixed script of ours is
 * handed to `python3 -c`, the job goes in on standard input. Only the programs python3 and python are ever started; the resource string is
 * checked here before it gets that far. Nothing is bundled or downloaded.
 */
const RESOURCE = /^(ASRL(\d+|\/[A-Za-z0-9._\/-]+)|(GPIB|USB|TCPIP|PXI|VXI)\d*)(::[A-Za-z0-9._,-]+)*$/i;
const PY = `import sys, json
try:
    import pyvisa
except Exception:
    print(json.dumps({"error": "no_pyvisa"})); sys.exit(0)
job = json.load(sys.stdin)
try:
    rm = pyvisa.ResourceManager()
    inst = rm.open_resource(job["resource"])
    inst.timeout = job.get("timeoutMs", 3000)
except Exception as e:
    print(json.dumps({"error": "visa_open_failed", "detail": str(e)[:200]})); sys.exit(0)
out = []
for c in job["commands"]:
    try:
        if "?" in c:
            out.append({"command": c, "answer": inst.query(c).rstrip("\\r\\n")})
        else:
            inst.write(c); out.append({"command": c, "answer": None})
    except Exception as e:
        out.append({"command": c, "error": "visa_error", "detail": str(e)[:200]}); break
try:
    inst.close()
except Exception:
    pass
print(json.dumps({"answers": out}))
`;
export function visaJob(job, env = process.env) {
  const resource = String(job.resource || '');
  if (!RESOURCE.test(resource) || resource.length > 200) return Promise.reject(new Error('bad_resource'));
  const commands = (Array.isArray(job.commands) ? job.commands : []).map((c) => String(c).replace(/[\r\n]+/g, ' ')).slice(0, 500);
  const timeoutMs = Math.max(100, Math.min(60000, Number(job.timeoutMs || 3000)));
  const tries = ['python3', 'python'];
  const one = (program) => new Promise((resolve, reject) => {
    let out = '';
    const p = spawn(program, ['-c', PY], { shell: false, env, stdio: ['pipe', 'pipe', 'ignore'] });
    const t = setTimeout(() => p.kill('SIGTERM'), timeoutMs * (commands.length + 2) + 5000);
    p.stdout.on('data', (d) => { if (out.length < 16e6) out += d; });
    p.on('error', (e) => { clearTimeout(t); reject(Object.assign(new Error(e.code === 'ENOENT' ? 'not_found' : 'spawn_failed'), { notFound: e.code === 'ENOENT' })); });
    p.on('close', () => { clearTimeout(t); try { const r = JSON.parse(out.trim().split('\n').pop()); if (r.error) reject(new Error(r.error)); else resolve({ answers: r.answers || [] }); } catch { reject(new Error('visa_no_answer')); } });
    p.stdin.on('error', () => {}); p.stdin.end(JSON.stringify({ resource, commands, timeoutMs }));
  });
  return one(tries[0]).catch((e) => (e.notFound ? one(tries[1]) : Promise.reject(e)));
}

export async function runJob(dir) {
  const job = JSON.parse(fs.readFileSync(path.join(dir, 'buslab-job.json'), 'utf8'));
  if (job.format !== 'cadcraft-buslab-job') throw new Error('bad_job');
  let result;
  try { result = { ok: true, kind: job.kind, ...(job.kind === 'scpi' ? await scpiJob(job) : job.kind === 'can' ? await canJob(job) : job.kind === 'usbtmc' ? await usbtmcJob(job) : job.kind === 'visa' ? await visaJob(job) : (() => { throw new Error('bad_kind'); })()) }; } catch (e) { result = { ok: false, kind: job.kind, error: String(e.message || e) }; }
  fs.mkdirSync(path.join(dir, 'out'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'out/result.zip'), zipOne('result.json', Buffer.from(JSON.stringify(result))));
  log('CCPROGRESS 1');
  log('CCRESULT out/result.zip');
  return result;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const arg = process.argv[2];
  if (!arg) { console.log('usage: node cc-buslab-run.mjs <job folder>/buslab-job.json'); process.exit(2); }
  runJob(path.dirname(path.resolve(arg))).then(() => process.exit(0), (e) => { console.log('CCERROR job_failed'); console.error(String(e.stack || e)); process.exit(3); });
}
