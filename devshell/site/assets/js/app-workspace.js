/* SPDX-License-Identifier: Apache-2.0 */
/**
 * app-workspace.js — the workspace layout engine, one for every app (0.7 WS.6 + WS.17; plan docs/0.7-PART9.md, map
 * docs/apps/app-workspace.md, contributor guide getcadcraft/addons docs/LAYOUTS.md). Lifted from BimCraft's two layouts
 * (Doc's docked ribbon, drsurfbum/bimcraft-SDH F28, and the toolbox and info box) and made data-driven:
 *
 *   a LAYOUT  (`cadcraft-workspace` v1, app-workspace-format.js) says which building blocks go where — the built-ins
 *             (assets/workspaces/*.ccworkspace.json), a build's add-ons of kind `workspace`, and files a person imports all take
 *             the same path: text → importLayout (untrusted, bounded) → resolveLayout against this app → mount;
 *   an ADAPTER (the app's workspace-<slug>.js) fills the blocks with the app's own things: its ribbon, toolbox groups, slots
 *             (controls moved in and back), palettes, views, the state and how to run a tool. Nothing here knows an app.
 *
 * The app calls mountWorkspaces(adapter) once its UI exists. The choice is the shell's (Settings › Global › Layout, localStorage
 * cc-workspace: standard | <built-in id> | addon:<id> | file:<id>; ?workspace=<value> overrides it for one page). The pre-paint mark
 * html[data-cc-ws-boot] (app-shell.inc) is dropped here once the chosen layout is mounted (or classic is kept). At phone widths the
 * chosen layout waits and the phone layout runs (D3); a wider window brings it back. Controls are moved, never copied (comment
 * "homes" mark their places) and go back when classic is picked, so the panel manager, menu styles and add-ons keep working.
 *
 * Adapter (every member optional unless marked; ids are the adapter's own, `block` says which block asks):
 *   app*, root* (<main>), stage* (the drawing area), panels {left, right}, status (the status line, moved into the status bar),
 *   t(key, vars) app text · say(text, bad) · state() → {document, name, dirty, busy, selection[], tool, toolLabel, other}
 *   ribbon() → [{tab, label, context?, groups: [{id, label, large: [id], stacks: [[id]]}]}] · contextTab(state) → tab | null
 *   toolbox() → [{id, label, tools: [id]}] · tool(id, block) → {label, icon: Node | 'bi-…', built} · can(id, block, state) →
 *   {enabled, reason} · run(id, block, button) · pressed(id, block) → bool · actions: [well-known ids it runs]
 *   options(state) → {title, text, cls} · toolOptions(block) → the running tool's options row | null · showProperties()
 *   slots {name: {label, nodes() → [Node]}} · palettes {name: {label, title?: Node, actions?: [Node], body() → Node, foot?: Node, hint?}}
 *   views {list() → [{id, kind, name, icon}], current() → id | null, go(id, mode), token() → any, initial() → id | null}
 *   toolbar() → the app's toolbar element · hide [selectors shown only in classic] · fill / flow (selectors of the drawing's own
 *   parts, inset between the blocks) · escape(e, ctx) → true when it handled Esc · entered(ctx) · leaving(ctx) · left(ctx) · refresh(ctx)
 *   fields(state) → [{label, control}] the picked element's main fields for the info box (default: fieldsIn(the Properties palette))
 *   pet(state) → [registry command ids] for the pet palette (default: the registry's move / copy / rotate / … / delete it has)
 * My tools, the pet palette and the info box's fields live in app-workspace-extras.js (WS.20–WS.22).
 */
import * as F from './app-workspace-format.js';
import { popout, menuButton, windows, openMenu } from './app-workspace-popout.js';
import { ccState } from './app-state.js';
import { KINDS as EXTRA_KINDS, blockHost, mountExtra, refreshExtras, destroyExtras, wantsTitlebarBlock, titlebarBlock } from './app-workspace-blocks.js';
import { foldBar } from './app-workspace-overflow.js';
import { shapeRibbon, shapeToolbox, stacksToPalettes, paletteStacks, movePalette, toolIds, withCommands, cannotOf } from './app-workspace-tools.js';
import { myTools, petPalette, infoFields, fieldsIn, regTool, iconFor } from './app-workspace-extras.js';
import { iconKey, iconNode, iconStyle, applyIcons, blockIcon } from './app-workspace-icons.js';
import { showSeq } from './app-input.js';
import { arrangeDialog } from './app-workspace-arrange.js';
import { layoutEditor } from './app-workspace-edit.js';
import { customizer } from './app-workspace-custom.js';
import { dockedCommandLine } from './app-cmdline.js';
import { mountRail, mountWheel, setsFromRibbon, setsFromToolbox } from './app-launch.js';
import { menubar as vectorMenubar, toolpalette as vectorPalette } from './app-workspace-vector.js';
import { t as i18nT, has as i18nHas } from './i18n.js';
import { codeLayouts, capsFor, addonHost } from './app-workspace-addon.js';   // VX.3: layouts, blocks and menus a code add-on brings (api.workspace)

export { F as format, fieldsIn };   // the pop-out helpers stay inside: a page uses them through api.tearable()
// the shell's words: app-shell.js defines window.ccShellT, which may run after the app mounts; i18n.js reads the same page catalog
const ST = (k, v) => (window.ccShellT ? window.ccShellT(k, v) : i18nT(k, v));
// VX.3 lab-only English stand-in (owner rule: no new key in lang/shell/en.json for a lab-only change); a language file that gains the key later wins
const pinnedWords = (name) => { const r = window.ccShellT ? window.ccShellT('shell.ws.pinned', { name }) : null; return r && r !== 'shell.ws.pinned' ? r : 'This page was opened with ?workspace=' + name + ', so it keeps that layout. Your choice applies on a page without it.'; };   // i18n-ignore: lab-only stand-in
const HAS = (k) => (window.ccShellT?.has ? window.ccShellT.has(k) : i18nHas(k));
const FILES_KEY = 'cc-workspace-files';
const PHONE = '(max-width: 760px)';

export function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'className') e.className = v; else e.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids.flat(Infinity)) if (c !== null && c !== undefined && c !== false) e.append(c instanceof Node ? c : String(c));
  return e;
}
const btn = (text, attrs = {}) => el('button', { type: 'button', ...attrs }, text);
const isTyping = (t) => !!t?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])');

/** The page's config (app-shell.inc #cc-workspace): {app, appName, layouts: [built-in ids], builtins: {id: text}, addons: [{id, name, text, …}]}. */
function config() { try { return JSON.parse(document.getElementById('cc-workspace')?.textContent || 'null') || {}; } catch (e) { return {}; } }

