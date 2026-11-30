/* SPDX-License-Identifier: Apache-2.0 */
/**
 * server.js — a small OPC UA binary SERVER for the tests and the stand-in in the Robot cells page (0.12 EC.19). Written from the same public
 * specification as codec.js, independently of client.js (it reads the client's bytes with the codec's readers and answers with its writers, but
 * shares no client logic). SecurityPolicy None, one chunk per message, anonymous sessions, an in-memory address space:
 *
 *   i=84 Root > i=85 Objects > i=2253 Server (its i=2259 ServerStatus/State, Int32 0 = Running)
 *                            > ns=2;s=Cell  (a folder) with Temp (Double, read only), Count (Int32, writable), Setpoint (Double, writable),
 *                              Name (String, read only), Run (Boolean, writable)
 *
 *   new OpcUaServer({ endpointUrl, serverName }) → { handle(bytes) → [bytes], writes[], nodes, setValue(nodeId, type, value), sessions }
 *   Services: Hello, OpenSecureChannel (renew too), CreateSession, ActivateSession (anonymous only), Browse, Read (attributes 1 2 3 4 13), Write (Value,
 *   with a type check), CloseSession, CloseSecureChannel; anything else answers ServiceFault BadServiceUnsupported. A session that is not activated gets
 *   BadSessionNotActivated; a wrong authentication token BadSessionIdInvalid.
 */
import * as C from './codec.js';

const ns2 = (s) => ({ ns: 2, type: 'string', id: s }), num = (id) => ({ ns: 0, type: 'numeric', id });
const key = (n) => C.nodeIdString(n);

export class OpcUaServer {
  constructor({ endpointUrl = 'opc.tcp://localhost:4840', serverName = 'CadCraft test server', now = () => Date.now() } = {}) { // i18n-ignore: the test server's application name as it goes over the wire
    this.endpointUrl = endpointUrl; this.serverName = serverName; this.now = now; this.frames = new C.UaFrames();
    this.writes = []; this.sessions = new Map(); this.channel = null; this.seq = 0; this.nextChannel = 1; this.nextToken = 1; this.log = [];
    this.nodes = new Map();
    const add = (id, o) => this.nodes.set(key(id), { id, ...o });
    add(num(84), { name: 'Root', cls: 1, typeDef: num(61), children: [num(85)] });
    add(num(85), { name: 'Objects', cls: 1, typeDef: num(61), children: [num(2253), ns2('Cell')] });
    add(num(2253), { name: 'Server', cls: 1, typeDef: num(2004), children: [num(2259)] });
    add(num(2259), { name: 'State', cls: 2, typeDef: num(63), type: 'Int32', value: 0, writable: false });
    add(ns2('Cell'), { name: 'Cell', cls: 1, typeDef: num(61), children: ['Temp', 'Count', 'Setpoint', 'Name', 'Run'].map((n) => ns2('Cell/' + n)) });
    add(ns2('Cell/Temp'), { name: 'Temp', cls: 2, typeDef: num(63), type: 'Double', value: 21.5, writable: false });
    add(ns2('Cell/Count'), { name: 'Count', cls: 2, typeDef: num(63), type: 'Int32', value: 0, writable: true });
    add(ns2('Cell/Setpoint'), { name: 'Setpoint', cls: 2, typeDef: num(63), type: 'Double', value: 50, writable: true });
    add(ns2('Cell/Name'), { name: 'Name', cls: 2, typeDef: num(63), type: 'String', value: 'Cell 4', writable: false });
    add(ns2('Cell/Run'), { name: 'Run', cls: 2, typeDef: num(63), type: 'Boolean', value: false, writable: true });
  }
  setValue(node, type, value) { const n = this.nodes.get(typeof node === 'string' ? key(C.parseNodeId(node)) : key(node)); if (!n) throw new Error('no such node'); n.type = type; n.value = value; } // i18n-ignore: test-server wire text, sent to the client as the ERR reason, not a page message
  value(node) { const n = this.nodes.get(typeof node === 'string' ? key(C.parseNodeId(node)) : key(node)); return n ? n.value : undefined; }

