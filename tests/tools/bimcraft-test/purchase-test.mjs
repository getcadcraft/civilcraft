/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --purchase` (0.12 SU.1813, /suggest #1813; SU.1978 sorting is tested by bin/test-library-private.php):
 * swap a generic object for a real product and keep purchase data.
 *   data   purchase.js (prices, lead times, a maker's own property names, the purchase list) and swap-check.js (what differs)
 *   model  IFC4 and IFC2X3: a Library placement carries the object's purchase data; Set purchase data is one undo step; a swap to
 *          another product drops the generic's data, a newer version keeps it; a generic MEP pump replaced by a manufacturer's
 *          family keeps its place, tag and the run fixed to its port, and takes the family's class; in-line families take their
 *          purchase data from the family; purchaseEntries lists every product.
 */
import path from 'node:path';
import fs from 'node:fs';

export async function purchaseMode({ APP, ROOT, WebIFC, IfcModel, quiet, args = [] }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail ? ' (' + detail + ')' : '')); };
  const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
  const want = (k) => !only || only === k;
  const P = await import(path.join(APP, 'purchase.js'));
  const S = await import(path.join(APP, 'swap-check.js'));
  const t = (k, v) => k + (v ? JSON.stringify(v) : '');

  if (want('data')) {
    console.log('== purchase data: what a person types, what a maker\'s file says');
    ok(P.parsePrice('1 234,50') === 1234.5 && P.parsePrice('1,234.50') === 1234.5 && P.parsePrice('$99') === 99 && P.parsePrice('12.345,6') === 12345.6 && P.parsePrice('abc') === null, 'prices in either decimal style, with a currency sign or thousands marks');
    ok(P.parseLeadDays('14') === 14 && P.parseLeadDays('2 weeks') === 14 && P.parseLeadDays('3 wk') === 21 && P.parseLeadDays('1 month') === 30 && P.parseLeadDays('soon') === null, 'lead times in days, weeks or months');
    const c = P.cleanPurchase({ supplier: ' Pump Shop ', partNo: 'P-200-2', price: '1.250,00', currency: 'eur', leadDays: '3 weeks', link: 'https://example.com/p200', quoted: '2026-11-20', note: 'net, ex works' });
    ok(!c.errors.length && c.purchase.price === '1250.00' && c.purchase.currency === 'EUR' && c.purchase.leadDays === '21' && c.purchase.supplier === 'Pump Shop', 'a full set is cleaned: price 1250.00 EUR, 21 days', JSON.stringify(c));
    const bad1 = P.cleanPurchase({ link: 'javascript:alert(1)', currency: 'euro', quoted: '20-11-2026', price: 'free' });
    ok(bad1.errors.map((e) => e.field).sort().join() === 'currency,link,price,quoted' && P.isEmpty(bad1.purchase), 'a script link, a currency that is not a code, a date not Y-M-D and a price that is not a number are refused, never stored', JSON.stringify(bad1.errors));
    const rows = P.purchaseRows(c.purchase);
    ok(rows.length === 12 && rows.every(([, type]) => /^IFC(LABEL|TEXT)$/.test(type)) && rows.find((r) => r[0] === 'UnitPrice')[2] === '1250.00', 'twelve properties in CadCraft_Purchase, all text, so each can be cleared');
    ok(JSON.stringify(P.readPurchase(Object.fromEntries(rows.map(([n, , v]) => [n, v])))) === JSON.stringify(c.purchase) && P.readPurchase({ Supplier: '' }) === null, 'read back the same; an empty set is no purchase data');
    const attrs = P.toSourceAttrs(c.purchase);
    ok(attrs['CC-PURCHASE-UNITPRICE'] === '1250.00' && JSON.stringify(P.fromSourceAttrs(attrs)) === JSON.stringify(c.purchase), 'kept on a Library object as CC-PURCHASE-* source attributes and read back the same');
    const maker = P.fromSourceAttrs({ 'Pset_ManufacturerTypeInformation.ArticleNumber': 'XY-50', Price: 'EUR 310,00', 'Lead time': '10 days', ProductURL: 'https://maker.example/xy50', Colour: 'red' });
    ok(maker && maker.partNo === 'XY-50' && maker.price === '310.00' && maker.currency === 'EUR' && maker.leadDays === '10' && maker.link === 'https://maker.example/xy50', 'a maker\'s IFC names (ArticleNumber, Price with its currency, Lead time, ProductURL) are read', JSON.stringify(maker));
    ok(P.fromSourceAttrs({ Price: 'call us' }) === null && P.fromSourceAttrs({ Width: '200' }) === null, 'nothing is guessed: a price that is not a number, or no purchase names at all, gives none');
    const list = P.purchaseList([
      { ids: [1], name: 'Pump', maker: 'ACME', model: 'P-200', quantity: 2, purchase: c.purchase },
      { ids: [2], name: 'Pump', maker: 'ACME', model: 'P-200', quantity: 1, purchase: c.purchase },
      { ids: [3], name: 'Valve', maker: 'Other', model: 'V', quantity: 4, purchase: { price: '10.00', currency: 'USD', leadDays: '40' } },
      { ids: [4], name: 'Gate valve 2"', quantity: 1, purchase: null },
    ], { t });
    const pi = list.rows.findIndex((x) => x[0] === 'Pump');
    ok(list.rows.length === 3 && list.rows[pi][5] === '3' && list.rows[pi][7] === 'EUR 3750.00' && list.ids[pi].join() === '1,2', 'the same product twice is one line: quantity 3, line total 3 × 1250 = EUR 3750.00', JSON.stringify(list.rows[pi]));
    ok(list.totals.EUR === 3750 && list.totals.USD === 40 && list.total[7] === 'EUR 3750.00 + USD 40.00' && list.lead === 40 && list.missing === 1, 'totals per currency, never added across; the longest lead time 40 days; one line has no price', JSON.stringify(list.total));

    console.log('== swap check: a generic pump against real products');
    const E = await import(path.join(APP, 'mep/equipment.js'));
    const gen = E.equipmentItem('pump', { size: '2', system: 'chw' });
    const same = { ...gen, name: 'ACME P-200', ports: gen.ports.map((p) => ({ ...p })) };
    const r0 = S.compareSides(S.describeItem(gen), S.describeItem(same));
    ok(r0.ok && r0.same.join() === 'class,size,ports', 'the same size and connections: nothing to say', JSON.stringify(r0));
    const smaller = { ...gen, params: { ...gen.params, width: gen.params.width - 200 }, ports: [gen.ports[0], { ...gen.ports[1], size: 48.3, nominal: '1-1/2' }] };
    const r1 = S.compareSides(S.describeItem(gen), S.describeItem(smaller));
    ok(!r1.ok && r1.diffs.some((d) => d.key === 'swapcheck.size.smaller' && d.fill.dim === 'width' && d.fill.by === 200) && r1.diffs.some((d) => d.key === 'swapcheck.port.size' && d.fill.port === 'out'), '200 mm narrower and a smaller outlet: both listed', JSON.stringify(r1.diffs));
    const onePort = { ...gen, ifc: { class: 'IfcTank' }, ports: [gen.ports[0]] };
    const r2 = S.compareSides(S.describeItem(gen), S.describeItem(onePort));
    ok(r2.stop && r2.diffs.some((d) => d.key === 'swapcheck.class') && r2.diffs.some((d) => d.key === 'swapcheck.port.lost' && d.level === 'stop'), 'another class and a connection the product does not have (a run would be left open): said as a stop', JSON.stringify(r2.diffs));
    const elec = S.compareSides(S.describeItem({ ...gen, params: { ...gen.params, elec: { volts: '230', phase: '1' } } }), S.describeItem({ ...gen, params: { ...gen.params, elec: { volts: '400', phase: '3' } } }));
    ok(elec.diffs.filter((d) => d.what === 'rating').length === 2, 'electrical ratings that differ (230 V 1-phase against 400 V 3-phase) are listed');
    const placed = S.describePlaced({ cls: 'IFCPUMP', equipment: { Name: 'Pump', Width: gen.params.width, Depth: gen.params.depth, Height: gen.params.height }, ports: [{ portName: 'in', kind: 'pipe', system: 'chw', shape: 'round', size: 60.3, nominal: '2', flow: 'SINK' }, { portName: 'out', kind: 'pipe', system: 'chw', shape: 'round', size: 60.3, nominal: '2', flow: 'SOURCE' }] });
    ok(placed.cls === 'IfcPump' && S.compareSides(placed, S.describeItem(same)).ok, 'a placed element read from the model (class, CadCraft_Equipment sizes, its ports) compares the same way', JSON.stringify(S.compareSides(placed, S.describeItem(same)).diffs));
  }

  if (want('order')) {
    console.log('== order data (MW.1044): fields, statuses, money per state');
    const c = P.cleanPurchase({ price: '10', currency: 'usd', leadDays: '21', orderNo: ' PO-118 ', ordered: '2026-12-01', due: '2026-12-22', received: '2026-12-20' });
    ok(!c.errors.length && c.purchase.orderNo === 'PO-118' && c.purchase.ordered === '2026-12-01' && c.purchase.due === '2026-12-22' && c.purchase.received === '2026-12-20', 'the four order fields are cleaned', JSON.stringify(c));
    const bd = P.cleanPurchase({ ordered: '01-12-2026', due: 'soon', received: '2026-13-40' });
    ok(bd.errors.map((e) => e.key).sort().join() === 'purchase.err.due,purchase.err.ordered,purchase.err.received' && P.isEmpty(bd.purchase), 'a date not Y-M-D is refused for each of the three', JSON.stringify(bd.errors));
    const dd = P.cleanPurchase({ ordered: '2026-12-10', due: '2026-12-09' });
    ok(dd.errors.length === 1 && dd.errors[0].key === 'purchase.err.dueorder' && !dd.purchase.due, 'a due date before the order date is refused');
    ok(P.cleanPurchase({ received: '2026-12-05' }).errors.length === 0, 'received without ordered is allowed');
    const rows = P.purchaseRows(c.purchase);
    ok(rows.find((r) => r[0] === 'OrderNumber')[2] === 'PO-118' && rows.find((r) => r[0] === 'DueDate')[2] === '2026-12-22' && P.purchaseRows({}).every((r) => r[2] === ''), 'pset rows carry the four (as text) and clear when empty');
    const back = P.readPurchase(Object.fromEntries(rows.map((r) => [r[0], r[2]])));
    ok(back.orderNo === 'PO-118' && back.received === '2026-12-20', 'round trip through the pset');
    const at = P.toSourceAttrs(c.purchase);
    ok(Object.keys(at).length === 3 && !Object.keys(at).some((k) => /ORDER|DUE|RECEIVED/.test(k)), 'not written to a Library object', JSON.stringify(at));
    const fa = P.fromSourceAttrs({ 'CC-PURCHASE-ORDERNUMBER': 'PO-9', 'CC-PURCHASE-ORDERDATE': '2026-12-01', 'CC-PURCHASE-UNITPRICE': '5', OrderNumber: 'X-1' });
    ok(fa && !fa.orderNo && !fa.ordered && fa.price === '5.00', 'not read from a Library object either (a maker\'s order code still reads as the part number)', JSON.stringify(fa));
    ok(P.addDays('2026-12-01', 21) === '2026-12-22' && P.addDays('2026-12-20', 21) === '2027-01-10', 'ordered + 21 calendar days');

    const T = '2026-12-23';
    const pr = { price: '10.00', currency: 'USD', leadDays: '21' };
    const mk = (id, q, extra, name = 'Terminal') => ({ ids: [id], name, maker: 'M', model: 'T', quantity: q, purchase: { ...pr, ...extra } });
    const one = (es, today = T) => P.purchaseList(es, { t, today });
    const st = (es, today) => { const L = one(es, today); return L.late && L.lines[0].late ? 'late' : L.lines[0].state; };
    ok(st([mk(1, 12, {})]) === 'toorder', 'status: nothing ordered → toorder');
    ok(st([mk(1, 4, { ordered: '2026-12-01', due: '2026-12-30' }), mk(2, 8, {})]) === 'partordered', 'status: some ordered → partordered');
    ok(st([mk(1, 12, { ordered: '2026-12-10', due: '2026-12-30' })]) === 'onorder', 'status: all ordered, not due → onorder');
    ok(st([mk(1, 8, { ordered: '2026-12-10', due: '2026-12-30', received: '2026-12-20' }), mk(2, 4, { ordered: '2026-12-10', due: '2026-12-30' })]) === 'partreceived', 'status: some received → partreceived');
    ok(st([mk(1, 12, { ordered: '2026-12-10', due: '2026-12-30', received: '2026-12-20' })]) === 'received', 'status: all received → received');
    ok(st([mk(1, 12, { ordered: '2026-12-01', due: '2026-12-22' })]) === 'late' && st([mk(1, 12, { ordered: '2026-12-01', due: '2026-12-23' })]) === 'onorder', 'late the day after the due date, not on it');
    ok(st([mk(1, 12, { ordered: '2026-12-01', due: '2026-12-22' })], '') === 'onorder', 'with no today nothing is late');
    ok(st([mk(1, 12, { ordered: '2026-12-01', due: '2026-12-22', received: '2026-12-22' })]) === 'received', 'received lines are never late');
    const L = one([mk(1, 12, { ordered: '2026-12-01', due: '2026-12-22', orderNo: 'PO-118' }, 'Terminal'), mk(2, 5, { ordered: '2026-12-01', due: '2026-12-22', orderNo: 'PO-119', received: '2026-12-20' })]);
    ok(L.rows.length === 1 && L.head.length === 15 && L.rows[0].length === 15 && L.total.length === 15, 'head, row and total have the same length; the order numbers do not split a line');
    const r = L.rows[0];
    ok(r[10] === 'PO-118, PO-119' && r[11] === 'purchase.n_of' + JSON.stringify({ n: 17, N: 17 }) + ' (2026-12-01)' && r[12] === '2026-12-22' && r[13] === 'purchase.n_of' + JSON.stringify({ n: 5, N: 17 }) && r[14] === 'purchase.st.late', 'the line: both order numbers, ordered 17 of 17, due, received 5 of 17, Late', JSON.stringify(r.slice(10)));
    const L2 = one([mk(1, 12, { ordered: '2026-12-10', due: '2026-12-30', received: '2026-12-20' }), mk(2, 3, {}, 'Terminal'), { ids: [3], name: 'Pump', maker: 'A', model: 'P', quantity: 2, purchase: { price: '100.00', currency: 'USD' } }, { ids: [4], name: 'Pump 2', quantity: 1, purchase: { price: '7.50', currency: 'EUR', ordered: '2026-12-01' } }, { ids: [5], name: 'Bare', quantity: 1, purchase: null }]);
    const sum = (cur) => Math.round(((L2.status.toorder[cur] || 0) + (L2.status.onorder[cur] || 0) + (L2.status.received[cur] || 0)) * 100) / 100;
    ok(sum('USD') === L2.totals.USD && sum('EUR') === L2.totals.EUR && L2.status.received.USD === 120 && L2.status.toorder.USD === 230, 'money per state adds up to the total per currency (USD 120 received, 230 to order)', JSON.stringify(L2.status));
    ok(one([mk(1, 12, { ordered: '2026-12-01', due: '2026-12-22' }), mk(2, 3, {}, 'Other')]).late === 1, 'the late count');
    const F = P.purchaseList([mk(1, 12, { ordered: '2026-12-01', due: '2026-12-22' }), mk(2, 3, {}, 'Other')], { t, today: T, show: 'toorder' });
    ok(F.rows.length === 1 && F.rows[0][0] === 'Other' && F.ids.length === 1, 'the filter keeps only the lines of the state (and the list and its ids follow)');
    const Q = one([{ ids: [1], name: 'Old', quantity: 1, purchase: { price: '3.00' } }, { ids: [2], name: 'Older', quantity: 1, purchase: null }]);
    ok(Q.rows.every((x) => x[14] === 'purchase.st.toorder') && Q.late === 0, 'an old file: every line To order, no error');
    const FV = one([{ ids: [1], kind: 'family', name: 'Valve', quantity: 1, purchase: { price: '5.00' } }]);
    ok(FV.rows[0][14] === '' && FV.rows[0][11] === '', 'a family line has its status blank');
  }


  if (want('model')) for (const schema of ['IFC4', 'IFC2X3']) {
    console.log('== ' + schema + ': purchase data on placements, swaps, a family in a generic\'s place');
    const U = await import(path.join(APP, 'ifc-util.js'));
    const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
    const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
    const N = await import(path.join(APP, 'new-model.js'));
    const E = await import(path.join(APP, 'mep/equipment.js'));
    await import(path.join(APP, 'mep/equip-more.js'));
    const M = await import(path.join(APP, 'mep-model.js'));
    const SM = await import(path.join(APP, 'mep/pipe-specs-model.js'));
    const OF = await import(path.join(APP, 'mep/oem-families.js'));
    const PT = await import(path.join(APP, 'mep/ports.js'));
    const PM = await import(path.join(APP, 'purchase-model.js'));
    const eng = await quiet(IfcModel.create)(WebIFC, null);
    const bytes0 = schema === 'IFC2X3' ? fs.readFileSync(path.join(ROOT, 'tools/detailcraft-test/fixtures/ios-steel-ifc2x3.ifc'))
      : new TextEncoder().encode(N.newBuilding({ name: 'BUY', levels: N.stackLevels(1, 3000, () => 'Level 1'), fileName: 'b.ifc', now: new Date('2026-11-24T12:00:00Z') }));
    await quiet((x) => eng.load(x))(bytes0);
    const ed = new IfcEditor(WebIFC, eng), w = () => new ModelWriter(WebIFC, ed.api, ed.mid);
    const go = (op, label) => ed.modelChange(op, { label });
    const st = ed.placer().info().storeys[0];
    const L1 = U.val(ed.api.GetLine(ed.mid, st.id, false).GlobalId);
    const gen = { ...E.equipmentItem('pump', { size: '2', system: 'chw' }), name: 'Generic pump' };
    delete gen.source_attrs;
    const prod = { ...gen, name: 'ACME P-200', maker: 'ACME', model: 'P-200', uuid: '11111111-2222-4333-8444-555555555555', version: 1,
      source_attrs: P.toSourceAttrs(P.cleanPurchase({ supplier: 'Pump Shop', partNo: 'P-200-2', price: '1250', currency: 'EUR', leadDays: '21' }).purchase) };
    const r = ed.placeItem(gen, { storey: st.id, x: 1000, y: 1000, rot: 0, itemNumber: '1', quantity: 2 });
    let pl = ed.placer().placements().find((x) => x.id === r.id);
    ok(pl && pl.purchase === null, 'a generic placed from the Library has no purchase data');
    const guid = U.val(ed.api.GetLine(ed.mid, r.id, false).GlobalId);
    go(PM.setPurchaseOp([guid], { supplier: 'Local', price: '99', currency: 'usd' }), 'buy');
    pl = ed.placer().placements().find((x) => x.id === r.id);
    ok(pl.purchase && pl.purchase.price === '99.00' && pl.purchase.currency === 'USD' && pl.purchase.supplier === 'Local', 'Set purchase data writes CadCraft_Purchase on it', JSON.stringify(pl.purchase));
    ed.undo();
    ok(ed.placer().placements().find((x) => x.id === r.id).purchase === null, 'one undo step takes it off again');
    ed.redo();
    // MW.1044: the order is kept on the placement; a keepOrderFor guid keeps what it had
    go(PM.setPurchaseOp([guid], { supplier: 'Local', price: '99', currency: 'usd', orderNo: 'PO-1', ordered: '2026-12-01', due: '2026-12-22' }), 'order');
    pl = ed.placer().placements().find((x) => x.id === r.id);
    ok(pl.purchase.orderNo === 'PO-1' && pl.purchase.due === '2026-12-22', 'the order is written on the placement and read back', JSON.stringify(pl.purchase));
    go(PM.setPurchaseOp([guid], { supplier: 'Other', price: '99', currency: 'usd' }, [guid]), 'product only');
    pl = ed.placer().placements().find((x) => x.id === r.id);
    ok(pl.purchase.supplier === 'Other' && pl.purchase.orderNo === 'PO-1' && pl.purchase.ordered === '2026-12-01', 'a placement the product data is copied to keeps its own order');
    go(PM.setPurchaseOp([guid], { supplier: 'Local', price: '99', currency: 'usd' }), 'back');
    let threw = '';
    try { go(PM.setPurchaseOp([guid], { link: 'ftp://x' }), 'bad'); } catch (e) { threw = e.key || e.message; }
    ok(threw === 'purchase.err.link', 'a link that is not http(s) is refused with its reason', threw);
    const sw = ed.swapItem(r.id, prod, { library: 'librarycraft' });
    pl = ed.placer().placements().find((x) => x.id === r.id);
    ok(sw.purchase === 'new' && pl.purchase.price === '1250.00' && pl.purchase.supplier === 'Pump Shop' && pl.equipment.Maker === 'ACME' && pl.itemNumber === '1' && Number(pl.quantity) === 2, 'swapped to the real product: its own purchase data replaces the generic\'s; number and quantity stay', JSON.stringify([sw.purchase, pl.purchase]));
    go(PM.setPurchaseOp([guid], { ...pl.purchase, price: '1180' }), 'quote');
    const upd = ed.swapItem(r.id, { ...prod, version: 2, source_attrs: {} }, { library: 'librarycraft' }, { what: 'update' });
    pl = ed.placer().placements().find((x) => x.id === r.id);
    ok(upd.purchase === 'kept' && pl.purchase.price === '1180.00', 'a newer version of the same object keeps the price that was typed', JSON.stringify([upd.purchase, pl.purchase]));
    const other = ed.swapItem(r.id, { ...gen, name: 'Other pump', uuid: '99999999-2222-4333-8444-555555555555', version: 1 }, { library: 'librarycraft' });
    ok(other.purchase === 'dropped' && ed.placer().placements().find((x) => x.id === r.id).purchase === null, 'another product without data: the old price does not stick to it');
    ed.undo();
    ok(ed.placer().placements().find((x) => x.id === r.id).purchase?.price === '1180.00', 'undo of the swap brings the price back');
    const ents = PM.purchaseEntries(w());
    ok(ents.length === 1 && ents[0].name === 'ACME P-200' && ents[0].quantity === 2 && ents[0].kind === 'library', 'the purchase list counts the placement with its quantity', JSON.stringify(ents));

    console.log('== ' + schema + ': a generic MEP pump replaced by a manufacturer\'s family, the run still fixed to it');
    M.readRuns(w());
    const pg = [...go(E.placeEquipment({ storey: L1, kind: 'pump', values: { size: '2', system: 'chw' }, x: 5000, y: 0, z: 0, rot: 0, tag: 'P-1', name: 'Pump' }), 'pump').made.keys()][0];
    const eq0 = E.readEquipment(w()).find((x) => x.guid === pg), out0 = E.portsAt(eq0).find((q) => q.name === 'out');
    go(M.placeRun({ storey: L1, kind: 'pipe', system: 'chw', mat: 'steel', cls: '40', size: '2', points: [out0.at, [out0.at[0] + 2000, out0.at[1], out0.at[2]]], ends: [{ eq: pg, port: 'out' }, null] }), 'run');
    const body = { positions: [-300, -100, 0, 300, -100, 0, 300, 100, 0, -300, 100, 0, -300, -100, 400, 300, -100, 400, 300, 100, 400, -300, 100, 400], indices: [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7] };
    const zc = out0.local.at[2];
    const famRaw = { name: 'ACME P-200 skid', maker: 'ACME', model: 'P-200', role: 'equipment', base: 'pump', body, purchase: { supplier: 'Pump Shop', price: '1250.00', currency: 'EUR', leadDays: '21' },
      ports: [{ name: 'in', x: -300, y: 0, z: zc, axis: [-1, 0, 0], size: 60.3, nominal: '2', system: 'chw', direction: 'in' }, { name: 'out', x: 300, y: 0, z: zc, axis: [1, 0, 0], size: 60.3, nominal: '2', system: 'chw', direction: 'out' }] };
    go(SM.saveFamily(famRaw), 'family');
    M.readRuns(w());
    const fam = OF.familyById('acme-p-200-skid');
    ok(fam && fam.purchase && fam.purchase.price === '1250.00', 'a family keeps its purchase data', JSON.stringify(fam?.purchase));
    const cmp = S.compareSides(S.describePlaced({ cls: 'IFCPUMP', equipment: w().readPset(eq0.id, 'CadCraft_Equipment'), ports: PT.readPorts(w()).filter((q) => q.owner === eq0.id) }), S.describeFamily(fam));
    ok(!cmp.stop && !cmp.diffs.some((d) => d.what === 'port'), 'the swap check: same connections (two 2" chilled-water ports), no stop', JSON.stringify(cmp.diffs));
    go(E.changeEquipment(pg, { kind: 'oem', values: { family: fam.id }, name: fam.name }), 'replace');
    const eq1 = E.readEquipment(w()).find((x) => x.guid === pg);
    const cls = String(ed.api.GetNameFromTypeCode(ed.api.GetLine(ed.mid, eq1.id, false).type)).toUpperCase();
    ok(eq1 && eq1.kind === 'oem' && eq1.values.family === fam.id && eq1.tag === 'P-1' && eq1.x === 5000 && eq1.id === eq0.id, 'replaced in place: same element, same tag P-1 and place, now the family', JSON.stringify(eq1 && [eq1.kind, eq1.tag, eq1.x]));
    ok(cls === (schema === 'IFC4' ? 'IFCPUMP' : 'IFCFLOWMOVINGDEVICE'), 'written as the class the family stands for', cls);
    const ports1 = PT.readPorts(w()).filter((q) => q.owner === eq1.id);
    ok(ports1.length === 2 && ports1.find((q) => q.portName === 'out')?.connectedTo, 'the run fixed to its outlet is connected to the family\'s outlet', JSON.stringify(ports1.map((q) => [q.portName, !!q.connectedTo])));
    ok(U.val(ed.api.GetLine(ed.mid, eq1.id, false).Name) === 'ACME P-200 skid', 'its name is the family\'s');
    ed.undo();
    const back = E.readEquipment(w()).find((x) => x.guid === pg);
    ok(back.kind === 'pump' && String(ed.api.GetNameFromTypeCode(ed.api.GetLine(ed.mid, back.id, false).type)).toUpperCase() === (schema === 'IFC4' ? 'IFCPUMP' : 'IFCFLOWMOVINGDEVICE'), 'undo: the generic pump again');
    ed.redo();
    const famDup = { ...famRaw, name: 'ACME V50', role: 'inline', base: 'ball', purchase: { supplier: 'Valve Shop', price: '75', currency: 'EUR' },
      ports: [{ name: 'a', x: -50, y: 0, z: 0, axis: [-1, 0, 0], size: 60.3, nominal: '2', system: 'chw' }, { name: 'b', x: 50, y: 0, z: 0, axis: [1, 0, 0], size: 60.3, nominal: '2', system: 'chw' }] };
    go(SM.saveFamily(famDup), 'valve family');
    M.readRuns(w());
    const run = M.readRuns(w())[0];
    go(M.addValve(run.guid, 600, 'gate'), 'gate');
    go(M.addValve(run.guid, 1400, 'oem', 'acme-v50'), 'family valve');
    const all = PM.purchaseEntries(w());
    const fv = all.find((x) => x.kind === 'family'), gv = all.find((x) => x.kind === 'generic'), me = all.find((x) => x.kind === 'mep');
    ok(fv && fv.name === 'ACME V50' && fv.purchase?.price === '75' + '.00' && gv && gv.valveKind === 'gate' && me && me.name, 'the list: the family valve with the family\'s price, the generic gate valve by kind and size, the pump', JSON.stringify(all.map((x) => [x.kind, x.name, x.purchase?.price])));
    // a generic valve on a run replaced by the family: same place on the run
    const v0 = M.readRuns(w())[0].valves.findIndex((v) => v.kind === 'gate');
    const s0 = M.readRuns(w())[0].valves[v0].s;
    go(M.replaceValve(run.guid, v0, 'oem', 'acme-v50'), 'replace valve');
    const vs = M.readRuns(w())[0].valves;
    ok(vs.length === 2 && vs.every((v) => v.kind === 'oem' && v.fam === 'acme-v50') && vs.some((v) => Math.abs(v.s - s0) < 1), 'the gate valve replaced by the family at the same place on the run', JSON.stringify(vs));

    console.log('== ' + schema + ': the assistant tools (product-agents.js)');
    const { productTools } = await import(path.join(APP, 'product-agents.js'));
    const T = Object.fromEntries(productTools({ ed: () => ed, apply: async (label, op) => ed.modelChange(op, { label }) }).map((d) => [d.name, d]));
    const pl0 = await T.products_list.run({});
    ok(pl0.families.length === 2 && pl0.equipment.some((x) => x.guid === pg) && pl0.valves.length === 2 && pl0.products.some((x) => x.name === 'ACME P-200'), 'products_list: the two families, the pump, the two valves, the Library product', JSON.stringify({ f: pl0.families.length, v: pl0.valves.length }));
    const g2 = [...go(E.placeEquipment({ storey: L1, kind: 'pump', values: { size: '1', system: 'chw' }, x: 9000, y: 3000, z: 0, rot: 0, tag: 'P-2', name: 'Pump' }), 'pump 2').made.keys()][0];
    const chk = await T.product_check.run({ guid: g2, family: 'acme-p-200-skid' });
    ok(!chk.same && chk.differences.some((d) => d.what === 'port' && /size/.test(d.text)), 'product_check: a 1" pump against the 2" family: the connection sizes differ, said in words', JSON.stringify(chk.differences.map((d) => d.text)));
    const rp = await T.product_replace.run({ guid: g2, family: 'acme-p-200-skid' });
    ok(rp.replaced && E.readEquipment(w()).find((x) => x.guid === g2).kind === 'oem', 'product_replace: done, with the comparison it was made with');
    let te = '';
    try { await T.product_replace.run({ guid: g2, family: 'acme-v50' }); } catch (e) { te = e.code || e.message; }
    ok(te === 'invalid_argument', 'an in-line family offered for equipment is refused', te);
    await T.purchase_set.run({ guids: [g2], purchase: { supplier: 'Pump Shop', price: '980', currency: 'EUR', leadDays: '2 weeks' } });
    const pl1 = await T.purchase_list.run({});
    ok(pl1.totals.EUR > 0 && pl1.lines.some((x) => x.guids.includes(g2) && x.row[6] === 'EUR 980.00') && pl1.longest_lead_days === 21, 'purchase_set then purchase_list: the price on the line, totals in EUR, longest lead 21 days', JSON.stringify(pl1.totals));
  }
  console.log(`purchase: ${good} ok, ${bad} failed`);
  return bad ? 1 : 0;
}
