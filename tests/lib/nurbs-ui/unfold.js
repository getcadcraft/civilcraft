/* SPDX-License-Identifier: Apache-2.0 */
/**
 * unfold.js — cc-nurbs-ui (0.16 MW.945): Unfold body. A dialog over the app: the body's flat pieces drawn (nurbs/net.js), a line
 * clicked to cut it or to join it, Shift+click to move a pair's tabs to the other side, and the three 1:1 files (DXF, SVG, tiled
 * PDF). The body is the mesh the host hands over (millimeters); nothing in the model or the part is changed.
 *
 *   openUnfold({ N, t, mesh, save(name, text, type), say(text), fmt }) → { dialog, close() }
 */
const NS = 'http://www.w3.org/2000/svg';
const h = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'data') { for (const [d, x] of Object.entries(v)) e.dataset[d] = x; }
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'text') e.textContent = v;
    else if (k === 'class') e.className = v;
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
};
const s = (tag, attrs = {}) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };
const kept = { tabs: true, tabWidth: 5, tabShape: 'trapezoid', numbers: true, bends: false, paper: 'A4' };   // the last choices, for this visit

export function openUnfold({ N, t, mesh, save, say = () => {}, fmt }) {
  const cut = new Set(), join = new Set(), flip = new Set();
  let res = null;
  const svg = s('svg', { class: 'nui-net', 'data-unfold-preview': '', role: 'img', 'aria-label': t('nurbs.ui.unfold.preview') });
  const report = h('p', { class: 'nui-note', data: { unfoldReport: '' }, 'aria-live': 'polite' });
  const told = h('p', { class: 'nui-note', data: { unfoldTold: '' }, 'aria-live': 'polite' });
  const problem = h('p', { class: 'nui-error', role: 'alert', data: { unfoldError: '' } });
  const saves = [];
  const tell = (text) => { told.textContent = text; say(text); };

  const line = (a, b, cls) => s('line', { x1: a[0], y1: -a[1], x2: b[0], y2: -b[1], class: cls });
  const press = (e, shift) => {
    if (e.state === 'fold') { cut.add(e.key); join.delete(e.key); build(); tell(t('nurbs.ui.unfold.did_cut')); return; }
    if (e.state !== 'cut') return;
    if (shift) { if (flip.has(e.pair)) flip.delete(e.pair); else flip.add(e.pair); build(); tell(t('nurbs.ui.unfold.did_flip')); return; }
    cut.delete(e.key); join.add(e.key); build();
    tell(t(res && res.edges.some((x) => x.key === e.key && x.state === 'fold') ? 'nurbs.ui.unfold.did_join' : 'nurbs.ui.unfold.no_join'));
  };
  const draw = () => {
    svg.replaceChildren();
    if (!res) return;
    const pad = Math.max(2, Math.max(res.width, res.height) * 0.02);
    svg.setAttribute('viewBox', `${-pad} ${-res.height - pad} ${res.width + 2 * pad} ${res.height + 2 * pad}`);
    for (const l of res.cut) svg.append(s(l.closed ? 'polygon' : 'polyline', { points: l.pts.map((p) => p[0] + ',' + -p[1]).join(' '), class: 'nui-net-cut' }));
    for (const e of res.edges) if (e.state === 'fold' && e.smooth) svg.append(line(e.a, e.b, 'nui-net-bend'));
    for (const [a, b] of res.fold) svg.append(line(a, b, 'nui-net-fold'));
    for (const [a, b] of res.valley) svg.append(line(a, b, 'nui-net-valley'));
    for (const x of res.texts) { const n = s('text', { x: x.at[0], y: -x.at[1], 'font-size': x.h, class: 'nui-net-num' }); n.textContent = x.text; svg.append(n); }
    const few = res.edges.length <= 80;
    for (const e of res.edges) {
      if (e.state === 'open') continue;
      const hit = line(e.a, e.b, 'nui-net-hit');
      hit.dataset.unfoldEdge = e.key; hit.dataset.state = e.state;
      const title = s('title'); title.textContent = t(e.state === 'fold' ? 'nurbs.ui.unfold.line_fold' : 'nurbs.ui.unfold.line_cut'); hit.append(title);
      hit.addEventListener('click', (ev) => press(e, ev.shiftKey));
      if (few) { hit.setAttribute('tabindex', '0'); hit.setAttribute('role', 'button'); hit.setAttribute('aria-label', title.textContent); hit.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); press(e, ev.shiftKey); } }); }
      svg.append(hit);
    }
  };
  const build = () => {
    problem.textContent = '';
    try { res = N.net.unfoldNet(mesh, { ...kept, cut: [...cut], join: [...join], flip: [...flip] }); }
    catch (e) { res = null; problem.textContent = t(e && e.code ? e.code : 'nurbs.ui.err.failed', (e && e.vars) || { error: String(e?.message || e) }); }
    draw();
    for (const b of saves) b.disabled = !res;
    if (!res) { report.textContent = ''; return; }
    const st = res.stats;
    report.textContent = [t('nurbs.ui.unfold.report', { pieces: st.pieces, faces: st.surfaces, folds: st.folds, tabs: st.tabs, pairs: st.pairs, w: fmt(res.width, 1), h: fmt(res.height, 1) }),
      t('nurbs.ui.unfold.stretch', { pct: fmt(st.stretch * 100, 3) }),
      st.valleys ? t('nurbs.ui.unfold.valleys', { n: st.valleys }) : '',
      st.doubly ? t('nurbs.ui.unfold.gores') : '',
      st.untabbed > 0.5 ? t('nurbs.ui.unfold.untabbed', { mm: fmt(st.untabbed, 0) }) : '',
      st.open ? t('nurbs.ui.unfold.open', { n: st.open }) : ''].filter(Boolean).join(' ');
  };
  const file = (kind) => {
    const g = { net: true, ...res }, base = t('nurbs.ui.unfold.file');
    if (kind === 'pdf') {
      const r = N.unrollOut.toPdfTiled(g, { unit: 'mm', paper: kept.paper });
      save(base + '.pdf', r.text, 'application/pdf');
      tell(t('nurbs.ui.unroll.pages', { file: base + '.pdf', n: r.pages, paper: r.paper }));
    } else {
      save(base + '.' + kind, kind === 'dxf' ? N.unrollOut.toDxf(g, { unit: 'mm' }) : N.unrollOut.toSvg(g, { unit: 'mm' }), kind === 'dxf' ? 'image/vnd.dxf' : 'image/svg+xml');
      tell(t('nurbs.ui.unroll.saved', { file: base + '.' + kind, w: fmt(res.width, 2), h: fmt(res.height, 2), unit: 'mm' }));
    }
  };
  const check = (k) => h('label', { class: 'nui-inline' }, h('input', { type: 'checkbox', checked: kept[k], data: { unfoldOpt: k }, onchange: (e) => { kept[k] = e.target.checked; build(); } }), ' ', t('nurbs.ui.unfold.opt_' + k));
  const dialog = h('dialog', { class: 'nui-unfold', data: { unfold: '' }, 'aria-label': t('nurbs.ui.unfold.title') });
  const close = () => { dialog.close(); dialog.remove(); };
  for (const kind of ['dxf', 'svg', 'pdf']) saves.push(h('button', { type: 'button', class: 'btn-line btn-sm-cc', data: { unfoldSave: kind }, onclick: () => file(kind) }, t('nurbs.ui.unroll.' + kind)));
  dialog.append(
    h('div', { class: 'nui-row nui-unfold-head' }, h('h2', { class: 'nui-h', text: t('nurbs.ui.unfold.title') }), h('button', { type: 'button', class: 'btn-line btn-sm-cc', data: { unfoldClose: '' }, onclick: close }, t('nurbs.ui.unfold.close'))),
    h('div', { class: 'nui-row' }, check('tabs'),
      h('label', { class: 'nui-inline' }, t('nurbs.ui.unfold.width') + ' ', h('input', { type: 'number', class: 'nui-input nui-num', min: '1', max: '50', step: '0.5', value: String(kept.tabWidth), data: { unfoldOpt: 'tabWidth' }, onchange: (e) => { const v = Number(e.target.value); kept.tabWidth = v >= 1 && v <= 50 ? v : 5; e.target.value = String(kept.tabWidth); build(); } })),
      h('label', { class: 'nui-inline' }, t('nurbs.ui.unfold.shape') + ' ', h('select', { class: 'select-cc', data: { unfoldOpt: 'tabShape' }, onchange: (e) => { kept.tabShape = e.target.value; build(); } },
        ...['trapezoid', 'triangle', 'square'].map((v) => h('option', { value: v, selected: kept.tabShape === v, text: t('nurbs.ui.unfold.shape_' + v) })))),
      check('numbers'), check('bends'),
      h('button', { type: 'button', class: 'btn-line btn-sm-cc', data: { unfoldReset: '' }, onclick: () => { cut.clear(); join.clear(); flip.clear(); build(); } }, t('nurbs.ui.unfold.reset'))),
    h('p', { class: 'nui-note', text: t('nurbs.ui.unfold.hint') }),
    problem, svg, report,
    h('div', { class: 'nui-row' }, saves[0], saves[1],
      h('select', { class: 'select-cc nui-paper', data: { unfoldPaper: '' }, 'aria-label': t('nurbs.ui.unroll.pdf'), onchange: (e) => { kept.paper = e.target.value; } },
        ...Object.keys(N.unrollOut.PAPERS).map((p) => h('option', { value: p, selected: p === kept.paper, text: p }))), saves[2]),
    told);
  // the app's own key commands must not act while the dialog is in front
  dialog.addEventListener('keydown', (e) => e.stopPropagation());
  dialog.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  dialog.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } });
  document.body.append(dialog);
  dialog.showModal();
  build();
  return { dialog, close };
}
