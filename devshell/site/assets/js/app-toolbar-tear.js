/* SPDX-License-Identifier: Apache-2.0 */
/**
 * app-toolbar-tear.js — the classic layout's toolbars in a window of their own (owner 2026-10-30: "Menus need to be able to come off
 * and go into a window … we do that for ribbon and panels … it should be part of cadcraft classic"). In the classic layout
 * (Settings › General › Layout: CadCraft classic = cc-workspace 'standard') each toolbar gets a "…" button in its top corner whose menu
 * moves the bar into a pop-up window (app-workspace-popout.js, as the ribbon, the toolbox and the panels do): the bar's own nodes move,
 * so their handlers and state go along; stylesheets, theme and toolbar style are copied and kept in step; keys there reach the app.
 * "Put the toolbar back", or closing the window, brings it home. Another layout chosen → every bar comes home and the buttons hide.
 *
 * Which bars: the app's main toolbar (`.shell-tb`, every app; app-settings.js marks it) and any bar the app marks `data-shell-tear`
 * (BimCraft's plan Draw bar). Not at phone widths. Loaded by app-shell.inc for dev builds only.
 * A host that mounts an app inside one of its own panels (SuperCad Studio) has no `body > main` for app-panels.js, so it hands the
 * app's pieces over itself (owner 2026-10-30: "need tear-off menu/handle on this layout"): `add(toolbar)` gives the bar its "…",
 * `add(aside, { panel: true })` gives a side panel a grip bar (its name + "…") on top; torn off, the panel's grid column closes.
 *   window.ccToolbarTear = { bars() → [{ el, label, out }], open(i), back(i), add(el, { panel }) }
 */
import { popout, menuButton } from './app-workspace-popout.js';

const T = (key, vars) => (typeof window.ccShellT === 'function' ? window.ccShellT(key, vars) : key);
const classic = () => { try { const v = window.ccShellWorkspace ? window.ccShellWorkspace.get() : localStorage.getItem('cc-workspace'); return !v || v === 'standard'; } catch (e) { return true; } };
const phone = () => !!window.matchMedia?.('(max-width: 760px)').matches;
const appName = () => document.querySelector('.app-bar-name > span:not(.layer-swatch)')?.textContent?.trim() || document.title;

const CSS = `
.shell-tb-tear { position: absolute; top: 1px; right: 1px; z-index: 3; display: flex; }
.shell-tb-tear[hidden] { display: none; }
.shell-tb-tear .ws-popout-menu { width: 1.5rem; height: 1.5rem; padding: 0; border: 1px solid transparent; border-radius: var(--radius, 4px); background: transparent; color: var(--ink-2, #555); line-height: 1; }
.shell-tb-tear .ws-popout-menu:hover, .shell-tb-tear .ws-popout-menu[aria-expanded="true"] { border-color: var(--line, #ccc); background: var(--sheet-2, #f4f4f4); color: var(--ink, #111); }
/* zero specificity: only a bar with no position of its own becomes relative (the "…" corner needs one); BimCraft's Draw bar is
   position: absolute over the plan and must stay so (0.9 fix 2026-11-02: relative dropped it below the plan, y 1112 vs 268) */
:where(.shell-tb-tearable) { position: relative; }
.tb-popout { margin: 0; min-height: 100dvh; background: var(--sheet, #fff); color: var(--ink, #111); }
.tb-popout .ws-popout-box { min-height: 100dvh; }
.shell-tb-tear.shell-grip { position: sticky; top: 0; right: auto; }
.shell-tb-tear.shell-grip[hidden] { display: none; }
.tb-popout .ws-popout-box.tb-panel-box { display: block !important; height: 100dvh; overflow: auto; }
.tb-popout .ws-popout-box > [data-tb-torn][data-tb-panel] { display: block !important; width: auto !important; max-width: none !important; height: auto !important; min-height: 100%; overflow: visible; border: 0; }
.tb-popout .ws-popout-box > [data-tb-torn]:not([data-tb-panel]) { position: relative; display: flex !important; flex-wrap: wrap; width: auto !important; max-width: none !important; height: auto !important; max-height: none !important; margin: 0; inset: auto; }
`;

const bars = [];

function ensureStyle() {
  if (document.getElementById('shell-tb-tear-css')) return;
  const s = document.createElement('style'); s.id = 'shell-tb-tear-css'; s.textContent = CSS;
  document.head.append(s);
}

