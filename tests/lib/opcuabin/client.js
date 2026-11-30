/* SPDX-License-Identifier: Apache-2.0 */
/**
 * client.js — an OPC UA binary CLIENT over a pipe (0.12 EC.19): Hello / Acknowledge, OpenSecureChannel (SecurityPolicy None), CreateSession,
 * anonymous ActivateSession, Browse, Read, Write, CloseSession, CloseSecureChannel. Written from the public OPC UA specification (see codec.js).
 *
 *   new OpcUaClient(pipe, { endpointUrl, timeoutMs = 3000, sleep = null, lifetimeMs = 600000 })      pipe = { send(bytes), recv(waitMs) → bytes, close() }
 *   await client.connect()                 → { policyId, endpoints, channelId, sessionId }
 *   await client.browse('i=85')            → [{ nodeId, browseName, displayName, nodeClass, typeDefinition }]
 *   await client.read(['ns=2;s=Cell/Temp'])→ [{ nodeId, ok, status, statusText, type, value }]
 *   await client.write([{ node, type: 'Double', value: 1.5 }]) → [{ node, ok, status, statusText }]     (needs the pipe to allow writes: see pipes.js)
 *   await client.close()
 *
 * The pipes (pipes.js): loopbackPipe(server) for the in-page stand-in, studioPipe(net, { host, port }) for Studio's gated device pipe
 * (cadcraftDesktop.liveNet, protocol 'opcua'). A Write is a write to a device: Studio sends it only to a device the person named in "Device writes";
 * a refused write throws OpcUaError('refused') whose message names that setting. Nothing here works around the gate.
 * Only the first service result decides: a Bad ServiceResult (ServiceFault) throws OpcUaError('fault'); a Bad status per node is returned per node.
 */
import * as C from './codec.js';
import { UaError } from './codec.js';
import { msg } from './msgs.js';

export class OpcUaError extends UaError {}

export class OpcUaClient {
  constructor(pipe, { endpointUrl = 'opc.tcp://localhost:4840', timeoutMs = 3000, sleep = null, lifetimeMs = 600000, now = () => Date.now() } = {}) {
    Object.assign(this, { pipe, endpointUrl, timeoutMs, sleep, lifetimeMs, now });
    this.frames = new C.UaFrames(); this.pending = []; this.seq = 0; this.requestId = 0; this.handle = 0; this.channelId = 0; this.tokenId = 0; this.token = { ns: 0, type: 'numeric', id: 0 }; this.sessionId = null; this.policyId = 'anonymous'; this.state = 'closed'; this.sent = 0; this.refused = [];
  }
  _ts() { return C.ticksFromMs(this.now()); }
  async _send(bytes, what) {
    try { await this.pipe.send(bytes); } catch (e) { this.refused.push({ what, text: e.message }); throw new OpcUaError('refused', msg('ccopcua.client.sendfail', { what, reason: e.message })); }
    this.sent++;
  }
  /** The next whole message from the pipe (queued ones first); throws on timeout. */
  async _next(what) {
    const until = Date.now() + this.timeoutMs;
    for (;;) {
      if (this.pending.length) return this.pending.shift();
      const got = await this.pipe.recv(Math.min(200, this.timeoutMs));
      if (got && got.length) { for (const m of this.frames.push(got)) this.pending.push(m); continue; }
      if (Date.now() > until) throw new OpcUaError('timeout', msg('ccopcua.client.timeout', { what }));
      if (this.sleep) await this.sleep(1);
    }
  }
  _check(m) { if (m.type === 'ERR') { const e = C.readErr(m.body); throw new OpcUaError('error', e.reason ? msg('ccopcua.client.error.reason', { status: C.statusText(e.status), reason: e.reason }) : msg('ccopcua.client.error', { status: C.statusText(e.status) }), e.status); } }

  async _hello() {
    await this._send(C.hello(this.endpointUrl), 'Hello');
    const m = await this._next('Hello'); this._check(m);
    if (m.type !== 'ACK') throw new OpcUaError('protocol', msg('ccopcua.client.hello', { type: m.type }));
    this.ack = C.readAck(m.body);
  }
  async _open() {
    const handle = ++this.handle, body = C.openChannelRequest({ handle, now: this._ts() }, { lifetime: this.lifetimeMs });
    await this._send(C.openMessage('OPN', { channelId: 0, seq: ++this.seq, requestId: ++this.requestId, typeId: C.ID.OpenSecureChannelRequest, body }), 'OpenSecureChannel');
    const m = await this._next('OpenSecureChannel'); this._check(m);
    if (m.type !== 'OPN') throw new OpcUaError('protocol', msg('ccopcua.client.opn.type', { type: m.type }));
    const o = C.readOpenMessage(m.body); if (o.typeId === C.ID.ServiceFault) throw new OpcUaError('fault', 'OpenSecureChannel failed: ' + C.statusText(C.readResponseHeader(o.r).result) + '.');
    if (o.typeId !== C.ID.OpenSecureChannelResponse) throw new OpcUaError('protocol', msg('ccopcua.client.opn.unexpected', { type: o.typeId }));
    const r = C.readOpenChannelResponse(o.r); if (!C.isGood(r.header.result)) throw new OpcUaError('fault', 'OpenSecureChannel: ' + C.statusText(r.header.result) + '.', r.header.result);
    this.channelId = r.channelId; this.tokenId = r.tokenId; this.channelLifetime = r.lifetime;
  }
  /** One service call: the body bytes out, the answer's reader back (checked for ServiceFault and the request id). */
  async _call(typeId, build, expect, what) {
    const handle = ++this.handle, requestId = ++this.requestId;
    const body = build({ token: this.token, handle, now: this._ts(), timeoutHint: this.timeoutMs });
    await this._send(C.secureMessage('MSG', { channelId: this.channelId, tokenId: this.tokenId, seq: ++this.seq, requestId, typeId, body }), what);
    for (;;) {
      const m = await this._next(what); this._check(m);
      if (m.type !== 'MSG') throw new OpcUaError('protocol', msg('ccopcua.client.msg.type', { what, type: m.type }));
      const s = C.readSecureMessage(m.body); if (s.requestId !== requestId) continue;
      if (s.typeId === C.ID.ServiceFault) { const h = C.readResponseHeader(s.r); throw new OpcUaError('fault', msg('ccopcua.client.refused', { what, status: C.statusText(h.result) }), h.result); }
      if (s.typeId !== expect) throw new OpcUaError('protocol', msg('ccopcua.client.unexpected', { what, type: s.typeId }));
      return s.r;
    }
  }

