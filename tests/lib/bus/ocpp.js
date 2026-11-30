/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ocpp.js — charging-point messages: OCPP 1.6 and OCPP 2.0.1 in their JSON form, checked for structure, with a simulated station
 * and a simulated back end that talk to each other (0.12 EC.20). DOM-free.
 *
 * Source: the Open Charge Alliance's public specifications — "OCPP 1.6" with "OCPP-J 1.6 Specification" (the JSON framing, § 4) and
 * its JSON schemas, and "OCPP 2.0.1 Part 2 — Specification", "Part 3 — Schemas" and "Part 4 — JSON over WebSockets implementation
 * guide". The field tables below were written from those documents' message definitions; `SOURCE_NOTE` says how far each was
 * re-read in the round that built this file. Descriptions are in our own words.
 *
 * The frame (the same in both versions): a JSON array.
 *   [2, "<unique id, at most 36 characters>", "<Action>", { payload }]     a call
 *   [3, "<the call's id>", { payload }]                                    its result
 *   [4, "<the call's id>", "<error code>", "<description>", { details }]   an error instead of a result
 * Messages with a table here (both directions, request and answer):
 *   1.6    BootNotification, Heartbeat, Authorize, StartTransaction, StopTransaction, StatusNotification, MeterValues,
 *          RemoteStartTransaction, RemoteStopTransaction, Reset
 *   2.0.1  BootNotification, Heartbeat, Authorize, StatusNotification, TransactionEvent, MeterValues, RequestStartTransaction,
 *          RequestStopTransaction, Reset
 * Checked: required fields, types, whole numbers, text lengths, date-times (RFC 3339), listed values of the short value lists, and
 * fields the table does not have. NOT checked: the long value lists marked `loose` (measurand, reading context, phase, location,
 * unit — any text passes), charging profiles, custom data, signed meter values, security profiles, and every message not listed.
 * No WebSocket is opened: the two simulated sides hand each other the JSON text in memory.
 *
 *   VERSIONS      actions(version) → [names]      checkPayload(version, action, 'req' | 'conf', payload) → [problem]
 *   checkFrame(version, text | array, pending?: Map<id, action>) → { ok, type: 'call' | 'result' | 'error', id, action, payload, problems }
 *   call(id, action, payload) / result(id, payload) / error(id, code, text) → JSON text
 *   runSession(version, { meterReadings = 3, idTag }) → { transcript: [{ from, text, check }], ok, station, backend }
 */
import { msg } from './messages.js';
export const VERSIONS = ['1.6', '2.0.1'];
export const SOURCE_NOTE = 'Field tables written from the public OCPP 1.6 and OCPP 2.0.1 specifications. See the add-on\'s Limits for which tables were compared again with the published schemas.';

const S = (max) => ({ t: 'str', max }), I = { t: 'int' }, N = { t: 'num' }, T = { t: 'time' }, LOOSE = { t: 'str', loose: true };
const E = (...of) => ({ t: 'enum', of }), O = (f, open = false) => ({ t: 'obj', f, open }), A = (of, min = 1) => ({ t: 'arr', of, min });
const req = (spec) => [spec, true], opt = (spec) => [spec, false];
const EMPTY = O({});

