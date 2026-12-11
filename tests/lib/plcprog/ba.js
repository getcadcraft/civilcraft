/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: the limits table. `standard` and the two `where` documents are citations, as written; the notes on unchecked limits and the unit words are read by key in panel.js (plcprog.limit.where.<key>, plcprog.limit.unit.<unit>), the text here is their English source. */
/**
 * ba.js — a building automation planner (0.12 EC.18): group addresses, bus lines with their device limits, and object lists, with checks.
 * A planning aid: it counts, adds and compares with limits. It does not commission anything and replaces no vendor tool.
 *
 * EVERY LIMIT carries where it comes from (LIMITS below). `checked` says how far we got:
 *   'standard'  read in the standard itself
 *   'source'    read in a named public document that quotes it (the document is named in `where`)
 *   'unchecked' NOT CHECKED AGAINST THE STANDARD: a commonly quoted figure we could not read at its source; the panel says so on every line
 * No standard's text is copied; the descriptions are ours. Starting figures (device currents) are not from any standard and are marked.
 *
 * Voltage drop on a two-wire bus: U = 2 · L · I · ρ / A  (loop of length 2L, Ohm's law), copper ρ = 1/58 Ω·mm²/m (the International
 * Annealed Copper Standard value at 20 °C; the figure is the IACS definition, not read in IEC 60028 here). The current is taken as the
 * whole line current at the far end, which is the worst case for a single run.
 * DOM-free; imports nothing.
 */
const BECKHOFF = 'Beckhoff Application Note DK9222-1210-0037 "KNX/EIB" (public PDF, read 2026-11-24)';
const DALI_KEY = 'DALI Alliance, "Key features" page, dali-alliance.org (read 2026-11-24)';
const NOT_READ = 'commonly quoted; not read at its source';
export const LIMITS = {
  'knx.segment.devices': { value: 64, unit: 'devices', standard: 'KNX TP1 topology (ISO/IEC 14543-3)', where: BECKHOFF, checked: 'source' },
  'knx.line.segments': { value: 4, unit: 'segments', standard: 'KNX TP1 topology (ISO/IEC 14543-3)', where: BECKHOFF, checked: 'source' },
  'knx.area.lines': { value: 15, unit: 'lines', standard: 'KNX TP1 topology (ISO/IEC 14543-3)', where: BECKHOFF, checked: 'source' },
  'knx.areas': { value: 15, unit: 'areas', standard: 'KNX TP1 topology (ISO/IEC 14543-3)', where: BECKHOFF, checked: 'source' },
  'knx.cable.total': { value: 1000, unit: 'm', standard: 'KNX TP1 cable lengths (ISO/IEC 14543-3)', where: BECKHOFF, checked: 'source' },
  'knx.cable.psuDevice': { value: 350, unit: 'm', standard: 'KNX TP1 cable lengths (ISO/IEC 14543-3)', where: BECKHOFF, checked: 'source' },
  'knx.cable.deviceDevice': { value: 700, unit: 'm', standard: 'KNX TP1 cable lengths (ISO/IEC 14543-3)', where: BECKHOFF, checked: 'source' },
  'knx.ga.main': { value: 31, unit: '', standard: 'KNX group address, three-level and two-level styles', where: NOT_READ + ' (the Beckhoff note above describes an older 15-bit form with 16 main groups)', checked: 'unchecked' },
  'knx.ga.middle': { value: 7, unit: '', standard: 'KNX group address, three-level style', where: NOT_READ, checked: 'unchecked' },
  'knx.ga.sub3': { value: 255, unit: '', standard: 'KNX group address, three-level style', where: NOT_READ, checked: 'unchecked' },
  'knx.ga.sub2': { value: 2047, unit: '', standard: 'KNX group address, two-level style', where: NOT_READ, checked: 'unchecked' },
  'knx.ga.free': { value: 65535, unit: '', standard: 'KNX group address, free style (16 bit)', where: NOT_READ, checked: 'unchecked' },
  'dali.gear': { value: 64, unit: 'control gear', standard: 'DALI (IEC 62386)', where: DALI_KEY, checked: 'source' },
  'dali.inputs': { value: 64, unit: 'control devices', standard: 'DALI-2 (IEC 62386)', where: DALI_KEY, checked: 'source' },
  'dali.scenes': { value: 16, unit: 'scenes', standard: 'DALI (IEC 62386)', where: DALI_KEY, checked: 'source' },
  'dali.groups': { value: 16, unit: 'groups', standard: 'DALI (IEC 62386)', where: NOT_READ + ' (quoted on makers\' pages)', checked: 'unchecked' },
  'dali.current': { value: 250, unit: 'mA', standard: 'DALI bus power supply (IEC 62386)', where: NOT_READ + ' (quoted in a DALI Alliance designer\'s guide and on makers\' pages)', checked: 'unchecked' },
  'dali.drop': { value: 2, unit: 'V', standard: 'DALI bus voltage drop (IEC 62386)', where: NOT_READ + ' (quoted on makers\' pages)', checked: 'unchecked' },
  'dali.length': { value: 300, unit: 'm', standard: 'DALI bus length (IEC 62386)', where: NOT_READ + ' (quoted on makers\' pages)', checked: 'unchecked' },
  'object.instance': { value: 4194302, unit: '', standard: 'BACnet object identifier, 22-bit instance (ASHRAE 135)', where: NOT_READ, checked: 'unchecked' },
};
/** Starting figures: NOT from any standard. A device row's own figure overrules them. */
export const STARTING = { knxDevice_mA: 10, daliGear_mA: 2, daliInput_mA: 10 };
/** Bits carried by a datapoint type's main number. Commonly quoted sizes; not checked against the KNX datapoint specification. */
export const DPT_BITS = { 1: 1, 2: 2, 3: 4, 4: 8, 5: 8, 6: 8, 7: 16, 8: 16, 9: 16, 10: 24, 11: 24, 12: 32, 13: 32, 14: 32, 16: 112, 17: 8, 18: 8, 19: 64, 20: 8 };
export const OBJECT_TYPES = ['AI', 'AO', 'AV', 'BI', 'BO', 'BV', 'MSI', 'MSO', 'MSV'];
export const RHO_COPPER = 1 / 58;   // Ω·mm²/m