  async connect() {
    if (this.state !== 'closed') throw new OpcUaError('state', msg('ccopcua.client.already'));
    await this._hello(); await this._open();
    const cs = C.readCreateSessionResponse(await this._call(C.ID.CreateSessionRequest, (h) => C.createSessionRequest({ ...h, token: this.token }, { endpointUrl: this.endpointUrl }), C.ID.CreateSessionResponse, 'CreateSession'));
    if (!C.isGood(cs.header.result)) throw new OpcUaError('fault', 'CreateSession: ' + C.statusText(cs.header.result) + '.', cs.header.result);
    const none = cs.endpoints.find((e) => e.mode === 1) || cs.endpoints[0], anon = none && none.tokens.find((t) => t.type === 0);
    if (!anon) throw new OpcUaError('anonymous', msg('ccopcua.client.anonymous'));
    this.policyId = anon.id; this.token = cs.token; this.sessionId = cs.sessionId; this.endpoints = cs.endpoints;
    const a = C.readActivateSessionResponse(await this._call(C.ID.ActivateSessionRequest, (h) => C.activateSessionRequest(h, { policyId: this.policyId }), C.ID.ActivateSessionResponse, 'ActivateSession'));
    if (!C.isGood(a.header.result)) throw new OpcUaError('fault', 'ActivateSession: ' + C.statusText(a.header.result) + '.', a.header.result);
    this.state = 'open';
    return { policyId: this.policyId, endpoints: cs.endpoints, channelId: this.channelId, sessionId: C.nodeIdString(this.sessionId) };
  }
  _open_() { if (this.state !== 'open') throw new OpcUaError('state', msg('ccopcua.client.notconnected')); }

  async browse(node = 'i=85') {
    this._open_();
    const r = C.readBrowseResponse(await this._call(C.ID.BrowseRequest, (h) => C.browseRequest(h, { nodes: [C.parseNodeId(node)] }), C.ID.BrowseResponse, 'Browse'));
    if (!C.isGood(r.header.result)) throw new OpcUaError('fault', 'Browse: ' + C.statusText(r.header.result) + '.', r.header.result);
    const res = r.results[0]; if (!res) return [];
    if (!C.isGood(res.status)) throw new OpcUaError('status', 'Browse ' + node + ': ' + C.statusText(res.status) + '.', res.status);
    return res.refs.map(({ nodeId, browseName, displayName, nodeClass, typeDefinition }) => ({ nodeId, browseName, displayName, nodeClass, typeDefinition }));
  }
  async read(nodes, attr = C.ATTR.Value) {
    this._open_(); const list = (Array.isArray(nodes) ? nodes : [nodes]).map((n) => C.parseNodeId(n));
    if (!list.length) return [];
    const r = C.readReadResponse(await this._call(C.ID.ReadRequest, (h) => C.readRequest(h, { items: list.map((n) => ({ node: n, attr })) }), C.ID.ReadResponse, 'Read'));
    if (!C.isGood(r.header.result)) throw new OpcUaError('fault', 'Read: ' + C.statusText(r.header.result) + '.', r.header.result);
    return list.map((n, i) => { const v = r.values[i] || { status: C.STATUS.BadUnexpectedError }; return { nodeId: C.nodeIdString(n), ok: C.isGood(v.status), status: v.status >>> 0, statusText: C.statusText(v.status), type: v.type, value: v.value, ...(v.array ? { array: true } : {}) }; });
  }
  async write(items) {
    this._open_(); const list = items.map((x) => ({ ...x, node: C.parseNodeId(x.node) }));
    if (!list.length) return [];
    const r = C.readWriteResponse(await this._call(C.ID.WriteRequest, (h) => C.writeRequest(h, { items: list }), C.ID.WriteResponse, 'Write'));
    if (!C.isGood(r.header.result)) throw new OpcUaError('fault', 'Write: ' + C.statusText(r.header.result) + '.', r.header.result);
    return list.map((x, i) => { const s = r.results[i] === undefined ? C.STATUS.BadUnexpectedError : r.results[i]; return { node: C.nodeIdString(x.node), ok: C.isGood(s), status: s >>> 0, statusText: C.statusText(s) }; });
  }
  async close() {
    if (this.state === 'open') {
      try { await this._call(C.ID.CloseSessionRequest, (h) => C.closeSessionRequest(h), C.ID.CloseSessionResponse, 'CloseSession'); } catch { /* closing anyway */ }
      try { await this._send(C.secureMessage('CLO', { channelId: this.channelId, tokenId: this.tokenId, seq: ++this.seq, requestId: ++this.requestId, typeId: C.ID.CloseSecureChannelRequest, body: C.closeChannelRequest({ token: this.token, handle: ++this.handle, now: this._ts() }) }), 'CloseSecureChannel'); } catch { /* the link is already gone */ }
    }
    this.state = 'closed'; try { await this.pipe.close(); } catch { /* a dead pipe */ }
  }
}
