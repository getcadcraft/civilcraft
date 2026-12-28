/* SPDX-License-Identifier: Apache-2.0 */
/**
 * point-controls-ui.js — the screens of the template point controls (0.13 WB.10; the rules and the numbers are point-controls.js).
 *
 *   createPointControlsUi({ el, ctx, btn, icon, label, P }) → { useControls(args), superBlock(c, edit, key), reportBlock(item), editorSection(d, redraw, draw, sel) }
 *
 * Where a person reaches it: an alignment's Properties › Corridor › "Corridor - by templates": under each template use, a "Point controls"
 * list (one row per point that can be controlled: type none / alignment / super elevation), under the regions "Super elevation table", and under
 * the corridor's facts one line per control used. In the template editor (Edit › Corridor templates), a "Controls" section marks a point as a
 * super elevation control point. Every change is one undo step (project.change through the `edit` / `setSide` the caller gives).
 */
import { t } from './i18n.js';
import { fixed } from './units.js';
import { targetPickButton } from './target-pick-ui.js';   // 0.13.2 #2598
import { CONTROL_KINDS, MAX_RATES, MAX_RATE_ROWS, ratesToCsv, ratesFromCsv } from './point-controls.js';

export function createPointControlsUi({ el, ctx, btn, icon, label, P }) {
  const uShort = () => (ctx.units() === 'm' ? 'm' : 'ft');
  const pct = (v) => String(Math.round(v * 1e6) / 1e4);   // a slope as % without float noise
  const alignSources = (a) => {
    const p = P();
    const out = [['', t('pc.src.own')]];
    for (const x of p.state.alignments || []) if (x.id !== a.id) out.push([x.id, x.name || x.id]);
    for (const o of p.state.offsetAlignments || []) out.push([o.id, t('pc.src.offset', { name: o.name })]);
    return out;
  };
  const sel = (v, opts, on, attrs = {}) => { const s = el('select', { className: 'cv-select', ...attrs }, ...opts.map(([val, lab]) => el('option', { value: val, selected: val === v }, lab))); s.addEventListener('change', () => on(s.value)); return s; };
  const chk = (id, on, text, onchange, attrs = {}) => { const i = el('input', { type: 'checkbox', id, checked: !!on, ...attrs }); i.addEventListener('change', () => onchange(i.checked)); return el('label', { className: 'cv-check', for: id }, i, ' ', text); };

  /** The "Point controls" list of one use (a template on one side of one region). `a` = the alignment record. */
  function useControls({ a, c, tpl, u, isEnd, side, ri, ui, setSide }) {
    const pts = (tpl?.points || []).filter((q) => CONTROL_KINDS.has(q.kind));
    if (!pts.length) return null;
    const tag = side + ri + ':' + (isEnd ? 'E' : ui);
    const sname = t(side === 'L' ? 'as.left' : 'as.right');
    const U = (S) => (isEnd ? S.end : S.uses[ui]);
    const rates = ratesOf(a, c);
    const set = (code, fn) => setSide(t('pc.undo.point'), (S) => {
      const x = U(S); if (!x) return;
      x.ctl ||= {}; x.ctl[code] ||= {};
      fn(x.ctl[code]);
      if (!x.ctl[code].a && !x.ctl[code].s) delete x.ctl[code];
      if (!Object.keys(x.ctl).length) delete x.ctl;
    });
    const row = (q) => {
      const cur = u.ctl?.[q.code] || {}, A = cur.a, Sp = cur.s, id = 'cv-pc-' + tag + '-' + q.code;
      const box = el('div', { className: 'cv-pc-point', 'data-pc-point': tag + ':' + q.code },
        el('strong', {}, q.code + (q.sup ? ' · ' + t('pc.marked') : '')));
      // 1. alignment control
      box.append(chk(id + '-a', !!A, t('pc.a.on'), (on) => set(q.code, (x) => { if (on) x.a = { hz: true }; else delete x.a; }), { 'data-pc-a': tag + ':' + q.code }));
      if (A) {
        const src = sel(A.src || '', alignSources(a), (v) => set(q.code, (x) => { if (v) x.a.src = v; else delete x.a.src; }), { 'aria-label': t('pc.a.src.of', { code: q.code, side: sname }), 'data-pc-src': tag + ':' + q.code });
        const num = (field, lab) => { const w = ctx.numInput(A[field] ? fixed(A[field], 3) : '0', (s) => { const x = s.trim() === '' ? 0 : Number(s); if (!Number.isFinite(x)) return false; set(q.code, (y) => { if (x) y.a[field] = x; else delete y.a[field]; }); }, { label: t(lab, { code: q.code, side: sname }), width: '4.6rem', calc: true }); w.dataset.pcNum = tag + ':' + q.code + ':' + field; return w; };
        const hz = chk(id + '-hz', A.hz, t('pc.a.hz'), (on) => set(q.code, (x) => { if (on) x.a.hz = true; else delete x.a.hz; if (!x.a.hz && !x.a.vt) delete x.a; }), { 'data-pc-hz': tag + ':' + q.code });
        const vt = chk(id + '-vt', A.vt, t('pc.a.vt'), (on) => set(q.code, (x) => { if (on) x.a.vt = true; else delete x.a.vt; if (!x.a.hz && !x.a.vt) delete x.a; }), { 'data-pc-vt': tag + ':' + q.code });
        const pk = targetPickButton(ctx, { what: t('pc.a.src.pickwhat', { code: q.code, side: sname }), kinds: ['alignment', 'offset'], onPick: (hit) => set(q.code, (x) => { if (hit.from.id === a.id) delete x.a.src; else x.a.src = hit.from.id; }) });   // 0.13.2 #2598
        if (pk) pk.dataset.pcSrcPick = tag + ':' + q.code;
        box.append(el('div', { className: 'cv-row' }, el('span', { className: 'cv-unit' }, t('pc.a.src')), pk ? el('span', { className: 'cv-tg-pickrow' }, src, pk) : src, hz, vt),
          el('div', { className: 'cv-row' }, el('span', { className: 'cv-unit' }, t('pc.a.ho', { u: uShort() })), num('ho', 'pc.a.ho.of'), el('span', { className: 'cv-unit' }, t('pc.a.vo', { u: uShort() })), num('vo', 'pc.a.vo.of')));
      }
      // 2. super elevation control
      box.append(chk(id + '-s', !!Sp, t('pc.s.on'), (on) => set(q.code, (x) => { if (on) x.s = { rate: rates[0]?.key || 'r1' }; else delete x.s; }), { 'data-pc-s': tag + ':' + q.code }));
      if (Sp) {
        const refs = [['CL', t('pc.s.ref.cl')], ['0', t('pc.s.ref.start')], ...(tpl.points || []).slice(0, (tpl.points || []).findIndex((z) => z.code === q.code)).map((z) => [z.code, z.code])];
        const rsel = sel(Sp.rate, rates.length ? rates.map((r) => [r.key, r.name || r.key]) : [[Sp.rate, Sp.rate]], (v) => set(q.code, (x) => { x.s.rate = v; }), { 'aria-label': t('pc.s.rate.of', { code: q.code, side: sname }), 'data-pc-rate': tag + ':' + q.code });
        const ref = sel(Sp.ref || 'CL', refs, (v) => set(q.code, (x) => { if (v === 'CL') delete x.s.ref; else x.s.ref = v; }), { 'aria-label': t('pc.s.ref.of', { code: q.code, side: sname }), 'data-pc-ref': tag + ':' + q.code });
        box.append(el('div', { className: 'cv-row' }, el('span', { className: 'cv-unit' }, t('pc.s.rate')), rsel, el('span', { className: 'cv-unit' }, t('pc.s.ref')), ref));
        if (!rates.some((r) => r.key === Sp.rate)) box.append(el('p', { className: 'cv-note', 'data-pc-norate': tag + ':' + q.code }, t('pc.s.norate', { key: Sp.rate })));
      }
      return box;
    };
    const marked = pts.filter((q) => q.sup || u.ctl?.[q.code]), rest = pts.filter((q) => !marked.includes(q));
    const n = Object.keys(u.ctl || {}).length;
    const d = el('details', { className: 'cv-pc', 'data-pc-use': tag, open: n > 0 },
      el('summary', {}, t('pc.use.head', { n })),
      el('p', { className: 'cv-note' }, t('pc.use.note')),
      ...marked.map(row));
    if (rest.length) d.append(el('details', { className: 'cv-pc-rest' }, el('summary', {}, t('pc.use.rest', { n: rest.length })), ...rest.map(row)));
    return d;
  }

  /** The corridor's super elevation rates: its own, or the alignment's shared table. */
  function ratesOf(a, c) { return (c.pcShared ? a?.superTable?.rates : c.pc?.rates) || []; }
  const alignmentOf = (alignments, key) => (alignments || []).find((a) => a.id === key || (a.corridors || []).some((x) => x.id === key));

  /** The super elevation table: one rate per marked point or lane; rows of station and cross slope (%, rise over run toward the right). */
  function superBlock(c, edit, key, sbox = null) {
    const out = [el('h3', { className: 'cv-h3', 'data-pc-super': key }, t('pc.sup.head')), el('p', { className: 'cv-note' }, t('pc.sup.note'))];
    const al = alignmentOf(P().state.alignments, key), shared = c.pcShared === true;
    const rates = ratesOf(al, c);
    // one edit of the table shown: the corridor's own, or (shared) the alignment's, which every corridor using it follows
    const editTable = (label, fn) => edit(label, (cc, st) => {
      if (!shared) { fn(cc, cc); return; }
      const x = alignmentOf(st.alignments, key); if (!x) return;
      const box = { pc: x.superTable };
      fn(box, cc);
      if (box.pc?.rates?.length) x.superTable = box.pc; else delete x.superTable;
    });
    const setRate = (ri, fn) => editTable(t('pc.undo.table'), (cc) => { const r = cc.pc?.rates?.[ri]; if (r) fn(r, cc); });
    const prune = (cc) => { if (cc.pc && !cc.pc.rates.length) delete cc.pc; };
    rates.forEach((r, ri) => {
      const nm = el('input', { type: 'text', className: 'cv-input', value: r.name || '', maxLength: 60, placeholder: r.key, 'aria-label': t('pc.sup.name.of', { key: r.key }), 'data-pc-rname': r.key });
      nm.addEventListener('change', () => setRate(ri, (x) => { const v = nm.value.trim().slice(0, 60); if (v) x.name = v; else delete x.name; }));
      const stBox = (q, qi) => (sbox   // 0.13.2 #2564: the shared station box (10+00 or 1000, and Pick); a caller without one keeps the plain box
        ? sbox(q.sta, t('pc.sup.sta.of', { key: r.key, n: qi + 1 }), (v) => { if (v === null) return false; setRate(ri, (x) => { x.rows[qi].sta = v; x.rows.sort((p, q2) => p.sta - q2.sta); }); }, { width: '8rem' })
        : ctx.numInput(fixed(q.sta, 2), (s) => { const v = Number(s); if (!Number.isFinite(v) || s.trim() === '') return false; setRate(ri, (x) => { x.rows[qi].sta = v; x.rows.sort((p, q2) => p.sta - q2.sta); }); }, { label: t('pc.sup.sta.of', { key: r.key, n: qi + 1 }), width: '6rem', station: true }));
      const vBox = (q, qi) => ctx.numInput(pct(q.v), (s) => { const v = Number(s) / 100; if (!Number.isFinite(v) || s.trim() === '' || Math.abs(v) > 1) return false; setRate(ri, (x) => { x.rows[qi].v = v; }); }, { label: t('pc.sup.v.of', { key: r.key, n: qi + 1 }), width: '5rem' });
      out.push(el('div', { className: 'cv-pc-rate', 'data-pc-rate-box': r.key },
        el('div', { className: 'cv-row' }, el('strong', {}, r.key), ' ', nm,
          icon('bi-x', t('pc.sup.remove', { key: r.key }), () => editTable(t('pc.undo.table'), (cc) => { cc.pc.rates.splice(ri, 1); prune(cc); }), { 'pc-rate-remove': r.key })),
        el('div', { className: 'cv-table-wrap' }, el('table', { className: 'cv-table', 'data-pc-table': r.key },
          el('thead', {}, el('tr', {}, ...['pc.sup.c.sta', 'pc.sup.c.v', 'pc.sup.c.tr', ''].map((k) => el('th', { scope: 'col' }, k ? t(k) : '')))),
          el('tbody', {}, ...r.rows.map((q, qi) => el('tr', { 'data-pc-row': qi },
            el('td', {}, stBox(q, qi)), el('td', {}, vBox(q, qi)),
            el('td', {}, qi === 0 ? '' : sel(q.tr || 'linear', [['linear', t('pc.tr.linear')], ['curve', t('pc.tr.curve')], ['hold', t('pc.tr.hold')]], (v) => setRate(ri, (x) => { if (v === 'linear') delete x.rows[qi].tr; else x.rows[qi].tr = v; }), { 'aria-label': t('pc.sup.tr.of', { key: r.key, n: qi + 1 }), 'data-pc-tr': r.key + ':' + qi })),
            el('td', {}, icon('bi-x', t('pc.sup.row.remove', { key: r.key, n: qi + 1 }), () => editTable(t('pc.undo.table'), (cc) => { const X = cc.pc?.rates?.[ri]; if (!X) return; X.rows.splice(qi, 1); if (!X.rows.length) cc.pc.rates.splice(ri, 1); prune(cc); }), {}, false))))))),
        el('div', { className: 'cv-actions' }, btn(t('pc.sup.row.add'), () => setRate(ri, (x) => { const l = x.rows[x.rows.length - 1]; x.rows.push({ sta: l.sta + 50, v: l.v }); }), { 'pc-row-add': r.key }, { disabled: r.rows.length >= MAX_RATE_ROWS }))));
    });
    out.push(el('div', { className: 'cv-actions' }, btn(t('pc.sup.add'), () => editTable(t('pc.undo.table'), (cc, co) => {
      const keys = new Set((cc.pc?.rates || []).map((r) => r.key));
      let n = 1; while (keys.has('r' + n)) n++;
      const at = Number.isFinite(co.from) ? co.from : co.regions?.[0]?.from ?? 0;
      (cc.pc ||= { rates: [] }).rates.push({ key: 'r' + n, rows: [{ sta: at, v: 0.02 }] });
    }), { 'pc-rate-add': key }, { disabled: rates.length >= MAX_RATES })));
    // s-3211: the table of another corridor on the same alignment (the same stationing) can be taken as it is: a copy, not a link
    const others = sharedFrom(P().state.alignments || [], key);
    if (others.length) {
      const pick = el('select', { className: 'cv-select', 'aria-label': t('pc.sup.copy.of'), 'data-pc-copy-from': key }, ...others.map((o, i) => el('option', { value: String(i) }, o.name)));
      out.push(el('div', { className: 'cv-actions' }, pick, btn(t('pc.sup.copy'), () => { const o = others[Number(pick.value)]; if (o) editTable(t('pc.undo.table'), (cc) => { cc.pc = { rates: JSON.parse(JSON.stringify(o.rates)) }; }); }, { 'pc-rate-copy': key })));
    }
    // the table kept with the alignment (every corridor that uses it follows), and the table as a file of its own
    const useShared = chk('cv-pc-shared-' + key, shared, t('pc.sup.shared'), (on) => edit(t('pc.undo.table'), (cc, st) => {
      const x = alignmentOf(st.alignments, key); if (!x) return;
      if (on) { if (!x.superTable?.rates?.length && cc.pc?.rates?.length) x.superTable = JSON.parse(JSON.stringify(cc.pc)); cc.pcShared = true; delete cc.pc; }
      else { if (x.superTable?.rates?.length) cc.pc = JSON.parse(JSON.stringify(x.superTable)); delete cc.pcShared; }
    }), { 'data-pc-shared': key });
    out.splice(2, 0, useShared);
    const file = el('input', { type: 'file', accept: '.csv,text/csv', hidden: true, 'data-pc-file': key });
    file.addEventListener('change', async () => {
      const f = file.files?.[0]; file.value = '';
      if (!f) return;
      const got = ratesFromCsv(await f.text());
      if (!got) { ctx.say(t('pc.sup.file.none', { name: f.name })); return; }
      editTable(t('pc.undo.table'), (cc) => { cc.pc = { rates: got }; });
    });
    const save = () => {
      const url = URL.createObjectURL(new Blob([ratesToCsv(rates)], { type: 'text/csv' }));
      const link = el('a', { href: url, download: (al?.name || 'alignment').replace(/[\\/:*?"<>|]+/g, '-') + '-superelevation.csv' });
      link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    out.push(el('div', { className: 'cv-actions' }, btn(t('pc.sup.file.save'), save, { 'pc-rate-save': key }, { disabled: !rates.length }), btn(t('pc.sup.file.load'), () => file.click(), { 'pc-rate-load': key }), file));
    return out;
  }
  /** The other corridors on the corridor's alignment that have a super elevation table: [{ name, rates }]. */
  function sharedFrom(alignments, key) {
    for (const a of alignments) {
      const all = [a.corridor ? { id: a.id, c: a.corridor } : null, ...(a.corridors || []).map((c) => ({ id: c.id, c }))].filter(Boolean);
      if (!all.some((x) => x.id === key)) continue;
      return all.filter((x) => x.id !== key).map((x) => ({ name: x.c.name || a.name, rates: ratesOf(a, x.c.pend || x.c) })).filter((x) => x.rates.length);
    }
    return [];
  }

  /** One line per control used (what it followed, how often, where it fell back). */
  function reportBlock(item) {
    const rows = item?.controls;
    if (!rows?.length) return [];
    const where = (r) => t('pc.rep.where', { side: t(r.side === 'L' ? 'as.left' : 'as.right'), n: r.region + 1 });
    const lines = rows.map((r) => {
      let what;
      if (r.type === 'a') {
        const how = r.hz && r.vt ? t('pc.rep.both') : r.hz ? t('pc.rep.hz') : t('pc.rep.vt');
        what = t('pc.rep.a', { code: r.code, where: where(r), how, src: r.srcName || (r.src ? r.src : t('pc.src.own')), used: r.used, n: r.n });
      } else {
        what = t('pc.rep.s', { code: r.code, where: where(r), rate: r.rate, ref: r.ref === 'CL' ? t('pc.s.ref.cl') : r.ref === '0' ? t('pc.s.ref.start') : r.ref, used: r.used, n: r.n, lo: r.minRate === null ? '-' : pct(r.minRate), hi: r.maxRate === null ? '-' : pct(r.maxRate) });
      }
      const li = el('li', { 'data-pc-report': r.side + r.region + ':' + r.code + ':' + r.type }, what);
      if (r.nfb) li.append(' ', el('strong', {}, t('pc.rep.fb', { n: r.nfb, sta: r.fb.map((s) => fixed(s, 2)).join(', '), why: Object.keys(r.why).map((k) => t('pc.why.' + k) + ' ' + r.why[k]).join(', ') })));
      return li;
    });
    return [el('h3', { className: 'cv-h3' }, t('pc.rep.head')), el('ul', { className: 'cv-report', 'data-pc-reports': '' }, ...lines)];
  }

  /** The template editor's Controls section: mark a point as a super elevation control point. */
  function editorSection(d, draw, redraw) {
    const pts = d.points.map((p, i) => ({ p, i })).filter(({ p }) => CONTROL_KINDS.has(p.kind));
    const out = [el('h3', { className: 'cv-h3' }, t('pc.ed.head')), el('p', { className: 'cv-note' }, t('pc.ed.note'))];
    if (!pts.length) { out.push(el('p', { className: 'cv-note' }, t('pc.ed.none'))); return out; }
    out.push(el('div', { className: 'cv-pc-ed', 'data-pc-editor': '' }, ...pts.map(({ p, i }) => chk('cv-pc-ed-' + i, p.sup, t('pc.ed.mark', { code: p.code }), (on) => { if (on) p.sup = true; else delete p.sup; redraw(); }, { 'data-pc-mark': i }))));
    void draw;
    return out;
  }

  return { useControls, superBlock, reportBlock, editorSection, label };
}