/** Files a person imported (Settings › Global › Layout › Import): localStorage cc-workspace-files = {id: text}, shared by every app. */
export function importedFiles() { try { const o = JSON.parse(localStorage.getItem(FILES_KEY) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; } }
function saveFiles(o) { try { localStorage.setItem(FILES_KEY, JSON.stringify(o)); return true; } catch (e) { return false; } }

/** Every layout this page can offer, each read through importLayout: [{key, source: builtin|addon|file, layout, dropped, error}]. */
export function availableLayouts(cfg = config()) {
  const out = [];
  for (const id of cfg.layouts || []) {
    const text = cfg.builtins?.[id];
    const r = typeof text === 'string' ? F.importLayout(text) : { ok: false, error: 'unknown', dropped: [] };
    out.push({ key: id, source: 'builtin', ...r });
  }
  for (const a of cfg.addons || []) { const r = F.importLayout(a.text); out.push({ key: 'addon:' + (r.layout?.id || a.id), source: 'addon', file: a.file, ...r }); }
  // owner 2026-12-14 ("Drafting ... made into an add-on"): layouts that add-ons on the person's account bring while the page runs (the add-on's activate()
  // puts its file's text in window.ccWorkspaceAddonLayouts {id: text} and sends 'cc-workspace-addons'; switching it off takes it out). Read as untrusted, like every file.
  for (const c of codeLayouts(F)) if (!out.some((x) => x.key === c.key)) out.push(c);   // VX.3: a code add-on's own layouts (api.workspace.register), addon blocks allowed
  const live = (typeof window !== 'undefined' && window.ccWorkspaceAddonLayouts) || {};
  for (const [id, text] of Object.entries(live)) { if (typeof text !== 'string') continue; const r = F.importLayout(text); const k = 'addon:' + (r.layout?.id || id); if (!out.some((x) => x.key === k)) out.push({ key: k, source: 'addon', ...r }); }
  for (const [id, text] of Object.entries(importedFiles())) { const r = F.importLayout(text); out.push({ key: 'file:' + id, source: 'file', ...r }); }
  return out;
}
export const layoutName = (l) => (l.nameKey && HAS(l.nameKey) ? ST(l.nameKey) : l.name);

/** 0.10 UI.5 / UI.6 / UI.7 (rule 62: this file serves released builds too): the editing and switching parts are on in the lab build and off elsewhere, until the owner turns them on
 *  with html[data-cc-ws-edit="1"] (an .env switch printed by app-shell.inc, off); "0" forces them off even in the lab. Layout files of format v2 are read everywhere: they are opt-in files. */
const editOn = () => { try { const w = document.documentElement.getAttribute('data-cc-ws-edit'); return w === '0' ? false : w === '1' || !!document.body?.classList.contains('shell-lab'); } catch (e) { return false; } };
/** 0.10 UI.21 / UI.26 / UI.3 (session ui-dock2-10; owner 2026-11-15: the PRO layouts, Arrange mode and the block set do not change by default): the dock manager, the one head
 *  and the remembered windows are on only with html[data-cc-ws-edit="1"] itself, not in every lab page, so a lab page without the switch looks and behaves as before. */
const dockOn = () => { try { return document.documentElement.getAttribute('data-cc-ws-edit') === '1'; } catch (e) { return false; } };
/** 0.11 ui-finish-11 (UI.5, UI.6, UI.26): the switch AND a lab build (body.shell-lab). Since the 0.10 go-live APP_WS_EDIT=1 prints the switch on every build,
 *  so the parts added after it (true palette stacks, place window, Pin / Float / a group's close, palettes out of their stack, the form routed to Arrange)
 *  stay off on /use until they are released (rule 62). */
const labDock = () => { try { return dockOn() && !!document.body?.classList.contains('shell-lab'); } catch (e) { return false; } };

export function mountWorkspaces(A0) {
  // 0.10 UI.6: a layout may name `+cmd:<registry id>` tools; the adapter is taught to show, grey and run them through the input registry
  // VX.3: `addon:<COMMAND>` ids (a code add-on's own commands, named in its layout) go to the add-on host, never to the input registry
  let AD = null;
  const isAddonId = (id) => typeof id === 'string' && id.startsWith('addon:');
  const A1 = withCommands(A0, {
    tool: (id) => { if (isAddonId(id)) { const c = AD?.commandFor(id); return { label: c?.label || id, icon: c?.icon || 'bi-dot', built: true }; } return regTool(id); },
    can: (id) => { if (isAddonId(id)) return { enabled: true, reason: '' }; const w = window.ccInput?.why ? window.ccInput.why(id) : ''; return { enabled: !w, reason: w === 'no-registry' ? '' : w || '' }; },
    run: (id) => (isAddonId(id) ? AD?.runId(id) : window.ccInput?.run?.(id)),
  });
  // MW.1813: a tool the host file hides is not built here, whatever block asks (asked at each call: layouts are mounted again).
  // A layout's own id (cmd:x, pcbtn:x, a title-bar action) is matched by the button behind it.
  const hostHides = (id) => {
    const H = window.ccHost;
    if (!H?.hides) return false;
    if (H.isHidden(id)) return true;
    const m = /^(cmd|pcbtn):(.+)$/.exec(String(id));
    const node = m ? document.querySelector('[role="toolbar"] [data-cmd="' + CSS.escape(m[2]) + '"]') : A.source?.(id);
    return H.hidesNode(node);
  };
  // the adapter's own tool() is read-only: the answer for a hidden tool is put over it
  const A = Object.create(A1, { tool: { value: (id, block) => (hostHides(id) ? { ...A1.tool(id, block), built: false } : A1.tool(id, block)) } });
  const cfg = config();
  // A guest: an app mounted inside another app's page (SuperCad Studio's panels) finds that page's #cc-workspace, made for the host app.
  // The host's engine lays out the page; a guest's engine always keeps its app classic and never registers with the page's Settings
  // (owner 2026-10-24: a second ribbon and title bar inside Super's Site design panel after a recovery re-checked the layout choice).
  // 2026-12-06 (owner: SuperCad Studio showed a full ModelCraft ribbon, title bar and command line inside its 3D model view, then "it isn't honoring
  // the layout setting"): an app in a FRAME of SuperCad Studio (?embed=1 / body.app-embedded) keeps the person's layout (the frame's page has its own
  // #cc-workspace and the choice is the origin's, localStorage) but lays out only what belongs to the view: its panels and view bar, never the
  // chrome the host window already has (title bar, ribbon, options line, status bar with the command line, tool columns, view tabs).
  const framed = !!document.body?.classList.contains('app-embedded');
  const FRAME_DROP = ['titlebar', 'ribbon', 'options', 'menubar', 'toolrows', 'toolbox', 'toolpalette', 'toolrail', 'toolwheel', 'statusbar', 'viewtabs'];
  const guest = !!(cfg.app && A.app && cfg.app !== A.app);
  const appName = cfg.appName || document.querySelector('[data-app-settings]')?.dataset.appName || A.app;
  // the shell's own keys from the shell's words, the rest from the app; a pattern, never the bare shell prefix as a quoted string:
  // tools/lang/server-keys.mjs reads that as "a script may ask for any shell key" and would flag every @server shell key
  const SHELL_KEY = /^shell\./;
  const T = (k, v) => (SHELL_KEY.test(k) ? ST(k, v) : A.t ? A.t(k, v) : k);
  const say = (text, bad) => (A.say ? A.say(text, bad) : window.ccShellScreen?.say?.(text));
  const root = A.root, stage = A.stage;
  const left = A.panels?.left || null, right = A.panels?.right || null;
  let cur = null;   // {key, layout, blocks: Map(block → opts), parts: {}}
  let D = null;     // UI.21 / UI.26 (switch on only): the dock manager of the mounted layout (app-dock.js), else null
  let frame = 0, retry = 0, told = '', notice = '', addonWait = 0;
  const ADDON_WAIT = 30000;   // ms an add-on layout may take to arrive (its add-on is fetched and started after the page)
    // notice: the last fallback message (Settings shows it too)
  let waiting = null;   // the layout asked for while the app is busy ('standard' = classic): it changes once the app is done
  const caps = () => ({
    app: A.app,   // 2026-12-03: a layout may carry a tool list per app (tools.byApp); the format picks this app's
    ribbon: !!A.ribbon, toolbox: !!A.toolbox, views: !!A.views, viewports: !!A.viewports, view3d: !!A.viewports && !A.viewports.flat, toolbar: !!(A.toolbar && A.toolbar()),
    slots: Object.keys(A.slots || {}), palettes: Object.keys(A.palettes || {}), actions: A.actions || F.ACTIONS,
    tools: (() => { try { return toolIds(A.ribbon ? A.ribbon() : [], A.toolbox ? A.toolbox() : []); } catch (e) { return null; } })(), commands: (window.ccInput?.commands || []).map((c) => c.id),   // v2: tool and command ids a layout may name
  });
  const state = () => ({ document: null, name: '', dirty: false, busy: false, selection: [], tool: null, ...(A.state ? A.state() : {}) });
  const ctx = {
    // Simple is one layout for every app since 2026-12-03; adapters (the released 0.12 ones too) still ask for it by its old per-app name "simple-<app>"
    get layout() { return cur ? (cur.key === 'simple' ? 'simple-' + A.app : cur.key) : null; }, has: (b) => !!cur?.blocks.has(b), block: (b) => cur?.blocks.get(b) || null,
    state: ccState, select: (ids) => ccState.select(ids), view: () => openView(), open: (id) => goView(id), palette: (n) => showLower(n), refresh: soon, say, T, el, tool: (id, block, compact) => tool(id, block, compact),
  };

  // ---- moving the app's own nodes in and back: a stack of homes, restored in reverse ----
  const homes = [];
  function move(node, parent, before = null) {
    if (!node || node.parentNode === parent) return;
    if (node.parentNode) { const h = document.createComment('workspace: home'); node.before(h); homes.push([node, h]); }   // i18n-ignore: a comment node
    else homes.push([node, null]);
    if (before) parent.insertBefore(node, before); else parent.append(node);
  }
  function restoreAll() { while (homes.length) { const [n, h] = homes.pop(); if (n.hasAttribute?.('data-addon-gone')) { h?.remove(); continue; } if (h?.parentNode) { h.after(n); h.remove(); } else if (!h) n.remove(); } }

  // ---- the choice ----
  /** ?workspace=<value> tries one layout on one page and wins over the person's choice on that page (page tests rely on it: tools/*, CLAUDE.md "PRO-cad1 is the default").
   *  VX.3: a runtime switch (the person's pick, an add-on's use()) is NOT applied on such a page; it says so (pinned()) instead of doing nothing silently. */
  // MW.1350: a ModelCraft class window (?class=beginner) keeps the classic layout for this page, where the Beginner ribbon is; nothing stored
  // MW.1685: the host file's layout comes first, and "is this a class window" has one answer (window.ccHost, from the file or the address)
  const pinned = () => { const sp = new URLSearchParams(location.search), H = window.ccHost, cls = H ? H.app === A.app && H.heldClass(location.search) : A.app === 'modelcraft' && sp.get('class') === 'beginner'; const q = (H?.app === A.app && (H.layout() || (H.fromHost() && cls ? 'standard' : null))) || sp.get('workspace') || (cls ? 'standard' : null); return q ? (q === 'live' ? 'docked' : q === 'established' ? 'standard' : q) : null; };
  function wanted() {
    let v = pinned();
    // FX.678: before app-settings.js is up (BimCraft starts the engine first) read the pick the way it does: this app's own entry in cc-workspace-app (0.9 FX.82) wins over the global
    if (!v) v = window.ccShellWorkspace ? window.ccShellWorkspace.get() : (() => { try { const m = JSON.parse(localStorage.getItem('cc-workspace-app') || '{}'); const own = m && typeof m === 'object' && typeof m[A.app] === 'string' ? m[A.app] : null; return own || localStorage.getItem('cc-workspace'); } catch (e) { try { return localStorage.getItem('cc-workspace'); } catch (e2) { return null; } } })();
    if (typeof v === 'string' && /^simple-[a-z0-9-]+$/.test(v)) v = 'simple';   // a choice saved when Simple was one layout per app (0.12): the one Simple layout
    if (!v && !navigator.webdriver && typeof cfg.default === 'string') v = cfg.default;   // owner 2026-11-28: nothing stored = the default layout (app-shell.inc)
    return F.layoutRef(v).kind === 'standard' ? null : v;
  }
  const phone = () => !!window.matchMedia && matchMedia(PHONE).matches;
  /** asked = a person picked a layout just now (Settings, the cc-workspace event): only then is a busy app's refusal said */
  /** 0.11 FX.310 (rule 62: lab / data-cc-ws-edit only; the owner's rule: the styles are consistent, so people can pick their UI): the older built-in styles take the Pro skin the
   *  four PRO-cad styles already have (one icon ink, bar heights, hairline, spacing: the --pro-* tokens in app-workspace.css), so no style has a look patch of its own.
   *  A layout that names a skin keeps it; imported files and add-on layouts are never changed. */
  const OLD_STYLES = ['docked', 'toolbox', 'autorev', 'duncan', 'vector', 'sketch', 'rhino'];
  const proSkin = (found) => (found.source === 'builtin' && OLD_STYLES.includes(found.key) && !found.layout.look.skin && editOn() ? { ...found.layout, look: { ...found.layout.look, skin: 'pro' } } : found.layout);
  function decide(asked = false) {
    asked = asked === true;
    if (guest) return use(null, false);
    { const pin = pinned(), pick = window.ccShellWorkspace?.get?.(); if (asked && pin && pick && pick !== pin) say(pinnedWords(pin), true); }   // VX.3: a pick on a pinned page changes nothing here; say so
    const want = wanted();
    if (!want) return use(null, asked);
    if (phone()) { const f = availableLayouts(cfg).find((x) => x.key === want); if (!f?.ok || !F.smallScreen(f.layout)) return use(null, asked); }   // a phone keeps the app's own layout, except for one made for it
    const found = availableLayouts(cfg).find((x) => x.key === want);
    if (!found) {
      // owner 2026-12-14: an add-on's layout arrives when its add-on starts, often a few seconds after the choice is restored: say "unknown" only if it has
      // still not come after ADDON_WAIT (else people read a warning for a style that is on a moment later)
      if (F.layoutRef(want).kind === 'addon') { clearTimeout(addonWait); addonWait = setTimeout(() => { if (wanted() === want && !availableLayouts(cfg).some((x) => x.key === want)) tell(want, 'shell.ws.why.unknown'); }, ADDON_WAIT); }
      else if (F.layoutRef(want).kind === 'file') tell(want, 'shell.ws.why.unknown');
      return use(null, asked);
    }
    if (!found.ok) { tell(want, 'shell.ws.why.' + found.error); return use(null, asked); }
    const lay = framed && Array.isArray(found.layout.blocks) ? { ...found.layout, blocks: found.layout.blocks.filter((b) => !FRAME_DROP.includes(b.block)) } : found.layout;
    const r = F.resolveLayout(lay, capsFor(caps(), found));
    if (!r.ok) { tell(layoutName(found.layout), 'shell.ws.why.nothing'); return use(null, asked); }
    if (found.code) { const pal = r.blocks.find((b) => b.block === 'palettes' && b.place === 'right-panel'); if (pal) { if (pal.stacks) { if (!pal.stacks.flat().includes('panel')) pal.stacks = [...pal.stacks.slice(0, -1), [...pal.stacks.at(-1), 'panel']]; } else if (!(pal.lower || []).includes('panel') && pal.upper !== 'panel') pal.lower = [...(pal.lower || []), 'panel']; } }   // VX.3: other add-ons' side-panel sections stay reachable (the panel's own content goes to its "More panels" tab)
    return use({ key: want, layout: proSkin(framed ? { ...found, layout: lay } : found), blocks: new Map(r.blocks.map((b) => [b.block, b])), list: r.blocks, notes: r.notes }, asked);
  }
  function tell(name, why) {
    const s = T('shell.ws.fallback', { name, why: T(why), app: appName });
    if (s !== told) { told = s; say(s, true); }
    notice = s;
  }
  function use(next, asked = false) {
    if ((cur?.key || null) === (next?.key || null)) { waiting = null; clearTimeout(retry); done(); return; }
    // the busy guard: no layout change (in, out or between) while the app imports, saves or builds; it happens once the app is done,
    // and a person who asked for it is told so (shell.ws.busy). On the way in at startup the pre-paint mark stays until then.
    if (state().busy) {
      if (asked) say(T('shell.ws.busy'), true);
      waiting = next ? next.key : 'standard';
      clearTimeout(retry); retry = setTimeout(() => decide(), 400); return;
    }
    waiting = null;
    A.endTool?.();
    // DC.128: the way back from Simple, and from a layout that keeps the tools out of sight (never from one of those to another: the full one stays remembered)
    const reduced = (l) => !!l && (l.key === 'simple' || F.smallScreen(l.layout));
    if (asked && reduced(next) && !reduced(cur)) { try { localStorage.setItem('cc-simple-prev:' + A.app, cur ? cur.key : 'standard'); } catch (e) { /* this page only */ } }
    if (cur) leave();
    if (next) enter(next);
    done();
    soon();
    try { window.dispatchEvent(new CustomEvent('cc-workspace-drawn', { detail: { key: next ? next.key : 'standard' } })); } catch (e) { /* no window events */ }   // VX.3: api.workspace.onChange hears it
  }
  function done() { if (!guest || framed) document.documentElement.removeAttribute('data-cc-ws-boot'); }   // the page's mark is the host's to drop; a frame's own page is its own host (it hides #main until this runs)

  // ---- regions: around <main>, inside the drawing area ----
  let top = null, bottom = null;
  const regions = new Map();
  function region(place) {
    if (place === 'top') { if (!top) { top = el('div', { className: 'ws-top' }); root.before(top); } return top; }
    if (place === 'bottom') { if (!bottom) { bottom = el('div', { className: 'ws-bottom' }); root.after(bottom); } return bottom; }
    if (place === 'left-panel') return left; if (place === 'right-panel') return right;
    if (!regions.has(place)) { const r = el('div', { className: 'ws-region ws-' + place, 'data-ws-region': place }); stage.append(r); regions.set(place, r); ro.observe(r); }
    return regions.get(place);
  }
  const ro = new ResizeObserver(() => measure());
  function measure() {
    if (!cur) return;
    const h = (p) => { const r = regions.get(p); return r ? r.getBoundingClientRect().height : 0; };
    const w = (p) => { const r = regions.get(p); return r && !r.classList.contains('ws-out') ? r.getBoundingClientRect().width : 0; };
    for (const [v, n] of [['--ws-st', h('stage-top')], ['--ws-sb', h('stage-bottom')], ['--ws-vt', h('view-top')], ['--ws-vb', h('view-bottom')], ['--ws-sl', w('stage-left')], ['--ws-sr', w('stage-right')]]) stage.style.setProperty(v, n + 'px');
  }
  /** A skinned layout hides the scroll bars of its bars (the ribbon, the tool rows, the tab strips): the wheel scrolls them sideways and an edge
   *  with more behind it is marked (data-ws-more = left | right | both) so the paint can fade it. Layouts without a skin are untouched. */
  const SCROLLERS = '.ws-ribbon, .ws-ribbon-tabs, .tr-row, .ws-drawing-tabs, .ws-view-controls, .tbx-quick, .ws-options, .tbx-info';
  function edges() {
    if (!cur?.layout.look.skin) return;
    for (const n of all(SCROLLERS)) {
      hookDoc(n.ownerDocument);
      const l = n.scrollLeft > 1, r = n.scrollLeft + n.clientWidth < n.scrollWidth - 1, v = l && r ? 'both' : l ? 'left' : r ? 'right' : '';
      if ((n.dataset.wsMore || '') !== v) { if (v) n.dataset.wsMore = v; else delete n.dataset.wsMore; }
      if (n.classList.contains('ws-ribbon') && document.body.classList.contains('shell-lab')) ribbonArrows(n, v);
    }
  }
  /** FX.1031 (lab builds): a ribbon wider than its window is tried in the icons-only form (.ws-tight, same look as Settings › Toolbar › Icons only) and keeps it
   *  only when every tool then fits, so no tool needs the scroll. s-3271: before that, a form keeps the large tools' names (.ws-mid); in the icons-only form the main tools keep theirs while there is room (nameMain). Left alone when the person chose Icons only or Labels only themselves. No tool is moved or folded.
   *  Looked at again only when the width, the tab or the tool count changes (the class changes the height, so the size observer would otherwise loop). */
  function fitRibbon(n) {
    if (!document.body.classList.contains('shell-lab') || !n.offsetHeight) return;
    const pref = document.body.dataset.shellTb, key = n.clientWidth + '|' + n.getAttribute('aria-label') + '|' + n.querySelectorAll('.ws-tool').length + '|' + pref;
    if (n.dataset.wsFit === key) return;
    n.classList.remove('ws-tight', 'ws-mid'); for (const x of n.querySelectorAll('.ws-named')) x.classList.remove('ws-named');
    const wide = () => n.scrollWidth > n.clientWidth + 1;
    if (pref !== 'icons' && pref !== 'labels' && wide()) {
      n.classList.add('ws-mid');
      if (wide()) { n.classList.remove('ws-mid'); n.classList.add('ws-tight'); if (wide()) n.classList.remove('ws-tight'); else nameMain(n, wide); }
    }
    n.dataset.wsFit = key;
    edges();
  }
  /** s-3271: icons only, with room to spare: the large tools get their names back, the main drawing tools first, then the first of every group before the second of any. Each keeps its place. */
  const MAIN_TOOLS = ['draw.line', 'draw.pline', 'draw.circle', 'draw.arc', 'draw.mtext', 'annotate.dimlinear', 'layers.manager'];
  function nameMain(n, wide) {
    const groups = [...n.querySelectorAll('.ws-group-tools')].map((g) => [...g.children].filter((c) => !c.matches('.ws-stack, .ws-group-more')));
    const name = (c) => { if (!c || c.classList.contains('ws-named')) return; c.classList.add('ws-named'); if (wide()) c.classList.remove('ws-named'); };
    const all = groups.flat(), idOf = (c) => (c.dataset.wsCommand || c.querySelector('[data-ws-command]')?.dataset.wsCommand);
    for (const id of MAIN_TOOLS) name(all.find((c) => idOf(c) === id));
    for (let i = 0; groups.some((g) => g[i]); i++) for (const g of groups) name(g[i]);
  }
  /** Owner 2026-11-28 ("how … to get to the right side of the menus??"), lab builds: a ribbon wider than the window gets a ‹ and a › button over the edge with
   *  more behind it. They are the ribbon's siblings (inside it they would scroll away), placed by its offsets. */
  function ribbonArrows(n, more) {
    for (const [side, dir, glyph, text] of [['left', -1, '‹', 'Show the tools to the left'], ['right', 1, '›', 'Show the tools to the right']]) {
      let b = n.parentNode.querySelector(':scope > .ws-ribbon-arrow[data-ws-arrow="' + side + '"]');
      const on = (more === side || more === 'both') && n.offsetHeight > 0;
      if (!b) {
        if (!on) continue;
        const key = side === 'left' ? 'shell.ws.ribbon.scroll.left' : 'shell.ws.ribbon.scroll.right', label = HAS(key) ? ST(key) : text;
        b = el('button', { type: 'button', className: 'ws-ribbon-arrow', 'data-ws-arrow': side, title: label, 'aria-label': label }, glyph);
        b.addEventListener('click', () => n.scrollBy({ left: dir * Math.max(160, n.clientWidth * .75), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
        n.after(b);
      }
      b.hidden = !on;
      if (on) Object.assign(b.style, { top: n.offsetTop + 'px', height: n.clientHeight + 'px', left: (side === 'left' ? n.offsetLeft : n.offsetLeft + n.offsetWidth - b.offsetWidth) + 'px' });
      if (side === 'right' && on) ribbonHint(n, b);
    }
    if (hint && (n.scrollLeft > 1 || !more)) hint.close(n.scrollLeft > 1);   // they have found the way (or everything fits now)
  }
  /** Once per browser: the › button pulses three times and a small note under it says there are more tools. It goes on "Got it", on the first scroll, or after
   *  HINT_MS. Only a note the person has had (dismissed, scrolled past, timed out) is remembered. Not under automation (?ribbonhint=1 asks for it). */
  let hint = null, hintWait = 0;
  const HINT_KEY = 'cc-ws-ribbon-hint', HINT_MS = 15000;
  function ribbonHint(n, arrow) {
    if (hint || hintWait) return;
    if (navigator.webdriver && !/[?&]ribbonhint=1/.test(location.search)) return;
    try { if (localStorage.getItem(HINT_KEY)) return; } catch (e) { return; }
    if (document.querySelector('[data-splash]') || document.documentElement.hasAttribute('data-cc-ws-boot')) { hintWait = setTimeout(() => { hintWait = 0; edges(); }, 500); return; }   // after the start-up splash
    const say = (k, text) => { const key = k === '.ok' ? 'shell.ws.ribbon.hint.ok' : k === '.touch' ? 'shell.ws.ribbon.hint.touch' : 'shell.ws.ribbon.hint'; return HAS(key) ? ST(key) : text; };
    const touch = matchMedia('(hover: none)').matches;
    const ok = el('button', { type: 'button' }, say('.ok', 'Got it'));
    const note = el('div', { className: 'ws-ribbon-hint', role: 'status' }, el('span', {}, touch ? say('.touch', 'More tools this way. Swipe the ribbon, or tap ›.') : say('', 'More tools this way. Click ›, or turn the mouse wheel over the ribbon.')), ok);
    arrow.after(note); arrow.classList.add('is-new');
    Object.assign(note.style, { top: (n.offsetTop + n.offsetHeight + 6) + 'px', left: Math.max(4, n.offsetLeft + n.offsetWidth - note.offsetWidth - 4) + 'px' });
    const away = () => hint?.close(false);   // the window changed size: the note's place is stale, show it again where it belongs
    const timer = setTimeout(() => hint?.close(true), HINT_MS);
    hint = { close(had) { hint = null; clearTimeout(timer); window.removeEventListener('resize', away); note.remove(); arrow.classList.remove('is-new');
      if (had) try { localStorage.setItem(HINT_KEY, '1'); } catch (e) { /* this page only */ } } };
    window.addEventListener('resize', away);
    ok.addEventListener('click', () => hint?.close(true));
    arrow.addEventListener('click', () => hint?.close(true), { once: true });
  }
  const onWheel = (e) => {
    if (!cur?.layout.look.skin || e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    const n = e.target.closest?.(SCROLLERS); if (!n || n.scrollWidth <= n.clientWidth + 1 || e.target.closest('select, input, textarea, .tr-more-list')) return;
    n.scrollLeft += e.deltaY; e.preventDefault(); edges();
  };
  const onScroll = (e) => { if (cur?.layout.look.skin && e.target.matches?.(SCROLLERS)) edges(); };
  /** A bar moved into a window of its own (the ribbon's, a toolbox's) lives in that window's document: the wheel and the scroll are heard there too (owner 2026-11-28:
   *  the torn-off ribbon showed no ‹ after scrolling, and its › never went away). */
  const hooked = new WeakSet();
  function hookDoc(d) {
    if (!d || hooked.has(d)) return; hooked.add(d);
    d.addEventListener('wheel', onWheel, { passive: false }); d.addEventListener('scroll', onScroll, true);
    d.defaultView?.addEventListener('resize', () => edges());
  }
  hookDoc(document);
  function markFill() {
    if (!cur) return;
    for (const c of stage.children) {
      c.classList.toggle('ws-fill', !!A.fill && c.matches(A.fill) || c.classList.contains('ws-empty-view'));
      c.classList.toggle('ws-flow', !!A.flow && c.matches(A.flow));
    }
  }
  const stageObs = new MutationObserver(() => markFill());

  // ---- shared parts: tool buttons, tooltip, explain dialog ----
  const tool = (id, block, compact = false) => {
    const t = A.tool ? A.tool(id, block) : { label: id };
    const ic = blockIcon({ id, label: t.label, bi: typeof t.icon === 'string' ? t.icon : '', own: typeof t.icon === 'string' ? null : t.icon, block, cls: 'ws-icon-bi' });   // 0.10 UI.14: the set first in lab builds
    // owner 2026-11-28, lab builds: under a big ribbon icon there is room for two lines, so a trailing "(…)" is left to the tooltip and the aria-label
    const shown = block === 'ribbon' && !compact && document.body.classList.contains('shell-lab') ? String(t.label).replace(/\s*[(（][^()（）]*[)）]\s*$/, '') || t.label : t.label;
    return el('button', { type: 'button', className: 'ws-tool' + (compact ? ' ws-compact' : ''), 'data-ws-command': id, 'data-ws-block': block, 'aria-label': t.label }, ic, el('span', {}, shown));
  };
  /** The layout's declaration for a tool (UI.25): { enabled, visible } as booleans read against the one state, or null when it has none. */
  const declared = (id, block) => {
    const w = cur?.blocks.get(block === 'file' || block === 'titlebar' ? 'ribbon' : block)?.when?.[id]; if (!w) return null;
    return { enabled: ccState.test(w.enabled), visible: ccState.test(w.visible) };
  };
  const can = (id, block) => {
    const a = A.can ? A.can(id, block, state()) : { enabled: true, reason: '' }, d = declared(id, block);
    return d && !d.enabled && a.enabled ? { enabled: false, reason: T('shell.state.off') } : a;
  };
  const built = (id, block) => (A.tool ? A.tool(id, block).built !== false : true);
  function explain(label, reason) {
    const dlg = el('dialog', { className: 'ws-dialog ws-explain', 'aria-label': label }, el('h2', {}, label), el('p', {}, reason || T('shell.ws.ready')),
      el('div', { className: 'ws-dialog-actions' }, btn(T('shell.ws.close'), { 'data-ws-dismiss': '', className: 'btn-line btn-sm-cc' })));
    document.body.append(dlg); dlg.addEventListener('close', () => dlg.remove()); dlg.showModal();
  }
  function runTool(id, block, b) {
    const a = can(id, block);
    if (!a.enabled) { explain(A.tool ? A.tool(id, block).label : id, a.reason); return; }
    b?.closest('dialog')?.close();
    Promise.resolve(A.run ? A.run(id, block, b) : null).then(() => { soon(); toolOptions(); });
  }

  // =========================================================== blocks ===========================================================
  const P = {};   // the mounted parts of the current layout
  // the parts in app-workspace-extras.js get the engine's helpers; made once, used by every layout that has them
  const E = { A, seed: () => editOn(), declared: (id, block) => declared(id, block), toolboxData: (b) => toolboxData(b), app: A.app, T, el, btn, can, tool, runTool: (id, block, b) => runTool(id, block, b), explain, say, soon: () => soon(), state, stage,
    redraw: () => { if (P.toolbox) { P.toolbox.sig = null; renderToolbox(); refreshToolbox(state()); } } };
  AD = addonHost({ stage, region: (p) => region(p), el, icon: (o) => blockIcon(o), soon: () => soon(), state: () => state(), A, cur: () => cur, say });   // VX.3: the engine's side of api.workspace
  E.addon = AD;   // the menu bar asks it for the add-on's menus and commands
  const mine = myTools(E), pet = petPalette(E), fields = infoFields(E), vmenu = vectorMenubar(E), vpal = vectorPalette(E);

  // owner 2026-11-15: no layout picker in any layout's chrome (it was UI.7's switcher): the interface style is chosen in Settings › Global › Layout only.

  // ---- the tool rail and the tool wheel (app-launch.js): the tool sets are the app's own ribbon tabs, else its toolbox groups ----
  const launchBlock = () => (A.ribbon ? 'ribbon' : 'toolbox');
  let setsNow = null;   // read once per refresh: both blocks ask more than once
  const launchSets = () => (setsNow ||= A.ribbon ? setsFromRibbon(tabsShown(), (id) => built(id, 'ribbon')) : setsFromToolbox(toolboxAll('toolbox'), (id) => built(id, 'toolbox')));
  /** Back to the layout the person had before this one (stored when they chose it); the standard one when there was none. */
  function showAll() {
    let to = null; try { to = localStorage.getItem('cc-simple-prev:' + A.app); } catch (e) { to = null; }
    if (!to || to === cur?.key || !/^(standard|file:[a-z][a-z0-9-]{1,39}|addon:[a-z0-9][a-z0-9.-]{1,79}|[a-z][a-z0-9-]{1,39})$/.test(to)) to = 'standard';
    say(T('shell.simple.back'));
    if (window.ccShellWorkspace) window.ccShellWorkspace.set(to); else { try { localStorage.setItem('cc-workspace', to); } catch (e) { /* this page only */ } decide(true); }
  }
  const panelHasContent = (p) => !!p && [...p.children].some((k) => !/(^|\s)(shell-grip|shell-float-size|shell-dock-split|shell-sheet-close|ws-)/.test(k.className) && !k.classList.contains('ws-hide') && !k.hidden && k.nodeName !== 'TEMPLATE');
  const launch = () => ({
    T, el, stage, region, soon: () => soon(),
    icon: (bi) => blockIcon({ bi, block: 'rail' }),
    glyph: (id) => { const t = A.tool ? A.tool(id, launchBlock()) : { label: id }, bi = typeof t.icon === 'string' ? t.icon : '';
      return { key: bi || id, node: blockIcon({ id, label: t.label, bi, own: typeof t.icon === 'string' ? null : t.icon, block: 'rail', cls: 'ws-icon-bi' }) }; },
    tool: (id) => tool(id, launchBlock()),
    sets: launchSets,
    file: (anchor) => fileMenu(anchor),   // the engine's own File menu (a ribbon's File tab opens the same one)
    palettes: () => { const Q = P.palettes; if (!Q?.host) return null;
      return { host: Q.host, names: [Q.upperName, ...Q.lower].filter(Boolean), label: (n) => Q.label(n), show: (n) => (Q.rail ? showRail(n) : n === Q.upperName ? null : showLower(n)) }; },
    other: () => { const o = P.palettes?.host === left ? right : left; return panelHasContent(o) ? o : null; },
    selection: () => state().selection || [],
    running: () => { const t = state().tool; return !!t && t !== 'select'; },
    settings: () => document.querySelector('[data-settings-open]')?.click(),
    search: (q) => window.ccPalette?.open(q),
    action: (a) => runTool(a, 'options', null),
    showAll,
    brand: () => { const b = brandEl(); bootTo(b); return b; },
    shell: shellButtons,
  });
  function mountToolrail(o) { P.toolrail = mountRail(launch(), o); }
  function mountToolwheel(o) { P.toolwheel = mountWheel(launch(), o); }

  // ---- titlebar ----
  // the app's logo mark and name: EVERY layout shows them (owner rule 2026-11-05), so the title bar and the Vector menu bar both build them here
  // owner 2026-11-15: the "Starting up…" chip (app-boot.js, FX.86) sits in the classic app bar, which a layout with a title or menu bar hides. While such a layout
  // is up the same chip (one node, so app-boot.js keeps driving it) sits right after the layout's brand; leave() puts it back where it came from.
  let bootHome = null;
  const bootTo = (brand) => { if (!editOn()) return; const c = document.querySelector('[data-boot]'); if (!c || !brand) return;   // lab only until the owner's go (shared asset serves /use)
    if (!bootHome && c.closest('.app-bar')) bootHome = [c.parentNode, c.nextSibling]; brand.after(c); };
  const bootBack = () => { const c = document.querySelector('[data-boot]'); if (c && bootHome && c.parentNode !== bootHome[0]) bootHome[0].insertBefore(c, bootHome[1]?.parentNode === bootHome[0] ? bootHome[1] : null); };
  const brandEl = () => { const bar = document.querySelector('.app-bar'); return el('span', { className: 'ws-brand', 'data-ws-brand': '' }, bar?.querySelector('.app-bar-mark')?.cloneNode(true) || null, bar?.querySelector('.app-bar-name > .layer-swatch')?.cloneNode(true) || null, el('span', {}, appName)); };
  // 0.11 UI.8 / UI.24: a layout whose titlebar block asks for `menus`, `find` or `pins` gets the title bar BLOCK (app-block-titlebar.js) in place of this one; the menu bar then sits in its dock
  const placeMenubar = () => { const d = P.titlebar?.blk?.dock; if (d && P.menubar && P.menubar.el.parentNode !== d) { d.append(P.menubar.el); dropMenubarDuplicates(); } };
  /** The shell's four buttons at the far right of a title bar: full screen (it follows the page's own), report a problem, help, settings.
   *  Owner 2026-12-14: every layout keeps them there (tools/workspace-test/browser-shell-buttons.mjs checks it). */
  function shellButtons() {
    const fsSrc = document.querySelector('[data-fs-cycle]');
    const shellBtn = (sel, cls, label) => el('button', { type: 'button', className: 'ws-shell-btn', 'data-ws-shell': sel, 'aria-label': label, title: label }, blockIcon({ bi: cls, block: 'titlebar' }));
    const fsBtn = el('button', { type: 'button', className: 'ws-shell-btn', 'data-ws-shell': '[data-fs-cycle]', hidden: !fsSrc }, blockIcon({ bi: 'bi-fullscreen', block: 'titlebar' }));
    const fsSync = () => { if (!fsSrc) return; fsBtn.hidden = fsSrc.hidden; fsBtn.title = fsSrc.title; fsBtn.setAttribute('aria-label', fsSrc.getAttribute('aria-label') || fsSrc.title); fsBtn.setAttribute('aria-pressed', fsSrc.getAttribute('aria-pressed') || 'false'); const i = fsSrc.querySelector('i.bi'); if (i) { const g = [...i.classList].find((c) => c.startsWith('bi-')); if (g && fsBtn.dataset.fsGlyph !== g) { fsBtn.dataset.fsGlyph = g; fsBtn.firstChild.replaceWith(blockIcon({ bi: g, block: 'titlebar' })); } } };
    let fsObs = null; if (fsSrc) { fsSync(); fsObs = new MutationObserver(fsSync); fsObs.observe(fsSrc, { attributes: true, subtree: true, childList: true }); }
    return { nodes: [fsBtn, shellBtn('[data-ws-report]', 'bi-bug', T('shell.about.report')), shellBtn('[data-help-open]', 'bi-question-circle', T('shell.ws.help')), shellBtn('[data-settings-open]', 'bi-gear', T('shell.ws.settings'))], off: () => fsObs?.disconnect() };
  }
  function mountTitlebarBlock(o) {
    const h = titlebarBlock({ ...extraEnv(), addons: true }, o, region(o.place));
    let sh = null;
    P.titlebar = { el: h.el, title: document.createElement('span'), blk: h, off: () => { h.gone = true; sh?.off(); try { h.part?.destroy(); } catch (e) { /* gone anyway */ } h.el.remove(); } };
    // owner 2026-12-14: the block's bar ends with the shell's four buttons too (they were only in its Craft menu, and Report not at all)
    h.onReady = () => { placeMenubar(); if (h.gone || h.el.querySelector('.ws-tb-shell')) return; sh = shellButtons(); (h.el.querySelector('.blk-tb') || h.el).append(el('span', { className: 'ws-tb-shell' }, ...sh.nodes)); };
    dropMenubarDuplicates();
  }
  function mountTitlebar(o) {
    if (wantsTitlebarBlock(o)) return mountTitlebarBlock(o);
    const sh = shellButtons();
    const brand = brandEl();
    const title = el('span', { className: 'ws-project' });
    const h = el('header', { className: 'ws-titlebar ws-block', 'data-ws-blk': 'titlebar' }, brand,
      quickIds(o).length ? el('div', { className: 'ws-quick', 'aria-label': T('shell.ws.quick') }, quickIds(o).map((id) => tool(id, 'titlebar', true))) : null, title,
      o.inventory ? btn(T('shell.ws.inventory'), { 'data-ws-inventory': '' }) : null,
      ...sh.nodes);
    region(o.place).append(h); bootTo(brand);
    P.titlebar = { el: h, title, off: () => sh.off() };
    dropMenubarDuplicates();
  }

  // ---- ribbon ----
  let tab = null, tabForced = false, collapsed = false, peeking = false, rmenu = null;
  const COLLAPSE_KEY = 'cc-ws-ribbon:' + A.app;
  function mountRibbon(o) {
    const tabsEl = el('nav', { className: 'ws-ribbon-tabs ws-block', 'data-ws-blk': 'ribbon', role: 'tablist', 'aria-label': T('shell.ws.ribbon') });
    const ribbon = el('div', { className: 'ws-ribbon ws-block', role: 'tabpanel', id: 'ws-ribbon-panel' });
    const r = region(o.place); r.append(tabsEl, ribbon);
    // the person's own choice (cc-ws-ribbon:<app> = collapsed | open) wins over the layout's start (o.collapsed)
    collapsed = !!o.collapse && (() => { try { const v = localStorage.getItem(COLLAPSE_KEY); return v ? v === 'collapsed' : !!o.collapsed; } catch (e) { return !!o.collapsed; } })();
    r.classList.toggle('ws-collapsed', collapsed);
    P.ribbon = { tabs: tabsEl, ribbon, region: r, o };
    if (tabForced) { tab = null; tabForced = false; }   // the tab the last layout put in front does not follow into this one
    renderRibbonTabs(); ribbonExtras(o); startChrome();
    const fitSoon = () => requestAnimationFrame(() => fitRibbon(ribbon));
    new ResizeObserver(fitSoon).observe(ribbon); new MutationObserver(fitSoon).observe(ribbon, { childList: true });   // FX.1031: a new tab or a new width
    new ResizeObserver(() => edges()).observe(ribbon);   // a narrower window, a collapse or a peek: the edge marks and the scroll buttons follow
  }
  const ribbonRaw = () => (A.ribbon ? A.ribbon() : []);
  // UI.21 (switch on): a group docked as a palette (app-dock.js) is left out of its bar; with no dock manager these are the layout's own lists
  const ribbonAll = () => withoutHidden(shapeRibbon(ribbonRaw(), cur?.blocks.get('ribbon')?.tools));
  /** MW.1813: the ribbon without the host's hidden tools; a split shows its first tool left, a group with nothing left is not drawn. */
  const withoutHidden = (tabs) => (!window.ccHost?.hides ? tabs : tabs.map((t) => ({ ...t, groups: t.groups.map((g) => {
    const splits = {}, menus = {};
    const keep = (id) => {
      const all = g.splits?.[id];
      if (!all) return hostHides(id) ? null : id;
      const left = all.filter((x) => !hostHides(x));
      const face = left.includes(id) ? id : left[0];
      if (!face) return null;
      splits[face] = left;
      if (g.menus?.[id]) menus[face] = g.menus[id];
      return face;
    };
    const large = g.large.map(keep).filter(Boolean), stacks = g.stacks.map((s) => s.map(keep).filter(Boolean)).filter((s) => s.length);
    const more = g.more?.filter((id) => !hostHides(id));
    return { ...g, large, stacks, ...(g.splits ? { splits } : {}), ...(g.menus ? { menus } : {}), ...(g.more ? { more } : {}) };
  }).filter((g) => g.large.length || g.stacks.length || g.more?.length) })));
  const ribbonData = () => (D ? ribbonAll().map((t) => ({ ...t, groups: t.groups.filter((g) => !D.isDocked('ribbon:' + t.tab + ':' + g.id)) })) : ribbonAll());
  const toolboxAll = (block = 'toolbox') => {
    const groups = shapeToolbox(A.toolbox ? A.toolbox() : [], cur?.blocks.get(block)?.tools, block);   // what the layout says the block holds (v2)
    if (!window.ccHost?.hides) return groups;
    const left = (ids) => ids.filter((id) => !hostHides(id));
    return groups.map((g) => ({ ...g, tools: left(g.tools), ...(g.more ? { more: left(g.more) } : {}) })).filter((g) => g.tools.length || g.more?.length);
  };
  const toolboxData = (block = 'toolbox') => (D ? toolboxAll(block).filter((g) => !D.isDocked(block + ':' + g.id)) : toolboxAll(block));
  function tabsShown() {
    const ctxTab = A.contextTab ? A.contextTab(state()) : null;
    return ribbonData().filter((t) => (t.context ? t.tab === ctxTab : true) && (!t.show || ccState.test(t.show)) && t.groups.some((g) => [...g.large, ...g.stacks.flat()].some((id) => id !== 'select' && built(id, 'ribbon'))));
  }
  function renderRibbonTabs() {
    const R = P.ribbon; if (!R) return;
    const shown = tabsShown();
    const ctxTab = A.contextTab ? A.contextTab(state()) : null;
    if (ctxTab && shown.some((t) => t.tab === ctxTab) && R.ctxTab !== ctxTab) tab = ctxTab;
    if (!ctxTab && R.ctxTab && tab === R.ctxTab) tab = null;
    R.ctxTab = ctxTab;
    if (R.o.tab && !R.tabSet) { const w = shown.find((t) => t.key === R.o.tab || t.tab === R.o.tab); if (w) { tab = w.tab; R.tabSet = tabForced = true; } }   // once: the person may pick another tab
    if (!shown.some((t) => t.tab === tab)) tab = shown[0]?.tab || null;
    R.tabs.replaceChildren(...[(R.o.file || []).length ? btn(T('shell.ws.file'), { className: 'ws-file-tab', 'data-ws-file': '' }) : null,
      ...shown.map((t) => btn(t.label, { role: 'tab', id: 'ws-tab-' + t.tab, 'aria-selected': String(t.tab === tab), 'aria-controls': 'ws-ribbon-panel',
        tabindex: t.tab === tab ? 0 : -1, 'data-ws-tab': t.tab, className: t.context ? 'ws-context-tab' : '' })),
      labAddons() ? btn([W('shell.ws.addons', 'Add-ons'), el('span', { className: 'ws-addons-caret', 'aria-hidden': 'true' }, '▾')], { className: 'ws-addons-tab', 'data-ws-addons': '', 'aria-haspopup': 'menu', 'aria-expanded': 'false' }) : null,
      R.o.tearOff || R.o.collapse ? el('button', { type: 'button', className: 'ws-tear shell-grip-btn', 'data-ws-ribbon-menu': '', 'aria-haspopup': 'menu', 'aria-expanded': 'false', title: T('shell.ws.ribbon.menu'), 'aria-label': T('shell.ws.ribbon.menu') },
        blockIcon({ bi: 'bi-three-dots', block: 'ribbon' })) : null].filter(Boolean));   // never a null to replaceChildren: it prints "null"
    R.sig = JSON.stringify([shown.map((t) => t.tab), tab]);
    D?.decorate('ribbon-tabs', R.tabs);   // UI.26: the one head takes the tear handle's place
    renderRibbon();
  }
  /** s-2678: a tool that is the face of a split (g.splits[id] = its tools) is drawn with a caret beside it: the tool, then a `details.tr-more` listing every tool of the split (the engine's own open, place and close rules). */
  const splitTool = (g, id, compact) => {
    const all = g.splits && g.splits[id];
    if (!all || all.length < 2) return tool(id, 'ribbon', compact);
    const label = T('shell.ws.toolrows.more', { group: g.label });
    // owner 2026-12-13: a menu split (g.menus[id] = its name) is ONE button that only opens the list: the face sits inside the summary
    const menu = g.menus && g.menus[id];
    if (menu) return el('details', { className: 'tr-more ws-split-more ws-split-menu', 'data-ws-split': id },
      el('summary', { className: 'ws-tool' + (compact ? ' ws-compact' : ''), 'aria-label': menu, title: menu }, tool(id, 'ribbon', compact).firstChild,
        el('span', {}, menu, el('span', { className: 'ws-split-caret', 'aria-hidden': 'true' }, ' ▾'))),
      el('div', { className: 'tr-more-list' }, all.map((x) => tool(x, 'ribbon', true))));
    return el('span', { className: 'ws-split', 'data-ws-split': id }, tool(id, 'ribbon', compact),
      el('details', { className: 'tr-more ws-split-more' }, el('summary', { 'aria-label': label, title: label }, '▾'), el('div', { className: 'tr-more-list' }, all.map((x) => tool(x, 'ribbon', true)))));
  };
  function renderRibbon() {
    const R = P.ribbon; if (!R) return;
    const t = ribbonData().find((x) => x.tab === tab);
    R.ribbon.setAttribute('aria-label', t?.label || ''); R.ribbon.dataset.wsTabId = t?.tab || ''; delete R.ribbon.dataset.wsFit;   // new buttons: fit them again
    R.ribbon.replaceChildren(...(t?.groups || []).map((g) => el('section', { className: 'ws-group', 'aria-label': g.label, 'data-ws-group': g.id },
      el('div', { className: 'ws-group-tools' }, g.large.map((id) => splitTool(g, id, false)), g.stacks.map((ids) => el('div', { className: 'ws-stack' }, ids.map((id) => splitTool(g, id, false)))),
        g.more?.length ? el('details', { className: 'tr-more ws-group-more' }, el('summary', { 'aria-label': T('shell.ws.toolrows.more', { group: g.label }), title: g.label }, '▾'),   // 0.11 UI.6: a group's `visible` (v2 files only)
          el('div', { className: 'tr-more-list' }, g.more.map((id) => tool(id, 'ribbon', true)))) : null),
      el('span', { className: 'ws-group-title' }, g.label))));
    D?.decorate('ribbon', R.ribbon);   // UI.21: a grip on each group
    refreshTools(); P.ribbon.x?.decorate?.();
  }
  function setCollapsed(on) {
    const R = P.ribbon; if (!R) return;
    collapsed = !!on; peek(false);
    try { localStorage.setItem(COLLAPSE_KEY, collapsed ? 'collapsed' : 'open'); } catch (e) { /* this page only */ }
    R.region.classList.toggle('ws-collapsed', collapsed);
    say(T(collapsed ? 'shell.ws.ribbon.collapsed' : 'shell.ws.ribbon.pinned'));
    resized();
  }
  function peek(on) {
    const R = P.ribbon; if (!R) return;
    peeking = !!on && collapsed;
    R.region.classList.toggle('ws-peek', peeking);
    if (peeking) R.region.style.setProperty('--ws-peek-top', (R.tabs.offsetTop + R.tabs.offsetHeight) + 'px');
  }
  /** The File tab's menu (owner 2026-10-24: the old File dialog was "too tiny for the function"): a drop-down under the tab, like the
   *  ribbon's own menus — the layout's file actions (o.file, run as every ribbon tool) and then every other File command of the app's
   *  registry (New, Save as, Print, Export…), each with its shortcut; arrows move, Esc or a click elsewhere closes it, a pick runs it. */
  let fmenu = null;
  function closeFileMenu() { if (!fmenu) return; fmenu.box.remove(); fmenu.btn.setAttribute('aria-expanded', 'false'); fmenu.d.removeEventListener('pointerdown', fmenu.away, true); fmenu = null; }
  function fileMenu(b) {
    const again = fmenu?.btn === b; closeFileMenu(); if (again) return;
    const d = b.ownerDocument, I = window.ccInput;
    const keyOf = (id) => { const k = I?.keysOf?.(id)?.[0]; return k ? showSeq(k) : ''; };
    const row = (attrs, icon, label, keys, off, why, id = '') => {
      const ic = blockIcon({ id, label, bi: typeof icon === 'string' ? icon : '', own: typeof icon === 'string' ? null : icon, block: 'file', fallbackBi: 'bi-dot' });
      return el('button', { type: 'button', role: 'menuitem', tabindex: -1, className: 'ws-file-item', 'aria-disabled': off ? 'true' : 'false', title: off ? why : label, ...attrs },
        ic, el('span', { className: 'ws-file-label' }, label), keys ? el('kbd', {}, keys) : null);
    };
    const seen = new Set(), rows = [];
    // 0.12 FX.666: an adapter may add its own file actions around the layout's (A.fileExtra = { before: [ids], after: [ids] }; SuperCad Studio's New and
    // Close of the project, which has no command registry); an adapter without it gets exactly the layout's list, as before
    const fx = A.fileExtra || {}, fileIds = [...(fx.before || []), ...(P.ribbon?.o.file || []), ...(fx.after || [])].filter((id, i, all) => all.indexOf(id) === i);
    for (const id of fileIds) {
      const t = A.tool ? A.tool(id, 'file') : { label: id }, a = can(id, 'file');
      seen.add(t.label.toLowerCase());
      rows.push(row({ 'data-ws-file-action': id }, t.icon, t.label, keyOf('file.' + id) || keyOf(id), !a.enabled, a.reason, id));
    }
    const closing = (id) => (id === 'file.closeall' ? 2 : id === 'file.close' ? 1 : 0);
    const more = (I?.commands || []).filter((c) => c.group === 'file').map((c) => [c.id, regTool(c.id)]).filter(([, t]) => t.built && !seen.has(t.label.toLowerCase()))
      .sort((x, y) => closing(x[0]) - closing(y[0]));   // Close is the last line of the File menu in every app (the owner, 2026-12-09), with Close all under it where an app has one (MW.1215); the rest keep the registry's order
    if (more.length && rows.length) rows.push(el('div', { className: 'ws-file-sep', role: 'separator' }));
    for (const [id, t] of more) { const w = I.why ? I.why(id) : ''; rows.push(row({ 'data-ws-file-cmd': id }, t.icon, t.label, keyOf(id), !!w, w, id)); }
    const box = el('div', { className: 'ws-file-menu', role: 'menu', 'aria-label': T('shell.ws.file') }, rows);
    d.body.append(box);
    const r = b.getBoundingClientRect(), vw = d.defaultView.innerWidth, vh = d.defaultView.innerHeight;
    box.style.left = Math.max(4, Math.min(r.left, vw - box.offsetWidth - 4)) + 'px';
    // a button low on the screen (the tool wheel's) opens its menu upwards
    if (vh - r.bottom < 240 && r.top > vh - r.bottom) { box.style.bottom = (vh - r.top + 2) + 'px'; box.style.maxHeight = (r.top - 12) + 'px'; }
    else { box.style.top = (r.bottom + 2) + 'px'; box.style.maxHeight = Math.max(160, vh - r.bottom - 12) + 'px'; }
    const list = [...box.querySelectorAll('[role="menuitem"]')];
    box.addEventListener('keydown', (e) => {
      const k = list.indexOf(d.activeElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); list[(k + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length].focus(); }
      else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); list[e.key === 'Home' ? 0 : list.length - 1].focus(); }
      else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); closeFileMenu(); b.focus(); }
      else if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();   // an app with a command line must not take the key
    });
    box.addEventListener('click', (e) => {
      const m = e.target.closest('[role="menuitem"]'); if (!m) return;
      e.stopPropagation();
      const label = m.querySelector('.ws-file-label').textContent;
      if (m.getAttribute('aria-disabled') === 'true') { closeFileMenu(); explain(label, m.title); return; }
      closeFileMenu();
      if (m.dataset.wsFileAction) runTool(m.dataset.wsFileAction, 'file', b);
      else Promise.resolve(I?.run(m.dataset.wsFileCmd)).then(() => soon());   // inside the click: a save dialog or a new window may open
    });
    const away = (e) => { if (!box.contains(e.target) && !b.contains(e.target)) closeFileMenu(); };
    d.addEventListener('pointerdown', away, true);
    fmenu = { box, btn: b, d, away }; b.setAttribute('aria-haspopup', 'menu'); b.setAttribute('aria-expanded', 'true'); list[0]?.focus();
  }
  /** Owner 2026-11-28 ("where are the ADDONS (where is circuit simulator) … have a MENU header option that lists all the addons (and provides show panel, library)"),
   *  lab builds: an Add-ons entry after the ribbon's tabs. Its menu lists the add-ons this page has, the ones that are on first: a pick shows an add-on's panel
   *  (switching it on first when it is off); then the Library and the list in Settings. It is the File menu's box, so it closes and paints the same way. */
  const W = (k, text, v) => (HAS(k) ? ST(k, v) : text.replace(/\{(\w+)\}/g, (m, n) => (v && v[n] != null ? v[n] : m)));
  const labAddons = () => document.body.classList.contains('shell-lab');
  /** A layout without a ribbon: the same menu from a puzzle button in front of the shell's four buttons, in the title bar or, failing that, the menu bar. */
  function placeAddonsEntry() {
    if (P.ribbon || !labAddons()) return;
    const host = P.titlebar?.el || P.menubar?.el?.querySelector('.vw-right'); if (!host || host.querySelector('[data-ws-addons]')) return;
    const label = W('shell.ws.addons', 'Add-ons');
    const b = el('button', { type: 'button', className: 'ws-shell-btn', 'data-ws-addons': '', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-label': label, title: label }, blockIcon({ bi: 'bi-puzzle', block: 'titlebar' }));
    // owner 2026-12-14: in front of the shell's four (full screen, report, help, settings), which stay together at the far right
    const before = host.querySelector('[data-ws-shell="[data-fs-cycle]"], [data-ws-shell="[data-ws-report]"]');   // the full screen button even while hidden (it shows later: the puzzle must not end up between it and Report) if (before) (before.closest('.ws-tb-shell') || before).before(b); else host.append(b);
  }
  function showAddonPanel(id, exact = false) {
    const sec = document.querySelector(exact ? '[data-addon-section="' + id + '"]' : '[data-addon-section^="' + id + ':"]'); if (!sec) return false;
    const tog = sec.querySelector('.shell-addon-section-tog'); if (tog?.getAttribute('aria-expanded') === 'false') tog.click();
    for (let e = sec.parentElement; e && e !== document.body; e = e.parentElement) if (e.hidden) e.hidden = false;
    sec.scrollIntoView({ block: 'start', behavior: 'smooth' }); sec.classList.add('ws-addon-shown'); setTimeout(() => sec.classList.remove('ws-addon-shown'), 2200);
    (tog || sec).focus?.({ preventScroll: true });
    return sec.checkVisibility ? sec.checkVisibility() : true;
  }
  function addonsMenu(b) {
    const again = fmenu?.btn === b; closeFileMenu(); if (again) return;
    const d = b.ownerDocument, AD = window.ccAddons;
    // only what a person can open here (owner 2026-11-28: "you probably shouldn't display add-ons that don't work in that app - this will help keep the list short"):
    // made for this app, able to start in this build, and with a panel of its own. Data packs (regional figures, rule sets, catalogues) and anything refused stay in Settings.
    const usable = (a) => { const m = a.manifest || {}; return (!Array.isArray(m.apps) || !m.apps.length || m.apps.includes(A.app)) && (m.permissions || []).includes('panel') && (a.state === 'active' || a.state === 'off'); };
    const all = (AD?.list?.() || []).filter(usable);
    const lib = document.querySelector('.shell-acc-actions a[href*="/library/addons"]');
    const row = (attrs, bi, label, hint) => el('button', { type: 'button', role: 'menuitem', tabindex: -1, className: 'ws-file-item', title: label, ...attrs },
      blockIcon({ bi, block: 'addons', fallbackBi: 'bi-dot' }), el('span', { className: 'ws-file-label' }, label), hint ? el('span', { className: 'ws-addons-hint' }, hint) : null);
    const head = (text) => el('div', { className: 'ws-addons-head', role: 'presentation' }, text);
    const on = all.filter((a) => a.state === 'active').sort((x, y) => x.name.localeCompare(y.name)), off = all.filter((a) => a.state !== 'active').sort((x, y) => x.name.localeCompare(y.name));
    const pals = (a) => addonPalsOf(a.id);   // 0.12 CL.9 (lab): the palettes an add-on made through api.ui.palette, listed under it
    const hasPanel = (a) => !!document.querySelector('[data-addon-section^="' + a.id + ':"]') || pals(a).length > 0;
    const rows = [];
    // A window that hosts several apps (SuperCad Studio) lists the add-ons of ALL of them here, the account's own included (owner 2026-12-10: "my Studio add-ons should be
    // available to me in SuperCad"): the adapter's `addons()` → [{ id, name, state: 'on' | 'off' | 'waiting', hint }] in its own words, `addonRun(id)` acts on a pick.
    // Without the hook the menu is this app's own loader, as before.
    let hosted = null; try { hosted = typeof A.addons === 'function' ? A.addons() : null; } catch (err) { hosted = null; }
    if (Array.isArray(hosted)) {
      const part = (st) => hosted.filter((a) => a && a.state === st).sort((x, y) => String(x.name).localeCompare(String(y.name)));
      const hOn = part('on'), hWait = part('waiting'), hOff = part('off');
      if (hOn.length || hWait.length) rows.push(head(W('shell.ws.addons.on', 'On')), ...[...hOn, ...hWait].map((a) => row({ 'data-ws-addon-host': a.id }, 'bi-puzzle', String(a.name), a.hint ? String(a.hint) : null)));
      if (hOff.length) rows.push(head(W('shell.ws.addons.off', 'Off')), ...hOff.map((a) => row({ 'data-ws-addon-host': a.id }, 'bi-puzzle', String(a.name), a.hint ? String(a.hint) : W('shell.ws.addons.switchon', 'Switch on'))));
      if (!hOn.length && !hWait.length && !hOff.length) rows.push(el('p', { className: 'ws-addons-none' }, W('shell.ws.addons.none', 'No add-ons on your list yet. Add them from the Library.')));
    } else {
    if (on.length) rows.push(head(W('shell.ws.addons.on', 'On')), ...on.flatMap((a) => [row({ 'data-ws-addon': a.id }, 'bi-puzzle', a.name, hasPanel(a) ? W('shell.ws.addons.show', 'Show panel') : W('shell.ws.addons.nopanel', 'On, no panel')),
      ...pals(a).map((p) => row({ 'data-ws-addon-pal': p.full }, /^bi-[a-z0-9-]+$/.test(p.icon) ? p.icon : 'bi-window-stack', p.title, W('shell.ws.addons.showpal', 'Show')))]));
    if (off.length) rows.push(head(W('shell.ws.addons.off', 'Off')), ...off.map((a) => row({ 'data-ws-addon': a.id, 'data-ws-addon-off': '' }, 'bi-puzzle', a.name, W('shell.ws.addons.switchon', 'Switch on'))));
    if (!all.length) rows.push(el('p', { className: 'ws-addons-none' }, W('shell.ws.addons.none', 'No add-ons on your list yet. Add them from the Library.')));
    }
    rows.push(el('div', { className: 'ws-file-sep', role: 'separator' }));
    if (lib) rows.push(row({ 'data-ws-addons-go': 'library' }, 'bi-box-arrow-up-right', W('shell.ws.addons.library', 'Browse the Library…')));
    rows.push(row({ 'data-ws-addons-go': 'manage' }, 'bi-gear', W('shell.ws.addons.manage', 'Manage add-ons…')));
    const box = el('div', { className: 'ws-file-menu ws-addons-menu', role: 'menu', 'aria-label': W('shell.ws.addons', 'Add-ons') }, rows);
    d.body.append(box);
    const r = b.getBoundingClientRect(), vw = d.defaultView.innerWidth, vh = d.defaultView.innerHeight;
    box.style.left = Math.max(4, Math.min(r.left, vw - box.offsetWidth - 4)) + 'px'; box.style.top = (r.bottom + 2) + 'px';
    box.style.maxHeight = Math.max(160, vh - r.bottom - 12) + 'px';
    const list = [...box.querySelectorAll('[role="menuitem"]')];
    box.addEventListener('keydown', (e) => {
      const k = list.indexOf(d.activeElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); list[(k + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length].focus(); }
      else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); list[e.key === 'Home' ? 0 : list.length - 1].focus(); }
      else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); closeFileMenu(); b.focus(); }
    });
    box.addEventListener('click', async (e) => {
      const m = e.target.closest('[role="menuitem"]'); if (!m) return;
      e.stopPropagation(); closeFileMenu();
      if (m.dataset.wsAddonsGo === 'library') { window.open(lib.href, '_blank', 'noopener'); return; }
      if (m.dataset.wsAddonsGo === 'manage') {
        document.querySelector('[data-settings-open]')?.click();
        setTimeout(() => {   // the list itself (an app with its own loader keeps it in another fieldset than the Library link's)
          const f = [document.querySelector('dialog[data-app-settings] .shell-addon')?.closest('fieldset'), lib?.closest('fieldset')].find((x) => x && !x.hidden) || null, pane = f?.closest('[data-settings-pane]');
          if (pane?.hidden) document.querySelector('[data-settings-tab="' + pane.dataset.settingsPane + '"]')?.click();
          // Settings shows one section at a time from its own list (app-settings.js: each list button carries its fieldset as ccSet)
          setTimeout(() => { ([...document.querySelectorAll('dialog[data-app-settings] .shell-sec-nav button')].find((x) => x.ccSet === f) || null)?.click(); f?.scrollIntoView({ block: 'start' }); }, 60);
        }, 150);
        return;
      }
      if (m.dataset.wsAddonHost) { try { await A.addonRun?.(m.dataset.wsAddonHost); } catch (err) { /* the adapter says what went wrong in its own status line */ } return; }
      if (m.dataset.wsAddonPal) { if (!showAddonPalette(m.dataset.wsAddonPal)) say(W('shell.ws.addons.nopanel.say', '{name} is on. It has no panel of its own.', { name: m.querySelector('.ws-file-label').textContent }), true); return; }
      const id = m.dataset.wsAddon, name = m.querySelector('.ws-file-label').textContent;
      if (m.hasAttribute('data-ws-addon-off')) {
        try { await AD.loader.setEnabled(id, true); } catch (err) { /* said below */ }
        const a = AD.list().find((x) => x.id === id);
        if (a?.state !== 'active') { say(W('shell.ws.addons.failed', '{name} could not be switched on. See Settings, Add-ons.', { name }), true); return; }
        await new Promise((res) => setTimeout(res, 150));
      }
      const first = addonPalsOf(id)[0];
      if (first ? showAddonPalette(first.full) : showAddonPanel(id)) return;
      say(W('shell.ws.addons.nopanel.say', '{name} is on. It has no panel of its own.', { name }));
    });
    const away = (e) => { if (!box.contains(e.target) && !b.contains(e.target)) closeFileMenu(); };
    d.addEventListener('pointerdown', away, true);
    fmenu = { box, btn: b, d, away }; b.setAttribute('aria-expanded', 'true'); list[0]?.focus();
  }
  function closeRibbonMenu() { if (!rmenu) return; rmenu.ul.remove(); rmenu.btn.setAttribute('aria-expanded', 'false'); rmenu.d.removeEventListener('pointerdown', rmenu.away, true); rmenu = null; }
  function ribbonMenu(b) {
    const again = rmenu?.btn === b; closeRibbonMenu(); if (again) return;
    const R = P.ribbon, d = b.ownerDocument, torn = rpop.isOpen();
    const items = torn ? [[T('shell.ws.tear.back'), 'bi-box-arrow-in-down-left', () => dockRibbon()]]
      : [R.o.tearOff ? [T('shell.ws.tear'), 'bi-window-plus', () => tearOff()] : null,
        R.o.collapse ? (collapsed ? [T('shell.ws.ribbon.pin'), 'bi-pin-angle', () => setCollapsed(false)] : [T('shell.ws.ribbon.collapse'), 'bi-arrows-collapse', () => setCollapsed(true)]) : null].filter(Boolean);
    const ul = d.createElement('ul'); ul.className = 'shell-panel-menu'; ul.setAttribute('role', 'menu'); ul.setAttribute('aria-label', T('shell.ws.ribbon.menu'));
    for (const [label, ic, run] of items) {
      const li = d.createElement('li'); li.setAttribute('role', 'none');
      const m = d.createElement('button'); m.type = 'button'; m.setAttribute('role', 'menuitem'); m.tabIndex = -1;
      m.append(blockIcon({ bi: ic, block: 'ribbonmenu' }), ' ' + label);
      m.addEventListener('click', (e) => { e.stopPropagation(); closeRibbonMenu(); run(); });   // a click: the window may open (a pop-up needs one)
      li.append(m); ul.append(li);
    }
    d.body.append(ul);
    const rb = b.getBoundingClientRect(), mr = ul.getBoundingClientRect(), vw = d.defaultView.innerWidth;
    ul.style.left = Math.max(4, Math.min(rb.right - mr.width, vw - mr.width - 4)) + 'px'; ul.style.top = (rb.bottom + 2) + 'px';
    const list = [...ul.querySelectorAll('[role="menuitem"]')];
    ul.addEventListener('keydown', (e) => {
      const k = list.indexOf(d.activeElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); list[(k + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length].focus(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeRibbonMenu(); b.focus(); }
    });
    const away = (e) => { if (!ul.contains(e.target) && !b.contains(e.target)) closeRibbonMenu(); };
    d.addEventListener('pointerdown', away, true);
    rmenu = { ul, btn: b, d, away }; b.setAttribute('aria-expanded', 'true'); list[0]?.focus();
  }
  /** The ribbon in its own window (UI.2: the same window service as every other unit, app-workspace-popout.js). The tab row and the
   *  ribbon move into it (their nodes, so handlers and state go along); stylesheets, theme and interface size are copied and kept in step;
   *  keys reach the app. */
  const ribbonNodes = [];
  let ribbonWin = null;   // made on first use: `listeners` is declared further down
  const rpop = { isOpen: () => !!ribbonWin?.isOpen(), back: () => ribbonWin?.back(), get box() { return ribbonWin?.box; } };
  const makeRibbonWin = () => popout({ name: 'ribbon-' + A.app, nodes: ribbonNodes, cls: 'ws-ribbon-window', boxCls: 'ws-ribbon-box', skipKeys: '.ws-ribbon-tabs [role="tab"]', listeners,
    title: () => T('shell.ws.tear.title', { app: appName }),
    size: () => ({ w: Math.min(screen.availWidth || 1400, 1400), h: Math.round(13.5 * parseFloat(getComputedStyle(document.documentElement).fontSize)) }),
    onChange: (open) => {
      const R = P.ribbon;
      closeRibbonMenu();
      if (open) { renderRibbonTabs(); resized(); say(T('shell.ws.tear.done')); return; }
      if (R) renderRibbonTabs();
      resized();
    } });
  function ribbonMake() { const R = P.ribbon; ribbonNodes.splice(0, ribbonNodes.length, R.tabs, R.ribbon); if (!ribbonWin) ribbonWin = makeRibbonWin(); return ribbonWin; }
  function tearOff() {
    closeRibbonMenu();
    if (!ribbonMake().open()) { say(T('shell.ws.tear.blocked'), true); return false; }
    return true;
  }
  function dockRibbon() { rpop.back(); }

  // ---- options bar ----
  function mountOptions(o) {
    const bar = el('div', { className: 'ws-options ws-block', 'data-ws-blk': 'options' }, el('strong', {}), el('span', { 'data-ws-options-text': '' }),
      el('div', { className: 'ws-tool-options', 'data-ws-tool-options': '' }), (o.commands || []).map((id) => tool(id, 'options', true)));
    if (A.optionsExtra) move(A.optionsExtra(ctx), bar);
    region(o.place).append(bar);
    P.options = { el: bar };
  }
  let optsRow = null, optsHome = null, optsBlock = null;
  /** The running tool's options row shows in the options bar or the info box's tool slot while the tool runs; it goes home after. */
  function toolOptions(back = false) {
    const block = P.options || P.toolwheel ? 'options' : P.infobox?.tool ? 'infobox' : null;
    const want = !back && cur && block && A.toolOptions ? A.toolOptions(block) : null;
    if (optsRow && (optsRow !== want || optsBlock !== block)) { optsHome.after(optsRow); optsHome.remove(); optsRow = null; optsHome = null; }
    if (want && !optsRow) {
      optsHome = document.createComment('workspace: tool options home'); want.before(optsHome);   // i18n-ignore: a comment node
      (block === 'options' ? (P.options?.el || P.toolwheel.hint).querySelector('[data-ws-tool-options]') : P.infobox.tool.querySelector('.tbx-ig-body')).prepend(want);
      optsRow = want; optsBlock = block;
    }
    P.options?.el.classList.toggle('ws-has-tool-options', !!optsRow && block === 'options');
  }

  // ---- the app's own toolbar ----
  function mountToolbar(o) {
    const tb = A.toolbar(); if (!tb) return;
    // Never the same tools twice (owner 2026-11-11, "smaller toolbars is better"): an app whose toolbox column carries every tool of its toolbar
    // says so (adapter.toolbarIn: ['toolbox']), and in a layout that has that block the toolbar steps aside as if the layout had left it out.
    // The mark on the toolbar (data-ws-in) lets the app's adapter list in that block the tools the toolbar kept under its More menus.
    const dup = o.place === 'none' ? null : (A.toolbarIn || []).find((b) => cur.blocks.has(b) && cur.blocks.get(b).place !== 'none') || null;
    if (o.place === 'none' || dup) { tb.classList.add('ws-hide'); if (dup) tb.dataset.wsIn = dup; P.toolbar = { el: tb, hidden: true }; return; }
    move(tb, region(o.place)); tb.classList.add('ws-toolbar-strip');
    P.toolbar = { el: tb };
  }

  // ---- info box ----
  function mountInfobox(o) {
    const box = el('div', { className: 'tbx-info ws-block', 'data-ws-blk': 'infobox', role: 'toolbar', 'aria-label': T('shell.ws.info') });
    const parts = {};
    for (const s of o.slots) {
      const sec = el('section', { className: 'tbx-ig' + (s === 'tool' ? ' tbx-ig-tool' : ''), 'data-tbx-ig': s },
        el('div', { className: 'tbx-ig-title' }, s === 'tool' ? '' : A.slots[s].label), el('div', { className: 'tbx-ig-body' }));
      box.append(sec); parts[s] = sec;
      if (s !== 'tool') for (const n of A.slots[s].nodes(ctx)) move(n, sec.querySelector('.tbx-ig-body'));
    }
    region(o.place).append(box);
    const selNote = el('span', { className: 'tbx-sel' });
    const props = A.showProperties ? el('button', { type: 'button', className: 'ws-props-btn', 'data-ws-props': '' }, blockIcon({ bi: 'bi-card-list', block: 'infobox' }), el('span', {}, T('shell.ws.props'))) : null;
    P.infobox = { el: box, tool: parts.tool || null, selNote, props };
  }
  function refreshInfobox(s) {
    const I = P.infobox; if (!I?.tool) return;
    const running = s.tool && s.tool !== 'select';
    I.tool.querySelector('.tbx-ig-title').textContent = running ? s.toolLabel || T('shell.ws.ig.tool') : T('shell.ws.ig.selection');
    const body = I.tool.querySelector('.tbx-ig-body');
    if (!running) {
      const n = s.selection?.length || 0;
      I.selNote.textContent = !s.document ? T('shell.ws.sel.nodoc') : n ? T('shell.ws.sel.n', { n }) : T('shell.ws.sel.none');
      if (I.selNote.parentNode !== body) body.append(I.selNote);
      if (I.props) { if (I.props.parentNode !== body) body.append(I.props); I.props.hidden = !n; }
      fields.render(body, s, I.selNote);   // the picked element's main fields, before the note (WS.20)
    } else { I.selNote.remove(); I.props?.remove(); fields.clear(); }
  }

  // ---- toolbox ----
  let tbPop = null, trPop = null, sbPop = null;
  function mountToolbox(o) {
    const list = el('div', { className: 'tbx-groups' });
    const head = el('div', { className: 'tbx-head' }, el('span', {}, T('shell.ws.tbx')));
    const box = el('nav', { className: 'tbx-toolbox ws-block', 'data-ws-blk': 'toolbox', 'aria-label': T('shell.ws.tbx') }, head, list);
    // the "…" menu always has Collapse all / Expand all (groups fold as <details>); Move to a window is there when the toolbox can leave
    const foldAll = (open) => { for (const d of list.querySelectorAll('details.tbx-group')) d.open = open; };
    const folds = o.collapse ? [[T('shell.ws.tbx.collapse'), 'bi-chevron-double-up', () => foldAll(false)], [T('shell.ws.tbx.expand'), 'bi-chevron-double-down', () => foldAll(true)]] : [];
    if (o.tearOff || folds.length) head.append(menuButton({ t: T, label: T('shell.ws.toolbox.menu'), backLabel: T('shell.ws.toolbox.back'), isOpen: () => !!tbPop?.isOpen(), extra: folds, noTear: !o.tearOff,
      open: () => { if (!tbOpen()) say(T('shell.ws.tear.blocked'), true); }, back: () => tbPop?.back() }));
    region(o.place).append(box);
    P.toolbox = { el: box, list, o };
    renderToolbox();
  }
  function tbMake() {
    const reg = regions.get(cur.blocks.get('toolbox').place);
    if (!tbPop) tbPop = popout({ name: 'toolbox-' + A.app, nodes: [P.toolbox.el], cls: 'tbx-popout', listeners,
      title: () => T('shell.ws.toolbox.window', { app: appName }), size: () => ({ w: 300, h: Math.min(screen.availHeight || 900, 900) }),
      onChange: (open) => { reg?.classList.toggle('ws-out', open); measure(); soon(); } });
    return tbPop;
  }
  function tbOpen() { return tbMake().open(); }
  // Auto-focus panel (Settings › Global): the groups close each other, and an app can link a group to a section of another panel (window.ccAutoFocus.get('tbx-<app>'))
  let tbxAfCtl = null;
  function tbxAf() {
    const X = P.toolbox;
    if (!tbxAfCtl && X && X.o.collapse && window.ccAutoFocus) tbxAfCtl = window.ccAutoFocus.register({ id: 'tbx-' + A.app, panel: X.list, mode: 'details', unit: 'details.tbx-group', idAttr: 'data-tbx-group' });
    return tbxAfCtl;
  }
  window.addEventListener('load', () => tbxAf()?.refresh());
  /** Drawn on mount and again whenever toolbox()'s groups, names or built tools change (an app whose groups follow its own workspace,
   *  a group an add-on adds), as the ribbon redraws on its tab signature; folded groups stay folded and the focused tool keeps the focus. */
  function renderToolbox() {
    const X = P.toolbox; if (!X) return;
    // a group may carry `more`: tools that sit behind a More button of the group, as a named list beside the column (an app whose toolbar
    // stepped aside for the toolbox lists its More menus' tools there, so every tool is still one click and a pick away: 0.10)
    const groups = toolboxData('toolbox').filter((g) => !g.away).map((g) => { const t = g.tools.filter((id) => built(id, 'toolbox')), n = Number.isInteger(g.visible) ? g.visible : t.length;   // 0.11 UI.6: a group's visible count (v2 files only)
      return { ...g, tools: t.slice(0, n), more: [...t.slice(n), ...(g.more || []).filter((id) => built(id, 'toolbox'))] }; });
    const sig = JSON.stringify([groups.map((g) => [g.id, g.label, g.tools, g.more]), X.o.mine ? mine.sig() : null]);
    if (sig === X.sig) return;
    X.sig = sig;
    const shut = new Set([...X.list.querySelectorAll('details.tbx-group:not([open])')].map((d) => d.dataset.tbxGroup));
    const focused = X.list.contains(X.list.ownerDocument.activeElement) ? X.list.ownerDocument.activeElement.dataset?.tbxTool : null;
    X.list.replaceChildren(...groups.map((g) => {
      const mk = (id) => {
        const t = A.tool(id, 'toolbox');
        const ic = blockIcon({ id, label: t.label, bi: typeof t.icon === 'string' ? t.icon : '', own: typeof t.icon === 'string' ? null : t.icon, block: 'toolbox' });
        return el('button', { type: 'button', className: 'tbx-tool', 'data-tbx-tool': id, 'aria-pressed': 'false', title: t.label, draggable: X.o.mine ? 'true' : null }, ic, el('span', {}, t.label));
      };
      const tools = g.tools.map(mk);
      if (!tools.length && !g.more.length) return null;
      const moreTitle = T('shell.ws.tbx.more.title', { group: g.label });
      const more = g.more.length ? el('details', { className: 'tr-more tbx-more', 'data-tbx-more': g.id },
        el('summary', { className: 'tbx-tool', 'aria-label': moreTitle, title: moreTitle }, blockIcon({ bi: 'bi-three-dots', block: 'toolbox' }), el('span', {}, T('shell.ws.tbx.more'))),
        el('div', { className: 'tr-more-list', role: 'group', 'aria-label': moreTitle }, g.more.map(mk))) : null;
      const body = el('div', { className: 'tbx-tools' }, tools, more);
      return X.o.collapse ? el('details', { className: 'tbx-group', open: !shut.has(g.id), 'data-tbx-group': g.id }, el('summary', {}, g.label), body)
        : el('section', { className: 'tbx-group', 'data-tbx-group': g.id }, el('div', { className: 'tbx-group-title' }, g.label), body);
    }).filter(Boolean));
    if (X.o.mine) X.list.prepend(mine.group(X.o, shut));
    D?.decorate('toolbox-list', X.list);
    if (focused) X.list.querySelector('[data-tbx-tool="' + CSS.escape(focused) + '"]')?.focus();
    tbxAf()?.refresh();
  }
  function refreshToolbox(s) {
    const X = P.toolbox; if (!X) return;
    for (const b of all('[data-tbx-tool]')) {
      const id = b.dataset.tbxTool, a = can(id, 'toolbox');
      b.setAttribute('aria-pressed', A.pressed && A.pressed(id, 'toolbox') ? 'true' : 'false');
      b.setAttribute('aria-disabled', a.enabled ? 'false' : 'true');
      { const d = declared(id, 'toolbox'); b.hidden = !!d && !d.visible; }
      b.title = A.tool(id, 'toolbox').label + (a.enabled ? '' : ' — ' + a.reason);
    }
    if (X.o.mine) mine.refresh(X.list);
  }

  /** The title bar's quick buttons: the layout's list, with Home first for an app that has a home page of its own (it offers the `home` action: SuperCad Studio's welcome page), so the way back to it is always in the bar. */
  const quickIds = (o) => { const q = o.quick || []; return (A.actions || []).includes('home') && !q.includes('home') ? ['home', ...q] : q; };

  // ---- tool rows (Duncan, 0.9 DU.1): the toolbox's groups as two rows; each group shows its first tools, the rest sit under ▾ ----
  function mountToolrows(o) {
    const rows = el('div', { className: 'tr-rows' });
    const box = el('nav', { className: 'tr-toolrows ws-block', 'data-ws-blk': 'toolrows', 'aria-label': T('shell.ws.toolrows') }, rows);
    // 0.16 (owner 2026-12-20: every command on every PRO-cad layout): a layout with no ribbon has no File tab, so `file: true` adds a File button at the left of the
    // rows; it opens fileMenu(), the one File menu (the layout's own file list, if any, then every built file.* command of the app's registry)
    if (o.file) { box.classList.add('tr-has-file'); box.prepend(el('div', { className: 'tr-file' }, btn(T('shell.ws.file'), { className: 'tr-file-btn', 'data-ws-file': '', 'aria-haspopup': 'menu', 'aria-expanded': 'false' }))); }
    if (o.tearOff) box.append(menuButton({ t: T, label: T('shell.ws.toolrows.menu'), backLabel: T('shell.ws.toolrows.back'), isOpen: () => !!trPop?.isOpen(),
      open: () => { if (!trOpen()) say(T('shell.ws.tear.blocked'), true); }, back: () => trPop?.back() }));
    region(o.place).append(box);
    P.toolrows = { el: box, rows, o };
    renderToolrows();
  }
  function trMake() {
    if (!trPop) trPop = popout({ name: 'toolrows-' + A.app, nodes: [P.toolrows.el], cls: 'tr-popout', listeners,
      title: () => T('shell.ws.toolrows.window', { app: appName }), size: () => ({ w: Math.min(screen.availWidth || 1200, 1100), h: 190 }),
      onChange: () => { measure(); soon(); } });
    return trPop;
  }
  function trOpen() { return trMake().open(); }
  function renderToolrows() {
    const X = P.toolrows; if (!X) return;
    // BK.32 (additive): an adapter may say how many of a group's tools are in the row (`visible`, e.g. a person's own arrangement, app-toolrows-arrange.js)
    // and which row the group is in (`row` 1 | 2); a group without them is laid out as before (the layout's `visible` and `split`).
    const groups = toolboxData('toolrows').filter((g) => !g.away).map((g) => ({ ...g, tools: g.tools.filter((id) => built(id, 'toolrows')),
      ...(Number.isInteger(g.visible) ? { visible: g.tools.slice(0, g.visible).filter((id) => built(id, 'toolrows')).length } : {}) })).filter((g) => g.tools.length);
    const sig = JSON.stringify(groups.map((g) => [g.id, g.label, g.tools, g.visible ?? null, g.row ?? null]));
    if (sig === X.sig) return;
    X.sig = sig;
    const split = X.o.split || Math.ceil(groups.length / 2), visible = X.o.visible || 7;
    // icons: "set" (Duncan) = the CadCraft icon set (app-workspace-icons.js: layered vectors, Full colour or Outline in the person's colour, Settings ›
    // Icons); a tool it has no drawing for gets Bootstrap Icons, then the app's own. Settings' "Each app's own drawings" keeps the app's for all.
    const mk = (id, compact) => {
      const b = tool(id, 'toolrows', compact);
      if (X.o.icons !== 'set' || iconStyle() === 'app' || !b.firstChild) return b;
      const label = A.tool(id, 'toolrows').label, key = iconKey(id, label), node = key ? iconNode(key) : null;
      if (node) b.firstChild.replaceWith(node);
      else { const c = iconFor(id, label); if (c) b.firstChild.replaceWith(el('i', { className: 'bi ' + c + ' ws-icon-bi ws-set', 'aria-hidden': 'true' })); }
      return b;
    };
    const grp = (g) => {
      // FX.750: with the adapter's `rowsMore`, a group's own More list (the tools its toolbar menu holds) follows under the same arrow, so the rows lose no command
      const n = Number.isInteger(g.visible) ? g.visible : visible, shown = g.tools.slice(0, n), more = [...g.tools.slice(n), ...(A.rowsMore ? (g.more || []).filter((id) => !g.tools.includes(id) && built(id, 'toolrows')) : [])];
      return el('div', { className: 'tr-group', role: 'group', 'data-tr-group': g.id, 'aria-label': g.label },
        shown.map((id) => mk(id)),
        more.length ? el('details', { className: 'tr-more' }, el('summary', { 'aria-label': T('shell.ws.toolrows.more', { group: g.label }), title: g.label }, '▾'), el('div', { className: 'tr-more-list' }, more.map((id) => mk(id, true)))) : null);
    };
    closeMore(null);
    const byRow = groups.some((g) => g.row === 1 || g.row === 2);
    X.rows.replaceChildren(el('div', { className: 'tr-row', 'data-tr-row': '1' }, (byRow ? groups.filter((g) => g.row !== 2) : groups.slice(0, split)).map(grp)),
      el('div', { className: 'tr-row', 'data-tr-row': '2' }, (byRow ? groups.filter((g) => g.row === 2) : groups.slice(split)).map(grp)));
    D?.decorate('toolrows-rows', X.rows);
    requestAnimationFrame(fitToolrows);
  }
  /** Settings › Toolbar rows in a layout's tool rows (lab; app-workspace.css): Wrap, 2 rows and 1 row are CSS alone; Automatic folds to one row when wrapping would take three lines or more. */
  function fitToolrows() {
    const rows = P.toolrows?.rows; if (!rows) return;
    delete rows.dataset.trOne;
    if (!document.body.classList.contains('shell-lab') || document.body.dataset.shellTbRowsPref !== 'auto') return;
    const lines = new Set([...rows.querySelectorAll('.tr-group')].filter((g) => g.getClientRects().length).map((g) => Math.round(g.getBoundingClientRect().top / 8)));
    if (lines.size >= 3) rows.dataset.trOne = '';
  }
  window.addEventListener('cc-tb-rows', () => { fitToolrows(); if (cur) refold(); measure(); soon(); });
  window.addEventListener('resize', () => requestAnimationFrame(fitToolrows));

  // the ▾ menu floats over the drawing (position: fixed at the ▾): the rows scroll sideways, so an absolute menu would be clipped to a scroll bar
  const closeMore = (except) => { for (const d of document.querySelectorAll('details.tr-more[open]')) if (d !== except) d.removeAttribute('open'); for (const w of [trPop?.box?.ownerDocument]) if (w && w !== document) for (const d of w.querySelectorAll('details.tr-more[open]')) if (d !== except) d.removeAttribute('open'); };
  // Settings › Icons changed: the tool rows are drawn again in the new style
  window.addEventListener('cc-icons', () => { applyIcons(); if (cur && P.toolrows) { P.toolrows.sig = null; renderToolrows(); refreshTools(); } });
  function wireMore() { listen('toggle', (e) => {
    const d = e.target; if (!d.matches?.('details.tr-more') || !d.open) return;
    closeMore(d);
    const list = d.querySelector('.tr-more-list'), r = d.getBoundingClientRect(), win = d.ownerDocument.defaultView;
    if (d.classList.contains('tbx-more')) {   // a toolbox group's More list opens beside the column, as tall as the window allows
      list.style.maxHeight = Math.max(160, win.innerHeight - 16) + 'px';
      const c = (d.closest('.tbx-toolbox') || d).getBoundingClientRect();   // the whole column, its scroll bar included
      const h = Math.min(list.scrollHeight, win.innerHeight - 16), onRight = c.right + list.offsetWidth + 6 <= win.innerWidth;
      list.style.top = Math.round(Math.max(8, Math.min(r.top, win.innerHeight - h - 8))) + 'px';
      list.style.left = Math.round(onRight ? c.right + 2 : Math.max(4, c.left - list.offsetWidth - 2)) + 'px';
      return;
    }
    list.style.top = Math.round(r.bottom) + 'px';
    list.style.left = Math.round(Math.max(4, Math.min(r.left, win.innerWidth - list.offsetWidth - 4))) + 'px';
    list.style.maxHeight = Math.max(120, win.innerHeight - r.bottom - 8) + 'px';
  }, true); }
  document.addEventListener('pointerdown', (e) => { if (cur && !e.target.closest?.('details.tr-more')) closeMore(null); }, true);
  window.addEventListener('resize', () => closeMore(null));

  // ---- Vector (0.9 VEC.1): the menu bar and the left tool palettes (app-workspace-vector.js) ----
  // 0.10 UI.17: the app's mark and name show once in a layout's chrome (pattern 11). A layout with a title bar block carries both there;
  // the menu bar then leaves its own out, whichever of the two blocks is mounted first.
  const dropMenubarDuplicates = () => { P.menubar?.el.querySelectorAll(':scope > .ws-brand').forEach((n) => n.remove()); };
  function mountMenubar(o) {
    P.menubar = vmenu.mount(o, region(o.place));
    if (P.titlebar) { placeMenubar(); return; }
    const brand = brandEl(); P.menubar.el.prepend(brand); bootTo(brand);
  }
  function mountToolpalette(o) { P.toolpalette = vpal.mount(o, region(o.place)); }
  window.addEventListener('cc-vector-palette', (e) => { if (cur && P.palettes) { if (P.palettes.rail) showRail(e.detail); else showLower(e.detail); } });   // Window menu › a palette

  // ---- palettes ----
  function mountPalettes(o) {
    const host = region(o.place);
    if (!host) return;
    const pal = A.palettes || {};
    // a palette's label may depend on the panel it is in (label(place)): the host panel's own content is "Model" on the left, the right panel's tabs elsewhere
    const named = (x) => (typeof x === 'function' ? x(o.place) : x);
    // an adapter's plain "panel" label names its LEFT panel's content (the ribbon layout's place); in the right panel it is "More panels"
    const panelLabel = () => (typeof pal.panel?.label === 'function' ? pal.panel.label(o.place) : o.place === 'right-panel' ? T('shell.ws.panel.right') : pal.panel?.label);
    const label = (n) => (n === 'panel' ? panelLabel() || T('shell.ws.panel') : named(pal[n]?.label) || n);
    const dom = (n) => (n === 'panel' ? 'model' : n);   // the host panel's own content keeps the DOM name it had in BimCraft (tests, styles)
    if (labDock() && !o.rail && Array.isArray(o.stacks) && o.stacks.length) { mountStacks(o, host, pal, label, dom); return; }   // 0.11 UI.6 (lab): two true stacks
    o = { ...o, ...stacksToPalettes(o) };   // v2: two stacks fill the panel's upper palette and its tabs
    let upper = null;
    if (o.upper) {
      const p = pal[o.upper];
      upper = el('section', { className: 'ws-properties ws-palette', 'data-ws-palette': o.upper, 'aria-label': label(o.upper) },
        el('header', { className: 'ws-palette-heading' }, p.title || el('span', {}, label(o.upper)), ...(p.actions || [])),
        el('div', { className: 'ws-palette-scroll', ['data-ws-' + (o.upper === 'properties' ? 'properties' : dom(o.upper)) + '-scroll']: '' }), p.foot || null);
    }
    const lower = o.lower || [];
    const slots = {};
    const tabs = el('div', { className: 'ws-lower-tabs', role: 'tablist', 'aria-label': T('shell.ws.lower') },
      lower.map((n, i) => btn(label(n), { role: 'tab', 'data-ws-lower': dom(n), 'aria-selected': String(i === 0), tabindex: i === 0 ? 0 : -1 })));
    const hints = {};
    for (const [i, n] of lower.entries()) {
      slots[n] = el('div', { className: 'ws-palette-scroll' + (n === 'panel' ? ' ws-model-slot' : ''), ['data-ws-' + dom(n) + '-scroll']: '', hidden: i > 0 });
      if (pal[n]?.hint) hints[n] = el('p', { className: 'ws-browser-hint', hidden: i > 0 }, pal[n].hint);
    }
    const lowerEl = lower.length ? el('section', { className: 'ws-browser ws-palette', 'aria-label': T('shell.ws.lower') }, el('header', { className: 'ws-palette-heading' }, tabs),
      ...lower.flatMap((n) => [hints[n] || null, slots[n]])) : null;
    const split = upper && lowerEl ? el('div', { className: 'ws-hsplit', role: 'separator', tabindex: 0, 'aria-orientation': 'horizontal', 'aria-label': T('shell.ws.split.h'), 'aria-valuemin': 25, 'aria-valuemax': 75, 'aria-valuenow': 50 }) : null;
    const palettes = el('div', { className: 'ws-palettes' + (upper && lowerEl ? '' : ' ws-one') }, upper, split, lowerEl);
    // the panel's own content goes to its palette tab (or stays hidden until the layout ends)
    const kids = [...host.children].filter((k) => !k.classList.contains('shell-grip') && !k.classList.contains('shell-float-size') && !k.classList.contains('ws-addon'));   // an add-on's own block in this panel stays beside the palettes (VX.3), never goes to "More panels"
    if (slots.panel) for (const k of kids) move(k, slots.panel); else for (const k of kids) k.classList.add('ws-hide');
    host.append(palettes); host.classList.add('ws-panel-host');
    if (upper) move(pal[o.upper].body(), upper.querySelector('.ws-palette-scroll'));
    // Duncan's icon rail: one palette at a time, chosen from a column of icons on the panel's left (the heading tabs and the split step aside)
    let rail = null;
    if (o.rail) {
      const names = [o.upper, ...lower].filter(Boolean), ICON = { properties: 'bi-sliders', browser: 'bi-list-nested', panel: 'bi-layers' };
      rail = el('div', { className: 'ws-rail', role: 'tablist', 'aria-orientation': 'vertical', 'aria-label': T('shell.ws.rail') },
        names.map((n, i) => el('button', { type: 'button', className: 'ws-rail-btn', role: 'tab', 'data-ws-rail': n, 'aria-selected': String(i === 0), title: label(n), 'aria-label': label(n) }, blockIcon({ bi: ICON[n] || 'bi-square', block: 'rail' }))));
      palettes.classList.add('ws-railed'); palettes.prepend(rail);
    }
    P.palettes = { el: palettes, host, slots, lower, tabs, hints, kids, upper, upperName: o.upper || null, rail, label, dom, name: A.panelNames?.stack || [o.upper ? label(o.upper) : null, lower[0] ? label(lower[0]) : null].filter(Boolean).join(' · ') };
    showLower(lower[0]);
    if (rail) showRail(rail.querySelector('[data-ws-rail]').dataset.wsRail);
    if (split) {
      let height = 50;
      const resize = (v) => { height = Math.max(25, Math.min(75, v)); palettes.style.setProperty('--ws-props', height + '%'); split.setAttribute('aria-valuenow', Math.round(height)); };
      split.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; e.preventDefault(); split.setPointerCapture(e.pointerId); split.dataset.dragging = 'true'; });
      split.addEventListener('pointermove', (e) => { if (split.hasPointerCapture(e.pointerId)) { const r = palettes.getBoundingClientRect(); resize((e.clientY - r.top) / r.height * 100); } });
      split.addEventListener('pointerup', (e) => { if (split.hasPointerCapture(e.pointerId)) split.releasePointerCapture(e.pointerId); delete split.dataset.dragging; });
      split.addEventListener('keydown', (e) => { if (['ArrowUp', 'ArrowDown'].includes(e.key)) { e.preventDefault(); resize(height + (e.key === 'ArrowDown' ? 5 : -5)); } });
    }
    for (const [type, fn, capture] of listeners) palettes.addEventListener(type, (e) => { if (palettes.ownerDocument !== document) fn(e); }, capture);   // a panels window: events stay there
    if (!rail) palWindows(P.palettes);
  }
  /** 0.11 UI.6 (lab): palettes.stacks drawn as true stacks: each stack its own tabs, one over the other (a split between), or the second in the other panel
   *  (place2). Every palette is a tab of its stack (data-ws-lower), so the Window menu, the tab clicks and refreshPalettes work as before. */
  function mountStacks(o, host, pal, label, dom) {
    const other = o.place2 && o.stacks.length === 2 ? region(o.place2) : null;
    const awayOn = !!other && other !== host && !!other.getClientRects().length;
    const slots = {}, hints = {}, stackOf = {};
    const lower = o.stacks.flat();
    const secs = o.stacks.map((names, i) => {
      const tabs = el('div', { className: 'ws-lower-tabs', role: 'tablist', 'aria-label': T('shell.ws.lower') },
        names.map((n, j) => btn(label(n), { role: 'tab', 'data-ws-lower': dom(n), 'aria-selected': String(j === 0), tabindex: j === 0 ? 0 : -1 })));
      for (const [j, n] of names.entries()) {
        stackOf[n] = i;
        slots[n] = el('div', { className: 'ws-palette-scroll' + (n === 'panel' ? ' ws-model-slot' : ''), ['data-ws-' + dom(n) + '-scroll']: '', hidden: j > 0 });
        if (pal[n]?.hint) hints[n] = el('p', { className: 'ws-browser-hint', hidden: j > 0 }, pal[n].hint);
      }
      return el('section', { className: 'ws-browser ws-palette ws-stack', 'data-ws-stack': String(i), 'aria-label': names.map(label).join(', ') }, el('header', { className: 'ws-palette-heading' }, tabs),
        ...names.flatMap((n) => [hints[n] || null, slots[n]]));
    });
    const here = awayOn ? secs.slice(0, 1) : secs;
    const palettes = el('div', { className: 'ws-palettes ws-stacks' + (here.length === 2 ? '' : ' ws-one') }, here[0]);
    if (here[1]) stackSplit(palettes, here[1]);
    const away = awayOn ? el('div', { className: 'ws-palettes ws-one ws-stack-away', 'data-ws-stack-away': o.place2 }, secs[1]) : null;
    const kids = [...host.children].filter((k) => !k.classList.contains('shell-grip') && !k.classList.contains('shell-float-size') && !k.classList.contains('ws-addon'));   // an add-on's own block in this panel stays beside the palettes (VX.3), never goes to "More panels"
    if (slots.panel) for (const k of kids) move(k, slots.panel); else for (const k of kids) k.classList.add('ws-hide');
    host.append(palettes); host.classList.add('ws-panel-host');
    if (away) { const g = other.querySelector(':scope > .shell-grip'); if (g) g.after(away); else other.prepend(away); }
    P.palettes = { el: palettes, away, host, slots, lower, tabs: palettes, hints, kids, upper: null, upperName: null, rail: null, label, dom, stackOf, secs, stackNames: o.stacks,
      name: o.stacks.map((s) => label(s[0])).join(' · ') };
    for (const s of o.stacks) showLower(s[0]);
    for (const n of [palettes, away].filter(Boolean)) for (const [type, fn, capture] of listeners) n.addEventListener(type, (e) => { if (n.ownerDocument !== document) fn(e); }, capture);
    palWindows(P.palettes);
  }
  /** The second stack under the first, with the split between them (resizable by pointer and arrow keys). */
  function stackSplit(palettes, sec) {
    const split = el('div', { className: 'ws-hsplit', role: 'separator', tabindex: 0, 'aria-orientation': 'horizontal', 'aria-label': T('shell.ws.split.h'), 'aria-valuemin': 25, 'aria-valuemax': 75, 'aria-valuenow': 50 });
    palettes.classList.remove('ws-one'); palettes.append(split, sec);
    let height = 50;
    const resize = (v) => { height = Math.max(25, Math.min(75, v)); palettes.style.setProperty('--ws-props', height + '%'); split.setAttribute('aria-valuenow', Math.round(height)); };
    split.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; e.preventDefault(); split.setPointerCapture(e.pointerId); split.dataset.dragging = 'true'; });
    split.addEventListener('pointermove', (e) => { if (split.hasPointerCapture(e.pointerId)) { const r = palettes.getBoundingClientRect(); resize((e.clientY - r.top) / r.height * 100); } });
    split.addEventListener('pointerup', (e) => { if (split.hasPointerCapture(e.pointerId)) split.releasePointerCapture(e.pointerId); delete split.dataset.dragging; });
    split.addEventListener('keydown', (e) => { if (['ArrowUp', 'ArrowDown'].includes(e.key)) { e.preventDefault(); resize(height + (e.key === 'ArrowDown' ? 5 : -5)); } });
  }
  /** After the layout's classes are on: a layout may hide the other panel (DetailCraft's right one), so its stack comes home under the first. */
  function stackHome() {
    const Q = P.palettes; if (!Q?.away || Q.away.getClientRects().length) return;
    const sec = Q.away.querySelector(':scope > .ws-stack'); Q.away.remove(); Q.away = null;
    if (sec) stackSplit(Q.el, sec);
  }
  function showLower(which) {
    const Q = P.palettes; if (!Q || !which) return;
    if (Q.stackOf) {   // true stacks: a tab picks within its own stack
      const n = Q.lower.find((x) => Q.dom(x) === which || x === which); if (!n) return;
      const i = Q.stackOf[n];
      for (const b of Q.secs[i].querySelectorAll('[data-ws-lower]')) { const on = b.dataset.wsLower === Q.dom(n); b.setAttribute('aria-selected', on ? 'true' : 'false'); b.tabIndex = on ? 0 : -1; }
      for (const x of Q.lower) if (Q.stackOf[x] === i && !Q.out?.has(x)) { Q.slots[x].hidden = x !== n; if (Q.hints[x]) Q.hints[x].hidden = x !== n; }   // UI.31: a palette in its own window stays shown there
      Q.shown = n; return;
    }
    const n = Q.lower.find((x) => Q.dom(x) === which || x === which) || Q.lower[0];
    for (const b of Q.tabs.querySelectorAll('[data-ws-lower]')) { const on = b.dataset.wsLower === Q.dom(n); b.setAttribute('aria-selected', on ? 'true' : 'false'); b.tabIndex = on ? 0 : -1; }
    for (const x of Q.lower) if (!Q.out?.has(x)) { Q.slots[x].hidden = x !== n; if (Q.hints[x]) Q.hints[x].hidden = x !== n; }
    Q.shown = n;
  }
  /** 0.17 UI.31 (lab): every palette of the panel (Properties, Project Browser, the app's others) can go to a window of its own and back, the same pop-up service as the toolbox
   *  (UI.3 remembers where it was). Its content moves to the window; its tab (or, for the upper palette, its section) leaves the panel while it is out, and a stack or panel
   *  that has nothing left gives its room to the other. One window per palette, so Properties and Project Browser go to different monitors. */
  function palWindows(Q) {
    Q.out = new Set(); Q.wins = new Map();
    if (!labDock() || guest) return;
    const names = [...(Q.upperName ? [Q.upperName] : []), ...Q.lower];
    const tabOf = (n) => { for (const r of [Q.el, Q.away]) { const t = r?.querySelector('[data-ws-lower="' + Q.dom(n) + '"]'); if (t) return t; } return null; };
    const fit = () => {
      for (const c of [Q.el, Q.away].filter(Boolean)) {
        const secs = [...c.querySelectorAll(':scope > .ws-palette')];
        for (const s of secs) {
          const tabs = [...s.querySelectorAll('[data-ws-lower]')];
          const upper = Q.upperName && s === Q.upper;
          s.classList.toggle('ws-pal-empty', upper ? Q.out.has(Q.upperName) : tabs.length > 0 && tabs.every((t) => t.hidden));
        }
        c.classList.toggle('ws-pal-solo', secs.filter((s) => !s.classList.contains('ws-pal-empty')).length < 2);
      }
    };
    for (const n of names) {
      const slot = n === Q.upperName ? Q.upper.querySelector('.ws-palette-scroll') : Q.slots[n]; if (!slot) continue;
      if (n === Q.upperName) Q.upperSlot = slot;   // the section no longer holds it while it is in a window
      const nodes = [Q.hints[n], slot].filter(Boolean), nm = () => Q.label(n);
      const win = popout({ name: 'palette-' + A.app + '-' + Q.dom(n), nodes, cls: 'tbx-popout ws-palette-popout', listeners,
        title: () => T('shell.ws.panel.window', { app: appName, name: nm() }), size: () => ({ w: 380, h: Math.min(screen.availHeight || 900, 780) }),
        onChange: (open) => {
          if (open) Q.out.add(n); else Q.out.delete(n);
          const t = tabOf(n); if (t) t.hidden = open;
          slot.hidden = false; if (Q.hints[n]) Q.hints[n].hidden = false;
          if (!open) { if (t) showLower(Q.dom(n)); }
          else if (t) { const rest = [...t.parentElement.querySelectorAll('[data-ws-lower]')].find((x) => !x.hidden); if (rest) showLower(rest.dataset.wsLower); }
          fit(); Q.onOut?.(n, open);
        } });
      Q.wins.set(n, { isOpen: () => win.isOpen(), open: () => win.open(), back: () => win.back() });
    }
  }
  /** The icon rail: only the chosen palette shows (the upper one, or one of the lower ones); the others and the split are hidden by CSS. */
  function showRail(name) {
    const Q = P.palettes; if (!Q?.rail) return;
    for (const b of Q.rail.querySelectorAll('[data-ws-rail]')) { const on = b.dataset.wsRail === name; b.setAttribute('aria-selected', on ? 'true' : 'false'); b.tabIndex = on ? 0 : -1; }
    const isUpper = name === Q.upperName;
    Q.el.dataset.wsRailShows = isUpper ? 'upper' : 'lower';
    if (!isUpper) showLower(name);
  }
  function refreshPalettes() {
    const Q = P.palettes; if (!Q) return;
    if (Q.away) stackHome();   // the other panel may be hidden after the layout mounted
    for (const n of Q.lower) if (n !== 'panel') { const b = A.palettes[n].body(); if (b && b.parentNode !== Q.slots[n]) move(b, Q.slots[n]); }
    if (Q.upperName && Q.upperName !== 'panel') { const b = A.palettes[Q.upperName].body(), into = Q.upperSlot || Q.upper.querySelector('.ws-palette-scroll'); if (b && b.parentNode !== into) move(b, into); }   // a body that comes later (a browser filled once a file opens)
    // a section added to the host panel after the layout mounted (an add-on's panel, a tool's late section) joins the panel's own content
    for (const k of [...Q.host.children]) {
      // the shell's own handles stay (grip, float size, dock splits, resize separators); an add-on's section (.shell-addon-section) moves
      if (k === Q.el || Q.kids.includes(k) || /(^|\s)(shell-grip|shell-float-size|shell-dock-split|ws-)/.test(k.className) || k.getAttribute('role') === 'separator' || k.nodeName === 'TEMPLATE' || k.hasAttribute('data-ws-keep')) continue;   // data-ws-keep: the page's own marker in the panel (SuperCad Studio's "put the panels back" strip)
      Q.kids.push(k);
      if (Q.slots.panel) move(k, Q.slots.panel); else k.classList.add('ws-hide');
    }
    hollowShells(Q);
    const g = Q.host.querySelector('.shell-grip-name');   // the shell adds the grip; it may come after the layout mounts
    const name = panelTitle(Q);
    if (g && name) { if (!g.dataset.wsName) g.dataset.wsName = g.textContent; if (g.textContent !== name) g.textContent = name; }
    namePanels(Q.host);
  }
  /** 2026-12-06 (FX.844): a palette with nothing in it (its content was moved to another panel or window, or never came) is not drawn and keeps no height; the split
   *  beside it goes too. Looked at on every refresh, so it comes back the moment something is put in it. */
  const hollow = (n) => !n || (!n.textContent.trim() && !n.querySelector('input, select, textarea, button, canvas, img, svg, table, details, video, iframe, [data-props]:not(:empty)'));
  function hollowShells(Q) {
    if (Q.rail) return;
    const secs = Q.secs ? Q.secs.filter((x) => x.parentNode === Q.el) : [Q.upper, Q.el.querySelector(':scope > .ws-browser')].filter(Boolean);
    const bodies = (sec) => [...sec.querySelectorAll('.ws-palette-scroll')].filter((x) => !x.classList.contains('ws-model-slot'));
    const own = (sec) => !sec.querySelector('.ws-model-slot');   // the panel's own content tab is never judged empty
    let shown = 0;
    for (const sec of secs) { const empty = secs.length > 1 && own(sec) && bodies(sec).length > 0 && bodies(sec).every(hollow); sec.hidden = empty; if (!empty) shown++; }
    const split = Q.el.querySelector(':scope > .ws-hsplit');
    if (split) split.hidden = shown < 2;
    Q.el.classList.toggle('ws-one', shown < 2);
  }
  /** What the panel's caption says: the palettes drawn in it now (the first tab of each section), not the ones the layout names. */
  function panelTitle(Q) {
    if (A.panelNames?.stack) return A.panelNames.stack;
    if (Q.stackNames) { const names = Q.stackNames.map((st, i) => (Q.secs[i].parentNode === Q.el && !Q.secs[i].hidden ? label0(Q, st[0]) : null)).filter(Boolean); return names.join(' \u00b7 ') || Q.name; }
    const parts = [Q.upper && !Q.upper.hidden && Q.upperName ? Q.label(Q.upperName) : null, Q.lower[0] ? Q.label(Q.lower[0]) : null].filter(Boolean);
    return parts.join(' \u00b7 ') || Q.name;
  }
  const label0 = (Q, n) => Q.label(n);

  /** An app may say what its other panel is called once a layout took the palettes out of it (adapter.panelNames.rest = { el, name }). host null = every panel its own name again. */
  function namePanels(host) {
    const rest = A.panelNames?.rest, stack = A.panelNames?.stack, R = window.ccShellPanels;
    if (!A.panelNames || !R?.rename) return;
    for (const el of new Set([A.panels?.left, A.panels?.right, rest?.el].filter(Boolean))) R.rename(el, !host ? null : el === host ? stack || null : el === rest?.el ? rest.name : null);
  }

  // ---- view tabs ----
  let opened = [], active = null, token;
  function mountViewtabs(o) {
    const r = region(o.place);
    if (o.mode === 'all') { const t = el('div', { className: 'tbx-tabs ws-block', 'data-ws-blk': 'viewtabs', role: 'tablist', 'aria-label': T('shell.ws.views') }); r.append(t); P.viewtabs = { el: t, o }; }
    else {
      const t = el('div', { className: 'ws-drawing-tabs ws-block', 'data-ws-blk': 'viewtabs', role: 'tablist', 'aria-label': T('shell.ws.views') }); r.append(t);
      const empty = el('div', { className: 'ws-empty-view' }, el('p', {}, T('shell.ws.empty')), el('p', {}, T('shell.ws.empty.more')), A.views.empty ? A.views.empty(ctx) : null);
      stage.append(empty);
      P.viewtabs = { el: t, o, empty };
      opened = []; active = null; token = undefined;
    }
  }
  const views = () => (A.views ? A.views.list() : []);
  /** The view on screen: in 'open' mode the active tab (null = none open), in 'all' mode what the app says. */
  function openView() {
    if (!A.views) return null;
    const mode = cur?.blocks.get('viewtabs')?.mode;
    const id = mode === 'open' ? active : A.views.current();
    return views().find((v) => v.id === id) || null;
  }
  function goView(id) {
    const mode = cur?.blocks.get('viewtabs')?.mode || 'all';
    if (mode === 'open') { if (!opened.includes(id)) opened.push(id); active = id; }
    A.views.go(id, mode, ctx); soon();
  }
  function closeView(id) {
    const i = opened.indexOf(id); if (i < 0) return;
    opened.splice(i, 1);
    if (active === id) { active = opened[Math.min(i, opened.length - 1)] || null; if (active) A.views.go(active, 'open', ctx); }
    soon();
  }
  /** 0.13 BV.2: the open view tabs reorder: drag a tab onto another, or Alt+Left / Alt+Right on a tab; the order is kept while the document is open. */
  let dragTab = null;
  function moveView(id, to) {
    const i = opened.indexOf(id); if (i < 0 || to < 0 || to >= opened.length || to === i) return;
    opened.splice(i, 1); opened.splice(to, 0, id);
    if (P.viewtabs) P.viewtabs.sig = null;
    soon();
    setTimeout(() => P.viewtabs?.el.querySelector('[data-ws-drawing="' + CSS.escape(id) + '"]')?.focus(), 60);
  }
  function tabEvent(type, e) {
    const V = P.viewtabs; if (!V || V.o.mode !== 'open' || !V.el.contains(e.target)) return false;
    const idOf = (n) => n?.closest?.('.ws-drawing-tab')?.querySelector('[data-ws-drawing]')?.dataset.wsDrawing || null;
    if (type === 'keydown') {
      const id = e.altKey && !e.ctrlKey && !e.metaKey ? e.target.dataset?.wsDrawing : null;
      if (!id || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return false;
      e.preventDefault(); moveView(id, opened.indexOf(id) + (e.key === 'ArrowRight' ? 1 : -1)); return true;
    }
    if (type === 'dragstart') { dragTab = idOf(e.target); if (dragTab && e.dataTransfer) { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragTab); } return !!dragTab; }
    if (!dragTab) return false;
    if (type === 'dragover') { e.preventDefault(); return true; }
    if (type === 'drop') { e.preventDefault(); const to = idOf(e.target), id = dragTab; dragTab = null; if (to && to !== id) moveView(id, opened.indexOf(to)); return true; }
    return false;
  }
  function refreshViewtabs(s) {
    const V = P.viewtabs; if (!V) return;
    const list = views();
    if (V.o.mode === 'open') {
      const tk = A.views.token ? A.views.token() : s.document;
      if (tk !== token) { token = tk; opened = []; active = null; const first = tk ? A.views.initial?.() : null; if (first) { opened = [first]; active = first; } }
      opened = opened.filter((id) => list.some((v) => v.id === id)); if (active && !opened.includes(active)) active = opened[0] || null;
      const sig = JSON.stringify([opened.map((id) => [id, list.find((v) => v.id === id)?.name]), active]);
      if (sig !== V.sig) {
        V.sig = sig;
        V.el.replaceChildren(...opened.map((id) => { const v = list.find((x) => x.id === id); return el('div', { className: 'ws-drawing-tab', role: 'presentation', draggable: 'true' },
          btn([blockIcon({ bi: v.icon || 'bi-square', key: !v.icon || v.icon === 'bi-square' ? 'viewport' : '', block: 'views' }), ' ' + v.name], { role: 'tab', 'data-ws-drawing': id, 'aria-selected': String(active === id) }),
          btn('×', { 'aria-label': T('shell.ws.close.view', { name: v.name }), 'data-ws-close': id })); }));   // i18n-ignore: a close glyph
      }
      stage.classList.toggle('ws-no-view', !!s.document && !active);
      V.empty.hidden = !s.document || !!active;
    } else {
      const now = A.views.current();
      const sig = JSON.stringify([list.map((v) => [v.id, v.name]), now]);
      if (sig !== V.sig) {
        V.sig = sig;
        V.el.replaceChildren(...list.map((v) => btn([blockIcon({ bi: v.icon || 'bi-square', key: !v.icon || v.icon === 'bi-square' ? 'viewport' : '', block: 'views' }), el('span', {}, v.name)],
          { role: 'tab', className: 'tbx-tab', 'data-ws-view': v.id, 'aria-selected': String(v.id === now), tabindex: v.id === now ? 0 : -1 })));
        V.el.hidden = !list.length;
      }
    }
  }

  // ---- view bar, quick bar (slots), status bar ----
  function mountSlotsBar(o, cls, label) {
    const bar = el('div', { className: cls + ' ws-block', 'data-ws-blk': cls === 'tbx-quick' ? 'quickbar' : 'viewbar', role: 'toolbar', 'aria-label': label });
    if (cls === 'ws-view-controls') bar.append(el('span', { className: 'ws-drawing-title' }));
    for (const s of o.slots || []) for (const n of A.slots[s].nodes(ctx)) move(n, bar);
    region(o.place).append(bar);
    return { el: bar };
  }
  function mountStatusbar(o) {
    const slot = el('span', { className: 'ws-status-slot' });
    const cmd = o.command && !(editOn() && document.querySelector('[data-cmd-bar]')) ? dockedCommandLine({ t: T, app: A.app }) : null;   // UI.17 (lab only): an app with its own command bar (CadCraft) keeps that one, never two fields;   // 0.10 BK.34 (app-cmdline.js): the one docked command line: type anywhere, history on focus
    // Owner 2026-11-28: "allow lower right layout theme name to be clicked to go to Global settings": the name is a button that opens Settings › Global at Interface style.
    const wsName = layoutName(cur.layout);
    const label = el('button', { type: 'button', className: 'ws-layout-label', 'data-ws-layout-label': '', title: T('shell.ws.label.open', { name: wsName }) }, wsName);
    label.addEventListener('click', () => { if (A.layoutMenu?.(label)) return;   // an app's own list of layouts (CadCraft, off by default)
      if (window.ccShellSettingsAt) window.ccShellSettingsAt('[data-layout-set]'); });
    const bar = el('footer', { className: 'ws-statusbar ws-block', 'data-ws-blk': 'statusbar' }, cmd, label, el('span', { 'data-ws-selection': '' }), slot);
    if (o.tearOff) bar.append(menuButton({ t: T, label: T('shell.ws.status.menu'), backLabel: T('shell.ws.status.back'), isOpen: () => !!sbPop?.isOpen(),
      open: () => { if (!sbOpen()) say(T('shell.ws.tear.blocked'), true); }, back: () => sbPop?.back() }));
    region(o.place).append(bar);
    if (A.status) move(A.status, slot);
    P.statusbar = { el: bar };
  }
  function sbMake() {
    if (!sbPop) sbPop = popout({ name: 'status-' + A.app, nodes: [P.statusbar.el], cls: 'sb-popout', listeners,
      title: () => T('shell.ws.status.window', { app: appName }), size: () => ({ w: 760, h: 120 }), onChange: () => { measure(); soon(); } });
    return sbPop;
  }
  function sbOpen() { return sbMake().open(); }

  // =========================================================== UI.21 / UI.26 / UI.3: the dock manager (switch on only) ===========================================================
  /** What app-dock.js needs from the engine: the blocks that may leave for a window, the groups that may dock, the zones, the one menu. */
  const blocked = () => say(T('shell.ws.tear.blocked'), true);
  function dockHost() {
    const b = (kind, label, tear, isOpen, open, back, extra = () => []) => (P[kind] && (kind !== 'ribbon' || P.ribbon.tabs) ? { label, tear: !!tear, isOpen, open: () => { const ok = open(); if (!ok) blocked(); return ok; }, back, extra } : null);
    const blocks = {
      ribbon: P.ribbon ? b('ribbon', T('shell.ws.ribbon'), P.ribbon.o.tearOff, () => rpop.isOpen(), () => ribbonMake().open(), () => dockRibbon(),
        () => (P.ribbon.o.collapse && !rpop.isOpen() ? [collapsed ? [T('shell.ws.ribbon.pin'), 'bi-pin-angle', () => setCollapsed(false)] : [T('shell.ws.ribbon.collapse'), 'bi-arrows-collapse', () => setCollapsed(true)]] : [])) : null,
      toolbox: P.toolbox ? b('toolbox', T('shell.ws.tbx'), P.toolbox.o.tearOff, () => !!tbPop?.isOpen(), () => tbOpen(), () => tbPop?.back(),
        () => (P.toolbox.o.collapse ? [[T('shell.ws.tbx.collapse'), 'bi-chevron-double-up', () => { for (const d of P.toolbox.list.querySelectorAll('details.tbx-group')) d.open = false; }], [T('shell.ws.tbx.expand'), 'bi-chevron-double-down', () => { for (const d of P.toolbox.list.querySelectorAll('details.tbx-group')) d.open = true; }]] : [])) : null,
      toolrows: P.toolrows ? b('toolrows', T('shell.ws.toolrows'), P.toolrows.o.tearOff, () => !!trPop?.isOpen(), () => trOpen(), () => trPop?.back()) : null,
      statusbar: P.statusbar ? b('statusbar', T('shell.dock.block.statusbar'), cur.blocks.get('statusbar')?.tearOff, () => !!sbPop?.isOpen(), () => sbOpen(), () => sbPop?.back()) : null,
    };
    for (const k of Object.keys(blocks)) if (!blocks[k]) delete blocks[k];
    if (blocks.ribbon) blocks.ribbon.unfold = () => { if (P.ribbon?.o.collapse && collapsed) setCollapsed(false); };   // 0.11 UI.26: a pinned ribbon stays open
    const groups = (kind) => (kind === 'palette' ? palGroups() : kind === 'ribbon' ? (P.ribbon ? ribbonAll().flatMap((t) => t.groups.map((g) => ({ key: 'ribbon:' + t.tab + ':' + g.id, id: g.id, tab: t.tab, label: g.label, tools: [...g.large, ...g.stacks.flat(), ...(g.more || [])] }))) : [])
      : P[kind] ? toolboxAll(kind).map((g) => ({ key: kind + ':' + g.id, id: g.id, label: g.label, tools: [...g.tools, ...(g.more || [])] })) : []);
    return { app: A.app, layout: () => cur?.key || null, T, el, say, stage, doc: document, blocks, groups,
      tool: (id, block) => tool(id, block), built: (id, block) => built(id, block), region: (p) => region(p), host: (p) => (p === 'left-panel' ? left : p === 'right-panel' ? right : null),
      menu: (btn, label, items) => openMenu(btn, label, items), hide: (kind) => editor.moveBlock(kind, 'none'), canHide: (kind) => !!F.BLOCKS[kind]?.places?.includes('none'),
      // 0.11 (lab): the layout's own block, an edit of it through the layout editor (undone in Arrange), the panel's palettes as drawn, Arrange
      lab: () => labDock(), block: (kind) => cur?.layout.blocks.find((x) => x.block === kind) || null, editBlock: (kind, fn) => editor.editBlock(kind, fn),
      movePal: (o, name, to) => movePalette(o, name, to), arrange: () => api.arrange(),
      ribbonTab: (t) => { if (P.ribbon && t && ribbonData().some((x) => x.tab === t)) { tab = t; renderRibbonTabs(); } },   // a group shown again: its tab comes to the front
      palettes: () => (P.palettes ? { el: P.palettes.el, away: P.palettes.away || null, host: P.palettes.host, label: P.palettes.label, dom: P.palettes.dom, wins: P.palettes.wins || null,
        stacks: paletteStacks(cur?.layout.blocks.find((x) => x.block === 'palettes') || {}) } : null),
      redraw: () => { if (P.ribbon) renderRibbonTabs(); if (P.toolbox) { P.toolbox.sig = null; renderToolbox(); } if (P.toolrows) { P.toolrows.sig = null; renderToolrows(); } refreshTools(); measure(); soon(); } };
  }
  /** On entering a layout with the switch on: load the dock manager, draw the heads, the palettes, and offer to restore the windows that were out (UI.3). */
  function startDock() {
    if (!dockOn() || guest || !cur) return;
    const at = cur.key;
    windows.remember(() => (cur && !guest ? 'cc-ws-windows:' + A.app + ':' + cur.key : null));
    if (!document.getElementById('cc-app-dock-css')) { const l = document.createElement('link'); l.id = 'cc-app-dock-css'; l.rel = 'stylesheet'; l.href = new URL('../css/app-dock.css', import.meta.url).href; document.head.append(l); }
    import('./app-dock.js').then((m) => {
      if (!cur || cur.key !== at || D) return;
      D = m.dockManager(dockHost());
      syncAddonPalettes();   // CL.9 (lab): add-on palettes that asked for the layout's palettes leave their panel sections
      for (const k of ['toolbox', 'toolrows', 'statusbar']) if (P[k]?.el) D.decorate(k, P[k].el);
      if (P.palettes) D.decorate('palettes', P.palettes.el);   // 0.11 UI.5 (lab): a palette's tab drags it out of its stack
      if (P.ribbon) ribbonMake(); if (P.toolbox?.o.tearOff) tbMake(); if (P.toolrows?.o.tearOff) trMake(); if (cur.blocks.get('statusbar')?.tearOff && P.statusbar) sbMake();   // so a remembered window can be restored before its first use
      dockHost().redraw(); D.refresh(); winOffer();
    }).catch((e) => console.error('dock', e));
  }
  function stopDock() {
    if (!D) return;
    const d = D; D = null;
    for (const p of addonPals.values()) p.pop?.back();   // CL.9 (lab): a palette's window comes home, and the palettes go back to panel sections before the dock's boxes are taken down
    syncAddonPalettes();
    d.destroy(); winOffer(true);
  }
  // =========================================================== 0.12 CL.9 (lab): add-on palettes (api.ui.palette in addons.js) ===========================================================
  /** An add-on's palette is a unit of the dock manager (kind `palette`, app-dock.js): the dock does the docking, floating, closing, tabs, pins and the memory per
   *  app and layout. The engine holds the registry. In a layout without the palettes block (or with no dock manager) `onMode(false)` makes the add-on draw it as a
   *  panel section, exactly what api.ui.panelSection does; `onMode(true)` takes that section away and the dock draws the palette. */
  const addonPals = new Map();   // '<addon id>:<palette id>' → { full, key, addon, id, title, icon, side, el, onMode, mode, pop, box }
  const palMode = () => !!D && !guest && labDock() && !!cur?.blocks.has('palettes');
  const addonPalsOf = (addon) => (labDock() ? [...addonPals.values()].filter((p) => p.addon === addon) : []);
  function syncPalMode(p) {
    const m = palMode(); if (p.mode === m) return; p.mode = m;
    try { p.onMode?.(m); } catch (e) { console.error('add-on palette', p.full, e); }
  }
  const syncAddonPalettes = () => { for (const p of addonPals.values()) syncPalMode(p); };
  /** The palette in a window of its own: the same pop-up service as the toolbox (UI.3 remembers it); it leaves its zone while it is out and goes back when it closes. */
  function palWindow(p) {
    if (!p.pop) {
      p.box = el('section', { className: 'ws-dock-palette ws-dock-addon-win', 'aria-label': p.title });
      p.pop = popout({ name: 'palette-' + A.app + '-' + p.full.replace(/[^a-z0-9-]/gi, '-'), nodes: [p.box], cls: 'tbx-popout ws-palette-popout', listeners,
        title: () => T('shell.ws.panel.window', { app: appName, name: p.title }), size: () => ({ w: 360, h: Math.min(screen.availHeight || 900, 760) }),
        onChange: (open) => { if (!open && p.box.contains(p.el)) p.box.replaceChildren(); D?.palWin(p.key, open); } });
    }
    return { isOpen: () => !!p.pop.isOpen(), back: () => p.pop.back(),
      open: () => { if (p.pop.isOpen()) return p.pop.open(); p.box.replaceChildren(p.el); const ok = p.pop.open(); if (!ok) { D?.refresh(); blocked(); } return ok; } };
  }
  const palGroups = () => (palMode() ? [...addonPals.values()].map((p) => ({ key: p.key, id: p.full, label: p.title, tools: [], node: p.el, side: p.side, icon: p.icon, win: palWindow(p) })) : []);
  function removeAddonPalette(full) {
    const p = addonPals.get(full); if (!p) return;
    p.pop?.back(); addonPals.delete(full);
    if (D) D.refresh();
  }
  function showAddonPalette(full) {
    const p = addonPals.get(full); if (!p || !labDock()) return false;
    if (p.mode && D) return D.showPalette(p.key);
    return showAddonPanel(full, true);   // a layout without palettes: the panel section the add-on drew
  }
  function addAddonPalette(spec) {
    if (!labDock() || guest || !spec?.el) return null;
    const full = String(spec.addon) + ':' + String(spec.id);
    if (addonPals.has(full)) removeAddonPalette(full);
    const p = { full, key: 'palette:' + full, addon: String(spec.addon), id: String(spec.id), title: String(spec.title || spec.id), icon: String(spec.icon || ''), side: spec.side === 'left' ? 'left' : 'right', el: spec.el, onMode: spec.onMode, mode: null, pop: null, box: null };
    addonPals.set(full, p);
    syncPalMode(p);
    if (D) { D.refresh(); setTimeout(() => { if (D && addonPals.get(full) === p) D.refresh(); }, 400); }   // the second pass: a panel that was not measured yet
    return { show: () => showAddonPalette(full), hide: () => !!(p.mode && D?.hidePalette(p.key)), remove: () => removeAddonPalette(full) };
  }
  /** UI.3: "Restore my windows" in one click (a browser opens windows only inside a click), where the panels window offers its own. */
  let offer = null, winSkip = null;
  // 0.11 UI.6 (lab): the blocks a layout puts in a window ("place": "window") wait at home for one click (a browser opens a window only inside one)
  const WIN_OPEN = { ribbon: () => rpop.isOpen(), toolbox: () => !!tbPop?.isOpen(), toolrows: () => !!trPop?.isOpen(), statusbar: () => !!sbPop?.isOpen() };
  const WIN_GO = { ribbon: () => ribbonMake().open(), toolbox: () => tbOpen(), toolrows: () => trOpen(), statusbar: () => sbOpen() };
  const wantWin = () => (labDock() && cur && winSkip !== cur.key ? cur.list.filter((b) => b.window && WIN_GO[b.block] && P[b.block] && !WIN_OPEN[b.block]()).map((b) => b.block) : []);
  function winOffer(hide = false) {
    const n = hide ? 0 : windows.pending().length + wantWin().length;
    if (!n) { offer?.remove(); offer = null; return; }
    if (!offer) {
      offer = el('div', { className: 'shell-pw-offer ws-win-offer', role: 'region', 'aria-label': T('shell.dock.restore.aria') },
        el('p', {}, el('span', { 'data-ws-win-text': '' })), btn(T('shell.dock.restore'), { className: 'btn-plot btn-sm-cc', 'data-ws-win-restore': '' }), btn(T('shell.panels.offer.keep'), { className: 'btn-line btn-sm-cc', 'data-ws-win-keep': '' }));
      offer.addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.hasAttribute('data-ws-win-restore')) {
          const r = windows.restore(); let blocked = r.blocked || 0;
          for (const k of wantWin()) if (!WIN_GO[k]()) blocked++;
          if (blocked) { say(T('shell.dock.restore.more', { n: blocked }), true); winOffer(); return; }
        } else { windows.forget(); if (cur) winSkip = cur.key; }
        winOffer(true);
      });
      document.body.append(offer);
    }
    const back = windows.pending().length > 0;
    offer.querySelector('[data-ws-win-text]').textContent = back ? T('shell.dock.restore.text', { n }) : T('shell.dock.windowed.text', { n });
    offer.querySelector('[data-ws-win-restore]').textContent = back ? T('shell.dock.restore') : T('shell.dock.windowed.open');
  }

  // =========================================================== enter / leave ===========================================================
  const MOUNT = { titlebar: mountTitlebar, ribbon: mountRibbon, options: mountOptions, toolbar: mountToolbar, infobox: mountInfobox, toolbox: mountToolbox, toolrows: mountToolrows,
    viewports: (o) => { P.viewports = { o }; A.viewports.set(o.layout || 'four'); },
    palettes: mountPalettes, menubar: mountMenubar, toolpalette: mountToolpalette, addon: (b) => { AD.mount(b); }, viewtabs: mountViewtabs, viewbar: (o) => { P.viewbar = mountSlotsBar(o, 'ws-view-controls', T('shell.ws.viewcontrols')); },
    quickbar: (o) => { P.quickbar = mountSlotsBar(o, 'tbx-quick', T('shell.ws.quickbar')); }, statusbar: mountStatusbar, toolrail: mountToolrail, toolwheel: mountToolwheel,
    petpalette: () => { pet.hide(); stage.append(pet.el); P.petpalette = { el: pet.el, float: true }; } };
  // the interface blocks of ui-blocks-10 (UI.9 to UI.11): mounted by app-workspace-blocks.js through the host the engine builds for them
  const extras = [];
  /** An adapter may draw the title place itself: `titleNode(state)` → a DOM Node (kept and updated in place by the adapter) or null for the plain text. A throw counts as null. */
  const titleNodeOf = (s) => { try { const n = typeof A.titleNode === 'function' ? A.titleNode(s) : null; return n && n.nodeType === 1 ? n : null; } catch (e) { return null; } };
  const extraEnv = () => ({ A, T, say, stage, appName, region, state, ribbon: () => ribbonData(), soon, layouts: () => api.layouts().filter((l) => l.ok).map((l) => ({ key: l.key, name: l.name })),
    layout: () => (cur ? cur.key : 'standard'), setLayout: (key) => { if (window.ccShellWorkspace) window.ccShellWorkspace.set(key); else { try { localStorage.setItem('cc-workspace', key); } catch (e) { /* this page only */ } decide(true); } } });
  for (const k of EXTRA_KINDS) MOUNT[k] = (o) => { extras.push(mountExtra(extraEnv(), k, o)); };
  /** UI.11: the ribbon's own extras (a group's ▾ more, slot controls moved into the groups, the contextual tab's label, Alt letters) from app-block-ribbonx.js, once the ribbon is built. */
  function ribbonExtras(o) {
    if (!(o.more || o.slots || o.contextual)) return;
    import('./app-block-ribbonx.js').then((m) => { const R = P.ribbon; if (!R || R.x || !cur) return; const ln = document.getElementById('cc-app-block-css') || (() => { const l = document.createElement('link'); l.id = 'cc-app-block-css'; l.rel = 'stylesheet'; l.href = new URL('../css/app-block.css', import.meta.url).href; document.head.append(l); return l; })();
      R.x = m.enhance(blockHost(extraEnv()), R.tabs, R.ribbon); R.x.decorate?.(); }).catch((e) => console.error('ribbonx', e));
  }
  /** UI.29 + BK.123 (lab only until the owner's switch): density steps, the presentation mode and labels under icons, started once. */
  let chrome = null;
  function startChrome() {
    if (chrome || !editOn() || guest) return;
    chrome = {};
    Promise.all([import('./app-block-density.js'), import('./app-block-labels.js')]).then(([d, l]) => { chrome.density = d.createDensity({ app: A.app }); chrome.labels = l.createLabels({ app: A.app, T }); }).catch((e) => console.error('chrome', e));
  }
  const bodyCls = () => ['ws-on', 'ws-layout-' + cur.layout.id, cur.key === 'simple' ? 'ws-layout-simple-' + A.app : null /* a cached app-simple.css from before 2026-12-03 styles by this name */, 'ws-look-' + cur.layout.look.outline, cur.layout.look.names === 'above' ? 'ws-names-above' : null, 'ws-tabs-' + cur.layout.look.tabs, cur.layout.look.density === 'compact' ? 'ws-dense' : null, cur.layout.look.skin ? 'ws-skin-' + cur.layout.look.skin : null,
    ...[...cur.blocks.keys()].map((b) => 'ws-b-' + b), cur.blocks.has('titlebar') || cur.blocks.has('menubar') || cur.blocks.has('toolwheel') ? 'has-live-workspace' : null, cur.blocks.has('toolbox') ? 'has-toolbox' : null,
    top || bottom ? 'ws-chrome-on' : null].filter(Boolean);
  // look (v2): names above / below, a zone's own choice, tone, and what a bar does when it is too narrow
  const folds = [];
  function applyLook() {
    const L = cur.layout.look, zones = L.zones || {};
    const host = { top, bottom, 'left-panel': left, 'right-panel': right, ...Object.fromEntries(regions) };
    for (const [place, z] of Object.entries(zones)) if (host[place]) host[place].dataset.wsNames = z.names;
    const was = document.documentElement.dataset.wsTone || '';
    if (L.tone && L.tone !== 'theme') document.documentElement.dataset.wsTone = L.tone;
    toneMoved(was);
    if (L.overflow) document.body.dataset.wsOverflow = L.overflow;
    refold();
  }
  /** Owner 2026-12-14: the tone sets --sheet / --ink on the page, which the apps' canvases read, but they only look again when html[data-space]
   *  changes, so a layout switch left the last layout's canvas colors until a reload. When the tone changes, the theme is said again (same
   *  value): every canvas that watches data-space repaints, as on a reload. */
  function toneMoved(was) {
    const root = document.documentElement;
    if ((root.dataset.wsTone || '') === was) return;
    const sp = root.getAttribute('data-space'); if (sp !== null) root.setAttribute('data-space', sp);
  }
  function clearLook() {
    for (const h of [top, bottom, left, right, ...regions.values()]) if (h) delete h.dataset.wsNames;
    const was = document.documentElement.dataset.wsTone || '';
    delete document.documentElement.dataset.wsTone; delete document.body.dataset.wsOverflow;
    toneMoved(was);
    for (const f of folds.splice(0)) f.destroy();
  }
  /** (Re)attach the fold to the bars that exist now; run() on every call, so a resize or a redraw folds again. */
  function refold() {
    if (!cur) return;
    if (!editOn() && !cur.layout.look.overflow) return;   // a released build keeps its bars as they were; a layout that asks (look.overflow, v2) gets it everywhere
    const mode = cur.layout.look.overflow || 'more';
    const want = [];
    if (P.menubar) want.push([P.menubar.menus, () => [...P.menubar.menus.querySelectorAll(':scope > .vw-menu')]]);
    for (const r of P.toolrows?.rows?.querySelectorAll('.tr-row') || []) want.push([r, () => [...r.querySelectorAll(':scope > .tr-group')]]);
    for (const f of folds.splice(0)) f.destroy();
    for (const [bar, items] of want) { const f = foldBar(bar, { items, mode, label: T('shell.ws.more') }); folds.push(f); f.run(); }
  }
  window.addEventListener('resize', () => { if (cur) refold(); });
  function enter(next) {
    cur = next;
    for (const s of A.hide || []) for (const n of document.querySelectorAll(s)) n.classList.add('ws-hide');
    stage.classList.add('ws-stage'); root.classList.add('ws-host');
    for (const b of cur.list) if (b.place !== 'none' || b.block === 'toolbar' || b.block === 'viewports') MOUNT[b.block](b);
    // 0.10 UI.17: a version 2 layout lists what it shows, so a toolbar it does not name is left out (the app's own strip would otherwise sit under the ribbon). Version 1 files
    // (every released layout, and anyone's old file) behave as before.
    if (cur.layout?.version >= 2 && !cur.blocks.has('toolbar') && A.toolbar?.()) MOUNT.toolbar({ block: 'toolbar', place: 'none', order: 99 });
    // the order inside each region follows the layout (mounting goes block by block; re-append by order)
    for (const r of [top, bottom, ...regions.values()].filter(Boolean)) {
      const items = cur.list.filter((b) => b.place !== 'none').map((b) => ({ b, n: b.block === 'addon' ? AD.part(b) : partEl(b.block) })).filter((x) => x.n && [].concat(x.n)[0].parentNode === r);
      items.sort((x, y) => x.b.order - y.b.order); for (const { n } of items) for (const m of [].concat(n)) r.append(m);
    }
    // VX.3: an add-on's block in the panel that holds the palettes sits above them when the layout lists it first, below when it lists it after (the list is in order already)
    if (P.palettes) { const at = cur.list.findIndex((b) => b.block === 'palettes'); for (const [i, b] of cur.list.entries()) { const n = b.block === 'addon' ? AD.part(b) : null; if (n && n.parentNode === P.palettes.host && P.palettes.el.parentNode === n.parentNode) { if (i < at) P.palettes.el.before(n); else P.palettes.el.after(n); } } }
    root.classList.add('ws-on'); root.dataset.wsLayout = cur.key;
    root.classList.toggle('ws-active', cur.blocks.has('titlebar') || cur.blocks.has('menubar')); root.classList.toggle('tbx-active', cur.blocks.has('toolbox'));
    cur.cls = bodyCls(); document.body.classList.add(...cur.cls); applyLook(); stackHome();
    stageObs.observe(stage, { childList: true }); markFill();
    A.entered?.(ctx);
    if (next.key === 'simple') import('./app-simple.js').then((m) => { if (cur === next && !next.simpleOff) next.simpleOff = m.simpleMode({ app: A.app, T, say, setLayout: (k) => { if (window.ccShellWorkspace) window.ccShellWorkspace.set(k); else { try { localStorage.setItem('cc-workspace', k); } catch (e) { /* this page only */ } decide(true); } } }); }).catch((e) => console.error('simple', e));   // DC.128: Show all tools + the Simple stylesheet
    resized(); measure();
    startDock();   // UI.21 / UI.26 / UI.3: nothing unless html[data-cc-ws-edit="1"]
  }
  function partEl(block) {
    const p = P[block]; if (!p || p.float) return null;
    if (block === 'ribbon') return [p.tabs, p.ribbon];
    if (block === 'palettes') return null;
    return p.el || null;
  }
  function leave() {
    cur.simpleOff?.(); cur.simpleOff = null;   // DC.128
    stopDock();
    AD.unmount(); clearLook(); destroyExtras(extras.splice(0)); if (P.ribbon?.x) { try { P.ribbon.x.destroy(); } catch (e) { /* gone */ } P.ribbon.x = null; }
    for (const n of stage.querySelectorAll(':scope > [data-corner]')) if (!n.children.length) n.remove();   // the corner stacks a block made and left empty
    A.leaving?.(ctx);
    if (P.viewports) A.viewports.set('single');   // the drawing area goes back to one view
    dockRibbon(); closeRibbonMenu(); closeFileMenu(); tbPop?.back(); tbPop = null; trPop?.back(); trPop = null; sbPop?.back(); sbPop = null; toolOptions(true);
    mine.closeMenu(); fields.clear(); pet.hide(); pet.el.remove();
    P.toolrail?.destroy(); P.toolwheel?.destroy();
    bootBack();
    if (P.titlebar) P.titlebar.off();
    if (P.menubar) vmenu.destroy(P.menubar);
    if (P.toolpalette) vpal.clear();
    if (P.toolbar?.el) { P.toolbar.el.classList.remove('ws-toolbar-strip', 'ws-hide'); delete P.toolbar.el.dataset.wsIn; }
    if (P.palettes) { for (const k of P.palettes.kids) k.classList.remove('ws-hide'); }
    restoreAll();
    if (P.palettes) {
      for (const w of P.palettes.wins?.values() || []) w.back();   // UI.31: a palette's window comes home before its panel is taken down
      namePanels(null);
      const g = P.palettes.host.querySelector('.shell-grip-name'); if (g?.dataset.wsName) { g.textContent = g.dataset.wsName; delete g.dataset.wsName; }
      P.palettes.el.remove(); P.palettes.away?.remove(); P.palettes.host.classList.remove('ws-panel-host');
    }
    P.viewtabs?.empty?.remove();
    for (const r of regions.values()) { ro.unobserve(r); r.remove(); } regions.clear();
    top?.remove(); bottom?.remove(); top = bottom = null;
    for (const n of document.querySelectorAll('.ws-hide')) n.classList.remove('ws-hide');
    for (const c of stage.children) c.classList.remove('ws-fill', 'ws-flow');
    stageObs.disconnect();
    for (const v of ['--ws-st', '--ws-sb', '--ws-vt', '--ws-vb', '--ws-sl', '--ws-sr']) stage.style.removeProperty(v);
    document.body.classList.remove(...(cur.cls || []));   // a mount that threw part way never set cur.cls
    root.classList.remove('ws-on', 'ws-active', 'tbx-active', 'ws-other', 'ws-host'); stage.classList.remove('ws-stage', 'ws-no-view'); delete root.dataset.wsLayout;
    for (const k of Object.keys(P)) delete P[k];
    setsNow = null;
    const was = cur; cur = null; peeking = false;
    A.left?.({ ...ctx, was: was.key });
    resized();
  }
  function resized() { requestAnimationFrame(() => { A.resized?.(); measure(); edges(); }); }

  // =========================================================== refresh ===========================================================
  function soon() { if (!frame) frame = requestAnimationFrame(() => { frame = 0; refresh(); }); }
  /** The engine is the one writer of the shared state for what the adapter's state() says (selection, tool, dirty, document); an app that knows more
   *  (kinds, mode, view, layer, problems) publishes it itself through ccState.publish. */
  function publishState(s) {
    const ids = (s.selection || []).map((x) => (typeof x === 'object' && x ? String(x.id ?? x.key ?? '') : String(x)));
    ccState.publish({ selection: { ids, count: ids.length, ...(s.kinds ? { kinds: s.kinds, kind: s.kinds[0] || '' } : {}) }, tool: s.tool ? String(s.tool) : '', dirty: !!s.dirty, document: !!s.document }, 'workspace');
  }
  if (!guest) { ccState.subscribe(() => { if (cur) soon(); }); if (A0.select || A0.reveal) ccState.registerHost({ select: (ids) => A0.select?.(ids), reveal: (ids) => (A0.reveal || A0.select)?.(ids), highlight: (ids) => (A0.highlight || A0.select)?.(ids) }); }
  let foldSig = '';
  function refresh() {
    if (!cur) return;
    { const m = P.menubar?.menus, rows = P.toolrows?.rows, sig = [m?.querySelectorAll(':scope > .vw-menu').length, m?.clientWidth, rows?.querySelectorAll('.tr-group').length, rows?.clientWidth].join(); if (sig !== foldSig) { foldSig = sig; refold(); } }
    const s = state(); publishState(s); refreshExtras(extras, s); try { P.titlebar?.blk?.part?.refresh?.(s); } catch (e) { /* a block never throws into the engine */ }
    root.classList.toggle('ws-other', !!s.other);
    if (P.titlebar) {
      const node = P.titlebar.blk ? null : titleNodeOf(s);   // (the title bar BLOCK places the node in its own document label, app-block-titlebar.js: one node, one place) an app that draws its own title place (SuperCad Studio: project > file > app) hands a node; no hook or null = the text, exactly as before
      if (node) { if (P.titlebar.title.firstChild !== node || P.titlebar.title.childNodes.length !== 1) P.titlebar.title.replaceChildren(node); } else P.titlebar.title.textContent = (s.name || '') + (s.dirty ? ' *' : '');
      (document.body.classList.contains('shell-lab') ? P.titlebar.title : P.titlebar.el).title = s.name || '';   // lab: on the name alone, or the whole bar had a browser bubble
    }
    if (P.ribbon) { const sig = JSON.stringify([tabsShown().map((t) => t.tab), A.contextTab ? A.contextTab(s) : null, ...(A.ribbonKey ? [A.ribbonKey()] : [])]); if (sig !== P.ribbon.lastSig) { P.ribbon.lastSig = sig; renderRibbonTabs(); } }
    if (P.options) {
      const w = A.options ? A.options(s) : { title: '', text: '' };
      P.options.el.querySelector('strong').textContent = w.title || '';
      P.options.el.querySelector('[data-ws-options-text]').textContent = w.text || '';
      P.options.el.className = 'ws-options ws-block' + (w.cls ? ' ' + w.cls : '') + (optsRow && optsBlock === 'options' ? ' ws-has-tool-options' : '');
    }
    if (P.statusbar) P.statusbar.el.querySelector('[data-ws-selection]').textContent = s.selection.length ? T('shell.ws.selected', { n: s.selection.length }) : T('shell.ws.selected.none');
    if (P.menubar) vmenu.refresh(P.menubar, s);
    AD.refresh(s);
    if (P.toolpalette) vpal.render(P.toolpalette, s);
    refreshViewtabs(s);
    if (P.viewbar) P.viewbar.el.querySelector('.ws-drawing-title').textContent = openView()?.name || T('shell.ws.noview');
    refreshPalettes(); refreshInfobox(s); renderToolbox(); refreshToolbox(s); renderToolrows();
    if (P.petpalette) pet.refresh(s);
    setsNow = null; P.toolrail?.refresh(); P.toolwheel?.refresh(s, A.options ? A.options(s) : null);
    A.refresh?.(ctx);
    placeAddonsEntry();
    refreshTools(); toolOptions(); markFill(); measure(); edges();
  }
  function refreshTools() {
    for (const b of all('[data-ws-command]')) {
      const id = b.dataset.wsCommand, block = b.dataset.wsBlock || 'ribbon', a = can(id, block), t = A.tool ? A.tool(id, block) : { label: id };
      b.setAttribute('aria-disabled', a.enabled ? 'false' : 'true');
      { const d = declared(id, block); b.hidden = !!d && !d.visible; }
      b.title = t.label + (a.enabled ? '' : ': ' + a.reason);
      b.classList.toggle('ws-notbuilt', t.built === false);
      // the running tool or an on/off command is lit as in the toolbox (ribbon, quick bar, view bar, title bar, options bar); a button
      // becomes a toggle (aria-pressed) once it has been on, so the plain commands are not read out as "not pressed"
      const on = !!(A.pressed && A.pressed(id, block));
      if (on || b.hasAttribute('aria-pressed')) b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.dataset.wsReason = a.reason || '';
    }
  }

  // =========================================================== events ===========================================================
  const scopes = () => [...new Set([top, bottom, root, P.palettes && P.palettes.el.ownerDocument !== document ? P.palettes.el : null, rpop.box, tbPop?.box, trPop?.box, sbPop?.box].filter(Boolean))];
  const all = (sel) => scopes().flatMap((n) => [...n.querySelectorAll(sel)]);
  const listeners = [];
  function listen(type, fn, capture = false) {
    listeners.push([type, fn, capture]);
    const wrap = (e) => { if (cur) fn(e); };
    root.addEventListener(type, wrap, capture);
    // top and bottom come and go: delegate from the document for them
    document.addEventListener(type, (e) => { if (cur && (top?.contains(e.target) || bottom?.contains(e.target) || e.target.closest?.('.ws-dialog'))) fn(e); }, capture);
  }
  listen('click', (e) => {
    const b = e.target.closest('button, [data-ws-reason]'); if (!b) return;
    if (P.toolbox?.o.mine && mine.on.click(b)) return;
    if (P.petpalette && pet.el.contains(b) && pet.on.click(b)) return;
    if (b.hasAttribute('data-ws-ribbon-menu')) { ribbonMenu(b); return; }
    if (b.dataset.wsShell === '[data-ws-report]') { window.dispatchEvent(new Event('cc-about-open')); return; }   // m-2738: Report a problem opens About's report form (app-about.js)
    if (b.dataset.wsShell) { document.querySelector(b.dataset.wsShell)?.click(); return; }
    if (b.dataset.wsLower) { showLower(b.dataset.wsLower); return; }
    if (b.dataset.wsRail) { showRail(b.dataset.wsRail); return; }
    b.closest('details.tr-more')?.removeAttribute('open');
    if (b.hasAttribute('data-ws-dismiss')) { b.closest('dialog').close(); return; }
    if (b.hasAttribute('data-ws-inventory')) { inventory(); return; }
    if (b.hasAttribute('data-ws-props')) { A.showProperties?.(); return; }
    if (b.hasAttribute('data-ws-file')) { fileMenu(b); return; }
    if (b.hasAttribute('data-ws-addons')) { addonsMenu(b); return; }
    if (b.dataset.wsTab) {
      const same = b.dataset.wsTab === tab; tab = b.dataset.wsTab;
      // the same tab buttons, re-marked (rebuilding them would split a double-click across two elements)
      for (const x of P.ribbon.tabs.querySelectorAll('[data-ws-tab]')) { const on = x.dataset.wsTab === tab; x.setAttribute('aria-selected', on ? 'true' : 'false'); x.tabIndex = on ? 0 : -1; }
      renderRibbon(); b.focus();
      if (collapsed && !rpop.isOpen()) peek(!(same && peeking));   // collapsed: a tab shows its tools over the drawing; again hides them
      return;
    }
    if (b.dataset.tbxTool) { runTool(b.dataset.tbxTool, 'toolbox', b); if (b.closest('.tbx-more')) closeMore(null); return; }   // a pick from a group's More list closes the list
    if (peeking && b.dataset.wsCommand && P.ribbon?.ribbon.contains(b)) setTimeout(() => peek(false), 0);   // a command picked from the peeked ribbon
    if (b.dataset.wsCommand) { runTool(b.dataset.wsCommand, b.dataset.wsBlock || 'ribbon', b); return; }
    if (b.dataset.wsDrawing) { goView(b.dataset.wsDrawing); return; }
    if (b.dataset.wsView) { goView(b.dataset.wsView); return; }
    if (b.dataset.wsClose) { closeView(b.dataset.wsClose); return; }
    if (b.dataset.wsReason && !b.dataset.wsCommand) explain(T('shell.ws.tool'), b.dataset.wsReason);
  });
  wireMore();
  // My tools: right-click a tool to add it, drag one onto a slot (the toolbox's own window too: these go through listen())
  listen('keydown', (e) => { tabEvent('keydown', e); });   // 0.13 BV.2: Alt+Left / Alt+Right moves an open view tab
  for (const type of ['contextmenu', 'dragstart', 'dragover', 'drop']) listen(type, (e) => { if (tabEvent(type, e)) return; if (type === 'contextmenu' && cur && !guest && editOn() && editor.contextmenu(e)) return; if (type === 'contextmenu' && cur && !guest && editOn() && !e.target.closest?.('.ws-tool, .tbx-tool') && e.target.closest?.('[data-ws-group], [data-tbx-group], [data-tr-group]')) { e.preventDefault(); mine.openMenu(e, custom.menuItems()); return; } if (P.toolbox?.o.mine && P.toolbox.el.contains(e.target)) mine.on[type](e); });
  // the pet palette: a click in the drawing (no drag) with something picked brings it by the pointer; the wheel or another click puts it away
  for (const type of ['pointerdown', 'pointerup']) stage.addEventListener(type, (e) => { if (cur && P.petpalette) pet.on[type](e); }, true);
  stage.addEventListener('wheel', () => { if (cur && P.petpalette) pet.on.wheel(); }, { capture: true, passive: true });
  // the toolbox in its own window: its clicks come through popout's listeners (above)
  document.addEventListener('pointerdown', (e) => { if (peeking && !P.ribbon?.ribbon.contains(e.target) && !P.ribbon?.tabs.contains(e.target)) peek(false); }, true);
  document.addEventListener('keydown', (e) => {
    if (!cur || e.key !== 'Escape' || e.defaultPrevented) return;
    if (P.petpalette) pet.on.keydown(e);   // Esc also puts the pet palette away; the app still hears it
    if (peeking) { e.preventDefault(); e.stopPropagation(); peek(false); return; }
    if (isTyping(e.target) || document.querySelector('dialog[open]')) return;
    if (A.escape && A.escape(e, ctx)) { e.preventDefault(); e.stopImmediatePropagation(); soon(); toolOptions(); }
  }, true);
  // Settings › Toolbar (icons only, labels, both) changes no width and adds no tool, so neither of the ribbon's observers sees it: fit it again
  new MutationObserver(() => { const n = P.ribbon?.ribbon; if (n) requestAnimationFrame(() => fitRibbon(n)); }).observe(document.body, { attributes: true, attributeFilter: ['data-shell-tb'] });
  document.addEventListener('dblclick', (e) => { if (cur && P.ribbon && e.target.closest?.('[data-ws-tab]') && P.ribbon.o.collapse && !rpop.isOpen()) setCollapsed(!collapsed); });
  listen('keydown', (e) => {
    const b = e.target;
    if (b.dataset?.wsTab && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
      const items = [...P.ribbon.tabs.querySelectorAll('[role="tab"]')], i = items.indexOf(b);
      const next = e.key === 'Home' ? items[0] : e.key === 'End' ? items.at(-1) : items[(i + (e.key === 'ArrowRight' ? 1 : items.length - 1)) % items.length];
      e.preventDefault(); tab = next.dataset.wsTab; renderRibbonTabs(); P.ribbon.tabs.querySelector('[aria-selected="true"]').focus();
    }
    if (e.key === 'Enter' && !isTyping(b) && b.dataset?.wsReason && !b.matches('button')) { e.preventDefault(); explain(T('shell.ws.tool'), b.dataset.wsReason); }
  }, true);
  // Tooltips (and the reason a tool is unavailable, data-ws-reason) are drawn by app-tooltips.js, the one Bootstrap tooltip engine; this only restores focus work.
  document.addEventListener('focusout', () => { if (cur) soon(); });
  // bars hidden: the top slides away with the app's bars; the shell's reveal brings it back while the pointer is on it
  document.addEventListener('pointermove', (e) => { if (cur && top?.contains(e.target) && document.body.classList.contains('shell-autohide')) window.ccShellScreen?.reveal(true); });

  function inventory() {
    const ids = [...new Set(ribbonData().flatMap((t) => t.groups.flatMap((g) => [...g.large, ...g.stacks.flat()])))];
    const query = el('input', { type: 'search', className: 'field-cc', placeholder: T('shell.ws.inv.find'), 'aria-label': T('shell.ws.inv.find') });
    const list = el('div', { className: 'ws-inventory-list' });
    const render = () => {
      const q = query.value.toLowerCase();
      list.replaceChildren(...ids.map((id) => [id, A.tool(id, 'ribbon')]).filter(([, t]) => t.label.toLowerCase().includes(q)).map(([id, t]) => {
        const a = can(id, 'ribbon'), st = a.enabled ? T('shell.ws.inv.ready') : t.built !== false ? T('shell.ws.inv.later') : T('shell.ws.inv.notbuilt');
        return el('article', {}, el('strong', {}, t.label + ' · ' + st), el('p', {}, a.reason || T('shell.ws.ready')));
      }));
    };
    const dlg = el('dialog', { className: 'ws-dialog ws-inventory', 'aria-label': T('shell.ws.inventory') }, el('h2', {}, T('shell.ws.inventory')), query, list,
      el('div', { className: 'ws-dialog-actions' }, btn(T('shell.ws.close'), { 'data-ws-dismiss': '', className: 'btn-line btn-sm-cc' })));
    query.addEventListener('input', render); document.body.append(dlg); render(); dlg.addEventListener('close', () => dlg.remove()); dlg.showModal();
  }

  // "Arrange your own layout…" (WS.25): the dialog offers only what this app's adapter can fill, and saves through importText
  const arranger = arrangeDialog({ F, T, el, btn, caps,
    current: () => cur?.layout || null,
    builtin: (id) => availableLayouts(cfg).find((x) => x.key === id && x.ok)?.layout || null,
    slotLabel: (n) => (n !== 'tool' && A.slots?.[n]?.label) || (HAS('shell.ws.slot.' + n) ? ST('shell.ws.slot.' + n) : n),   // the app's own name first
    paletteLabel: (n) => { const l = A.palettes?.[n]?.label; return (typeof l === 'function' ? l('left-panel') : l) || n; },
    importText: (text) => (window.ccShellWorkspace?.importText ? window.ccShellWorkspace.importText(text) : api.importText(text)),
    use: (key) => { if (window.ccShellWorkspace) window.ccShellWorkspace.set(key); else { try { localStorage.setItem('cc-workspace', key); } catch (e) { /* this page only */ } decide(true); } } });

  /** A panel a person can move into a window of their own, even onto another monitor (WS.26, owner 2026-10-24: "these panels (left and right)
   *  need the tear off menu … so they can go into another monitor"). For a page whose panels the shell's panel manager does not own (SuperCad
   *  Studio's left wall, a hosted app's side panel): puts the shell's grip (name + "…" menu: Move to a new window / Put the panel back) first
   *  inside `host` and moves, on request, `host`'s children (self: false) or `host` itself (self: true) into a pop-up window and home again.
   *  Closing that window brings it back. → { grip, pop, setName(text), destroy() } */
  function tearable({ key, host, name, self = false, onChange = () => {} }) {
    const nm = el('span', { className: 'shell-grip-name' }, name);
    const grip = el('div', { className: 'shell-grip ws-grip', 'data-ws-grip': key },
      el('span', { className: 'shell-grip-handle' }, blockIcon({ bi: 'bi-grip-vertical', block: 'grip' }), nm));
    host.prepend(grip);
    const nodes = [];
    const pop = popout({ name: 'panel-' + A.app + '-' + key, nodes, cls: 'panel-popout',
      title: () => T('shell.ws.panel.window', { app: appName, name: nm.textContent }),
      size: () => ({ w: Math.min(520, screen.availWidth || 800), h: Math.min(screen.availHeight || 900, 900) }), onChange });
    grip.append(menuButton({ t: T, label: T('shell.ws.panel.menu'), backLabel: T('shell.ws.panel.back'), isOpen: () => pop.isOpen(),
      open: () => { nodes.splice(0, nodes.length, ...(self ? [host] : [...host.children])); if (!pop.open()) say(T('shell.ws.tear.blocked'), true); },
      back: () => pop.back() }));
    return { grip, pop, name: nm, setName: (text) => { if (nm.textContent !== text) nm.textContent = text; }, destroy() { pop.back(); grip.remove(); } };
  }

  /** 0.11 UI.5 (lab): Arrange on the classic layout starts from the toolbox built-in (what the WS.25 form started from), then Arrange mode opens on it. */
  function arrangeFromBuiltin() {
    const all = availableLayouts(cfg), base = all.find((x) => x.key === 'toolbox' && x.ok) || all.find((x) => x.ok && x.source === 'builtin');
    if (!base) return false;
    document.querySelector('dialog[data-app-settings][open]')?.close();
    if (window.ccShellWorkspace) window.ccShellWorkspace.set(base.key); else { try { localStorage.setItem('cc-workspace', base.key); } catch (e) { /* this page only */ } decide(true); }
    let n = 0; const t = setInterval(() => { if (cur) { clearInterval(t); editor.arrange(true); } else if (++n > 60) clearInterval(t); }, 150);
    return true;
  }
  // Right-click a tool, and Arrange mode (UI.5, UI.6): both end in a layout of the person's own (app-workspace-edit.js)
  const custom = customizer({ el, say, root, current: () => (cur ? { key: cur.key, layout: cur.layout } : null), word: (k, fb) => { const x = T(k); return x && x !== k ? x : fb; } });
  const editor = layoutEditor({ F, T, el, say, root, lab: () => labDock(),
    current: () => (cur ? { key: cur.key, layout: cur.layout } : null),
    builtin: (id) => availableLayouts(cfg).find((x) => x.key === id && x.ok && x.source === 'builtin') || null,
    importText: (text) => api.importText(text),
    use: (key) => { if (window.ccShellWorkspace) window.ccShellWorkspace.set(key); else { try { localStorage.setItem('cc-workspace', key); } catch (e) { /* this page only */ } decide(true); } },
    reload: () => { use(null, true); decide(true); },
    remove: (key) => api.remove(key),
    caps: () => caps(),
    dataFor: (kind) => (kind === 'ribbon' ? ribbonRaw().map((t) => ({ ...t, groups: t.groups.map((g) => ({ ...g, large: g.large.filter((id) => built(id, 'ribbon')), stacks: g.stacks.map((st) => st.filter((id) => built(id, 'ribbon'))).filter((st) => st.length) })) }))
      : (A.toolbox ? A.toolbox() : []).map((g) => ({ ...g, tools: g.tools.filter((id) => built(id, kind)) }))),
    label: (id, block) => (A.tool ? A.tool(id, block === 'toolbox' ? 'toolbox' : block).label : id),
    openMenu: (e, items) => mine.openMenu(e, items),
    commands: () => (window.ccInput?.commands || []).map((c) => ({ id: c.id, label: regTool(c.id).label, built: regTool(c.id).built })).filter((c) => c.built),
    extra: (b) => [...(b.dataset.tbxTool && P.toolbox?.o.mine ? [[T('shell.ws.mine.add'), () => mine.add('tbx:' + b.dataset.tbxTool)]] : []), ...custom.menuItems()] });
  // 0.15 MW.496 (lab): hide and reorder the buttons the app ships, for the person (app-workspace-custom.js); their command still runs from the command line, keys and menus
  if (editOn() && !guest) custom.start();

  // =========================================================== the shell's Settings ===========================================================
  const api = {
    tearable,
    /** 0.12 CL.9 (lab only; add → null elsewhere): an add-on's palettes (addons.js api.ui.palette): add({ addon, id, title, icon, side, el, onMode(on) }) → { show, hide, remove },
     *  list(addon) → [{ full, title, icon }], show(full). */
    addonPalette: { add: addAddonPalette, list: (addon) => addonPalsOf(addon).map((p) => ({ full: p.full, title: p.title, icon: p.icon, mounted: !!p.mode })), show: showAddonPalette },
    /** 0.10 UI.21 (switch on only; null otherwise): the dock manager of the mounted layout. units(kind) lists the groups that may dock ({ key, label, docked }),
     *  zones() the side zones this page has, dock(key, place) / undock(key) move one, state() what is remembered under cc-ws-dock:<app>:<layout>. */
    get dock() {
      if (!D) return null;
      const H = dockHost();
      return { zones: () => D.zones(), state: () => D.state(), dock: (k, p) => D.dock(k, p), undock: (k) => D.undock(k), collapse: (p, on) => D.collapse(p, on),
        units: (kind) => H.groups(kind).map((g) => ({ key: g.key, label: g.label, docked: D.isDocked(g.key) })), blocks: () => Object.keys(H.blocks),
        // 0.11 (lab; each returns false on /use): Pin, Float, a group's close and its way back, a palette out of its stack
        pin: (k, on = true) => D.pin(k, on), pinned: (k) => D.pinned(k), float: (k, x, y) => D.float(k, x, y), close: (k) => D.close(k), reopen: (k) => D.reopen(k),
        movePalette: (n, to) => D.movePalette(n, to), palMoves: (n) => D.palMoves(n).map((m) => m[2]),
        // 0.17 UI.31 (lab): a palette in a window of its own: which are out, open one (inside a click), bring one back
        palOut: () => [...(P.palettes?.out || [])], palWindow: (n, on = true) => { const w = P.palettes?.wins?.get(n); if (!w) return false; if (on) return !!w.open(); w.back(); return true; } };
    },
    /** Settings › Global › Layout › Arrange your own layout… */
    arrange: () => { if (cur && !guest && editOn()) { document.querySelector('dialog[data-app-settings][open]')?.close(); editor.arrange(true); } else if (!guest && labDock() && arrangeFromBuiltin()) return; else arranger.open(); },
    /** The layout editor (UI.5 / UI.6): arrange mode, undo, reset, the edits the right-click menu makes. */
    editor,
    form: () => (!guest && labDock() ? api.arrange() : arranger.open()),   // 0.11 UI.5 (lab): the WS.25 form is retired into Arrange mode
    /** The layout the page address pins (?workspace=<value>), or null. While it is set a person's pick and an add-on's use() do not change this page. */
    pinned,
    get layout() { return cur ? cur.key : null; }, has: (b) => !!cur?.blocks.has(b), refresh: soon, decide, view: openView,
    notes: () => (cur ? cur.notes.slice() : []),
    /** BK.126: every tool button the layout made (data-ws-command, data-tbx-tool) and whether the app has a typed command behind it
        (the adapter's tool(id, block).built; a click goes to the adapter's run(id, block), never to code of the layout's own). */
    /** 0.10 BK.33: the app's own control behind a layout's tool button (the adapter's source(id, block)), so its tooltip can say what the command's own button says. */
    sourceOf: (id, block) => (A.source ? A.source(id, block) : null) || null,
    buttons: () => all('[data-ws-command], [data-tbx-tool]').map((b) => { const id = b.dataset.wsCommand || b.dataset.tbxTool, block = b.dataset.tbxTool ? 'toolbox' : b.dataset.wsBlock || 'ribbon';
      return { id, block, built: !!(A.tool && A.tool(id, block).built !== false && typeof A.run === 'function'), label: b.getAttribute('aria-label') || b.textContent.trim() }; }),
    /** BK.35: the layout's ribbon, folded to its tab names or open ({on: a ribbon that can fold is mounted, collapsed}); setRibbon(true) folds it (app-fit.js room()). */
    ribbon: () => ({ on: !!(P.ribbon && P.ribbon.o.collapse), collapsed: !!(P.ribbon && collapsed) }),
    setRibbon: (on) => { if (P.ribbon && P.ribbon.o.collapse && !rpop.isOpen()) setCollapsed(!!on); },
    /** What this app can fill (resolveLayout's caps), read only: tools/workspace-check/harvest.mjs records it for the layout checker (2026-11-10). */
    caps: () => { const c = JSON.parse(JSON.stringify(caps())); delete c.tools; delete c.commands; return c; },   // the shape caps.json keeps: tool and command ids are asked for through toolIds()
    toolIds: () => ({ tools: caps().tools, commands: caps().commands }),
    /** Each region and the blocks in it, in DOM order (the conformance test checks the layout's order). */
    order: () => [top, bottom, ...regions.values()].filter(Boolean).map((r) => ({ region: r === top ? 'top' : r === bottom ? 'bottom' : r.dataset.wsRegion,
      blocks: [...r.children].map((n) => n.dataset.wsBlk || (n.classList.contains('ws-toolbar-strip') ? 'toolbar' : null)).filter(Boolean) })),
    inspect: () => ({ layout: cur?.key || null, blocks: cur ? [...cur.blocks.keys()] : [], notes: cur?.notes || [], phone: phone(), view: openView()?.id || null, notice,
      busy: !!state().busy, waiting,
      // the conformance test compares what the adapter says now with what is on screen: the toolbox's tools, the lit commands
      toolbox: P.toolbox ? { said: toolboxData('toolbox').filter((g) => !g.away).flatMap((g) => [...g.tools, ...(g.more || [])].filter((id) => built(id, 'toolbox'))), shown: [...P.toolbox.list.querySelectorAll('[data-tbx-tool]')].map((b) => b.dataset.tbxTool) } : null,
      pressed: A.pressed ? [...new Set(all('[data-ws-command]').map((b) => b.dataset.wsCommand + ' ' + (b.dataset.wsBlock || 'ribbon')))].filter((k) => A.pressed(...k.split(' '))) : [] }),
    notice: () => notice,
    /** Every layout this page offers (Settings lists them): [{key, name, hint, source, ok, error, notes}] */
    layouts() {
      const c = caps();   // read once per list: caps() walks every command's button, and Settings asks for this list each time it opens (it was read once per layout)
      return availableLayouts(cfg).map((x) => ({ key: x.key, source: x.source, ok: x.ok, error: x.error || '', name: x.layout ? layoutName(x.layout) : x.key,
        hint: x.layout ? (x.layout.hintKey && HAS(x.layout.hintKey) ? ST(x.layout.hintKey, { app: cfg.appName || A.app }) : x.layout.description || '') : '',
        notes: x.ok ? F.resolveLayout(x.layout, capsFor(c, x)).notes : [] }));
    },
    /** 0.11 FX.309 / FX.304: the interface styles Settings lists, each with what it leaves out in THIS app: [{ key, name, hint, source, ok, error, notes, cannot: [{key, vars?}], builtin }].
     *  `cannot` is cannotOf(notes) (language keys, said by Settings). `lab` is whether the lab-only styles (the ones that need the dock manager) may be offered: editOn(). */
    styles() { return api.layouts().map((l) => ({ ...l, builtin: l.source === 'builtin', cannot: cannotOf(l.notes) })); },
    lab: () => editOn(),
    /** Settings › Global › Layout › Import: a file's text → stored as file:<id> (≤ LIMITS.files). {ok, key, name, notes, error} */
    importText(text) {
      const r = F.importLayout(text);
      if (!r.ok) return { ok: false, error: r.error, message: T('shell.ws.bad', { why: T('shell.ws.why.' + r.error) }) };
      const files = importedFiles();
      if (!(r.layout.id in files) && Object.keys(files).length >= F.LIMITS.files) return { ok: false, error: 'full', message: T('shell.ws.bad', { why: T('shell.ws.why.full') }) };
      files[r.layout.id] = F.exportLayout(r.layout);
      if (!saveFiles(files)) return { ok: false, error: 'full', message: T('shell.ws.bad', { why: T('shell.ws.why.full') }) };
      const notes = r.dropped.length + F.resolveLayout(r.layout, caps()).notes.length;
      return { ok: true, key: 'file:' + r.layout.id, name: r.layout.name, notes, message: notes ? T('shell.ws.imported.notes', { name: r.layout.name, n: notes }) : T('shell.ws.imported', { name: r.layout.name }) };
    },
    remove(key) { const ref = F.layoutRef(key); if (ref.kind !== 'file') return false; const f = importedFiles(); delete f[ref.id]; saveFiles(f); if (cur?.key === key) window.ccShellWorkspace?.set('standard'); return true; },
    /** The file of a layout (the one in use when key is left out), for Settings › Export. */
    exportText(key) { const k = key || cur?.key; const x = availableLayouts(cfg).find((l) => l.key === k); return x?.ok ? { name: x.layout.id + F.EXT, text: F.exportLayout(x.layout) } : null; },
  };
  if (!guest) {
    window.ccWorkspaceEngine = api;   // the shell's Settings (app-settings.js) may load after the app: it registers this itself then
    if (window.cadcraftDesktop && window.cadcraftDesktop.popups && typeof window.cadcraftDesktop.popups.restore === 'function') import('./app-windows.js').catch(() => { /* no window service: nothing to restore */ });   // 0.11 UI.4: Studio's popups.restore (app-windows.js); a dynamic import, a static one is circular here; inert outside Studio
    window.ccShellWorkspace?.register?.(api);
  }
  window.addEventListener('cc-workspace', () => decide(true));   // a person's pick (Settings › Global › Layout)
  // an add-on layout arrived or left (owner 2026-12-14): if it is the person's choice, put it on (or take it off) now; Settings redraws its list on the same event
  window.addEventListener('cc-workspace-addons', () => { if (cur && AD.mounted() || !!P.menubar) { if (P.menubar) P.menubar.checked = 0; AD.late(); soon(); } });   // VX.3: a block or menu an add-on gave while its layout is on
  window.addEventListener('cc-workspace-addons', () => { const w = wanted(); if (w && F.layoutRef(w).kind === 'addon' && cur?.key !== w) decide(false); else if (cur && F.layoutRef(cur.key).kind === 'addon' && !availableLayouts(cfg).some((x) => x.key === cur.key)) decide(false); });
  window.addEventListener('storage', (e) => { if (e.key === FILES_KEY) decide(); });
  if (window.matchMedia) matchMedia(PHONE).addEventListener?.('change', () => decide());
  decide();
  // UI.3 (studio-10): in Studio, each block that was out when this app window last closed goes back to its own window, on the screen the shell remembers (once each)
  if (!guest) setTimeout(async () => {
    try { const titles = await window.cadcraftDesktop?.popups?.restore?.(); if (Array.isArray(titles)) for (const t of titles) windows.openByTitle(String(t)); } catch (e) { /* not Studio, or nothing to restore */ }
  }, 1200);
  if (editOn() && !guest && new URLSearchParams(location.search).get('arrange') === '1') setTimeout(() => { if (cur) editor.arrange(true); }, 900);   // /developers/layouts › Design it in the app
  return api;
}
