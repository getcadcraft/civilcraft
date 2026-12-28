/* SPDX-License-Identifier: Apache-2.0 */
/**
 * codes-ui.js — the "Description keys and line codes" dialog (0.4 V16) and the field-coded lines on the plan.
 * Everything it changes goes through project.setCoding (one undo step); desckeys.js does the work.
 *
 *   createCodes(ctx)   ctx = { root, el, project: () => Project, say, refocus }
 *   → { open(), sceneItems() (lines that line codes make in groups that are not breaklines — breaklines draw as
 *       breaklines — on layer V-NODE-LINE), keyFor(point) → the matching key or null }
 * Dialog (dialog[data-codes-dialog]): line codes on (#cv-lc-on) and their tokens (#cv-lc-begin|end|close, comma
 * separated); a table of keys ([data-codes-rows] rows: code, group, use, description, how many points it catches,
 * remove); Add a key ([data-codes-add]); the live summary ([data-codes-summary]); Apply ([data-codes-go]).
 */

import { stylesOf, parseCsv } from './element-styles.js';
import { styleSelect, putStyle } from './element-styles-ui.js';
import { openPrefs, defaultPref } from './element-prefs.js';
import { t } from './i18n.js';
import { cleanDescKeys, cleanLineCodes, compileKeys, keyStats, figures, figureLine, USES } from './desckeys.js';
import { readFxl, mergeLibrary } from './fxl-read.js';   // MW.1324: a feature code library file into the keys

/** A library file's text: UTF-16 by its byte order mark, else UTF-8. */
async function textOfFile(f) {
  const b = new Uint8Array(await f.arrayBuffer());
  return new TextDecoder(b[0] === 0xff && b[1] === 0xfe ? 'utf-16le' : b[0] === 0xfe && b[1] === 0xff ? 'utf-16be' : 'utf-8').decode(b);
}

