# lib/fluidpower3d — Fluid power 3D engine (FX.766)

Host-free engine for the Fluid power 3D add-on: hoses, bent tube with a bend list, manifold blocks, the link to the fluid power diagram, and the
schedules. DOM-free ES modules, no I/O. Lengths mm, angles degrees at the edges (radians inside), pressure Pa gauge, 64-bit numbers. This folder is
canonical; the add-on carries copies written only by `tools/fluidpower3d/sync.mjs`. Import from `index.js`.
Tests: `node bin/test-fluidpower3d.mjs [--verbose]`. The API with every data shape is in `docs/0.13-fx/fluid3d-engine.md`; this file is the short map.

A drafting aid, not an engineering approval: have the design reviewed by an engineer. Tables here are generic example values, not any maker's data,
and are "not checked against the standard" (SAE J517 / ISO 18752 hose classes, SAE J1273 practice, ISO 1219).

| File | What |
|---|---|
| `source.js` | `readCircuit` (plain v1 circuit or link wrapper), `circuitHash`, `expectedSegments`, `SHAFT_PORTS` |
| `tables.js` | example hose types, end fittings, tube sizes and materials; `defaultTables()` |
| `hose.js` | `fittingFrame`, `hoseShape`, `hoseRecord`, `hoseBuild`, `offsetAngle`, `workingPressure` |
| `tube.js` | `tubeFromPoints` (bend list YBC / LRA), `ybcToPoints`, `tubeCenterline`, `tubePolygonal`, `routeTube`, `tubeRecord` |
| `router.js` | the one import of the harness router (`../harness3d/route.js`, copied read only by the sync) |
| `manifold.js` | `manifoldCheck`, `manifoldCsg`, `manifoldStart`, `manifoldRecord` (exact cylinder + cone geometry, GJK) |
| `link.js` | `FluidLink`: what the diagram and the 3D model still owe each other |
| `stroke.js` | `hoseStrokeCheck` (retracted / mid / extended), `strokeMm`, `simulatedOf` |
| `schedules.js` | hose schedule, bend list, tube summary, drill list, plug list, parts list, `toCsv`, `toSvg` |
| `geom.js`, `words.js` | vector and distance helpers; English texts `fp3d.*` and the problem shape |

## What is and is not computed

* A hose centre line is a DRAWN SHAPE of the chosen length (two straights and a Hermite curve; leftover length is a droop along -Z). It is not a deflection under gravity.
* Springback is only a number the person enters; without it "Bend to" says "not computed". Tube stretch, wall thinning and length change under pressure are not computed
  (the movement allowance is an editable example, default 2 %).
* Manifold drill distances and wall thicknesses are exact for the shapes (cylinder + 118 degree cone); the break-through width of two meeting drills is an estimate; the
  wall-thickness line (`t = p D / 2 S`) is an aid, not a pressure vessel calculation. No automatic gallery routing.

## Stored property sets (what the host writes on the IFC objects)

* `CadCraft_FluidLink`: `Circuit`, `Hash`, `Role` (component | hose | tube | manifold), `Part`, `Net`, `PortMap` (JSON).
* `CadCraft_FluidCircuit` on the group "Fluid power circuit": `Format`, `Id`, `Hash`, `LinkedAt`, `Json1..n` (circuit text in chunks of at most 30 000 characters).
* `CadCraft_Hose`, `CadCraft_BentTube`, `CadCraft_Manifold`: the `props` of `hoseRecord`, `tubeRecord`, `manifoldRecord`.
