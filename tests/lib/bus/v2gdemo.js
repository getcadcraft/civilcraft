/* SPDX-License-Identifier: Apache-2.0 */
/**
 * v2gdemo.js — made-up ISO 15118 charging sessions in EXI, for the panel's demo and the tests (0.12 EC.20.2). DOM-free.
 * Every message is built as a tree from the grammar (exi.js `sample`), given plausible values, and ENCODED by exi.js; nothing here is a
 * recording. A DC session in ISO 15118-2 (handshake, SessionSetup, ServiceDiscovery, ChargeParameterDiscovery, PowerDelivery,
 * CurrentDemand, SessionStop) and one DC session in ISO 15118-20.
 *   demoSession(kind = 'iso2' | 'iso20') → [{ set, dir: 'ev' | 'evse', label, tree, bytes }]
 *   demoV2gCapture() → Uint8Array (a pcap file: TCP port 15118, V2GTP frames, both sessions)
 */
import { exiCodec, buildV2gtp, encodeExi } from './v2g.js';
import { writePcap, buildEthernet, buildIpv4, buildTcp } from './pcap.js';

const find = (n, name) => n.children.find((c) => c.name === name);
function patch(tree, path, value) {
  let n = tree; for (const part of path.split('/')) { n = find(n, part); if (!n) throw new Error('demo: no ' + part + ' in ' + path); } // i18n-ignore: developer assertion about the demo tree, no person sees it
  n.text = String(value);
}
const phys = (tree, path, mult, unit, value) => { patch(tree, path + '/Multiplier', mult); patch(tree, path + '/Unit', unit); patch(tree, path + '/Value', value); };
const SID = '8A0F1B2C3D4E5F60';
const wrap2 = (body, sid = SID) => ({ name: 'V2G_Message', attrs: {}, text: '', children: [{ name: 'Header', attrs: {}, text: '', children: [{ name: 'SessionID', attrs: {}, text: sid, children: [] }] }, { name: 'Body', attrs: {}, text: '', children: [body] }] });

