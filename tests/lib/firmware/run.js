/* SPDX-License-Identifier: Apache-2.0 */
/**
 * run.js — how the Firmware add-on reaches the person's own compiler, make, CMake, git and flashing program (0.12 EC.17). DOM-free;
 * imports the stored-zip code of the Chip design runners (../chip/run/zip.js), whose bridge this copies (lib/chip/run/runner.js):
 * Studio's engines.rs add-on run (docs/ADDONS-SPEC.md § 16, permission `engine.run`). The add-on declares
 *     { addon: 'firmware', programs: ['node'], script: 'engine/cc-firmware-run.mjs', args: ['{script}', '{job}'] }
 * and hands a stored zip: firmware-job.json (the steps), the script, and — when no project folder is named — the files opened in the panel.
 * Studio asks the person once, runs the script, and returns out/result.zip. A browser has no bridge: nothing here runs there, and
 * `handPackage` gives the same package as a file to run by hand.
 *
 *   DECL · SCRIPT
 *   buildSteps({ system: 'make' | 'cmake', target, jobs, buildDir, generator, toolchain })    → steps
 *   flashSteps({ tool: 'make' | 'openocd' | 'pyocd' | 'st-flash' | 'dfu-util' | 'west', image, interfaceCfg, targetCfg, address, target, makeTarget }) → steps
 *   gitSteps() · probeSteps()                                                                  → steps (read-only)
 *   makePackage({ files, steps, collect, projectDir, toolsDir, script, stepSeconds }) → Uint8Array
 *   studioRunner(bridge, { script }) → { available(), run(pkg, { signal, onProgress }) → { files, record } }
 *   resultOf(zipBytes) → { files, record } · logsOf(result) → text of every step log, in order · firmwareBridge(win)
 *   parseVersions(files) → { tool: 'first line of its version text' }
 */
import { zipStored, unzipStored } from '../chip/run/zip.js';
import { msg } from './messages.js';
import { STATUS_ARGS, LOG_ARGS } from './gitstate.js';

export const SCRIPT = 'engine/cc-firmware-run.mjs';
export const DECL = Object.freeze({ addon: 'firmware', name: 'Firmware', programs: ['node'], script: SCRIPT, args: ['{script}', '{job}'] });
/** The programs the run script may start (the same list is in the script; the test checks they agree). */
export const ALLOWED_PROGRAMS = Object.freeze(['make', 'gmake', 'cmake', 'ninja', 'gcc', 'clang', 'arm-none-eabi-gcc', 'arm-none-eabi-size', 'arm-none-eabi-objcopy', 'arm-none-eabi-nm', 'git', 'openocd', 'pyocd', 'st-flash', 'dfu-util', 'west', 'gdb', 'gdb-multiarch', 'arm-none-eabi-gdb', 'kas']);
/** ranByUs: started for real by bin/test-firmware.mjs on our server. false = the command line is from the program's own manual and was never run by us. */
export const TOOLS = Object.freeze({
  make: { ranByUs: true, version: ['--version'] }, gcc: { ranByUs: true, version: ['--version'] }, clang: { ranByUs: true, version: ['--version'] }, git: { ranByUs: true, version: ['--version'] },
  cmake: { ranByUs: false, version: ['--version'] }, ninja: { ranByUs: false, version: ['--version'] }, 'arm-none-eabi-gcc': { ranByUs: false, version: ['--version'] },
  openocd: { ranByUs: false, version: ['--version'] }, pyocd: { ranByUs: false, version: ['--version'] }, 'st-flash': { ranByUs: false, version: ['--version'] }, 'dfu-util': { ranByUs: false, version: ['--version'] }, west: { ranByUs: false, version: ['--version'] }, gdb: { ranByUs: true, version: ['--version'] }, 'gdb-multiarch': { ranByUs: false, version: ['--version'] }, 'arm-none-eabi-gdb': { ranByUs: false, version: ['--version'] }, kas: { ranByUs: false, version: ['--version'] },
});
const word = (s, fallback) => (/^[A-Za-z0-9_.+-]{1,80}$/.test(String(s || '')) ? String(s) : fallback);
const rel = (s, fallback) => { const v = String(s || '').replace(/\\/g, '/'); return /^[A-Za-z0-9_.][A-Za-z0-9_.+/-]{0,200}$/.test(v) && !v.split('/').includes('..') ? v : fallback; };

export function buildSteps({ system = 'make', target = '', jobs = 0, buildDir = 'build', generator = '', toolchain = '' } = {}) {
  const j = Math.max(0, Math.min(64, Math.floor(Number(jobs) || 0)));
  if (system === 'cmake') {
    const dir = rel(buildDir, 'build');
    const conf = ['-S', '.', '-B', dir]; if (generator === 'Ninja') conf.push('-G', 'Ninja'); if (toolchain) conf.push('-DCMAKE_TOOLCHAIN_FILE=' + rel(toolchain, 'cmake/arm-gcc-toolchain.cmake'));
    const build = ['--build', dir]; if (target) build.push('--target', word(target, 'all')); if (j) build.push('--parallel', String(j));
    return [{ tool: 'cmake', args: conf, label: 'configure' }, { tool: 'cmake', args: build, label: 'build' }];
  }
  const args = []; if (j) args.push('-j' + j); if (target) args.push(word(target, 'all'));
  return [{ tool: 'make', args, label: 'build' }];
}