  _ts() { return C.ticksFromMs(this.now()); }
  _opn(h, body) { return C.openMessage('OPN', { channelId: this.channel.id, seq: ++this.seq, requestId: h.requestId, typeId: C.ID.OpenSecureChannelResponse, body }); }
  _msg(req, typeId, body) { return C.secureMessage('MSG', { channelId: this.channel.id, tokenId: this.channel.token, seq: ++this.seq, requestId: req.requestId, typeId, body }); }
  _fault(req, handle, status) { return this._msg(req, C.ID.ServiceFault, C.serviceFault({ handle, result: status, now: this._ts() })); }

  /** Feed bytes from the client; returns the messages to send back (zero or more). */
  handle(bytes) {
    const out = [];
    for (const m of this.frames.push(bytes)) {
      try { const r = this._one(m); if (r) out.push(r); } catch (e) { out.push(C.errMessage(e.status !== undefined ? e.status : C.STATUS.BadTcpMessageTypeInvalid, String(e.message).slice(0, 100))); }
    }
    return out;
  }
  _one(m) {
    if (m.type === 'HEL') {
      const r = new C.Reader(m.body); r.u32(); const rb = r.u32(), sb = r.u32(); r.u32(); r.u32(); const url = r.str(); this.log.push('HEL ' + url);
      return C.ack({ receive: Math.min(rb || 65536, 65536), send: Math.min(sb || 65536, 65536) });
    }
    if (m.type === 'OPN') {
      const o = C.readOpenMessage(m.body);
      if (o.policy !== C.POLICY_NONE) throw Object.assign(new Error('only SecurityPolicy None'), { status: C.STATUS.BadSecurityPolicyRejected }); // i18n-ignore: test-server wire text, sent to the client as the ERR reason, not a page message
      if (o.typeId !== C.ID.OpenSecureChannelRequest) throw Object.assign(new Error('OPN needs an OpenSecureChannelRequest'), { status: C.STATUS.BadTcpMessageTypeInvalid }); // i18n-ignore: test-server wire text, sent to the client as the ERR reason, not a page message
      const q = C.readOpenChannelRequest(o.r); this.log.push('OPN');
      if (!this.channel || o.channelId === 0) this.channel = { id: this.nextChannel++, token: 0 };
      this.channel.token = this.nextToken++;
      const life = Math.min(q.lifetime || 600000, 3600000);
      return this._opn(o, C.openChannelResponse({ handle: q.header.handle, now: this._ts() }, { channelId: this.channel.id, tokenId: this.channel.token, lifetime: life, now: this._ts() }));
    }
    if (m.type === 'CLO') { this.log.push('CLO'); this.channel = null; return null; }
    if (m.type !== 'MSG') throw Object.assign(new Error('a server does not receive ' + m.type), { status: C.STATUS.BadTcpMessageTypeInvalid }); // i18n-ignore: test-server wire text, sent to the client as the ERR reason, not a page message
    if (!this.channel) throw Object.assign(new Error('no secure channel'), { status: C.STATUS.BadTcpMessageTypeInvalid }); // i18n-ignore: test-server wire text, sent to the client as the ERR reason, not a page message
    const q = C.readSecureMessage(m.body), r = q.r;
    this.log.push('MSG ' + q.typeId);
    const hd = C.readRequestHeader(new C.Reader(r.b, r.o)), handle = hd.handle, rh = (result = 0) => ({ handle, result, now: this._ts() });
    switch (q.typeId) {
      case C.ID.CreateSessionRequest: {
        const s = C.readCreateSessionRequest(r), n = this.sessions.size + 1;
        const session = { id: { ns: 1, type: 'numeric', id: 1000 + n }, token: { ns: 1, type: 'numeric', id: 5000 + n }, active: false };
        this.sessions.set(key(session.token), session);
        return this._msg(q, C.ID.CreateSessionResponse, C.createSessionResponse(rh(), { sessionId: session.id, token: session.token, timeoutMs: Math.min(s.timeout || 60000, 600000), endpoints: [{ url: this.endpointUrl, serverUri: 'urn:cadcraft:test-server', serverName: this.serverName, tokens: [{ id: 'anonymous', type: 0 }] }] }));
      }
      case C.ID.ActivateSessionRequest: {
        const a = C.readActivateSessionRequest(r), s = this.sessions.get(key(a.header.token));
        if (!s) return this._fault(q, handle, C.STATUS.BadSessionIdInvalid);
        if (a.tokenType !== C.ID.AnonymousIdentityToken || a.policyId !== 'anonymous') return this._msg(q, C.ID.ServiceFault, C.serviceFault(rh(C.STATUS.BadIdentityTokenInvalid)));
        s.active = true; return this._msg(q, C.ID.ActivateSessionResponse, C.activateSessionResponse(rh()));
      }
      case C.ID.CloseSessionRequest: { const h2 = C.readRequestHeader(new C.Reader(r.b, r.o)); const s = this.sessions.get(key(h2.token)); if (!s) return this._fault(q, handle, C.STATUS.BadSessionIdInvalid); this.sessions.delete(key(h2.token)); return this._msg(q, C.ID.CloseSessionResponse, C.closeSessionResponse(rh())); }
      case C.ID.BrowseRequest: case C.ID.ReadRequest: case C.ID.WriteRequest: {
        const s = this.sessions.get(key(hd.token));
        if (!s) return this._fault(q, handle, C.STATUS.BadSessionIdInvalid);
        if (!s.active) return this._fault(q, handle, C.STATUS.BadSessionNotActivated);
        if (q.typeId === C.ID.BrowseRequest) return this._browse(q, r, rh);
        if (q.typeId === C.ID.ReadRequest) return this._read(q, r, rh);
        return this._write(q, r, rh);
      }
      default: return this._fault(q, handle, C.STATUS.BadServiceUnsupported);
    }
  }
  _browse(q, r, rh) {
    const b = C.readBrowseRequest(r);
    const results = b.nodes.map((bn) => {
      const n = this.nodes.get(key(bn.node)); if (!n) return { status: C.STATUS.BadNodeIdUnknown, refs: [] };
      const kids = bn.dir === 1 ? [] : (n.children || []);   // 0 forward, 1 inverse, 2 both
      return { status: 0, refs: kids.map((k) => { const c = this.nodes.get(key(k)); return { refType: num(35), node: c.id, browseNs: c.id.ns, browseName: c.name, displayName: c.name, nodeClass: c.cls, typeDef: c.typeDef }; }) };
    });
    return this._msg(q, C.ID.BrowseResponse, C.browseResponse(rh(), results));
  }
  _read(q, r, rh) {
    const rq = C.readReadRequest(r);
    const values = rq.items.map((it) => {
      const n = this.nodes.get(key(it.node)); if (!n) return { status: C.STATUS.BadNodeIdUnknown };
      switch (it.attr) {
        case 13: return n.cls === 2 ? { variant: { type: n.type, value: n.value }, sourceTimestamp: this._ts() } : { status: C.STATUS.BadAttributeIdInvalid };
        case 1: return { variant: { type: 'ByteString', value: new TextEncoder().encode(key(n.id)) } };   // (a stand-in: the NodeId attribute is rarely read)
        case 2: return { variant: { type: 'Int32', value: n.cls } };
        case 3: return { variant: { type: 'String', value: n.name } };
        case 4: return { variant: { type: 'String', value: n.name } };
        default: return { status: C.STATUS.BadAttributeIdInvalid };
      }
    });
    return this._msg(q, C.ID.ReadResponse, C.readResponse(rh(), values));
  }
  _write(q, r, rh) {
    const w = C.readWriteRequest(r);
    const results = w.items.map((it) => {
      const n = this.nodes.get(key(it.node)); const rec = { node: key(it.node), attr: it.attr, type: it.value.type, value: it.value.value, status: 0 };
      if (!n) rec.status = C.STATUS.BadNodeIdUnknown;
      else if (it.attr !== 13 || n.cls !== 2) rec.status = C.STATUS.BadAttributeIdInvalid;
      else if (!n.writable) rec.status = C.STATUS.BadNotWritable;
      else if (it.value.type !== n.type || it.value.array) rec.status = C.STATUS.BadTypeMismatch;
      else n.value = it.value.value;
      this.writes.push(rec); return rec.status;
    });
    return this._msg(q, C.ID.WriteResponse, C.writeResponse(rh(), results));
  }
}
