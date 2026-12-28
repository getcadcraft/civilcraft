/* SPDX-License-Identifier: Apache-2.0 */
/**
 * app-nodes.js — the node graph panel (0.8 round 3, nodes_PART_3; DC.54), shared by every host (ModelCraft, PartCraft, SuperCad Studio).
 * It draws and edits a cc-nodes graph; the graph, the maths and the script form are lib/nodes (a byte copy sits in each host's dev/nodes/).
 * Nothing here knows the host: the host hands in the engine, its words, and what to do with the result.
 *
 *   const { mountNodesPanel } = await import('/assets/js/app-nodes.js');
 *   const p = mountNodesPanel({ box, E, t, data, onChange(json, label), onResult(res) })
 *     box     an element to fill          E   the cc-nodes module (./nodes/index.js)       t(key, vars) → text
 *     data    the saved graph (the file's data, or null)
 *     onChange(json, label)   after every edit (one undo step each): the host saves `json` in the file
 *     onResult(res)           after every evaluation: res = Evaluator.run() — the host draws res.shown and may list res.errors as Problems
 *     engineUrl               the page's address of the mesh engine, so the workers can run the solid Booleans too (MW.1421; may be left out)
 *   p.graph · p.result · p.set(json) · p.undo() · p.redo() · p.fit() · p.evaluate() · p.script() · p.dispose()
 *   p.selected · p.dragStart(id) · p.dragSet(port, comp, value) · p.dragEnd(commit)   a value dragged in the 3D view: shown live, one undo step
 * Wires: drag from an output dot to an input dot (green = fits, red = the reason in the tooltip); drag from a wired input to move or drop it.
 * Repeat zone (MW.128): one palette entry adds the pair, a tinted frame is drawn round the zone and the end says how many passes ran. All of it
 *   is behind ZONES: the released editions load this same file with an older cc-nodes that has no zones.
 * Long solves (MW.886): a solve that does not finish at once shows "Working out: n of m nodes" and a Stop button (Esc too); an edit starts it
 *   again, a drag in the 3D view lets it finish first. p.result stays the last finished one until the new one is whole. Behind SOLVES, as the
 *   released editions' older cc-nodes has only run().
 * Keys: Delete removes the selected node; Ctrl+Z / Ctrl+Y undo / redo; the palette's Enter adds the first match; Esc stops a long solve.
 */
const CSS = new URL('../css/app-nodes.css', import.meta.url).href;   // FX.43: beside this module, so a packed page (any folder) finds it; on the site it is /assets/css/app-nodes.css as before
const CORES_KEY = 'cc-nodes-cores', LINE_AFTER = 250;   // ms of solving before the progress line shows
/** What "Cores to use" may be here: 1 up to one less than the browser reports (16 at most). The default is all of those (MW.1421); with an
 *  older cc-nodes (the released editions load this file too) it stays the smaller of 4 and that. */
function coreChoice(all) {
  const most = Math.max(1, Math.min(16, (globalThis.navigator?.hardwareConcurrency || 2) - 1));
  let saved = 0;
  try { saved = Math.trunc(+localStorage.getItem(CORES_KEY)) || 0; } catch { /* no storage here */ }
  return { most, now: saved >= 1 ? Math.min(saved, most) : all ? most : Math.min(4, most) };
}
const W = 192, HEAD = 28, ROW = 26.4;   // canvas units (a 16px canvas: 12em, 1.75em, 1.65em)

function el(tag, attrs = {}, kids = []) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (v === true) e.setAttribute(k, ''); else if (v !== false && v != null) e.setAttribute(k, v); }
  e.append(...kids.flat().filter((x) => x != null));
  return e;
}
const svgEl = (tag, attrs = {}) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };

