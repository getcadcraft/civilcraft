/* SPDX-License-Identifier: Apache-2.0 */
/**
 * panel.js — the reusable block "Your own data" for an add-on panel (0.12 EC.23). One block per format.
 *
 *   const block = mountOwnData({ t, store, format, help, download, onUse(opened, entry) → text | Promise<text>, onChange?() });
 *   host.append(block.el);   block.refresh();   block.destroy();
 *
 * What it shows: where sets are kept (always said plainly), a file open (the format's own extensions) and a paste box, what the parser read (its summary and
 * problems with line numbers), the person's own source line (title, edition of THEIR document), Keep, and the list of kept sets with Use / Rename / Remove / Save
 * as a file. The block is built once and moved into the host's section on every redraw, so what is half done (a pasted text, an open fold) survives a redraw.
 * Text is always set as text. Site buttons (btn-plot / btn-line, compact); the fold's caret is on the right (closed points right, open points down), as in the panels around it.
 * Every string is a key of strings.js (owndata.*) read through `t`.
 */
import { getFormat, parseOwn } from './owndata.js';

const CSS = `
.od-block{font-size:.9em;min-width:0;overflow-wrap:anywhere}
.od-block>summary{cursor:pointer;font-weight:600;display:flex;justify-content:space-between;align-items:center;list-style:none;gap:.5rem}
.od-block>summary::-webkit-details-marker{display:none}
.od-block>summary .od-caret{transition:transform .12s;flex:none}
.od-block[open]>summary .od-caret{transform:rotate(90deg)}
.od-block p{margin:.25rem 0;white-space:normal}
.od-note{font-size:.85em;opacity:.9}.od-warn{color:#b45309}.od-err{color:#b91c1c}.od-ok{color:#15803d}
.od-row{display:flex;flex-wrap:wrap;gap:.4rem;margin:.3rem 0;align-items:center}
.od-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.35rem .6rem;margin:.4rem 0}
.od-field{display:grid;gap:.1rem;min-width:0;margin:0}.od-field>span{font-size:.85em;opacity:.85}.od-wide{grid-column:1/-1}
.od-block input:not([type=file]),.od-block textarea{width:100%;box-sizing:border-box}
.od-block textarea{resize:vertical;font-family:ui-monospace,monospace}
.od-list{list-style:none;margin:.3rem 0;padding:0;display:grid;gap:.4rem}
.od-item{border:1px solid rgba(128,128,128,.35);border-radius:4px;padding:.3rem .4rem}
.od-tag{font-size:.75em;opacity:.8;border:1px solid currentColor;border-radius:3px;padding:0 .25rem;white-space:nowrap}
.od-btn{white-space:nowrap}
`;

function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'className') n.className = v; else if (k.startsWith('on')) n[k] = v; else if (v !== false && v !== null && v !== undefined) n.setAttribute(k, v === true ? '' : String(v)); }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) n.append(c);
  return n;
}
const stripExt = (n) => String(n || '').replace(/\.[A-Za-z0-9]{1,8}$/, '');

