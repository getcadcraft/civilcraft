/* SPDX-License-Identifier: Apache-2.0 */
/**
 * addon-api16-test.mjs — suggestion #1997 (0.12): BimCraft add-on API 1.6 (addons/bimcraft-api-more.js) on a real model, DOM-free. Run by
 *   node bin/test-bimcraft.mjs --addonapi16
 *
 * The fixture add-on tools/addons-test/bimcraft/mepmaker (api "1.6", no imports of the app's modules) is loaded by BimCraft's own loader
 * over a new building with four walls. Then: equipment (kinds, place, change, remove), a refrigerant line set between a split outdoor
 * and indoor unit, plumbing fixtures from the fixture families, electrical devices (a wall socket lands on the wall), each ONE undo
 * step labelled "MEP maker: …" and the same lines as the person's own command; bad arguments refused with words; and the add-on's
 * assistant tool: not offered until granted, offered once granted, the grant kept across a reload (a new page with the same storage),
 * not carried over to another version, and gone at once when revoked.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

export async function addonApi16Mode({ APP, ROOT, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail ? ' (' + String(detail).slice(0, 400) + ')' : '')); };
  const imp = (f) => import(path.join(APP, f));
  globalThis.document ??= { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null };
  const { IfcEditor } = await imp('ifc-edit.js');
  const OPS = await imp('model-ops.js');
  const N = await imp('new-model.js');
  const A = await imp('addons.js');
  const BA = await imp('addons/bimcraft-api.js');
  const MORE = await imp('addons/bimcraft-api-more.js');
  const EQ = await imp('mep/equipment.js');
  const MEP = await imp('mep-model.js');
  const FO = await imp('family-ops.js');
  const EL = await imp('res-elec.js');
  const { createDispatcher } = await imp('host.js');
  const { ModelWriter } = await imp('model-write.js');

  const text0 = N.newBuilding({ name: 'Api16', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'api16.ifc', now: new Date('2026-11-24T12:00:00Z') });
  const open = async () => { const eng = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => eng.load(b))(new TextEncoder().encode(text0)); return new IfcEditor(WebIFC, eng); };
  const ed = await open(), twin = await open();
  const P = [[0, 0], [10000, 0], [10000, 8000], [0, 8000]];
  for (const e of [ed, twin]) e.modelChange(OPS.drawWalls({ storey: OPS.snapshotModel(e).levels[0].guid, segs: P.map((p, i) => ({ a: p, b: P[(i + 1) % 4] })), typeKey: 'ext-2x6', topLevel: OPS.snapshotModel(e).levels[1].guid }), { label: 'walls' });
  const L0 = OPS.snapshotModel(ed).levels[0].guid, T0 = OPS.snapshotModel(twin).levels[0].guid;
  const w = (e) => new ModelWriter(WebIFC, e.api, e.mid);
  const hist = (e) => { const txt = new TextDecoder().decode(e.save()), h = {}; for (const m of txt.slice(txt.indexOf('DATA;')).matchAll(/^#\d+\s*=\s*(IFC[A-Z0-9]+)\(/gm)) h[m[1]] = (h[m[1]] || 0) + 1; return h; };
  const diffH = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]).map((k) => k + ' ' + (a[k] || 0) + '/' + (b[k] || 0)).join(', ');

  const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; };
  const grantStore = mem();
  const visCalls = [];
  const FIX = path.join(ROOT, 'tools/addons-test/bimcraft');
  let extraPerms = null;   // 0.12 DOME.13: a page whose fixture add-on also holds the `wizard` permission
  const manifestOf = (v) => ({ ...JSON.parse(fs.readFileSync(path.join(FIX, 'mepmaker/addon.json'), 'utf8')), ...(v ? { version: v } : {}), ...(extraPerms ? { permissions: extraPerms } : {}) });
  /** A page: BimCraft's loader with the fixture add-on, a control channel (host.js's dispatcher) the add-on's tool may land on. */
  async function page(version = null) {
    const d = createDispatcher({ server: { name: 'bimcraft', version: 't' }, allowed: () => ['read', 'edit'] });
    const control = { tool: (def) => d.tool(def) };
    const started = await BA.startAddons({
      editor: () => ed, model: () => null, name: () => 'api16.ifc', selection: () => [], select: () => {}, afterEdit: () => {}, status: () => {}, openIfc: async () => {},
      setVisible: (g, on) => { visCalls.push([g, on]); return g.length; },   // 0.12 DOME.11: api.model.setVisible
      control, grantStorage: grantStore, noGlobal: true, base: pathToFileURL(FIX + '/').href, importer: (u) => import(u), storage: mem(), verify: async () => false, bundledOnly: false,
      fetchJson: async (u) => (/\/index\.json$/.test(u) ? { addons: ['mepmaker'] } : /addon\.json$/.test(u) ? manifestOf(version) : (() => { try { return JSON.parse(fs.readFileSync(fileURLToPath(u), 'utf8')); } catch { return null; } })()),
      packages: A.packageStore(null),
    });
    return { started, d, api: globalThis.__testMepMaker };
  }

  console.log('== #1997 the fixture add-on (api 1.6, no host: imports) loads');
  const pg = await page();
  ok(['1.6', '1.7'].includes(BA.BIMCRAFT_API_VERSION), 'BimCraft\'s add-on API is 1.6 or later (1.7 adds analysis, 0.13 FX.746)');
  ok(pg.started.list().find((a) => a.id === 'zz-test.mepmaker')?.state === 'active', 'an add-on asking for api 1.6 activates', JSON.stringify(pg.started.list().map((a) => [a.id, a.state, a.reason])));
  const api = pg.api;
  const src = fs.readFileSync(path.join(FIX, 'mepmaker/main.js'), 'utf8');
  ok(!/\bimport\b/.test(src), 'the add-on imports nothing of the app (everything through api)');

  console.log('== equipment');
  const kinds = api.mep.equipmentKinds();
  ok(kinds.some((k) => k.kind === 'pump' && k.values.length) && kinds.some((k) => k.kind === 'split-outdoor'), 'mep.equipmentKinds: the kinds with their values (incl. the split / VRF pack)', kinds.map((k) => k.kind).join(','));
  let n0 = ed.changes.length;
  const pump = await api.mep.placeEquipment({ storey: L0, kind: 'pump', x: 2000, y: 2000, rot: 90, tag: 'P-1' });
  twin.modelChange(EQ.placeEquipment({ storey: T0, kind: 'pump', values: {}, x: 2000, y: 2000, z: 0, rot: 90, tag: 'P-1' }), { label: 'x' });
  ok(pump.guid && EQ.readEquipment(w(ed)).some((e) => e.guid === pump.guid && e.tag === 'P-1'), 'mep.placeEquipment places it', JSON.stringify(pump));
  ok(ed.changes.length === n0 + 1 && ed.changes.at(-1).label === 'MEP maker: pump', '  … one undo step "MEP maker: pump"', ed.changes.at(-1)?.label);
  ok(diffH(hist(ed), hist(twin)) === '', '  … the same IFC lines as MEP › Equipment\'s own placeEquipment', diffH(hist(ed), hist(twin)));
  await api.mep.changeEquipment(pump.guid, { tag: 'P-2', x: 2500 });
  const pe = EQ.readEquipment(w(ed)).find((e) => e.guid === pump.guid);
  ok(pe.tag === 'P-2' && Math.abs(pe.x - 2500) < 0.5 && ed.changes.length === n0 + 2, 'mep.changeEquipment: tag and place, one step', JSON.stringify({ tag: pe.tag, x: pe.x }));
  let err = ''; try { await api.mep.placeEquipment({ storey: L0, kind: 'warp', x: 0, y: 0 }); } catch (e) { err = e.message; }
  ok(/kind is one of .*pump/.test(err) && ed.changes.length === n0 + 2, 'an unknown kind is refused in words, nothing changed', err);
  ok((await api.mep.removeEquipment([pump.guid])).n === 1 && !EQ.readEquipment(w(ed)).some((e) => e.guid === pump.guid), 'mep.removeEquipment');
  ed.undo();
  ok(EQ.readEquipment(w(ed)).some((e) => e.guid === pump.guid), '  … and Undo brings it back');

  console.log('== a refrigerant line set');
  const ls = api.mep.lineSetFor(3.5);
  ok(ls && (ls.liquid || ls.liq || Object.keys(ls).length >= 2), 'mep.lineSetFor(3.5 kW) gives the table row', JSON.stringify(ls));
  const out = await api.mep.placeEquipment({ storey: L0, kind: 'split-outdoor', x: 11000, y: 4000 });
  const inn = await api.mep.placeEquipment({ storey: L0, kind: 'split-wall', x: 5000, y: 7700, z: 2200, rot: 180 });
  n0 = ed.changes.length;
  const runs0 = MEP.readRuns(w(ed)).length;
  const set = await api.mep.placeLineSet(inn.guid, out.guid);
  const runs = MEP.readRuns(w(ed)).filter((r) => set.guids.includes(r.guid));
  ok(runs.length === 2 && runs.map((r) => r.system).sort().join() === 'refg,refl' && ed.changes.length === n0 + 1 && MEP.readRuns(w(ed)).length === runs0 + 2, 'mep.placeLineSet: the liquid and gas runs, one undo step', JSON.stringify(runs.map((r) => [r.system, r.size])));
  ok(runs.every((r) => (r.ends || []).filter(Boolean).length === 2), '  … each fixed to both units\' ports', JSON.stringify(runs.map((r) => r.ends)));
  err = ''; try { await api.mep.placeLineSet(inn.guid, 'nope'); } catch (e) { err = e.message; }
  ok(/two equipment GlobalIds/.test(err), '  … unknown equipment refused', err);

  console.log('== plumbing fixtures');
  const fk = api.fixtures.kinds();
  ok(fk.some((k) => k.kind === 'wc' && k.dfu === 3), 'fixtures.kinds: the fixture table (wc 3 DFU …)');
  const fams = api.fixtures.families();
  ok(fams.some((f) => f.key === 'fam-wc' && f.fixture === 'wc') && fams.every((f) => f.fixture || f.key), 'fixtures.families: the fixture families (starters too)', JSON.stringify(fams.slice(0, 3)));
  n0 = ed.changes.length;
  const wc = await api.fixtures.place({ storey: L0, family: 'fam-wc', x: 1000, y: 7000, rot: 180 });
  twin.modelChange(FO.placeFamily({ storey: T0, family: 'fam-wc', values: {}, x: 1000, y: 7000, rot: 180 }), { label: 'x' });
  const fl = api.fixtures.list();
  ok(wc.guid && fl.length === 1 && fl[0].guid === wc.guid && fl[0].fixture === 'wc' && fl[0].storey === L0 && ed.changes.length === n0 + 1, 'fixtures.place puts a water closet; fixtures.list has it with its kind and level', JSON.stringify(fl));
  err = ''; try { await api.fixtures.place({ storey: L0, family: 'fam-sofa', x: 0, y: 0 }); } catch (e) { err = e.message; }
  ok(/fixture family/.test(err), '  … a family that is not a fixture is refused', err);

  console.log('== electrical devices');
  const ek = api.elec.kinds();
  ok(ek.some((k) => k.kind === 'socket.double' && k.mount === 'wall') && ek.some((k) => k.kind === 'luminaire'), 'elec.kinds: the device kinds and where they mount');
  n0 = ed.changes.length;
  const dv = await api.elec.placeDevices([{ storey: L0, kind: 'socket.double', at: [3000, 250], circuit: '3' }, { storey: L0, kind: 'luminaire', at: [5000, 4000] }]);
  const devs = api.elec.devices();
  const sock = devs.find((d) => d.kind === 'socket.double');
  ok(dv.guids.length === 2 && devs.length === 2 && ed.changes.length === n0 + 1, 'elec.placeDevices: two devices in one undo step');
  ok(sock && sock.wall && sock.circuit === '3' && sock.storey === L0, '  … the socket landed on the wall, on circuit 3', JSON.stringify(sock));
  await api.elec.changeDevice(sock.guid, { circuit: '5', tag: 'R9' });
  ok(api.elec.devices().find((d) => d.guid === sock.guid).circuit === '5', 'elec.changeDevice');
  ok((await api.elec.removeDevices(dv.guids)).n === 2 && api.elec.devices().length === 0, 'elec.removeDevices');
  err = ''; try { await api.elec.placeDevices([{ storey: L0, kind: 'socket.double', at: [5000, 4000] }]); } catch (e) { err = e.message; }
  ok(/wall face within 600 mm/.test(err), 'a wall device far from any wall is refused in words', err);

  console.log('== the add-on\'s assistant tool and its grant');
  const TOOL = 'addon_zz_test_mepmaker_equipment_count';
  const listed = (d) => d.list().map((t) => t.name);
  ok(!listed(pg.d).includes(TOOL) && api.tools.granted() === false, 'not offered to assistants before the person allows it', listed(pg.d).join(','));
  const row = pg.started.toolHub.list()[0];
  ok(row && row.id === 'zz-test.mepmaker' && row.tools.join() === TOOL && row.granted === false && row.version === '1.0.0', 'Settings › Add-ons lists the add-on with its tool names and version', JSON.stringify(row));
  pg.started.toolHub.grant('zz-test.mepmaker');
  ok(listed(pg.d).includes(TOOL) && api.tools.granted(), 'granted: offered at once');
  const r = await pg.d.call(TOOL, {});
  ok(!r.isError && r.structuredContent.total === EQ.readEquipment(w(ed)).length, 'an assistant calls it and gets its answer', JSON.stringify(r.structuredContent));
  const kept = JSON.parse(grantStore.getItem(MORE.GRANTS_KEY));
  ok(kept['zz-test.mepmaker']?.version === '1.0.0' && /^\d{4}-\d\d-\d\dT/.test(kept['zz-test.mepmaker'].at), 'the grant is kept (this add-on, this version, when)', JSON.stringify(kept));
  const pg2 = await page();
  ok(listed(pg2.d).includes(TOOL) && pg2.started.toolHub.list()[0].granted, 'after a reload (a new page, the same browser storage) it is still granted');
  const pg3 = await page('1.1.0');
  ok(!listed(pg3.d).includes(TOOL) && pg3.started.toolHub.list()[0].granted === false, 'a new version of the add-on is not granted until the person allows it again');
  pg2.started.toolHub.revoke('zz-test.mepmaker');
  ok(!listed(pg2.d).includes(TOOL) && !JSON.parse(grantStore.getItem(MORE.GRANTS_KEY))['zz-test.mepmaker'], 'revoked: gone at once, and forgotten');
  const pg4 = await page();
  ok(!listed(pg4.d).includes(TOOL), '  … and not offered after a reload');
  pg4.started.toolHub.grant('zz-test.mepmaker');
  await pg4.started.loader.setEnabled('zz-test.mepmaker', false);
  ok(!listed(pg4.d).includes(TOOL) && !pg4.started.toolHub.list().length, 'the add-on switched off: its tool goes with it');
  let bad1 = ''; try { api.tools.add({ name: 'Bad Name', group: 'admin', description: 'x', run() {} }); } catch (e) { bad1 = e.message; }
  ok(/tools\.add/.test(bad1), 'tools.add refuses a bad name or group', bad1);

  // 0.12 DOME.11: api.model.setVisible(guids, visible), an addition inside 1.6 (an add-on checks typeof api.model.setVisible)
  ok(typeof api.model.setVisible === 'function', 'api.model.setVisible is offered (an addition inside 1.6: older add-ons are not affected)');
  ok(api.model.setVisible(['g1', 'g2'], false) === 2 && JSON.stringify(visCalls.at(-1)) === '[["g1","g2"],false]', 'it hands the guids and the flag to the app\'s own visibility');
  ok(api.model.setVisible(['g1'], true) === 1 && visCalls.at(-1)[1] === true, '… and shows them again');
  let bad2 = ''; try { api.model.setVisible('g1', false); } catch (e) { bad2 = e.message; }
  ok(/setVisible/.test(bad2), 'a guid that is not a list is refused with words', bad2);
  { const V = (await imp('ifc-vis.js')), v = new V.Visibility(); v.setOff([7]); v.hide([1, 2]);
    ok(v.state(1) === V.HIDDEN && v.state(3) === V.SOLID, 'the app\'s Hide (what the call uses) hides the element');
    v.unhide([1, 2]); ok(v.state(1) === V.SOLID && v.state(7) === V.HIDDEN && v.hidden.size === 0, 'showing it clears only the person\'s Hide and leaves the host layers alone'); }
  const wire = fs.readFileSync(path.join(APP, 'addons-wire.js'), 'utf8'), assist = fs.readFileSync(path.join(APP, 'assistants-wire.js'), 'utf8');
  ok(/setVisible: \(guids, on\) => .*bimcraftSetVisible/.test(wire) && /window\.bimcraftSetVisible = \(guids, on\)/.test(assist) && /v\.unhide\(keys\)/.test(assist) && /v\.hide\(keys\)/.test(assist) && /treeView\.sync\(\)/.test(assist), 'the app wires it to vis.hide / vis.unhide and the Model list (treeView.sync)');

  // 0.12 DOME.13 (lane bimnative): api.wizard.provide({ id, name, summary, picture?, start(ctx) }), an addition inside 1.6 (an add-on checks typeof api.wizard)
  console.log('== api.wizard (a building method in the New building wizard)');
  { const WH = await imp('wizard-hook.js');
    ok(typeof api.wizard === 'object' && typeof api.wizard.provide === 'function', 'api.wizard.provide is offered (an addition inside 1.6)');
    let e1 = ''; try { api.wizard.provide({ id: 'zz-method', name: 'X', summary: 'y', start() {} }); } catch (e) { e1 = e.message; }
    ok(/wizard permission/.test(e1) && WH.methods().length === 0, 'without the `wizard` permission in the manifest it is refused and nothing is offered', e1);
    extraPerms = ['commands', 'wizard'];
    const pw = await page(); extraPerms = null;
    const wa = pw.api;
    const seen = []; const stop = WH.onMethods((m) => seen.push(m.map((x) => x.id).join()));
    let e2 = ''; try { wa.wizard.provide({ id: 'Bad Id', name: 'X', start() {} }); } catch (e) { e2 = e.message; }
    ok(/wizard\.provide/.test(e2), 'a bad id, a missing name or a missing start is refused with words', e2);
    let got = null; const off = wa.wizard.provide({ id: 'zz-method', name: 'Test method', summary: 'A test.', picture: 'javascript:alert(1)', start(ctx) { got = ctx; } });
    const m = WH.methods();
    ok(m.length === 1 && m[0].id === 'zz-method' && m[0].name === 'Test method' && m[0].addon === 'MEP maker' && m[0].picture === '' && seen.at(-1) === 'zz-method', 'a provided method is listed (with the add-on\'s name; a picture that is not https or an image data URL is dropped) and listeners are told', JSON.stringify(m.map((x) => [x.id, x.addon, x.picture])));
    wa.wizard.provide({ id: 'zz-method', name: 'Renamed', summary: 'B.', picture: 'https://example.invalid/p.png', start() {} });
    ok(WH.methods().length === 1 && WH.methods()[0].name === 'Renamed' && WH.methods()[0].picture === 'https://example.invalid/p.png', 'the same id again replaces it (an https picture is kept)');
    off();
    ok(WH.methods().length === 1, 'an old off() does not remove the method that replaced it');
    await pw.started.loader.setEnabled('zz-test.mepmaker', false);
    ok(WH.methods().length === 0 && seen.at(-1) === '', 'switching the add-on off removes its methods');
    stop();
    const nb = fs.readFileSync(path.join(APP, 'new-building-ui.js'), 'utf8');
    ok(/buildingMethods\(\)/.test(nb) && /const provided = buildingMethods\(\);/.test(nb) && /provided\.length \? el\('fieldset'/.test(nb) && /m\.start\(\{ name: result\.name/.test(nb), 'the wizard asks for the methods, draws the row only when there is one, and calls start after the building is open');
    ok(got === null, 'start is not called by providing'); }

  console.log(`\n${good} ok, ${bad} failed`);
  return bad ? 1 : 0;
}
