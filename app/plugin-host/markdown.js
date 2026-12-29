/* SPDX-License-Identifier: Apache-2.0 */
/**
 * markdown.js — report window and safe Markdown renderer (ТЗ-004.01 H4).
 *
 * Enabled only by an explicit `format: 'markdown'` flag from the plugin/script; ordinary report text
 * stays plain text. Rendering builds DOM nodes with textContent only: raw HTML is displayed as text,
 * no HTML/JS from a report is ever executed. Links are restricted to http(s).
 */

export const REPORT_LIMITS = Object.freeze({ maxBytes: 512 * 1024, maxLines: 8000, maxTableRows: 500, maxTableCols: 24 });
const INLINE_SRC = '(\\*\\*|__|~~|==)(.+?)\\1|\\[([^\\]\\n]+)\\]\\((https?:\\/\\/[^\\s)<>]+)\\)|(\\*|_)([^\\*\\n_]+)\\5';
const inlineRe = () => new RegExp(INLINE_SRC, 'g');
const codeRe = () => new RegExp('(`+)([\\s\\S]*?)\\1', 'g');

const el = (doc, tag, cls, text) => {
  const n = doc.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};

/** Truncate an oversized report instead of failing or rendering unbounded markup. */
export function boundReport(text, limits = REPORT_LIMITS) {
  let s = String(text ?? '');
  let truncated = false;
  if (s.length > limits.maxBytes * 2) { s = s.slice(0, limits.maxBytes); truncated = true; }
  const lines = s.split('\n');
  if (lines.length > limits.maxLines) { s = lines.slice(0, limits.maxLines).join('\n'); truncated = true; }
  return { text: s, truncated };
}

/** Inline Markdown → DOM nodes. Never uses innerHTML. Regexes are per-call so recursion cannot reset lastIndex. */
function inline(doc, text, depth = 0) {
  const out = [];
  let at = 0;
  const addPlain = (s) => { if (s) out.push(doc.createTextNode(s)); };
  const reCode = codeRe();
  let m;
  while ((m = reCode['exec'](text))) {
    addPlain(text.slice(at, m.index));
    out.push(el(doc, 'code', 'cc-md-code', m[2]));
    at = m.index + m[0].length;
  }
  addPlain(text.slice(at));
  // Now apply emphasis/links over the plain text nodes only (code spans stay literal).
  const nodes = [];
  for (const node of out) {
    if (node.nodeType !== 3) { nodes.push(node); continue; }
    const s = node.nodeValue;
    const reInline = inlineRe();
    let last = 0, hit;
    while ((hit = reInline['exec'](s))) {
      if (hit.index > last) nodes.push(doc.createTextNode(s.slice(last, hit.index)));
      if (hit[3] && hit[4]) {
        const a = el(doc, 'a', 'cc-md-link');
        a.setAttribute('href', hit[4]);
        a.setAttribute('target', '_blank');
        a.setAttribute('rel', 'noopener noreferrer nofollow');
        if (depth < 2) for (const c of inline(doc, hit[3], depth + 1)) a.append(c);
        else a.textContent = hit[3];
        nodes.push(a);
      } else {
        const tag = hit[1] === '**' || hit[1] === '__' ? 'strong' : hit[1] === '~~' ? 'del' : hit[1] === '==' ? 'mark' : 'em';
        const n = el(doc, tag, 'cc-md-' + tag);
        if (depth < 2) for (const c of inline(doc, hit[2] || hit[6], depth + 1)) n.append(c);
        else n.textContent = hit[2] || hit[6];
        nodes.push(n);
      }
      last = hit.index + hit[0].length;
    }
    if (last < s.length) nodes.push(doc.createTextNode(s.slice(last)));
  }
  return nodes;
}

const cells = (row) => {
  const s = String(row).trim().replace(/^\|/, '').replace(/\|$/, '');
  return s.split('|').map((c) => c.trim());
};
const isDivider = (row) => row.match(/^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/);

