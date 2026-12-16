/* SPDX-License-Identifier: Apache-2.0 */
/** step-names-fixture.mjs — STEP files with named solids, made from the fixtures (MW.792: Open many STEP › Part names). */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const FIX = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../fixtures/step');
const text = (n) => fs.readFileSync(path.join(FIX, n), 'latin1');

/** box.step with its solid copied 200 mm along x into the same product: one product, two solids named a and b. */
export function twoSolids(a, b) {
  const src = text('box.step');
  const inside = (n) => +n >= 15 && +n <= 344;   // the solid's own records
  const copy = [...src.matchAll(/^#(\d+) = [\s\S]*?;[ \t]*\r?$/gm)].filter((m) => inside(m[1])).map((m) => m[0]
    .replace(/#(\d+)/g, (x, n) => (inside(n) ? '#' + (+n + 100000) : x))
    .replace(/CARTESIAN_POINT\(''\s*,\s*\(\s*([^,()]+),([^,()]+),([^,()]+)\)\)/, (x, px, py, pz) => `CARTESIAN_POINT('',(${(parseFloat(px) + 200).toFixed(6)},${py},${pz}))`)).join('\n')
    .replace("#100015 = MANIFOLD_SOLID_BREP('',", `#100015 = MANIFOLD_SOLID_BREP('${b}',`);
  return new TextEncoder().encode(src.replace('(#11,#15),#345', '(#11,#15,#100015),#345')
    .replace("#15 = MANIFOLD_SOLID_BREP('',#16);", `#15 = MANIFOLD_SOLID_BREP('${a}',#16);`)
    .replace(/ENDSEC;\s*END-ISO-10303-21;/, () => copy + '\nENDSEC;\nEND-ISO-10303-21;\n'));
}

/** assembly.step (Plate once, Peg twice) with its two solids named. */
export function namedAssembly(plate, peg) {
  let n = 0;
  return new TextEncoder().encode(text('assembly.step').replace(/MANIFOLD_SOLID_BREP\(''/g, () => `MANIFOLD_SOLID_BREP('${[plate, peg][n++]}'`));
}
