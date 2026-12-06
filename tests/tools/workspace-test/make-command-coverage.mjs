#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * make-command-coverage.mjs — the data behind /developers/commands and the public /developers/command-map (owner 2026-12-01: "ensure every command is mapped to a menu item/icon …
 * publish that list in the developer space so that it can be tracked and mapped"). Reads what tool-audit.mjs measured in the real pages
 * and writes one small file per app plus an index:
 *
 *   public_html/core/data/command-coverage/index.json      apps, layouts, counts per app and layout, a history of earlier runs
 *   public_html/core/data/command-coverage/<app>.json      every command and, per layout, how a person reaches it and where
 *
 *   node tools/workspace-test/tool-audit.mjs --area lab --out tmp/tool-audit/all.json
 *   node tools/workspace-test/make-command-coverage.mjs tmp/tool-audit/all.json [more.json …]
 *
 * Several audit files may be given (a later file replaces an app of an earlier one), so one app can be measured again alone.
 * How a command is reached, per layout:  button = a tool of the layout carries its id · own = the app's own control is still on screen ·
 * name = a control of the same name is there (weaker: by name, not by id) · none = nothing starts it · key = a keyboard-only command ·
 * mode = its tool shows only while one workspace or view of the app is on (measured there).
 *
 *   An audit taken with tool-audit.mjs --modes carries layouts[id].modes = { command id: mode name } itself; those count as "mode" too.
 *
 *   --baseline <audit.json>  the reading before the work: every command also gets was[layout] (same vocabulary and code path as in[layout]) and the
 *                   index counts get was:{none,name,button,own,mode}. Without it the was data on disk is carried over. For a button, in/was carry a
 *                   third value, the kind of place (menu, ribbon, ribbon-more, toolbox, toolbar, file, viewbar, quick, button) from the engine's block.
 *   --modes <dir>   audit files named <app>-<mode>.json, each taken with that workspace of the app switched on: a command with nothing
 *                   to start it in the main run that has a tool in a mode run counts as "mode" for the layouts that run covers.
 */
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DIR = path.join(REPO, 'public_html/core/data/command-coverage');
const argv = process.argv.slice(2), mi = argv.indexOf('--modes'), MODES = mi >= 0 ? argv.splice(mi, 2)[1] : null;
const bi = argv.indexOf('--baseline'), BASEF = bi >= 0 ? argv.splice(bi, 2)[1] : null;   // the reading before the work: every command also gets was[layout] (how it was reached then)
// Simple is ONE layout, id "simple", since 2026-12-03 (it was eight simple-<app> layouts, taken out of the map on 2026-12-02 and put back on the owner's word):
// a reading or a stored row that still says simple-<app> is read as "simple". It is in the data like any layout; the public report leaves it out (CommandCoverage).
const oneSimple = (o) => Object.fromEntries(Object.entries(o || {}).map(([id, v]) => [/^simple-[a-z0-9-]+$/.test(String(id)) ? 'simple' : id, v]));
const BASE = BASEF ? JSON.parse(fs.readFileSync(BASEF, 'utf8')) : null;
if (BASE) for (const R of Object.values(BASE.apps || {})) if (R.layouts) R.layouts = oneSimple(R.layouts);
const files = argv.filter((a) => !a.startsWith('--'));
const modeRuns = {};   // app → [{ mode, layouts }]
if (MODES) for (const f of fs.readdirSync(MODES).filter((n) => n.endsWith('.json')).sort()) {
  let j; try { j = JSON.parse(fs.readFileSync(path.join(MODES, f), 'utf8')); } catch { continue; }
  if (j.format !== 'cadcraft-tool-audit') continue;
  for (const [slug, R] of Object.entries(j.apps)) if (R.layouts && f.startsWith(slug + '-')) (modeRuns[slug] ||= []).push({ mode: f.slice(slug.length + 1, -5), layouts: R.layouts });
}
if (!files.length) { console.error('usage: make-command-coverage.mjs audit.json [more.json …]'); process.exit(1); }
fs.mkdirSync(DIR, { recursive: true });

const apps = {}; let taken = '', area = '';
for (const f of files) { const j = JSON.parse(fs.readFileSync(f, 'utf8')); if (j.format !== 'cadcraft-tool-audit') { console.error(f + ': not a tool audit'); process.exit(1); } for (const [slug, R] of Object.entries(j.apps)) apps[slug] = { ...R, ...(R.layouts ? { layouts: oneSimple(R.layouts) } : {}), taken: j.taken }; if (j.taken > taken) taken = j.taken; area = j.area; }