/** Parse bounded Markdown into a DocumentFragment of safe DOM nodes. */
export function renderMarkdown(text, doc = typeof document !== 'undefined' ? document : null, limits = REPORT_LIMITS) {
  if (!doc) throw new Error('renderMarkdown needs a document');
  const frag = doc.createDocumentFragment();
  const { text: src, truncated } = boundReport(text, limits);
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  let i = 0;
  const isBlockStart = (l) => l.match(/^\s*(#{1,6}\s|```|>\s?|[-*+]\s|\d+[.)]\s|([-*_])\2{2,}\s*$)/) || !l.trim();
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    // Fenced code
    const fence = line.match(/^\s*```([A-Za-z0-9_+-]{0,20})\s*$/);
    if (fence) {
      const body = [];
      i++;
      while (i < lines.length && !lines[i].match(/^\s*```\s*$/)) { body.push(lines[i]); i++; }
      if (i < lines.length) i++;
      const pre = el(doc, 'pre', 'cc-md-pre');
      const code = el(doc, 'code', 'cc-md-block-code', body.join('\n'));
      if (fence[1]) code.setAttribute('data-lang', fence[1]);
      pre.append(code);
      frag.append(pre);
      continue;
    }
    // Heading
    const head = line.match(/^\s*(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (head) {
      const h = el(doc, 'h' + head[1].length, 'cc-md-h');
      for (const c of inline(doc, head[2])) h.append(c);
      frag.append(h); i++; continue;
    }
    // Horizontal rule
    if (line.match(/^\s*([-*_])\1{2,}\s*$/)) { frag.append(el(doc, 'hr', 'cc-md-hr')); i++; continue; }
    // Table (header + divider + body)
    if (line.includes('|') && i + 1 < lines.length && isDivider(lines[i + 1])) {
      const header = cells(line).slice(0, limits.maxTableCols);
      const div = cells(lines[i + 1]);
      const aligns = header.map((_, k) => (div[k] || '').match(/^:-+:$/) ? 'center' : (div[k] || '').match(/^-+:$/) ? 'right' : (div[k] || '').match(/^:-+$/) ? 'left' : '');
      i += 2;
      const table = el(doc, 'table', 'cc-md-table');
      const thead = el(doc, 'thead'), hr = el(doc, 'tr');
      header.forEach((c, k) => { const th = el(doc, 'th', 'cc-md-th'); if (aligns[k]) th.style.textAlign = aligns[k]; for (const n of inline(doc, c)) th.append(n); hr.append(th); });
      thead.append(hr); table.append(thead);
      const tbody = el(doc, 'tbody');
      let rows = 0;
      while (i < lines.length && lines[i].includes('|') && lines[i].trim() && rows < limits.maxTableRows) {
        const tr = el(doc, 'tr', 'cc-md-tr');
        const cs = cells(lines[i]).slice(0, limits.maxTableCols);
        for (let k = 0; k < header.length; k++) {
          const td = el(doc, 'td', 'cc-md-td');
          if (aligns[k]) td.style.textAlign = aligns[k];
          for (const n of inline(doc, cs[k] || '')) td.append(n);
          tr.append(td);
        }
        tbody.append(tr); rows++; i++;
      }
      table.append(tbody); frag.append(table); continue;
    }
    // Blockquote
    if (line.match(/^\s*>\s?/)) {
      const body = [];
      while (i < lines.length && lines[i].match(/^\s*>\s?/)) { body.push(lines[i].replace(/^\s*>\s?/, '')); i++; }
      const q = el(doc, 'blockquote', 'cc-md-quote');
      q.append(renderMarkdown(body.join('\n'), doc, limits));
      frag.append(q); continue;
    }
    // Lists (unordered / ordered), with one level of nesting by indentation
    const ul = line.match(/^\s*[-*+]\s+(.+)$/), ol = line.match(/^\s*\d+[.)]\s+(.+)$/);
    if (ul || ol) {
      const ordered = !!ol;
      const list = el(doc, ordered ? 'ol' : 'ul', ordered ? 'cc-md-ol' : 'cc-md-ul');
      const itemRe = ordered ? /^\s*\d+[.)]\s+(.+)$/ : /^\s*[-*+]\s+(.+)$/;
      const base = line.match(/^\s*/)[0].length;
      while (i < lines.length) {
        const m = lines[i].match(itemRe);
        if (!m) break;
        const indent = lines[i].match(/^\s*/)[0].length;
        if (indent > base + 4) break;
        const li = el(doc, 'li', 'cc-md-li');
        for (const n of inline(doc, m[1])) li.append(n);
        list.append(li); i++;
        // continuation lines belonging to this item (a table header + divider starts a new block)
        while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i]) && !lines[i].match(itemRe)
          && !(lines[i].includes('|') && i + 1 < lines.length && isDivider(lines[i + 1]))) {
          const p = el(doc, 'p', 'cc-md-cont');
          for (const n of inline(doc, lines[i].trim())) p.append(n);
          list.lastElementChild.append(p); i++;
        }
      }
      frag.append(list); continue;
    }
    // Paragraph
    const para = [];
    while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i])) { para.push(lines[i].trim()); i++; }
    if (!para.length) { para.push(lines[i].trim()); i++; }
    const p = el(doc, 'p', 'cc-md-p');
    const joined = para.join('\n');
    // Split by newlines into <br> so inline regex never spans lines
    for (const [k, part] of joined.split('\n').entries()) {
      if (k) p.append(el(doc, 'br'));
      for (const n of inline(doc, part)) p.append(n);
    }
    frag.append(p);
  }
  if (truncated) frag.append(el(doc, 'p', 'cc-md-truncated', '… report truncated at the host size limit'));
  return frag;
}