const int = (s) => (/^\d+$/.test(String(s).trim()) ? Number(s) : NaN);
/** '1/2/3' → {ok, n (the 16-bit number), parts}; style '3' | '2' | 'free'. */
export function parseGroupAddress(text, style = '3') {
  const p = String(text).trim().split('/').map(int), L = (k) => LIMITS[k].value;
  if (p.some((x) => Number.isNaN(x))) return { ok: false, why: 'form' };
  if (style === '3') { if (p.length !== 3) return { ok: false, why: 'form' }; if (p[0] > L('knx.ga.main') || p[1] > L('knx.ga.middle') || p[2] > L('knx.ga.sub3')) return { ok: false, why: 'range' }; return { ok: true, n: p[0] * 2048 + p[1] * 256 + p[2], parts: p }; }
  if (style === '2') { if (p.length !== 2) return { ok: false, why: 'form' }; if (p[0] > L('knx.ga.main') || p[1] > L('knx.ga.sub2')) return { ok: false, why: 'range' }; return { ok: true, n: p[0] * 2048 + p[1], parts: p }; }
  if (p.length !== 1) return { ok: false, why: 'form' }; if (p[0] > L('knx.ga.free')) return { ok: false, why: 'range' };
  return { ok: true, n: p[0], parts: p };
}
export function formatGroupAddress(n, style = '3') { return style === '3' ? (n >> 11) + '/' + ((n >> 8) & 7) + '/' + (n & 255) : style === '2' ? (n >> 11) + '/' + (n & 2047) : String(n); }
const dptMain = (d) => { const m = /^(\d+)(\.\d+)?$/.exec(String(d || '').trim()); return m ? Number(m[1]) : null; };
/** A device's group links: '1/0/1, 1/0/2:5.001' → [{group, dpt}] */
export const parseLinks = (s) => String(s || '').split(/[,;]/).map((x) => x.trim()).filter(Boolean).map((x) => { const [g, d] = x.split(':'); return { group: g.trim(), dpt: d ? d.trim() : null }; });

export function busDrop(current_mA, length_m, mm2) { return (2 * length_m * (current_mA / 1000) * RHO_COPPER) / mm2; }

/**
 * model = {gaStyle, groups: [{address, name, dpt}], lines: [{name, kind: 'knx' | 'dali', area, line, segments, psu_mA, cable_m, psuDevice_m, deviceDevice_m, mm2}],
 *          devices: [{line, name, address, role: 'gear' | 'input', mA, links}], objects: [{device, type, instance, name}]}
 * → {findings: [{code, severity, vars, limit?}], lines: [{name, kind, devices, gear, inputs, current_mA, drop_V}], limitsUsed: [keys]}
 */
