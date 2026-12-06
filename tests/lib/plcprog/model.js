/* SPDX-License-Identifier: Apache-2.0 */
/**
 * model.js — the PLC programming add-on's project (0.12 EC.18): program units as text in three languages, tasks, axes, an operator screen,
 * the building automation plan and the edge messages, in one plain JSON object ('cadcraft-plc-project' 1) that saves and opens as a file.
 *
 *   compile(model)          → {project (a lib/plc project with FBD and ladder bodies and the motion blocks), world, problems}
 *   start(model)            → {controller, world, project, problems}   ready to step
 *   fromPlcopen(project)    → model   (a PLCopen XML file read by lib/plc readPlcopenAll, as editable text)
 *   toPlcopen(model)        → XML text
 *   checkScreen / readScreen / press     the operator screen bound to tags
 * Function block instances a ladder rung or a diagram calls are declared for you when the declarations do not have them.
 * DOM-free.
 */
import { parseST, parseBody, problem, analyze, Controller, MotionWorld, motionNatives, fbdFromText, fbdToText, fbdInstances, readPlcopenAll, writePlcopenAll, varsText, stmtsText, STD_FB } from '../plc/index.js';
import { kindOf } from '../plc/std.js';
import { ladFromText, ladToText, ladInstances } from './ladtext.js';
import { msg as say } from './messages.js';

export const FORMAT = 'cadcraft-plc-project';
export const LANGS = ['ST', 'LD', 'FBD'];
export const UNIT_TYPES = ['program', 'functionBlock', 'function'];
const KW = { program: 'PROGRAM', functionBlock: 'FUNCTION_BLOCK', function: 'FUNCTION' };
export const ELEMENT_KINDS = ['lamp', 'button', 'switch', 'value', 'input', 'bar'];

export function emptyModel(name = 'Project') { return { format: FORMAT, version: 1, name, globals: '', units: [], tasks: [], axes: [], screen: { elements: [] }, ba: { gaStyle: '3', groups: [], lines: [], devices: [], objects: [] }, messages: [] }; }

