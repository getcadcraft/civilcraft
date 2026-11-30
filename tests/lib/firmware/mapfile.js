/* SPDX-License-Identifier: Apache-2.0 */
/**
 * mapfile.js — reads a GNU linker map file (the text `-Wl,-Map=file.map` writes) into a memory map (0.12 EC.17; DOM-free, no imports).
 * The layout read here is what GNU ld prints (binutils `ld/ldlang.c` prints it; we read the OUTPUT of GNU ld 2.38 on real links in
 * bin/test-firmware.mjs and check the sizes against `size -A` and `nm -S`, we did not read the linker's source). Maps written by other
 * linkers (lld, vendor linkers) have other layouts and are refused with a plain reason, not half-read.
 *
 *   parseMap(text) → { ok, why?, regions, sections, objects, symbols, discarded, totals }
 *     regions   [{ name, origin, length, attrs, used, free, percent, sections: [names] }]   from "Memory Configuration" (not `*default*`)
 *     sections  [{ name, address, size, loadAddress, region, loadRegion, alloc, inputs: [{ section, address, size, file, fill? }] }]
 *     objects   [{ file, size, bySection: { '.text': n } }]   biggest first; only sections that take memory; `*fill*` is the padding
 *     symbols   [{ name, address, section, file }]
 *     totals    { flashLike, ramLike }  bytes in regions that cannot / can be written (from the attributes), when regions exist
 *   A section counts in the region its address is in, and ALSO in the region of its load address when that is another region
 *   (initialised data: it lives in RAM and its start values take flash). Sections that take no memory in the target (debug information,
 *   comments, attributes: address 0 and a name such as .debug_*, .comment, .ARM.attributes, .stab*) are listed with alloc: false.
 *   Zeroed data (.bss, COMMON, .noinit, a heap or stack section) is told by its NAME, because the map does not mark it: `nobits: true`.
 *   Numbers are 64-bit safe up to 2^53 (addresses are read as BigInt and kept as numbers below that; above it the section is not placed).
 */

import { msg } from './messages.js';
const NOALLOC = /^\.(debug|comment|ARM\.attributes|riscv\.attributes|stab|line|symtab|strtab|shstrtab|gnu\.warning|gnu_debug|note\.GNU-stack|gnu\.lto|rel\.debug|rela\.debug)/;
const NOBITS = /^(\.s?bss|\.tbss|COMMON$|\.noinit|\.heap|\.stack|\._user_heap_stack)/;
const hex = (s) => { const b = BigInt(s); return b <= 9007199254740991n ? Number(b) : NaN; };
const HEXW = '0x[0-9a-fA-F]+';