const CSV_COLS = ['Code', 'Group', 'Use', 'Element style', 'Existing', 'Description', 'Layer'];   // i18n-ignore: the file's column headings
export function keysToCsv(keys) {
  const cell = (v) => { let x = String(v ?? ''); if (/^[=+\-@\t\r]/.test(x)) x = "'" + x; return /[",\r\n;]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; };
  return [CSV_COLS, ...keys.map((k) => [k.code, k.group, k.use, k.es || '', k.existing ? 'Yes' : 'No', k.label, k.layer || ''])].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
export function keysFromCsv(text) {
  const rows = parseCsv(String(text).replace(/^\uFEFF/, ''));
  const head = (rows.shift() || []).map((h) => h.trim().toLowerCase());
  const at = (name) => head.indexOf(name.toLowerCase());
  if (at('Code') < 0) return [];
  const get = (r, name) => String(r[at(name)] ?? '').replace(/^'(?=[=+\-@\t\r])/, '').trim();
  return cleanDescKeys(rows.map((r) => ({ code: get(r, 'Code'), group: get(r, 'Group'), use: get(r, 'Use').toLowerCase(), es: get(r, 'Element style'), existing: !/^(no|n|false|0)$/i.test(get(r, 'Existing')), label: get(r, 'Description'), layer: at('Layer') < 0 ? '' : get(r, 'Layer') })));
}

export function createCodes(ctx) {
  const { el } = ctx;
  const P = () => ctx.project();
  let uid = 0;

  function open() {
    const p = P(), sf = p.state.surface;
    let rows = (sf.descKeys || []).map((k) => ({ ...k }));
    const lc = cleanLineCodes(sf.lineCodes);
    const id = 'cv-codes-' + (++uid);
    const on = el('input', { type: 'checkbox', id: 'cv-lc-on', checked: lc.on });
    const field = (key, list) => el('input', { type: 'text', className: 'cv-input', id: 'cv-lc-' + key, value: list.join(', ') });
    const begin = field('begin', lc.begin), end = field('end', lc.end), close = field('close', lc.close);
    const pcIn = field('pc', lc.pc || []), ptIn = field('pt', lc.pt || []);   // s-3037: begin / end curve codes
    const tbody = el('tbody', { 'data-codes-rows': '' });
    const summary = el('p', { className: 'cv-note', 'data-codes-summary': '' });
    const current = () => ({ keys: cleanDescKeys(rows), lc: cleanLineCodes({ on: on.checked, begin: begin.value, end: end.value, close: close.value, ...(pcIn.value.trim() || lc.pc ? { pc: pcIn.value } : {}), ...(ptIn.value.trim() || lc.pt ? { pt: ptIn.value } : {}) }) });
    function update() {
      const { keys, lc: l } = current();
      const n = keyStats(p.points, keys);
      const ck = new Map(keys.map((k, i) => [k, n[i]]));
      [...tbody.rows].forEach((tr, i) => { const k = cleanDescKeys([rows[i]])[0]; tr.querySelector('[data-codes-n]').textContent = k ? String(ck.get(keys.find((x) => x.code === k.code)) ?? 0) : '—'; });
      const f = figures(p.points, { keys, lineCodes: l });
      summary.textContent = t('codes.summary', { n: keys.length, keys: keys.length, lines: f.filter((x) => x.coded).length });
    }
    function render() {
      tbody.replaceChildren(...rows.map((r, i) => {
        const inp = (k, w, label) => { const x = el('input', { type: 'text', className: 'cv-input', value: r[k] || '', 'aria-label': label, style: 'width:' + w }); x.addEventListener('input', () => { rows[i][k] = x.value; update(); }); return x; };
        const use = el('select', { className: 'cv-select', 'aria-label': t('codes.col.use.of', { n: i + 1 }) }, el('option', { value: '' }, t('codes.use.keep')), ...USES.map((u) => el('option', { value: u }, t('codes.use.' + u))));
        use.value = r.use || '';
        use.addEventListener('change', () => { rows[i].use = use.value; update(); });
        // s-3037: the key's point style, and whether its points are existing (Yes for a new key)
        const es = styleSelect(el, stylesOf(p.state), ['Point node', 'Point symbol'], r.es, (v) => { putStyle(rows[i], 'es', v); update(); }, { 'aria-label': t('es.field.of', { name: r.code || String(i + 1) }), 'data-codes-es': '', style: 'min-width:8rem' });
        const ex = el('select', { className: 'cv-select', 'aria-label': t('es.existing.of', { name: r.code || String(i + 1) }), 'data-codes-existing': '', style: 'min-width:4.5rem' }, el('option', { value: 'yes' }, t('es.yes')), el('option', { value: 'no' }, t('es.no')));
        ex.value = r.existing ? 'yes' : 'no';
        ex.addEventListener('change', () => { putStyle(rows[i], 'existing', ex.value === 'yes'); update(); });
        return el('tr', {}, el('td', {}, inp('code', '6rem', t('codes.col.code.of', { n: i + 1 }))), el('td', {}, inp('group', '6rem', t('codes.col.group.of', { n: i + 1 }))), el('td', {}, use), el('td', {}, es), el('td', {}, ex),
          el('td', {}, inp('label', '10rem', t('codes.col.label.of', { n: i + 1 }))), el('td', {}, inp('layer', '7rem', t('codes.col.layer.of', { n: i + 1 }))), el('td', { className: 'num', 'data-codes-n': '' }),
          el('td', {}, el('button', { type: 'button', className: 'cv-x', 'aria-label': t('codes.remove.of', { n: i + 1 }), onclick: () => { rows.splice(i, 1); render(); } }, el('i', { className: 'bi bi-x', 'aria-hidden': 'true' }))));
      }));
      update();
    }
    for (const x of [on, begin, end, close, pcIn, ptIn]) x.addEventListener(x === on ? 'change' : 'input', update);
    const add = el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-codes-add': '', onclick: () => { rows.push({ code: '', group: '', use: '', label: '', existing: true }); render(); tbody.rows[tbody.rows.length - 1]?.querySelector('input')?.focus(); } }, t('codes.add'));
    const go = el('button', { type: 'button', className: 'btn-plot btn-sm-cc', 'data-codes-go': '' }, t('codes.apply'));
    // s-3037: the keys out and in as CSV, and saved preference sets
    const toolBtn = (attr, icon, label, onclick) => el('button', { type: 'button', className: 'btn-line btn-sm-cc', [attr]: '', onclick }, el('i', { className: 'bi ' + icon, 'aria-hidden': 'true' }), ' ', label);
    const bExport = toolBtn('data-codes-export', 'bi-download', t('es.export'), () => ctx.download('description-keys.csv', new Blob(['\uFEFF' + keysToCsv(current().keys)], { type: 'text/csv;charset=utf-8' })));
    const file = el('input', { type: 'file', accept: '.csv,text/csv', hidden: true, 'data-codes-file': '' });
    file.addEventListener('change', async () => {
      const f = file.files?.[0];
      file.value = '';
      if (!f || f.size > 2e6) return;
      const got = keysFromCsv(await f.text());
      if (!got.length) { ctx.say(t('es.codes.import.none')); return; }
      // same code = the file's row replaces it; new codes are added; keys not in the file stay
      for (const k of got) { const at = rows.findIndex((r) => String(r.code || '').toUpperCase() === k.code); if (at >= 0) rows[at] = k; else rows.push(k); }
      render();
      ctx.say(t('es.codes.imported', { count: got.length }));
    });
    const bImport = toolBtn('data-codes-import', 'bi-upload', t('es.import'), () => file.click());
    const bPrefs = toolBtn('data-codes-prefs', 'bi-sliders', t('es.prefs'), () => openPrefs({ el, root: ctx.root, kind: 'desckeys', say: ctx.say,
      get: () => { const { keys, lc: l } = current(); return { keys, lineCodes: l }; },
      apply: (v) => { rows = cleanDescKeys(v.keys); const l = cleanLineCodes(v.lineCodes); on.checked = l.on; begin.value = l.begin.join(', '); end.value = l.end.join(', '); close.value = l.close.join(', '); pcIn.value = (l.pc || []).join(', '); ptIn.value = (l.pt || []).join(', '); render(); } }));
    // MW.1324: a feature code library (.fxl): read, previewed, then added in one undo step
    const fxlFile = el('input', { type: 'file', accept: '.fxl,.xml,text/xml', hidden: true, 'data-codes-fxl-file': '' });
    fxlFile.addEventListener('change', () => { const f = fxlFile.files?.[0]; fxlFile.value = ''; if (f) readLibrary(f); });
    const bFxl = toolBtn('data-codes-fxl', 'bi-file-earmark-code', t('codes.fxl.read'), () => fxlFile.click());
    async function readLibrary(f) {
      let lib;
      try {
        if (f.size > 20e6) throw Object.assign(new Error(), { code: 'notfxl' });
        lib = readFxl(await textOfFile(f));
      } catch (e) {
        ctx.say(t('codes.fxl.err.' + (['xml', 'notfxl', 'empty'].includes(e?.code) ? e.code : 'notfxl'), { name: f.name, why: e?.code === 'xml' ? e.message : '' }), true);
        return;
      }
      preview(f.name, lib);
    }
    function preview(name, lib) {
      const hid = id + '-fxl';
      const take = el('select', { className: 'cv-select', id: 'cv-fxl-take' }, el('option', { value: 'mine' }, t('codes.fxl.mine')), el('option', { value: 'file' }, t('codes.fxl.file')));
      const body = el('div', { 'data-fxl-preview': '' });
      const ok = el('button', { type: 'button', className: 'btn-plot btn-sm-cc', 'data-fxl-go': '' }, t('codes.fxl.add'));
      const merged = () => mergeLibrary(current().keys, current().lc, lib, { take: take.value });
      const list = (title, items, attr) => items.length ? [el('h3', { className: 'cv-h3' }, title), el('ul', { [attr]: '', style: 'max-height:10rem;overflow:auto' }, ...items.map((x) => el('li', {}, x)))] : [];
      const keyLine = (code) => { const k = lib.keys.find((x) => x.code === code); return code + ': ' + [k.label, t('codes.use.' + k.use), k.layer].filter(Boolean).join(', '); };
      function show() {
        const m = merged();
        const words = ['begin', 'end', 'close', 'pc', 'pt'].filter((n) => lib.lineCodes[n]).map((n) => t('codes.fxl.lc.' + n, { list: lib.lineCodes[n].join(', ') }));
        body.replaceChildren(
          el('p', { className: 'cv-note', 'data-fxl-summary': '' }, t('codes.fxl.summary', { added: m.added.length, over: m.over.length, skipped: lib.skipped.length })),
          ...list(t('codes.fxl.h.added'), m.added.map(keyLine), 'data-fxl-added'),
          ...list(t('codes.fxl.h.over'), m.over.map(keyLine), 'data-fxl-over'),
          ...(m.over.length ? [el('div', { className: 'cv-props' }, el('label', { for: 'cv-fxl-take' }, t('codes.fxl.take')), take)] : []),
          ...list(t('codes.fxl.h.lines'), words, 'data-fxl-lines'),
          ...list(t('codes.fxl.h.skipped'), lib.skipped.map((s) => (s.what ? s.what + ': ' : '') + t('codes.fxl.skip.' + s.why, { n: s.n || 1 })), 'data-fxl-skipped'));
      }
      take.value = 'file';
      take.addEventListener('change', () => show());
      const x = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('codes.close') }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
      const pd = el('dialog', { className: 'cv-dialog', 'aria-labelledby': hid, 'data-fxl-dialog': '' },
        el('div', { className: 'cv-dlg' },
          el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: hid }, t('codes.fxl.title', { name })), x),
          el('div', { className: 'cv-dlg-body' }, body),
          el('div', { className: 'cv-dlg-foot' }, el('button', { type: 'button', className: 'btn-line btn-sm-cc', onclick: () => pd.close() }, t('codes.cancel')), ok)));
      x.onclick = () => pd.close();
      ok.onclick = () => {
        const m = merged();
        const changed = p.setCoding(m.keys, m.lineCodes, t('codes.fxl.undo'));
        pd.close();
        rows = (p.state.surface.descKeys || []).map((k) => ({ ...k }));
        const l = cleanLineCodes(p.state.surface.lineCodes);
        on.checked = l.on; begin.value = l.begin.join(', '); end.value = l.end.join(', '); close.value = l.close.join(', '); pcIn.value = (l.pc || []).join(', '); ptIn.value = (l.pt || []).join(', ');
        render();
        ctx.say(changed ? t('codes.fxl.done', { added: m.added.length, replaced: m.replaced.length }) : t('codes.same'));
      };
      pd.addEventListener('close', () => pd.remove());
      ctx.root.append(pd);
      show();
      pd.showModal();
      ok.focus();
    }
    if (!rows.length) { const d = defaultPref('desckeys'); if (d) rows = cleanDescKeys(d.keys); }
    const closeBtn = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('codes.close') }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    const row = (label, input) => [el('label', { for: input.id }, label), input];
    const dlg = el('dialog', { className: 'cv-dialog cv-codes', 'aria-labelledby': id + '-h', 'data-codes-dialog': '' },
      el('div', { className: 'cv-dlg' },
        el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: id + '-h' }, t('codes.title')), closeBtn),
        el('div', { className: 'cv-dlg-body' },
          el('h3', { className: 'cv-h3' }, t('codes.keys')),
          el('p', { className: 'cv-note' }, t('codes.keys.lede')),
          el('div', { className: 'cv-table-wrap' }, el('table', { className: 'cv-table' },
            el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, t('codes.col.code')), el('th', { scope: 'col' }, t('codes.col.group')), el('th', { scope: 'col' }, t('codes.col.use')), el('th', { scope: 'col' }, t('es.field')), el('th', { scope: 'col' }, t('es.existing')), el('th', { scope: 'col' }, t('codes.col.label')), el('th', { scope: 'col' }, t('codes.col.layer')), el('th', { scope: 'col', className: 'num' }, t('codes.col.n')), el('th', {}, el('span', { className: 'visually-hidden' }, t('codes.col.remove'))))),
            tbody)),
          el('div', { className: 'cv-actions' }, add, bExport, bImport, bFxl, bPrefs), file, fxlFile,
          el('h3', { className: 'cv-h3' }, t('codes.lines')),
          el('label', { className: 'cv-check', for: 'cv-lc-on' }, on, ' ', t('codes.lines.on')),
          el('div', { className: 'cv-props' }, ...row(t('codes.lines.begin'), begin), ...row(t('codes.lines.end'), end), ...row(t('codes.lines.close'), close), ...row(t('es.codes.pc'), pcIn), ...row(t('es.codes.pt'), ptIn)),
          el('p', { className: 'cv-note' }, t('codes.lines.lede')),
          summary),
        el('div', { className: 'cv-dlg-foot' }, el('button', { type: 'button', className: 'btn-line btn-sm-cc', onclick: () => dlg.close() }, t('codes.cancel')), go)));
    closeBtn.onclick = () => dlg.close();
    // a library file dropped on the dialog is read here, not opened as a drawing
    dlg.addEventListener('dragover', (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; } });
    dlg.addEventListener('drop', (e) => { const f = e.dataTransfer?.files?.[0]; if (!f) return; e.preventDefault(); e.stopPropagation(); readLibrary(f); });
    go.onclick = () => {
      const { keys, lc: l } = current();
      const dropped = rows.filter((r) => String(r.code || '').trim()).length - keys.length;
      const changed = p.setCoding(keys, l, t('codes.undo'));
      dlg.close();
      ctx.say(changed ? t('codes.done', { n: keys.length, keys: keys.length }) + (dropped > 0 ? ' ' + t('codes.dropped', { n: dropped }) : '') : t('codes.same'));
    };
    dlg.addEventListener('close', () => { dlg.remove(); ctx.refocus(); });
    ctx.root.append(dlg);
    render();
    dlg.showModal();
    (rows.length ? go : add).focus();
  }

  function sceneItems() {
    const p = P(), g = p.state.surface.groups;
    if (!p.points.length) return [];
    return p.figures(null, { coded: true }).filter((f) => f.coded && g[f.group] !== 'breakline' && g[f.group] !== 'off')   // 0.11: only the codes a line code shapes are made into objects
      .map((f) => ({ layer: 'V-NODE-LINE', kind: 'poly', pts: figureLine(f), closed: f.closed, z: true }));
  }
  const keyFor = (pt) => { const m = compileKeys(P().state.surface.descKeys || []); const code = String(pt?.d ?? '').trim().split(/\s+/)[0]?.toUpperCase(); return code ? m(code) : null; };
  return { open, sceneItems, keyFor };
}
