/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — set-up messages for a terminal. */
/**
 * setup.mjs — `cadcraft-mcp setup` / `unsetup`: connect CadCraft to the AI apps on this computer from a terminal, the way
 * Studio › Connect your AI does it (docs/AI-CONNECT-SPEC.md § 6): detect, show exactly what will be written, write only after a
 * yes (or --yes), back the settings file up first, never touch another server's entry. `--dry-run` writes nothing.
 *
 *   cadcraft-mcp setup [--all | --client claude-desktop,cursor …] [--yes] [--dry-run] [--update] [--skills] [--no-auto-update] [--list]
 *                      [--ask just-do-it|balanced|ask-me [--ask-over <n>] --root <folder>… [--allow read,edit,save,export]]
 *   cadcraft-mcp unsetup [--all | --client …] [--yes] [--dry-run] [--skills]
 *
 * MW.940: `--all` = every app found (also what happens without --client). `--update` rewrites the entry only in apps already
 * connected. The entry written here asks npx for the newest package (@latest), so the connection stays up to date by itself;
 * --no-auto-update writes the plain form. `--skills` also puts the author-a-model skill in the apps that read skills.
 * Beside each settings file it changes, setup keeps `<file>.cadcraft-setup.json` (the file as it was, the entry written), so
 * MW.1376: the usual entry connects to CadCraft Studio, where how often the assistant asks is chosen in each app's Suggestions panel.
 * `--ask` therefore writes a file-mode entry instead (the server on the --root folders, with the level); `--print` = `--dry-run`.
 * unsetup puts the file back byte for byte when nothing else has changed it since; otherwise only our entry is taken out.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CLIENTS, ENTRY, byId, detect, plan, apply, remove, card, entryIn, entryWithFile, withEntry, TEST_PROMPT } from './clients.mjs';
import { connectFile } from './bridge.mjs';
import { TOOL_GROUPS } from './core.mjs';
import { askWord, askCount, NAMES } from './ask.mjs';

/** FX.850: where a packaged (MSIX) Claude Desktop keeps its settings, best first. Studio's connect.rs `packaged_claude` is the same rule. */
export function packagedClaude(local, appdata, join = path.join) {
  const isDir = (d) => { try { return fs.statSync(d).isDirectory(); } catch { return false; } };
  const families = (d) => { try { return fs.readdirSync(d).filter((n) => /^claude_[a-z0-9]+$/i.test(n) && n.length <= 80 && isDir(join(d, n))).sort(); } catch { return []; } };
  const data = join(local, 'Claude-Data');
  const dirs = families(data).map((n) => join(data, n));
  if (dirs.length || isDir(join(appdata, 'Claude'))) return dirs;
  return families(join(local, 'Packages')).map((n) => join(local, 'Packages', n, 'LocalCache', 'Roaming', 'Claude'));
}

export function nodeEnv(env = process.env) {
  const home = os.homedir();
  const appdata = env.APPDATA || path.join(home, 'AppData', 'Roaming');
  const packaged = process.platform === 'win32' ? packagedClaude(env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), appdata) : [];
  return { platform: process.platform, home, appdata, xdgConfig: env.XDG_CONFIG_HOME || path.join(home, '.config'), now: () => Date.now(),
    ...(packaged.length ? { packagedClaude: packaged, connectFile: { path: connectFile(env) } } : {}) };
}

