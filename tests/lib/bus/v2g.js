/* SPDX-License-Identifier: Apache-2.0 */
/**
 * v2g.js — vehicle-to-grid communication (ISO 15118): the transport header, the discovery messages and the charging messages as XML
 * text, decoded (0.12 EC.20.2). DOM-free.
 *
 * NOT CHECKED AGAINST THE STANDARD, and NOT A FULL DECODER: ISO 15118 is not held by us. What is here is written from public
 * descriptions (open tool documentation and open charging-stack documentation):
 *   - the V2G transfer protocol header, 8 bytes: version 0x01 · inverse 0xFE · payload type (16) · payload length (32). Payload types
 *     0x8001 (an EXI coded message), 0x9000 (discovery request), 0x9001 (discovery response).
 *   - discovery request: security (0x00 with TLS, 0x10 without) · transport (0x00 TCP, 0x10 UDP). Discovery response: server IPv6
 *     address (16) · port (16) · security (8) · transport (8).
 *   - the charging messages are coded as EXI (efficient XML interchange, a binary XML) with a schema-informed grammar. Round 3 adds the
 *     decoder and encoder (exi.js, grammar tables v2gtab2.js / v2gtab20.js built from the XSDs ISO publishes): a payload of type 0x8001 is
 *     decoded when one of the schema sets reads it to the end (m.exi.decoded), else it is shown as bytes (note 'exi_not_decoded'). A
 *     person who has the message as XML text can still read it here (decodeXmlMessage) and turn it into EXI (encodeExi).
 *   - the message names of the second edition (DIN-derived set) below are from public descriptions; field meanings are not interpreted
 *     beyond showing every element and value by its path.
 *
 *   decodeV2gtp(bytes) → { messages: [{ type, typeName, length, discovery?, exi?, problems }], rest }
 *   buildV2gtp(type, payload) · buildDiscoveryRequest({ security, transport }) · buildDiscoveryResponse({ address, port, security, transport })
 *   parseXml(text) → { name, attrs, text, children } | throws · decodeXmlMessage(text) → { message, kind: 'request' | 'response' | 'other', fields: [{ path, value }], sessionId, problems }
 */
import { concat, u16be, u32be } from './bytes.js';
import { createCodec, toXml } from './exi.js';
import * as TAB2 from './v2gtab2.js';
import * as TAB20 from './v2gtab20.js';
import { msg } from './messages.js';

export const CHECKED_AGAINST_STANDARD = false;
// the schema sets: the handshake (supportedAppProtocol), ISO 15118-2, and the four ISO 15118-20 protocols
export const EXI_SETS = { app: TAB2, iso2: TAB2, iso20_ac: TAB20, iso20_dc: TAB20, iso20_acdp: TAB20, iso20_wpt: TAB20 };
export const EXI_SET_NAMES = { app: 'supportedAppProtocol handshake', iso2: 'ISO 15118-2', iso20_ac: 'ISO 15118-20 AC', iso20_dc: 'ISO 15118-20 DC', iso20_acdp: 'ISO 15118-20 ACDP', iso20_wpt: 'ISO 15118-20 WPT' };
// the namespace the handshake negotiates -> the set that follows it
export const NAMESPACE_SET = { 'urn:iso:15118:2:2013:MsgDef': 'iso2', 'urn:iso:std:iso:15118:-20:AC': 'iso20_ac', 'urn:iso:std:iso:15118:-20:DC': 'iso20_dc', 'urn:iso:std:iso:15118:-20:ACDP': 'iso20_acdp', 'urn:iso:std:iso:15118:-20:WPT': 'iso20_wpt' };
const codecs = {};
export const exiCodec = (set) => (codecs[set] ||= createCodec(EXI_SETS[set], set));
export const exiSource = () => ({ iso2: TAB2.SOURCE, iso20: TAB20.SOURCE });
const hexOfBytes = (u) => Array.from(u, (x) => x.toString(16).padStart(2, '0')).join('');

/** decodeExi(bytes, { sets }) → { ok, set, tree, xml, message, kind, sessionId, responseCode, problems, tried:[{ set, error }] }.
 *  Tries the named sets (default: all, handshake first) and keeps the first that reads the whole stream; says which. */
