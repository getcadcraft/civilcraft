/* SPDX-License-Identifier: Apache-2.0 */
/**
 * siteplan-ui.js — the Site plan set window (MW.1682), reached from the Plot window beside Plot to PDF. It edits
 * state.siteplanSet (title block, sheets, numbers, paper, scale, tiles; each change is one undo step), previews every page, and
 * writes one PDF or a zip of the PDF and a DWG per plan sheet. The sheets are siteplan-set.js.
 *
 *   createSiteplan(ctx) → { open(), openSample(), mount(), build() }
 *   ctx = { root, el, project: () => Project, say, refocus, download(bytes, name, type), fileStem(), buildScene(mm), species(),
 *           openText(text, name), plotDialog: element }
 * The window is `[data-sp]`.
 */
import { toPdfPages, scalesFor, PAPERS } from './plot.js';
import { toDxfEntities, LAYERS } from './scene.js';
import { buildSet, cleanSet, availability, lightingPlan, paperFor, KINDS, MAX_TILES } from './siteplan-set.js';
import { w } from './siteplan-words.js';

export function createSiteplan(ctx) {
  const { el } = ctx;
  const P = () => ctx.project();
  let dlg = null, last = null, timer = 0, seq = 0;
  const units = () => (P().state.units === 'm' ? 'm' : 'ft');
  const settings = () => cleanSet(P().state.siteplanSet);
  function lighting() {
    const fn = globalThis.ccLightingOutdoor;
    if (!fn) return { plan: null, state: 'noaddon' };
    let raw = null;
    try { raw = fn(); } catch { raw = null; }
    const plan = lightingPlan(P(), raw);
    return { plan, state: plan ? 'ok' : 'nolayout' };
  }
  function build() {
    const l = lighting();
    return buildSet(P(), { set: settings(), scene: (mm) => ctx.buildScene(mm), species: ctx.species(), lighting: l.plan, lightingState: l.state });
  }
  function save(change) {
    const next = settings();
    change(next);
    const clean = cleanSet(next);
    if (JSON.stringify(clean) === JSON.stringify(settings())) return;
    P().change(w('sp.ui.undo'), (s) => { s.siteplanSet = clean; });
    later();
  }
  function later() { clearTimeout(timer); timer = setTimeout(preview, 250); }

  // ------------------------------------------------------------------ the window
  const field = (label, input) => [el('label', { for: input.id }, label), input];
  const input = (id, value, on, attrs = {}) => {
    const n = el('input', { type: 'text', className: 'cv-input', id, value, 'data-sp-f': id.slice(3), ...attrs });
    n.addEventListener('change', () => on(n.value));
    return n;
  };
  const select = (id, options, value, on) => {
    const n = el('select', { className: 'cv-select', id, 'data-sp-f': id.slice(3) }, ...options.map(([v, label]) => el('option', { value: v }, label)));
    n.value = value;
    n.addEventListener('change', () => on(n.value));
    return n;
  };
  const tip = (node) => { try { window.bootstrap?.Tooltip.getOrCreateInstance(node, { container: dlg }); } catch { /* none */ } return node; };

  function form() {
    const set = settings(), box = dlg.querySelector('[data-sp-form]');
    const tb = (key, value = set.title[key]) => input('sp-' + key, value, (v) => save((s) => { s.title[key] = v; }));
    const l = lighting(), why = availability(P(), { lighting: l.plan, lightingState: l.state });
    const titleRows = [['project', 'sp.tb.project'], ['client', 'sp.tb.client'], ['address', 'sp.tb.address'], ['date', 'sp.tb.date'], ['drawnBy', 'sp.tb.drawn'], ['checkedBy', 'sp.tb.checked']]
      .flatMap(([k, key]) => field(w(key), tb(k)));
    if (!set.title.project) titleRows[1].placeholder = P().state.name || '';
    const revs = set.title.revisions.map((r, i) => {
      const cell = (k, label, size) => { const n = el('input', { type: 'text', className: 'cv-input', value: r[k], 'aria-label': label, 'data-sp-rev': i + '.' + k, size }); n.addEventListener('change', () => save((s) => { s.title.revisions[i][k] = n.value; })); return n; };
      const del = el('button', { type: 'button', className: 'cv-x', 'aria-label': w('sp.ui.delrev'), 'data-bs-toggle': 'tooltip', 'data-bs-title': w('sp.ui.delrev'), 'data-sp-delrev': String(i), onclick: () => { save((s) => { s.title.revisions.splice(i, 1); }); form(); } }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
      return el('div', { style: 'display:grid;grid-template-columns:4em 8em 1fr auto;gap:.25rem;margin-bottom:.25rem' }, cell('no', w('sp.tb.rev.no'), 3), cell('date', w('sp.tb.rev.date'), 8), cell('note', w('sp.tb.rev.note'), 16), tip(del));
    });
    const sheetRows = KINDS.map((k) => {
      const reason = why[k], cover = k === 'cover';
      const c = el('input', { type: 'checkbox', 'data-sp-sheet': k, checked: !reason && (cover || !set.off.includes(k)), disabled: !!reason || cover });
      c.addEventListener('change', () => save((s) => { s.off = s.off.filter((x) => x !== k); if (!c.checked) s.off.push(k); }));
      return el('div', {}, el('label', { className: 'cv-check', style: reason ? 'opacity:.55' : '' }, c, ' ', w('sp.sheet.' + k)),
        reason ? el('p', { className: 'cv-note', style: 'margin:0 0 .25rem 1.6rem', 'data-sp-why': k }, reason) : null);
    });
    const u = units();
    const prefix = input('sp-prefix', set.prefix, (v) => save((s) => { s.prefix = v; }), { maxLength: 8 });
    const start = input('sp-start', String(set.start), (v) => { const n = Number(v); if (Number.isInteger(n) && n >= 0 && n <= 99999) save((s) => { s.start = n; }); }, { inputMode: 'numeric' });
    const paper = select('sp-paper', PAPERS.map((p) => [p.key, p.name]), paperFor(set, u), (v) => save((s) => { s.paper = v; }));
    const scale = select('sp-scale', [['', w('sp.ui.auto')], ...scalesFor(u).map((s) => [s.label, s.label])], set.scale, (v) => save((s) => { s.scale = v; }));
    const mode = select('sp-mode', [['fit', w('sp.ui.mode.fit')], ['tiles', w('sp.ui.mode.tiles')]], set.mode, (v) => save((s) => { s.mode = v; }));
    const notes = el('textarea', { className: 'cv-input', id: 'sp-notes', rows: 3, 'data-sp-f': 'notes', style: 'width:100%' }, set.notes);
    notes.value = set.notes;
    notes.addEventListener('change', () => save((s) => { s.notes = notes.value; }));
    box.replaceChildren(
      el('h3', { className: 'cv-h', style: 'font-size:.9rem' }, w('sp.ui.title')),
      el('div', { className: 'cv-props' }, ...titleRows),
      el('p', { style: 'margin:.5rem 0 .25rem' }, w('sp.tb.rev')), ...revs,
      el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-sp-addrev': '', onclick: () => { save((s) => { s.title.revisions.push({ no: String(s.title.revisions.length + 1), date: new Date().toISOString().slice(0, 10), note: '' }); }); form(); } }, w('sp.ui.addrev')),
      el('h3', { className: 'cv-h', style: 'font-size:.9rem;margin-top:.75rem' }, w('sp.ui.sheets')), ...sheetRows,
      el('div', { className: 'cv-props', style: 'margin-top:.5rem' }, ...field(w('sp.ui.prefix'), prefix), ...field(w('sp.ui.start'), start), ...field(w('sp.ui.paper'), paper), ...field(w('sp.ui.scale'), scale), ...field(w('sp.ui.mode'), mode)),
      el('label', { for: 'sp-notes', style: 'display:block;margin-top:.5rem' }, w('sp.ui.notes')), notes);
  }

  // ------------------------------------------------------------------ preview
  function drawSheet(canvas, sheet, width) {
    const k = width / sheet.w, dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr); canvas.height = Math.round(sheet.h * k * dpr);
    canvas.style.width = width + 'px';
    const c = canvas.getContext('2d');
    c.fillStyle = '#fff'; c.fillRect(0, 0, canvas.width, canvas.height);
    c.setTransform(k * dpr, 0, 0, -k * dpr, 0, canvas.height);
    c.lineCap = 'round'; c.lineJoin = 'round';
    const stroke = (st) => {
      c.strokeStyle = st.color; c.lineWidth = Math.max(st.width, 0.6 / k);
      c.setLineDash(st.dash || []);
      c.beginPath();
      if (st.segs) for (const [p, q] of st.segs) { c.moveTo(p.x, p.y); c.lineTo(q.x, q.y); }
      else if (st.arc) c.arc(st.arc.x, st.arc.y, st.arc.r, st.arc.a0, st.arc.a1 < st.arc.a0 ? st.arc.a1 + 2 * Math.PI : st.arc.a1);
      else { st.pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); if (st.closed) c.closePath(); }
      c.stroke();
    };
    const word = (t) => {
      c.save(); c.translate(t.x, t.y); c.rotate(t.rot || 0); c.scale(1, -1);
      c.fillStyle = t.color; c.font = `${t.h / 0.72}px Helvetica, Arial, sans-serif`; c.textAlign = t.align || 'left';
      c.fillText(t.text, 0, t.middle ? t.h / 2 : 0); c.restore();
    };
    for (const v of sheet.views || [sheet]) {
      c.save();
      const f = v.clip; c.beginPath(); c.rect(f.x0, f.y0, f.x1 - f.x0, f.y1 - f.y0); c.clip();
      for (const fl of v.fills || []) { if (fl.pts.length < 3) continue; c.fillStyle = fl.color; c.beginPath(); fl.pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); c.fill(); }
      v.strokes.forEach(stroke);
      for (const t of v.texts || []) word(t);
      c.restore();
    }
    sheet.chrome.forEach(stroke);
    sheet.chromeTexts.forEach(word);
    c.setLineDash([]);
  }
  async function preview() {
    if (!dlg) return;
    const mine = ++seq, box = dlg.querySelector('[data-sp-preview]'), info = dlg.querySelector('[data-sp-info]');
    info.textContent = w('sp.ui.previewing');
    await new Promise((ok) => setTimeout(ok, 20));
    if (mine !== seq || !dlg) return;
    let r;
    try { r = build(); } catch (e) { console.error(e); info.textContent = String(e.message || e); return; }
    last = r;
    const nodes = r.sheets.map((sh, i) => {
      const c = el('canvas', { 'data-sp-page': r.pages[i].number, 'aria-label': r.pages[i].number + ' ' + r.pages[i].title, role: 'img', style: 'border:1px solid currentColor;max-width:100%;height:auto;display:block' });
      drawSheet(c, sh, 260);
      return el('figure', { style: 'margin:0 0 .75rem' }, c, el('figcaption', { className: 'cv-note' }, r.pages[i].number + '  ' + r.pages[i].title));
    });
    box.replaceChildren(...nodes);
    info.textContent = r.tooMany ? w('sp.ui.toomany', { n: MAX_TILES, scale: r.scale }) : r.tiles ? w('sp.ui.tiles', { c: r.tiles.cols, r: r.tiles.rows, scale: r.scale }) : '';
  }

  // ------------------------------------------------------------------ output
  const stem = () => ctx.fileStem() + '-site-plan-set';
  async function plot(zipped) {
    const note = dlg.querySelector('[data-sp-said]');
    let r;
    try { r = build(); } catch (e) { console.error(e); note.textContent = String(e.message || e); return; }
    if (r.sheets.length < 2) { note.textContent = w('sp.ui.none'); return; }
    const { bytes, report } = await toPdfPages(r.sheets, { title: (settings().title.project || P().state.name || '') + ' ' + w('sp.title') });
    const missing = report.missing ? ' ' + w('sp.ui.missing', { n: report.missing }) : '';
    let said;
    if (!zipped) {
      ctx.download(bytes, stem() + '.pdf', 'application/pdf');
      said = w('sp.ui.done', { file: stem() + '.pdf', n: r.sheets.length, scale: r.scale }) + missing;
    } else {
      const [{ writeDwg }, { zip }] = await Promise.all([import('./dwg-write.js'), import('./zipfile.js')]);
      const files = [{ name: stem() + '.pdf', data: bytes }];
      for (const d of r.drawings) {
        const names = [...new Set(d.items.map((it) => it.layer))];
        const layers = names.map((name) => ({ name, color: LAYERS.find((l) => l.name === name)?.aci || 7 }));
        const out = writeDwg({ units: units(), layers, entities: toDxfEntities({ layers, items: d.items }, r.mmPerUnit) });
        files.push({ name: `${ctx.fileStem()}-${d.number}-${d.kind}.dwg`, data: out.bytes });   // i18n-ignore: a file name
      }
      ctx.download(await zip(files), stem() + '.zip', 'application/zip');
      said = w('sp.ui.zipdone', { file: stem() + '.zip', n: r.sheets.length, d: files.length - 1 }) + missing;
    }
    note.textContent = said;
    ctx.say(said);
  }

  function open() {
    if (dlg) return;
    const close = el('button', { type: 'button', className: 'cv-x', 'aria-label': w('sp.ui.close'), 'data-sp-close': '', onclick: () => dlg.close() }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    dlg = el('dialog', { className: 'cv-dialog', 'data-sp': '', 'aria-labelledby': 'cv-sp-h', style: 'width:min(62rem,96vw);max-width:96vw' },
      el('div', { className: 'cv-dlg' },
        el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: 'cv-sp-h' }, w('sp.ui.h')), close),
        el('div', { className: 'cv-dlg-body' },
          el('p', { className: 'cv-note' }, w('sp.ui.lede')),
          el('div', { style: 'display:flex;flex-wrap:wrap;gap:1rem;align-items:flex-start' },
            el('div', { 'data-sp-form': '', style: 'flex:1 1 20rem;min-width:0' }),
            el('div', { style: 'flex:0 1 17rem;min-width:0' }, el('h3', { className: 'cv-h', style: 'font-size:.9rem' }, w('sp.ui.preview')),
              el('p', { className: 'cv-note', 'data-sp-info': '', role: 'status' }), el('div', { 'data-sp-preview': '', style: 'max-height:60vh;overflow:auto' }))),
          el('p', { className: 'cv-note', 'data-sp-said': '', role: 'status' })),
        el('div', { className: 'cv-dlg-foot' },
          el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-sp-help': '', onclick: () => window.cadcraftHelp?.open('site-plan-set') }, w('sp.ui.help')),
          el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-sp-sample': '', onclick: () => openSample() }, w('sp.ui.sample')),
          el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-sp-zip': '', onclick: () => plot(true) }, w('sp.ui.zip')),
          el('button', { type: 'button', className: 'btn-plot btn-sm-cc', 'data-sp-go': '', onclick: () => plot(false) }, w('sp.ui.go')))),
    );
    dlg.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });
    dlg.addEventListener('close', () => { clearTimeout(timer); seq++; dlg.remove(); dlg = null; last = null; ctx.refocus?.(); });
    ctx.root.append(dlg);
    form();
    dlg.showModal();
    preview();
  }
  async function openSample() {
    dlg?.close();
    try {
      const r = await fetch(new URL('./sample-siteplan.civilcraft', import.meta.url));
      if (!r.ok) throw new Error('HTTP ' + r.status);
      await ctx.openText(await r.text(), 'sample-site-plan.civilcraft');
      ctx.say(w('sp.ui.sample.note'));
    } catch (e) { ctx.say(String(e.message || e)); }
  }
  /** The ways in: a button in the Plot window (beside Plot to PDF), one beside the start card's sample, and the command palette. */
  function mount() {
    const foot = ctx.plotDialog?.querySelector('.cv-dlg-foot');
    if (foot) foot.insertBefore(el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-plot-set': '', onclick: () => { ctx.plotDialog.close('cancel'); open(); } }, w('sp.ui.open')), foot.querySelector('[data-plot-go]'));
    const sample = ctx.root.querySelector('[data-sample]');
    sample?.after(el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-sample-set': '', onclick: () => openSample() }, el('i', { className: 'bi bi-files', 'aria-hidden': 'true' }), ' ', w('sp.title')));
    const reg = () => window.ccPalette?.register?.([{ id: 'civil-siteplan', label: w('sp.title'), group: 'file', keywords: 'sheet set plot pdf title block index cover civil plans', run: () => open() }, { id: 'civil-siteplan-sample', label: w('sp.ui.sample'), group: 'file', keywords: 'sample example sheet set', run: () => openSample() }]);   // i18n-ignore: search keywords
    if (window.ccPalette) reg(); else window.addEventListener('load', reg);
  }
  return { open, openSample, mount, build, current: () => last };
}
