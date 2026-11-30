/* SPDX-License-Identifier: Apache-2.0 */
/**
 * dbc.js — CAN and CAN FD databases in the DBC text format, read and written (0.12 EC.20). DOM-free; imports ./signal.js.
 * Our own reader and writer, written from the public descriptions of the format (the "DBC File Format Documentation" that circulates
 * publicly, and the many open example databases); no other reader's code was read.
 *
 * Read and written, round-trip exact: VERSION, NS_, BS_, BU_ (nodes), VAL_TABLE_, BO_ (messages; bit 31 of the id marks a 29-bit id),
 * SG_ (signals: start|length@order sign (factor,offset) [min|max] "unit" receivers; multiplexer M and multiplexed mN), CM_ (comments
 * on the database, nodes, messages, signals), BA_DEF_ / BA_DEF_DEF_ / BA_ (attributes on the database, nodes, messages, signals),
 * VAL_ (value texts), SIG_VALTYPE_ (IEEE float signals).
 * Kept word for word but NOT interpreted (they come back at the end of the written file): SG_MUL_VAL_ (extended multiplexing),
 * SIG_GROUP_, EV_ and the other environment-variable statements, BO_TX_BU_, BA_DEF_REL_ / BA_REL_, SGTYPE_ and anything else.
 * CAN FD is not part of the DBC grammar: a message is treated as CAN FD when it is longer than 8 bytes or when its "VFrameFormat"
 * attribute names an FD format. That attribute name is a convention of common tools, not a standard.
 *
 *   parseDbc(text) → db      writeDbc(db) → text      emptyDb() → db
 *   findMessage(db, id, extended) → msg | null      attr(db, name, scope, key) → value (own, else the default)
 *   cycleMs(db, msg) → number | null (attribute GenMsgCycleTime, a convention)      isFd(db, msg) → bool
 *   decodeFrame(db, frame) → { message, mux, signals: { name: { raw, value, text?, unit } } } | null
 *   encodeFrame(db, msg, values, mux?) → { data: Uint8Array, clipped: [names] }
 */
import { decodeSignal, encodeSignal, fits } from './signal.js';
import { msg as say } from './messages.js';

export const emptyDb = () => ({ version: '', symbols: [], bitTiming: '', nodes: [], valueTables: [], messages: [], comment: '', nodeComments: {}, attrDefs: [], attrDefaults: {}, attrs: { db: {}, nodes: {} }, other: [] });
const unq = (s) => s.replace(/\\"/g, '"');
const q = (s) => '"' + String(s).replace(/"/g, '\\"') + '"';
const num = (s) => { const n = Number(s); if (!Number.isFinite(n)) throw new Error(say('busanalysis.m.dbc.not_a_number', { s })); return n; };
const TOKEN = /"((?:[^"\\]|\\.)*)"|[^\s"]+/g;
function tokens(s) { const out = []; let m; TOKEN.lastIndex = 0; while ((m = TOKEN.exec(s))) out.push(m[1] !== undefined ? { str: unq(m[1]) } : { word: m[0] }); return out; }
const SG = /^SG_\s+(\S+)\s*(M|m\d+M?)?\s*:\s*(\d+)\|(\d+)@([01])([+-])\s*\(\s*([^,\s]+)\s*,\s*([^)\s]+)\s*\)\s*\[\s*([^|\s]*)\s*\|\s*([^\]\s]*)\s*\]\s*"((?:[^"\\]|\\.)*)"\s*(.*)$/;

/** Logical lines: a line break inside a quoted text does not end the statement. */
function statements(text) {
  const out = []; let cur = '', inStr = false;
  const src = String(text).replace(/\r\n?/g, '\n');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '\\' && inStr && src[i + 1] === '"') { cur += '\\"'; i++; continue; }
    if (c === '"') inStr = !inStr;
    if (c === '\n' && !inStr) { out.push(cur); cur = ''; } else cur += c;
  }
  if (cur) out.push(cur);
  return out;
}
const pairs = (toks, from) => { const out = []; for (let i = from; i + 1 < toks.length && toks[i].word !== ';'; i += 2) out.push([num(toks[i].word), toks[i + 1].str ?? '']); return out; };
const splitId = (raw) => ({ id: raw >= 0x80000000 ? raw - 0x80000000 : raw, extended: raw >= 0x80000000 });
const rawId = (m) => (m.extended ? m.id + 0x80000000 : m.id);