export function decodeExi(input, { sets } = {}) {
  const b = input instanceof Uint8Array ? input : Uint8Array.from(input), tried = [], list = sets && sets.length ? sets : Object.keys(EXI_SETS);
  for (const set of list) {
    try {
      const r = exiCodec(set).decode(b); if (r.problems.length) { tried.push({ set, error: r.problems.join('; ') }); continue; }
      const xml = toXml(r.tree), d = decodeXmlMessage(xml);
      return { ok: true, set, setName: EXI_SET_NAMES[set], tree: r.tree, xml, message: d.message, kind: d.kind, sessionId: d.sessionId, responseCode: d.responseCode || null, fields: d.fields, problems: d.problems, tried };
    } catch (e) { tried.push({ set, error: String(e.message) }); }
  }
  return { ok: false, set: null, tree: null, xml: '', problems: tried.map((t) => t.set + ': ' + t.error), tried };
}
/** encodeExi(treeOrXml, set) → Uint8Array (throws with the reason when the message does not fit the schema). */
export function encodeExi(msg, set) { return exiCodec(set).encode(typeof msg === 'string' ? fromXml(msg) : msg); }
export const exiHex = hexOfBytes;
/** fromXml(text) → tree for exi.js (names without namespaces; xsi:type kept as { name }). */
export function fromXml(text) {
  const conv = (x) => { const attrs = {}; let xsiType; for (const [k, v] of Object.entries(x.attrs)) { if (/^xmlns/.test(k)) continue; if (/^xsi:type$/.test(k)) xsiType = { name: v.replace(/^.*:/, '') }; else if (!/^xsi:/.test(k)) attrs[k.replace(/^.*:/, '')] = v; } const n = { name: x.name, attrs, text: x.children.length ? '' : x.text, children: x.children.map(conv) }; if (xsiType) n.xsiType = xsiType; return n; };
  return conv(parseXml(text));
}
export const PAYLOAD_TYPES = { 0x8001: 'EXI coded message', 0x9000: 'discovery request', 0x9001: 'discovery response' };
export const MESSAGES = ['SessionSetup', 'ServiceDiscovery', 'ServiceDetail', 'PaymentServiceSelection', 'PaymentDetails', 'Authorization', 'ChargeParameterDiscovery', 'PowerDelivery', 'ChargingStatus', 'MeteringReceipt', 'SessionStop', 'CertificateUpdate', 'CertificateInstallation', 'CableCheck', 'PreCharge', 'CurrentDemand', 'WeldingDetection', 'SupportedAppProtocol'];
const SECURITY = { 0x00: 'with TLS', 0x10: 'without TLS' }, TRANSPORT = { 0x00: 'TCP', 0x10: 'UDP' }; // i18n-ignore: protocol terms named by the standard, shown as the standard names them

export function buildV2gtp(type, payload = []) { const p = Uint8Array.from(payload); return concat(Uint8Array.from([0x01, 0xfe, ...u16be(type), ...u32be(p.length)]), p); }
export const buildDiscoveryRequest = ({ security = 0x10, transport = 0x00 } = {}) => buildV2gtp(0x9000, [security, transport]);
export function buildDiscoveryResponse({ address = 'fe80:0:0:0:0:0:0:1', port = 15118, security = 0x10, transport = 0x00 } = {}) {
  const w = address.split(':').map((x) => parseInt(x || '0', 16)); const a = []; for (let i = 0; i < 8; i++) a.push(...u16be(w[i] || 0));
  return buildV2gtp(0x9001, [...a, ...u16be(port), security, transport]);
}
export function decodeV2gtp(input) {
  const b = input instanceof Uint8Array ? input : Uint8Array.from(input), messages = [];
  let o = 0;
  while (b.length - o >= 8) {
    const problems = [];
    if (b[o] !== 0x01 || b[o + 1] !== 0xfe) { messages.push({ offset: o, problems: [msg('busanalysis.m.v2g.not_a_v2g_transfer_protocol')] }); o = b.length; break; }
    const type = (b[o + 2] << 8) | b[o + 3], len = ((b[o + 4] << 24) | (b[o + 5] << 16) | (b[o + 6] << 8) | b[o + 7]) >>> 0, end = o + 8 + len, truncated = end > b.length, p = b.subarray(o + 8, Math.min(end, b.length));
    const m = { offset: o, type, typeName: PAYLOAD_TYPES[type] || null, length: len, problems };
    if (truncated) problems.push(msg('busanalysis.m.v2g.shorter_than_its_length_field'));
    if (!m.typeName) problems.push(msg('busanalysis.m.v2g.payload_type_not_known_to'));
    if (type === 0x9000 && p.length >= 2) m.discovery = { security: SECURITY[p[0]] || p[0], transport: TRANSPORT[p[1]] || p[1] };
    else if (type === 0x9001 && p.length >= 20) { const w = []; for (let i = 0; i < 8; i++) w.push(((p[2 * i] << 8) | p[2 * i + 1]).toString(16)); m.discovery = { address: w.join(':'), port: (p[16] << 8) | p[17], security: SECURITY[p[18]] || p[18], transport: TRANSPORT[p[19]] || p[19] }; }
    else if (type === 0x8001) {
      m.exi = { bytes: p, size: p.length, note: 'exi_not_decoded', cookie: p.length >= 4 && p[0] === 0x24 && p[1] === 0x45 && p[2] === 0x58 && p[3] === 0x49 };
      if (!truncated) { const d = decodeExi(p); if (d.ok) { m.exi.note = 'exi_decoded'; m.exi.decoded = d; } }
    }
    else if (type === 0x9000 || type === 0x9001) problems.push(msg('busanalysis.m.v2g.payload_too_short'));
    messages.push(m); o = end; if (truncated) break;
  }
  return { messages, rest: o < b.length ? b.subarray(o) : new Uint8Array(0) };
}