const HOW = { command: 'button', own: 'own', name: 'name', missing: 'none' };
/** What kind of place in a layout a tool sits in, from the block the layout engine reported (the audit records the block and the tab, not label or icon). */
const kindOf = (at) => { const b = String(at).split(' › ')[0];
  return b === 'menu bar' || b.startsWith('menu:') ? 'menu' : b === 'ribbon' ? 'ribbon' : b.startsWith('ribbon,') ? 'ribbon-more' : b === 'toolbox' ? 'toolbox' : b === 'toolrows' ? 'toolbar'
    : b === 'file' ? 'file' : b === 'viewbar' ? 'viewbar' : b === 'quickbar' || b === 'titlebar' ? 'quick' : 'button'; };
const oldIndex = fs.existsSync(path.join(DIR, 'index.json')) ? JSON.parse(fs.readFileSync(path.join(DIR, 'index.json'), 'utf8')) : { apps: {}, history: [] };
oldIndex.history = (oldIndex.history || []).map((h) => ({ ...h, none: oneSimple(h.none) }));
for (const a of Object.values(oldIndex.apps || {})) if (a.layouts) a.layouts = oneSimple(a.layouts);
const index = { format: 'cadcraft-command-coverage', version: 2, taken, area, baseline: oldIndex.baseline || '', layouts: [], apps: { ...oldIndex.apps }, history: oldIndex.history || [] };
if (BASE) index.baseline = BASE.taken;

/**
 * How every command is reached in every layout of one app's audit reading R (the one code path for "now" and for the baseline "was").
 * → { layouts: [ids], skipped: [ids], reach: { layout id: Map(command id → [how, at, kind?]) }, counts: { layout id: {none,name,button,own,mode} }, controls }
 * runs = the --modes runs to add (only for the current reading; a baseline is read as it was measured).
 */
