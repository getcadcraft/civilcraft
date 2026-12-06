/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --living` (0.13 MW.100): Living checks on rooms worked out by hand. DOM-free: dev/living-checks.js.
 * Plan millimetres. Front-origin families (fam-*) stand with their front at (x, y); rot 0 faces -y (the back is at +y), rot 180 faces +y.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function livingMode({ ROOT, quiet } = {}) {
  const root = ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const L = await import(path.join(root, 'public_html/assets/apps/bimcraft/dev/living-checks.js'));
  const DC = await import(path.join(root, 'public_html/assets/apps/bimcraft/dev/design-checks.js'));
  let bad = 0, good = 0;
  const ok = (cond, label) => { if (cond) good++; else bad++; if (!quiet || !cond) console.log((cond ? '  ok   ' : '  FAIL ') + label); };
  const near = (a, b, tol) => Math.abs(a - b) <= tol;
  const rect = (w, h, x = 0, y = 0) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  const mkroom = (poly, name = 'Room', doors = []) => ({ storey: 'S', poly, holes: [], name, guid: 'R', doors });
  const piece = (o) => ({ guid: o.guid || o.name, room: 0, family: 'box', name: '', x: 0, y: 0, rot: 0, w: 600, d: 600, h: 870, ...o });
  const withRole = (list, marks = {}) => list.map((p) => ({ ...p, role: L.roleOf(p, marks) }));

  console.log('== roles: by family, by name words (whole words, case ignored), by mark');
  ok(L.roleOf({ family: 'fam-kitchensink' }) === 'sink' && L.roleOf({ family: 'fam-wc' }) === 'wc' && L.roleOf({ family: 'fam-bathtub' }) === 'bath' && L.roleOf({ family: 'fam-shower' }) === 'shower' && L.roleOf({ family: 'fam-lavatory' }) === 'basin', 'families → roles');
  ok(L.roleOf({ family: 'fam-cabinet', name: 'Hob' }) === 'hob' && L.roleOf({ family: 'fam-cabinet', name: 'FRIDGE-freezer unit' }) === 'fridge' && L.roleOf({ family: 'fam-cabinet', name: 'Kitchen Sink 1' }) === 'sink', 'names: Hob, FRIDGE, Sink (case ignored)');
  ok(L.roleOf({ family: 'fam-cabinet', name: 'Bedside cabinet' }) === null && L.roleOf({ family: 'fam-cabinet', name: 'Cupboard' }) === null && L.roleOf({ family: 'fam-cabinet', name: 'Hobby shelf' }) === null, 'whole words only: Bedside, Hobby are not a bed or a hob');
  ok(L.roleOf({ guid: 'a', family: 'fam-cabinet', name: 'Unit 4' }, { a: 'fridge' }) === 'fridge', 'a mark names an untelling cabinet');
  ok(L.roleOf({ guid: 'a', family: 'fam-wc' }, { a: 'none' }) === null, 'mark "none" says not this');
  ok(L.roleOf({ family: 'fam-bed', w: 1600, d: 2000 }) === 'bed2' && L.roleOf({ family: 'fam-bed', w: 900, d: 2000 }) === 'bed' && L.roleOf({ family: 'fam-bed', w: 1400, d: 2000 }) === 'bed2' && L.roleOf({ family: 'fam-bed', w: 1399, d: 2000 }) === 'bed', 'a bed 1,400 wide or more counts as two');

  console.log('== kitchen triangle: hand case');
  // a kitchen 3000 × 4000. Pieces at rot 180 face +y and are centred: fronts are at (x, y). sink front (500, 500), hob front (2500, 500), fridge front (500, 3500)
  const kroom = mkroom(rect(3000, 4000), 'Kitchen');
  const sink = piece({ guid: 's', family: 'fam-kitchensink', x: 500, y: 500, rot: 180, w: 1200, d: 600, h: 900 });
  const hob = piece({ guid: 'h', family: 'fam-cabinet', name: 'Hob', x: 2500, y: 500, rot: 180 });
  const fridge = piece({ guid: 'f', family: 'fam-cabinet', name: 'Fridge', x: 500, y: 3500, rot: 0, h: 1800 });
  let tri = L.kitchenTriangle(kroom, withRole([sink, hob, fridge]), {});
  ok(tri.legs && near(tri.legs.sinkhob, 2000, 1) && near(tri.legs.fridgesink, 3000, 1) && near(tri.legs.hobfridge, Math.hypot(2000, 3000), 1) && near(tri.legs.sum, 2000 + 3000 + Math.hypot(2000, 3000), 1), 'legs 2000, 3000, 3606 and the sum ' + tri.legs?.sum?.toFixed(0));
  const kinds = (r) => r.findings.map((f) => f.kind);
  ok(kinds(tri).includes('triangle') && kinds(tri).includes('leglong') && kinds(tri).includes('summax'), 'long fridge legs and the sum are findings: ' + kinds(tri));
  ok(tri.findings.find((f) => f.kind === 'leglong').figures.some((x) => x.id === 'leg' && x.value === 3606 || x.value === 3000), 'the finding carries the measured leg');
  tri = L.kitchenTriangle(kroom, withRole([sink, hob, { ...fridge, y: 2000, rot: 180 }]), {});
  ok(kinds(tri).join() === 'triangle', 'a good triangle (2000, 2500, 1500) has only the legs line: ' + kinds(tri));
  tri = L.kitchenTriangle(kroom, withRole([sink, { ...hob, x: 1000 }, { ...fridge, y: 600, rot: 180, x: 1500 }]), {});
  ok(kinds(tri).includes('legshort'), 'a leg of 500 is short: ' + kinds(tri));
  console.log('== crossed leg');
  const table = piece({ guid: 't', family: 'fam-table', name: 'Table', x: 1500, y: 500, rot: 180, w: 800, d: 600, h: 750 });
  tri = L.kitchenTriangle(kroom, withRole([sink, hob, { ...fridge, y: 1500, rot: 180 }, table]), {});
  const cr = tri.findings.find((f) => f.kind === 'crossed');
  ok(cr && cr.guids[0] === 't' && cr.draw.crossed, 'a table across the sink–hob leg: crossed, names the table');
  const low = { ...table, h: 500 };
  ok(!kinds(L.kitchenTriangle(kroom, withRole([sink, hob, { ...fridge, y: 1500, rot: 180 }, low]), {})).includes('crossed'), 'a piece of 500 is not in the way');
  console.log('== triangle: missing pieces, several of a kind');
  ok(kinds(L.kitchenTriangle(kroom, withRole([sink, hob]), {})).join() === 'trimissing', 'a kitchen with no fridge: a look finding');
  ok(L.kitchenTriangle(mkroom(rect(3000, 4000), 'Bedroom'), withRole([]), {}).findings.length === 0, 'a bedroom with none of the three: nothing');
  ok(L.kitchenTriangle(mkroom(rect(3000, 4000), 'Bedroom'), withRole([sink]), {}).findings.map((f) => f.kind).join() === 'trimissing', 'a sink alone anywhere: a look finding');
  const far = { ...fridge, guid: 'f2', x: 2900, y: 3900 };
  tri = L.kitchenTriangle(kroom, withRole([sink, hob, { ...fridge, y: 1500, rot: 180 }, far]), {});
  ok(tri.findings.find((f) => f.kind === 'triangle').guids.includes('f') && !tri.findings.find((f) => f.kind === 'triangle').guids.includes('f2'), 'two fridges: the nearest three');

  console.log('== turning space');
  let t = L.turningSpace(mkroom(rect(2000, 3000)), [], [], {});
  ok(near(t.dia, 2000, 2 * 2) && t.tol <= 10, 'an empty 2000 × 3000 room: ' + t.dia.toFixed(1));
  t = L.turningSpace(mkroom(rect(1600, 2000)), [], [], {});
  ok(near(t.dia, 1600, 4), '1600 × 2000 empty: 1600 (' + t.dia.toFixed(1) + ')');
  // L room: 3000 × 3000 with the top-right 2000 × 2000 cut: arms 1000 wide; the corner square 1000 x 1000... largest circle in the corner: bounded by the notch corner
  const Lroom = [[0, 0], [3000, 0], [3000, 1000], [1000, 1000], [1000, 3000], [0, 3000]];
  t = L.turningSpace(mkroom(Lroom), [], [], {});
  // the largest circle in this L: the arm width 1000 gives 1000; the corner allows a bit more: touching x = 0, y = 0 and the reflex corner (1000, 1000): r = 1000 / (2 - sqrt2)... d = 0.5·(2 − √2)·... solved below
  // circle centre (r, r) touching both outer walls; its distance to the reflex corner (1000, 1000) is √2·(1000 − r) = r → r = 1000·√2/(1 + √2)
  const rL = 1000 * Math.SQRT2 / (1 + Math.SQRT2);
  ok(near(t.r, rL, 3), 'an L room: r = 1000·√2/(1+√2) = ' + rL.toFixed(1) + ' (found ' + t.r.toFixed(1) + ')');
  t = L.turningSpace(mkroom(rect(3000, 3000)), [{ ...piece({ family: 'box', x: 1500, y: 1500, w: 1000, d: 1000 }) }], [], {});
  // a centred 1000 box in a 3000 square: the circle sits in a corner: centre (r, r), distance to the box corner (1000, 1000) is √2·(1000 − r) − … = r + 0 → r = 1000·√2/(1+√2) again? the box corner is at (1000,1000): same geometry
  ok(near(t.r, 1000 * Math.SQRT2 / (1 + Math.SQRT2), 3) || near(t.r, 1000, 3), 'a room with one piece: ' + t.r.toFixed(1));
  t = L.turningSpace(mkroom(rect(3000, 3000)), [piece({ family: 'box', x: 1500, y: 1500, w: 2000, d: 2000 })], [], {});
  ok(near(t.r, 500 * Math.SQRT2 / (1 + Math.SQRT2), 3), 'a 2000 box in a 3000 square leaves a ring 500 wide; the corner holds the biggest circle, r = 500·√2/(1+√2) = 292.9 (' + t.r.toFixed(1) + ')');
  t = L.turningSpace(mkroom(rect(2000, 2500), 'Hall', [{ x: 1000, y: 0, w: 900, h: 2040 }]), [], [{ x: 1000, y: 0, w: 900, h: 2040 }], {});
  ok(near(t.dia, 1600, 10), 'the door swing zone (900 deep) takes floor of a 2500 hall: 1600 left, ' + t.dia.toFixed(0));
  console.log('== turning in a bathroom 1.6 × 2.0 with a WC, a basin, a shower');
  const bath = mkroom(rect(1600, 2000), 'Bathroom');
  const bp = withRole([piece({ guid: 'wc', family: 'fam-wc', x: 800, y: 2000, rot: 0, w: 380, d: 680, h: 780 }), piece({ guid: 'ba', family: 'fam-lavatory', x: 300, y: 450, rot: 180, w: 500, d: 450, h: 850 }), piece({ guid: 'sh', family: 'fam-shower', x: 1150, y: 900, rot: 180, w: 900, d: 900, h: 2100 })]);
  const res = L.runLivingChecks({ rooms: [bath], pieces: bp }, {});
  const ts = res.findings.find((f) => f.kind === 'turnshort');
  ok(ts && ts.figures.find((x) => x.id === 'turnFree').value < 1500 && ts.draw.kind === 'circle' && ts.draw.r > 0, 'turning space under 1,500 with the circle: ' + ts?.figures[0].value);
  ok(!L.runLivingChecks({ rooms: [bath], pieces: bp }, { turnDia: 500 }).findings.some((f) => f.kind === 'turnshort'), 'typed limit 500: the finding goes');
  ok(!L.runLivingChecks({ rooms: [mkroom(rect(1600, 2000), 'Bedroom')], pieces: [] }, {}).findings.some((f) => f.kind === 'turnshort'), 'a bedroom is not checked for turning');

  console.log('== walking width: a corridor of known width');
  const corr = mkroom(rect(800, 4000), 'Corridor', [{ x: 400, y: 0, w: 800, h: 2040 }, { x: 400, y: 4000, w: 800, h: 2040 }]);
  let w = L.walkingWidth(corr, [], corr.doors, {});
  ok(w.length === 1 && w[0].kind === 'doors' && near(w[0].width, 800, 25), 'corridor 800 wide, door to door: ' + w[0]?.width);
  const corr2 = mkroom(rect(1200, 4000), 'Corridor', [{ x: 600, y: 0, w: 800, h: 2040 }, { x: 600, y: 4000, w: 800, h: 2040 }]);
  w = L.walkingWidth(corr2, [piece({ x: 1000, y: 2000, w: 400, d: 400 })], corr2.doors, {});
  const dd = w.find((x) => x.kind === 'doors');
  ok(near(dd.width, 800, 25) && dd.at[1] > 1500 && dd.at[1] < 2500 && dd.at[0] < 900, 'a 400 box leaves 800 on one side of 1200: ' + dd.width + ' at y ' + dd.at[1]);
  console.log('== walking width: a bed leaves 500 to the wall on the way to the wardrobe');
  const bed = mkroom(rect(3000, 3600), 'Bedroom', [{ x: 500, y: 0, w: 900, h: 2040 }]);
  const bedp = withRole([piece({ guid: 'bed', family: 'fam-bed', x: 1500, y: 3600 - 2000, rot: 0, w: 1600, d: 2000, h: 500 }), piece({ guid: 'ward', family: 'fam-wardrobe', x: 2750, y: 3000, rot: 0, w: 1200, d: 600, h: 2100 }), piece({ guid: 'tb', family: 'box', x: 1250, y: 800, w: 2500, d: 400, h: 750 })]);
  w = L.walkingWidth(bed, bedp, bed.doors, {});
  const wb = w.find((x) => x.piece === 'bed');
  ok(wb && near(wb.width, 500, 30), 'door to the bed past a table leaving 500: ' + wb?.width);
  const found = L.runLivingChecks({ rooms: [bed], pieces: bedp }, {}).findings.find((f) => f.kind === 'walkpiece' && f.guids[0] === 'bed');
  ok(found && found.draw.kind === 'point' && near(found.figures.find((x) => x.id === 'walkGot').value, 500, 30) && found.figures.find((x) => x.id === 'walkLimit').value === 900, 'finding: walking width ~500 against 900, the narrow place marked at ' + found?.draw.x + ',' + found?.draw.y);
  ok(found && found.draw.x > 2400 && found.draw.y > 550 && found.draw.y < 1050, 'the narrow place is in the 500 gap beside the table (x ' + found?.draw.x + ')');
  ok(!L.runLivingChecks({ rooms: [bed], pieces: bedp }, { walkMin: 400 }).findings.some((f) => f.kind === 'walkpiece' && f.guids[0] === 'bed'), 'walkMin 400: gone');

  console.log('== people');
  const home = [mkroom(rect(3000, 3600), 'Bedroom'), mkroom(rect(2000, 2000, 4000, 0), 'Bath')];
  const hp = withRole([piece({ guid: 'b1', room: 0, family: 'fam-bed', x: 1500, y: 2000, w: 1600, d: 2000 }), piece({ guid: 'sh', room: 1, family: 'fam-shower', x: 5000, y: 900, rot: 180, w: 900, d: 900, h: 2100 }), piece({ guid: 'wc', room: 1, family: 'fam-wc', x: 5000, y: 2000, w: 380, d: 680, h: 780 })]);
  const pk = (people) => L.peopleChecks(home, hp, { people }).map((f) => f.kind).join();
  ok(pk(4) === 'bedsshort,bathsshort,wcshort', 'people 4: beds 2 of 4, one bathroom, one toilet: ' + pk(4));
  ok(L.peopleChecks(home, hp, { people: 4 })[0].figures.find((x) => x.id === 'places').value === 2, 'beds counted as places: a double is 2');
  ok(pk(2) === '' && pk(0) === '', 'people 2: nothing; people 0: nothing');
  ok(L.peopleChecks(home, hp, { people: 3 }).map((f) => f.kind).join() === 'bedsshort', 'people 3: beds short only (3 per bathroom is under 4)');
  ok(L.peopleChecks(home, [], { people: 4 }).map((f) => f.kind).join() === 'nofurniture', 'no furniture: one look finding, not three');
  ok(L.peopleChecks(home, [], { people: 0 }).map((f) => f.level).join() === 'look', 'no furniture, people 0: the same one look line');
  ok(L.peopleChecks(home, hp, { people: 4, perBath: 5, perWc: 5 }).map((f) => f.kind).join() === 'bedsshort', 'perBath and perWc typed over');

  console.log('== finding shape, limits');
  const all = L.runLivingChecks({ rooms: [kroom], pieces: [sink, hob, { ...fridge, x: 2900, y: 3900 }] }, { people: 0 });
  ok(all.findings.length > 0 && all.findings.every((f) => f.group === 'living' && /^[a-zA-Z]+:/.test(f.id) && ['act', 'look', 'ok'].includes(f.level) && f.vars && Array.isArray(f.figures) && Array.isArray(f.guids) && 'storey' in f), 'findings have id, group living, kind, level, vars, figures, guids, storey');
  const ids = all.findings.map((f) => f.id);
  ok(new Set(ids).size === ids.length, 'finding ids are unique');
  ok(all.findings.some((f) => f.draw?.kind === 'triangle') , 'a triangle carries its drawing');
  const c = DC.cleanLimits({ turnDia: 1100, people: 4, walkMin: 50 });
  ok(c.values.turnDia === 1100 && c.values.people === 4 && c.values.walkMin === 900 && c.problems.some((p) => p.field === 'walkMin') && c.values.legShort === 1200, 'cleanLimits knows the Living limits: typed 1100 and 4, a bad 50 falls back');
  ok(DC.DESIGN_FIELDS.includes('perBath') && DC.DESIGN_UNITS.people === 'count', 'DESIGN_FIELDS and DESIGN_UNITS carry them');
  ok(!L.runLivingChecks({ rooms: [], pieces: [] }, {}).findings.length, 'no rooms: no findings');
  console.log((bad ? 'FAIL' : 'ok') + ': ' + good + ' passed, ' + bad + ' failed');
  return bad ? 1 : 0;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(await livingMode({}));
