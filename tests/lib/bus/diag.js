/* SPDX-License-Identifier: Apache-2.0 */
/**
 * diag.js — diagnostic requests and answers (the services of ISO 14229-1) and their transport segmentation on CAN (ISO 15765-2),
 * built and decoded, with a small simulated control unit to talk to (0.12 EC.20). DOM-free.
 *
 * NOT CHECKED AGAINST THE STANDARDS: we do not hold ISO 14229-1 or ISO 15765-2. The service numbers, sub-functions, response codes
 * and the frame layout below are the ones repeated in every public description of the protocols (open tutorials, tool documentation,
 * open-source test tools' documentation); none was read by us in the standard's own text. `CHECKED_AGAINST_STANDARD` is false and the
 * panel says so. The hand-worked test cases prove the code does what this file describes, not that this file matches the standard.
 *
 * Transport (ISO 15765-2, classic 8-byte frames; first nibble of byte 0 = frame kind):
 *   single frame        0L  + L data bytes (L ≤ 7). With CAN FD frames longer than 8 bytes: 00 LL + data (L ≤ 62).
 *   first frame         1L LL (12-bit length ≤ 4095) + 6 data bytes; longer: 10 00 + 32-bit length + 2 data bytes.
 *   consecutive frame   2N + up to 7 data bytes, N = 1, 2 … 15, 0, 1 …
 *   flow control        3S BS ST : S 0 = continue, 1 = wait, 2 = overflow; BS = frames per block (0 = all); ST = minimum gap
 *                       (00–7F = ms, F1–F9 = 100–900 µs).
 *   segment(payload, { padding = 0xCC | null, fdLength = 8 }) → [Uint8Array]      flowControl({ status, blockSize, stMin }) → Uint8Array
 *   createReassembler() → { feed(frame) → { kind, done, payload?, error? } }      stMinMs(byte) → ms | null
 *   exchange(payload, { blockSize, stMin, padding }) → [{ from: 'sender' | 'receiver', data }]  the whole conversation, flow control included
 *
 * Services:  buildRequest(name | sid, fields) → Uint8Array      decodeMessage(bytes) → { kind: 'request' | 'positive' | 'negative', sid, service, … }
 *            SERVICES, NRC      createEcu(options) → { answer(requestBytes) → responseBytes }   a made-up unit: its data and its key rule are ours
 */
import { concat, u16be, uBe, fromBe, toHex } from './bytes.js';
import { msg } from './messages.js';

export const CHECKED_AGAINST_STANDARD = false;

// ------------------------------------------------------------------------------------------------ transport
export function segment(payload, { padding = 0xcc, fdLength = 8 } = {}) {
  const p = payload instanceof Uint8Array ? payload : Uint8Array.from(payload), n = p.length, dl = fdLength > 8 ? fdLength : 8;
  const pad = (bytes) => { if (padding === null || bytes.length >= dl) return Uint8Array.from(bytes); const out = new Uint8Array(dl).fill(padding); out.set(bytes); return out; };
  if (n <= 7) return [pad([n, ...p])];
  if (dl > 8 && n <= dl - 2) return [pad([0, n, ...p])];
  const frames = [];
  let at;
  if (n <= 4095) { frames.push(Uint8Array.from([0x10 | (n >> 8), n & 255, ...p.subarray(0, dl - 2)])); at = dl - 2; } else { frames.push(Uint8Array.from([0x10, 0, ...uBe(n, 4), ...p.subarray(0, dl - 6)])); at = dl - 6; }
  for (let sn = 1; at < n; sn = (sn + 1) & 15, at += dl - 1) frames.push(pad([0x20 | sn, ...p.subarray(at, Math.min(n, at + dl - 1))]));
  return frames;
}
export const flowControl = ({ status = 0, blockSize = 0, stMin = 0, padding = 0xcc } = {}) => { const f = [0x30 | (status & 15), blockSize & 255, stMin & 255]; return Uint8Array.from(padding === null ? f : [...f, ...new Array(5).fill(padding)]); };
export const stMinMs = (b) => (b <= 0x7f ? b : b >= 0xf1 && b <= 0xf9 ? (b - 0xf0) / 10 : null);

