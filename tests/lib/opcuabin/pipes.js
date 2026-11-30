/* SPDX-License-Identifier: Apache-2.0 */
/**
 * pipes.js — where the OPC UA client's bytes go (0.12 EC.19). A pipe is { send(bytes), recv(waitMs) → bytes, close() }.
 *
 *   loopbackPipe(server, { writeAllowed = true, device })   the far end is an OpcUaServer in this page (the tests, and the stand-in in the Robot cells panel,
 *                                                           where the page cannot reach real Studio). writeAllowed:false behaves like Studio with writes off:
 *                                                           the Write service is refused in send() with the same words.
 *   studioPipe(net, { host, port })                         Studio's gated pipe (cadcraftDesktop.liveNet, protocol 'opcua'). Studio itself refuses a Write unless the person
 *                                                           named this device (address + port) under "Device writes"; the pipe also asks net.writers first so the
 *                                                           person gets the message before any byte moves. A refusal throws with "Writes to host:port are off ...".
 *   tcpPipe(socket)                                         a Node net.Socket (tests: a real TCP server, bytes in odd pieces)
 *   isWrite(bytes)                                          is this a whole OPC UA MSG that carries the Write service (type id 673)?
 */
import * as C from './codec.js';
import { msg } from './msgs.js';
import { writePermission, writesOffMessage, isWritesOff } from '../live/read.js';

/** Is this message the Write service? (Reads the message header only: MSG, channel, token, sequence, request id, then the type NodeId.) */
export function isWrite(bytes) {
  try {
    if (bytes.length < 8 || String.fromCharCode(bytes[0], bytes[1], bytes[2]) !== 'MSG') return false;
    const r = new C.Reader(bytes, 8); r.take(16); const t = r.nodeId(); return t.ns === 0 && t.type === 'numeric' && t.id === C.ID.WriteRequest;
  } catch { return false; }
}

export function loopbackPipe(server, { writeAllowed = true, host = 'standin', port = 4840 } = {}) {
  const queue = []; let closed = false;
  return {
    async send(bytes) {
      if (closed) throw new C.UaError('closed', msg('ccopcua.pipes.closed'));
      if (isWrite(bytes) && !writeAllowed) { const e = new C.UaError('writes_off', 'writes_off: ' + writesOffMessage({ host, port })); throw e; }
      for (const m of server.handle(bytes)) queue.push(m);
    },
    async recv() { return queue.length ? queue.shift() : new Uint8Array(0); },
    async close() { closed = true; },
  };
}

export async function studioPipe(net, { host, port = 4840 } = {}) {
  if (!net || typeof net.open !== 'function') throw new C.UaError('bridge', msg('ccopcua.pipes.nostudio'));
  const perm = await writePermission(net, { host, port });
  const id = await net.open({ protocol: 'opcua', host, port });
  return {
    permission: perm,
    async send(bytes) {
      if (isWrite(bytes) && perm.known && !(await writePermission(net, { host, port })).on) throw new C.UaError('writes_off', 'writes_off: ' + writesOffMessage({ host, port }));
      try { await net.send(id, bytes); } catch (e) { if (isWritesOff(e)) throw new C.UaError('writes_off', 'writes_off: ' + writesOffMessage({ host, port })); throw e; }
    },
    recv: (ms = 200) => net.recv(id, ms),
    close: () => net.close(id),
  };
}

export function tcpPipe(socket) {
  const q = []; let waiter = null, ended = false;
  socket.on('data', (d) => { q.push(new Uint8Array(d)); if (waiter) { waiter(); waiter = null; } });
  socket.on('close', () => { ended = true; if (waiter) { waiter(); waiter = null; } });
  return {
    async send(bytes) { if (ended) throw new C.UaError('closed', msg('ccopcua.pipes.connclosed')); await new Promise((res, rej) => socket.write(Buffer.from(bytes), (e) => (e ? rej(e) : res()))); },
    async recv(ms = 200) { if (!q.length && !ended) await new Promise((res) => { waiter = res; setTimeout(res, ms); }); return q.length ? q.shift() : new Uint8Array(0); },
    async close() { socket.destroy(); },
  };
}