export function demoSession(kind = 'iso2') {
  const out = [];
  if (kind === 'iso2') {
    const c = exiCodec('iso2'), h = exiCodec('app');
    const body = (name, o = {}) => c.sample(name, o);
    const add = (set, dir, label, tree) => out.push({ set, dir, label, tree, bytes: exiCodec(set).encode(tree) });
    const ap = h.sample('supportedAppProtocolReq'); const a = ap.children[0];
    patch(a, 'ProtocolNamespace', 'urn:iso:15118:2:2013:MsgDef'); patch(a, 'VersionNumberMajor', 2); patch(a, 'VersionNumberMinor', 0); patch(a, 'SchemaID', 1); patch(a, 'Priority', 1);
    add('app', 'ev', 'supportedAppProtocolReq', ap);
    const ar = h.sample('supportedAppProtocolRes', { optional: true }); patch(ar, 'ResponseCode', 'OK_SuccessfulNegotiation'); patch(ar, 'SchemaID', 1); add('app', 'evse', 'supportedAppProtocolRes', ar);
    let m = body('SessionSetupReq'); patch(m, 'EVCCID', '0A1B2C3D4E5F'); add('iso2', 'ev', 'SessionSetupReq', wrap2(m, '00'));
    m = body('SessionSetupRes'); patch(m, 'ResponseCode', 'OK_NewSessionEstablished'); patch(m, 'EVSEID', 'DE*CCT*E0001*1'); add('iso2', 'evse', 'SessionSetupRes', wrap2(m));
    m = body('ServiceDiscoveryReq'); add('iso2', 'ev', 'ServiceDiscoveryReq', wrap2(m));
    m = body('ServiceDiscoveryRes'); patch(m, 'PaymentOptionList/PaymentOption', 'ExternalPayment'); patch(m, 'ChargeService/SupportedEnergyTransferMode/EnergyTransferMode', 'DC_extended'); add('iso2', 'evse', 'ServiceDiscoveryRes', wrap2(m));
    m = body('ChargeParameterDiscoveryReq', { pick: 1 }); patch(m, 'RequestedEnergyTransferMode', 'DC_extended');
    const ev = find(m, 'DC_EVChargeParameter'); patch(ev, 'DC_EVStatus/EVRESSSOC', 20); phys(ev, 'EVMaximumCurrentLimit', 0, 'A', 200); phys(ev, 'EVMaximumVoltageLimit', 0, 'V', 400);
    add('iso2', 'ev', 'ChargeParameterDiscoveryReq', wrap2(m));
    m = body('ChargeParameterDiscoveryRes', { pick: 1 }); patch(m, 'ResponseCode', 'OK'); patch(m, 'EVSEProcessing', 'Finished'); add('iso2', 'evse', 'ChargeParameterDiscoveryRes', wrap2(m));
    m = body('PowerDeliveryReq', { pick: 1 }); patch(m, 'ChargeProgress', 'Start'); patch(m, 'SAScheduleTupleID', 1); add('iso2', 'ev', 'PowerDeliveryReq', wrap2(m));
    m = body('PowerDeliveryRes', { pick: 1 }); patch(m, 'ResponseCode', 'OK'); add('iso2', 'evse', 'PowerDeliveryRes', wrap2(m));
    m = body('CurrentDemandReq', { pick: 1 }); phys(m, 'EVTargetCurrent', 0, 'A', 125); phys(m, 'EVTargetVoltage', 0, 'V', 398); patch(m, 'ChargingComplete', 'false'); add('iso2', 'ev', 'CurrentDemandReq', wrap2(m));
    m = body('CurrentDemandRes', { pick: 1 }); patch(m, 'ResponseCode', 'OK'); phys(m, 'EVSEPresentVoltage', 0, 'V', 397); phys(m, 'EVSEPresentCurrent', 0, 'A', 124); patch(m, 'EVSEID', 'DE*CCT*E0001*1'); add('iso2', 'evse', 'CurrentDemandRes', wrap2(m));
    m = body('SessionStopReq'); patch(m, 'ChargingSession', 'Terminate'); add('iso2', 'ev', 'SessionStopReq', wrap2(m));
    m = body('SessionStopRes'); patch(m, 'ResponseCode', 'OK'); add('iso2', 'evse', 'SessionStopRes', wrap2(m));
  } else {
    const c = exiCodec('iso20_dc'), add = (dir, label, tree) => out.push({ set: 'iso20_dc', dir, label, tree, bytes: c.encode(tree) });
    const hd = (t) => { patch(t, 'Header/SessionID', SID); patch(t, 'Header/TimeStamp', 1764000000); return t; };
    let m = hd(c.sample('SessionSetupReq')); patch(m, 'EVCCID', 'WMIV1234567890ABCDEF'); add('ev', 'SessionSetupReq', m);
    m = hd(c.sample('SessionSetupRes')); patch(m, 'ResponseCode', 'OK_NewSessionEstablished'); patch(m, 'EVSEID', 'DE*CCT*E0001*1'); add('evse', 'SessionSetupRes', m);
    add('ev', 'ServiceDiscoveryReq', hd(c.sample('ServiceDiscoveryReq')));
    m = hd(c.sample('ServiceDiscoveryRes')); patch(m, 'ResponseCode', 'OK'); add('evse', 'ServiceDiscoveryRes', m);
    m = hd(c.sample('DC_ChargeParameterDiscoveryReq', { pick: 1 })); add('ev', 'DC_ChargeParameterDiscoveryReq', m);
    m = hd(c.sample('DC_ChargeParameterDiscoveryRes', { pick: 1 })); patch(m, 'ResponseCode', 'OK'); add('evse', 'DC_ChargeParameterDiscoveryRes', m);
    m = hd(c.sample('PowerDeliveryReq')); patch(m, 'EVProcessing', 'Ongoing'); patch(m, 'ChargeProgress', 'Start'); add('ev', 'PowerDeliveryReq', m);
    m = hd(c.sample('PowerDeliveryRes')); patch(m, 'ResponseCode', 'OK'); add('evse', 'PowerDeliveryRes', m);
    m = hd(c.sample('DC_ChargeLoopReq', { pick: 1 })); phys20(m, 'EVPresentVoltage', 0, 398); add('ev', 'DC_ChargeLoopReq', m);
    m = hd(c.sample('DC_ChargeLoopRes', { pick: 1 })); patch(m, 'ResponseCode', 'OK'); phys20(m, 'EVSEPresentCurrent', 0, 124); phys20(m, 'EVSEPresentVoltage', 0, 397); add('evse', 'DC_ChargeLoopRes', m);
    m = hd(c.sample('SessionStopReq')); patch(m, 'ChargingSession', 'Terminate'); add('ev', 'SessionStopReq', m);
    m = hd(c.sample('SessionStopRes')); patch(m, 'ResponseCode', 'OK'); add('evse', 'SessionStopRes', m);
  }
  return out;
}
const phys20 = (tree, path, exp, value) => { patch(tree, path + '/Exponent', exp); patch(tree, path + '/Value', value); };

/** A made-up capture: the car at fe80::…:20 talks to the charger at fe80::…:10 on TCP port 15118, V2GTP type 0x8001 for every EXI message. IPv4 is used for the
 *  frames (the pcap builders here are IPv4), which changes nothing for the reader. */
export function demoV2gCapture() {
  const pk = [], car = '192.168.7.20', sta = '192.168.7.10', cm = '02:00:00:00:07:20', sm = '02:00:00:00:07:10';
  let t = 0, cs = 1000, ss = 9000;
  for (const kind of ['iso2', 'iso20']) {
    const port = kind === 'iso2' ? 50515 : 50516;
    for (const m of demoSession(kind)) {
      const payload = buildV2gtp(0x8001, m.bytes), fromCar = m.dir === 'ev', ip = fromCar ? { src: car, dst: sta } : { src: sta, dst: car };
      const seg = buildTcp({ srcPort: fromCar ? port : 15118, dstPort: fromCar ? 15118 : port, seq: fromCar ? cs : ss, ack: fromCar ? ss : cs, payload, ip });
      pk.push({ t: (t += 0.05), data: buildEthernet({ dst: fromCar ? sm : cm, src: fromCar ? cm : sm, type: 0x0800, payload: buildIpv4({ ...ip, proto: 6, payload: seg }) }) });
      if (fromCar) cs += payload.length; else ss += payload.length;
    }
    t += 1;
  }
  return writePcap(pk, { linktype: 1 });
}
export { encodeExi };
