/* SPDX-License-Identifier: Apache-2.0 */
/**
 * process.js — external closed binary execution for plugins (ТЗ-004.01 H6, e.g. bridge-core).
 *
 * Only ONE binary inside the plugin's own installation folder may be started, with an explicit array
 * of arguments (no shell), loopback/files only (no filesystem rights beyond the plugin folder), a
 * timeout and cancellation. The host does not link to or inspect the binary's secrets; its result is
 * checked by the plugin. Every launch is audited in Activity with redacted arguments — secret
 * parameters never reach the log.
 */

export const PROCESS_LIMITS = Object.freeze({
  timeoutMs: 30000,
  maxArgs: 64,
  maxArgBytes: 8192,
  maxOutputBytes: 256 * 1024,
});

const SECRET_ARG_RE = /^(?:--?[\w-]*(?:key|token|secret|password|passwd|license|credential|auth)(?:=|$)|[\w-]*(?:_KEY|_TOKEN|_SECRET|_PASSWORD|_LICENSE)=)/i;
export const REDACTED = '[redacted]';

/** Redact secret arguments before anything is logged. Accepts strings or { value, secret: true }. */
export function redactArgs(args) {
  if (!Array.isArray(args)) return [];
  return args.map((a) => {
    if (a && typeof a === 'object' && a.secret === true) return REDACTED;
    const s = String(a && typeof a === 'object' ? a.value ?? '' : a);
    if (SECRET_ARG_RE.test(s)) {
      const eq = s.indexOf('=');
      return eq >= 0 ? s.slice(0, eq + 1) + REDACTED : REDACTED;
    }
    return s.slice(0, 400);
  });
}

const plainArgs = (args) => args.map((a) => (a && typeof a === 'object' && !Array.isArray(a) ? String(a.value ?? '') : String(a)));

const coded = (code, message = '') => Object.assign(new Error(message || code), { code });

export function createProcessHost({
  spawnFn = null,
  pluginDir = null,
  binary = null,
  fs = null,
  path = null,
  audit = [],
  activity = null,
  limits = PROCESS_LIMITS,
  allowReconfigure = false,
  now = () => Date.now(),
} = {}) {
  let dir = pluginDir;
  let allowed = binary;
  let rootCache = null;

  const resolveBinary = async () => {
    if (!spawnFn || !fs || !path || !dir || !allowed) return { error: coded('no_process', 'external process is not enabled') };
    if (rootCache) return rootCache;
    rootCache = (async () => {
      const root = await fs.realpath(dir);
      const full = path.isAbsolute(allowed) ? allowed : path.join(root, allowed);
      const rel = path.relative(root, full);
      if (!rel || rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) throw coded('denied', 'binary is outside the plugin folder');
      const real = await fs.realpath(full);
      const relReal = path.relative(root, real);
      if (!relReal || relReal === '..' || relReal.startsWith('..' + path.sep) || path.isAbsolute(relReal)) throw coded('denied', 'binary resolves outside the plugin folder');
      const st = await fs.lstat(real);
      if (!st.isFile() || st.isSymbolicLink()) throw coded('denied', 'binary must be a regular file');
      return { root, real, display: path.basename(real) };
    })().catch((e) => { rootCache = null; throw e instanceof Error ? (e.code ? e : coded('denied', e.message)) : coded('denied', String(e)); });
    return rootCache;
  };

  const log = (entry) => {
    const row = { at: now(), ...entry };
    if (Array.isArray(audit)) { audit.push(row); if (audit.length > 500) audit.shift(); }
    if (activity) {
      try {
        if (typeof activity.push === 'function') activity.push({ type: 'plugin_process', ...row });
        else if (typeof activity === 'function') activity({ type: 'plugin_process', ...row });
      } catch { /* Activity is optional */ }
    }
    return row;
  };

  return {
    limits: () => limits,
    configured: () => !!(spawnFn && dir && allowed),
    binary: () => allowed,
    configure({ pluginDir: nextDir, binary: nextBinary } = {}) {
      if (nextDir !== undefined && allowReconfigure) { dir = nextDir; rootCache = null; }
      // One binary per plugin: it cannot be swapped for another file after installation.
      if (nextBinary !== undefined && (allowed === null || allowReconfigure) && nextBinary !== allowed) { allowed = nextBinary; rootCache = null; }
      return this.configured();
    },
    auditLog: () => (Array.isArray(audit) ? [...audit] : []),
    /** Run the allowed binary; args are an array (strings or {value, secret:true}). */
    async spawn(args = [], opts = {}) {
      const started = now();
      const safe = Array.isArray(args) ? args : [];
      if (safe.length > limits.maxArgs || plainArgs(safe).some((a) => a.length > limits.maxArgBytes || a.includes('\0'))) {
        throw coded('bad_args', 'invalid process arguments');
      }
      let bin;
      try { bin = await resolveBinary(); } catch (e) { throw e; }
      if (bin.error) throw bin.error;
      const timeout = Number(opts.timeoutMs) > 0 ? Number(opts.timeoutMs) : limits.timeoutMs;
      const timeoutMs = Math.min(timeout, limits.timeoutMs);
      const AC = typeof AbortController === 'function' ? AbortController : null;
      const ctrl = AC ? new AC() : null;
      let timer = null, aborted = '';
      const onOuter = () => { if (!aborted) { aborted = 'cancelled'; try { ctrl && ctrl.abort(coded('cancelled')); } catch { /* gone */ } } };
      if (opts.signal) {
        if (opts.signal.aborted) onOuter();
        else if (typeof opts.signal.addEventListener === 'function') opts.signal.addEventListener('abort', onOuter, { once: true });
      }
      if (ctrl && timeoutMs > 0 && typeof setTimeout === 'function') {
        timer = setTimeout(() => { if (!aborted) { aborted = 'timeout'; try { ctrl.abort(coded('timeout')); } catch { /* gone */ } } }, timeoutMs);
      }
      let run;
      try {
        run = await Promise.resolve(spawnFn(bin.real, plainArgs(safe), { cwd: bin.root, timeoutMs, signal: ctrl ? ctrl.signal : (opts.signal || null), stdio: 'pipe', shell: false }));
      } finally {
        if (timer) clearTimeout(timer);
        if (opts.signal && typeof opts.signal.removeEventListener === 'function') opts.signal.removeEventListener('abort', onOuter);
      }
      if (aborted && !(run && (run.timedOut || run.cancelled))) {
        run = { ...(run || {}), code: -1, [aborted === 'timeout' ? 'timedOut' : 'cancelled']: true };
      }
      const elapsedMs = now() - started;
      const exitCode = run && Number.isFinite(run.code) ? run.code : -1;
      const out = {
        ok: exitCode === 0 && !(run && run.timedOut) && !(run && run.cancelled),
        code: run && run.timedOut ? 'timeout' : run && run.cancelled ? 'cancelled' : exitCode === 0 ? 'ok' : 'exit',
        exitCode, elapsedMs,
        stdout: String((run && run.stdout) || '').slice(0, limits.maxOutputBytes),
        stderr: String((run && run.stderr) || '').slice(0, limits.maxOutputBytes),
      };
      log({
        binary: bin.display, command: redactArgs(safe), timeoutMs, durationMs: elapsedMs,
        exitCode, status: out.ok ? 'ok' : out.code,
      });
      return out;
    },
  };
}