const CSS = `
.cc-plugin-report-overlay{position:fixed;inset:0;z-index:100000;background:rgba(10,15,25,.62);display:flex;align-items:center;justify-content:center;padding:24px;font:14px/1.5 system-ui,sans-serif;color:var(--ink,#18212f)}
.cc-plugin-report{background:var(--sheet,#fff);color:var(--ink,#18212f);border:1px solid var(--line,#dce2eb);border-radius:10px;box-shadow:0 18px 60px rgba(0,0,0,.3);width:min(980px,100%);max-height:88vh;display:flex;flex-direction:column;overflow:hidden}
.cc-plugin-report-head{display:flex;align-items:center;gap:10px;padding:12px 16px;border-bottom:1px solid var(--line,#dce2eb);background:var(--sheet-2,#f6f8fb)}
.cc-plugin-report-title{font-weight:600;font-size:16px;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--ink,#18212f)}
.cc-plugin-report button{font:inherit;padding:6px 12px;border:1px solid var(--line,#c6d0de);border-radius:6px;background:var(--sheet-2,#fff);color:var(--ink,#18212f);cursor:pointer}
.cc-plugin-report button:hover{background:var(--grid,#eef3fa)}
.cc-plugin-report button:disabled{opacity:.45;cursor:not-allowed}
.cc-plugin-report-body{padding:16px 24px;overflow:auto;user-select:text;-webkit-user-select:text;white-space:normal;color:var(--ink,#18212f)}
.cc-plugin-report-body:focus{outline:none}
.cc-plugin-report-plain{margin:0;font:13px/1.55 ui-monospace,SFMono-Regular,Consolas,monospace;white-space:pre-wrap;word-break:break-word}
.cc-plugin-report-body h1,.cc-plugin-report-body h2,.cc-plugin-report-body h3,.cc-plugin-report-body h4{margin:1em 0 .45em;line-height:1.25;color:var(--ink,#18212f)}
.cc-plugin-report-body h1{font-size:1.6em;border-bottom:1px solid var(--line,#e5eaf2);padding-bottom:.3em}
.cc-plugin-report-body h2{font-size:1.32em}
.cc-plugin-report-body h3{font-size:1.12em}
.cc-plugin-report-body p{margin:.55em 0;color:var(--ink-2,#334155)}
.cc-plugin-report-body ul,.cc-plugin-report-body ol{margin:.5em 0;padding-left:1.6em}
.cc-plugin-report-body li{margin:.2em 0;color:var(--ink-2,#334155)}
.cc-plugin-report-body blockquote{margin:.7em 0;padding:.35em 1em;border-left:3px solid var(--layer-blue,#93b4e6);background:var(--sheet-2,#f4f8ff);color:var(--ink-2,#334155)}
.cc-plugin-report-body pre{margin:.7em 0;padding:12px 14px;background:var(--sheet-2,#f3f5f9);border:1px solid var(--line,#e1e6ef);border-radius:6px;overflow:auto;font:13px/1.5 ui-monospace,Consolas,monospace;color:var(--ink,#18212f)}
.cc-plugin-report-body code.cc-md-code{padding:1px 4px;background:var(--grid,#eef2f8);border-radius:3px;font:12.5px ui-monospace,Consolas,monospace;color:var(--ink,#18212f)}
.cc-plugin-report-body table{border-collapse:collapse;margin:.8em 0;max-width:100%;display:block;overflow:auto}
.cc-plugin-report-body th,.cc-plugin-report-body td{border:1px solid var(--line,#d7dfeb);padding:6px 10px;text-align:left;vertical-align:top;color:var(--ink,#18212f)}
.cc-plugin-report-body th{background:var(--sheet-2,#f1f5fb);font-weight:600}
.cc-plugin-report-body tr:nth-child(even) td{background:var(--sheet,#fafbfd)}
.cc-plugin-report-body mark{background:#fff2a8;color:#17202b;padding:0 2px}
.cc-plugin-report-body a{color:var(--layer-blue,#1d5bb8)}
.cc-plugin-report-body hr{border:0;border-top:1px solid var(--line,#d9e1ec);margin:1em 0}
.cc-plugin-report-body .cc-md-truncated{color:var(--layer-ochre,#8a5a00);font-style:italic}
`;