/** A small plant that uses every part: a conveyor start/stop latch in ladder, a filling timer as a block diagram, an axis in structured text. */
export function sampleModel() {
  const w = (k) => say('plcprog.m.sample.' + k);   // the example's names people read; the English is in messages.js
  const hall = w('hall'), hallLighting = w('hall_lighting'), hallTemp = w('hall_temperature'), hallLights = w('hall_lights'), roomController = w('room_controller'), lightingGateway = w('lighting_gateway');
  const m = emptyModel(w('project'));
  m.globals = 'VAR_GLOBAL\n  Count : INT;\n  Speed : REAL := 0.5;\nEND_VAR';
  m.units = [
    // i18n-ignore: PLC source text (declarations and bodies) of the example programs
    { name: 'Conveyor', type: 'program', lang: 'LD', ret: '', decl: 'VAR\n  Start AT %IX0.0 : BOOL;\n  Stop AT %IX0.1 : BOOL;\n  Bottle AT %IX0.2 : BOOL;\n  Motor AT %QX0.0 : BOOL;\n  Full : BOOL;\nEND_VAR',
      body: '// Start and stop with a seal-in contact\nMotor := (Start OR Motor) AND NOT Stop AND NOT Full\n// Six bottles make a full case\nFull := P(Bottle) AND CTU(Cases, PV := 6, R := Stop)' },
    // i18n-ignore: PLC source text of the example program
    { name: 'Filler', type: 'program', lang: 'FBD', ret: '', decl: 'VAR\n  Bottle AT %IX0.2 : BOOL;\n  Valve AT %QX0.1 : BOOL;\n  Level : REAL;\n  High : BOOL;\nEND_VAR',
      body: 'Fill : TP(IN := Bottle, PT := T#400ms)\nEdge : R_TRIG(CLK := Bottle)\nValve := Fill.Q\nHigh := GT(Level, 80.0)\nCount := ADD(Count, SEL(Edge.Q, 0, 1))' },
    { name: 'Lift', type: 'program', lang: 'ST', ret: '', decl: 'VAR\n  Go : BOOL;\n  Target : LREAL := 250.0;\n  Height : LREAL;\n  Power : MC_Power;\n  Home : MC_Home;\n  Move : MC_MoveAbsolute;\n  Pos : MC_ReadActualPosition;\n  Step : INT;\nEND_VAR',
      body: 'Power(Axis := 1, Enable := TRUE);\nHome(Axis := 1, Execute := Power.Status AND (Step = 0), Position := 0.0);\nIF Home.Done THEN Step := 1; END_IF;\nMove(Axis := 1, Execute := Go AND (Step = 1), Position := Target, Velocity := 100.0, Acceleration := 200.0, Deceleration := 200.0);\nPos(Axis := 1, Enable := TRUE);\nHeight := Pos.Position;' },
  ];
  m.tasks = [{ name: 'Fast', interval: 10, priority: 0, program: 'Conveyor' }, { name: 'Process', interval: 20, priority: 1, program: 'Filler' }, { name: 'Motion', interval: 10, priority: 2, program: 'Lift' }];
  m.axes = [{ name: 'Lift', vmax: 150, softMin: -5, softMax: 400, homeAt: -20, homeVelocity: 40, start: 30 }];
  m.screen.elements = [
    { kind: 'button', label: w('screen_start'), tag: 'Conveyor.Start' }, { kind: 'button', label: w('screen_stop'), tag: 'Conveyor.Stop' }, { kind: 'switch', label: w('screen_bottle'), tag: 'Conveyor.Bottle' },
    { kind: 'lamp', label: w('screen_motor'), tag: 'Conveyor.Motor' }, { kind: 'lamp', label: w('screen_valve'), tag: 'Filler.Valve' }, { kind: 'value', label: w('screen_filled'), tag: 'Count', unit: '' },
    { kind: 'switch', label: w('screen_raise'), tag: 'Lift.Go' }, { kind: 'input', label: w('screen_target'), tag: 'Lift.Target', unit: 'mm' }, { kind: 'bar', label: w('screen_height'), tag: 'Lift.Height', min: 0, max: 400, unit: 'mm' },
  ];
  m.ba = { gaStyle: '3',
    groups: [{ address: '1/0/1', name: w('group_switch'), dpt: '1.001' }, { address: '1/0/2', name: w('group_dim'), dpt: '5.001' }, { address: '1/1/1', name: hallTemp, dpt: '9.001' }],
    lines: [{ name: hall, kind: 'knx', area: 1, line: 1, segments: 1, psu_mA: 320, cable_m: 180, psuDevice_m: 60, deviceDevice_m: 120, mm2: '' }, { name: hallLighting, kind: 'dali', area: '', line: '', segments: '', psu_mA: 200, cable_m: 120, psuDevice_m: '', deviceDevice_m: '', mm2: 1.5 }],
    devices: [{ line: hall, name: w('device_button'), address: '1.1.1', role: '', mA: '', links: '1/0/1:1.001, 1/0/2:5.001' }, { line: hall, name: lightingGateway, address: '1.1.2', role: '', mA: 12, links: '1/0/1:1.001, 1/0/2:5.001' }, { line: hall, name: w('device_sensor'), address: '1.1.3', role: '', mA: '', links: '1/1/1:9.001' }, { line: hall, name: roomController, address: '1.1.4', role: '', mA: '', links: '1/1/1:9.001' },
      { line: hallLighting, name: w('device_driver1'), address: 0, role: 'gear', mA: '', links: '0' }, { line: hallLighting, name: w('device_driver2'), address: 1, role: 'gear', mA: '', links: '0' }, { line: hallLighting, name: w('device_presence'), address: 0, role: 'input', mA: '', links: '' }],
    objects: [{ device: roomController, type: 'AI', instance: 1, name: hallTemp }, { device: roomController, type: 'AV', instance: 1, name: w('object_setpoint') }, { device: lightingGateway, type: 'BO', instance: 1, name: hallLights }] };
  m.messages = [{ topic: 'plant/filling/line1/state', qos: 1, retain: true, every_ms: 1000, fields: 'motor=Conveyor.Motor, valve=Filler.Valve, bottles=Count' }, { topic: 'plant/filling/line1/lift', qos: 0, retain: false, every_ms: 200, fields: 'height=Lift.Height [mm], target=Lift.Target [mm]' }];
  return m;
}