function reach(slug, R, runs) {
  const layouts = Object.entries(R.layouts).filter(([id, L]) => !L.skipped && L.commands).map(([id]) => id);
  const skipped = Object.entries(R.layouts).filter(([id, L]) => L.skipped || !L.commands).map(([id]) => id);
  const regById = new Map(R.reg.map((c) => [c.id, c]));
  const keyOnly = new Set(R.reg.filter((c) => c.keyOnly).map((c) => c.id));
  const out = { layouts, skipped, reach: {}, counts: {}, controls: {} };
  for (const id of layouts) {
    const L = R.layouts[id];
    const engAt = new Map(); for (const x of L.engine || []) if (x.ok && x.id && !engAt.has(x.id)) engAt.set(x.id, x.block + (x.tab ? ' › ' + x.tab : ''));
    const inMode = new Map(Object.entries(L.modes || {}));   // FX.750: measured inside the audit (--modes): { command id: mode name }
    for (const m of runs[slug] || []) for (const x of m.layouts[id]?.commands || []) if (x.how !== 'missing' && !inMode.has(x.id)) inMode.set(x.id, m.mode);
    const n = { none: 0, name: 0, button: 0, own: 0, mode: 0 }, map = new Map();
    for (const x of L.commands) {
      if (!regById.has(x.id)) continue;
      const how = keyOnly.has(x.id) && x.how === 'missing' ? 'key' : HOW[x.how] || 'none';
      if (how === 'none' && inMode.has(x.id)) { n.mode++; map.set(x.id, ['mode', inMode.get(x.id)]); continue; }
      const at = how === 'button' ? engAt.get(x.id) || [...engAt.entries()].find(([k]) => k.endsWith(':' + (/\[data-cmd="([^"]+)"\]\s*$/.exec(regById.get(x.id)?.sel || '') || [])[1]))?.[1] || '' : how === 'name' ? x.at || '' : '';
      map.set(x.id, how === 'button' ? [how, at, kindOf(at)] : at ? [how, at] : [how]);
      if (n[how] !== undefined) n[how]++;
    }
    out.reach[id] = map; out.counts[id] = n;
    out.controls[id] = (L.controls || []).filter((x) => x.how === 'missing').map((x) => R.items[x.i]).filter(Boolean).map((it) => ({ name: it.label, at: it.where || '', cmds: it.cmds || [] }));
  }
  return out;
}

for (const [slug, R] of Object.entries(apps)) {
  if (!R.reg || !R.layouts) { console.error(slug + ': no reading (' + (R.errors || []).join(' | ') + '), kept as it was'); continue; }
  const now = reach(slug, R, modeRuns), layouts = now.layouts;
  // the baseline: measured the same way; without --baseline (or for an app it lacks) what is on disk is carried over
  const BR = BASE?.apps[slug]; const was = BR?.reg && BR.layouts ? reach(slug, BR, {}) : null;
  const oldApp = fs.existsSync(path.join(DIR, slug + '.json')) ? JSON.parse(fs.readFileSync(path.join(DIR, slug + '.json'), 'utf8')) : null;
  const oldWas = new Map((oldApp?.commands || []).map((c) => [c.id, c.was || {}]));
  // where the classic layout has each command: the control its selector names
  const classicAt = new Map(); for (const it of R.items) for (const c of it.cmds || []) if (!classicAt.has(c)) classicAt.set(c, it.where || '');
  // a name the page did not translate (a 3D tool before the 3D view opened, About) is still its word key: read the app's own English file
  let words = null; const word = (k) => { if (!words) { try { words = JSON.parse(fs.readFileSync(path.join(REPO, 'public_html/assets/apps', slug, 'dev/lang/en.json'), 'utf8')); } catch { words = {}; } } return typeof words[k] === 'string' ? words[k] : ''; };
  const named = (c) => { const n = c.text || (typeof c.label === 'string' ? c.label : '') || ''; return /^[a-z0-9_]+(\.[a-z0-9_-]+)+$/.test(n) ? word(n) || word('input.cmd.' + c.id) || n : n || word('input.cmd.' + c.id); };
  const commands = R.reg.map((c) => ({ id: c.id, group: c.group || '', name: named(c), key: !!c.keyOnly,
    classic: c.keyOnly ? 'key' : c.classic ? 'own' : 'none', classicAt: classicAt.get(c.id) || '', in: {}, was: was ? {} : { ...(oldWas.get(c.id) || {}) } }));
  const counts = {}; const wasCounts = {};
  for (const id of layouts) {
    for (const c of commands) { const r = now.reach[id].get(c.id); if (r) c.in[id] = r; if (was) { const w = was.reach[id]?.get(c.id); if (w) c.was[id] = w; } }
    counts[id] = { ...now.counts[id], controls: now.controls[id].length };
    wasCounts[id] = was ? (was.counts[id] || null) : oldIndex.apps[slug]?.layouts?.[id]?.was || null;
    if (wasCounts[id]) counts[id].was = wasCounts[id];
  }
  const out = { format: 'cadcraft-command-coverage-app', version: 2, app: slug, taken: R.taken, area, build: R.version || '', layouts, skipped: now.skipped, tabs: Object.fromEntries(layouts.map((id) => [id, R.layouts[id].tabs || []])), commands, controls: now.controls };
  fs.writeFileSync(path.join(DIR, slug + '.json'), JSON.stringify(out));
  index.apps[slug] = { taken: R.taken, build: R.version || '', commands: commands.length, keyOnly: commands.filter((c) => c.key).length, classicNone: commands.filter((c) => c.classic === 'none').length, classicControls: R.items.length, layouts: counts, skipped: now.skipped };
  console.log(slug.padEnd(14) + String(commands.length).padStart(4) + ' commands · no button: ' + layouts.map((id) => id + ' ' + counts[id].none).join(', '));
}
index.layouts = [...new Set(Object.values(index.apps).flatMap((a) => Object.keys(a.layouts)))];
const total = {}; for (const a of Object.values(index.apps)) for (const [id, c] of Object.entries(a.layouts)) total[id] = (total[id] || 0) + c.none;
if (index.history.length && index.history.at(-1).taken === taken) index.history[index.history.length - 1] = { taken, none: total };   // the same reading written again (a layout added to the map): one row
else if (!index.history.length || JSON.stringify(index.history.at(-1).none) !== JSON.stringify(total)) index.history.push({ taken, none: total });
index.history = index.history.slice(-60);
fs.writeFileSync(path.join(DIR, 'index.json'), JSON.stringify(index, null, 1));
console.log('wrote ' + DIR);
