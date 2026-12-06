/* SPDX-License-Identifier: Apache-2.0 */
/**
 * schedule-print.js — the print view of the schedules (0.13 LVS.4; DOM-free): one self-contained HTML document with the connection list, the cable schedule, a
 * termination sheet per cabinet and the riser diagram (inline SVG), set for paper (@media print: landscape, no controls). Every text is escaped.
 *
 *   printHtml({ title, subtitle, sections: [{ title, note?, head: [text], rows: [[text]], svg? (trusted SVG from riserSvg) }], notice, printLabel, lang }) → html text
 */
const esc = (s) => String(s === null || s === undefined ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function printHtml(doc) {
  const css = 'body{font:12px/1.35 Arial,Helvetica,sans-serif;color:#0f172a;margin:16px}h1{font-size:18px;margin:0 0 2px}h2{font-size:14px;margin:18px 0 4px;break-after:avoid}'
    + '.sub{color:#475569;margin:0 0 6px}.note{color:#475569;margin:2px 0 6px}table{border-collapse:collapse;width:100%;margin:2px 0 8px}'
    + 'th,td{border:1px solid #94a3b8;padding:2px 5px;text-align:left;vertical-align:top}th{background:#e2e8f0}tr{break-inside:avoid}'
    + '.svg{overflow:auto}.svg svg{max-width:100%;height:auto}.notice{margin-top:16px;color:#475569;font-size:11px}.bar{margin:0 0 10px}'
    + '@page{size:A4 landscape;margin:10mm}@media print{.bar{display:none}body{margin:0}}';
  const out = ['<!doctype html>', '<html lang="' + esc(doc.lang || 'en') + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(doc.title) + '</title><style>' + css + '</style></head><body>'];
  if (doc.printLabel) out.push('<p class="bar"><button type="button" onclick="window.print()">' + esc(doc.printLabel) + '</button></p>');
  out.push('<h1>' + esc(doc.title) + '</h1>');
  if (doc.subtitle) out.push('<p class="sub">' + esc(doc.subtitle) + '</p>');
  for (const s of doc.sections || []) {
    out.push('<h2>' + esc(s.title) + '</h2>');
    if (s.note) out.push('<p class="note">' + esc(s.note) + '</p>');
    if (s.svg) out.push('<div class="svg">' + s.svg + '</div>');
    if (s.head && s.head.length) {
      out.push('<table><thead><tr>' + s.head.map((h) => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>');
      for (const r of s.rows || []) out.push('<tr>' + r.map((c) => '<td>' + esc(c) + '</td>').join('') + '</tr>');
      out.push('</tbody></table>');
    }
  }
  if (doc.notice) out.push('<p class="notice">' + esc(doc.notice) + '</p>');
  out.push('</body></html>');
  return out.join('\n');
}
