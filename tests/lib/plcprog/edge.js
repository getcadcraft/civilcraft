/* SPDX-License-Identifier: Apache-2.0 */
/**
 * edge.js — message definitions for edge data (0.12 EC.18): which tags go out on which topic, with what payload. The add-on defines and
 * checks them and shows the payload the running simulation would send; it does not connect to a broker (a browser page cannot open a raw
 * MQTT socket, and nothing here sends anything).
 *
 * Topic rules are MQTT Version 3.1.1 (OASIS Standard, 29 October 2014; read at docs.oasis-open.org on 2026-11-24):
 *   [MQTT-3.3.2-2]  the topic name of a PUBLISH must not contain wildcard characters (+ and #)
 *   [MQTT-4.7.3-1]  at least one character          [MQTT-4.7.3-2]  no null character
 *   [MQTT-4.7.3-3]  not more than 65535 bytes as UTF-8
 *   section 4.7.2   (non-normative) applications cannot use a topic with a leading $ for their own purposes
 *   section 4.7.3   topic names are case sensitive (so two topics that differ only in case are flagged as a warning, not an error)
 *   section 3.3.1.2 quality of service 0, 1 or 2
 * The payload shape is ours (plain JSON: a time stamp and one value per field); it follows no payload standard.
 * DOM-free; imports nothing.
 */
export const MQTT = { standard: 'MQTT Version 3.1.1 (OASIS Standard)', maxBytes: 65535, qos: [0, 1, 2] };
const bytes = (s) => { let n = 0; for (const ch of String(s)) { const c = ch.codePointAt(0); n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4; } return n; };

/** 'speed=Main.Speed [rpm], running=Main.Run' → [{key, tag, unit}] */
export function parseFields(text) {
  return String(text || '').split(/[,;\n]/).map((s) => s.trim()).filter(Boolean).map((s) => { const m = /^([^=\s]+)\s*=\s*([^\s[]+)\s*(?:\[(.*)\])?$/.exec(s); return m ? { key: m[1], tag: m[2], unit: m[3] || '' } : { key: s, tag: '', unit: '', bad: true }; });
}
/** defs: [{topic, qos, retain, every_ms, fields (text or list)}], tags: [{path, type}] → findings [{code, severity, vars, clause?}] */
export function checkMessages(defs, tags = null) {
  const f = [], seen = new Map(), lower = new Map(), known = tags ? new Map(tags.map((t) => [t.path.toUpperCase(), t])) : null;
  (defs || []).forEach((d, i) => {
    const topic = String(d.topic ?? ''), at = { n: i + 1, topic };
    if (topic.length < 1) { f.push({ code: 'topic.empty', severity: 'error', vars: at, clause: 'MQTT-4.7.3-1' }); return; }
    if (/[+#]/.test(topic)) f.push({ code: 'topic.wildcard', severity: 'error', vars: at, clause: 'MQTT-3.3.2-2' });
    if (topic.includes('\u0000')) f.push({ code: 'topic.null', severity: 'error', vars: at, clause: 'MQTT-4.7.3-2' });
    if (bytes(topic) > MQTT.maxBytes) f.push({ code: 'topic.long', severity: 'error', vars: { ...at, topic: topic.slice(0, 40), bytes: bytes(topic) }, clause: 'MQTT-4.7.3-3' });
    if (topic.startsWith('$')) f.push({ code: 'topic.dollar', severity: 'error', vars: at, clause: '4.7.2' });
    if (topic.startsWith('/') || topic.endsWith('/') || topic.includes('//')) f.push({ code: 'topic.emptylevel', severity: 'warning', vars: at });
    if (seen.has(topic)) f.push({ code: 'topic.duplicate', severity: 'error', vars: { ...at, other: seen.get(topic) } });
    else if (lower.has(topic.toLowerCase())) f.push({ code: 'topic.case', severity: 'warning', vars: { ...at, other: lower.get(topic.toLowerCase()) }, clause: '4.7.3' });
    seen.set(topic, i + 1); lower.set(topic.toLowerCase(), topic);
    if (!MQTT.qos.includes(Number(d.qos ?? 0))) f.push({ code: 'qos', severity: 'error', vars: { ...at, qos: d.qos }, clause: '3.3.1.2' });
    if (d.every_ms !== undefined && d.every_ms !== '' && !(Number(d.every_ms) > 0)) f.push({ code: 'every', severity: 'error', vars: at });
    const fields = Array.isArray(d.fields) ? d.fields : parseFields(d.fields), keys = new Set();
    if (!fields.length) f.push({ code: 'fields.none', severity: 'warning', vars: at });
    for (const x of fields) {
      if (x.bad || !x.tag) { f.push({ code: 'field.form', severity: 'error', vars: { ...at, key: x.key } }); continue; }
      if (keys.has(x.key)) f.push({ code: 'field.duplicate', severity: 'error', vars: { ...at, key: x.key } }); keys.add(x.key);
      if (known && !known.has(x.tag.toUpperCase())) f.push({ code: 'field.tag', severity: 'error', vars: { ...at, key: x.key, tag: x.tag } });
    }
  });
  return f;
}
/** The payload one definition sends at simulated time `ms`: {t, <key>: value...}; read(tag) gives a tag's value. */
export function payload(def, read, ms = 0) {
  const out = { t: ms / 1000 };
  for (const x of Array.isArray(def.fields) ? def.fields : parseFields(def.fields)) { if (x.bad || !x.tag) continue; const v = read(x.tag); out[x.key] = v === undefined ? null : v; }
  return out;
}
/** The definition file a gateway or a script can read. */
export function definitionFile(defs, tags = null, name = 'project') {
  const known = tags ? new Map(tags.map((t) => [t.path.toUpperCase(), t])) : new Map();
  return { format: 'cadcraft-edge-messages', version: 1, project: name, transport: { protocol: 'MQTT', version: '3.1.1' }, payload: 'JSON object: t = seconds since the controller started, then one member per field',
    messages: (defs || []).map((d) => ({ topic: String(d.topic ?? ''), qos: Number(d.qos ?? 0), retain: !!d.retain, every_ms: Number(d.every_ms) || 1000,
      fields: (Array.isArray(d.fields) ? d.fields : parseFields(d.fields)).filter((x) => !x.bad && x.tag).map((x) => ({ key: x.key, tag: x.tag, type: (known.get(x.tag.toUpperCase()) || {}).type || null, unit: x.unit || null })) })) };
}
