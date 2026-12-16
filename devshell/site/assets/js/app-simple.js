/* SPDX-License-Identifier: Apache-2.0 */
/**
 * app-simple.js: the Simple layout's small shell support (0.12 DC.128; Discord #suggest-a-craft 2026-11-14: "a simple UI mode for all apps").
 *
 * The Simple layout is DATA: ONE file for every app, assets/workspaces/simple.ccworkspace.json (it was eight simple-<app> files until 2026-12-03; layout format v2: the title bar with the brand mark, a toolbox column that
 * lists the 10 to 20 tools a first-time user needs, the options bar, one panel, the status line). This module is the part data cannot say:
 *   - the "Show all tools" button at the top of the toolbox column: it returns to the layout the person had before (remembered by the engine when
 *     they pick Simple, localStorage cc-simple-prev:<app>; "standard" when there was none) and says so in the status line;
 *   - the stylesheet app-simple.css (big buttons with text labels, the app's own command line kept reachable but not shown).
 * The engine imports this file only when the layout "simple" is entered, and calls the returned function when it is left.
 * Nothing here knows an app: the tool lists live in the layout file, one list per app (toolbox.tools.byApp).
 *
 *   simpleMode({ app, T, say, setLayout, prev }) -> off()
 */
export const ID = 'simple';
/** The Simple layout, by its id or by one of the per-app names it had in 0.12 (a stored way back may still hold one). */
export const isSimple = (key) => typeof key === 'string' && (key === ID || key.startsWith(ID + '-'));
const prevKey = (app) => 'cc-simple-prev:' + app;
/** The layout to go back to: what the engine stored, else the standard one. A simple layout is never its own way back. */
export function backTo(read) {
  let v = null;
  try { v = read(); } catch (e) { v = null; }
  return typeof v === 'string' && v && !isSimple(v) && /^(standard|file:[a-z][a-z0-9-]{1,39}|addon:[a-z0-9][a-z0-9.-]{1,79}|[a-z][a-z0-9-]{1,39})$/.test(v) ? v : 'standard';
}
/** Remember the layout a person leaves for Simple (the engine calls this when they ask for one). */
export function remember(app, key) {
  try { if (!isSimple(key)) localStorage.setItem(prevKey(app), key || 'standard'); } catch (e) { /* this page only */ }
}

export function simpleMode({ app, T, say, setLayout }) {
  if (!document.getElementById('cc-app-simple-css')) {
    const l = document.createElement('link'); l.id = 'cc-app-simple-css'; l.rel = 'stylesheet';
    l.href = new URL('../css/app-simple.css', import.meta.url).href; document.head.append(l);
  }
  const box = document.querySelector('[data-ws-blk="toolbox"]');
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'simple-all'; btn.setAttribute('data-simple-all', '');
  btn.title = T('shell.simple.all.title');
  const ic = document.createElement('i'); ic.className = 'bi bi-grid-3x3-gap'; ic.setAttribute('aria-hidden', 'true');
  const tx = document.createElement('span'); tx.textContent = T('shell.simple.all');
  btn.append(ic, tx);
  btn.addEventListener('click', () => {
    const to = backTo(() => localStorage.getItem(prevKey(app)));
    say(T('shell.simple.back'), false);
    setLayout(to);
  });
  if (box) { const head = box.querySelector('.tbx-head'); if (head) head.after(btn); else box.prepend(btn); }
  return function off() { btn.remove(); };
}