export function checkBa(model) {
  const f = [], used = new Set();
  const add = (code, severity, vars = {}, limit = null) => { if (limit) used.add(limit); f.push({ code, severity, vars, ...(limit ? { limit } : {}) }); };
  const style = ['3', '2', 'free'].includes(model.gaStyle) ? model.gaStyle : '3';
  const groups = new Map(), linked = new Map();
  for (const g of model.groups || []) {
    const r = parseGroupAddress(g.address, style);
    if (!r.ok) { add(r.why === 'range' ? 'ga.range' : 'ga.form', 'error', { address: g.address }, r.why === 'range' ? (style === 'free' ? 'knx.ga.free' : 'knx.ga.main') : null); continue; }
    if (r.n === 0) { add('ga.zero', 'error', { address: g.address }); continue; }
    if (groups.has(r.n)) { add('ga.duplicate', 'error', { address: g.address, name: g.name || '', other: groups.get(r.n).name || '' }); continue; }
    if (g.dpt && dptMain(g.dpt) === null) add('ga.dpt', 'warning', { address: g.address, dpt: g.dpt });
    groups.set(r.n, g); linked.set(r.n, 0);
  }
  const lines = new Map((model.lines || []).map((l) => [String(l.name), l])), per = new Map(), indiv = new Map(), topo = new Map();
  for (const l of model.lines || []) {
    per.set(String(l.name), { devices: [], current: 0 });
    if (l.kind === 'knx') {
      const a = Number(l.area), ln = Number(l.line);
      if (!(a >= 0 && a <= LIMITS['knx.areas'].value)) add('knx.area', 'error', { line: l.name, area: l.area }, 'knx.areas');
      if (!(ln >= 0 && ln <= LIMITS['knx.area.lines'].value)) add('knx.lineno', 'error', { line: l.name, n: l.line }, 'knx.area.lines');
      const key = a + '.' + ln; if (topo.has(key)) add('knx.line.duplicate', 'error', { line: l.name, other: topo.get(key), at: key }); else topo.set(key, l.name);
    }
  }
  for (const d of model.devices || []) {
    const l = lines.get(String(d.line)), p = per.get(String(d.line));
    if (!l) { add('device.line', 'error', { device: d.name, line: d.line }); continue; }
    const starting = l.kind === 'knx' ? STARTING.knxDevice_mA : d.role === 'input' ? STARTING.daliInput_mA : STARTING.daliGear_mA;
    const mA = d.mA === '' || d.mA === undefined || d.mA === null ? starting : Number(d.mA);
    if (!(mA >= 0)) add('device.current', 'error', { device: d.name });
    p.devices.push(d); p.current += mA >= 0 ? mA : 0;
    if (l.kind === 'knx') {
      const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(d.address || '').trim());
      if (!m || Number(m[1]) > 15 || Number(m[2]) > 15 || Number(m[3]) > 255) add('knx.address.form', 'error', { device: d.name, address: d.address || '' });
      else {
        if (Number(m[1]) !== Number(l.area) || Number(m[2]) !== Number(l.line)) add('knx.address.line', 'error', { device: d.name, address: d.address, line: l.name, at: l.area + '.' + l.line });
        if (indiv.has(d.address.trim())) add('knx.address.duplicate', 'error', { device: d.name, other: indiv.get(d.address.trim()), address: d.address }); else indiv.set(d.address.trim(), d.name);
      }
      for (const k of parseLinks(d.links)) {
        const r = parseGroupAddress(k.group, style);
        if (!r.ok || !groups.has(r.n)) { add('link.unknown', 'error', { device: d.name, address: k.group }); continue; }
        linked.set(r.n, linked.get(r.n) + 1);
        const g = groups.get(r.n), a = dptMain(k.dpt), b = dptMain(g.dpt);
        if (a !== null && b !== null && DPT_BITS[a] !== undefined && DPT_BITS[b] !== undefined && DPT_BITS[a] !== DPT_BITS[b]) add('link.size', 'error', { device: d.name, address: k.group, dpt: k.dpt, bits: DPT_BITS[a], groupDpt: g.dpt, groupBits: DPT_BITS[b] });
      }
    } else {
      const a = String(d.address ?? '').trim();
      if (a !== '') { const n = int(a); if (!(n >= 0 && n <= 63)) add('dali.address', 'error', { device: d.name, address: a }, d.role === 'input' ? 'dali.inputs' : 'dali.gear'); else { const key = l.name + '|' + (d.role === 'input' ? 'i' : 'g') + n; if (indiv.has(key)) add('dali.address.duplicate', 'error', { device: d.name, other: indiv.get(key), address: a, line: l.name }); else indiv.set(key, d.name); } }
      for (const k of parseLinks(d.links)) { const n = int(k.group); if (!(n >= 0 && n < LIMITS['dali.groups'].value)) add('dali.group', 'error', { device: d.name, group: k.group }, 'dali.groups'); }
    }
  }
  for (const [n, c] of linked) if (c === 0) add('ga.unused', 'warning', { address: groups.get(n).address, name: groups.get(n).name || '' }); else if (c === 1) add('ga.single', 'warning', { address: groups.get(n).address, name: groups.get(n).name || '' });
  const summary = [];
  for (const l of model.lines || []) {
    const p = per.get(String(l.name)), n = p.devices.length, psu = Number(l.psu_mA) || 0, len = Number(l.cable_m) || 0, row = { name: l.name, kind: l.kind, devices: n, current_mA: p.current, drop_V: null };
    if (l.kind === 'knx') {
      const segs = Math.min(Math.max(1, Math.round(Number(l.segments) || 1)), 99);
      if (segs > LIMITS['knx.line.segments'].value) add('knx.segments', 'error', { line: l.name, n: segs, max: LIMITS['knx.line.segments'].value }, 'knx.line.segments');
      if (n > segs * LIMITS['knx.segment.devices'].value) add('knx.devices', 'error', { line: l.name, n, max: segs * LIMITS['knx.segment.devices'].value, segments: segs }, 'knx.segment.devices');
      if (len > segs * LIMITS['knx.cable.total'].value) add('knx.cable.total', 'error', { line: l.name, n: len, max: segs * LIMITS['knx.cable.total'].value }, 'knx.cable.total');
      if (Number(l.psuDevice_m) > LIMITS['knx.cable.psuDevice'].value) add('knx.cable.psu', 'error', { line: l.name, n: Number(l.psuDevice_m), max: LIMITS['knx.cable.psuDevice'].value }, 'knx.cable.psuDevice');
      if (Number(l.deviceDevice_m) > LIMITS['knx.cable.deviceDevice'].value) add('knx.cable.device', 'error', { line: l.name, n: Number(l.deviceDevice_m), max: LIMITS['knx.cable.deviceDevice'].value }, 'knx.cable.deviceDevice');
    } else {
      const gear = p.devices.filter((d) => d.role !== 'input').length, inputs = n - gear; row.gear = gear; row.inputs = inputs;
      if (gear > LIMITS['dali.gear'].value) add('dali.gear', 'error', { line: l.name, n: gear, max: LIMITS['dali.gear'].value }, 'dali.gear');
      if (inputs > LIMITS['dali.inputs'].value) add('dali.inputs', 'error', { line: l.name, n: inputs, max: LIMITS['dali.inputs'].value }, 'dali.inputs');
      if (psu > LIMITS['dali.current'].value) add('dali.psu', 'error', { line: l.name, n: psu, max: LIMITS['dali.current'].value }, 'dali.current');
      if (len > LIMITS['dali.length'].value) add('dali.length', 'error', { line: l.name, n: len, max: LIMITS['dali.length'].value }, 'dali.length');
      const mm2 = Number(l.mm2) || 0;
      if (len > 0 && mm2 > 0) { row.drop_V = busDrop(p.current, len, mm2); if (row.drop_V > LIMITS['dali.drop'].value) add('dali.drop', 'error', { line: l.name, n: row.drop_V.toFixed(2), max: LIMITS['dali.drop'].value }, 'dali.drop'); }
      else if (n) add('dali.nocable', 'warning', { line: l.name });
    }
    if (psu > 0 && p.current > psu) add('line.current', 'error', { line: l.name, n: Math.round(p.current * 10) / 10, max: psu });
    if (n && !(psu > 0)) add('line.nopsu', 'warning', { line: l.name });
    summary.push(row);
  }
  const devNames = new Set((model.devices || []).map((d) => String(d.name))), objKey = new Map(), objName = new Map();
  for (const o of model.objects || []) {
    if (!devNames.has(String(o.device))) add('object.device', 'error', { object: o.name || '', device: o.device });
    if (!OBJECT_TYPES.includes(o.type)) { add('object.type', 'error', { object: o.name || '', type: o.type }); continue; }
    const n = int(o.instance);
    if (!(n >= 0 && n <= LIMITS['object.instance'].value)) { add('object.instance', 'error', { object: o.name || '', instance: o.instance, max: LIMITS['object.instance'].value }, 'object.instance'); continue; }
    const k = o.device + '|' + o.type + '|' + n; if (objKey.has(k)) add('object.duplicate', 'error', { device: o.device, type: o.type, instance: n, object: o.name || '', other: objKey.get(k) }); else objKey.set(k, o.name || '');
    const nk = o.device + '|' + String(o.name || '').toLowerCase(); if (o.name && objName.has(nk)) add('object.name', 'warning', { device: o.device, object: o.name }); else objName.set(nk, true);
  }
  return { findings: f, lines: summary, limitsUsed: [...used] };
}

/** The object list as CSV (device, type, instance, name). Cells that look like formulas get a leading quote. */
export function objectsCsv(model, head = ['Device', 'Type', 'Instance', 'Name']) {
  const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return [head, ...(model.objects || []).map((o) => [o.device, o.type, o.instance, o.name])].map((r) => r.map(cell).join(',')).join('\n') + '\n';
}
/** The group addresses as CSV (address, name, datapoint type). */
export function groupsCsv(model, head = ['Group address', 'Name', 'Datapoint type']) {
  const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return [head, ...(model.groups || []).map((g) => [g.address, g.name, g.dpt])].map((r) => r.map(cell).join(',')).join('\n') + '\n';
}