export function createReassembler() {
  let buf = null, want = 0, got = 0, sn = 0;
  return {
    feed(frame) {
      const f = frame instanceof Uint8Array ? frame : Uint8Array.from(frame), kind = f[0] >> 4;
      if (kind === 0) {
        let len = f[0] & 15, at = 1;
        if (len === 0 && f.length > 8) { len = f[1]; at = 2; }
        if (len === 0 || at + len > f.length) return { kind: 'single', done: false, error: msg('busanalysis.m.diag.bad_length') };
        buf = null;
        return { kind: 'single', done: true, payload: f.slice(at, at + len) };
      }
      if (kind === 1) {
        let len = ((f[0] & 15) << 8) | f[1], at = 2;
        if (len === 0) { len = fromBe(f.subarray(2, 6)); at = 6; }
        if (len <= f.length - at) return { kind: 'first', done: false, error: msg('busanalysis.m.diag.a_first_frame_for_a') };
        buf = new Uint8Array(len); want = len; got = f.length - at; buf.set(f.subarray(at)); sn = 1;
        return { kind: 'first', done: false, length: len };
      }
      if (kind === 2) {
        if (!buf) return { kind: 'consecutive', done: false, error: msg('busanalysis.m.diag.no_first_frame_before_it') };
        if ((f[0] & 15) !== sn) { const e = { kind: 'consecutive', done: false, error: msg('busanalysis.m.diag.sequence_number_expected', { n: (f[0] & 15), sn }) }; buf = null; return e; }
        const take = Math.min(want - got, f.length - 1);
        buf.set(f.subarray(1, 1 + take), got); got += take; sn = (sn + 1) & 15;
        if (got >= want) { const payload = buf; buf = null; return { kind: 'consecutive', done: true, payload }; }
        return { kind: 'consecutive', done: false };
      }
      if (kind === 3) return { kind: 'flow', done: false, status: f[0] & 15, blockSize: f[1], stMin: f[2], stMinMs: stMinMs(f[2]) };
      return { kind: 'unknown', done: false, error: msg('busanalysis.m.diag.unknown_frame_kind', { kind }) };
    },
  };
}
/** The frames both sides send for one message: the sender's frames with the receiver's flow control where the transport asks for it. */
export function exchange(payload, { blockSize = 0, stMin = 0, padding = 0xcc, fdLength = 8 } = {}) {
  const frames = segment(payload, { padding, fdLength }), out = [];
  if (frames.length === 1) return [{ from: 'sender', data: frames[0] }];
  out.push({ from: 'sender', data: frames[0] }, { from: 'receiver', data: flowControl({ blockSize, stMin, padding }) });
  for (let i = 1, inBlock = 0; i < frames.length; i++) {
    out.push({ from: 'sender', data: frames[i] }); inBlock++;
    if (blockSize && inBlock === blockSize && i < frames.length - 1) { out.push({ from: 'receiver', data: flowControl({ blockSize, stMin, padding }) }); inBlock = 0; }
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ services
/** sid → { name, sub: { value: name } | null }. Names in our own words where the public descriptions differ in spelling. */
export const SERVICES = {
  0x10: { name: 'DiagnosticSessionControl', sub: { 1: 'default session', 2: 'programming session', 3: 'extended session' } }, // i18n-ignore: protocol terms named by the standard, shown as the standard names them
  0x11: { name: 'ECUReset', sub: { 1: 'hard reset', 2: 'key off on reset', 3: 'soft reset' } }, // i18n-ignore: protocol terms named by the standard, shown as the standard names them
  0x14: { name: 'ClearDiagnosticInformation', sub: null },
  0x19: { name: 'ReadDTCInformation', sub: { 1: 'number of DTCs by status mask', 2: 'DTCs by status mask' } }, // i18n-ignore: protocol terms named by the standard, shown as the standard names them
  0x22: { name: 'ReadDataByIdentifier', sub: null },
  0x23: { name: 'ReadMemoryByAddress', sub: null },
  0x27: { name: 'SecurityAccess', sub: null },
  0x28: { name: 'CommunicationControl', sub: { 0: 'enable receive and transmit', 1: 'enable receive, disable transmit', 3: 'disable receive and transmit' } }, // i18n-ignore: protocol terms named by the standard, shown as the standard names them
  0x2e: { name: 'WriteDataByIdentifier', sub: null },
  0x31: { name: 'RoutineControl', sub: { 1: 'start routine', 2: 'stop routine', 3: 'request routine results' } }, // i18n-ignore: protocol terms named by the standard, shown as the standard names them
  0x34: { name: 'RequestDownload', sub: null },
  0x36: { name: 'TransferData', sub: null },
  0x37: { name: 'RequestTransferExit', sub: null },
  0x3e: { name: 'TesterPresent', sub: { 0: 'zero sub-function' } },
  0x85: { name: 'ControlDTCSetting', sub: { 1: 'on', 2: 'off' } },
};
export const NRC = {
  // i18n-ignore-start: protocol terms named by the standard, shown as the standard names them
  0x10: 'general reject', 0x11: 'service not supported', 0x12: 'sub-function not supported', 0x13: 'incorrect message length or invalid format', 0x14: 'response too long',
  0x21: 'busy, repeat request', 0x22: 'conditions not correct', 0x24: 'request sequence error', 0x31: 'request out of range', 0x33: 'security access denied', 0x35: 'invalid key',
  0x36: 'exceeded number of attempts', 0x37: 'required time delay not expired', 0x70: 'upload or download not accepted', 0x71: 'transfer data suspended', 0x72: 'general programming failure',
  0x73: 'wrong block sequence counter', 0x78: 'request correctly received, response pending', 0x7e: 'sub-function not supported in active session', 0x7f: 'service not supported in active session',
  // i18n-ignore-end
};
const sidOf = (s) => (typeof s === 'number' ? s : Number(Object.keys(SERVICES).find((k) => SERVICES[k].name.toLowerCase() === String(s).toLowerCase())));
const bytesOf = (v) => (v === undefined || v === null ? [] : v instanceof Uint8Array ? [...v] : Array.isArray(v) ? v : []);

/**
 * fields by service: sub (sub-function; add suppress: true to set bit 7, "no positive answer wanted"), did / dids (16-bit data identifiers),
 * data (bytes), group (24-bit, ClearDiagnosticInformation), mask (status mask), level (SecurityAccess: odd = ask for the seed, even = send the key),
 * routine (16-bit), address + size + addressBytes + sizeBytes (memory services), block (TransferData block counter).
 */
export function buildRequest(service, f = {}) {
  const sid = sidOf(service);
  if (!SERVICES[sid]) throw new Error(msg('busanalysis.m.diag.unknown_service', { service }));
  const sub = ((f.sub ?? 0) & 0x7f) | (f.suppress ? 0x80 : 0), d = bytesOf(f.data);
  switch (sid) {
    case 0x10: case 0x11: case 0x3e: case 0x85: case 0x28: return Uint8Array.from([sid, sub, ...(sid === 0x28 ? [f.type ?? 1] : [])]);
    case 0x14: return Uint8Array.from([sid, ...uBe(f.group ?? 0xffffff, 3)]);
    case 0x19: return Uint8Array.from([sid, sub, f.mask ?? 0xff]);
    case 0x22: return Uint8Array.from([sid, ...(f.dids || [f.did ?? 0xf190]).flatMap(u16be)]);
    case 0x2e: return Uint8Array.from([sid, ...u16be(f.did ?? 0), ...d]);
    case 0x27: return Uint8Array.from([sid, f.level ?? 1, ...d]);
    case 0x31: return Uint8Array.from([sid, sub || 1, ...u16be(f.routine ?? 0), ...d]);
    case 0x23: case 0x34: { const ab = f.addressBytes ?? 4, sb = f.sizeBytes ?? 4; return Uint8Array.from([sid, ...(sid === 0x34 ? [f.format ?? 0] : []), (sb << 4) | ab, ...uBe(f.address ?? 0, ab), ...uBe(f.size ?? 0, sb)]); }
    case 0x36: return Uint8Array.from([sid, f.block ?? 1, ...d]);
    default: return Uint8Array.from([sid, ...d]);
  }
}
export const positive = (sid, rest = []) => Uint8Array.from([sid + 0x40, ...rest]);
export const negative = (sid, nrc) => Uint8Array.from([0x7f, sid, nrc]);

function fieldsOf(sid, b, isResponse) {
  const out = {}, r = b.subarray(1), subName = (v) => (SERVICES[sid].sub && SERVICES[sid].sub[v & 0x7f]) || null;
  const sub = () => { out.sub = r[0] & 0x7f; if (!isResponse && r[0] & 0x80) out.suppressPositive = true; const n = subName(r[0]); if (n) out.subName = n; };
  switch (sid) {
    case 0x10: sub(); if (isResponse && r.length >= 5) { out.p2Ms = fromBe(r.subarray(1, 3)); out.p2StarMs = fromBe(r.subarray(3, 5)) * 10; } break;
    case 0x11: case 0x3e: case 0x85: case 0x28: sub(); break;
    case 0x14: if (!isResponse) out.group = fromBe(r.subarray(0, 3)); break;
    case 0x19: sub();
      if (!isResponse) out.mask = r[1];
      else if (out.sub === 1) { out.availabilityMask = r[1]; out.format = r[2]; out.count = fromBe(r.subarray(3, 5)); }
      else if (out.sub === 2) { out.availabilityMask = r[1]; out.dtcs = []; for (let i = 2; i + 4 <= r.length; i += 4) out.dtcs.push({ dtc: fromBe(r.subarray(i, i + 3)), status: r[i + 3] }); }
      break;
    case 0x22: if (isResponse) { out.did = fromBe(r.subarray(0, 2)); out.data = r.slice(2); } else { out.dids = []; for (let i = 0; i + 2 <= r.length; i += 2) out.dids.push(fromBe(r.subarray(i, i + 2))); } break;
    case 0x2e: out.did = fromBe(r.subarray(0, 2)); if (!isResponse) out.data = r.slice(2); break;
    case 0x27: out.level = r[0]; out.step = r[0] & 1 ? 'seed' : 'key'; out.data = r.slice(1); break;
    case 0x31: sub(); out.routine = fromBe(r.subarray(1, 3)); out.data = r.slice(3); break;
    case 0x23: if (isResponse) out.data = r.slice(0); else { const ab = r[0] & 15, sb = r[0] >> 4; out.address = fromBe(r.subarray(1, 1 + ab)); out.size = fromBe(r.subarray(1 + ab, 1 + ab + sb)); } break;
    case 0x34: if (isResponse) { const n = r[0] >> 4; out.maxBlockLength = fromBe(r.subarray(1, 1 + n)); } else { out.format = r[0]; const ab = r[1] & 15, sb = r[1] >> 4; out.address = fromBe(r.subarray(2, 2 + ab)); out.size = fromBe(r.subarray(2 + ab, 2 + ab + sb)); } break;
    case 0x36: out.block = r[0]; out.data = r.slice(1); break;
    default: out.data = r.slice(0);
  }
  return out;
}
export function decodeMessage(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes);
  if (!b.length) return { kind: 'empty', error: msg('busanalysis.m.diag.no_bytes') };
  if (b[0] === 0x7f) { if (b.length < 3) return { kind: 'negative', error: msg('busanalysis.m.diag.too_short') }; return { kind: 'negative', sid: b[1], service: SERVICES[b[1]]?.name || null, nrc: b[2], reason: NRC[b[2]] || null }; }
  const isResponse = b[0] >= 0x50 && !!SERVICES[b[0] - 0x40], sid = isResponse ? b[0] - 0x40 : b[0], s = SERVICES[sid];
  if (!s) return { kind: 'unknown', sid: b[0], error: msg('busanalysis.m.diag.a_service_this_add_on') };
  const min = { 0x10: 2, 0x11: 2, 0x3e: 2, 0x85: 2, 0x19: 2, 0x27: 2, 0x31: 4, 0x22: 3, 0x2e: 3 }[sid] || 1;
  if (b.length < min) return { kind: isResponse ? 'positive' : 'request', sid, service: s.name, error: msg('busanalysis.m.diag.too_short') };
  return { kind: isResponse ? 'positive' : 'request', sid, service: s.name, ...fieldsOf(sid, b, isResponse) };
}
/** One line in words for the panel and the tests. */
export function describe(m) {
  if (m.error && !m.service) return m.error;
  if (m.kind === 'negative') return msg('busanalysis.m.diag.negative_answer_to', { service: m.service || '0x' + m.sid.toString(16), reason: m.reason || msg('busanalysis.m.diag.code_hex', { hex: m.nrc.toString(16) }) });
  const parts = [m.kind === 'positive' ? msg('busanalysis.m.diag.positive_answer') : msg('busanalysis.m.diag.request'), m.service];
  if (m.subName) parts.push(m.subName);
  if (m.did !== undefined) parts.push(msg('busanalysis.m.diag.identifier', { id: '0x' + m.did.toString(16).toUpperCase().padStart(4, '0') }));
  if (m.dids) parts.push(msg('busanalysis.m.diag.identifiers', { list: m.dids.map((d) => '0x' + d.toString(16).toUpperCase().padStart(4, '0')).join(', ') }));
  if (m.step) parts.push(msg('busanalysis.m.diag.step_level', { step: m.step, level: m.level }));
  if (m.data && m.data.length) parts.push(msg('busanalysis.m.diag.data', { hex: toHex(m.data) }));
  if (m.dtcs) parts.push(msg('busanalysis.m.diag.trouble_codes', { n: m.dtcs.length }));
  if (m.error) parts.push(m.error);
  return parts.filter(Boolean).join(', ');
}

/**
 * A made-up control unit that answers like one. Its identifiers, its trouble codes and its key rule (key = seed with every bit flipped)
 * are OURS, for trying requests out; they are no maker's.
 */
export function createEcu({ vin = 'CADCRAFT000000001', dids = {}, dtcs = [{ dtc: 0x012345, status: 0x09 }, { dtc: 0x0a1b2c, status: 0x08 }], seed = [0x12, 0x34, 0x56, 0x78] } = {}) {
  const data = { 0xf190: Uint8Array.from(vin, (c) => c.charCodeAt(0)), 0xf187: Uint8Array.from('CC-EC20', (c) => c.charCodeAt(0)), 0x0100: Uint8Array.from([0x00, 0x2a]), ...dids };
  let session = 1, unlocked = false, seedSent = false, codes = dtcs.slice();
  return {
    get session() { return session; }, get unlocked() { return unlocked; },
    answer(req) {
      const b = req instanceof Uint8Array ? req : Uint8Array.from(req), sid = b[0], quiet = !!(b[1] & 0x80), sub = b[1] & 0x7f;
      const pos = (rest) => (quiet && [0x10, 0x11, 0x3e, 0x85, 0x28].includes(sid) ? new Uint8Array(0) : positive(sid, rest));
      if (!SERVICES[sid]) return negative(sid, 0x11);
      switch (sid) {
        case 0x10: if (b.length !== 2) return negative(sid, 0x13); if (![1, 2, 3].includes(sub)) return negative(sid, 0x12); session = sub; unlocked = false; return pos([sub, 0x00, 0x32, 0x01, 0xf4]);
        case 0x11: if (b.length !== 2) return negative(sid, 0x13); if (![1, 2, 3].includes(sub)) return negative(sid, 0x12); session = 1; unlocked = false; return pos([sub]);
        case 0x3e: if (b.length !== 2) return negative(sid, 0x13); return sub === 0 ? pos([0]) : negative(sid, 0x12);
        case 0x22: { if (b.length < 3 || (b.length - 1) % 2) return negative(sid, 0x13); const out = []; for (let i = 1; i < b.length; i += 2) { const did = (b[i] << 8) | b[i + 1]; if (!data[did]) return negative(sid, 0x31); out.push(...u16be(did), ...data[did]); } return positive(sid, out); }
        case 0x2e: { if (b.length < 4) return negative(sid, 0x13); const did = (b[1] << 8) | b[2]; if (!data[did]) return negative(sid, 0x31); if (session !== 3) return negative(sid, 0x7f); if (!unlocked) return negative(sid, 0x33); data[did] = b.slice(3); return positive(sid, [b[1], b[2]]); }
        case 0x27: {
          if (session === 1) return negative(sid, 0x7f);
          if (b[1] === 1) { if (b.length !== 2) return negative(sid, 0x13); seedSent = true; return positive(sid, [1, ...(unlocked ? seed.map(() => 0) : seed)]); }
          if (b[1] === 2) { if (!seedSent) return negative(sid, 0x24); seedSent = false; const key = seed.map((x) => ~x & 0xff); if (b.length !== 2 + key.length) return negative(sid, 0x13); if (key.some((k, i) => k !== b[2 + i])) return negative(sid, 0x35); unlocked = true; return positive(sid, [2]); }
          return negative(sid, 0x12);
        }
        case 0x19: if (b.length !== 3) return negative(sid, 0x13); if (sub === 1) { const n = codes.filter((c) => c.status & b[2]).length; return positive(sid, [1, 0xff, 0x01, ...u16be(n)]); } if (sub === 2) return positive(sid, [2, 0xff, ...codes.filter((c) => c.status & b[2]).flatMap((c) => [...uBe(c.dtc, 3), c.status])]); return negative(sid, 0x12);
        case 0x14: if (b.length !== 4) return negative(sid, 0x13); codes = []; return positive(sid);
        default: return negative(sid, 0x11);
      }
    },
  };
}
export { concat };
