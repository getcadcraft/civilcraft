/* SPDX-License-Identifier: Apache-2.0 */
/**
 * signal.js — packing and unpacking of signals in a CAN / CAN FD payload (0.12 EC.20). DOM-free, no imports, 64-bit throughout
 * (raw values are BigInt, so 64-bit signals are exact; physical values are doubles).
 *
 * Bit numbering is the one the DBC text format uses (described in the public "DBC File Format Documentation" and in every DBC
 * tutorial): bit b lives in byte b >> 3 at bit position b & 7 (0 = least significant bit of the byte).
 *   little-endian ("Intel", @1): the start bit is the signal's LEAST significant bit; later bits go up through the byte, then into the next byte.
 *   big-endian ("Motorola", @0): the start bit is the signal's MOST significant bit; later bits go DOWN through the byte, then to bit 7 of the next byte.
 * Signed raw values are two's complement over the signal's length. physical = raw × factor + offset.
 * Float signals (value type 1 = IEEE 754 single, 2 = double; IEEE 754-2008 binary32 / binary64) carry the bit pattern as the raw value.
 *
 *   rawGet(data, start, length, littleEndian) → BigInt (unsigned)        rawSet(data, start, length, littleEndian, raw)
 *   toSigned(raw, length) → BigInt      toPhysical(sig, raw) → number      toRaw(sig, physical) → { raw, clipped }
 *   decodeSignal(sig, data) → { raw, value }        encodeSignal(sig, data, physical) → { raw, clipped }
 *   bitsOf(sig) → [bit numbers, most significant first]     fits(sig, bytes) → bool
 */
function* walk(start, length, littleEndian) {      // bit numbers from the LEAST significant signal bit up (LE) or the MOST significant down (BE)
  let pos = start;
  for (let i = 0; i < length; i++) { yield pos; pos = littleEndian ? pos + 1 : (pos & 7) === 0 ? pos + 15 : pos - 1; }
}
export function bitsOf(sig) {
  const b = [...walk(sig.start, sig.length, sig.littleEndian)];
  return sig.littleEndian ? b.reverse() : b;
}
export function fits(sig, bytes) {
  if (!(sig.length >= 1 && sig.length <= 64) || sig.start < 0) return false;
  for (const b of walk(sig.start, sig.length, sig.littleEndian)) if (b < 0 || (b >> 3) >= bytes) return false;
  return true;
}
export function rawGet(data, start, length, littleEndian) {
  let v = 0n, i = 0n;
  for (const b of walk(start, length, littleEndian)) {
    const bit = BigInt(((data[b >> 3] || 0) >> (b & 7)) & 1);
    if (littleEndian) v |= bit << i; else v = (v << 1n) | bit;
    i++;
  }
  return v;
}
export function rawSet(data, start, length, littleEndian, raw) {
  let v = BigInt.asUintN(length, BigInt(raw)), i = 0;
  for (const b of walk(start, length, littleEndian)) {
    const bit = littleEndian ? Number((v >> BigInt(i)) & 1n) : Number((v >> BigInt(length - 1 - i)) & 1n);
    if ((b >> 3) < data.length) data[b >> 3] = (data[b >> 3] & ~(1 << (b & 7))) | (bit << (b & 7));
    i++;
  }
  return data;
}
export const toSigned = (raw, length) => BigInt.asIntN(length, raw);

const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer), f64 = new Float64Array(1), u64 = new BigUint64Array(f64.buffer);
export function toPhysical(sig, raw) {
  let x;
  if (sig.float === 1 && sig.length === 32) { u32[0] = Number(raw); x = f32[0]; } else if (sig.float === 2 && sig.length === 64) { u64[0] = raw; x = f64[0]; } else x = Number(sig.signed ? toSigned(raw, sig.length) : raw);
  return x * (sig.factor ?? 1) + (sig.offset ?? 0);
}
/** The raw value nearest to a physical value, clipped to what the signal's bits can hold. */
export function toRaw(sig, physical) {
  const x = (Number(physical) - (sig.offset ?? 0)) / (sig.factor ?? 1);
  if (sig.float === 1 && sig.length === 32) { f32[0] = x; return { raw: BigInt(u32[0]), clipped: false }; }
  if (sig.float === 2 && sig.length === 64) { f64[0] = x; return { raw: u64[0], clipped: false }; }
  const lo = sig.signed ? -(1n << BigInt(sig.length - 1)) : 0n, hi = sig.signed ? (1n << BigInt(sig.length - 1)) - 1n : (1n << BigInt(sig.length)) - 1n;
  let r = Number.isFinite(x) ? BigInt(Math.round(x)) : 0n, clipped = !Number.isFinite(x);
  if (r < lo) { r = lo; clipped = true; } else if (r > hi) { r = hi; clipped = true; }
  return { raw: BigInt.asUintN(sig.length, r), clipped };
}
export function decodeSignal(sig, data) {
  const raw = rawGet(data, sig.start, sig.length, sig.littleEndian);
  return { raw: sig.signed && !sig.float ? toSigned(raw, sig.length) : raw, value: toPhysical(sig, raw) };
}
export function encodeSignal(sig, data, physical) {
  const r = toRaw(sig, physical);
  rawSet(data, sig.start, sig.length, sig.littleEndian, r.raw);
  return r;
}