export function parseDbc(text) {
  const db = emptyDb(), problems = [];
  let msg = null, inNs = false;
  const byRaw = new Map();
  const sigOf = (raw, name) => { const m = byRaw.get(raw); return m ? m.signals.find((s) => s.name === name) : null; };
  for (const line0 of statements(text)) {
    const line = line0.trim();
    if (!line) { inNs = false; continue; }
    const key = /^[A-Za-z_]+(?=[\s:]|$)/.exec(line)?.[0] || '';
    if (inNs && /^\s+\S+\s*$/.test(line0)) { db.symbols.push(line); continue; }
    inNs = false;
    try {
      if (key === 'VERSION') db.version = tokens(line)[1]?.str ?? '';
      else if (key === 'NS_') { inNs = true; for (const w of line.replace(/^NS_\s*:?/, '').trim().split(/\s+/).filter(Boolean)) db.symbols.push(w); }
      else if (key === 'BS_') db.bitTiming = line.replace(/^BS_\s*:?/, '').trim();
      else if (key === 'BU_') db.nodes = line.replace(/^BU_\s*:?/, '').trim().split(/\s+/).filter(Boolean);
      else if (key === 'VAL_TABLE_') { const t = tokens(line); db.valueTables.push({ name: t[1].word, values: pairs(t, 2) }); }
      else if (key === 'BO_') {
        const m = /^BO_\s+(\d+)\s+(\S+?)\s*:\s*(\d+)\s+(\S+)/.exec(line);
        if (!m) throw new Error(say('busanalysis.m.dbc.message_line'));
        const raw = num(m[1]);
        msg = { ...splitId(raw), name: m[2], dlc: num(m[3]), sender: m[4], signals: [], comment: '', attrs: {} };
        db.messages.push(msg); byRaw.set(raw, msg);
      } else if (key === 'SG_') {
        const m = SG.exec(line);
        if (!m || !msg) throw new Error(say('busanalysis.m.dbc.signal_line'));
        msg.signals.push({ name: m[1], mux: !m[2] ? null : m[2] === 'M' ? 'M' : num(m[2].replace(/[mM]/g, '')), muxExt: /^m\d+M$/.test(m[2] || ''), start: num(m[3]), length: num(m[4]), littleEndian: m[5] === '1', signed: m[6] === '-',
          factor: num(m[7]), offset: num(m[8]), min: num(m[9] || '0'), max: num(m[10] || '0'), unit: unq(m[11]), receivers: m[12].trim() ? m[12].trim().split(/\s*,\s*/) : [], comment: '', values: [], float: 0, attrs: {} });
      } else if (key === 'CM_') {
        const t = tokens(line);
        if (t[1].str !== undefined) db.comment = t[1].str;
        else if (t[1].word === 'BU_') db.nodeComments[t[2].word] = t[3].str;
        else if (t[1].word === 'BO_') { const m2 = byRaw.get(num(t[2].word)); if (m2) m2.comment = t[3].str; else throw new Error(say('busanalysis.m.dbc.comment_for_an_unknown_message')); }
        else if (t[1].word === 'SG_') { const s = sigOf(num(t[2].word), t[3].word); if (s) s.comment = t[4].str; else throw new Error(say('busanalysis.m.dbc.comment_for_an_unknown_signal')); }
        else db.other.push(line);
      } else if (key === 'BA_DEF_') {
        const t = tokens(line.replace(/;\s*$/, ''));
        let i = 1, scope = '';
        if (t[i].word) { scope = t[i].word; i++; }
        const name = t[i].str, type = t[i + 1]?.word || 'STRING';
        db.attrDefs.push({ scope, name, type, args: type === 'ENUM' ? t.slice(i + 2).filter((x) => x.str !== undefined).map((x) => x.str) : t.slice(i + 2).filter((x) => x.word && x.word !== ',').map((x) => num(x.word)) });
      } else if (key === 'BA_DEF_DEF_') { const t = tokens(line.replace(/;\s*$/, '')); db.attrDefaults[t[1].str] = t[2].str !== undefined ? t[2].str : num(t[2].word); }
      else if (key === 'BA_') {
        const t = tokens(line.replace(/;\s*$/, '')), name = t[1].str, val = (x) => (x.str !== undefined ? x.str : num(x.word));
        if (t.length === 3) db.attrs.db[name] = val(t[2]);
        else if (t[2].word === 'BU_') (db.attrs.nodes[t[3].word] ||= {})[name] = val(t[4]);
        else if (t[2].word === 'BO_') { const m2 = byRaw.get(num(t[3].word)); if (m2) m2.attrs[name] = val(t[4]); else throw new Error(say('busanalysis.m.dbc.attribute_for_an_unknown_message')); }
        else if (t[2].word === 'SG_') { const s = sigOf(num(t[3].word), t[4].word); if (s) s.attrs[name] = val(t[5]); else throw new Error(say('busanalysis.m.dbc.attribute_for_an_unknown_signal')); }
        else db.other.push(line);
      } else if (key === 'VAL_') {
        const t = tokens(line);
        if (!/^\d+$/.test(t[1].word || '')) { db.other.push(line); continue; }
        const s = sigOf(num(t[1].word), t[2].word);
        if (s) s.values = pairs(t, 3); else throw new Error(say('busanalysis.m.dbc.value_texts_for_an_unknown'));
      } else if (key === 'SIG_VALTYPE_') {
        const m = /^SIG_VALTYPE_\s+(\d+)\s+(\S+)\s*:\s*(\d)\s*;/.exec(line), s = m && sigOf(num(m[1]), m[2]);
        if (s) s.float = num(m[3]); else throw new Error(say('busanalysis.m.dbc.value_type_for_an_unknown'));
      } else db.other.push(line);
    } catch (e) { problems.push({ line: line.slice(0, 120), why: String(e.message || e) }); db.other.push(line); }
  }
  db.problems = problems;
  return db;
}