export function mountOwnData({ t, store, format, help = '', download = null, onUse, onChange = null }) {
  const def = getFormat(format);
  // i18n-ignore: a detail for developers; the person reads the owndata.err.* text of the code
  if (!def) throw new Error('mountOwnData: format ' + format + ' is not registered');
  if (!document.getElementById('od-css')) document.head.append(el('style', { id: 'od-css' }, CSS));
  const tr = (key, vars) => t(key, vars);
  const errText = (e) => (e && e.code ? tr('owndata.err.' + e.code) : '') || String((e && e.message) || e);
  const problemText = (p) => {
    const msg = p.code ? (() => { const r = tr('owndata.p.' + p.code, { about: p.about || '', message: p.message }); return r && r !== 'owndata.p.' + p.code ? r : p.message; })() : p.message;
    return p.line ? tr('owndata.problem', { line: p.line, message: msg }) : tr('owndata.problem.noline', { message: msg });
  };

  let pending = null;   // { parsed, fileName } what was read and not kept yet
  let dead = false;
  const status = el('p', { className: 'od-note', role: 'status', 'data-od-status': '' });
  const say = (text, cls = '') => { status.textContent = text || ''; status.className = 'od-note ' + cls; };
  const where = el('p', { className: 'od-note', 'data-od-where': '' });
  const result = el('div', { 'data-od-result': '' });
  const listBox = el('div', { 'data-od-list': '' });

  const file = el('input', { type: 'file', accept: def.accept.join(','), hidden: true, 'data-od-file': '' });
  const paste = el('textarea', { className: 'field-cc', rows: 4, spellcheck: 'false', 'aria-label': tr('owndata.paste'), 'data-od-paste': '' });
  const fTitle = el('input', { type: 'text', className: 'field-cc', maxlength: 200, 'data-od-src': 'title' });
  const fEdition = el('input', { type: 'text', className: 'field-cc', maxlength: 100, 'data-od-src': 'edition' });
  const fNote = el('input', { type: 'text', className: 'field-cc', maxlength: 400, 'data-od-src': 'note' });
  const fName = el('input', { type: 'text', className: 'field-cc', maxlength: 160, 'data-od-name': '' });
  const keepBtn = el('button', { type: 'button', className: 'btn-plot btn-xs-cc od-btn', 'data-od-act': 'keep', disabled: true }, tr('owndata.keep'));
  const field = (label, node, wide = false) => el('label', { className: 'od-field' + (wide ? ' od-wide' : '') }, el('span', {}, label), node);
  const btn = (label, fn, attrs = {}) => el('button', { type: 'button', className: 'btn-line btn-xs-cc od-btn', onclick: fn, ...attrs }, label);

  function show(parsed, fileName) {
    pending = parsed && parsed.ok ? { parsed, fileName } : null;
    const kids = [];
    if (parsed) {
      if (parsed.ok) kids.push(el('p', { className: 'od-ok', 'data-od-read': '' }, tr('owndata.read.ok', { name: parsed.name || stripExt(fileName) || def.label })));
      for (const s of parsed.summary) kids.push(el('p', { className: 'od-note', 'data-od-summary': '' }, s));
      if (parsed.problems.length) kids.push(el('p', { className: 'od-err' }, tr('owndata.problems', { n: parsed.problems.length })), el('ul', { 'data-od-problems': '' }, parsed.problems.map((p) => el('li', { className: 'od-err', 'data-od-problem': p.line }, problemText(p)))));
    }
    result.replaceChildren(...kids);
    keepBtn.disabled = !pending;
    if (pending && !fName.value) fName.value = parsed.name || stripExt(fileName) || def.label;
  }
  function readText(text, fileName = '') {
    const parsed = parseOwn(format, text, fileName);
    if (!parsed.ok && !parsed.problems.length) parsed.problems.push({ line: 0, message: tr('owndata.err.parse') });
    fName.value = '';
    show(parsed, fileName);
    say(parsed.ok ? '' : tr('owndata.badfile', { why: parsed.problems[0] ? problemText(parsed.problems[0]) : '' }), parsed.ok ? '' : 'od-err');
    return parsed;
  }
  file.onchange = async () => {
    const f = file.files && file.files[0]; if (!f) return;
    file.value = '';
    if (f.size > 2 * 1024 * 1024) { show({ ok: false, name: '', summary: [], problems: [{ line: 0, message: tr('owndata.err.size'), code: 'size' }] }, ''); say(tr('owndata.badfile', { why: tr('owndata.err.size') }), 'od-err'); return; }
    readText(await f.text(), f.name);
  };

  async function refresh() {
    if (dead) return;
    const label = () => { const w = store.where(), note = store.note(); where.textContent = tr('owndata.where.' + w) + (note ? ' ' + tr('owndata.note.' + note) : ''); where.setAttribute('data-od-where', w); };
    label();
    let rows = [];
    try { rows = await store.list(format); } catch (e) { say(errText(e), 'od-err'); }
    if (dead) return;
    label();   // a sign-in the Library refused is known only after the read: say device, not Library
    listBox.replaceChildren(rows.length ? el('ul', { className: 'od-list' }, rows.map(row)) : el('p', { className: 'od-note', 'data-od-none': '' }, tr('owndata.none')));
  }

  function row(r) {
    const name = el('strong', {}, r.name);
    const box = el('li', { className: 'od-item', 'data-od-item': r.id, 'data-od-name': r.name });
    const head = el('div', { className: 'od-row' }, name, el('span', { className: 'od-tag', 'data-od-where-row': r.where }, tr('owndata.row.' + r.where)));
    const actions = el('div', { className: 'od-row' });
    const open = async () => store.open(r.id);
    actions.append(
      btn(tr('owndata.use'), async () => {
        try { const o = await open(); const msg = await onUse(o, r); say(msg || '', 'od-ok'); if (onChange) onChange(); } catch (e) { say(errText(e), 'od-err'); }
      }, { 'data-od-act': 'use' }),
      btn(tr('owndata.rename'), () => {
        const inp = el('input', { type: 'text', className: 'field-cc', maxlength: 160, value: r.name, 'aria-label': tr('owndata.name'), 'data-od-rename-input': '' });
        const ok = btn(tr('owndata.rename.ok'), async () => { try { await store.rename(r.id, inp.value); say(tr('owndata.renamed', { name: inp.value }), 'od-ok'); await refresh(); if (onChange) onChange(); } catch (e) { say(errText(e), 'od-err'); } }, { 'data-od-act': 'rename-ok' });
        const cancel = btn(tr('owndata.rename.cancel'), () => refresh(), { 'data-od-act': 'rename-cancel' });
        head.replaceChildren(inp, ok, cancel); inp.focus();
      }, { 'data-od-act': 'rename' }),
      btn(tr('owndata.savefile'), async () => {
        try { const o = await open(); const f = store.fileOf(o); if (download) download(f.name, f.text, f.type); say(tr('owndata.saved', { name: f.name }), 'od-ok'); } catch (e) { say(errText(e), 'od-err'); }
      }, { 'data-od-act': 'savefile' }),
    );
    const rm = btn(tr('owndata.remove'), () => {
      const sure = btn(tr('owndata.remove.sure'), async () => { try { await store.remove(r.id); say(tr('owndata.removed', { name: r.name }), 'od-ok'); await refresh(); if (onChange) onChange(); } catch (e) { say(errText(e), 'od-err'); } }, { className: 'btn-line btn-xs-cc btn-danger od-btn', 'data-od-act': 'remove-sure' });
      rm.replaceWith(sure);
    }, { className: 'btn-line btn-xs-cc btn-danger od-btn', 'data-od-act': 'remove' });
    actions.append(rm);
    box.append(head, r.description ? el('p', { className: 'od-note' }, r.description) : null, actions);
    return box;
  }

  keepBtn.onclick = async () => {
    if (!pending) return;
    keepBtn.disabled = true;
    try {
      const r = await store.keep(format, pending.parsed, { name: fName.value, sourceName: pending.fileName, source: { title: fTitle.value, edition: fEdition.value, note: fNote.value } });
      const nm = fName.value.trim() || pending.parsed.name;
      say((r.fellBack ? tr('owndata.fellback') + ' ' : '') + tr('owndata.kept', { name: nm, where: tr('owndata.where.' + r.where) }), 'od-ok');
      show(null, ''); paste.value = ''; fName.value = '';
      await refresh(); if (onChange) onChange();
    } catch (e) { say(errText(e), 'od-err'); keepBtn.disabled = !pending; }
  };

  const readBtn = btn(tr('owndata.read'), () => { readText(paste.value, ''); }, { 'data-od-act': 'read' });
  const root = el('details', { className: 'od-block', 'data-od-block': format },
    el('summary', {}, el('span', {}, tr('owndata.title')), el('i', { className: 'bi bi-chevron-right od-caret', 'aria-hidden': 'true' })),
    help ? el('p', { className: 'od-note' }, help) : null,
    el('p', { className: 'od-note od-warn' }, tr('owndata.own')),
    where,
    el('div', { className: 'od-row' }, btn(tr('owndata.open'), () => file.click(), { 'data-od-act': 'open' }), file, el('span', { className: 'od-note' }, tr('owndata.accepts', { list: def.accept.join(' ') }))),
    field(tr('owndata.paste'), paste, true), el('div', { className: 'od-row' }, readBtn),
    result,
    el('div', { className: 'od-grid' }, field(tr('owndata.src.title'), fTitle), field(tr('owndata.src.edition'), fEdition), field(tr('owndata.src.note'), fNote, true), field(tr('owndata.name'), fName, true)),
    el('p', { className: 'od-note' }, tr('owndata.src.help')),
    el('div', { className: 'od-row' }, keepBtn),
    el('h4', { style: 'font-size:1em;margin:.6rem 0 .2rem;font-weight:600' }, tr('owndata.list')),
    listBox, status);

  refresh();
  return { el: root, refresh, read: readText, pending: () => pending, destroy() { dead = true; root.remove(); } };
}
