/* SPDX-License-Identifier: Apache-2.0 */
/**
 * runner.js — how the Bus analysis and Test bench add-ons reach a device on the person's own computer (0.12 EC.20 / EC.21). DOM-free.
 *
 * ONE bridge, the one CadCraft Studio already has and the Chip design add-on already uses: the add-on run of engines.rs
 * (docs/ADDONS-SPEC.md § 16; `window.cadcraftDesktop.engines.addonFind / addonPick / addonStart / status / result / cancel`).
 * The add-on declares { programs: ['node'], script: 'engine/cc-buslab-run.mjs', args: ['{script}', '{job}'] } and hands a stored zip:
 * buslab-job.json (what to do) + the script itself. Studio asks the person once, runs the script in a fresh folder and returns
 * out/result.zip (result.json inside). No Studio code was added for this.
 *
 * Honest limits: a run is a batch (the add-on run does not stream): one job = "send these commands and bring the answers back" or
 * "listen for N seconds and bring the log back". In a web page there is no bridge: `available()` says studio_only and the add-ons keep
 * working on files and simulated devices. Not run by us against a real instrument or a real bus interface.
 *
 *   declFor(addonId, name) → the run declaration            makePackage(job, scriptBytes) → Uint8Array
 *   studioBridge(win) → bridge | null                        studioRunner(bridge, decl) → { available(), run(job, script, opts) → result }
 */
import { zipStored, unzipStored } from './zip.js';
import { msg } from './messages.js';

export const SCRIPT = 'engine/cc-buslab-run.mjs';
export const JOB_FORMAT = 'cadcraft-buslab-job';
export const declFor = (addon, name) => Object.freeze({ addon, name, programs: ['node'], script: SCRIPT, args: ['{script}', '{job}'] });

export function makePackage(job, script) {
  if (!(script instanceof Uint8Array) || !script.length) throw new Error('makePackage: the run script is missing'); // i18n-ignore: developer assertion about makePackage arguments, no person sees it
  return zipStored({ 'buslab-job.json': JSON.stringify({ format: JOB_FORMAT, version: 1, ...job }, null, 1), [SCRIPT]: script });
}
export function resultOf(bytes) {
  const files = unzipStored(bytes);
  if (!files['result.json']) throw new Error(msg('busanalysis.m.lab.runner.the_run_brought_back_no'));
  return JSON.parse(new TextDecoder().decode(files['result.json']));
}
export function studioBridge(win = globalThis) {
  const b = win && win.cadcraftDesktop && win.cadcraftDesktop.engines;
  return b && typeof b.addonStart === 'function' && typeof b.status === 'function' ? b : null;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (code, message = code) => Object.assign(new Error(message), { code });
const codeOf = (e) => { const m = /^([a-z0-9_]+):/.exec(String((e && e.message) || e || '')); return m ? m[1] : (e && e.code) || 'bridge'; };

export function studioRunner(bridge, decl) {
  const d = { ...decl, programs: decl.programs.slice(), args: decl.args.slice() };
  return {
    kind: 'studio', decl: d,
    async available() {
      if (!bridge) return { ok: false, why: 'studio_only' };
      try { const r = await bridge.addonFind(d); return r && r.found ? { ok: true, program: r.program || 'node' } : { ok: false, why: 'no_node' }; } catch (e) { return { ok: false, why: codeOf(e) === 'unsupported' ? 'studio_only' : 'unknown' }; }
    },
    async run(job, script, { signal = null, pollMs = 250 } = {}) {
      if (!bridge) throw fail('studio_only');
      const found = await bridge.addonFind(d).catch(() => null);
      if (!found || !found.found) { const picked = await bridge.addonPick(d).catch(() => null); if (!picked) throw fail('no_node'); }
      let id;
      try { id = await bridge.addonStart(d, makePackage(job, script), {}); } catch (e) { throw fail(codeOf(e), String((e && e.message) || e)); }
      for (;;) {
        if (signal && signal.aborted) { try { await bridge.cancel(id); } catch { /* finished already */ } throw fail('cancelled'); }
        let s;
        try { s = await bridge.status(id); } catch (e) { throw fail('bridge', String((e && e.message) || e)); }
        if (s.state === 'done') return resultOf(await bridge.result(id));
        if (s.state === 'failed' || s.state === 'cancelled') throw fail(s.error || s.state, (s.log || []).slice(-5).join('\n'));
        await sleep(pollMs);
      }
    },
  };
}
