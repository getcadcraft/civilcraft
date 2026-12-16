/* SPDX-License-Identifier: Apache-2.0 */
/**
 * place-agents-test.mjs — suggestion #1981 (0.12): the placing tools of place-agents.js, DOM-free. Run by
 *   node bin/test-bimcraft.mjs --placeagents
 *
 * Two copies of one new building with the same four walls. On copy A each tool runs through host.js's dispatcher (agents.js
 * modelTools, as a connected assistant or the headless core reaches it); on copy B the op the person's own tool commits, with the
 * arguments that tool would give. After every step: the two models hold the same count of every IFC class; the call made exactly
 * ONE undo step labelled "Assistant: …"; Undo gives back the model from before; Redo gives it again. Then the read tools
 * (building_elements_list, rooms_list, equipment_kinds), room_set, refusals that change nothing, and the headless core's list
 * (tools/cli/headless/tools.mjs) offering every new tool with `doc`.
 */
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export async function placeAgentsMode({ APP, ROOT, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail ? ' (' + String(detail).slice(0, 400) + ')' : '')); };
  const imp = (f) => import(path.join(APP, f));
  const { IfcEditor } = await imp('ifc-edit.js');
  const OPS = await imp('model-ops.js');
  const N = await imp('new-model.js');
  const AG = await imp('agents.js');
  const { createDispatcher } = await imp('host.js');
  const { ModelWriter } = await imp('model-write.js');
  const { apply4 } = await imp('ifc-util.js');
  const COL = await imp('model-columns.js'), ST = await imp('res-stair.js'), RF = await imp('res-roof.js'), RP = await imp('res-roofplane.js');
  const FD = await imp('res-foundation.js'), CW = await imp('model-curtain.js'), RM = await imp('model-ramps.js'), RL = await imp('res-railing.js');
  const BM = await imp('model-beams.js'), FT = await imp('model-footings.js');
  const MEP = await imp('mep-model.js'), EQ = await imp('mep/equipment.js'), SO = await imp('spaces-ops.js'), MS = await imp('model-slabs.js'), MR = await imp('model-rooms.js');

  const text0 = N.newBuilding({ name: 'Place', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'place.ifc', now: new Date('2026-11-24T12:00:00Z') });
  const open = async () => { const eng = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => eng.load(b))(new TextEncoder().encode(text0)); return new IfcEditor(WebIFC, eng); };
  const A = await open(), B = await open();
  const w = (ed) => new ModelWriter(WebIFC, ed.api, ed.mid);
  const d = createDispatcher({ server: { name: 'bimcraft', title: 'BimCraft', version: 'test' }, allowed: () => ['read', 'edit'] });
  for (const def of AG.modelTools({ ed: () => A, apply: async (label, op) => A.modelChange(op, { label: 'Assistant: ' + label }) })) d.tool(def);
  const call = async (name, a = {}) => { const r = await d.call(name, a); if (r.isError) throw new Error(name + ': ' + (r.content?.[0]?.text || 'error')); return r.structuredContent; };
  const callErr = async (name, a = {}) => { const r = await d.call(name, a); return r.isError ? (r.content?.[0]?.text || 'error') : ''; };
  const L = (ed) => OPS.snapshotModel(ed).levels;
  const hist = (ed) => { const txt = new TextDecoder().decode(ed.save()), h = {}; for (const m of txt.slice(txt.indexOf('DATA;')).matchAll(/^#\d+\s*=\s*(IFC[A-Z0-9]+)\(/gm)) h[m[1]] = (h[m[1]] || 0) + 1; return h; };
  const diffH = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]).map((k) => k + ' ' + (a[k] || 0) + '/' + (b[k] || 0)).join(', ');

  // the same four walls (10 x 8 m) on both copies, and a partition so there are two rooms
  const P = [[0, 0], [10000, 0], [10000, 8000], [0, 8000]];
  await call('walls_add', { points: P, closed: true, type: 'ext-2x6' });
  await call('walls_add', { points: [[6000, 0], [6000, 8000]], type: 'int-2x4' });
  B.modelChange(OPS.drawWalls({ storey: L(B)[0].guid, segs: P.map((p, i) => ({ a: p, b: P[(i + 1) % 4] })), typeKey: 'ext-2x6', topLevel: L(B)[1].guid }));
  B.modelChange(OPS.drawWalls({ storey: L(B)[0].guid, segs: [{ a: [6000, 0], b: [6000, 8000] }], typeKey: 'int-2x4', topLevel: L(B)[1].guid }));
  ok(diffH(hist(A), hist(B)) === '', 'both copies start with the same walls');

  const g0 = (ed) => L(ed)[0].guid, g1 = (ed) => L(ed)[1].guid, IN = 25.4;
  const seedOf = (ed) => MR.labelPoint(OPS.loopsOf(ed, L(ed)[0].id).outlines[0].poly);
  const steps = [
    { what: 'columns_add = Build › Column\'s placeColumns', tool: () => call('columns_add', { points: [[2000, 2000], [4000, 2000]], shape: 'rect', width: 300, depth: 300 }),
      user: (ed) => COL.placeColumns({ storey: g0(ed), points: [[2000, 2000], [4000, 2000]], shape: 'rect', width: 300, depth: 300, angle: 0, topLevel: g1(ed), topOffset: 0 }), check: (r) => r.columns.length === 2 },
    { what: 'columns_add (a steel section) = Build › Column\'s placeColumns', tool: () => call('columns_add', { points: [[8000, 2000]], shape: 'steel', section: 'W10X49' }),
      user: (ed) => COL.placeColumns({ storey: g0(ed), points: [[8000, 2000]], shape: 'steel', width: COL.COLUMN_DEFAULTS.width, depth: COL.COLUMN_DEFAULTS.depth, angle: 0, topLevel: g1(ed), topOffset: 0, section: 'W10X49', material: 'steel', baseOffset: 0 }), check: (r) => r.columns.length === 1 },
    { what: 'beams_add (concrete) = Structure › Beam\'s placeBeams', tool: () => call('beams_add', { segments: [{ a: [2000, 2000], b: [4000, 2000] }], width: 300, depth: 500 }),
      user: (ed) => BM.placeBeams({ storey: g0(ed), segs: [{ a: [2000, 2000], b: [4000, 2000] }], shape: 'rect', material: 'concrete', section: '', width: 300, depth: 500, topLevel: g1(ed), topOffset: 0 }), check: (r) => r.beams.length === 1 },
    { what: 'beams_add (steel) = Structure › Beam\'s placeBeams', tool: () => call('beams_add', { segments: [{ a: [4000, 2000], b: [8000, 2000] }], material: 'steel', section: 'W12X26' }),
      user: (ed) => BM.placeBeams({ storey: g0(ed), segs: [{ a: [4000, 2000], b: [8000, 2000] }], shape: 'steel', material: 'steel', section: 'W12X26', width: BM.BEAM_DEFAULTS.width, depth: BM.BEAM_DEFAULTS.depth, topLevel: g1(ed), topOffset: 0 }), check: (r) => r.beams.length === 1 },
    { what: 'footings_add (a pile cap with 4 piles) = Structure › Footing\'s placeFootings', tool: () => call('footings_add', { points: [[2000, 5000]], kind: 'pilecap', piles: 4 }),
      user: (ed) => { const D = FT.FOOTING_DEFAULTS; return FT.placeFootings({ storey: g0(ed), points: [[2000, 5000]], kind: 'pilecap', width: D.width, length: D.length, thickness: D.thickness, angle: 0, top: D.top, piles: 4, pileDia: D.pileDia, pileLength: D.pileLength, pileSpacing: Math.max(D.pileSpacing, 3 * D.pileDia), pileKind: D.pileKind, lowerColumns: false }); }, check: (r) => r.footings.length === 1 },
    { what: 'piles_add = Structure › Pile\'s placePiles', tool: () => call('piles_add', { points: [[4000, 5000], [5000, 5000]], kind: 'driven' }),
      user: (ed) => { const D = FT.FOOTING_DEFAULTS; return FT.placePiles({ storey: g0(ed), points: [[4000, 5000], [5000, 5000]], diameter: D.pileDia, length: D.pileLength, top: D.top, kind: 'driven' }); }, check: (r) => r.piles.length === 2 },
    { what: 'stair_add (an L stair) = the Stair tool\'s placeStair', tool: () => call('stair_add', { start: [7000, 1000], angle: 90, kind: 'l', turn: 'left', width: 914 }),
      user: (ed) => ST.placeStair({ level: g0(ed), start: [7000, 1000], angle: 90, kind: 'l', turn: 'left', width: 914, railings: 'both' }), check: (r) => !!r.stair && r.kind === 'l' },
    { what: 'roof_add (gables on the short sides) = the Roof tool\'s placeRoof', tool: () => call('roof_add', { style: 'gable-short', pitch: 30, overhang: 400 }),
      user: (ed) => { const o = OPS.loopsOf(ed, L(ed)[0].id).outlines[0], s = seedOf(ed); const m = RF.presetEdges(o.poly, OPS.snapshotModel(ed).walls.filter((x) => x.storey === L(ed)[0].id), 'gable-short', s); return OPS.placeRoof({ storey: g0(ed), seed: s, pitch: 30, overhang: 400, edges: RF.formatEdges(m), thickness: RF.ROOF_DEFAULTS.thickness, fascia: RF.ROOF_DEFAULTS.fascia, soffit: true, typeKey: '' }); }, check: (r) => !!r.roof },
    { what: 'roof_add with gutters (MW.613) = the Roof tool\'s placeRoof with the panel\'s gutter setting', tool: () => call('roof_add', { pitch: 30, overhang: 400, gutters: { shape: 'box', width: 150, fall_percent: 1, downpipe_shape: 'square', downpipe_size: 100, downpipe_end: 'ground' } }),
      user: (ed) => { const o = OPS.loopsOf(ed, L(ed)[0].id).outlines[0], s = seedOf(ed); const m = RF.presetEdges(o.poly, OPS.snapshotModel(ed).walls.filter((x) => x.storey === L(ed)[0].id), 'hip', s); return OPS.placeRoof({ storey: g0(ed), seed: s, pitch: 30, overhang: 400, edges: RF.formatEdges(m), thickness: RF.ROOF_DEFAULTS.thickness, fascia: RF.ROOF_DEFAULTS.fascia, soffit: true, typeKey: '', gutters: { on: true, profile: 'box', width: 150, fall: 0.01, pipe: 'square', pipeSize: 100, to: 'ground' } }); }, check: (r) => !!r.roof && r.downpipes === 4 && r.gutter_length > 1000 },
    { what: 'roof_plane_add = Roof plane\'s placeRoofPlane', tool: () => call('roof_plane_add', { points: [[0, -2000], [4000, -2000], [4000, 0], [0, 0]], pitch: 15, base: 2400 }),
      user: (ed) => RP.placeRoofPlane({ level: g0(ed), points: [[0, -2000], [4000, -2000], [4000, 0], [0, 0]], pitch: 15, base: 2400 }), check: (r) => !!r.roofPlane },
    { what: 'foundation_add (stem walls and slab) = the Foundation tool\'s placeFoundation', tool: () => call('foundation_add', { kind: 'stemslab' }),
      user: (ed) => FD.placeFoundation({ level: g0(ed), seed: seedOf(ed), kind: 'stemslab' }), check: (r) => !!r.foundation },
    { what: 'curtain_wall_add = the Curtain wall tool\'s placeCurtain', tool: () => call('curtain_wall_add', { a: [0, 9000], b: [6000, 9000], height: 2800, spacing_u: 1500, profile: '50x150' }),
      user: (ed) => { const S = w(ed).storeyWorld(L(ed)[0].id), a = apply4(S, 0, 9000, 0), b = apply4(S, 6000, 9000, 0); return CW.placeCurtain({ storey: g0(ed), ...CW.wallCurtain({ a, b, z: a[2], height: 2800 }), source: 'line', spacingU: 1500, spacingV: 0, mullions: true, border: true, mullion: { width: 50, depth: 150 }, panel: { thickness: CW.CURTAIN_DEFAULTS.panel.thickness } }); },
      check: (r) => !!r.curtainWall && r.panels === 4 },
    { what: 'ramp_add (up 600 mm) = the Ramp tool\'s placeRamp', tool: () => call('ramp_add', { start: [11000, 0], angle: 90, width: 1200, rise: 600 }),
      user: (ed) => RM.placeRamp({ storey: g0(ed), start: [11000, 0], angle: 90, width: 1200, topLevel: '', rise: 600, mode: 'slope', slope: RM.RAMP_DEFAULTS.slope, length: 0 }), check: (r) => !!r.ramp && Math.abs(r.rise - 600) < 1 && Math.abs(r.run - 7200) < 1 },
    { what: 'railing_add = the Railing tool\'s placeRailing', tool: () => call('railing_add', { points: [[11000, 0], [11000, 7200]], kind: 'guard', height: 1067 }),
      user: (ed) => RL.placeRailing({ level: g0(ed), points: [[11000, 0], [11000, 7200]], kind: 'guard', height: 1067, base: 0 }), check: (r) => !!r.railing },
    { what: 'mep_run_add (a cold water pipe with a turn) = the Pipe tool\'s placeRun', tool: () => call('mep_run_add', { kind: 'pipe', system: 'cw', points: [[500, 500, 2600], [5000, 500, 2600], [5000, 4000, 2600]] }),
      user: (ed) => { const dd = MEP.runDefaults('pipe', 'cw'); return MEP.placeRun({ storey: g0(ed), kind: 'pipe', system: dd.system, mat: dd.mat, cls: dd.cls, size: dd.size, slope: dd.slope || 0, points: [[500, 500, 2600], [5000, 500, 2600], [5000, 4000, 2600]], ends: [null, null] }); },
      check: (r) => !!r.run && r.parts >= 3 },
    { what: 'mep_run_add (a round supply duct) = the Duct tool\'s placeRun', tool: () => call('mep_run_add', { kind: 'duct', system: 'supply', shape: 'round', w: 250, points: [[500, 7000, 2700], [5000, 7000, 2700]] }),
      user: (ed) => MEP.placeRun({ storey: g0(ed), kind: 'duct', system: 'supply', shape: 'round', w: 250, h: 250, flow: 0, points: [[500, 7000, 2700], [5000, 7000, 2700]], ends: [null, null] }), check: (r) => !!r.run },
    { what: 'equipment_add (a pump) = MEP › Equipment\'s placeEquipment', tool: () => call('equipment_add', { kind: 'pump', at: [8000, 6000], rotation: 90, tag: 'P-1' }),
      user: (ed) => EQ.placeEquipment({ storey: g0(ed), kind: 'pump', values: {}, x: 8000, y: 6000, z: 0, rot: 90, tag: 'P-1' }), check: (r) => !!r.equipment && r.ports.length >= 2 },
    { what: 'equipment_add (a split indoor unit from the HVAC pack)', tool: () => call('equipment_add', { kind: 'split-wall', at: [3000, 7700], z: 2200 }),
      user: (ed) => EQ.placeEquipment({ storey: g0(ed), kind: 'split-wall', values: {}, x: 3000, y: 7700, z: 2200, rot: 0, tag: '' }), check: (r) => !!r.equipment },
  ];

  console.log('== #1981 each placing tool against the person\'s own command');
  for (const st of steps) {
    const h0 = hist(A), n0 = A.changes.length;
    let res, err = '';
    try { res = await st.tool(); } catch (e) { err = 'assistant: ' + (e.message || e); }
    try { if (!err) B.modelChange(st.user(B)); } catch (e) { err = 'person: ' + (e.key || e.message || e); }
    if (err) { ok(false, st.what, err); continue; }
    const ha = hist(A), hb = hist(B), top = A.changes[A.changes.length - 1];
    ok(diffH(ha, hb) === '' && diffH(ha, h0) !== '', st.what + ': the same IFC lines by class on both copies', diffH(ha, h0) === '' ? 'nothing changed' : diffH(ha, hb));
    ok(st.check(res), '  … its answer', JSON.stringify(res));
    ok(A.changes.length === n0 + 1 && /^Assistant: \S/.test(String(top?.label || '')), '  … one undo step, "' + (top?.label || '') + '"', (A.changes.length - n0) + ' steps');
    A.undo();
    ok(diffH(hist(A), h0) === '' && A.changes.length === n0, '  … Undo: the model from before', diffH(hist(A), h0));
    A.redo();
    ok(diffH(hist(A), hb) === '', '  … Redo: the step again');
  }

  console.log('== the read tools');
  const list = await call('building_elements_list', {});
  const counts = Object.fromEntries(Object.entries(list).map(([k, v]) => [k, v.length]));
  ok(counts.columns === 3 && counts.beams === 2 && counts.footings === 1 && counts.piles === 6 && counts.stairs === 1 && counts.roofs === 2 && counts.roofPlanes === 1 && counts.foundations === 1 && counts.curtainWalls === 1 && counts.ramps === 1 && counts.railings === 1 && counts.runs === 2 && counts.equipment === 2,
    'building_elements_list has every placed element', JSON.stringify(counts));
  ok(list.columns.every((c) => /^[0-9A-Za-z_$]{22}$/.test(c.guid) && c.level === 'Level 1'), '  … with GlobalIds and level names');
  const only = await call('building_elements_list', { kinds: ['runs'] });
  ok(Object.keys(only).join() === 'runs', '  … kinds narrows it');
  const kinds = await call('equipment_kinds_list', {});
  ok(kinds.kinds.some((k) => k.kind === 'pump' && k.values.length) && kinds.kinds.some((k) => k.kind === 'fancoil'), 'equipment_kinds_list lists the kinds with their values (incl. the HVAC pack)', kinds.kinds.map((k) => k.kind).join(','));
  const rooms = await call('rooms_list', {});
  ok(rooms.total === 2 && rooms.rooms.every((r) => r.guid && r.area_m2 > 10), 'rooms_list: the two rooms the walls make, with areas', JSON.stringify(rooms.rooms));
  const n1 = A.changes.length;
  const set = await call('room_set', { guid: rooms.rooms[0].guid, name: 'Kitchen', number: '101' });
  const again = (await call('rooms_list', {})).rooms.find((r) => r.guid === rooms.rooms[0].guid);
  ok(set.name === 'Kitchen' && again.name === 'Kitchen' && again.number === '101' && A.changes.length === n1 + 1, 'room_set names and numbers a room in one undo step', JSON.stringify(again));
  A.undo();
  ok((await call('rooms_list', {})).rooms.find((r) => r.guid === rooms.rooms[0].guid).name !== 'Kitchen', '  … Undo takes the name back');

  console.log('== refusals change nothing');
  const n2 = A.changes.length, h2 = hist(A);
  const refusals = [
    ['equipment_add', { kind: 'warp-drive', at: [0, 0] }, /Unknown kind.*pump/],
    ['mep_run_add', { kind: 'pipe', system: 'supply', points: [[0, 0, 0], [1000, 0, 0]] }, /not a pipe system/],
    ['mep_run_add', { kind: 'duct', system: 'tray', points: [[0, 0, 0], [1000, 0, 0]] }, /not a duct system|must be one of/],
    ['ramp_add', { level: 'Level 2', start: [0, 0] }, /no level above/],
    ['roof_add', { level: 'Level 2' }, /no closed walls/],
    ['roof_add', { gutters: { width: 20 } }, /gutter width|width|minimum|50/],
    ['roof_add', { gutters: { fall_percent: 9 } }, /fall|maximum|5/],
    ['roof_add', { gutters: { downpipe_end: 'Nowhere' } }, /No level "Nowhere"/],
    ['foundation_add', { at: [50000, 50000] }, /not inside a building outline/],
    ['room_set', { guid: 'nope' }, /Say what changes/],
    ['room_set', { guid: 'nope', name: 'x' }, /No room/],
    ['columns_add', { points: [[0, 0]], width: 10 }, /width|minimum|50/],
    ['columns_add', { points: [[0, 0]], shape: 'steel', section: 'NOPE99' }, /steel section name/],
    ['beams_add', { segments: [{ a: [0, 0], b: [50, 0] }] }, /at least 100 mm/],
  ];
  for (const [name, args, re] of refusals) { const m = await callErr(name, args); ok(re.test(m), name + ' ' + JSON.stringify(args) + ' is refused in words', m || 'not refused'); }
  ok(A.changes.length === n2 && diffH(hist(A), h2) === '', '… and none of them changed the model or made an undo step');

  console.log('== the same tools in the headless core (CLI and MCP server)');
  try {
    const { createEnv, headlessTools } = await import(pathToFileURL(path.join(ROOT, 'tools/cli/headless/tools.mjs')).href);
    const { createDispatcher: cd } = await import(pathToFileURL(path.join(ROOT, 'tools/mcp/core.mjs')).href);
    const names = ['columns_add', 'beams_add', 'footings_add', 'piles_add', 'stair_add', 'roof_add', 'roof_plane_add', 'foundation_add', 'curtain_wall_add', 'ramp_add', 'railing_add', 'mep_run_add', 'equipment_add', 'equipment_kinds_list', 'rooms_list', 'room_set', 'building_elements_list'];
    const win = AG.modelTools({ ed: () => null, apply: async () => null }).map((x) => x.name);
    ok(names.every((n) => win.includes(n)), 'the window\'s list (agents.js modelTools) has all ' + names.length + ' new tools', names.filter((n) => !win.includes(n)).join(','));
    const cls = AG.modelTools({ ed: () => null, apply: async () => null }).filter((x) => /^classification_/.test(x.name));   // 0.14 MW.517
    ok(cls.map((x) => x.name + ':' + x.group + ':' + (x.untrusted ? 'untrusted' : 'plain')).join() === 'classification_candidates:read:untrusted,classification_propose:edit:plain,classification_proposals:read:untrusted' && cls.every((x) => !/^addon_/.test(x.name)), 'the three classification tools are in the window\'s list under plain names: two readers marked untrusted, the proposer in group edit');
    const env = createEnv(), defs = headlessTools(env), hl = defs.map((x) => x.name);
    ok(names.every((n) => hl.includes(n)), 'the headless list (CLI and MCP server) has the same ' + names.length, names.filter((n) => !hl.includes(n)).join(','));
    ok(names.every((n) => defs.find((x) => x.name === n).inputSchema.required.includes('doc')), '  … each takes the model handle (doc)');
    const hd = cd({ server: { name: 'cadcraft', version: 't' }, allowed: () => ['read', 'edit', 'save'] });
    for (const t of defs) hd.tool(t);
    const hc = async (name, a) => { const r = await hd.call(name, a); if (r.isError) throw new Error(name + ': ' + r.content?.[0]?.text); return r.structuredContent; };
    const doc = (await hc('ifc_new', { name: 'Headless', levels: 2 })).doc;
    await hc('walls_add', { doc, points: P, closed: true });
    const c = await hc('columns_add', { doc, points: [[2000, 2000], [4000, 2000], [6000, 2000]] });
    const s = await hc('stair_add', { doc, start: [7000, 1000], angle: 90 });
    const e = await hc('equipment_add', { doc, kind: 'ahu', at: [3000, 5000] });
    const rf = await hc('roof_add', { doc, style: 'hip' });
    const hl2 = await hc('building_elements_list', { doc });
    ok(c.columns.length === 3 && s.stair && e.equipment && rf.roof && hl2.columns.length === 3 && hl2.stairs.length === 1 && hl2.equipment.length === 1 && hl2.roofs.length === 1, 'headless: ifc_new, walls_add, then columns_add, stair_add, equipment_add, roof_add on the same handle', JSON.stringify({ c: c.columns.length, s: !!s.stair, e: !!e.equipment, r: !!rf.roof }));
  } catch (e) { ok(false, 'the headless core runs the new tools', e.message); }

  console.log(`\n${good} ok, ${bad} failed`);
  return bad ? 1 : 0;
}