export function parseMap(text) {
  const src = String(text || '').replace(/\r\n?/g, '\n');
  if (!/Linker script and memory map/.test(src)) {
    return { ok: false, why: /^\s*VMA\s+LMA\s+Size\s+Align/m.test(src) ? 'lld' : /Memory Configuration/.test(src) ? 'cut' : 'not_map', regions: [], sections: [], objects: [], symbols: [], discarded: [], totals: {} };
  }
  const lines = src.split('\n');
  const regions = [], sections = [], symbols = [], discarded = [];
  let mode = '', cur = null, pendingOut = null, pendingIn = null, lastIn = null;
  for (let i = 0; i < lines.length; i++) {
    const L = lines[i];
    if (/^Discarded input sections/.test(L)) { mode = 'discard'; continue; }
    if (/^Memory Configuration/.test(L)) { mode = 'memory'; continue; }
    if (/^Linker script and memory map/.test(L)) { mode = 'map'; continue; }
    if (/^Cross Reference Table/.test(L)) { mode = 'xref'; continue; }
    if (/^Archive member included/.test(L) || /^Allocating common symbols/.test(L) || /^Merging program properties/.test(L) || /^As-needed library/.test(L)) { mode = 'skip'; continue; }
    let m;
    if (mode === 'memory') {
      if ((m = new RegExp('^(\\S+)\\s+(' + HEXW + ')\\s+(' + HEXW + ')\\s*(\\S*)\\s*$').exec(L)) && m[1] !== '*default*') regions.push({ name: m[1], origin: hex(m[2]), length: hex(m[3]), attrs: m[4] || '', used: 0, free: 0, percent: 0, sections: [] });
      continue;
    }
    if (mode === 'discard') {
      if ((m = new RegExp('^ (\\S+)\\s+(' + HEXW + ')\\s+(' + HEXW + ')\\s+(.+)$').exec(L))) discarded.push({ section: m[1], size: hex(m[3]), file: m[4].trim() });
      else if ((m = /^ (\S+)$/.exec(L)) && (pendingIn = m[1])) { const n = new RegExp('^\\s+(' + HEXW + ')\\s+(' + HEXW + ')\\s+(.+)$').exec(lines[i + 1] || ''); if (n) { discarded.push({ section: pendingIn, size: hex(n[2]), file: n[3].trim() }); i++; } pendingIn = null; }
      continue;
    }
    if (mode !== 'map') continue;
    if (!L.trim()) continue;
    // an output section: at the left edge
    if ((m = new RegExp('^([^\\s*(][^\\s]*)\\s+(' + HEXW + ')\\s+(' + HEXW + ')(?:\\s+load address\\s+(' + HEXW + '))?\\s*$').exec(L))) { cur = mkOut(m[1], m[2], m[3], m[4]); pendingOut = null; lastIn = null; continue; }
    if ((m = /^([^\s*(][^\s]*)$/.exec(L)) && !/^(LOAD|OUTPUT|START|END|GROUP|INPUT|SEARCH_DIR|TARGET|ENTRY)\b/.test(L)) {
      const n = new RegExp('^\\s+(' + HEXW + ')\\s+(' + HEXW + ')(?:\\s+load address\\s+(' + HEXW + '))?\\s*$').exec(lines[i + 1] || '');
      if (n) { cur = mkOut(m[1], n[1], n[2], n[3]); i++; lastIn = null; } else if (/^\.[\w.]+$/.test(m[1])) { cur = mkOut(m[1], '0x0', '0x0'); lastIn = null; }
      continue;
    }
    if (!cur) continue;
    // an input section: one space in, then name, address, size, file (the name alone when it is long, the rest on the next line)
    if ((m = new RegExp('^ (\\S+)\\s+(' + HEXW + ')\\s+(' + HEXW + ')(?:\\s+(.*))?$').exec(L))) { lastIn = mkIn(m[1], m[2], m[3], m[4]); continue; }
    if ((m = /^ (\S+)$/.exec(L))) {
      const n = new RegExp('^\\s+(' + HEXW + ')\\s+(' + HEXW + ')(?:\\s+(.+))?$').exec(lines[i + 1] || '');
      if (n) { lastIn = mkIn(m[1], n[1], n[2], n[3]); i++; }
      continue;
    }
    // a symbol: address then a name, nothing else (assignments have `=` and are passed over)
    if ((m = new RegExp('^\\s+(' + HEXW + ')\\s+([A-Za-z_.$][\\w.$@]*)$').exec(L))) { symbols.push({ name: m[2], address: hex(m[1]), section: cur.name, file: lastIn ? lastIn.file : '' }); continue; }
  }
  function mkOut(name, a, s, la) { const o = { name, address: hex(a), size: hex(s), loadAddress: la ? hex(la) : null, region: '', loadRegion: '', alloc: true, inputs: [] }; sections.push(o); return o; }
  function mkIn(sec, a, s, file) { const it = { section: sec, address: hex(a), size: hex(s), file: (file || '').trim(), fill: sec === '*fill*' }; if (it.fill) it.file = '*fill*'; cur.inputs.push(it); return it; }

  const inRegion = (addr, size) => regions.find((r) => addr >= r.origin && addr + Math.max(size, 1) <= r.origin + r.length) || null;
  for (const s of sections) {
    s.alloc = !(NOALLOC.test(s.name) || (s.address === 0 && s.size > 0 && NOALLOC.test(s.name)));
    if (/^\/DISCARD\/$/.test(s.name)) s.alloc = false;
    if (!s.alloc || !(s.size > 0) || Number.isNaN(s.address)) continue;
    const r = inRegion(s.address, s.size); if (r) { s.region = r.name; r.used += s.size; r.sections.push(s.name); }
    // a section with no stored image (zeroed data, a stack, a heap) takes no room at its load address even when the map prints one.
    // The map does not say which sections those are, so it is read from the names: the section's own, or all of its inputs'.
    s.nobits = NOBITS.test(s.name) || (s.inputs.length > 0 && s.inputs.every((it) => it.fill || NOBITS.test(it.section)));
    if (!s.nobits && s.loadAddress !== null && !Number.isNaN(s.loadAddress)) { const lr = inRegion(s.loadAddress, s.size); if (lr && lr !== r) { s.loadRegion = lr.name; lr.used += s.size; lr.sections.push(msg('firmware.say.mapfile.start_values', { name: s.name })); } }
  }
  for (const r of regions) { r.free = r.length - r.used; r.percent = r.length > 0 ? (100 * r.used) / r.length : 0; }
  const by = new Map();
  for (const s of sections) { if (!s.alloc) continue; for (const it of s.inputs) { if (!(it.size > 0)) continue; const k = it.file || '(linker)'; if (!by.has(k)) by.set(k, { file: k, size: 0, bySection: {} }); const o = by.get(k); o.size += it.size; o.bySection[s.name] = (o.bySection[s.name] || 0) + it.size; } }
  const objects = [...by.values()].sort((a, b) => b.size - a.size || a.file.localeCompare(b.file));
  const totals = { flashLike: 0, ramLike: 0 };
  for (const r of regions) { if (/w/i.test(r.attrs)) totals.ramLike += r.used; else totals.flashLike += r.used; }
  return { ok: true, regions, sections: sections.filter((s) => s.size > 0 || s.inputs.length), objects, symbols, discarded, totals };
}