const attrText = (v) => (typeof v === 'string' ? q(v) : String(v));
export function writeDbc(db) {
  const L = [];
  L.push('VERSION ' + q(db.version || ''), '', '', 'NS_ : ');
  for (const s of db.symbols || []) L.push('\t' + s);
  L.push('', 'BS_:' + (db.bitTiming ? ' ' + db.bitTiming : ''), '', 'BU_:' + (db.nodes.length ? ' ' + db.nodes.join(' ') : ''));
  for (const t of db.valueTables) L.push('VAL_TABLE_ ' + t.name + ' ' + t.values.map(([v, s]) => v + ' ' + q(s)).join(' ') + (t.values.length ? ' ' : '') + ';');
  L.push('', '');
  for (const m of db.messages) {
    L.push(`BO_ ${rawId(m)} ${m.name}: ${m.dlc} ${m.sender}`); // i18n-ignore: text written into a DBC file
    for (const s of m.signals) {
      const mux = s.mux === null ? '' : s.mux === 'M' ? ' M' : ' m' + s.mux + (s.muxExt ? 'M' : '');
      L.push(` SG_ ${s.name}${mux} : ${s.start}|${s.length}@${s.littleEndian ? 1 : 0}${s.signed ? '-' : '+'} (${s.factor},${s.offset}) [${s.min}|${s.max}] ${q(s.unit)} ${s.receivers.length ? s.receivers.join(',') : 'Vector__XXX'}`); // i18n-ignore: text written into a DBC file
    }
    L.push('');
  }
  L.push('');
  if (db.comment) L.push('CM_ ' + q(db.comment) + ';');
  for (const [n, c] of Object.entries(db.nodeComments)) L.push(`CM_ BU_ ${n} ${q(c)};`);
  for (const m of db.messages) { if (m.comment) L.push(`CM_ BO_ ${rawId(m)} ${q(m.comment)};`); for (const s of m.signals) if (s.comment) L.push(`CM_ SG_ ${rawId(m)} ${s.name} ${q(s.comment)};`); }
  for (const d of db.attrDefs) L.push('BA_DEF_ ' + (d.scope ? d.scope + ' ' : '') + ' ' + q(d.name) + ' ' + d.type + (d.type === 'ENUM' ? ' ' + d.args.map(q).join(',') : d.args.length ? ' ' + d.args.join(' ') : '') + ';');
  for (const [n, v] of Object.entries(db.attrDefaults)) L.push(`BA_DEF_DEF_  ${q(n)} ${attrText(v)};`);
  for (const [n, v] of Object.entries(db.attrs.db)) L.push(`BA_ ${q(n)} ${attrText(v)};`);
  for (const [node, a] of Object.entries(db.attrs.nodes)) for (const [n, v] of Object.entries(a)) L.push(`BA_ ${q(n)} BU_ ${node} ${attrText(v)};`);
  for (const m of db.messages) { for (const [n, v] of Object.entries(m.attrs)) L.push(`BA_ ${q(n)} BO_ ${rawId(m)} ${attrText(v)};`); for (const s of m.signals) for (const [n, v] of Object.entries(s.attrs)) L.push(`BA_ ${q(n)} SG_ ${rawId(m)} ${s.name} ${attrText(v)};`); }
  for (const m of db.messages) for (const s of m.signals) if (s.values.length) L.push(`VAL_ ${rawId(m)} ${s.name} ${s.values.map(([v, t]) => v + ' ' + q(t)).join(' ')} ;`);
  for (const m of db.messages) for (const s of m.signals) if (s.float) L.push(`SIG_VALTYPE_ ${rawId(m)} ${s.name} : ${s.float};`);
  for (const o of db.other || []) L.push(o);
  return L.join('\n') + '\n';
}