/** → {project, world, problems}. Problems carry `unit` (the unit's name) when they belong to one. */
export function compile(model) {
  const problems = [], pous = new Map(), world = new MotionWorld((model.axes || []).map((a) => ({ name: a.name, vmax: num(a.vmax, Infinity), softMin: num(a.softMin, -Infinity), softMax: num(a.softMax, Infinity), homeAt: num(a.homeAt, 0), homeVelocity: num(a.homeVelocity, 10), start: num(a.start, 0) })));
  const natives = motionNatives(world);
  const g = parseST(String(model.globals || ''));
  for (const q of g.problems) problems.push({ ...q, message: say('plcprog.m.model.global_variables', { message: q.message }), unit: '' });
  if (g.pous.length) problems.push({ ...problem('globals', 'error', say('plcprog.m.model.global_variables_only_var_global')), unit: '' });
  for (const u of model.units || []) {
    const kw = KW[u.type] || 'PROGRAM', name = String(u.name || '').trim();
    if (!/^[A-Za-z_]\w*$/.test(name)) { problems.push({ ...problem('unit-name', 'error', say('plcprog.m.model.a_unit_needs_a_name', { name })), unit: name }); continue; }
    if (pous.has(name.toUpperCase())) { problems.push({ ...problem('dup-pou', 'error', say('plcprog.m.model.two_units_are_named', { name })), unit: name }); continue; }
    const head = kw + ' ' + name + (u.type === 'function' ? ' : ' + (u.ret || 'INT') : '') + '\n' + (u.decl || '') + '\n';
    const src = head + (u.lang === 'ST' ? (u.body || '') : '') + '\nEND_' + kw, r = parseST(src), off = head.split('\n').length - 1;
    for (const q of r.problems) problems.push({ ...q, message: name + ': ' + q.message, unit: name, ...(q.line ? { where: q.line > off ? 'body' : 'decl', line: q.line > off ? q.line - off : q.line - 1 } : {}) });
    const pou = r.pous[0]; if (!pou) continue;
    pou.bodyOffset = off;
    if (u.lang === 'LD' || u.lang === 'FBD') {
      const x = u.lang === 'LD' ? ladFromText(u.body || '') : fbdFromText(u.body || '');
      for (const q of x.problems) problems.push({ ...problem(u.lang === 'LD' ? 'ladder-text' : 'fbd-text', 'error', name + ': ' + (u.lang === 'FBD' ? 'line ' + q.line + ': ' : '') + q.message), unit: name, where: 'body', line: q.line });
      pou.body = x.body;
      for (const i of u.lang === 'LD' ? ladInstances(x.body) : fbdInstances(x.body)) if (!pou.vars.some((v) => v.key === i.name.toUpperCase())) pou.vars.push({ name: i.name, key: i.name.toUpperCase(), type: i.type, kind: 'local', retain: false, constant: false, addr: null, init: null, line: 0, auto: true });
    }
    pous.set(name.toUpperCase(), pou);
  }
  const project = { name: model.name || 'Project', pous, globals: g.globals, problems: [], natives, tasks: (model.tasks || []).filter((t) => t.program).map((t) => ({ name: t.name || t.program, interval: num(t.interval, 10), priority: num(t.priority, 0), program: t.program })) };
  for (const q of analyze(project)) {
    const unit = q.pou || '', pou = unit && pous.get(unit.toUpperCase()), u = (model.units || []).find((x) => x.name === unit);
    const st = pou && q.line && u && u.lang === 'ST', where = st ? (q.line > pou.bodyOffset ? 'body' : 'decl') : null, line = st ? (where === 'body' ? q.line - pou.bodyOffset : q.line - 1) : q.line;
    problems.push({ ...q, unit, message: st ? q.message.replace(/ line \d+:/, (where === 'body' ? ' line ' : ' declarations line ') + line + ':') : u && u.lang !== 'ST' ? q.message.replace(/ line \d+:/, ':') : q.message, ...(st ? { where, line } : {}) }); // i18n-ignore: rewrites the 'line N:' text of the compiler's own message
  }
  for (const t of project.tasks) if (!pous.has(String(t.program).toUpperCase()) || pous.get(String(t.program).toUpperCase()).type !== 'program') problems.push({ ...problem('task-program', 'error', say('plcprog.m.model.task_names_the_program_which', { name: t.name, program: t.program })), unit: '' });
  return { project, world, problems };
}
const num = (v, d) => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? d : Number(v));