// ---------------------------------------------------------------- OCPP 1.6 (specification § 6 "Messages", § 7 "Types")
const idTagInfo16 = O({ status: req(E('Accepted', 'Blocked', 'Expired', 'Invalid', 'ConcurrentTx')), expiryDate: opt(T), parentIdTag: opt(S(20)) });
const sampled16 = O({ value: req(S(null)), context: opt(LOOSE), format: opt(E('Raw', 'SignedData')), measurand: opt(LOOSE), phase: opt(LOOSE), location: opt(LOOSE), unit: opt(LOOSE) });
const meterValue16 = O({ timestamp: req(T), sampledValue: req(A(sampled16)) });
const STATUS16 = E('Accepted', 'Rejected');
const V16 = {
  BootNotification: { req: O({ chargePointVendor: req(S(20)), chargePointModel: req(S(20)), chargePointSerialNumber: opt(S(25)), chargeBoxSerialNumber: opt(S(25)), firmwareVersion: opt(S(50)), iccid: opt(S(20)), imsi: opt(S(20)), meterType: opt(S(25)), meterSerialNumber: opt(S(25)) }),
    conf: O({ status: req(E('Accepted', 'Pending', 'Rejected')), currentTime: req(T), interval: req(I) }) },
  Heartbeat: { req: EMPTY, conf: O({ currentTime: req(T) }) },
  Authorize: { req: O({ idTag: req(S(20)) }), conf: O({ idTagInfo: req(idTagInfo16) }) },
  StartTransaction: { req: O({ connectorId: req(I), idTag: req(S(20)), meterStart: req(I), reservationId: opt(I), timestamp: req(T) }), conf: O({ idTagInfo: req(idTagInfo16), transactionId: req(I) }) },
  StopTransaction: { req: O({ idTag: opt(S(20)), meterStop: req(I), timestamp: req(T), transactionId: req(I), reason: opt(E('EmergencyStop', 'EVDisconnected', 'HardReset', 'Local', 'Other', 'PowerLoss', 'Reboot', 'Remote', 'SoftReset', 'UnlockCommand', 'DeAuthorized')), transactionData: opt(A(meterValue16, 0)) }),
    conf: O({ idTagInfo: opt(idTagInfo16) }) },
  StatusNotification: { req: O({ connectorId: req(I), errorCode: req(E('ConnectorLockFailure', 'EVCommunicationError', 'GroundFailure', 'HighTemperature', 'InternalError', 'LocalListConflict', 'NoError', 'OtherError', 'OverCurrentFailure', 'PowerMeterFailure', 'PowerSwitchFailure', 'ReaderFailure', 'ResetFailure', 'UnderVoltage', 'OverVoltage', 'WeakSignal')),
    info: opt(S(50)), status: req(E('Available', 'Preparing', 'Charging', 'SuspendedEVSE', 'SuspendedEV', 'Finishing', 'Reserved', 'Unavailable', 'Faulted')), timestamp: opt(T), vendorId: opt(S(255)), vendorErrorCode: opt(S(50)) }), conf: EMPTY },
  MeterValues: { req: O({ connectorId: req(I), transactionId: opt(I), meterValue: req(A(meterValue16)) }), conf: EMPTY },
  RemoteStartTransaction: { req: O({ connectorId: opt(I), idTag: req(S(20)), chargingProfile: opt(O({}, true)) }), conf: O({ status: req(STATUS16) }) },
  RemoteStopTransaction: { req: O({ transactionId: req(I) }), conf: O({ status: req(STATUS16) }) },
  Reset: { req: O({ type: req(E('Hard', 'Soft')) }), conf: O({ status: req(STATUS16) }) },
};