function mount(el, { panel = false } = {}) {
  if (bars.some((b) => b.el === el)) return;
  ensureStyle();
  const label = el.getAttribute('aria-label') || T(panel ? 'shell.tb.panel.name' : 'shell.tb.name');
  const b = { el, label, pop: null, corner: null };
  b.pop = popout({
    name: (panel ? 'panel-' : 'toolbar-') + (location.pathname.split('/')[2] || 'app') + '-' + bars.length, nodes: [el], cls: 'tb-popout',
    title: () => T('shell.tb.window', { app: appName(), name: label }),
    size: () => { const r = el.getBoundingClientRect(); return panel ? { w: Math.max(320, Math.round(r.width) + 24), h: Math.min(screen.availHeight || 900, Math.max(420, Math.round(r.height) + 40)) } : { w: Math.min(screen.availWidth || 1400, Math.max(360, Math.round(r.width) + 24)), h: Math.min(screen.availHeight || 900, Math.max(120, Math.round(r.height) + 70)) }; },
    onChange: (open) => {
      el.toggleAttribute('data-tb-torn', open);
      if (panel) {
        // the app's own classes on the window's wrapper, so rules written under its root still reach the panel
        if (open && b.pop.box) b.pop.box.className = 'ws-popout-box tb-panel-box ' + (b.host?.className || '');
        closeColumn(b, open);
      }
      window.dispatchEvent(new Event('resize'));   // the drawing takes the room the bar left (or gives it back)
      say(T(open ? 'shell.tb.out' : 'shell.tb.home', { name: label }));
    },
  });
  const menu = menuButton({ t: T, label: T(panel ? 'shell.panels.menu.aria' : 'shell.tb.menu', panel ? { panel: label } : { name: label }),
    backLabel: T(panel ? 'shell.tb.panel.back' : 'shell.tb.back'), isOpen: () => b.pop.isOpen(),
    open: () => { if (!b.pop.open()) say(T('shell.ws.tear.blocked'), true); }, back: () => b.pop.back() });
  if (panel) {
    // a grip bar like app-panels.js draws (.shell-grip): the panel's name, then the "…" menu; in the window it goes along
    b.host = el.parentElement;
    b.side = /-left(\s|$)/.test(el.className) ? 'left' : /-right(\s|$)/.test(el.className) ? 'right' : null;   // as app-panels.js finds panels
    b.corner = document.createElement('div');
    b.corner.className = 'shell-tb-tear shell-grip'; b.corner.setAttribute('data-ws-keep', '');
    const hd = document.createElement('span'); hd.className = 'shell-grip-handle'; hd.style.cursor = 'default';
    hd.innerHTML = '<i class="bi bi-grip-vertical" aria-hidden="true"></i>';
    const nm = document.createElement('span'); nm.className = 'shell-grip-name'; nm.textContent = label;
    hd.append(nm); b.corner.append(hd, menu);
    el.setAttribute('data-tb-panel', '');
    el.prepend(b.corner);
  } else {
    b.corner = document.createElement('div');
    b.corner.className = 'shell-tb-tear'; b.corner.setAttribute('data-ws-keep', '');
    b.corner.append(menu);
    el.classList.add('shell-tb-tearable');
    el.append(b.corner);
  }
  bars.push(b);
  apply();
}

/** A torn-off side panel leaves its grid column empty: close it (a -left panel = the first column, -right = the last) while it is out. */
function closeColumn(b, open) {
  const host = b.host;
  if (!host || !b.side) return;
  if (open && !host.__tbCols) {
    const cols = getComputedStyle(host).gridTemplateColumns.split(' ').filter(Boolean);
    if (cols.length !== 3) return;   // only the usual "left | drawing | right" grid
    host.__tbCols = { inline: host.style.gridTemplateColumns, widths: cols };
  }
  const st = host.__tbCols;
  if (!st) return;
  const out = (side) => bars.some((x) => x.host === host && x.side === side && x.pop.isOpen());
  const l = out('left'), r = out('right');
  if (!l && !r) { host.style.gridTemplateColumns = st.inline; delete host.__tbCols; return; }
  host.style.gridTemplateColumns = `${l ? '0px' : st.widths[0]} minmax(0, 1fr) ${r ? '0px' : st.widths[2]}`;
}

/** A short message through the shell's screen announcer (as the workspace's tear-offs say theirs). */
const say = (text) => window.ccShellScreen?.say?.(text);

function scan() {
  const main = document.getElementById('main');
  if (!main) return;
  const found = [main.querySelector('.shell-tb'), ...main.querySelectorAll('[data-shell-tear]')].filter(Boolean);
  for (const el of found) mount(el);
  apply();
}

/** Show the buttons in the classic layout only; any other layout brings every bar home first. */
function apply() {
  const on = classic() && !phone();
  for (const b of bars) {
    if (!on && b.pop.isOpen()) b.pop.back();
    b.corner.hidden = !on;
  }
}

window.addEventListener('cc-workspace', () => setTimeout(apply, 0));
window.matchMedia?.('(max-width: 760px)').addEventListener?.('change', apply);
// the toolbar is marked by app-settings.js and some bars appear only once a drawing opens: look again a few times, then on changes
const start = () => { scan(); setTimeout(scan, 600); setTimeout(scan, 2500); };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
// closing L.1 2026-11-01: a layout switch (Settings › Layout) made this observer and the workspace engine feed each other on every app with one bar,
// the page hung. Look again at most once per 100 ms, and at most 40 times in any 5 s, so it can never starve the page.
let scanQueued = false, scanBudget = 40;
setInterval(() => { scanBudget = 40; }, 5000);
new MutationObserver(() => { if (bars.length >= 2 || scanQueued || scanBudget <= 0) return; scanQueued = true; setTimeout(() => { scanQueued = false; scanBudget--; scan(); }, 100); }).observe(document.getElementById('main') || document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] });

window.ccToolbarTear = {
  bars: () => bars.map((b) => ({ el: b.el, label: b.label, out: b.pop.isOpen(), shown: !b.corner.hidden })),
  open: (i = 0) => bars[i]?.pop.open() ?? false,
  back: (i = 0) => bars[i]?.pop.back(),
  add: (el, opts) => { if (el) mount(el, opts); },
  /** The bars that are in a window right now. An app that updates its buttons with root.querySelectorAll (pressed, disabled) must look in
   *  these too, or a torn-off bar never shows which tool is on (0.9 fix 2026-11-02: ModelCraft, MarkupCraft, CivilCraft). */
  torn: () => bars.filter((b) => b.pop.isOpen()).map((b) => b.el),
  /** root.querySelectorAll(sel) plus the same selector in every torn-off bar (one page = one app, so its bars are the app's), as an array. */
  all: (root, sel) => [...root.querySelectorAll(sel), ...bars.filter((b) => b.pop.isOpen() && !root.contains(b.el)).flatMap((b) => [...(b.el.matches(sel) ? [b.el] : []), ...b.el.querySelectorAll(sel)])],
};