export function start(model) {
  const c = compile(model);
  const controller = new Controller(c.project, { world: c.world, cycleMs: 10 });
  return { ...c, controller };
}

export function toPlcopen(model, opts = {}) {
  const c = compile(model);
  return writePlcopenAll(c.project, { ifaceOf: (t) => c.project.natives[t] || null, productName: 'CadCraft', ...opts });
}
export function fromPlcopen(text) {
  const p = readPlcopenAll(text), m = emptyModel(p.name || 'Project');
  if (p.globals.length) m.globals = varsText(p.globals.map((g) => ({ ...g, kind: 'global' })));
  for (const pou of p.pous.values()) m.units.push({ name: pou.name, type: pou.type, ret: pou.ret || '', lang: pou.body.kind === 'LD' ? 'LD' : pou.body.kind === 'FBD' ? 'FBD' : 'ST', decl: varsText(pou.vars),
    body: pou.body.kind === 'LD' ? ladToText(pou.body) : pou.body.kind === 'FBD' ? fbdToText(pou.body) : stmtsText(pou.body.stmts || []) });
  m.tasks = p.tasks.map((t) => ({ name: t.name, interval: t.interval, priority: t.priority, program: t.program }));
  return { model: m, problems: p.problems };
}

// ---- the operator screen ------------------------------------------------------------------------------------------------------------
const WANT = { lamp: ['bool'], button: ['bool'], switch: ['bool'], value: ['bool', 'int', 'real', 'time', 'str'], input: ['int', 'real', 'time'], bar: ['int', 'real', 'time'] };
/** → findings [{code, severity, vars}] for elements bound to tags that do not exist or have the wrong kind of value. */
export function checkScreen(screen, tags) {
  const f = [], known = new Map(tags.map((t) => [t.path.toUpperCase(), t]));
  (screen.elements || []).forEach((e, i) => {
    const at = { n: i + 1, label: e.label || '', tag: e.tag || '' };
    if (!ELEMENT_KINDS.includes(e.kind)) { f.push({ code: 'screen.kind', severity: 'error', vars: at }); return; }
    if (!e.tag) { f.push({ code: 'screen.notag', severity: 'error', vars: at }); return; }
    const t = known.get(String(e.tag).toUpperCase());
    if (!t) { f.push({ code: 'screen.tag', severity: 'error', vars: at }); return; }
    if (!WANT[e.kind].includes(kindOf(t.type))) f.push({ code: 'screen.type', severity: 'error', vars: { ...at, type: t.type } });
    if (e.kind === 'bar' && !(Number(e.max) > Number(e.min || 0))) f.push({ code: 'screen.range', severity: 'error', vars: at });
    if ((e.kind === 'button' || e.kind === 'switch' || e.kind === 'input') && t.address && /^%Q/.test(t.address)) f.push({ code: 'screen.output', severity: 'warning', vars: at });
  });
  return f;
}
/** The live values: [{...element, value, fraction (bars)}] */
export function readScreen(screen, controller) {
  return (screen.elements || []).map((e) => { const value = controller.read(e.tag); const o = { ...e, value }; if (e.kind === 'bar') { const lo = Number(e.min) || 0, hi = Number(e.max); o.fraction = hi > lo && typeof value === 'number' ? Math.min(1, Math.max(0, (value - lo) / (hi - lo))) : 0; } return o; });
}
/**
 * An operator action. A tag at an input address is held by a force on that address (the process image would overwrite a plain write on the next scan);
 * any other tag is written once.  button: down / up · switch: toggles · input: sets the number
 */
export function press(screen, index, controller, action, value) {
  const e = (screen.elements || [])[index]; if (!e) return false;
  const tag = controller.tags().find((t) => t.path.toUpperCase() === String(e.tag).toUpperCase()), held = !!(tag && tag.address && /^%I/.test(tag.address));
  const set = (v) => (held ? controller.force(tag.address, v) : controller.write(e.tag, v));   // the address, so every program that reads that input sees it
  if (e.kind === 'button') return set(action === 'down');
  if (e.kind === 'switch') return set(!controller.read(e.tag));
  if (e.kind === 'input') return Number.isFinite(Number(value)) ? set(Number(value)) : false;
  return false;
}
void parseBody; void STD_FB;