// ---------------------------------------------------------------- a small XML reader (elements, attributes, text; no DTD, no entities beyond the five)
const ENT = { '&lt;': '<', '&gt;': '>', '&amp;': '&', '&quot;': '"', '&apos;': "'" };
const unesc = (s) => s.replace(/&(lt|gt|amp|quot|apos);/g, (m) => ENT[m]);
export function parseXml(text) {
  const s = String(text).replace(/^﻿/, ''), stack = [], root = { children: [] };
  let i = 0, cur = root;
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<\/([^\s>]+)\s*>|<([^\s/>!?]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m;
  if (s.length > 2e6) throw new Error(msg('busanalysis.m.v2g.xml_too_large'));
  while ((m = re.exec(s))) {
    if (m.index !== i) throw new Error(msg('busanalysis.m.v2g.xml_unexpected_text_at', { i }));
    i = re.lastIndex;
    if (m[1] !== undefined) cur.text = (cur.text || '') + m[1];
    else if (m[2] !== undefined) { const top = stack.pop(); if (!top || top.name !== m[2].replace(/^.*:/, '')) throw new Error(msg('busanalysis.m.v2g.xml_closing_tag_does_not')); cur = stack.length ? stack[stack.length - 1] : root; }
    else if (m[3] !== undefined) {
      const attrs = {}; for (const a of m[4].matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]] = unesc(a[2] ?? a[3]);
      const node = { name: m[3].replace(/^.*:/, ''), attrs, text: '', children: [] };
      cur.children.push(node);
      if (!m[5]) { stack.push(node); cur = node; }
      if (stack.length > 200) throw new Error(msg('busanalysis.m.v2g.xml_nested_too_deeply'));
    } else if (m[6] !== undefined && m[6].trim()) { if (cur === root) throw new Error(msg('busanalysis.m.v2g.xml_text_outside_the_root')); cur.text += unesc(m[6]); }
  }
  if (stack.length) throw new Error(msg('busanalysis.m.v2g.xml_an_element_is_not'));
  if (root.children.length !== 1) throw new Error(msg('busanalysis.m.v2g.xml_needs_exactly_one_root'));
  const trim = (n) => { n.text = n.text.trim(); n.children.forEach(trim); };
  trim(root.children[0]);
  return root.children[0];
}
export function decodeXmlMessage(text) {
  const out = { message: null, kind: 'other', fields: [], sessionId: null, problems: [] };
  let root; try { root = parseXml(text); } catch (e) { out.problems.push(String(e.message)); return out; }
  const walk = (n, path) => { const p = path + '/' + n.name; for (const [k, v] of Object.entries(n.attrs)) if (!/^xmlns/.test(k) && !/^xsi:/.test(k)) out.fields.push({ path: p + '@' + k, value: v }); if (!n.children.length) { if (n.text !== '') out.fields.push({ path: p, value: n.text }); } else n.children.forEach((c) => walk(c, p)); };
  walk(root, '');
  let body = root;
  if (root.name === 'V2G_Message') { const b = root.children.find((c) => c.name === 'Body'); body = b && b.children.length ? b.children[0] : root; const h = root.children.find((c) => c.name === 'Header'); const sid = h && h.children.find((c) => c.name === 'SessionID'); if (sid) out.sessionId = sid.text; }
  const m = /^(.*?)(Req|Res|Request|Response)$/.exec(body.name);
  if (m && m[1] && (MESSAGES.includes(m[1]) || root.name !== 'V2G_Message')) { out.message = m[1]; out.kind = m[2].startsWith('Req') ? 'request' : 'response'; }
  else { out.message = body.name; if (root.name === 'V2G_Message') out.problems.push(msg('busanalysis.m.v2g.not_a_message_name_this')); }
  if (root.name !== 'V2G_Message') { const h = root.children.find((c) => c.name === 'Header'); const sid = h && h.children.find((c) => c.name === 'SessionID'); if (sid) out.sessionId = sid.text; }
  const rc = out.fields.find((f) => /\/ResponseCode$/.test(f.path)); if (rc) out.responseCode = rc.value;
  return out;
}
