#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * tool-audit.mjs — which of an app's tools and menu items a layout loses (2026-12-01, requests s-2347 / s-2348: CivilCraft 0.12 opened on
 * PRO-cad1 Ribbon and people could not find tools the classic toolbar had). Measured in the real page, never read from the code:
 *
 *   1. the app opens in the classic layout with a document open; every control a person can reach is recorded (buttons, menu items, tabs,
 *      selects, check boxes: visible, or inside a closed menu whose opener is visible), with the registry commands that click it;
 *   2. the page switches to each layout in turn; for every recorded control it asks: can it still be reached, or does a ribbon tab, the
 *      File menu, the toolbox, a bar or a menu of the layout carry its command (by id), or a control of the same name (weaker)?
 *   3. every registry command (window.ccInput.commands) is asked the same, so a command with no button anywhere is listed too.
 *
 *   node tools/workspace-test/tool-audit.mjs [--apps a,b] [--layouts pro-cad1,…] [--area use|lab] [--version 0.11] [--out file.json] [--shots dir] [--modes]
 *
 *   --modes (FX.750): for every command still missing in a layout, switch the app through its other workspaces / views (MODE_TABLE below: one
 *   switch each, only the layout's tools are read again, then back) and record layouts[id].modes = { <command id>: <mode name> } for the commands
 *   that get a tool once that mode is on. make-command-coverage.mjs shows those as "mode" (a tool that exists only in its own workspace).
 *
 * Run as root (Playwright). One app at a time. Writes JSON; prints a summary. It reports, it changes nothing.
 * Limits: each app is read in the mode it opens in (CivilCraft's Civil workspace, not Landscape or Power lines), and a control that only
 * appears after something is drawn or picked is not in the classic record, so not in the comparison.
 */
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d = null) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const APPS = arg('--apps', 'cadcraft,bimcraft,modelcraft,markupcraft,takeoffcraft,civilcraft,detailcraft,partcraft').split(',');
const AREA = arg('--area', 'use'), VERSION = arg('--version', ''), OUT = arg('--out', path.join(REPO, 'tmp/tool-audit.json'));
const SHOTS = arg('--shots', ''), MODES = process.argv.includes('--modes');
// --file <layout.ccworkspace.json> (2026-12-03, the layout checker): measure a person's own layout file. It is put in the page's own store of
// imported layouts (localStorage cc-workspace-files, what Settings > Import writes) and measured as "file:<id>", alone.
const FILE = arg('--file', ''); let FILE_ID = '', FILE_TEXT = '';
if (FILE) { FILE_TEXT = fs.readFileSync(FILE, 'utf8'); FILE_ID = String(JSON.parse(FILE_TEXT).id || ''); if (!/^[a-z][a-z0-9-]{1,39}$/.test(FILE_ID)) { console.error('--file: the layout has no usable id'); process.exit(1); } }
const WANT = FILE ? 'file:' + FILE_ID : arg('--layouts', '');
// On the workstation (tools/gpu-remote/run.sh --lab) the browser and the signed-in lab cookie come from gpu-remote/browser.mjs.
const REMOTE = process.env.CC_GPU_REMOTE === '1';
let minted = null, browser;
if (REMOTE) {
  const gpu = await import('../gpu-remote/browser.mjs');
  if (AREA === 'lab') minted = gpu.labCookie()[0];
  browser = await gpu.launch({ webgl: true });
} else {
  const { chromium } = await import('playwright-core');
  const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
  const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
  const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
  minted = AREA === 'lab' ? JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimres'], { encoding: 'utf8' })) : null;
  browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
}

/** Runs in the page: the reading tools (window.__aud). */
function install() {
  const CTL = 'button, [role="button"], [role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="tab"], summary, select, input[type="checkbox"], input[type="radio"], a[href]';
  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const key = (s) => norm(s).toLowerCase().replace(/[….]+$/, '').replace(/\s*\(.*?\)\s*$/, '').trim();
  function label(e) {
    const a = e.getAttribute('aria-label'); if (norm(a)) return norm(a);
    if (e.matches('input, select')) {
      const l = e.labels?.[0] || e.closest('label'); if (l) { const c = l.cloneNode(true); c.querySelectorAll('select, input, kbd').forEach((x) => x.remove()); if (norm(c.textContent)) return norm(c.textContent); }
      return norm(e.getAttribute('title') || e.getAttribute('name') || '');
    }
    const c = e.cloneNode(true); c.querySelectorAll('kbd, .visually-hidden, [aria-hidden="true"]').forEach((x) => x.remove());
    return norm(c.textContent) || norm(e.getAttribute('title')) || norm(e.textContent);
  }
  /** Can a person get to it: shown, or inside a closed menu whose opener can be got to. '' = yes, else why not. */
  function blocked(e, depth = 0) {
    if (!e || !e.isConnected) return 'gone';
    if (depth > 6) return '';
    if (e.closest('[inert]')) return 'inert';
    let inMenu = false;
    for (let n = e; n && n !== document.documentElement; n = n.parentElement) {
      if (n !== e && n.tagName === 'DETAILS' && !n.open) {
        const s = n.querySelector(':scope > summary'); if (s && !s.contains(e)) { const w = blocked(s, depth + 1); if (w) return w; inMenu = true; }
      }
      const cs = getComputedStyle(n);
      if (n.hidden || cs.display === 'none') {
        if (n.tagName === 'DIALOG') return 'dialog';
        // a pop-up kept hidden until its opener is pressed: the opener names it, or sits beside it
        let opener = n.id ? document.querySelector('[aria-controls~="' + CSS.escape(n.id) + '"], [popovertarget="' + CSS.escape(n.id) + '"]') : null;
        if (!opener && n.getAttribute('aria-labelledby')) opener = document.getElementById(n.getAttribute('aria-labelledby').split(' ')[0]);
        if (!opener && n.parentElement) opener = [...n.parentElement.children].find((x) => x !== n && x.matches('button[aria-haspopup], button[aria-expanded], [role="button"][aria-expanded]'));
        if (!opener || n.contains(opener)) return 'hidden';
        const w = blocked(opener, depth + 1); if (w) return w; inMenu = true;
      }
    }
    if (getComputedStyle(e).visibility === 'hidden') return 'hidden';
    if (!inMenu) { const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return 'no size'; }
    return '';
  }
  /** Where it sits, as a person would say it: the named groups and menus around it. */
  function where(e) {
    const out = [];
    for (let n = e.parentElement; n && n !== document.body; n = n.parentElement) {
      let w = '';
      if (n.tagName === 'DETAILS') w = label(n.querySelector(':scope > summary') || n);
      else if (n.matches('[role="group"], [role="toolbar"], [role="menu"], [role="tabpanel"], section, aside, nav, dialog, fieldset, header, footer')) w = norm(n.getAttribute('aria-label')) || norm(n.querySelector(':scope > legend, :scope > h2, :scope > h3, :scope > .cv-tool-label')?.textContent);
      if (w && out[0] !== w) out.unshift(w);
    }
    return out.slice(-4).join(' › ');
  }
  const attrs = (e) => { const o = {}; for (const a of e.attributes) if (/^(id|name|data-[\w-]+)$/.test(a.name) && a.value.length < 60) o[a.name] = a.value; return o; };
  const regOf = () => (window.ccInput?.commands || []).map((c) => ({ id: c.id, group: c.group, sel: c.sel, label: c.label, keyOnly: !!c.keyOnly }));
  const all = () => [...document.querySelectorAll(CTL)].filter((e) => !e.closest('[data-staff-panel], .staff-panel, #staff-panel'));
  const A = { items: [], norm, key, label, blocked };
  /** Step 1: the classic record. */
  A.record = () => {
    const reg = regOf(), bySel = new Map();
    for (const c of reg) { if (!c.sel) continue; let n = null; try { n = document.querySelector(c.sel); } catch (e) { /* not a selector */ } if (n) { if (!bySel.has(n)) bySel.set(n, []); bySel.get(n).push(c.id); } }
    A.items = all().filter((e) => !blocked(e)).map((e) => ({ e, label: label(e), where: where(e), tag: e.tagName.toLowerCase() + (e.type && e.tagName === 'INPUT' ? ':' + e.type : ''), attrs: attrs(e), cmds: bySel.get(e) || [], off: !!(e.disabled || e.getAttribute('aria-disabled') === 'true') }))
      .filter((x) => x.label);
    A.reg = reg.map((c) => { let n = null; try { n = c.sel ? document.querySelector(c.sel) : null; } catch (e) { /* */ } return { ...c, has: !!n, classic: n ? !blocked(n) : false, text: n ? label(n) : '', e: n }; });
    return { controls: A.items.length, commands: A.reg.length };
  };
  /** The layout's own tool buttons on the screen now (the engine's), with where they are. */
  // 2026-12-01: the menu bar's items ([data-vw-cmd], app-workspace-vector.js) carry the registry id too; they were only matched by name before.
  const menuOf = (b) => { const m = b.closest('[data-vw-menu]')?.querySelector(':scope > [data-vw-open]'); return m ? label(m) : ''; };
  A.engineNow = (tab) => [...document.querySelectorAll('[data-ws-command], [data-tbx-tool], [data-tbx-mine], [data-ws-file-action], [data-ws-file-cmd], [data-tr-tool], [data-ws-slot] button, [data-vw-cmd]')].map((b) => ({
    id: b.dataset.wsCommand || b.dataset.tbxTool || b.dataset.wsFileAction || b.dataset.wsFileCmd || b.dataset.trTool || b.dataset.vwCmd || '', label: label(b),
    block: b.dataset.vwCmd ? 'menu bar' : b.dataset.tbxTool ? 'toolbox' : b.dataset.wsFileAction || b.dataset.wsFileCmd ? 'file' : b.closest('.ws-group-more') ? 'ribbon, under the group arrow' : b.dataset.wsBlock || 'ribbon',
    tab: b.dataset.vwCmd ? menuOf(b) : b.closest('.ws-ribbon') ? tab : '', ok: !blocked(b) }));
  /** Step 2, after the layout's tabs were walked: `eng` = every engine button seen. */
  /** Called after every click of the walk: what can be reached in this state is kept (a control behind a panel tab counts once its tab was opened). */
  A.touch = () => {
    A.own = A.own || new Set(); A.names = A.names || new Map(); A.regOwn = A.regOwn || new Set();
    A.items.forEach((x, i) => { if (!A.own.has(i) && !blocked(x.e)) A.own.add(i); });
    A.reg.forEach((c) => { if (c.e && !A.regOwn.has(c.id) && !blocked(c.e)) A.regOwn.add(c.id); });
    const old = A.oldSet || (A.oldSet = new Map(A.items.map((x, i) => [x.e, i])));
    let n = 0; for (const e of all()) { if (blocked(e)) continue; n++; const k = key(label(e)); if (k && !A.names.has(k)) A.names.set(k, { at: where(e), i: old.has(e) ? old.get(e) : -1 }); }
    A.reachable = Math.max(A.reachable || 0, n);
  };
  A.reset = () => { A.own = new Set(); A.names = new Map(); A.regOwn = new Set(); A.reachable = 0; };
  A.tabAt = (i) => { const old = new Set(A.items.map((x) => x.e)); const b = all().filter((e) => !old.has(e) && !blocked(e) && e.matches('[role="tab"]:not([data-ws-tab])'))[i]; if (!b) return null; b.setAttribute('data-aud-tab', String(i)); return label(b); };
  A.compare = (eng) => {
    A.touch();
    const ids = new Set(eng.filter((x) => x.ok && x.id).map((x) => x.id));
    // the layout's well-known actions (open, save, undo, redo, …) are the registry's file.* / edit.* / view.* commands
    for (const [a, c] of [['open', 'file.open'], ['save', 'file.save'], ['undo', 'edit.undo'], ['redo', 'edit.redo'], ['fit', 'view.fit'], ['select', 'view.select']]) if (ids.has(a)) ids.add(c);
    const names = A.names;
    for (const x of eng) if (x.ok && x.label && !names.has(key(x.label))) names.set(key(x.label), { at: x.block + (x.tab ? ' › ' + x.tab : ''), i: -1 });
    const controls = A.items.map((x, i) => {
      const w = A.own.has(i) ? '' : blocked(x.e) || 'hidden';
      if (!w) return { i, how: 'own' };
      const byCmd = x.cmds.find((c) => ids.has(c)); if (byCmd) return { i, how: 'command', by: byCmd };
      const cmd = x.attrs['data-cmd']; const byData = cmd ? [...ids].find((id) => id === cmd || id.endsWith(':' + cmd)) : null; if (byData) return { i, how: 'command', by: byData };
      const nm = names.get(key(x.label)); if (nm && nm.i !== i) return { i, how: 'name', at: nm.at };
      return { i, how: 'missing', why: w };
    });
    const viaData = (c) => { const m = /\[data-cmd="([^"]+)"\]\s*$/.exec(c.sel || ''); return !!m && [...ids].some((id) => id.endsWith(':' + m[1])); };
    const commands = A.reg.map((c) => ({ id: c.id, how: ids.has(c.id) || viaData(c) ? 'command' : A.regOwn.has(c.id) ? 'own' : c.text && names.has(key(c.text)) ? 'name' : 'missing', ...(c.text && names.has(key(c.text)) ? { at: names.get(key(c.text)).at } : {}) }));
    return { controls, commands, reachable: A.reachable };
  };
  /** Controls a person can reach now that the classic record does not hold (the layout's own), by name. */
  A.fresh = () => { const old = new Set(A.items.map((x) => x.e)); return all().filter((e) => !old.has(e) && !blocked(e)).map((e) => ({ label: label(e), where: where(e), pop: e.matches('[aria-haspopup="menu"], [aria-haspopup="true"]') && !e.matches('[data-ws-tab], [data-ws-file]') })).filter((x) => x.label); };
  A.mark = () => { A.seen = new Set(all()); };
  A.since = (from) => all().filter((e) => !A.seen.has(e) && !blocked(e)).map((e) => ({ id: e.dataset.wsCommand || e.dataset.wsFileCmd || e.dataset.cmd || '', label: label(e), block: 'menu: ' + from, tab: '', ok: true })).filter((x) => x.label);
  A.popAt = (i) => { const old = new Set(A.items.map((x) => x.e)); const b = all().filter((e) => !old.has(e) && !blocked(e) && e.matches('[aria-haspopup="menu"], [aria-haspopup="true"]') && !e.matches('[data-ws-tab], [data-ws-file]'))[i]; if (!b) return null; b.setAttribute('data-aud-pop', String(i)); return label(b); };
  A.dump = () => ({ items: A.items.map(({ e, ...x }) => x), reg: A.reg.map(({ e, ...x }) => x) });
  window.__aud = A;
}

/** FX.750: the modes (workspaces / views) of an app, for --modes. base = the mode the app opens in; list = the others; to(page, mode) switches
 *  through the app's own switch (the registry's command where there is one) and says whether the mode is on; ready(page, mode) prepares what the
 *  app wants before it leaves Model / opens a manual (once per app run). */
const MODE_TABLE = {
  civilcraft: { base: 'civil', list: ['landscape', 'powerlines'],
    async to(page, m) {
      // the Landscape and Power lines modules load on first use (the workspace select appears with them): the registry's own switch first
      await page.evaluate(async (w) => {
        const sel = () => document.querySelector('[data-ls-workspace]');
        if (w !== 'civil' && sel()?.value !== w && window.ccInput?.commands.some((c) => c.id === 'surface.' + w)) await window.ccInput.run('surface.' + w);
        for (let i = 0; i < 100 && !(sel() && [...sel().options].some((o) => o.value === w)); i++) await new Promise((r) => setTimeout(r, 50));
        const s = sel(); if (s && s.value !== w) { s.value = w; s.dispatchEvent(new Event('change', { bubbles: true })); }
      }, m);
      await page.waitForTimeout(400);
      return page.evaluate((w) => document.querySelector('[data-ls-workspace]')?.value === w, m);
    } },
  partcraft: { base: 'design', list: ['form', 'simulation', 'generative', 'manufacture', 'script', 'surfaces', 'nodes', 'engineer', 'render', 'illustrate'],
    async to(page, m) {
      await page.evaluate((w) => { const pc = window.partcraft; if (pc.workspace === w) return; if (window.ccInput?.commands.some((c) => c.id === 'ws.' + w)) window.ccInput.run('ws.' + w); if (pc.workspace !== w) pc.setWorkspace(w); }, m);
      await page.waitForTimeout(300);
      return page.evaluate((w) => window.partcraft.workspace === w, m);
    },
    async ready(page, m) {   // Illustrate: a manual from the part (illustrate.rendered lives inside an open manual)
      if (m !== 'illustrate') return;
      if (await page.evaluate(() => !!window.partcraft.WS.getWorkspace('illustrate')._state.doc)) return;
      await page.evaluate(() => document.querySelector('[data-il-new="part"]')?.click());
      await page.waitForFunction(() => !!window.partcraft.WS.getWorkspace('illustrate')._state.doc, null, { timeout: 60000 }).catch(() => {});
      await page.waitForTimeout(500);
    } },
  modelcraft: { base: 'model', list: ['mesh', 'curve', 'uv', 'sculpt', 'shading', 'animate', 'render'],
    async to(page, m) {
      await page.evaluate((w) => { const s = document.querySelector('.mc-tools [data-workspace]'); if (s && s.value !== w) { s.value = w; s.dispatchEvent(new Event('change', { bubbles: true })); } }, m);
      await page.waitForTimeout(300);
      return page.evaluate((w) => window.modelcraft.workspace === w, m);
    },
    async ready(page) {   // the app does not leave Model without a mesh: add a box through the Mesh workspace's own Add, pick it
      if (await page.evaluate(() => { const mc = window.modelcraft, ctx = mc.model.context([]).def; return !!ctx && [...ctx.insts.values()].some((i) => mc.model.context([i.id])?.def?.mesh); }).catch(() => false)) return;
      await page.evaluate(() => { const s = document.querySelector('.mc-tools [data-workspace]'); s.value = 'mesh'; s.dispatchEvent(new Event('change', { bubbles: true })); });
      await page.waitForTimeout(400);
      await page.evaluate(() => document.querySelector('[data-mesh-add="cube"]')?.click());
      await page.waitForTimeout(500);
      await page.evaluate(() => window.modelcraft.setWorkspace('model'));
      await page.waitForTimeout(300);
      await page.evaluate(() => { const mc = window.modelcraft, def = mc.model.context([]).def; const id = [...def.insts.keys()].find((k) => mc.model.context([k])?.def?.mesh); if (id != null) { mc.host.sel = [{ t: 'i', id }]; mc.view.invalidate(); } });
    } },
  cadcraft: { base: 'model', list: ['3d'],
    async to(page, m) {
      const tab = (w) => '[data-tabs] > [role="tab"]:nth-child(' + (w === '3d' ? 2 : 1) + ')';   // the Model / 3D tabs (the 3D tab loads its module on first use)
      await page.evaluate((w) => window.ccInput.run(w === '3d' ? 'view.3d' : 'view.model'), m);
      return page.waitForFunction((sel) => document.querySelector(sel)?.getAttribute('aria-selected') === 'true', tab(m), { timeout: 15000 }).then(() => page.waitForTimeout(800)).then(() => true, () => false);
    } },
};

/** FX.750: the ids a layout's tools carry right now (tabs walked, pop-up menus opened), the audit's own reading without the classic pass. */
async function readTools(page) {
  const eng = [];
  const tabs = await page.$$eval('[data-ws-tab]', (bs) => bs.map((b) => [b.dataset.wsTab, b.textContent.trim()]));
  for (const [tab, name] of tabs.length ? tabs : [['', '']]) {
    if (tab) { await page.click('[data-ws-tab="' + tab + '"]', { timeout: 2000 }).catch(() => {}); await page.waitForTimeout(150); }
    eng.push(...await page.evaluate((n) => window.__aud.engineNow(n), name));
  }
  if (tabs.length) { await page.click('[data-ws-tab="' + tabs[0][0] + '"]', { timeout: 2000 }).catch(() => {}); await page.waitForTimeout(100); }
  return eng;
}
async function probeModes(page, slug, layout, L, state) {
  const T = MODE_TABLE[slug]; if (!T) return;
  const ALIAS = { open: 'file.open', save: 'file.save', undo: 'edit.undo', redo: 'edit.redo', fit: 'view.fit', select: 'view.select' };
  const want = new Set((L.commands || []).filter((c) => c.how === 'missing').map((c) => c.id));
  const keyOnly = new Set(((await page.evaluate(() => (window.ccInput?.commands || []).filter((c) => c.keyOnly).map((c) => c.id)))));
  for (const k of keyOnly) want.delete(k);
  L.modes = {};
  if (!want.size) return;
  const viaData = new Map((await page.evaluate(() => (window.ccInput?.commands || []).map((c) => [c.id, (/\[data-cmd="([^"]+)"\]\s*$/.exec(c.sel || '') || [])[1] || '']))).filter(([, d]) => d));
  for (const m of T.list) {
    if (!want.size) break;
    if (T.ready && !state.ready.has(m)) { state.ready.add(m); try { await T.ready(page, m); } catch (e) { (L.modeNotes ||= []).push('ready ' + m + ': ' + e.message); } }
    const on = await T.to(page, m).catch((e) => { (L.modeNotes ||= []).push('switch ' + m + ': ' + e.message); return false; });
    if (!on) { (L.modeNotes ||= []).push('mode ' + m + ' did not switch on'); continue; }
    await page.waitForTimeout(600);
    if ((await page.evaluate(() => document.querySelector('main')?.dataset.wsLayout || null)) !== layout) { (L.modeNotes ||= []).push('layout left in ' + m); continue; }
    const ids = new Set((await readTools(page)).filter((x) => x.ok && x.id).map((x) => x.id));
    for (const [a, c] of Object.entries(ALIAS)) if (ids.has(a)) ids.add(c);
    // a layout's own ids for a workspace's toolbar buttons (cmd:<data-cmd>, pcbtn:<data-cmd>) stand for the registry command whose selector ends [data-cmd="…"]
    for (const id of [...want]) if (ids.has(id) || (viaData.get(id) && [...ids].some((x) => x.endsWith(':' + viaData.get(id))))) { L.modes[id] = m; want.delete(id); }
  }
  await T.to(page, T.base).catch(() => {});
  await page.waitForTimeout(300);
}

const result = { format: 'cadcraft-tool-audit', version: 1, taken: new Date().toISOString(), area: AREA, apps: {} };
for (const slug of APPS) {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  if (minted) await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push('pageerror ' + e.message));
  await page.addInitScript(() => { try { for (const [k, v] of [['cc-fit', 'never'], ['cc-autofocus', 'off'], ['cc-tours', 'off'], ['cc-newhere', 'done']]) localStorage.setItem(k, v); } catch (e) { /* private mode */ } });
  if (FILE) await page.addInitScript(([id, text]) => { try { localStorage.setItem('cc-workspace-files', JSON.stringify({ [id]: text })); } catch (e) { /* private mode */ } }, [FILE_ID, FILE_TEXT]);
  const url = 'https://getcadcraft.com/' + AREA + '/' + slug + (VERSION ? '/' + VERSION : '');
  const R = { url, layouts: {}, errors };
  result.apps[slug] = R;
  try {
    await page.goto(url, { waitUntil: 'networkidle', timeout: 120000 });
    for (let i = 0; i < 10; i++) { const d = await page.$('dialog[data-autosave-dialog][open] [data-autosave-discard]'); if (!d) break; await d.click().catch(() => {}); await page.waitForTimeout(150); }
    const hooks = await import(pathToFileURL(path.join(REPO, 'tools/workspace-test/apps', slug + '.mjs')).href).catch(() => ({}));
    R.prepared = hooks.prepare ? await hooks.prepare(page).catch((e) => { errors.push('prepare ' + e.message); return false; }) : null;
    await page.waitForFunction(() => !!window.ccInput && !!window.ccWorkspaceEngine, null, { timeout: 30000 }).catch(() => errors.push('no input registry or layout engine'));
    await page.waitForTimeout(1500);
    R.version = await page.evaluate(() => document.querySelector('[data-app-version]')?.dataset.appVersion || document.documentElement.dataset.ccVersion || '');
    R.start = await page.evaluate(() => document.querySelector('main')?.dataset.wsLayout || 'classic');
    await page.evaluate(install);
    const modeState = { ready: new Set() };
    R.counts = await page.evaluate(() => window.__aud.record());
    Object.assign(R, await page.evaluate(() => window.__aud.dump()));
    const offered = await page.evaluate(() => (window.ccWorkspaceEngine?.layouts?.() || []).map((l) => (typeof l === 'string' ? l : l.ok === false ? '' : l.key || l.id || l.value)).filter(Boolean));
    R.offered = offered;
    const layouts = (WANT ? WANT.split(',') : offered).filter((l) => l && l !== 'standard');   // Simple is measured like any layout (owner 2026-12-03: back in the command map)
    for (const layout of layouts) {
      const L = { mounted: null };
      R.layouts[layout] = L;
      await page.evaluate((l) => window.ccShellWorkspace.set(l), layout);
      await page.waitForFunction((l) => document.querySelector('main')?.dataset.wsLayout === l, layout, { timeout: 20000 }).catch(() => {});
      await page.waitForTimeout(1200);
      L.mounted = await page.evaluate(() => document.querySelector('main')?.dataset.wsLayout || null);
      L.notes = await page.evaluate(() => window.ccWorkspaceEngine?.notes?.() || []);
      if (L.mounted !== layout) { L.skipped = 'did not mount'; continue; }
      const eng = [];
      await page.evaluate(() => { window.__aud.reset(); window.__aud.touch(); });
      const tabs = await page.$$eval('[data-ws-tab]', (bs) => bs.map((b) => [b.dataset.wsTab, b.textContent.trim()]));
      L.tabs = tabs.map((t) => t[1]);
      for (const [tab, name] of tabs.length ? tabs : [['', '']]) {
        if (tab) { await page.click('[data-ws-tab="' + tab + '"]').catch(() => {}); await page.waitForTimeout(200); }
        eng.push(...await page.evaluate((n) => { window.__aud.touch(); return window.__aud.engineNow(n); }, name));
      }
      // CivilCraft: each workspace brings its own tab (a context tab), so walk them too, then go back to the first
      const wsIds = [...new Set(eng.filter((x) => /^ws\./.test(x.id) && x.block === 'ribbon').map((x) => x.id))];
      for (const w of wsIds.slice(1).concat(wsIds.slice(0, 1))) {
        if (tabs.length) { await page.click('[data-ws-tab="' + tabs[0][0] + '"]').catch(() => {}); await page.waitForTimeout(150); }
        await page.click('.ws-ribbon [data-ws-command="' + w + '"]').catch(() => {}); await page.waitForTimeout(500);
        await page.evaluate(() => window.__aud.touch());
        for (const [tab, name] of await page.$$eval('[data-ws-tab]', (bs) => bs.map((b) => [b.dataset.wsTab, b.textContent.trim()]))) {
          if (tabs.some((t) => t[0] === tab)) continue;
          await page.click('[data-ws-tab="' + tab + '"]').catch(() => {}); await page.waitForTimeout(200);
          eng.push(...(await page.evaluate((n) => { window.__aud.touch(); return window.__aud.engineNow(n); }, name + ' (' + w + ')')).filter((x) => x.tab));
          L.tabs.push(name + ' (context)');
        }
      }
      if (tabs.length) { await page.click('[data-ws-tab="' + tabs[0][0] + '"]').catch(() => {}); await page.waitForTimeout(150); }
      // the layout's own pop-up menus are built when opened: open each, read it, close it
      for (let i = 0; i < 12; i++) {
        const name = await page.evaluate((k) => window.__aud.popAt(k), i); if (name === null) break;
        await page.evaluate(() => window.__aud.mark());
        await page.click('[data-aud-pop="' + i + '"]', { timeout: 2000 }).catch(() => {}); await page.waitForTimeout(300);
        eng.push(...await page.evaluate((n) => window.__aud.since(n), name));
        await page.keyboard.press('Escape'); await page.waitForTimeout(150);
        if (await page.evaluate((k) => document.querySelector('[data-aud-pop="' + k + '"]')?.getAttribute('aria-expanded') === 'true', i)) await page.click('[data-aud-pop="' + i + '"]', { timeout: 2000 }).catch(() => {});
        await page.evaluate((k) => document.querySelector('[data-aud-pop="' + k + '"]')?.removeAttribute('data-aud-pop'), i);
      }
      // the tool rail and the tool wheel (app-launch.js) hold their tools and panels until asked: open every set, palette and wheel page
      for (const key of await page.$$eval('[data-launch]', (bs) => bs.map((b) => b.dataset.launch).filter((k) => /^(set:|pal:|other$)/.test(k)))) {
        await page.click('[data-launch="' + key + '"]', { timeout: 2000 }).catch(() => {}); await page.waitForTimeout(200);
        eng.push(...await page.evaluate((n) => { window.__aud.touch(); return window.__aud.engineNow(n); }, key));
        await page.keyboard.press('Escape'); await page.waitForTimeout(100);
      }
      if (await page.$('.ws-wheel-btn')) {
        await page.evaluate(() => document.querySelector('.ws-wheel-btn').click()); await page.waitForTimeout(300);   // a script click: a card over the button must not leave the wheel unread
        for (const id of await page.$$eval('[data-launch-set]', (bs) => bs.map((b) => b.dataset.launchSet))) {
          await page.evaluate((v) => document.querySelector('[data-launch-set="' + CSS.escape(v) + '"]')?.click(), id); await page.waitForTimeout(150);
          for (let i = 0; i < 8; i++) {
            eng.push(...await page.evaluate((n) => { window.__aud.touch(); return window.__aud.engineNow(n); }, id));
            const next = await page.$('[data-launch-next]'); if (!next) break;
            const [at, of] = ((await next.textContent()) || '1/1').split('/').map(Number);
            await next.click().catch(() => {}); await page.waitForTimeout(100); if (at === of) break;
          }
        }
        await page.keyboard.press('Escape'); await page.waitForTimeout(100);
      }
      // the rail's and the wheel's own File entry (the engine's File menu)
      for (const sel of ['[data-launch="file"]', '[data-launch-file]']) {
        if (!(await page.$(sel))) continue;
        if (sel === '[data-launch-file]') { await page.evaluate(() => document.querySelector('.ws-wheel-btn').click()); await page.waitForTimeout(250); }
        await page.evaluate((s) => document.querySelector(s)?.click(), sel); await page.waitForTimeout(250);
        eng.push(...(await page.evaluate(() => window.__aud.engineNow('File'))).filter((x) => x.block === 'file')); await page.keyboard.press('Escape'); await page.waitForTimeout(150);
      }
      // the layout's panel tabs (a palette behind another): open each once
      for (let i = 0; i < 16; i++) {
        const name = await page.evaluate((k) => window.__aud.tabAt(k), i); if (name === null) break;
        await page.click('[data-aud-tab="' + i + '"]', { timeout: 2000 }).catch(() => {}); await page.waitForTimeout(250);
        await page.evaluate((k) => { window.__aud.touch(); document.querySelector('[data-aud-tab="' + k + '"]')?.removeAttribute('data-aud-tab'); }, i);
      }
      L.fresh = await page.evaluate(() => window.__aud.fresh());
      if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, slug + '-' + layout + '.png') }); }
      const file = await page.$('[data-ws-file]');
      if (file) { await file.click().catch(() => {}); await page.waitForTimeout(250); eng.push(...(await page.evaluate(() => window.__aud.engineNow('File'))).filter((x) => x.block === 'file')); await page.keyboard.press('Escape'); await page.waitForTimeout(150); }
      const seen = new Set(); L.engine = eng.filter((x) => { const k = x.id + '|' + x.block + '|' + x.tab + '|' + x.label; if (seen.has(k)) return false; seen.add(k); return true; });
      Object.assign(L, await page.evaluate((e) => window.__aud.compare(e), L.engine));
      if (MODES) await probeModes(page, slug, layout, L, modeState).catch((e) => { (L.modeNotes ||= []).push('probe ' + e.message); });
    }
    await page.evaluate(() => window.ccShellWorkspace.set('standard')).catch(() => {});
  } catch (e) { errors.push('run ' + e.message); }
  await ctx.close();
  const n = (L, k, how) => (L[k] || []).filter((x) => x.how === how).length;
  console.log(slug + ' (' + (R.counts?.controls ?? '?') + ' classic controls, ' + (R.counts?.commands ?? '?') + ' commands)' + (errors.length ? '  ERRORS: ' + errors.slice(0, 3).join(' | ') : ''));
  for (const [id, L] of Object.entries(R.layouts)) console.log('  ' + id.padEnd(22) + (L.skipped ? L.skipped : 'controls missing ' + String(n(L, 'controls', 'missing')).padStart(4) + ' · by name only ' + String(n(L, 'controls', 'name')).padStart(4) + ' · commands with no button ' + String(n(L, 'commands', 'missing')).padStart(4) + (L.modes ? ' (mode-only ' + Object.keys(L.modes).length + ', still nothing ' + (L.commands || []).filter((x) => x.how === 'missing' && !L.modes[x.id] && !(R.reg.find((r) => r.id === x.id)?.keyOnly)).length + ')' : '')));
  fs.writeFileSync(OUT, JSON.stringify(result, null, 1));
}
await browser.close();
console.log('wrote ' + OUT);