// ---------------------------------------------------------------- OCPP 2.0.1 (Part 2 § 1 "Messages", § 2 "Datatypes"; Part 3 schemas). customData is allowed everywhere.
const idToken201 = O({ idToken: req(S(36)), type: req(E('Central', 'eMAID', 'ISO14443', 'ISO15693', 'KeyCode', 'Local', 'MacAddress', 'NoAuthorization')), additionalInfo: opt(A(O({ additionalIdToken: req(S(36)), type: req(S(50)) }, true))) }, true);
const idTokenInfo201 = O({ status: req(E('Accepted', 'Blocked', 'ConcurrentTx', 'Expired', 'Invalid', 'NoCredit', 'NotAllowedTypeEVSE', 'NotAtThisLocation', 'NotAtThisTime', 'Unknown')), cacheExpiryDateTime: opt(T), chargingPriority: opt(I), language1: opt(S(8)), language2: opt(S(8)), evseId: opt(A(I)), groupIdToken: opt(idToken201), personalMessage: opt(O({}, true)) }, true);
const sampled201 = O({ value: req(N), context: opt(LOOSE), measurand: opt(LOOSE), phase: opt(LOOSE), location: opt(LOOSE), signedMeterValue: opt(O({}, true)), unitOfMeasure: opt(O({ unit: opt(S(20)), multiplier: opt(I) }, true)) }, true);
const meterValue201 = O({ timestamp: req(T), sampledValue: req(A(sampled201)) }, true);
const evse201 = O({ id: req(I), connectorId: opt(I) }, true);
const V201 = {
  BootNotification: { req: O({ chargingStation: req(O({ model: req(S(20)), vendorName: req(S(50)), serialNumber: opt(S(25)), firmwareVersion: opt(S(50)), modem: opt(O({ iccid: opt(S(20)), imsi: opt(S(20)) }, true)) }, true)), reason: req(E('ApplicationReset', 'FirmwareUpdate', 'LocalReset', 'PowerUp', 'RemoteReset', 'ScheduledReset', 'Triggered', 'Unknown', 'Watchdog')) }, true),
    conf: O({ currentTime: req(T), interval: req(I), status: req(E('Accepted', 'Pending', 'Rejected')), statusInfo: opt(O({ reasonCode: req(S(20)), additionalInfo: opt(S(512)) }, true)) }, true) },
  Heartbeat: { req: O({}, true), conf: O({ currentTime: req(T) }, true) },
  Authorize: { req: O({ idToken: req(idToken201), certificate: opt(S(5500)), iso15118CertificateHashData: opt(A(O({}, true))) }, true), conf: O({ idTokenInfo: req(idTokenInfo201), certificateStatus: opt(LOOSE) }, true) },
  StatusNotification: { req: O({ timestamp: req(T), connectorStatus: req(E('Available', 'Occupied', 'Reserved', 'Unavailable', 'Faulted')), evseId: req(I), connectorId: req(I) }, true), conf: O({}, true) },
  TransactionEvent: { req: O({ eventType: req(E('Ended', 'Started', 'Updated')), timestamp: req(T),
    triggerReason: req(E('Authorized', 'CablePluggedIn', 'ChargingRateChanged', 'ChargingStateChanged', 'Deauthorized', 'EnergyLimitReached', 'EVCommunicationLost', 'EVConnectTimeout', 'MeterValueClock', 'MeterValuePeriodic', 'TimeLimitReached', 'Trigger', 'UnlockCommand', 'StopAuthorized', 'EVDeparted', 'EVDetected', 'RemoteStop', 'RemoteStart', 'AbnormalCondition', 'SignedDataReceived', 'ResetCommand')),
    seqNo: req(I), offline: opt({ t: 'bool' }), numberOfPhasesUsed: opt(I), cableMaxCurrent: opt(I), reservationId: opt(I),
    transactionInfo: req(O({ transactionId: req(S(36)), chargingState: opt(E('Charging', 'EVConnected', 'SuspendedEV', 'SuspendedEVSE', 'Idle')), timeSpentCharging: opt(I), stoppedReason: opt(LOOSE), remoteStartId: opt(I) }, true)),
    idToken: opt(idToken201), evse: opt(evse201), meterValue: opt(A(meterValue201)) }, true),
    conf: O({ totalCost: opt(N), chargingPriority: opt(I), idTokenInfo: opt(idTokenInfo201), updatedPersonalMessage: opt(O({}, true)) }, true) },
  MeterValues: { req: O({ evseId: req(I), meterValue: req(A(meterValue201)) }, true), conf: O({}, true) },
  RequestStartTransaction: { req: O({ evseId: opt(I), remoteStartId: req(I), idToken: req(idToken201), chargingProfile: opt(O({}, true)), groupIdToken: opt(idToken201) }, true), conf: O({ status: req(E('Accepted', 'Rejected')), transactionId: opt(S(36)), statusInfo: opt(O({}, true)) }, true) },
  RequestStopTransaction: { req: O({ transactionId: req(S(36)) }, true), conf: O({ status: req(E('Accepted', 'Rejected')), statusInfo: opt(O({}, true)) }, true) },
  Reset: { req: O({ type: req(E('Immediate', 'OnIdle')), evseId: opt(I) }, true), conf: O({ status: req(E('Accepted', 'Rejected', 'Scheduled')), statusInfo: opt(O({}, true)) }, true) },
};
const TABLES = { '1.6': V16, '2.0.1': V201 };
/** The error codes of the framing (OCPP-J 1.6 § 4.2.3 — the 1.6 list spells "Occurence" with one r; OCPP 2.0.1 Part 4 § 4.3). */
export const ERROR_CODES = {
  '1.6': ['NotImplemented', 'NotSupported', 'InternalError', 'ProtocolError', 'SecurityError', 'FormationViolation', 'PropertyConstraintViolation', 'OccurenceConstraintViolation', 'TypeConstraintViolation', 'GenericError'],
  '2.0.1': ['FormatViolation', 'GenericError', 'InternalError', 'MessageTypeNotSupported', 'NotImplemented', 'NotSupported', 'OccurrenceConstraintViolation', 'PropertyConstraintViolation', 'ProtocolError', 'RpcFrameworkError', 'SecurityError', 'TypeConstraintViolation'],
};
export const actions = (version) => Object.keys(TABLES[version] || {});

