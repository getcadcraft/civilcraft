#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * cs-ts-part-test.mjs — MW.1096: the object `part` of a TypeScript script (cs-ts-part.js). The records each call makes, the
 * handles written as $step, the 200 limit, the refusals by name, and the check's findings (types for `part`).
 *   timeout 120 node tools/partcraft-test/cs-ts-part-test.mjs
 */
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = pathToFileURL(path.join(REPO, 'public_html/assets/apps/partcraft/dev/')).href;
const { makeRuntime } = await import(DEV + 'cs-all.js');
const { dtsFor } = await import(DEV + 'cs-ts-types.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const run = async (src, opts = {}) => { let out = ''; const rt = makeRuntime({ onPrint: (t) => { out += t; } }); const r = await rt.run(src, { lang: 'ts', file: 'a.ts', typeCheck: opts.check === true, partApplies: opts.apply !== false }); return { r, out }; };

const GOAL = `const s = part.sketch('top');
s.rect(0, 0, 60, 40);
const plate = part.extrude(s, 6, { name: 'Plate' });
const h = part.hole({ on: plate, face: 'end', at: [10, 10], diameter: 5 });
part.pattern(h, { kind: 'linear', count: 3, step: [20, 0] });
part.fillet({ where: 'vertical', radius: 3 });
`;
{
  const { r } = await run(GOAL);
  const p = r.partSteps;
  ok(p.length === 6, 'six records: ' + p.length);
  ok(p[0].tool === 'sketch_add' && p[0].args.plane === 'top' && p[0].args.entities[0].type === 'rect' && p[0].args.entities[0].width === 60, 'sketch record');
  ok(p[1].tool === 'feature_add' && p[1].args.kind === 'extrude' && p[1].args.inputs.sketch.$step === 1 && p[1].args.inputs.depth === 6 && p[1].args.name === 'Plate', 'extrude record points at the sketch by $step');
  ok(p[2].tool === 'sketch_add' && p[2].args.plane.$step === 2 && p[2].args.plane.face === 'end' && p[2].args.entities[0].at[0] === 10, 'hole sketch sits on the end face of step 2');
  ok(p[3].args.kind === 'hole' && p[3].args.inputs.d === 5 && p[3].args.inputs.sketch.$step === 3 && p[3].args.inputs.through === true, 'hole record');
  ok(p[4].args.kind === 'lpattern' && p[4].args.inputs.seeds[0].$step === 4 && p[4].args.inputs.dir === 'x' && p[4].args.inputs.spacing === 20 && p[4].args.inputs.count === 3, 'pattern record');
  ok(p[5].args.kind === 'fillet' && p[5].args.inputs.edgeRule === 'vertical' && p[5].args.inputs.r === 3, 'fillet record by rule');
  ok(p.every((x, i) => x.n === i + 1 && x.line > 0), 'numbers and lines: ' + p.map((x) => x.line));
  ok(p[1].line === 3 && p[5].line === 6, 'lines of the calls: ' + p.map((x) => x.line).join());
}
{ // a failed script gives nothing; a script that never names part has no list
  const a = await run("part.sketch('top').rect(0,0,1,1); throw new Error('no');");
  ok(!a.r.ok && a.r.partSteps === undefined, 'a failed run returns no steps');
  const b = await run('const x = 1 + 2; print(x);');
  ok(b.r.ok && b.r.partSteps === undefined && b.out.trim() === '3', 'a script without part runs as before');
}
{ // refusals by name, with the line
  const a = await run("const s = part.sketch('top');\ns.rect(0,0,5,5);\npart.extrude(s, 5, { depht: 3 });");
  ok(!a.r.ok && /depht/.test(a.r.error.message) && a.r.error.line === 3, 'unknown option refused with its line: ' + JSON.stringify(a.r.error));
  const b = await run("const s = part.sketch('top');\nconst e = part.extrude(s, 5);\ns.rect(0,0,1,1);");
  ok(!b.r.ok && b.r.error.line === 3, 'a finished sketch takes no more calls');
  const c = await run("part.extrude(5, 5);");
  ok(!c.r.ok, 'extrude of a number refused');
  const d = await run("const s = part.sketch('top'); s.circle(0,0,-1);");
  ok(!d.r.ok, 'negative radius refused');
  const e = await run("const s = part.sketch('top'); s.rect(0,0,5,5); const p = part.extrude(s, 5); part.pattern(p, { count: 3, step: [1, 2] });");
  ok(!e.r.ok, 'a step along two axes refused');
}
{ // the 200 limit
  const a = await run("const s = part.sketch('top'); for (let i = 0; i < 199; i++) s.point(i, 0); s.finish();\nfor (let i = 0; i < 200; i++) part.fillet({ where: 'vertical', radius: 1 });");
  ok(!a.r.ok && /200/.test(a.r.error.message), 'more than 200 records refused: ' + JSON.stringify(a.r.error));
  const b = await run("for (let i = 0; i < 200; i++) part.sketch('top');");
  ok(b.r.ok && b.r.partSteps.length === 200, 'exactly 200 records are fine');
}
{ // generic add, mirror, chamfer, shell, revolve, circular pattern
  const { r } = await run(`const s = part.sketch('front'); s.circle(0, 0, 5, { name: 'c' }); s.dim('diameter', ['c'], 10);
const b = part.revolve(s, { angle: 180 });
const m = part.mirror([b], { plane: 'right' });
part.chamfer({ edges: [['f1.end', 'f1.side:L1']], distance: 1 });
part.shell({ where: 'top', thickness: 2 });
part.pattern(b, { kind: 'circular', count: 4, axis: 'y' });
part.add('plane', { offset: 5 }, { name: 'P' });`);
  ok(r.ok, 'misc run: ' + JSON.stringify(r.error));
  const p = r.partSteps || [];
  ok(p[0].args.dimensions[0].type === 'diameter' && p[0].args.entities[0].name === 'c', 'dimension and entity name');
  ok(p[1].args.kind === 'revolve' && p[1].args.inputs.angle === 180, 'revolve');
  ok(p[2].args.kind === 'mirror' && p[2].args.inputs.seeds[0].$step === 2 && p[2].args.inputs.plane === 'right', 'mirror');
  ok(p[3].args.inputs.edges[0].faces[1] === 'f1.side:L1' && p[3].args.inputs.d === 1, 'chamfer by face names');
  ok(p[4].args.inputs.faceRule === 'top' && p[4].args.inputs.t === 2, 'shell by rule');
  ok(p[5].args.kind === 'cpattern' && p[5].args.inputs.axis === 'y', 'circular pattern');
  ok(p[6].args.kind === 'plane' && p[6].args.name === 'P', 'part.add');
}
{ // any other run: one line, no steps
  const a = await run(GOAL, { apply: false });
  ok(a.r.ok && a.r.partSteps === undefined && /Script workspace/.test(a.out) && /6 steps/.test(a.out) && a.out.trim().split('\n').length === 1, 'a run that is not the Script workspace prints one line: ' + a.out);
}
{ // a variable named part still wins; part() still the tool when the host has one
  const { r } = await run("const part = { sketch: 5 }; print(part.sketch);");
  ok(r.ok && r.partSteps === undefined, 'a variable named part wins');
}
{ // the check knows part and its options
  const good = await run(GOAL, { check: true });
  ok(good.r.ok, 'the goal passes the check: ' + JSON.stringify(good.r.error));
  const bad = await run("const s = part.sketch('top');\ns.rect(0,0,60,40);\nconst p = part.extrude(s, 6);\npart.hole({ on: p, face: 'end', at: [1, 1], diametre: 5 });", { check: true });
  ok(!bad.r.ok && bad.r.error.line === 4 && /diametre/.test(bad.r.error.message), 'a misspelled option stops the check at its line: ' + JSON.stringify(bad.r.error));
  const text = dtsFor([]);
  for (const n of ['sketch(', 'extrude(', 'hole(', 'pattern(', 'fillet(']) ok(text.includes(n), 'partcraft.d.ts lists ' + n);
}
console.log(`cs-ts-part-test: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