export function nodeIo(env = process.env) {
  const exts = process.platform === 'win32' ? (env.PATHEXT || '.EXE;.CMD;.BAT').split(';') : [''];
  return {
    exists: async (p) => fs.existsSync(p),
    read: async (p) => fs.readFileSync(p, 'utf8'),
    write: async (p, t) => fs.writeFileSync(p, t, { mode: 0o600 }),
    rename: async (p, q) => fs.renameSync(p, q),
    mkdirp: async (d) => fs.mkdirSync(d, { recursive: true }),
    unlink: async (p) => fs.rmSync(p, { force: true }),
    which: async (cmd) => { for (const dir of String(env.PATH || '').split(path.delimiter)) for (const x of exts) { const f = path.join(dir, cmd + x.toLowerCase()), g = path.join(dir, cmd + x); for (const q of [f, g]) { try { if (fs.statSync(q).isFile()) return q; } catch { /* next */ } } } return null; },
    run: async (cmd, args) => { const q = process.platform === 'win32' ? args.map((a) => (/[\s&|<>^()]/.test(a) ? '"' + a.replace(/"/g, '') + '"' : a)) : args; const r = spawnSync(cmd, q, { encoding: 'utf8', shell: process.platform === 'win32', windowsHide: true }); return { code: r.status === null ? 1 : r.status, out: (r.stdout || '') + (r.stderr || '') }; },
  };
}

const ask = (q) => new Promise((res) => { const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); rl.question(q, (a) => { rl.close(); res(/^y(es)?$/i.test(a.trim())); }); });

/** The entry that keeps itself up to date: npx looks for the newest package each time the AI app starts it. */
export const LATEST_ENTRY = { command: ENTRY.command, args: ENTRY.args.map((a) => (a === '@getcadcraft/mcp' ? a + '@latest' : a)) };

const RECORD = '.cadcraft-setup.json';
const readRecord = async (file, io) => { try { const r = JSON.parse(await io.read(file + RECORD)); return r && r.entry && (r.original === null || typeof r.original === 'string') ? r : null; } catch { return null; } };
/** Is the file still exactly what setup wrote over `record.original`? */
const untouched = (c, env, record, text) => { try { return withEntry(c, record.original ?? '', entryWithFile(record.entry, env)) === text; } catch { return false; } };

/** apply() and remember how the file was. */
async function connect(c, env, io, entry) {
  if (c.format === 'cli' && !c.dirs) {
    const d = await detect(c, env, io);
    if (d.configured) await remove(c, env, io);   // `claude mcp add` will not replace an entry
    return apply(c, env, io, entry);
  }
  const p = await plan(c, env, io, entry);
  const had = await io.exists(p.path);
  const old = await readRecord(p.path, io);
  const keep = old && had && untouched(c, env, old, p.before);
  const ours = had && (await detect(c, env, io)).configured;
  const r = await apply(c, env, io, entry);
  // already ours but changed since (or connected by another way): the earlier file is not known, so no record
  if (keep || !ours) await io.write(p.path + RECORD, JSON.stringify({ original: keep ? old.original : had ? p.before : null, entry }) + '\n');
  else if (old && io.unlink) await io.unlink(p.path + RECORD);
  return r;
}

/** Take CadCraft out: the file as it was when nothing else changed it, else only our entry. */
async function disconnect(c, env, io, file) {
  if (c.format === 'cli' && !c.dirs) return remove(c, env, io);
  const rec = await readRecord(file, io);
  if (rec && (await io.exists(file)) && untouched(c, env, rec, await io.read(file)) && (rec.original !== null || io.unlink)) {
    if (rec.original === null) await io.unlink(file);
    else { const tmp = file + '.cadcraft-tmp'; await io.write(tmp, rec.original); await io.rename(tmp, file); }
    if (io.unlink) await io.unlink(file + RECORD);
    return { path: file, removed: true, restored: true };
  }
  const r = await remove(c, env, io);
  if (rec && r.removed && io.unlink) await io.unlink(file + RECORD);
  return r;
}

/** The author-a-model skill, from the developer kit's plugin folder (or beside this file in the npm package). */
export const SKILL_NAME = 'author-a-model';
function skillText() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  for (const f of [path.join(here, '../../devkit/plugin/skills', SKILL_NAME, 'SKILL.md'), path.join(here, 'plugin/skills', SKILL_NAME, 'SKILL.md')]) {
    try { return fs.readFileSync(f, 'utf8'); } catch { /* next */ }
  }
  return null;
}
export const skillFile = (c, env) => (c.skills ? path.join(c.skills.replace(/\{(home|appdata|xdgConfig)\}/g, (m, k) => env[k]), SKILL_NAME, 'SKILL.md') : null);

/**
 * Put the skill in (or take it out of) one app's skills folder. A copy beside it (`SKILL.md.cadcraft-setup`) says what setup
 * wrote, so a file the person wrote or changed is never replaced or deleted.
 */
async function skill(c, env, io, { undo, dry, out }) {
  const file = skillFile(c, env), text = skillText();
  if (!file) return;
  const mark = file + '.cadcraft-setup';
  const have = (await io.exists(file)) ? await io.read(file) : null;
  const wrote = (await io.exists(mark)) ? await io.read(mark) : null;
  if (undo) {
    if (have === null || have !== wrote || !io.unlink) { if (have !== null && wrote !== null) out('  skill kept (changed since setup wrote it): ' + file); return; }
    if (dry) { out('  would remove the skill ' + file); return; }
    await io.unlink(file); await io.unlink(mark); out('  skill removed: ' + file);
    return;
  }
  if (text === null) { out('  skill: not in this copy of CadCraft\'s tools; see the developer kit.'); return; }
  if (have !== null && have !== text && have !== wrote) { out('  skill: left alone, ' + file + ' is there and is not the one setup wrote.'); return; }
  if (have === text) return;
  if (dry) { out('  skill: would write ' + file); return; }
  await io.mkdirp(path.dirname(file)); await io.write(file, text); await io.write(mark, text);
  out('  skill: ' + file);
}

export async function main(argv, { env = nodeEnv(), io = nodeIo(), out = (s) => process.stdout.write(s + '\n'), confirm = ask } = {}) {
  const undo = argv[0] === 'unsetup';
  const o = { yes: false, dry: false, list: false, all: false, update: false, skills: false, latest: true, clients: [], ask: null, askOver: null, roots: [], allow: null };
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--yes' || a === '-y') o.yes = true;
    else if (a === '--dry-run' || a === '--print') o.dry = true;
    else if (!undo && /^--(ask|ask-over|root|allow)(=|$)/.test(a)) {
      const [k, ...rest] = a.split('=');
      const v = rest.length ? rest.join('=') : argv[++i];
      if (v === undefined || v === '' || /^--/.test(v)) { out(k + ' needs a value.'); return 2; }
      if (k === '--root') o.roots.push(path.resolve(v)); else o[k === '--ask' ? 'ask' : k === '--ask-over' ? 'askOver' : 'allow'] = v;
    }
    else if (a === '--list') o.list = true;
    else if (a === '--all') o.all = true;
    else if (a === '--update' && !undo) o.update = true;
    else if (a === '--skills') o.skills = true;
    else if (a === '--no-auto-update' && !undo) o.latest = false;
    else if (a === '--client') o.clients.push(...String(argv[++i] || '').split(',').filter(Boolean));
    else if (a.startsWith('--client=')) o.clients.push(...a.slice(9).split(',').filter(Boolean));
    else { out('Unknown option ' + a); return 2; }
  }
  if (o.all && o.clients.length) { out('Give --all or --client, not both.'); return 2; }
  for (const id of o.clients) if (!byId(id)) { out('Unknown client "' + id + '". Clients: ' + CLIENTS.map((c) => c.id).join(', ') + '.'); return 2; }
  const list = o.clients.length ? o.clients.map(byId) : CLIENTS;
  let entry = o.latest ? LATEST_ENTRY : ENTRY;
  if (o.ask !== null || o.askOver !== null || o.roots.length || o.allow !== null) {
    let mode, over = null;
    try {
      if (o.ask === null) throw new Error('--root, --allow and --ask-over go with --ask (they write a file-mode entry).');
      mode = askWord(o.ask);
      if (o.askOver !== null) over = askCount(o.askOver);
    } catch (e) { out(e.message); return 2; }
    if (!o.roots.length) { out('--ask needs --root <folder>: it connects the AI app to your files in that folder, without a window. For the connection to CadCraft Studio, choose how often it asks in the app\'s Suggestions panel instead.'); return 2; }
    const allow = o.allow || 'read';
    const bad = allow.split(',').map((x) => x.trim()).filter((x) => x && x !== 'all' && !TOOL_GROUPS.includes(x));
    if (bad.length) { out('Unknown permission "' + bad[0] + '". Groups: ' + TOOL_GROUPS.join(', ') + '.'); return 2; }
    entry = { command: entry.command, args: [...entry.args.filter((x) => x !== 'connect'), ...o.roots.flatMap((r) => ['--root', r]), '--allow', allow, '--ask', NAMES[mode], ...(over === null ? [] : ['--ask-over', String(over)])] };
    if (!allow.split(',').some((x) => x === 'edit' || x === 'all')) out('note: without --allow read,edit the assistant can only read, so there is nothing to ask about.');
  }
  let code = 0, did = 0;
  const seen = [];
  for (const c of list) {
    const d = await detect(c, env, io);
    if (o.list) { out(c.name.padEnd(20) + (d.found ? (d.configured ? 'connected' : 'found, not connected') : 'not found') + (c.unverified ? '  (settings location not yet verified on a real install)' : '')); continue; }
    if (!d.found) { if (o.clients.length) out(c.name + ': not found on this computer. Install it from ' + c.install + ', or paste this by hand:\n' + JSON.stringify(card(c, env), null, 1)); continue; }
    if (undo) {
      if (!d.configured && !o.skills) continue;
      if (d.configured) seen.push(c.name);
      if (!o.yes && !o.dry && !(await confirm('Remove CadCraft from ' + c.name + '? [y/N] '))) continue;
      try {
        if (d.configured) {
          if (o.dry) out(c.name + ': would remove the "cadcraft" entry' + (d.path ? ' from ' + d.path : ''));
          else { const r = await disconnect(c, env, io, d.path); out(c.name + (r.restored ? ': removed; the file is as it was.' : r.removed ? ': removed.' + (r.backup ? ' Backup: ' + r.backup : '') : ': nothing to remove.')); if (r.removed) did++; }
        }
        if (o.skills) await skill(c, env, io, { undo: true, dry: o.dry, out });
      } catch (e) { out(c.name + ': left alone — ' + e.message); code = 1; }
      continue;
    }
    if (o.update && !d.configured) continue;
    let p;
    try { p = await plan(c, env, io, entry); } catch (e) { out(c.name + ': left alone — ' + e.message); code = 1; continue; }
    seen.push(c.name);
    out('\n' + c.name + (d.configured ? ' (CadCraft is already there; it will be replaced with this)' : ''));
    if (d.otherEntry) out('  note: there is already an entry named "cadcraft" that is not CadCraft\'s (another product). ' + (c.format === 'cli' && !c.dirs ? 'Claude Code will not add a second one with that name: rename or remove that entry first.' : 'Saying yes replaces it; a backup of the file is kept.'));
    if (p.cli) out('  will run: ' + p.command); else { out('  file: ' + p.path); out('  adds: ' + (c.format === 'toml' || c.format === 'yaml' ? 'a "cadcraft" server running ' + [entry.command, ...entry.args].join(' ') : '"cadcraft": ' + JSON.stringify(entryIn(c, p.after)))); if (p.backup) out('  backup: ' + p.backup); }
    if (o.dry) { if (o.skills) await skill(c, env, io, { dry: true, out }); continue; }
    if (!o.yes && !(await confirm('Connect CadCraft to ' + c.name + '? [y/N] '))) { out('  skipped.'); continue; }
    try {
      await connect(c, env, io, entry); out('  done.' + (c.restart ? ' Restart ' + c.name + ' completely.' : '')); did++;
      if (o.skills) await skill(c, env, io, { dry: false, out });
    } catch (e) { out('  failed: ' + e.message); code = 1; }
  }
  if (o.all && !o.list) out('\n' + seen.length + (seen.length === 1 ? ' app' : ' apps') + (undo ? ' with CadCraft' : o.update ? ' already connected' : ' found') + (seen.length ? ': ' + seen.join(', ') : '') + '.' + (o.dry ? ' Nothing was written.' : ''));
  if (!o.list && !o.dry && did && !undo) out('\nOpen CadCraft Studio, then ask your AI:\n  ' + TEST_PROMPT);
  if (!o.list && !did && !o.dry && !o.all && !o.clients.length) out(undo ? 'Nothing to remove.' : o.update ? 'No app is connected yet; run setup without --update.' : 'No AI app was found that is not connected yet. Use --list to see what was looked for.');
  return code;
}