// RFC 3339 § 5.6 date-time
const RFC3339 = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T([01]\d|2[0-3]):[0-5]\d:([0-5]\d|60)(\.\d+)?(Z|[+-]([01]\d|2[0-3]):[0-5]\d)$/i;
function walk(spec, v, path, out) {
  const bad = (kind, why) => out.push({ path: path || '(payload)', kind, why });
  switch (spec.t) {
    case 'str': if (typeof v !== 'string') bad('type', msg('busanalysis.m.ocpp.must_be_text')); else if (spec.max && v.length > spec.max) bad('value', msg('busanalysis.m.ocpp.longer_than_characters', { max: spec.max })); break;
    case 'int': if (typeof v !== 'number' || !Number.isInteger(v)) bad('type', msg('busanalysis.m.ocpp.must_be_a_whole_number')); break;
    case 'num': if (typeof v !== 'number' || !Number.isFinite(v)) bad('type', msg('busanalysis.m.ocpp.must_be_a_number')); break;
    case 'bool': if (typeof v !== 'boolean') bad('type', msg('busanalysis.m.ocpp.must_be_true_or_false')); break;
    case 'time': if (typeof v !== 'string') bad('type', msg('busanalysis.m.ocpp.must_be_a_date_time')); else if (!RFC3339.test(v)) bad('value', msg('busanalysis.m.ocpp.not_a_date_time_rfc')); break;
    case 'enum': if (typeof v !== 'string') bad('type', msg('busanalysis.m.ocpp.must_be_text')); else if (!spec.of.includes(v)) bad('value', msg('busanalysis.m.ocpp.not_one_of_the_listed')); break;
    case 'arr': if (!Array.isArray(v)) bad('type', msg('busanalysis.m.ocpp.must_be_a_list')); else { if (v.length < spec.min) bad('missing', msg('busanalysis.m.ocpp.needs_at_least_entry', { min: spec.min })); v.forEach((x, i) => walk(spec.of, x, path + '[' + i + ']', out)); } break;
    case 'obj':
      if (v === null || typeof v !== 'object' || Array.isArray(v)) { bad('type', msg('busanalysis.m.ocpp.must_be_an_object')); break; }
      for (const [k, [s, need]] of Object.entries(spec.f)) { const p = path ? path + '.' + k : k; if (v[k] === undefined) { if (need) out.push({ path: p, kind: 'missing', why: msg('busanalysis.m.ocpp.required_field_is_missing') }); } else walk(s, v[k], p, out); }
      for (const k of Object.keys(v)) if (!spec.f[k] && !(spec.open && k === 'customData') && !(spec.open && !Object.keys(spec.f).length)) out.push({ path: path ? path + '.' + k : k, kind: 'unknown', why: msg('busanalysis.m.ocpp.a_field_the_message_does') });
      break;
    default: break;
  }
}
/** → [{ path, kind: 'missing' | 'type' | 'value' | 'unknown', why }] ; [] = the payload passes. An action without a table → kind 'action'. */
export function checkPayload(version, action, side, payload) {
  const t = TABLES[version] && TABLES[version][action];
  if (!t) return [{ path: '', kind: 'action', why: msg('busanalysis.m.ocpp.no_table_for_this_message') }];
  const out = []; walk(t[side], payload, '', out); return out;
}
export function checkFrame(version, input, pending = null) {
  let a = input;
  const problems = [], res = { ok: false, type: null, id: null, action: null, payload: null, problems };
  if (typeof input === 'string') { try { a = JSON.parse(input); } catch { problems.push({ path: '', kind: 'frame', why: msg('busanalysis.m.ocpp.not_json') }); return res; } }
  if (!Array.isArray(a)) { problems.push({ path: '', kind: 'frame', why: msg('busanalysis.m.ocpp.the_frame_must_be_a') }); return res; }
  const type = { 2: 'call', 3: 'result', 4: 'error' }[a[0]];
  if (!type) { problems.push({ path: '[0]', kind: 'frame', why: msg('busanalysis.m.ocpp.the_message_type_must_be') }); return res; }
  res.type = type; res.id = a[1];
  if (typeof a[1] !== 'string' || !a[1].length || a[1].length > 36) problems.push({ path: '[1]', kind: 'frame', why: msg('busanalysis.m.ocpp.the_unique_id_must_be') });
  if (type === 'call') {
    if (a.length !== 4) problems.push({ path: '', kind: 'frame', why: msg('busanalysis.m.ocpp.a_call_has_4_parts') });
    res.action = a[2]; res.payload = a[3];
    if (typeof a[2] !== 'string') problems.push({ path: '[2]', kind: 'frame', why: msg('busanalysis.m.ocpp.the_action_must_be_text') }); else problems.push(...checkPayload(version, a[2], 'req', a[3]));
    if (pending && typeof a[1] === 'string' && typeof a[2] === 'string') pending.set(a[1], a[2]);
  } else if (type === 'result') {
    if (a.length !== 3) problems.push({ path: '', kind: 'frame', why: msg('busanalysis.m.ocpp.a_result_has_3_parts') });
    res.payload = a[2]; res.action = pending ? pending.get(a[1]) || null : null;
    if (pending && !res.action) problems.push({ path: '[1]', kind: 'frame', why: msg('busanalysis.m.ocpp.a_result_for_a_call') });
    if (res.action) { problems.push(...checkPayload(version, res.action, 'conf', a[2])); pending.delete(a[1]); }
  } else {
    if (a.length !== 5) problems.push({ path: '', kind: 'frame', why: msg('busanalysis.m.ocpp.an_error_has_5_parts') });
    res.action = pending ? pending.get(a[1]) || null : null; res.code = a[2]; res.text = a[3];
    if (!ERROR_CODES[version].includes(a[2])) problems.push({ path: '[2]', kind: 'value', why: msg('busanalysis.m.ocpp.not_an_error_code_of') });
    if (typeof a[3] !== 'string') problems.push({ path: '[3]', kind: 'type', why: msg('busanalysis.m.ocpp.the_description_must_be_text') });
    if (a[4] === null || typeof a[4] !== 'object' || Array.isArray(a[4])) problems.push({ path: '[4]', kind: 'type', why: msg('busanalysis.m.ocpp.the_details_must_be_an') });
    if (pending) pending.delete(a[1]);
  }
  res.ok = problems.length === 0;
  return res;
}
export const call = (id, action, payload) => JSON.stringify([2, String(id), action, payload]);
export const result = (id, payload) => JSON.stringify([3, String(id), payload]);
export const error = (id, code, text, details = {}) => JSON.stringify([4, String(id), code, text, details]);

