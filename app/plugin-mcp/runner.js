/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: diagnostics and audit entries are read by assistants (MCP), not shown on the page. */
/**
 * runner.js — run registered plugin scripts through the host (ТЗ-007 FR-3.4–3.10).
 *
 * preview executes nothing mutating and returns a plan; run wraps the whole execution in ONE undo step,
 * enforces timeoutSec and the edit policy (confirmEdit when --allow lacks edit), tags the generated report
 * with runId and records runHistory. Executing the script itself is delegated to an injected executor
 * (the loaded ABI 1 plugin in CivilCraft, or a sandboxed child process in headless/Node).
 */
import { findScript } from './params.js';
import { textOf } from './registry.js';

export const newRunId = (now = () => Date.now()) => 'run-' + now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);

export function createRunner(reg, opts = {}) {
  const { fs, path } = reg;
  const executor = opts.executor || null;
  const hasEdit = opts.hasEdit || (() => true);
  const step = opts.step || null;       // (label, fn) => Promise<result>
  const rollback = opts.rollback || null; // (token) => Promise<void>
  const writeFile = opts.writeFile || (fs && typeof fs.writeFile === 'function' ? (p, bytes) => fs.writeFile(p, bytes) : null);

  /** Write the runId sidecar next to a report, only inside the plugin's reportsDir. */
  const tagReport = async (p, reportPath, runId, status, durationMs, scriptId) => {
    if (!reportPath || !writeFile) return false;
    try {
      const dir = reg.expand(p.reportsDir);
      const abs = path.isAbsolute(reportPath) ? reportPath : path.join(dir, reportPath);
      const rel = path.relative(dir, abs);
      if (!rel || rel === '..' || String(rel).startsWith('..' + path.sep) || path.isAbsolute(rel)) return false;
      const meta = { runId, plugin: p.id, script: scriptId, status, durationMs,
        pluginVersion: p.version, hostVersion: reg.hostVersion, at: new Date().toISOString() };
      await writeFile(abs + '.run.json', new TextEncoder().encode(JSON.stringify(meta, null, 2)));
      try {
        const raw = await fs.readFile(abs);
        const text = textOf(raw);
        if (!/<!--\s*runId:/i.test(text)) await writeFile(abs, new TextEncoder().encode('<!-- runId: ' + runId + ' -->\n' + text));
      } catch { /* report text may not exist yet */ }
      return true;
    } catch { return false; }
  };

  const run = async (plugin, scriptRef, params = {}, { mode = 'preview', timeoutSec = 120, confirmEdit = false } = {}, ctx = {}) => {
    const t0 = Date.now();
    const p = await reg.get(plugin), s = await findScript(reg, plugin, scriptRef);
    const runId = newRunId();
    const undoStep = 'Assistant: run ' + p.id + '.' + s.id;
    const base = { plugin: p.id, script: s.id, runId, mode, undoStep: null, pluginVersion: p.version, hostVersion: reg.hostVersion,
      sha256: s.sha256, stdout: '', stderr: '', artifacts: [], reportPath: null, durationMs: 0, ok: true };

    const finish = (extra, status = 'ok') => {
      const out = { ...base, ...extra, durationMs: Date.now() - t0 };
      reg.noteRun({ runId, plugin: p.id, script: s.id, at: new Date().toISOString(), status,
        durationMs: out.durationMs, reportPath: out.reportPath, sha256: s.sha256, pluginVersion: p.version });
      reg.noteAudit({ tool: 'plugin_script_run', plugin: p.id, script: s.id, status, version: p.version, sha256: s.sha256 });
      return out;
    };
    if (mode !== 'preview' && mode !== 'run') return finish({ ok: false, code: 'invalid_mode', message: 'mode must be "preview" or "run".' }, 'fail');
    // Pre-run validation (FR-3.2): never start a script with invalid fields.
    if (typeof ctx.validate === 'function') {
      const v = await ctx.validate(p.id, s.id, params);
      if (v && v.valid === false) {
        return finish({ ok: false, code: 'invalid_params', errors: v.errors, warnings: v.warnings,
          message: 'Parameters are invalid: ' + v.errors.map((e) => e.field + ': ' + e.message).join(' ') }, 'fail');
      }
    }
    const canEdit = !!hasEdit(ctx);
    const mutates = s.mutates !== false;
    if (mode === 'run' && mutates && !canEdit && !confirmEdit) {
      return finish({ ok: false, code: 'edit_confirmation_required', message:
        'Running "' + s.id + '" can change the model or reports. Confirm with confirmEdit=true, or allow edit in the Assistants settings.' }, 'refused');
    }
    if (!executor) {
      return finish({ ok: false, code: 'no_executor',
        message: 'No script executor is attached to this host. Register one through createPluginHub({ executor }) or load the plugin in CivilCraft.' }, 'fail');
    }

    const reports = Array.isArray(s.reports) ? s.reports : [];
    const primaryReport = reports.find((r) => /\.md$/i.test(r)) || (reports[0] ? reports[0] : s.id + '.md');
    const plan = [
      { step: 'validate', detail: 'Check parameters' + (s.id ? ' for ' + s.id : '') },
      { step: 'inputs', detail: 'Use allowed input files inside ~/Documents/ArtCraft/Agents' },
      ...(mode === 'run' ? [{ step: 'model', detail: 'Apply the script result in one undo step: ' + undoStep }] : [{ step: 'model', detail: 'Preview only: no model or file changes' }]),
      { step: 'report', detail: 'Write ' + primaryReport + ' with runId ' + runId },
    ];
    const call = () => {
      const payload = {
        plugin: p, script: s, params: params || {}, mode, runId, undoStep,
        preview: mode === 'preview', timeoutMs: Math.max(1, Number(timeoutSec) || 120) * 1000,
        signal: ctx.signal, reportsDir: reg.expand(p.reportsDir),
      };
      return mode === 'preview' && typeof executor.preview === 'function' ? executor.preview(payload) : executor(payload);
    };
    const runWithTimeout = () => {
      const ms = Math.max(1, Number(timeoutSec) || 120) * 1000;
      const started = Date.now();
      return Promise.race([Promise.resolve().then(call), new Promise((_, rej) => setTimeout(() =>
        rej(Object.assign(new Error('Script "' + s.id + '" timed out after ' + Math.round(ms / 1000) + ' s; partial log follows.'), { code: 'timeout' })), ms))])
        .catch((e) => ({ ok: false, timedOut: e && e.code === 'timeout', error: e && e.message ? e.message : String(e), durationMs: Date.now() - started }));
    };

    try {
      let res;
      if (mode === 'preview') {
        res = await runWithTimeout();
      } else if (step) {
        res = await step(undoStep, runWithTimeout);
      } else res = await runWithTimeout();

      if (!res || res.ok === false) {
        const timedOut = !!(res && res.timedOut);
        return finish({
          ok: false, code: timedOut ? 'timeout' : 'script_failed', applied: false,
          message: (res && res.error) || 'The script returned an error.',
          stdout: (res && res.stdout) || '', stderr: (res && res.stderr) || '',
          timedOut, durationMs: res && res.durationMs,
        }, timedOut ? 'timeout' : 'fail');
      }
      const stdout = String(res.stdout || '');
      const stderr = String(res.stderr || '');
      const artifacts = [...new Set([...reports.map((r) => path.isAbsolute(r) ? r : path.join(reg.expand(p.reportsDir), r)), ...(res.artifacts || [])])];
      const reportPath = res.reportPath || (primaryReport ? path.join(reg.expand(p.reportsDir), primaryReport) : null);
      if (mode === 'run' && reportPath) {
        await tagReport(p, reportPath, runId, 'ok', Date.now() - t0, s.id);
      }
      const out = {
        ok: true, applied: mode === 'run', preview: mode === 'preview',
        stdout, stderr, artifacts, reportPath,
        ...(mode === 'run' ? { undoStep } : { plan: res.plan || plan, would: res.would || null }),
        ...(res.structured || {}),
      };
      return finish(out);
    } catch (e) {
      const timedOut = e && e.code === 'timeout';
      if (timedOut && typeof rollback === 'function') { try { await rollback(); } catch { /* keep the partial log */ } }
      return finish({ ok: false, code: timedOut ? 'timeout' : 'failed', applied: false,
        message: e && e.message ? e.message : String(e), timedOut }, timedOut ? 'timeout' : 'fail');
    }
  };

  return { run, newRunId };
}