export function flashSteps({ tool = 'make', image = 'build/firmware.elf', interfaceCfg = 'interface/stlink.cfg', targetCfg = 'target/stm32f4x.cfg', address = '0x08000000', target = '', makeTarget = 'flash' } = {}) {
  const img = rel(image, 'build/firmware.elf');
  switch (tool) {
    // i18n-ignore: openocd command text, not read by a person
    case 'openocd': return [{ tool: 'openocd', args: ['-f', rel(interfaceCfg, 'interface/stlink.cfg'), '-f', rel(targetCfg, 'target/stm32f4x.cfg'), '-c', 'program ' + img + ' verify reset exit'], label: 'flash' }];
    case 'pyocd': return [{ tool: 'pyocd', args: ['flash', ...(target ? ['--target', word(target, 'cortex_m')] : []), img], label: 'flash' }];
    case 'st-flash': return [{ tool: 'st-flash', args: ['write', img, /^0x[0-9a-fA-F]{1,8}$/.test(address) ? address : '0x08000000'], label: 'flash' }];
    case 'dfu-util': return [{ tool: 'dfu-util', args: ['-a', '0', '-s', (/^0x[0-9a-fA-F]{1,8}$/.test(address) ? address : '0x08000000') + ':leave', '-D', img], label: 'flash' }];
    case 'west': return [{ tool: 'west', args: ['flash'], label: 'flash' }];
    default: return [{ tool: 'make', args: [word(makeTarget, 'flash')], label: 'flash' }];
  }
}
/** GDB commands the add-on may send in batch mode (EC.17.2). Anything else (shell, python, source, define, set logging …) is refused: a GDB batch run is a program the person's own GDB runs, but the add-on never builds a command from text it was not given by name. */
const GDB_OK = /^(target (?:remote|extended-remote) [A-Za-z0-9_.:-]{1,80}|load|run|start|monitor [A-Za-z0-9_ .:=+-]{1,80}|(?:tbreak|break) [A-Za-z0-9_.:*+-]{1,80}|delete(?: \d+)?|continue|step|next|stepi|nexti|finish|bt|backtrace|info (?:registers|breakpoints|frame|locals|threads|sharedlibrary)(?: [a-z0-9]{1,12})?|x\/\d{1,4}[xduscbhwg]{1,3} (?:0x[0-9a-fA-F]{1,16}|&?[A-Za-z_]\w{0,60})|print [A-Za-z0-9_.>&*\[\]()-]{1,80}|set (?:pagination off|confirm off|width 0|height 0|var [A-Za-z_]\w* ?= ?[0-9xXa-fA-F-]{1,20})|file [A-Za-z0-9_./+-]{1,200}|detach|kill|disassemble(?: [A-Za-z_]\w{0,60})?|compare-sections)$/;
export const gdbCommandAllowed = (c) => GDB_OK.test(String(c).trim());
export function gdbSteps({ gdb = 'gdb', image = 'build/firmware.elf', remote = '', commands = ['info registers', 'bt'] } = {}) {
  const tool = ['gdb', 'gdb-multiarch', 'arm-none-eabi-gdb'].includes(gdb) ? gdb : 'gdb';
  const list = [];
  if (remote) list.push('target extended-remote ' + remote);
  for (const c of commands) { if (!gdbCommandAllowed(c)) throw new Error('gdb_command_refused: ' + String(c).slice(0, 60)); list.push(String(c).trim()); }
  const args = ['-batch', '-nx', '-q', rel(image, 'build/firmware.elf')]; // -nx: no .gdbinit of the person's, so a run is the same everywhere
  // i18n-ignore: GDB commands
  for (const c of ['set pagination off', 'set confirm off', ...list]) args.push('-ex', c);
  return [{ tool, args, label: 'debugger', stdout: 'out/gdb.txt', optional: false }];
}
/** The Embedded Linux build through the person's own kas (Yocto) or make (Buildroot): untested without them (a -HAND row). */
export function linuxBuildSteps({ system = 'yocto', kasFile = 'kas.yml', buildrootDir = 'buildroot', external = '.', defconfig = 'cadcraft_defconfig', jobs = 0 } = {}) {
  const j = Math.max(0, Math.min(64, Math.floor(Number(jobs) || 0)));
  if (system === 'buildroot') { const br = rel(buildrootDir, 'buildroot'), ext = rel(external, '.'); return [{ tool: 'make', args: ['-C', br, 'BR2_EXTERNAL=' + (ext === '.' ? '..' : '../' + ext), word(defconfig, 'cadcraft_defconfig')], label: 'configure' }, { tool: 'make', args: ['-C', br, ...(j ? ['-j' + j] : [])], label: 'build' }]; }
  return [{ tool: 'kas', args: ['build', rel(kasFile, 'kas.yml')], label: 'build' }];
}
export const gitSteps = () => [{ tool: 'git', args: STATUS_ARGS.slice(), label: 'git status', stdout: 'out/git-status.txt' }, { tool: 'git', args: LOG_ARGS.slice(), label: 'git log', stdout: 'out/git-log.txt', optional: true }];
export const probeSteps = () => Object.entries(TOOLS).map(([id, t]) => ({ tool: id, args: t.version.slice(), optional: true, label: 'version ' + id, stdout: 'out/version-' + id + '.txt' }));