function injectCss(doc) {
  if (doc.getElementById('cc-plugin-report-css')) return;
  const s = doc.createElement('style');
  s.id = 'cc-plugin-report-css';
  s.textContent = CSS;
  (doc.head || doc.documentElement).append(s);
}

/** Show a plugin report. Rich Markdown is used ONLY when format === 'markdown'. */
export function showMarkdownReport({
  title = 'Report', markdown = '', format = 'text', doc = typeof document !== 'undefined' ? document : null,
  onClose = null, onSave = null, limits = REPORT_LIMITS,
} = {}) {
  if (!doc) throw new Error('showMarkdownReport needs a document');
  injectCss(doc);
  const { text, truncated } = boundReport(markdown, limits);
  const overlay = el(doc, 'div', 'cc-plugin-report-overlay');
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  const box = el(doc, 'div', 'cc-plugin-report');
  const head = el(doc, 'div', 'cc-plugin-report-head');
  head.append(el(doc, 'div', 'cc-plugin-report-title', String(title).slice(0, 160)));
  const copy = el(doc, 'button', '', 'Copy');
  copy.type = 'button';
  const closeBtn = el(doc, 'button', '', 'Close');
  closeBtn.type = 'button';
  let saveBtn = null;
  if (typeof onSave === 'function') {
    saveBtn = el(doc, 'button', '', 'SAVE');
    saveBtn.type = 'button';
    saveBtn.setAttribute('title', 'Save this report to a folder');
    head.append(saveBtn, copy, closeBtn);
  } else head.append(copy, closeBtn);
  const body = el(doc, 'div', 'cc-plugin-report-body');
  body.tabIndex = 0;
  if (format === 'markdown') body.append(renderMarkdown(text, doc, limits));
  else body.append(el(doc, 'pre', 'cc-plugin-report-plain', text + (truncated ? '\n… report truncated at the host size limit' : '')));
  box.append(head, body);
  overlay.append(box);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    overlay.remove();
    doc.removeEventListener('keydown', onKey);
    if (typeof onClose === 'function') onClose();
  };
  const onKey = (ev) => { if (ev.key === 'Escape') close(); };
  doc.addEventListener('keydown', onKey);
  closeBtn.addEventListener('click', close);
  overlay.addEventListener('mousedown', (ev) => { if (ev.target === overlay) close(); });
  copy.addEventListener('click', async () => {
    let done = false;
    try {
      if (doc.defaultView && doc.defaultView.navigator && doc.defaultView.navigator.clipboard) {
        await doc.defaultView.navigator.clipboard.writeText(text);
        done = true;
      }
    } catch { /* fallback below */ }
    if (!done) {
      const ta = el(doc, 'textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      doc.body.append(ta);
      ta.select();
      try { done = !!doc.execCommand('copy'); } catch { done = false; }
      ta.remove();
    }
    copy.textContent = done ? 'Copied' : 'Select text to copy';
    setTimeout(() => { copy.textContent = 'Copy'; }, 1800);
  });
  if (saveBtn) {
    saveBtn.addEventListener('click', async () => {
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving…';
      try {
        const result = await onSave(text, String(title));
        saveBtn.textContent = result ? 'Saved' : 'Cancelled';
      } catch {
        saveBtn.textContent = 'Save failed';
      }
      setTimeout(() => { saveBtn.disabled = false; saveBtn.textContent = 'SAVE'; }, 1800);
    });
  }
  (doc.body || doc.documentElement).append(overlay);
  body.focus();
  return { el: overlay, body, text, close };
}
