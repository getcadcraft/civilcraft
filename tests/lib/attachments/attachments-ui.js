/* SPDX-License-Identifier: Apache-2.0 */
/**
 * attachments-ui.js: the Attachments block of a design (0.15 MW.691). Canonical: lib/attachments/, copied to the apps by
 * tools/attachments/sync.mjs (never edit a copy).
 *
 *   mountAttachments(ctx) → { block(), addFiles(files) }
 *   ctx = { t, say(msg, isError), owner() → the design object the list belongs to, list() → the list, change(label, next)
 *           (one undo step, then redraw), redraw(), download(bytes, name, type), desktop: bool, size?() → the design file's
 *           length now, maxDoc?: the longest file the app opens again, classes: { head, note, input, button, remove } }
 */
import * as AT from './attachments.js';

export function mountAttachments(ctx) {
  const { t, classes: c } = ctx;
  let refused = null;   // { owner, lines } — what the last add would not take, said in the list
  let busy = false;

  const make = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) { if (k === 'dataset') Object.assign(n.dataset, v); else if (k.includes('-') || k === 'role') n.setAttribute(k, v); else n[k] = v; }
    n.append(...kids.filter((x) => x !== null && x !== undefined && x !== ''));
    return n;
  };
  const sizeText = (n) => (n < 1024 ? t('attach.size.b', { n }) : n < 1024 * 1024 ? t('attach.size.kb', { n: Math.round(n / 1024) }) : t('attach.size.mb', { n: (Math.round(n / 104857.6) / 10).toLocaleString() }));
  const why = (code, name, size) => t('attach.err.' + code, { name, size: sizeText(size), file: sizeText(AT.MAX_FILE), total: sizeText(AT.MAX_TOTAL), count: AT.MAX_COUNT });

  async function addFiles(files) {
    const picked = [...(files || [])];
    if (!picked.length || busy) return;
    busy = true;
    try {
      const owner = ctx.owner();
      let list = ctx.list() || [], added = 0, grow = 0;
      const lines = [];
      const base = ctx.maxDoc && ctx.size ? ctx.size() : 0;
      for (const f of picked) {
        const name = AT.cleanName(f.name);
        let code = AT.refusal(list, f.size);
        if (!code && base && base + grow + Math.ceil(f.size / 3) * 4 > ctx.maxDoc) code = 'design';
        if (code) { lines.push(why(code, name, f.size)); continue; }
        let bytes;
        try { bytes = new Uint8Array(await f.arrayBuffer()); } catch { lines.push(t('attach.err.read', { name })); continue; }
        const r = AT.add(list, { name, type: f.type, bytes });
        if (!r.ok) { lines.push(why(r.code, name, bytes.length)); continue; }
        list = r.list; added++; grow += r.item.data.length;
      }
      if (ctx.owner() !== owner) return;   // another design was opened while the files were read
      refused = lines.length ? { owner, lines } : null;
      if (added) ctx.change(t('attach.undo.add'), list); else ctx.redraw();
      ctx.say([added ? t('attach.added', { n: added }) : '', ...lines].filter(Boolean).join(' '), !!lines.length);
    } finally { busy = false; }
  }

  const blob = (a, type) => new Blob([AT.fromB64(a.data)], { type });
  function openCopy(a) {
    const type = ctx.desktop ? null : AT.viewType(a.name);
    if (!type) { saveCopy(a); return; }
    const url = URL.createObjectURL(blob(a, type));
    const link = make('a', { href: url, target: '_blank', rel: 'noopener' });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 120000);
    ctx.say(t('attach.opened', { name: a.name }));
  }
  function saveCopy(a) {
    ctx.download(AT.fromB64(a.data), a.name, a.type);
    ctx.say(t('attach.saved', { name: a.name }));
  }

  function block() {
    const list = ctx.list() || [];
    const input = make('input', { type: 'file', multiple: true, hidden: true, dataset: { attachInput: '' } });
    input.addEventListener('change', () => { const f = [...input.files]; input.value = ''; addFiles(f); });
    const button = (label, data, fn, cls = c.button) => { const b = make('button', { type: 'button', className: cls, dataset: data }, label); b.addEventListener('click', fn); return b; };
    const rows = list.map((a) => {
      const name = make('input', { type: 'text', className: c.input, value: a.name, maxLength: AT.MAX_NAME, 'aria-label': t('attach.name', { name: a.name }), dataset: { attachName: '' } });
      name.addEventListener('change', () => { const next = AT.rename(ctx.list(), a.id, name.value); if (next === ctx.list()) ctx.redraw(); else ctx.change(t('attach.undo.rename'), next); });
      name.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') name.blur(); });
      const x = button('×', { attachRemove: '' }, () => { refused = null; ctx.change(t('attach.undo.remove'), AT.remove(ctx.list(), a.id)); ctx.say(t('attach.removed', { name: a.name })); }, c.remove);
      x.setAttribute('aria-label', t('attach.remove', { name: a.name }));
      return make('li', { className: 'cc-attach-row', dataset: { attachRow: a.id }, style: 'display:flex;flex-wrap:wrap;gap:.3rem;align-items:center;padding:.3rem 0;border-bottom:1px solid var(--line, #8884)' },
        make('span', { style: 'display:flex;gap:.3rem;align-items:center;width:100%' }, name, x),
        make('span', { className: c.note, style: 'flex:1;margin:0', dataset: { attachSize: '' } }, sizeText(a.size)),
        button(t(ctx.desktop || !AT.viewType(a.name) ? 'attach.open_save' : 'attach.open'), { attachOpen: '' }, () => openCopy(a)),
        button(t('attach.save'), { attachSave: '' }, () => saveCopy(a)));
    });
    const box = make('div', { className: 'cc-attach', dataset: { attachments: '' } },
      c.head ? make('p', { className: c.head }, t('attach.title')) : null,
      rows.length ? make('ul', { style: 'list-style:none;padding:0;margin:0' }, ...rows) : make('p', { className: c.note, dataset: { attachNone: '' } }, t('attach.none')),
      rows.length ? make('p', { className: c.note, dataset: { attachTotal: '' } }, t('attach.total', { n: list.length, size: sizeText(AT.totalSize(list)), max: sizeText(AT.MAX_TOTAL) })) : null,
      refused && refused.owner === ctx.owner() ? make('p', { className: c.note, role: 'alert', style: 'color:var(--danger, #b02a37)', dataset: { attachRefused: '' } }, refused.lines.join(' ')) : null,
      make('div', { style: 'margin-top:.4rem' }, button(t('attach.add'), { attachAdd: '' }, () => input.click()), input),
      make('p', { className: c.note }, t('attach.limits', { file: sizeText(AT.MAX_FILE), total: sizeText(AT.MAX_TOTAL) })));
    const files = (e) => e.dataTransfer?.types.includes('Files');
    const mark = (on) => { box.style.outline = on ? '2px dashed currentColor' : ''; };
    box.addEventListener('dragover', (e) => { if (files(e)) { e.preventDefault(); e.stopPropagation(); mark(true); } });
    box.addEventListener('dragleave', (e) => { if (!box.contains(e.relatedTarget)) mark(false); });
    box.addEventListener('drop', (e) => { if (!files(e)) return; e.preventDefault(); e.stopPropagation(); mark(false); addFiles(e.dataTransfer.files); });
    return box;
  }

  return { block, addFiles };
}