export function handReadme() {
  return [
    msg('firmware.say.run.readme_title'),
    '',
    msg('firmware.say.run.readme_about'),
    '',
    '    node engine/cc-firmware-run.mjs firmware-job.json', // i18n-ignore: the command to type
    '',
    msg('firmware.say.run.readme_result'),
    '',
  ].join('\n');
}

export function makePackage({ files = {}, steps = [], collect = ['build/'], projectDir = '', toolsDir = '', script, stepSeconds = 1800 } = {}) {
  // i18n-ignore: developer assertion, no person sees it
  if (!(script instanceof Uint8Array) || !script.length) throw new Error('makePackage: the run script is missing');
  const job = { format: 'cadcraft-firmware-job', version: 1, projectDir, toolsDir, stepSeconds, steps, collect };
  const own = {}; if (!projectDir) for (const [k, v] of Object.entries(files)) { if (k.startsWith('engine/') || k.startsWith('out/') || k === 'firmware-job.json') continue; own[k] = v; }
  return zipStored({ ...own, 'firmware-job.json': JSON.stringify(job, null, 2), [SCRIPT]: script, 'README.txt': handReadme() });
}

export function resultOf(bytes) {
  const files = unzipStored(bytes);
  let record = null;
  if (files['cc-run.json']) { try { record = JSON.parse(new TextDecoder().decode(files['cc-run.json'])); } catch { record = null; } delete files['cc-run.json']; }
  return { files, record };
}
const dec = new TextDecoder();
export function logsOf(result) {
  const steps = (result.record && result.record.steps) || [];
  return steps.map((s) => (result.files[s.log] ? dec.decode(result.files[s.log]) : '')).join('\n');
}
export function parseVersions(files) {
  const out = {};
  for (const [name, bytes] of Object.entries(files)) { const m = /^out\/version-(.+)\.txt$/.exec(name); if (!m) continue; const line = dec.decode(bytes).split(/\r?\n/).find((l) => l.trim()); if (line) out[m[1]] = line.trim().slice(0, 120); }
  return out;
}

const sleep = (ms, signal) => new Promise((res) => { const t = setTimeout(res, ms); signal?.addEventListener('abort', () => { clearTimeout(t); res(); }, { once: true }); });
const fail = (code, message = code) => Object.assign(new Error(message), { code });   // i18n-ignore: caught by the caller
const codeOf = (e) => { const m = /^([a-z0-9_]+):/.exec(String((e && e.message) || e || '')); return m ? m[1] : (e && e.code) || 'bridge'; };

/** The bridge, or null in a browser, on tablets, or in a Studio without engines. */
export function firmwareBridge(win = globalThis) {
  const b = win && win.cadcraftDesktop && win.cadcraftDesktop.engines;
  return b && typeof b.addonStart === 'function' && typeof b.status === 'function' ? b : null;
}

export function studioRunner(bridge, { name = DECL.name, addon = DECL.addon } = {}) {   // `addon`: another add-on (Block diagram) can ask Studio to run the same script under its own id
  const decl = { ...DECL, name, addon, programs: DECL.programs.slice(), args: DECL.args.slice() };
  return {
    kind: 'studio', decl,
    async available() {
      if (!bridge) return { ok: false, why: 'studio_only' };
      try { const r = await bridge.addonFind(decl); return r && r.found ? { ok: true, program: r.program || 'node', allowed: !!r.allowed } : { ok: false, why: 'no_node' }; } catch (e) { return { ok: false, why: codeOf(e) === 'unsupported' ? 'studio_only' : 'unknown' }; }
    },
    async run(pkg, { signal = null, onProgress = null, pollMs = 300 } = {}) {
      if (!bridge) throw fail('studio_only');
      const found = await bridge.addonFind(decl).catch(() => null);
      if (!found || !found.found) { const picked = await bridge.addonPick(decl).catch(() => null); if (!picked) throw fail('no_node'); }
      let job;
      try { job = await bridge.addonStart(decl, pkg, {}); } catch (e) { throw fail(codeOf(e), String((e && e.message) || e)); }
      for (;;) {
        if (signal?.aborted) { try { await bridge.cancel(job); } catch { /* finished already */ } throw fail('cancelled'); }
        let s;
        try { s = await bridge.status(job); } catch (e) { throw fail('bridge', String((e && e.message) || e)); }
        onProgress?.(Math.max(0, Math.min(1, Number(s.progress) || 0)), s.log || []);
        if (s.state === 'done') return resultOf(await bridge.result(job));
        if (s.state === 'failed' || s.state === 'cancelled') throw fail(s.error || s.state, (s.log || []).slice(-5).join('\n'));
        await sleep(pollMs, signal);
      }
    },
  };
}