// ---------------------------------------------------------------- the two simulated sides
const clockFrom = (startMs) => { let t = startMs; return { now: () => new Date(t).toISOString().replace(/\.\d+Z$/, 'Z'), tick: (s) => { t += s * 1000; } }; };
const kindToCode = (version, kind) => (kind === 'missing' ? (version === '1.6' ? 'OccurenceConstraintViolation' : 'OccurrenceConstraintViolation') : kind === 'type' ? 'TypeConstraintViolation' : kind === 'value' ? 'PropertyConstraintViolation' : kind === 'action' ? 'NotImplemented' : version === '1.6' ? 'FormationViolation' : 'FormatViolation');

/** The back end: answers the station's calls, and stops the session by remote after `stopAfter` meter readings. */
export function createBackend(version, { clock, knownTags = ['CC-TAG-1'], stopAfter = 3 } = {}) {
  const v16 = version === '1.6';
  let txn = 0, readings = 0, n = 0;
  const sent = new Map();
  const tagInfo = (tag) => ({ status: knownTags.includes(tag) ? 'Accepted' : 'Invalid' });
  return {
    receive(text) {
      const a = JSON.parse(text), out = [];
      if (a[0] !== 2) { sent.delete(a[1]); return out; }
      const [, id, action, p] = a, bad = checkPayload(version, action, 'req', p);
      if (bad.length) return [error(id, kindToCode(version, bad[0].kind), bad[0].path + ': ' + bad[0].why)];
      switch (action) {
        case 'BootNotification': out.push(result(id, { currentTime: clock.now(), interval: 300, status: 'Accepted' })); break;
        case 'Heartbeat': out.push(result(id, { currentTime: clock.now() })); break;
        case 'Authorize': out.push(result(id, v16 ? { idTagInfo: tagInfo(p.idTag) } : { idTokenInfo: tagInfo(p.idToken.idToken) })); break;
        case 'StartTransaction': txn++; out.push(result(id, { idTagInfo: tagInfo(p.idTag), transactionId: txn })); break;
        case 'StopTransaction': out.push(result(id, {})); break;
        case 'StatusNotification': out.push(result(id, {})); break;
        case 'MeterValues': case 'TransactionEvent': {
          out.push(result(id, {}));
          const reading = action === 'MeterValues' || p.eventType === 'Updated';
          if (reading && ++readings === stopAfter) { const cid = 'b' + (++n); const req = v16 ? call(cid, 'RemoteStopTransaction', { transactionId: p.transactionId }) : call(cid, 'RequestStopTransaction', { transactionId: p.transactionInfo.transactionId }); sent.set(cid, 1); out.push(req); }
          break;
        }
        default: out.push(error(id, 'NotImplemented', msg('busanalysis.m.ocpp.the_simulated_back_end_does', { action })));
      }
      return out;
    },
  };
}
/** The station: boots, reports, authorises a tag, charges, sends meter readings, and stops when the back end says so. */
export function createStation(version, { clock, idTag = 'CC-TAG-1', powerW = 7400, intervalS = 60 } = {}) {
  const v16 = version === '1.6', waiting = new Map();
  let n = 0, step = 0, txnId = null, energyWh = 0, seq = 0, stopping = false;
  const send = (action, payload) => { const id = 's' + (++n); waiting.set(id, action); return call(id, action, payload); };
  const status = (s16, s201) => send('StatusNotification', v16 ? { connectorId: 1, errorCode: 'NoError', status: s16, timestamp: clock.now() } : { timestamp: clock.now(), connectorStatus: s201, evseId: 1, connectorId: 1 });
  const token = { idToken: idTag, type: 'ISO14443' };
  const reading = () => { clock.tick(intervalS); energyWh += Math.round((powerW * intervalS) / 3600); return { timestamp: clock.now(), sampledValue: [v16 ? { value: String(energyWh), measurand: 'Energy.Active.Import.Register', unit: 'Wh' } : { value: energyWh, measurand: 'Energy.Active.Import.Register', unitOfMeasure: { unit: 'Wh' } }] }; };
  const meter = () => (v16 ? send('MeterValues', { connectorId: 1, transactionId: txnId, meterValue: [reading()] }) : send('TransactionEvent', { eventType: 'Updated', timestamp: clock.now(), triggerReason: 'MeterValuePeriodic', seqNo: ++seq, transactionInfo: { transactionId: txnId, chargingState: 'Charging' }, evse: { id: 1, connectorId: 1 }, meterValue: [reading()] }));
  const stop = () => (v16 ? send('StopTransaction', { idTag, meterStop: energyWh, timestamp: clock.now(), transactionId: txnId, reason: 'Remote' }) : send('TransactionEvent', { eventType: 'Ended', timestamp: clock.now(), triggerReason: 'RemoteStop', seqNo: ++seq, transactionInfo: { transactionId: txnId, chargingState: 'Idle', stoppedReason: 'Remote' }, evse: { id: 1, connectorId: 1 } }));
  // what to send after the answer to step k arrived
  const script = [
    () => status('Available', 'Available'),
    () => send('Heartbeat', {}),
    () => send('Authorize', v16 ? { idTag } : { idToken: token }),
    (p) => { const ok = (v16 ? p.idTagInfo : p.idTokenInfo).status === 'Accepted'; if (!ok) return null; return v16 ? status('Preparing', 'Occupied') : status('Preparing', 'Occupied'); },
    () => { if (v16) return send('StartTransaction', { connectorId: 1, idTag, meterStart: 0, timestamp: clock.now() }); txnId = 'cc-tx-0001'; return send('TransactionEvent', { eventType: 'Started', timestamp: clock.now(), triggerReason: 'Authorized', seqNo: seq, transactionInfo: { transactionId: txnId, chargingState: 'Charging' }, idToken: token, evse: { id: 1, connectorId: 1 } }); },
    (p) => { if (v16) txnId = p.transactionId; return v16 ? status('Charging', 'Occupied') : meter(); },
  ];
  return {
    get energyWh() { return energyWh; }, get transactionId() { return txnId; },
    start() { return [send('BootNotification', v16 ? { chargePointVendor: 'CadCraft', chargePointModel: 'Simulated 1' } : { chargingStation: { model: 'Simulated 1', vendorName: 'CadCraft' }, reason: 'PowerUp' })]; },
    receive(text) {
      const a = JSON.parse(text);
      if (a[0] === 2) {
        const [, id, action, p] = a, bad = checkPayload(version, action, 'req', p);
        if (bad.length) return [error(id, kindToCode(version, bad[0].kind), bad[0].path + ': ' + bad[0].why)];
        if (action === 'RemoteStopTransaction' || action === 'RequestStopTransaction') { const mine = p.transactionId === txnId; if (mine) stopping = true; return [result(id, { status: mine ? 'Accepted' : 'Rejected' })]; }
        return [error(id, 'NotImplemented', msg('busanalysis.m.ocpp.the_simulated_station_does_not', { action }))];
      }
      const action = waiting.get(a[1]); waiting.delete(a[1]);
      if (a[0] === 4 || !action) return [];
      if (step < script.length) { const next = script[step++](a[2]); return next ? [next] : []; }
      if (stopping === true) { stopping = 'sent'; return [stop()]; }
      if (stopping === 'sent') { stopping = 'done'; return [status('Finishing', 'Available')]; }
      if (stopping === 'done') { stopping = 'over'; return v16 ? [status('Available', 'Available')] : []; }
      if (stopping === 'over') return [];
      return [meter()];
    },
  };
}
/** Run the two sides against each other until neither has anything to say. Every frame is checked on the way. */
export function runSession(version, { meterReadings = 3, idTag = 'CC-TAG-1', knownTags = ['CC-TAG-1'], startMs = Date.UTC(2026, 0, 1), maxFrames = 200 } = {}) {
  if (!TABLES[version]) throw new Error(msg('busanalysis.m.ocpp.unknown_version', { version }));
  const clock = clockFrom(startMs), station = createStation(version, { clock, idTag }), backend = createBackend(version, { clock, knownTags, stopAfter: meterReadings });
  const transcript = [], pending = new Map(), queue = station.start().map((text) => ({ from: 'station', text }));
  while (queue.length && transcript.length < maxFrames) {
    // a result is delivered before a new call from the same side, so answers stay in order
    const m = queue.shift(), check = checkFrame(version, m.text, pending);
    transcript.push({ from: m.from, text: m.text, check });
    clock.tick(1);
    const replies = (m.from === 'station' ? backend : station).receive(m.text);
    for (const text of replies) queue.push({ from: m.from === 'station' ? 'backend' : 'station', text });
  }
  return { transcript, ok: transcript.every((x) => x.check.ok), station, backend, finished: queue.length === 0 };
}