export const findMessage = (db, id, extended = false) => db.messages.find((m) => m.id === id && !!m.extended === !!extended) || null;
/** An attribute's value: the object's own, else the database default. scope '' | 'BU_' | 'BO_' | 'SG_'; an ENUM stored as a number comes back as its text. */
export function attr(db, name, obj = null) {
  let v = obj ? (obj.attrs || {})[name] : db.attrs.db[name];
  if (v === undefined) v = db.attrDefaults[name];
  const d = db.attrDefs.find((x) => x.name === name);
  if (d && d.type === 'ENUM' && typeof v === 'number') v = d.args[v] ?? v;
  return v;
}
export function cycleMs(db, msg) { const v = Number(attr(db, 'GenMsgCycleTime', msg)); return Number.isFinite(v) && v > 0 ? v : null; }
export function isFd(db, msg) { return msg.dlc > 8 || /FD/i.test(String(attr(db, 'VFrameFormat', msg) ?? '')); }

export function decodeFrame(db, frame) {
  const msg = findMessage(db, frame.id, frame.extended);
  if (!msg) return null;
  const out = { message: msg, mux: null, signals: {} }, m = msg.signals.find((s) => s.mux === 'M');
  if (m && fits(m, frame.data.length)) out.mux = Number(decodeSignal(m, frame.data).raw);
  for (const s of msg.signals) {
    if (typeof s.mux === 'number' && s.mux !== out.mux) continue;
    if (!fits(s, frame.data.length)) continue;
    const r = decodeSignal(s, frame.data), row = { raw: r.raw, value: r.value, unit: s.unit };
    const txt = s.values.find(([v]) => BigInt(v) === r.raw);
    if (txt) row.text = txt[1];
    out.signals[s.name] = row;
  }
  return out;
}
/** Pack physical values into a payload. Signals not named keep 0. A multiplexed message: give `mux`, or the multiplexer's value in `values`. */
export function encodeFrame(db, msg, values = {}, mux = null) {
  const data = new Uint8Array(msg.dlc), clipped = [], m = msg.signals.find((s) => s.mux === 'M');
  if (m && mux === null && values[m.name] !== undefined) mux = Number(values[m.name]);
  for (const s of msg.signals) {
    if (typeof s.mux === 'number' && s.mux !== mux) continue;
    const v = s === m && mux !== null ? mux : values[s.name];
    if (v === undefined || !fits(s, data.length)) continue;
    if (encodeSignal(s, data, s === m ? v * s.factor + s.offset : v).clipped) clipped.push(s.name);
  }
  return { data, clipped };
}