export function mountNodesPanel({ box, E, t, data = null, onChange = () => {}, onResult = () => {}, onView = () => {}, isSwipe = null, engineUrl = null }) {
  if (!document.querySelector('link[data-nodes-css]')) { const l = el('link', { rel: 'stylesheet', href: CSS, 'data-nodes-css': '' }); document.head.append(l); }
  const { Graph, Evaluator, BY_ID, LIBRARY, CATEGORIES } = E;
  const ZONES = typeof Graph.prototype.addZone === 'function';
  const insOf = (d) => d.ins.filter((p) => !p.hidden);
  let g = Graph.fromJSON(data), ev = new Evaluator(g), res = { values: {}, errors: {}, shown: [], order: [] };
  let sel = null, view = { x: 40, y: 40, k: 1 }, undo = [], redo = [], pending = null, raf = 0, scripting = false, dead = false;
  let preview = null;   // a value being dragged in the 3D view: { id, before, params }
  const SOLVES = typeof Evaluator.prototype.solve === 'function';
  const cores = coreChoice(!!E.estimateMs), pool = SOLVES && E.Pool ? new E.Pool({ size: cores.now, engineUrl }) : null;
  let running = null, again = false, stopped = false, idle = [];   // the solve under way: { ctl, line, timer, at }
  const dom = new Map();   // node id → { root, foot, ports }
  const tr = (key, vars, fallback) => { const s = t(key, vars); return s === key && fallback !== undefined ? fallback : s; };
  const nodeName = (d) => tr('nodes.n.' + d.id, null, d.en);
  const portName = (p) => tr('nodes.p.' + p.name, null, p.name.replace(/_/g, ' '));
  const errText = (e) => tr(e.code, e.vars, e.code);

  // ---- layout -------------------------------------------------------------------------------------------------------------
  const root = el('div', { class: 'nd', 'data-nodes': '' });
  const bar = el('div', { class: 'nd-bar', role: 'toolbar', 'aria-label': t('nodes.title') });
  const bUndo = el('button', { class: 'nd-btn', type: 'button', text: t('nodes.undo'), 'data-nd-act': 'undo' }), bRedo = el('button', { class: 'nd-btn', type: 'button', text: t('nodes.redo'), 'data-nd-act': 'redo' });
  const bTidy = el('button', { class: 'nd-btn', type: 'button', text: t('nodes.tidy'), 'data-nd-act': 'tidy' }), bFit = el('button', { class: 'nd-btn', type: 'button', text: t('nodes.fit'), 'data-nd-act': 'fit' });
  const bClear = el('button', { class: 'nd-btn', type: 'button', text: t('nodes.clear'), 'data-nd-act': 'clear' }), bScript = el('button', { class: 'nd-btn', type: 'button', text: t('nodes.script'), 'data-nd-act': 'script', 'aria-pressed': 'false' });
  let coreBox = null;
  if (pool && cores.most > 1) {
    const pickCores = el('select', { 'data-nd-cores': '' }, Array.from({ length: cores.most }, (_, k) => el('option', { value: String(k + 1), text: String(k + 1) })));
    pickCores.value = String(cores.now);
    pickCores.addEventListener('change', () => {
      if (+pickCores.value === pool.size) return;   // nothing changed: the workers that are running are kept
      pool.stop(); pool.size = +pickCores.value; pool.dispose();
      try { localStorage.setItem(CORES_KEY, pickCores.value); } catch { /* kept for this window only */ }
      flash(pool.size === 1 ? t('nodes.cores.one') : t('nodes.cores.many', { n: pool.size }), true);
      if (running) evaluate();
    });
    coreBox = el('label', { class: 'nd-cores', title: t('nodes.cores.title') }, [el('span', { text: t('nodes.cores') }), pickCores]);
  }
  bar.append(bUndo, bRedo, bTidy, bFit, bClear, el('span', { class: 'nd-sp' }), ...(coreBox ? [coreBox] : []), bScript);
  // its own line, kept as it is while the status line below is rewritten, so a press on Stop is never lost
  const solveText = el('span', { 'aria-live': 'polite' });
  const bStop = el('button', { class: 'nd-btn', type: 'button', text: t('nodes.solve.stop'), 'data-nd-act': 'stop' });
  const bAgain = el('button', { class: 'nd-btn', type: 'button', text: t('nodes.solve.again'), 'data-nd-act': 'again' });
  const solveLine = el('div', { class: 'nd-solve', 'data-nd-solve': '', hidden: true }, [solveText, bStop, bAgain]);
  const pal = el('div', { class: 'nd-pal' });
  const search = el('input', { class: 'nd-search', type: 'search', placeholder: t('nodes.search'), 'aria-label': t('nodes.search') });
  const list = el('div', { class: 'nd-list' });
  pal.append(search, list);
  const vp = el('div', { class: 'nd-view', tabindex: '0', role: 'application', 'aria-label': t('nodes.hint') });
  const world = el('div', { class: 'nd-world' });
  const wires = svgEl('svg', { class: 'nd-wires' });
  world.append(wires);
  const empty = el('div', { class: 'nd-empty', text: t('nodes.empty') });
  vp.append(world, empty);
  const main = el('div', { class: 'nd-main' }, [pal, vp]);
  const status = el('div', { class: 'nd-status', 'aria-live': 'polite' });
  const scriptBox = el('div', { class: 'nd-script', hidden: true });
  const ta = el('textarea', { spellcheck: 'false', 'aria-label': t('nodes.script') });
  const sErr = el('p', { class: 'nd-err', role: 'alert' });
  const sBar = el('div', { class: 'nd-bar' }, [el('button', { class: 'nd-btn', type: 'button', text: t('nodes.script.apply'), 'data-nd-act': 'apply' }), el('button', { class: 'nd-btn', type: 'button', text: t('nodes.script.close'), 'data-nd-act': 'back' })]);
  scriptBox.append(ta, sErr, sBar);
  root.append(bar, main, scriptBox, solveLine, status);
  box.replaceChildren(root);

  function buildPalette(q = '') {
    list.replaceChildren();
    const needle = q.trim().toLowerCase();
    for (const c of CATEGORIES) {
      const items = LIBRARY.filter((d) => d.cat === c && !d.zone && (!needle || nodeName(d).toLowerCase().includes(needle) || d.id.includes(needle.replace(/\s+/g, '_'))));
      // the two zone nodes are one entry: they are added together, paired
      const zone = ZONES && c === 'loop' && (!needle || t('nodes.zone.add').toLowerCase().includes(needle) || 'repeat zone'.includes(needle));
      if (!items.length && !zone) continue;
      list.append(el('div', { class: 'nd-cat', text: tr('nodes.cat.' + c, null, c) }));
      for (const d of items) list.append(el('button', { class: 'nd-add', type: 'button', text: nodeName(d), 'data-nd-add': d.id, title: 'nd_' + d.id }));
      if (zone) list.append(el('button', { class: 'nd-add', type: 'button', text: t('nodes.zone.add'), 'data-nd-zone': '', title: t('nodes.zone.hint') }));
    }
  }
  buildPalette();

  // ---- the graph on screen --------------------------------------------------------------------------------------------------
  const nodeH = (d) => HEAD + Math.max(insOf(d).length, d.outs.length) * ROW + 22 + (d.zone === 'end' ? 36 : 0);   // the Repeat end's read-out takes three lines
  const anchor = (id, port, out) => {
    const n = g.node(id), d = BY_ID[n.type], k = (out ? d.outs : insOf(d)).findIndex((p) => p.name === port);
    return [n.pos[0] + (out ? W : 0), n.pos[1] + HEAD + k * ROW + ROW / 2];
  };
  const applyView = () => { world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.k})`; };

  function field(node, p) {
    const cur = node.params[p.name] !== undefined ? node.params[p.name] : (p.def instanceof Float64Array ? [...p.def] : p.def);
    const commit = (v) => { try { edit(t('nodes.undo.label') + ': ' + nodeName(BY_ID[node.type]), () => g.setParam(node.id, p.name, v)); } catch (e) { flash(errText(e)); render(); } };
    const stop = (e) => e.stopPropagation();
    if (p.type === 'point' || p.type === 'vector') {
      const wrap = el('div', { class: 'nd-xyz' });
      const ins = ['x', 'y', 'z'].map((a, k) => {
        const i = el('input', { class: 'nd-field', type: 'number', step: 'any', value: String(cur[k]), 'aria-label': portName(p) + ' ' + a, 'data-nd-port': p.name, 'data-nd-k': k });
        i.addEventListener('change', () => { const v = [...(node.params[p.name] || cur)]; v[k] = i.value === '' ? NaN : Number(i.value); commit(v); });
        i.addEventListener('pointerdown', stop); i.addEventListener('keydown', stop);
        return i;
      });
      wrap.append(...ins); return wrap;
    }
    if (p.type === 'bool') {
      const i = el('input', { type: 'checkbox', 'aria-label': portName(p) }); i.checked = !!cur;
      i.addEventListener('change', () => commit(i.checked)); i.addEventListener('pointerdown', stop); return i;
    }
    if (p.type === 'number') {
      const i = el('input', { class: 'nd-field', type: 'number', step: p.step || 'any', value: String(cur), 'aria-label': portName(p), 'data-nd-port': p.name });
      if (p.min !== undefined) i.min = p.min; if (p.max !== undefined) i.max = p.max;
      i.addEventListener('change', () => commit(i.value === '' ? NaN : Number(i.value))); i.addEventListener('pointerdown', stop); i.addEventListener('keydown', stop); return i;
    }
    if (p.type === 'text') {
      const i = el('input', { class: 'nd-field', type: 'text', value: String(cur ?? ''), 'aria-label': portName(p) });
      i.addEventListener('change', () => commit(i.value)); i.addEventListener('pointerdown', stop); i.addEventListener('keydown', stop); return i;
    }
    return null;
  }

  function render() {
    if (dead) return;
    for (const { root: r } of dom.values()) r.remove();
    dom.clear();
    for (const node of g.nodes) {
      const d = BY_ID[node.type], ins = insOf(d), rows = Math.max(ins.length, d.outs.length);
      const eye = el('button', { class: 'nd-ico' + (node.show ? ' is-on' : ''), type: 'button', 'data-nd-eye': node.id, title: node.show ? t('nodes.hide') : t('nodes.show'), 'aria-pressed': String(!!node.show), 'aria-label': node.show ? t('nodes.hide') : t('nodes.show'), text: node.show ? '●' : '○' });
      const del = el('button', { class: 'nd-ico', type: 'button', 'data-nd-del': node.id, title: t('nodes.delete'), 'aria-label': t('nodes.delete'), text: '×' });
      const head = el('div', { class: 'nd-head', 'data-nd-drag': node.id }, [el('span', { class: 'nd-title', text: nodeName(d), title: 'nd_' + d.id }), eye, del]);
      const nodeEl = el('div', { class: 'nd-node' + (sel === node.id ? ' is-sel' : ''), 'data-nd-node': node.id, style: `left:${node.pos[0]}px;top:${node.pos[1]}px;height:${nodeH(d)}px` }, [head]);
      const foot = el('div', { class: 'nd-foot' + (d.zone === 'end' ? ' is-zone' : '') });
      for (let k = 0; k < rows; k++) {
        const row = el('div', { class: 'nd-row' }), pi = ins[k], po = d.outs[k];
        const left = el('div', { class: 'nd-in' }), right = el('div', { class: 'nd-out' });
        if (pi) {
          const wired = g.wiresInto(node.id, pi.name).length > 0;
          left.append(el('span', { class: 'nd-lbl', text: portName(pi), title: portName(pi) }));
          if (!wired) { const f = field(node, pi); if (f) left.append(f); }
          row.append(el('span', { class: 'nd-port in' + (wired ? ' wired' : '') + (pi.list || pi.multi ? ' list' : ''), 'data-nd-in': node.id + '|' + pi.name, title: portName(pi) + ' · ' + pi.type + (pi.unit && pi.unit !== '*' ? ' (' + pi.unit + ')' : '') }));
        }
        if (po) {
          right.append(el('span', { class: 'nd-lbl', text: portName(po), title: portName(po) }));
          row.append(el('span', { class: 'nd-port out' + (po.list ? ' list' : ''), 'data-nd-out': node.id + '|' + po.name, title: portName(po) + ' · ' + po.type + (po.list ? ' (list)' : '') }));
        }
        row.prepend(left, right);
        nodeEl.append(row);
      }
      nodeEl.append(foot);
      world.append(nodeEl);
      dom.set(node.id, { root: nodeEl, foot });
    }
    empty.hidden = g.nodes.length > 0;
    drawWires(); readouts(); applyView();
    bUndo.disabled = !undo.length; bRedo.disabled = !redo.length;
    onView();
  }
  function wirePath(a, b) { const dx = Math.max(40, Math.abs(b[0] - a[0]) / 2); return `M${a[0]},${a[1]} C${a[0] + dx},${a[1]} ${b[0] - dx},${b[1]} ${b[0]},${b[1]}`; }
  function drawWires() {
    wires.replaceChildren();
    drawZones();
    for (const w of g.wires) {
      const a = anchor(w.from.node, w.from.port, true), b = anchor(w.to.node, w.to.port, false);
      wires.append(svgEl('path', { class: 'nd-wire' + (res.errors[w.from.node] ? ' is-error' : ''), d: wirePath(a, b) }));
    }
    if (pending) wires.append(svgEl('path', { class: 'nd-wire is-pending' + (pending.bad ? ' is-bad' : ''), d: wirePath(pending.from, pending.to) }));
  }
  /** A tinted frame round each Repeat zone (its start, what runs inside it and its end), behind the nodes. */
  function drawZones() {
    for (const x of world.querySelectorAll('.nd-zone')) x.remove();
    if (!ZONES) return;
    for (const z of g.zones().pairs) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const id of [z.start, ...z.members, z.end]) { const n = g.node(id); x0 = Math.min(x0, n.pos[0]); y0 = Math.min(y0, n.pos[1]); x1 = Math.max(x1, n.pos[0] + W); y1 = Math.max(y1, n.pos[1] + nodeH(BY_ID[n.type])); }
      world.prepend(el('div', { class: 'nd-zone', 'data-nd-frame': z.start, style: `left:${x0 - 14}px;top:${y0 - 30}px;width:${x1 - x0 + 28}px;height:${y1 - y0 + 44}px` }, [el('span', { class: 'nd-zone-name', text: t('nodes.zone.add') })]));
    }
  }
  /** What the Repeat end says: how many passes ran and what ended the run. */
  function zoneText(info) {
    const num = (x) => String(+(+x).toPrecision(6));
    if (info.stop === 'tolerance') return t('nodes.zone.tolerance', { n: info.passes, tol: num(info.tolerance) });
    if (info.stop === 'cap') return t('nodes.zone.cap', { n: info.passes });
    return info.passes === 1 ? t('nodes.zone.pass') : t('nodes.zone.passes', { n: info.passes });
  }
  function readouts() {
    let bad = 0;
    for (const node of g.nodes) {
      const h = dom.get(node.id); if (!h) continue;
      const err = res.errors[node.id], d = BY_ID[node.type];
      h.root.classList.toggle('has-error', !!err && !err.upstream);
      h.foot.classList.toggle('is-error', !!err);
      if (err) { h.foot.textContent = errText(err); h.foot.title = h.foot.textContent; if (!err.upstream) bad++; }
      else if (res.values[node.id]) {
        const v = res.values[node.id], info = d.zone === 'end' ? res.zones?.[node.id] : null;
        // a zone's unused slots hold nothing and are not read out; the end's own count is in its sentence
        const outs = d.outs.filter((o) => v[o.name] !== undefined && !(info && o.name === 'passes'));
        const text = outs.map((o) => (d.zone ? portName(o) + ': ' : '') + E.brief(v[o.name])).join(' · ');
        h.foot.textContent = info ? zoneText(info) + ' · ' + text : text;
        h.foot.title = h.foot.textContent;
        if (info) {   // point at the read-out to see what each pass made
          for (const o of outs) {
            if (!o.name.startsWith('all') || !v[o.name].length) continue;
            const some = v[o.name].slice(0, 20).map((x) => E.brief(x)).join(', ');
            h.foot.title += '\n' + portName(o) + ': ' + some + (v[o.name].length > 20 ? ', …' : '');
          }
        }
      }
      else h.foot.textContent = '';
    }
    status.replaceChildren(el('span', { text: t('nodes.stats', { nodes: g.nodes.length, wires: g.wires.length }) }));
    if (bad) status.append(el('span', { class: 'is-error', text: bad + ' ⚠' }));
    if (g.dropped.length) status.append(el('span', { class: 'is-error', text: t('nodes.dropped', { n: g.dropped.length }) }));
    if (flashText) status.append(el('span', { class: flashNote ? 'is-note' : 'is-error', role: flashNote ? 'status' : 'alert', text: flashText }));
  }
  let flashText = '', flashTimer = 0, flashNote = false;
  function flash(text, note = false) { flashText = text; flashNote = note; clearTimeout(flashTimer); flashTimer = setTimeout(() => { flashText = ''; readouts(); }, note ? 8000 : 4000); readouts(); }

  // ---- evaluation and editing -----------------------------------------------------------------------------------------------
  function accept(out) {
    res = out;
    readouts(); drawWires();
    onResult(res);
    onView();
  }
  /** Evaluate the graph as it is now. A long one goes on after this returns; `res` is then the last finished one until it is done.
   *  wait = let a solve under way finish first (a value being dragged would otherwise start it over for ever). */
  function evaluate({ wait = false } = {}) {
    if (dead) return res;
    if (!SOLVES) { accept(ev.run()); return res; }
    if (running && wait) { again = true; return res; }
    const since = running?.at;
    cancel();
    stopped = false; again = false;
    const ctl = new AbortController(), job = { ctl, at: since || performance.now(), state: null, timer: 0 };
    const out = ev.solve({ signal: ctl.signal, pool, onProgress: (p) => { job.state = p; if (!solveLine.hidden) solveWords(p); } });
    if (!(out instanceof Promise)) { solveShow(); accept(out); settled(); return res; }
    running = job;
    job.timer = setTimeout(solveShow, Math.max(0, LINE_AFTER - (performance.now() - job.at)));
    window.addEventListener('keydown', onEsc, true);
    solveShow();
    out.then((r) => {
      if (running !== job) return;
      const more = again;
      cancel({ workers: false }); again = false; solveShow();
      if (r) accept(r);
      if (more) evaluate(); else settled();
    }, (e) => { if (running !== job) return; cancel(); solveShow(); settled(); flash(errText({ code: 'nodes.err.failed', vars: { message: String(e && e.message || e) } })); });
    return res;
  }
  /** Drop the solve under way (its workers end too unless they have all answered). */
  function cancel({ workers = true } = {}) {
    if (!running) return;
    running.ctl.abort(); clearTimeout(running.timer); running = null;
    if (workers) pool?.stop();
    window.removeEventListener('keydown', onEsc, true);
  }
  /** The person's Stop: the last finished result stays. */
  function stop() {
    if (!running) return false;
    cancel(); again = false; stopped = true;
    solveShow(); settled();
    return true;
  }
  function settled() { for (const done of idle.splice(0)) done(res); }
  function solveWords(p) {
    let text = t('nodes.solve.line', { done: p?.done ?? 0, total: p?.total ?? g.nodes.length });
    if (p?.of) text += ' · ' + t('nodes.solve.pass', { pass: p.pass, of: p.of });
    solveText.textContent = text;
  }
  function solveShow() {
    const busy = !!running && performance.now() - running.at >= LINE_AFTER - 5;
    solveLine.hidden = !busy && !stopped;
    solveLine.classList.toggle('is-stopped', stopped);
    bStop.hidden = !busy; bAgain.hidden = !stopped;
    if (stopped) solveText.textContent = t('nodes.solve.stopped'); else if (busy) solveWords(running.state);
  }
  function onEsc(e) {
    if (e.key !== 'Escape' || !root.getClientRects().length) return;   // a window that is closed leaves Esc to the app
    e.preventDefault(); e.stopImmediatePropagation();
    stop();
  }
  const later = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; evaluate({ wait: !!preview }); }); };
  const snap = () => JSON.stringify(g.toJSON());
  /** One undoable change: fn edits the graph; if it throws nothing is kept. */
  function edit(label, fn, { redraw = true } = {}) {
    dragEnd(false);
    const before = snap();
    try { fn(); } catch (e) { g = Graph.fromJSON(JSON.parse(before)); ev = new Evaluator(g); flash(errText(e)); render(); return false; }
    if (snap() === before) return false;
    undo.push({ json: before, label }); if (undo.length > 200) undo.shift(); redo = [];
    ev = keepCache(ev, g);
    if (redraw) render();
    onChange(g.toJSON(), label);
    later();
    return true;
  }
  function keepCache(old, graph) { old.g = graph; return old; }   // the evaluator's cache is keyed by node id and signature, so it survives edits
  function load(json) { preview = null; g = Graph.fromJSON(json); ev = new Evaluator(g); sel = null; render(); evaluate(); }
  // ---- a value dragged in the 3D view (openNodesWindow's handles): the graph follows at once, nothing is kept until the drag ends ------
  function dragStart(id) {
    dragEnd(false);
    if (vp.contains(document.activeElement)) document.activeElement.blur?.();   // a number still being typed is committed first
    const n = g.node(id); if (!n) return false;
    preview = { id, before: snap(), params: JSON.parse(JSON.stringify(n.params)) };
    return true;
  }
  function dragSet(port, comp, value) {
    const node = preview && g.node(preview.id); if (!node) return false;
    let v = value;
    if (comp !== null && comp !== undefined) { const p = BY_ID[node.type].ins.find((x) => x.name === port); v = [...(node.params[port] ?? p.def)]; v[comp] = value; }
    g.setParam(node.id, port, v);
    const box = dom.get(node.id)?.root.querySelector(`[data-nd-port="${port}"]` + (comp !== null && comp !== undefined ? `[data-nd-k="${comp}"]` : ''));
    if (box) box.value = String(value);
    later();
    return true;
  }
  function dragEnd(commit) {
    if (!preview) return;
    const { id, before, params } = preview, node = g.node(id);
    preview = null;
    if (!node) return;
    if (!commit) { node.params = params; render(); evaluate(); return; }
    if (snap() === before) return;
    undo.push({ json: before, label: t('nodes.undo.label') + ': ' + nodeName(BY_ID[node.type]) }); if (undo.length > 200) undo.shift(); redo = [];
    render(); onChange(g.toJSON(), undo[undo.length - 1].label); evaluate();
  }
  function step(from, to) {
    dragEnd(false);
    const e = from.pop(); if (!e) return;
    to.push({ json: snap(), label: e.label });
    g = Graph.fromJSON(JSON.parse(e.json)); ev = SOLVES ? keepCache(ev, g) : new Evaluator(g); sel = g.node(sel) ? sel : null;   // what did not change is not worked out again
    render(); onChange(g.toJSON(), e.label); later();
  }
  function addNode(type, at = null) {
    const rect = vp.getBoundingClientRect();
    const c = at || [(rect.width / 2 - view.x) / view.k - W / 2 + (g.nodes.length % 5) * 18, (rect.height / 3 - view.y) / view.k + (g.nodes.length % 5) * 18];
    let id = null;
    edit(t('nodes.undo.label') + ': ' + nodeName(BY_ID[type]), () => { id = g.add(type, { pos: c }); });
    if (id) { sel = id; render(); }
  }

  function addZone(at = null) {
    const rect = vp.getBoundingClientRect();
    const c = at || [(rect.width / 2 - view.x) / view.k - 330 + (g.nodes.length % 5) * 18, (rect.height / 5 - view.y) / view.k + (g.nodes.length % 5) * 18];
    let z = null;
    edit(t('nodes.undo.label') + ': ' + t('nodes.zone.add'), () => { z = g.addZone(c); });
    if (z) { sel = z.start; render(); fit(); }
    return z;
  }

  // ---- pointer work ---------------------------------------------------------------------------------------------------------
  const toWorld = (e) => { const r = vp.getBoundingClientRect(); return [(e.clientX - r.left - view.x) / view.k, (e.clientY - r.top - view.y) / view.k]; };
  let drag = null;
  vp.addEventListener('pointerdown', (e) => {
    const out = e.target.closest('[data-nd-out]'), inn = e.target.closest('[data-nd-in]'), head = e.target.closest('[data-nd-drag]');
    if (e.target.closest('button,input')) return;
    vp.focus({ preventScroll: true });
    if (out) {
      const [node, port] = out.dataset.ndOut.split('|');
      pending = { from: anchor(node, port, true), to: toWorld(e), src: { node, port }, bad: false };
      drag = { kind: 'wire' }; vp.setPointerCapture(e.pointerId); e.preventDefault(); return;
    }
    if (inn) {   // pick up the wire that ends here (moves it); an empty input does nothing
      const [node, port] = inn.dataset.ndIn.split('|');
      const ws = g.wiresInto(node, port), w = ws[ws.length - 1];
      if (!w) return;
      edit(t('nodes.undo.label'), () => g.disconnect({ node, port }, w.from));
      pending = { from: anchor(w.from.node, w.from.port, true), to: toWorld(e), src: w.from, bad: false };
      drag = { kind: 'wire' }; vp.setPointerCapture(e.pointerId); e.preventDefault(); return;
    }
    if (head) {
      const id = head.dataset.ndDrag, n = g.node(id), p = toWorld(e);
      sel = id; for (const [k, h] of dom) h.root.classList.toggle('is-sel', k === id); onView();
      drag = { kind: 'node', id, dx: p[0] - n.pos[0], dy: p[1] - n.pos[1], start: n.pos.slice(), moved: false };
      vp.setPointerCapture(e.pointerId); e.preventDefault(); return;
    }
    const nodeEl = e.target.closest('[data-nd-node]');
    if (nodeEl) { sel = nodeEl.dataset.ndNode; for (const [k, h] of dom) h.root.classList.toggle('is-sel', k === sel); onView(); return; }
    sel = null; for (const h of dom.values()) h.root.classList.remove('is-sel'); onView();
    drag = { kind: 'pan', x: e.clientX - view.x, y: e.clientY - view.y }; vp.classList.add('is-pan'); vp.setPointerCapture(e.pointerId);
  });
  vp.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (drag.kind === 'pan') { view.x = e.clientX - drag.x; view.y = e.clientY - drag.y; applyView(); return; }
    const p = toWorld(e);
    if (drag.kind === 'node') {
      const n = g.node(drag.id); n.pos = [Math.round(p[0] - drag.dx), Math.round(p[1] - drag.dy)]; drag.moved = true;
      const h = dom.get(drag.id); h.root.style.left = n.pos[0] + 'px'; h.root.style.top = n.pos[1] + 'px'; drawWires(); return;
    }
    if (drag.kind === 'wire') {
      pending.to = p;
      const tgt = document.elementFromPoint(e.clientX, e.clientY), inn = tgt && tgt.closest && tgt.closest('[data-nd-in]');
      for (const x of root.querySelectorAll('.nd-port.ok,.nd-port.no')) x.classList.remove('ok', 'no');
      pending.bad = false;
      if (inn) {
        const [node, port] = inn.dataset.ndIn.split('|'), why = g.canConnect(pending.src, { node, port });
        inn.classList.add(why ? 'no' : 'ok'); pending.bad = !!why; inn.title = why ? errText(why) : inn.title;
        if (!why) pending.to = anchor(node, port, false);
      }
      drawWires();
    }
  });
  const endDrag = (e) => {
    if (!drag) return;
    const d = drag; drag = null; vp.classList.remove('is-pan');
    for (const x of root.querySelectorAll('.nd-port.ok,.nd-port.no')) x.classList.remove('ok', 'no');
    if (d.kind === 'node' && d.moved) {
      const n = g.node(d.id), now = n.pos.slice(); n.pos = d.start;
      edit(t('nodes.undo.label'), () => g.move(d.id, now), { redraw: false }); drawWires();
    } else if (d.kind === 'wire') {
      const tgt = document.elementFromPoint(e.clientX, e.clientY), inn = tgt && tgt.closest && tgt.closest('[data-nd-in]'), src = pending.src;
      pending = null;
      if (inn) { const [node, port] = inn.dataset.ndIn.split('|'); edit(t('nodes.undo.label'), () => g.connect(src, { node, port })); } else render();
    }
  };
  vp.addEventListener('pointerup', endDrag); vp.addEventListener('pointercancel', endDrag);
  vp.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (isSwipe && isSwipe(e)) { view.x -= e.deltaX; view.y -= e.deltaY; applyView(); return; }   // D7.56: two fingers pan when the app hands its trackpad rule over; a pinch and a mouse wheel zoom
    const r = vp.getBoundingClientRect(), f = Math.exp(-e.deltaY * 0.0015), k = Math.min(2.5, Math.max(0.2, view.k * f)), px = e.clientX - r.left, py = e.clientY - r.top;
    view.x = px - (px - view.x) * (k / view.k); view.y = py - (py - view.y) * (k / view.k); view.k = k; applyView();
  }, { passive: false });
  world.addEventListener('click', (e) => {
    const eye = e.target.closest('[data-nd-eye]'), del = e.target.closest('[data-nd-del]');
    if (eye) { const id = eye.dataset.ndEye; edit(t('nodes.undo.label'), () => g.setShow(id, !g.node(id).show)); }
    else if (del) { const id = del.dataset.ndDel; edit(t('nodes.undo.label') + ': ' + t('nodes.delete'), () => g.remove(id)); }
  });
  vp.addEventListener('keydown', (e) => {
    if (e.target.closest('input,textarea')) return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { const id = sel; sel = null; edit(t('nodes.undo.label') + ': ' + t('nodes.delete'), () => g.remove(id)); e.preventDefault(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.shiftKey ? step(redo, undo) : step(undo, redo); e.preventDefault(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { step(redo, undo); e.preventDefault(); }
  });

  // ---- the bar, the palette, the script ---------------------------------------------------------------------------------------
  const pick = (b) => { if (!b) return; if (b.dataset.ndAdd) addNode(b.dataset.ndAdd); else addZone(); };
  list.addEventListener('click', (e) => pick(e.target.closest('[data-nd-add],[data-nd-zone]')));
  search.addEventListener('input', () => buildPalette(search.value));
  search.addEventListener('keydown', (e) => { if (e.key === 'Enter') pick(list.querySelector('[data-nd-add],[data-nd-zone]')); });
  function fit() {
    const r = vp.getBoundingClientRect();
    if (!g.nodes.length || !r.width) { view = { x: 40, y: 40, k: 1 }; applyView(); return; }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of g.nodes) { x0 = Math.min(x0, n.pos[0]); y0 = Math.min(y0, n.pos[1]); x1 = Math.max(x1, n.pos[0] + W); y1 = Math.max(y1, n.pos[1] + nodeH(BY_ID[n.type])); }
    const k = Math.min(1.2, Math.max(0.2, Math.min(r.width / (x1 - x0 + 80), r.height / (y1 - y0 + 80))));
    view = { k, x: (r.width - (x1 - x0) * k) / 2 - x0 * k, y: (r.height - (y1 - y0) * k) / 2 - y0 * k }; applyView();
  }
  function showScript(on) {
    scripting = on; scriptBox.hidden = !on; main.hidden = on; bScript.classList.toggle('is-on', on); bScript.setAttribute('aria-pressed', String(on));
    if (on) { ta.value = E.script.toScript(g); sErr.textContent = ''; ta.focus(); }
  }
  root.addEventListener('click', (e) => {
    const act = e.target.closest('[data-nd-act]'); if (!act) return;
    const a = act.dataset.ndAct;
    if (a === 'undo') step(undo, redo); else if (a === 'redo') step(redo, undo);
    else if (a === 'tidy') { edit(t('nodes.tidy'), () => g.layout()); fit(); }
    else if (a === 'fit') fit();
    else if (a === 'clear') edit(t('nodes.clear'), () => { for (const n of [...g.nodes]) g.remove(n.id); });
    else if (a === 'script') showScript(!scripting);
    else if (a === 'stop') stop();
    else if (a === 'again') evaluate();
    else if (a === 'back') showScript(false);
    else if (a === 'apply') {
      try { const ng = E.script.fromScript(ta.value); edit(t('nodes.script'), () => { g = ng; ev = new Evaluator(g); }); showScript(false); fit(); }
      catch (err) { sErr.textContent = err.code === 'nodes.err.script' ? t('nodes.script.error', { line: err.vars.line, message: err.vars.message }) : String(err.message); }
    }
  });

  render(); evaluate(); fit();
  return {
    get graph() { return g; }, get result() { return res; }, get view() { return view; }, get history() { return { undo: undo.length, redo: redo.length }; },
    evaluate, fit, script: () => E.script.toScript(g),
    set: load, undo: () => step(undo, redo), redo: () => step(redo, undo),
    add: addNode, addZone: ZONES ? addZone : null, select: (id) => { sel = id; render(); },
    get selected() { return sel; }, get dragging() { return !!preview; }, dragStart, dragSet, dragEnd, nodeName, portName,
    get solving() { return !!running; }, get stopped() { return stopped; }, get lastSolve() { return ev.lastSolve || null; }, pool, stop,
    idle: () => (running || raf ? new Promise((done) => idle.push(done)) : Promise.resolve(res)),   // the result once nothing is being worked out
    dispose() { dead = true; cancel(); pool?.dispose(); cancelAnimationFrame(raf); clearTimeout(flashTimer); box.replaceChildren(); },
  };
}

/**
 * The editor in a window of its own (resizable, draggable by its title bar) over a host's 3D view, with the nodes that have their eye on
 * drawn into the host's scene and node errors handed to the shell's Problems. Every host (ModelCraft, PartCraft, SuperCad Studio) calls this
 * with its own scene, store and words; nothing else differs.
 *
 *   const w = openNodesWindow({ parent, E, N, THREE, scene, scale, t, store, redraw, problemsId, status, onBake })
 *     parent    the element the window lives in (the app's root)       scene   a THREE.Object3D the drawing is added to
 *     scale     host units per millimetre (ModelCraft 0.001, PartCraft 1)    store   { get() → json | null, set(json) }
 *     redraw()  the host re-renders its view after the drawing changed      problemsId   e.g. 'modelcraft.nodes' (omit for none)
 *     onBake(shown) → message | void   gives the window a Bake to model button (0.8): shown = the evaluator's shown list; the host makes its own geometry
 *               from E.bakeMeshes(N, shown) in one undo step and returns the status line (omit for no button)
 *     view3d    { el, ray(clientX, clientY) → { o, d }, project([x,y,z]) → [x, y] | null (CSS px in el), pixelSize([x,y,z]) } in scene units:
 *               gives the selected node drag handles over the host's 3D view (el = the element that takes the view's pointer)
 *   w.panel · w.display · w.show() · w.hide() · w.toggle() · w.reload() (the file changed) · w.dispose()
 */
export function openNodesWindow({ parent, E, N, THREE, scene, scale = 1, t, store, redraw = () => {}, problemsId = null, status = () => {}, onBake = null, view3d = null, isSwipe = null, engineUrl = null }) {
  if (!document.querySelector('link[data-nodes-css]')) document.head.append(el('link', { rel: 'stylesheet', href: CSS, 'data-nodes-css': '' }));
  if (getComputedStyle(parent).position === 'static') parent.style.position = 'relative';
  const display = new E.NodesDisplay(THREE, N, scene, { scale });
  const body = el('div', { class: 'nd-win-body' });
  const bClose = el('button', { class: 'nd-ico', type: 'button', 'aria-label': t('nodes.close'), title: t('nodes.close'), text: '×' });
  const bBake = onBake ? el('button', { class: 'nd-btn', type: 'button', 'data-nodes-bake': '', title: t('nodes.bake.title'), text: t('nodes.bake') }) : null;
  const bar = el('div', { class: 'nd-win-bar' }, [el('span', { class: 'nd-win-title', text: t('nodes.title') }), bBake, bClose].filter(Boolean));
  const win = el('div', { class: 'nd-win', role: 'dialog', 'aria-label': t('nodes.title'), 'data-nodes-window': '', hidden: true }, [bar, body]);
  parent.append(win);
  let src = null, last = null, handles = null;
  const panel = mountNodesPanel({
    box: body, E, t, data: store.get(), isSwipe, engineUrl,
    onChange: (json) => store.set(json),
    onView: () => handles?.update(),
    onResult: (res) => {
      last = res;
      display.draw(res.shown); redraw();
      src?.invalidate();
    },
  });
  if (problemsId) {
    const go = () => {
      const P = window.ccProblems;
      if (!P || src) return;
      src = P.source({ id: problemsId, kind: 'check', label: t('nodes.title'), run: () => (last ? E.toProblems(last, panel.graph, t) : []) });
      src.invalidate();
    };
    if (document.getElementById('cc-problems')) { if (window.ccProblems) go(); else document.addEventListener('cc-problems-ready', go, { once: true }); }
  }
  if (view3d && E.handles) handles = mountNodeHandles({ view3d, H: E.handles, panel, scale, t, active: () => !win.hidden });
  let drag = null;
  bar.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    const r = win.getBoundingClientRect(), pr = parent.getBoundingClientRect();
    drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, pr };
    win.style.left = r.left - pr.left + 'px'; win.style.top = r.top - pr.top + 'px'; win.style.right = 'auto'; win.style.bottom = 'auto';
    bar.setPointerCapture(e.pointerId); e.preventDefault();
  });
  bar.addEventListener('pointermove', (e) => { if (drag) { win.style.left = Math.max(0, e.clientX - drag.pr.left - drag.dx) + 'px'; win.style.top = Math.max(0, e.clientY - drag.pr.top - drag.dy) + 'px'; } });
  bar.addEventListener('pointerup', () => { drag = null; });
  const api = {
    panel, display, el: win,
    handles,
    show() { win.hidden = false; panel.fit(); handles?.update(); },
    hide() { panel.dragEnd(false); win.hidden = true; handles?.update(); },
    toggle() { win.hidden ? api.show() : api.hide(); },
    reload() { panel.set(store.get()); },
    dispose() { handles?.dispose(); panel.dispose(); display.dispose(); src?.dispose?.(); win.remove(); },
  };
  bClose.addEventListener('click', () => api.hide());
  bBake?.addEventListener('click', () => { let msg; try { msg = onBake(last ? last.shown : []); } catch (e) { msg = String(e && e.message || e); } if (msg) status(msg); });
  win.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.target.closest('input,textarea')) { api.hide(); e.stopPropagation(); } });
  return api;
}

/**
 * Drag handles for the selected node over a host's 3D view: arrows for its points and sizes (cc-nodes handles.js says which). They are
 * drawn flat over the view and take only a left press on an arrow (or a finger on it): orbit, pan, zoom and picking work everywhere else.
 * The listeners sit on the window in the capture phase so an arrow's press never reaches the view. Esc during a drag puts the value back.
 */
function mountNodeHandles({ view3d, H, panel, scale, t, active }) {
  const LEN = 60, HIT = 8, TOUCH_HIT = 18;   // CSS px
  const el2 = view3d.el, doc = el2.ownerDocument, win = doc.defaultView;
  const layer = svgEl('svg', { class: 'nd-handles', 'aria-hidden': 'true', 'data-nd-handles': '' });
  let items = [], hot = null, drag = null, raf = 0, drawn = '', eat = false;
  if (win.getComputedStyle(el2.parentElement).position === 'static') el2.parentElement.style.position = 'relative';
  // just above the view and on its level, so the app's cards and panels over the view stay over the arrows too
  el2.after(layer);
  layer.style.zIndex = win.getComputedStyle(el2).zIndex;

  const key = (h) => h.port + ':' + h.comp;
  const scaled = (p) => [p[0] * scale, p[1] * scale, p[2] * scale];

  /** Each handle's arrow on screen, in CSS px inside the view's element. */
  function lay() {
    const list = active() && panel.selected ? H.handlesFor(panel.graph, panel.selected, panel.result) : [];
    const on = el2.isConnected && !el2.hidden && el2.clientWidth > 0;
    const out = [];
    for (const h of list) {
      if (!on) break;
      const at = scaled(h.at), px = view3d.pixelSize(at);
      if (!(px > 0)) continue;
      const a = view3d.project(at), b = view3d.project([at[0] + h.dir[0] * px * LEN, at[1] + h.dir[1] * px * LEN, at[2] + h.dir[2] * px * LEN]);
      if (!a || !b) continue;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 14) continue;   // looking along the arrow: nothing to grab
      const u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], gap = Math.min(10, len / 4);
      out.push({ h, px, from: [a[0] + u[0] * gap, a[1] + u[1] * gap], to: [b[0], b[1]], u });
    }
    return { list, out };
  }

  function words(h) {
    const axis = 'xyz'[h.axis];
    const name = h.kind === 'axis' ? axis : h.kind === 'point' || h.kind === 'size' ? (hot === key(h) || (drag && key(drag.h) === key(h)) ? panel.portName({ name: h.port }) + ' ' + axis : axis) : panel.portName({ name: h.port });
    return drag && key(drag.h) === key(h) ? t('nodes.handle.value', { name, v: String(+drag.v.toFixed(3)) }) : name;
  }

  function paint() {
    const { list, out } = lay();
    items = out;
    const sig = JSON.stringify([el2.offsetLeft, el2.offsetTop, el2.clientWidth, el2.clientHeight, hot, drag && drag.v, out.map((i) => [key(i.h), i.from.map(Math.round), i.to.map(Math.round)])]);
    if (sig !== drawn) {
      drawn = sig;
      layer.style.left = el2.offsetLeft + 'px'; layer.style.top = el2.offsetTop + 'px';
      layer.setAttribute('width', el2.clientWidth); layer.setAttribute('height', el2.clientHeight);
      layer.replaceChildren(...out.map(({ h, from, to, u }) => {
        const k = key(h), on = hot === k || (drag && key(drag.h) === k);
        const g2 = svgEl('g', { class: 'nd-handle is-' + (h.axis === null ? 'size' : 'xyz'[h.axis]) + (on ? ' is-hot' : ''), 'data-nd-handle': k });
        const base = [to[0] - u[0] * 11, to[1] - u[1] * 11], side = [-u[1] * 5.5, u[0] * 5.5];
        const line = { x1: from[0], y1: from[1], x2: base[0], y2: base[1] };
        const label = svgEl('text', { x: to[0] + u[0] * 9, y: to[1] + u[1] * 9 + 4, 'text-anchor': u[0] < -0.3 ? 'end' : u[0] > 0.3 ? 'start' : 'middle' });
        label.textContent = words(h);
        g2.append(svgEl('line', { class: 'nd-handle-halo', ...line }), svgEl('line', { class: 'nd-handle-line', ...line }),
          svgEl('polygon', { points: `${to[0]},${to[1]} ${base[0] + side[0]},${base[1] + side[1]} ${base[0] - side[0]},${base[1] - side[1]}` }), label);
        return g2;
      }));
    }
    // the loop runs only while the selected node has handles: it keeps them on the model while the camera moves
    if (list.length && !raf) raf = win.requestAnimationFrame(() => { raf = 0; paint(); });
  }

  const local = (e) => { const r = el2.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  /** The arrow under the pointer: the nearest; of two lying on each other, a radius or height before a point's axis. */
  function hit(e) {
    const [x, y] = local(e), reach = e.pointerType === 'touch' ? TOUCH_HIT : HIT;
    let best = null, near = Infinity;
    for (const i of items) {
      const dx = i.to[0] - i.from[0], dy = i.to[1] - i.from[1], l2 = dx * dx + dy * dy || 1;
      const s = Math.max(0, Math.min(1, ((x - i.from[0]) * dx + (y - i.from[1]) * dy) / l2));
      const d = Math.hypot(x - i.from[0] - dx * s, y - i.from[1] - dy * s) - (i.h.axis === null ? 0.5 : 0);
      if (d <= reach && d < near) { near = d; best = i; }
    }
    return best;
  }
  const param = (h, e) => {
    const ray = view3d.ray(e.clientX, e.clientY), s = H.axisParam(scaled(h.at), h.dir, ray.o, ray.d);
    return s === null ? null : s / scale;
  };
  const stop = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
  const setHot = (k) => { if (k === hot) return; hot = k; el2.classList.toggle('nd-handle-over', !!k); paint(); };

  function finish(commit) {
    if (!drag) return;
    const d = drag; drag = null;
    el2.classList.remove('nd-handle-drag');
    try { el2.releasePointerCapture(d.pointer); } catch { /* already let go */ }
    eat = true; win.setTimeout(() => { eat = false; }, 0);   // the click that follows the release is not a pick
    panel.dragEnd(commit);
    paint();
  }
  const on = {
    pointerdown(e) {
      if (drag) { stop(e); return; }
      if (e.target !== el2 || e.button !== 0 || !items.length) return;
      const i = hit(e); if (!i) return;
      stop(e);
      const t0 = param(i.h, e);
      if (t0 === null || !panel.dragStart(panel.selected)) return;
      // the drag keeps the handle as it was at the press: the value and the line it runs along do not move under it
      // (read again: a number still being typed was committed just now)
      const h = H.handlesFor(panel.graph, panel.selected, panel.result).find((x) => key(x) === key(i.h)) || i.h;
      drag = { h, t0, v: h.value, step: H.niceStep(i.px / scale), pointer: e.pointerId };
      try { el2.setPointerCapture(e.pointerId); } catch { /* a synthetic pointer */ }
      el2.classList.add('nd-handle-drag');
      paint();
    },
    pointermove(e) {
      if (!drag) { if (e.target === el2 && !e.buttons && items.length) { const i = hit(e); setHot(i ? key(i.h) : null); } else if (hot) setHot(null); return; }
      if (e.pointerId !== drag.pointer) return;
      stop(e);
      if (!panel.dragging) { finish(false); return; }   // the graph was changed under the drag
      const s = param(drag.h, e); if (s === null) return;
      const v = H.dragValue(drag.h, drag.t0, s, { step: drag.step, free: e.shiftKey });
      if (v === drag.v) return;
      drag.v = v;
      panel.dragSet(drag.h.port, drag.h.comp, v);
      paint();
    },
    pointerup(e) { if (drag && e.pointerId === drag.pointer) { stop(e); finish(true); } },
    pointercancel(e) { if (drag && e.pointerId === drag.pointer) finish(false); },
    keydown(e) { if (drag && e.key === 'Escape') { stop(e); finish(false); } },
    click(e) { if (e.target === el2 && (drag || eat)) stop(e); },
    dblclick(e) { if (e.target === el2 && (eat || hit(e))) stop(e); },
    contextmenu(e) { if (drag) stop(e); },
  };
  for (const [type, fn] of Object.entries(on)) win.addEventListener(type, fn, true);

  return {
    update: paint,
    get items() { return items.map((i) => ({ port: i.h.port, comp: i.h.comp, kind: i.h.kind, value: i.h.value, from: i.from, to: i.to })); },
    get dragging() { return !!drag; },
    dispose() {
      finish(false);
      for (const [type, fn] of Object.entries(on)) win.removeEventListener(type, fn, true);
      win.cancelAnimationFrame(raf); el2.classList.remove('nd-handle-over'); layer.remove();
    },
  };
}