/** A small sample database (ours, made up for the add-on: no maker's data): a drive node, a battery node and a gateway under test. */
export const SAMPLE_DBC = `VERSION "CadCraft sample 1"


NS_ :
\tCM_
\tBA_DEF_
\tBA_
\tVAL_
\tBA_DEF_DEF_
\tSIG_VALTYPE_

BS_:

BU_: Drive Battery Gateway
VAL_TABLE_ OnOff 0 "Off" 1 "On" ;


BO_ 256 DriveStatus: 8 Drive
 SG_ Speed : 0|16@1+ (0.01,0) [0|655.35] "km/h" Gateway
 SG_ Torque : 16|12@1- (0.5,0) [-1024|1023.5] "Nm" Gateway
 SG_ Gear : 28|4@1+ (1,0) [0|15] "" Gateway
 SG_ MotorTemp : 39|8@0+ (1,-40) [-40|215] "degC" Gateway
 SG_ AliveCounter : 48|4@1+ (1,0) [0|15] "" Gateway
 SG_ Checksum : 56|8@1+ (1,0) [0|255] "" Gateway

BO_ 512 BatteryStatus: 8 Battery
 SG_ PackVoltage : 7|16@0+ (0.1,0) [0|6553.5] "V" Gateway
 SG_ PackCurrent : 23|16@0- (0.1,0) [-3276.8|3276.7] "A" Gateway
 SG_ StateOfCharge : 32|8@1+ (0.5,0) [0|100] "%" Gateway
 SG_ Contactor : 40|1@1+ (1,0) [0|1] "" Gateway
 SG_ AliveCounter : 48|4@1+ (1,0) [0|15] "" Gateway
 SG_ Checksum : 56|8@1+ (1,0) [0|255] "" Gateway

BO_ 768 CellData: 8 Battery
 SG_ CellIndex M : 0|8@1+ (1,0) [0|3] "" Gateway
 SG_ CellVoltage m0 : 8|16@1+ (0.001,0) [0|65.535] "V" Gateway
 SG_ CellTemp m1 : 8|8@1- (1,0) [-128|127] "degC" Gateway

BO_ 2566844926 WideFrame: 12 Gateway
 SG_ Energy : 0|32@1+ (1,0) [0|0] "Wh" Drive
 SG_ Ratio : 32|32@1- (1,0) [0|0] "" Drive

CM_ "A made-up sample database for the Bus analysis add-on.";
CM_ BU_ Gateway "The device under test in the sample.";
CM_ BO_ 256 "Drive status, every 20 ms.";
CM_ SG_ 256 MotorTemp "Big-endian byte order on purpose.";
BA_DEF_ BO_  "GenMsgCycleTime" INT 0 65535;
BA_DEF_ BO_  "VFrameFormat" ENUM "StandardCAN","ExtendedCAN","StandardCAN_FD","ExtendedCAN_FD";
BA_DEF_  "BusType" STRING;
BA_DEF_DEF_  "GenMsgCycleTime" 100;
BA_DEF_DEF_  "VFrameFormat" "StandardCAN";
BA_DEF_DEF_  "BusType" "CAN";
BA_ "BusType" "CAN FD";
BA_ "GenMsgCycleTime" BO_ 256 20;
BA_ "GenMsgCycleTime" BO_ 512 50;
BA_ "GenMsgCycleTime" BO_ 768 200;
BA_ "GenMsgCycleTime" BO_ 2566844926 500;
BA_ "VFrameFormat" BO_ 2566844926 3;
VAL_ 256 Gear 0 "Park" 1 "Reverse" 2 "Neutral" 3 "Drive" ;
VAL_ 512 Contactor 0 "Open" 1 "Closed" ;
SIG_VALTYPE_ 2566844926 Ratio : 1;
`;
