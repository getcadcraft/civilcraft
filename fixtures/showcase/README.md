# Showcase models (ours, CC0) — open these for screenshots instead of rebuilding demo content

- `bimcraft-house.ifc` (IFC4, ~700 KB): "Maple Street house", drawn in BimCraft 0.5 via File › New building (2 levels): L-shaped one-story ranch, 2×6 exterior + 2×4 interior walls, 5 rooms, entry door with sidelites, garage door, French doors, 4 interior doors, picture + 8 double-hung windows, 6/12 hip roof with fascia/soffit (on Level 2), 3/12 porch roof plane on 3 posts, slab-on-grade foundation, terrain from a made-up survey with building pad, driveway, walk and porch patio; walls painted Red brick, roofs Gray asphalt shingles.
- Opens in BimCraft (`/use/bimcraft`, 0.5+): Choose a file. Shot used: 1920 × 1080, model theme, signed out, 3D view framed on the walls + roof (`viewer.keyBounds`) from direction (0.7, 0.32, 1) (south-east, viewer Y up, +Z = south) at ~0.97 × the fit distance, target 10 % of the height below centre; picture window picked (Properties), left panel scrolled to Model tree.
- `cadcraft-sample-house.dwg` / `.dxf` and `cadcraft-sample-asbuilt.dwg` / `.dxf` (CadCraft, 0.6 DF.9; CC0): byte-identical
  copies of CadCraft's sample drawings (`public_html/assets/apps/cadcraft/dev/samples/`, made once by
  `tools/cadcraft-test/make-samples.mjs`). Shots: open `cadcraft-sample-house.dwg` in /lab/cadcraft (paper theme), sheet tab
  **A-101 FLOOR PLAN** for a sheet, or the Model tab after Extents for the whole set; `cadcraft-sample-asbuilt.dwg`, sheet
  **AB-101 AS-BUILT PLAN**, for scan points, revision clouds and dimensions in two units.
- `bimcraft-house-turned.ifc` (IFC4, ~700 KB; CC0; 0.6 bim-fixes_PART_2, DC.57): the same house with the whole site turned 30°
  and moved to map-sized coordinates (417 598 m E, 78 717 m N), as a model on survey / shared coordinates arrives. Made once by
  `node tools/bimcraft-test/make-turned-showcase.mjs` from `bimcraft-house.ifc` (only the site placement #19 changes; `--check`
  compares). Shots: open it in /lab/bimcraft; with Settings › BimCraft › A building turned in its site = Square to the
  building (the start) Top and the section box run along its walls.
- `cadcraft-sample-house-rev-B.pdf` / `cadcraft-sample-house-rev-C.pdf` (4 ARCH D sheets each, CadCraft 0.6 plot; CC0; video
  07): the sample house published from `/use/cadcraft` (Plot › All sheets in one PDF) as "REV B" (dated 2026-10-05), then
  again as "REV C" (2026-10-19) after three changes on A-101: the bath wall moves 2'-0" into Bedroom 2 (bath door with it),
  a closet ("CL") is added in Bedroom 1, and Bedroom 2's south window is removed. Made once by
  `videos/07-compare/make-revisions.mjs` (refuses to overwrite). For MarkupCraft compare and slip-sheet shots.
- `bimcraft-clash.ifc` (IFC4, ~1 MB; CC0; videos/06-clash, 2026-10-19): `bimcraft-house.ifc` opened in /use/bimcraft 0.6,
  Draw › Level 2 › Build › Framing › one click on the roof (stick framing: 173 members, 37 beams incl. ceiling joists), then
  Build › Pipe, 3" domestic cold water at 70 mm above Level 2, three clicks (1500,9500) → (12500,9500) → (12500,6500) mm,
  Enter, Save as IFC. Made once in the app. Clash check Pipe segments against Beams (0.01 m) → 28 clashes, each pipe ×
  ceiling joist. For clash / BCF / 4D shots.
- `civilcraft-sample-site-nad27.csv` (CC0; video 11): CivilCraft's built-in sample site (`civilcraft/0.6/sample-site.csv`, NAD83 /
  California zone 6 ftUS, EPSG:2230) converted by PROJ 9.5.1 to NAD27 / California zone VI (EPSG:26746) through PROJ's own
  NADCON5 pick (NAD27 to NAD83 (7), `us_noaa_nadcon5_nad27_nad83_1986_conus.tif`); elevations unchanged. 276 points. Made
  once by `videos/11-coordinates/make-fixtures.py`. Shots: open in /use/civilcraft, GIS › Coordinates → 26746, add the grid
  file, convert to 2230.
- `civilcraft-sample-lidar.laz` (CC0; video 11): a made-up LiDAR scan over the same site, LAZ 1.4 format 6, NAD83 / UTM 11N
  (EPSG:26911, metres, no vertical unit), 160,000 points (ground 141,710 from the sample's survey points, low/high
  vegetation, unclassified). Same script. Opens in CivilCraft through the LiDAR import dialog (pick Meters).
- `modelcraft-house.modelcraft` (CC0; 0.7 RN.1, session `render`): the small house of ModelCraft's render tests — slab, walls
  painted `mat:brick-red`, a red gable roof, a window set to the Glass look, a door, a tree — with the Render dialog's settings
  (High quality, Good) saved in it. Made once by `node tools/modelcraft-test/browser-render.mjs` (§ WebGPU; it writes the file
  only when it is missing). Shots / video: open it in /lab/modelcraft, Export › Render a picture… › Render.
- `modelcraft-materials.modelcraft` (CC0; 0.7 MT.1/MT.2, session `materials`): the same house with four node materials of its own —
  Brick wall (Bricks + noise, bump from the bricks' height), Oak floor (Tiles × Wood planks, a light clear coat), Slate roof (Tiles +
  noise, bump), Painted door (Wood, clear coat) — painted on Walls, Slab, Roof and Door; all box-mapped. Made once by
  `node tools/shading-test/make-showcase.mjs` (refuses to overwrite; `--check` compares). Shots / video: open it in /lab/modelcraft,
  Workspace › Shading, pick a material in the panel.
- `modelcraft-print.modelcraft` (CC0; 0.7 LC.21, session `print-07`): six placements in a row, millimetres — Bridge (two legs and a
  span 30 mm up), Bracket (a 0.6 mm fin on a 4 mm base), Ball (a 40 mm sphere), Box + Round hole (a Beginner box with a round hole
  through it, not grouped), Broken box (a 30 mm cube with no bottom and its top turned over). Made once by
  `node tools/modelcraft-test/make-print-showcase.mjs` (refuses to overwrite; `--check` compares). Shots / video: open it in
  /lab/modelcraft, Zoom extents, select a part, Export › Check for 3D printing… › Print tools: Supports preview on the Bridge, Wall
  thickness on the Bracket, Hollow on the Ball, Repair on the Broken box; the Beginner style's Group on the Box and the hole.
- `modelcraft-split.modelcraft` (CC0; 0.8 SU.929, session `sx-split`): two parts too big for a 220 mm bed, millimetres — Cube (a
  300 mm Beginner box) and Column (a Beginner cylinder 120 mm across, 360 mm tall). Made once by
  `node tools/modelcraft-test/make-split-showcase.mjs` (refuses to overwrite; `--check` compares). Shots / video: open it in
  /lab/modelcraft, select a part, Export › Check for 3D printing… › Print tools › Split for printing.
- `cadcraft-pdf-underlay.dwg` + `kitchen-plan-sheet.pdf` (0.7, session cad-bugs): a DWG with the kitchen plan PDF attached as an underlay at true size. Open the DWG, type `PDF` and pick `kitchen-plan-sheet.pdf` (the drawing keeps only the file's name) to show it.
- `partcraft-bracket.stl` (binary STL, ~27 KB; CC0, ours; 0.7 D7.49, session part-08): a 60 × 40 × 20 mm bracket (Z up) with two
  Ø10 through holes and a 20 × 20 × 10 boss, one triangle of its top left out on purpose. Made once by
  `node tools/partcraft-test/make-mesh-showcase.mjs` (refuses to overwrite; `--check` compares). Shots: open it in /lab/partcraft
  (Open or drop): the dialog says "1 hole filled" and that it closes; Open as a body → Imported1, its flat faces to sketch on.
- `partcraft-four-bar.partcraft-asm.json` (PartCraft assembly; CC0, ours; 0.7 D7.40, session part-08): a crank-rocker four-bar
  linkage of flat bars (ground 100, crank 30, coupler 110, rocker 80 mm between hole centres), four revolute joints, saved closed
  with the crank at 60°. Made once by `node tools/partcraft-test/make-linkage-showcase.mjs` (refuses to overwrite; `--check`
  compares). Shots: open it in /lab/partcraft, select Revolute1 and drag its Angle slider: the linkage follows.
- `partcraft-frame.partcraft.json` (PartCraft part; CC0, ours; 0.7 D7.50, session part-08): a welded table frame — a 900 × 500 top
  on a plane 750 up and four legs drawn on two front planes — as one Structural member of HSS2x2x1/4, mitred, 6 mm caps on the
  feet; a crossbar sketch (Sketch4) left unticked. Made once by `node tools/partcraft-test/make-frame-showcase.mjs` (refuses to
  overwrite; `--check` compares). Shots: open it in /lab/partcraft, select Member1 (the cut list is in the panel), tick Sketch4.
- `step-plate-and-pegs.step` (STEP AP214, ~23 KB; CC0, ours; 0.7 D7.26, session part-08): a 100 × 40 × 10 mm plate with two
  pegs placed on it (one part placed twice, one turned 30°), written by OpenCascade as a black box — a copy of
  `fixtures/step/assembly.step` (`tools/step-test/make-fixtures.mjs`). Shots: open it in /lab/partcraft (Open: "AP214 file: 2 solids…
  3 parts placed in the file come in where they stand", Open as a body), Import it in /lab/modelcraft (three meshes in a group
  "step-plate-and-pegs") and Open it in /lab/bimcraft (three elements on the storey "STEP").
- `partcraft-four-bar.partcraft-manual.json` (PartCraft manual, format partcraft-manual v1; CC0, ours; 0.7 TP.12, session
  illustrate): a manual of `partcraft-four-bar.partcraft-asm.json` — part numbers FB-100…130 in aluminium, views Assembled
  (balloons 1–4, the parts list), Exploded (bars pulled out along the pivots, trails, a Crank label, a turn arrow) and Pivot detail
  (the magnifier), a two-step instructions document and an animation (Assembled → Exploded as camera stops). Made once by
  `node tools/partcraft-test/make-illustrate-showcase.mjs` (refuses to overwrite; `--check` compares). Shots: /lab/partcraft,
  Workspace › Illustrate, Open, this file; click the views; Export › PDF or the interactive file. The views have no thumbnails
  until Update view is clicked on each (made in Node, no renderer).
- `civilcraft-site-massing.civilcraft.json` (CC0; 0.7 LC.1, session `massing`): "Hillside lot study", CivilCraft's sample site (276 points, US survey
  feet) with the project's coordinate system SET to the one its numbers are in, NAD83 / California zone 6 ftUS (EPSG:2230) — the garden file has
  none, and no owner site file with one was in `testfiles/`, so this one is built. A 180 × 200 ft lot (the south line is the street), Block A (a bar,
  3 floors, stepped base) and Block B (an L, 2 floors, podium base, 5 ft into the front setback on purpose, so one mass shows a failed check), and
  zoning limits that are EXAMPLES typed for the demonstration, not any city's rules: setbacks front 25 / sides 10 / rear 20 ft, height limit 40 ft, sky
  plane 20 ft + 2 : 1 from the street, floor area ratio 0.9, coverage 45 %, envelope shown. Made once by `node tools/massing-test/make-showcase.mjs`
  (refuses to overwrite without `--force`). Shots: open it in /lab/civilcraft; Building masses › Sun hours, Develop in BimCraft, 3D with Sun.
- `civilcraft-power-lines.civilcraft.json` (CC0; 0.7 Track PL): "Village LV line study", CivilCraft's sample site (276 points, US survey
  feet, EPSG:2230 set) with a low-voltage bundled cable on four 11 m wood poles across the slope (suspension clamps; anchor clamps and a 30 kN
  stay on the dead-ends and the angle pole), a road crossing, a pole-mounted transformer as the 400 V source and an underground cable to a
  street cabinet with a 40 kW load. Cold-climate EXAMPLE rule set (no standard's numbers); every check passes. Made once by
  `node tools/powerline-test/make-showcase.mjs` (refuses to overwrite without `--force`). Shots: open it in /lab/civilcraft; Power lines
  workspace, select the line, Profile; drag a pole's top down to see a clearance fail; More › Sheets and report.
- `civilcraft-staircase.civilcraft.json` (CC0; 0.8 LA.10, session `landscape-arch_PART_4`): "Terrace steps", metric, a made-up ground sloping 5 % east: two paved terraces, a
  flight of steps linked to a feature line, a cheek wall whose top follows the ground, a planted bed clipped around them, the ground modifiers in order, spot
  levels, two worksheets and section A–A. Built once by `node tools/landscape-test/make-staircase.mjs` (refuses to overwrite without `--force`). The LA.10
  acceptance test (`bin/test-landscape.mjs --only la10`, `tools/landscape-test/browser.mjs --only la`) opens it. Shots: /lab/civilcraft, Landscape workspace.
- `civilcraft-garden.civilcraft.json` (CC0; 0.7 LD.9, session `landscape`): "Hillside garden", CivilCraft's sample site (276 points, US
  feet) with a Landscape workspace garden: a 50 × 30 ft terrace paved in herringbone falling 1.5 % to a drain, a 3 ft retaining
  wall above it with steps and a path up the slope, a kerb, two olives, a cork oak and a Judas tree, a herb bed (lavender 50 %,
  rosemary 30 %, sage 20 %), a box hedge, a swale, a play mound shaped by a spot elevation 2.5 ft up, and irrigation (point of
  connection at 60 psi / 20 gpm, two valves of four 15 ft sprays each: 14.3 gpm, ~39 psi at the supply, no problems). Made once
  by `node tools/landscape-test/make-showcase.mjs` (refuses to overwrite without `--force`). Shots: open it in /lab/civilcraft,
  Surface › More › Landscape workspace, Fit; Grading checks › Slope analysis for the grading shot; Irrigation › Check the system…
  for the zone table; Landscape › More › Landscape sheets… for the PDF set.
- `cadcraft-acis-solids.dwg` (DWG 2018, millimetres; CC0, ours; 0.7 D7.25, session `acis`): seven 3D solids in a row, each on its
  own layer — a box with a round hole, a cylinder, a cone, a frustum, a sphere, a hemisphere and a torus — our hand-made SAT
  (`tools/acis/fixtures.mjs`) saved by the ODA File Converter, so the file holds the SAB its modeler wrote. Made once by
  `node tools/acis/make-showcase.mjs` (refuses to overwrite without `--force`). Shots: open it in /lab/cadcraft, the 3D tab,
  Fit (the solids are read-only; the command line says 7 drawn); in /lab/modelcraft, File › Import this file (each solid its own group).
- `takeoffcraft-kitchen-bid.takeoff.json` (CC0, ours; 0.7 LC.13, session `bidding`): a small kitchen job on `kitchen-plan-sheet.pdf` for the bid screenshots and video — gypsum board 410 SF, paint 410 SF and rubber base 96 LF (09), 14 base cabinets and 32 LF of shelving (06), a typed slab patch (03) and a typed mobilization (no number): four packages in Export › Bid packages and leveling…, total $3,468.00 priced by hand. Made once by `node tools/takeoffcraft-test/make-bid-showcase.mjs` (refuses to overwrite; checks the total). Shots: open it in /lab/takeoffcraft, then File › Open plans and choose `kitchen-plan-sheet.pdf` (matched by hash); the Send for bids dialog, Get prices (against a stand-in or a lab account that can send) and "Use" on a bid are the scenes.
- `bimcraft-mep-plant-room.ifc` (IFC4, ~220 KB; CC0, ours; 0.7 LC.9, session `mep-07`): "Plant room", a 12 × 8 m room on two levels
  with an air handler (AHU-1) feeding two ceiling diffusers through a 600 × 400 supply main and Ø250 branches, a return grille
  ducted back to it, a chilled-water pump (CHWP-1) piped to the coil in steel cut into spools (CHW-1-S01 …), the coil's return leaving
  through the south wall (an opening to list), a boiler, a water heater and a tank with open ports for the Connections check. Every
  run is fixed to the ports it starts or ends on. Built once by `node bin/test-bimcraft.mjs --mep07 --showcase` (refuses to
  overwrite without `--force`). Shots: open it in /lab/bimcraft, Draw on, Level 1 in plan beside the 3D view; Build › Check
  connections; Clash check › Pipes and ducts × structure / Openings needed; a spooled pipe's Properties › Spool sheets (PDF).
- `bimcraft-house-ops.ifc` (IFC4, ~720 KB; CC0, ours; 0.7 LC.12 / LC.20, session `bim-ops`): `bimcraft-house.ifc` with its site
  placed in Denver (39° 44′ 21″ N, 104° 59′ 3″ W, 1609 m), windows W1 (picture), W2 and W5 tracked as assets — maker, model, serial,
  warranty, service life, a maintenance record (W1's next service 3 May 2026: overdue), W1's documents (a care guide by web address,
  a photo by file name), sensor limits 5–28 °C on all three — and the Live feed settings (ws://localhost:9001/mqtt,
  `site/{tag}/temperature`). Made once by `node bin/test-bimcraft.mjs --ops --only showcase` (skips when it exists).
- `bimcraft-house-readings.csv` (CC0, ours, made by the same run): a day of glass-surface readings for W1, W2, W5 every half hour, 16:00
  on 20 July to 15:30 on 21 July 2026; W1's latest (the afternoon sun) is over 28 °C. For a live demo: `node tools/bimcraft-test/ops-broker.mjs --port 9001 --tags
  W1,W2,W5` (127.0.0.1 only; publishes every 2 s), then Assets › Live feed › Connect.
- `3dm-sampler.3dm` (version 8 layout, ~98 KB; CC0, ours; 0.7 SU.810, session `3dm`): every kind cc-3dm reads, made with
  `tools/3dm/oracle.py make` (rhino3dm, MIT, test-only) and copied from `testfiles/generated/3dm/samples-v8.3dm` — layers Red,
  Hidden (off) and Red::Child; a coloured mesh; NURBS, line, polyline, circle, arc and poly curves; a box, sphere, capped cylinder,
  NURBS patch, cone, half torus, trimmed disc and square (planes and revolutions, no saved meshes: tessellated by cc-3dm); a box and
  an extrusion carrying saved render meshes; a tube (extrusion with a hole); a box coloured by its material; blocks Bolt and Pair
  (Pair holds two Bolts, placed once turned 90°); a point, a point cloud and a text dot (left out and said). Shots: /lab/modelcraft,
  File › Import this file (the status line lists saved-mesh vs tessellated faces and what was left out; Tags shows the layers);
  /lab/partcraft, Open the same file (one body, does not close: the open surfaces are in it).
- `partcraft-plate.3dm` (version 8 layout, ~14 KB; CC0, ours; 0.7 SU.810, session `3dm`): a 120 × 80 × 10 mm plate (an
  extrusion with two Ø 20 holes) with a Ø 30 × 25 mm boss (a capped cylinder polysurface) on it; no saved meshes, so cc-3dm
  tessellates both. Made once by `python -I tools/3dm/oracle.py plate fixtures/showcase/partcraft-plate.3dm` (the 3dm oracle venv).
  Shots: /lab/partcraft, Open it: the dialog says 2 objects, tessellated by PartCraft, closes, 2 pieces; Open as a body, then
  sketch on the plate's top face and cut a slot.
- `modelcraft-physics.modelcraft`, `modelcraft-arm.modelcraft`, `modelcraft-leg-ik.modelcraft` (CC0, ours; 0.7 Track AN, video
  r07-04 animation, 2026-10-25): made once in the released /use/modelcraft 0.7 with the app's own modules and saved by its own Save,
  by `node /var/www/CADCRAFT/videos/r07-04-animation/make-files.mjs` (refuses to overwrite; reopens each and prints what it holds).
  **physics**: a 10 × 10 m floor (Stays put), five 1 m crates stacked crooked with the top one half over the edge (Falls and
  collides, 1 kg, bounce 0.1), a 0.4 m ball above that edge with no physics yet, physics 0–3 s, one camera key at 0 s (the timeline
  saves an animation only when it has a key). Shots: Workspace › Animate, the Ball: Falls and collides, Sphere, 5 kg, bounce 0.6;
  Bake physics; Play. **arm**: a tube 4 m tall, 0.3 m radius, 16 rings of 12 faces ("Arm"), nothing rigged. Shots: Animate, Add bone
  three times, Automatic weights, Pose and drag the middle bone, Skin › Dual quaternion, Paint weights. **leg-ik**: a rigged tube
  ("Leg": thigh + shin, automatic weights), a curve object "Track" and a 0.5 m "Ball" running it by Follow path (offset keyed 0 → 1
  over 0–3 s), no IK yet. Shots: Animate, the Leg, the shin bone, Add constraint › Reach (IK), target Ball; Play.
- `cadcraft-classes.dwg` (DWG 2018, inches; CC0, ours; 0.8 SU.912, session `sx-classes`): the sample house with classes (Architecture-Walls,
  -Openings-Doors, -Openings-Windows, Annotation-Text, -Dimensions, Finishes-Hatch); walls take colour and lineweight by class, hatches their fill;
  sheet A-101 FLOOR PLAN's viewport hides Annotation-Dimensions and draws the walls red, only there. Made once by
  `node tools/cadcraft-test/make-classes-showcase.mjs` (refuses to overwrite without `--force`). Shots: open it in /lab/cadcraft, type `CLASSES`;
  click the eye beside Annotation; the A-101 FLOOR PLAN tab, select its viewport to show This viewport.
- `cadcraft-cabinets.dwg` (DWG, millimetres; CC0, ours; 0.8 SU.1035, session `sx-cabinet`): a 3.6 m wall line with B01 (600 base), B02 (800
  base, a pair of doors), D01 (450 three-drawer base), W01 and W02 (wall cabinets above), and the front view of that wall. Saved once from
  `tools/addons-test/browser-cabinet.mjs`'s run (Ctrl+S). Needs the Cabinets add-on switched on (Settings › General › Add-ons); without it the
  cabinets are plain block references. Shots: open it in /lab/cadcraft, `CABLIST`, `CABNEST`, EXPORT › Cabinet labels.
- `partcraft-gyroid-heat-exchanger.partcraft.json`, `partcraft-manifold.partcraft.json`, `partcraft-lattice-beam.partcraft.json`, `partcraft-nozzle-lab.partcraft.json`
  (PartCraft parts, file version 6; CC0, ours; 0.8 CE.5, session `engineer`; 3.7 / 5.7 / 2.1 / 2.7 MB): one Generated body each, made by the
  generator of that name with the inputs in `tools/field-test/make-showcase.mjs`, with its data sheet and manufacturing checks kept in the file
  (opening one runs nothing). Made once by `node tools/field-test/make-showcase.mjs` (refuses to overwrite; `--check` runs the generators again and
  compares the bytes). Shots: open one in /lab/partcraft (the mesh kernel: `localStorage` `partcraft.exactKernel` unset), choose the Engineer
  workspace; the Problems list (⚠) shows the checks. The nozzle file is **lab only** (owner decision O3: no rocket-engine example goes public
  until the export-control wording is checked).
- `cadcraft-autocomplete.dwg` (CadCraft, 0.8 cad_PART_2, EG.54; CC0): inches. A wall framed with four studs at 16" (layer FRAMING), a
  three-step stair as one polyline (STAIR) and a room drawn on three sides (WALLS). Made once by
  `tools/cadcraft-test/make-autocomplete-showcase_PART_2.mjs` (refuses to overwrite). Shots: open in /lab/cadcraft, Extents, rest
  the cursor beside the fifth stud's place, the stair's next step, or the open side of the room: a grey dashed ghost shows, Tab draws it.
- `detailcraft-erection.detailcraft.json` and `detailcraft-erection-movie.html` (DetailCraft, 0.8 detail_PART_2, EG.72; CC0): the
  sample frame with one example crane (a made-up chart, not a real crane's): 11 lifts in about 162 minutes. Made once by
  `tools/detailcraft-test/make-erection-showcase.mjs`. Shots: open the .json in /lab/detailcraft, tab Erection; open the .html
  from disk (phone-sized window) and scrub to half way.
- `markupcraft-markups-that-act.pdf` (0.8 EG.64/66): the sample house plan, revision B, with three tasks (one for an assistant on the stair area, one for a person on a calm area, one overdue) and a pinned decision. Open it, then open `cadcraft-sample-house-rev-C.pdf` and choose Tasks, Check now: only the stair task closes. Made once by `tools/markupcraft-test/make-act-showcase.mjs`.
- `takeoffcraft-count-everything.pdf` + `takeoffcraft-count-everything.counts.json` (TakeoffCraft, 0.8 takeoff_PART_2, EG.67; CC0): a made-up 12-sheet electrical set, 24 × 36 in. E-001 is the symbol legend (six symbols named in real text, a general-notes box with no symbol); E-101 … E-111 are floor plans with the symbols along the walls. The .json lists what Count everything should find (797 symbols). Made once by `tools/takeoffcraft-test/make-count-everything-showcase_PART_2.mjs` (refuses to overwrite). Shots: open the PDF in /lab/takeoffcraft, toolbar **Count everything**, drag a box round the legend on E-001, **Count on 12 sheets**, click a sheet link.

- `modelcraft-say-the-scene.modelcraft` (CC0; 0.8 EG.61 ★, session `model_PART_2`): a 26 × 24 m plaza with a 6 × 6 × 7 m hall on it, after ONE
  `look_set` call — dusk, light rain, autumn trees, people on the plaza: October sun at 17:12, overcast sky, haze, a wet (satin) plaza, eight
  autumn trees and twelve people under umbrellas, on the tags "Scene trees" / "Scene people". The Render dialog's settings and the scene's words are
  saved in it. Made once by `node tools/modelcraft-test/browser-look.mjs` (writes it only when missing, and only on the VPS run). Shots / video: open it
  in /lab/modelcraft, Export › Render a picture… › Mode High quality › Render (the haze shows in the high-quality render only); then ask the
  assistant "make it clear noon in summer" to see the same plaza dry and green.
- `bimcraft-office-5-storey.ifc` (IFC4, ~2.2 MB; CC0, ours; 0.8 Great Eight cards, 2026-10-29): "Harbor Street offices", five storeys + roof level,
  36 × 18 m, 4 m floor to floor, built with BimCraft's own operations (lab build) by `node tools/great-eight-media/make-office.mjs` (refuses to overwrite
  without `--force`): rendered-block outside walls (ext-300) with 2.4 m windows all round, a corridor, six offices south, an open office, a concrete stair
  core with a U stair on every level and meeting rooms north, a lobby with a double door on Level 1, Ø450 round columns on a 6 m grid, floors in the rooms
  and the corridor (none in the stair core, so the stairs show), furniture from the furnish tool (182 pieces), a low-slope roof (a flat roof is refused:
  `model.err.pitch`), library materials put on with the Paint tool (sand stucco outside, concrete core and columns, oak floors, grey tile corridor, metal
  roof). 75 walls, 178 doors and windows. Shots: `tools/great-eight-media/shoot.mjs apps|workflows` (Draw, Split, Level 2 beside a 3D view cut by a section box;
  a section box through the stair core rendered High quality, path traced, on the GPU workstation).
- `bimcraft-process-plant.ifc` (IFC4, ~6 MB; CC0, ours; 0.8 Great Eight cards, 2026-10-29): "Process plant study", a made-up plant (not an engineered
  design), built by `node tools/great-eight-media/make-plant.mjs` (refuses to overwrite without `--force`) with BimCraft's own operations and its Plant
  add-on: 110 pieces of the add-on's generic process equipment placed by its place.js with nozzles as ports (three process units, each with two columns,
  a third column, feed/reflux/surge/knock-out drums, shell-and-tube and plate exchangers incl. a stacked bank, ten pumps and an open steel structure with
  grating decks carrying exchangers and an accumulator; ten 11 m storage tanks in a concrete bund; four horizontal pressure vessels), an L-shaped pipe
  rack of 29 bents and 28 ties (two BimCraft families saved through family-ops.js: "Pipe rack bent", "Pipe rack tie"; and "Process structure"), and 154
  steel pipe runs in ten systems (rack lines in their own lanes on three tiers; 81 connections found by the add-on's router, 24 by a simple fallback path
  out-up-across when it found none). Shot: `tools/great-eight-media/shoot.mjs projects` (shaded with edges, side panels closed).
- `partcraft-bellcrank-study.partcraft.json` (PartCraft part, ~15 KB; CC0, ours; 0.8 Great Eight cards, 2026-10-29): an aluminium bellcrank (hub,
  two arms with lightening slots, a web, bosses, three bores) built with PartCraft's part document and mesh kernel by
  `node tools/great-eight-media/make-bellcrank.mjs` (refuses to overwrite without `--force`), with a static Simulation study (not solved in the file):
  6061-T6, tets of 4 mm, the hub bore Fixed, 3 kN down on the long arm's pin hole, 2 kN sideways on the other (made-up loads). Open it in /lab/partcraft
  (mesh kernel), Workspace › Simulation, Solve (≈ 90 s on the GPU workstation, 99,135 elements; max von Mises 163.6 MPa). The automatic 8 mm size
  stops with "A mesh element is inverted (internal mesher error)" (lab build, 2026-10-29), hence the 4 mm size.
- `partcraft-two-bars-contact.partcraft.json` (PartCraft part, ~6 KB; CC0, ours; 0.8 SU.891, session `addons-finish-advanced-sim`, 2026-10-30): two 10 × 10 × 50 mm
  steel bars end to end across a 0.01 mm gap (one sketch of two rectangles, one extrude: two pieces), with a static Simulation study (steel, tets of 5 mm,
  the first bar's free end and the bottom and back faces held frictionless, 27.5 kN pushing the far end: 275 MPa, past yield). As saved the study cannot
  be solved (the second bar is held only along its sides); the Advanced simulation add-on turns it into a contact study. Made once by
  `node tools/addons-test/make-advanced-sim-showcase.mjs` (refuses to overwrite without `--force`). Shots: `node tools/addons-test/browser-advanced-sim.mjs`.

### Great Eight Studio pictures and launch videos (0.8, 2026-10-30)

Made ONCE each by `tools/great-eight-media/make-*.mjs` with the apps' own operations (lab build); every script refuses to overwrite
without `--force`. All CC0, ours, made up to show the tools (not engineered designs). Pictures: `shoot-projects-*.mjs`,
`shoot-cap-*.mjs`, then `finish.py` / `compose.py`; videos: `videos/ramp-kit` (no Lab badge or version number in any frame).

| File | Script | What it is |
|---|---|---|
| `bimcraft-mixed-use.ifc` | make-mixed-use | "Market Square", six-storey mixed-use building |
| `bimcraft-warehouse.ifc` | make-warehouse | "Dock Road warehouse expansion", existing warehouse + new steel bays |
| `bimcraft-data-center.ifc` | make-data-center | "North Ridge data hall", one-storey data center |
| `bimcraft-loft-apartment.ifc` | make-cap-interior | "Loft apartment", furnished one-floor interior |
| `bimcraft-pump-skid.ifc` | make-pump-skid | "Fire water pump skid", duty/standby (Plant add-on) |
| `bimcraft-water-treatment.ifc` | make-water-treatment | "Hillside water treatment plant" on a sloping site |
| `bimcraft-piping-retrofit.ifc` | make-piping-retrofit | the process plant with one new transfer line (reads `bimcraft-process-plant.ifc`) |
| `cadcraft-pump-skid-pid.dwg` | make-pump-skid-pid | P&ID of the pump skid, same tags (P&ID add-on) |
| `cadcraft-hvac-office.dwg` | make-hvac-office | made-up 60 x 40 ft office: supply main S-1 (3 sections sized from 2400/1500/700 cfm, two transitions), branches S-2 and S-3, five 150 cfm round takeoffs with diffusers, duct schedule table under the plan (HVAC add-on, CC0, ours; shoot the plan view, then the 3D tab) |
| `cadcraft-piping-plumbing.dwg` | make-piping-plumbing | made-up bathroom group: copper type L cold-water main CW-1 with 3/4 and 1/2 in branches and gate/ball valves, 4 in PVC drain D-1 on the code's 1/8 in/ft with 2 and 3 in branch drains, pipe and fitting schedule table (Piping add-on, CC0, ours; shoot the plan view, then the 3D tab to show the fall) |
| `cadcraft-chip-sky130.gds` + `.dwg` | make-cap-chip | chip layout at nanometer scale, opened with GDSIN (SU.752) |
| `cadcraft-wafer-map.dwg` + `.lsp` | make-cap-wafer | 300 mm wafer map drawn by a LISP routine (APPLOAD) |
| `cadcraft-pcb-fab-drawing.dwg` | make-cap-pcb | PCB fabrication / assembly drawing (a drawing, not a board router) |
| `cadcraft-harness.dwg` | make-cap-harness | wire harness drawing (SU.892) from the Electrical add-on's sample schematic |
| `cadcraft-control-panel.dwg` | make-cap-panel | control panel cabinet layout on DIN rails (SU.892) |
| `cadcraft-office-data.dwg` | make-cap-network | office floor data and power outlets on cable trays (Electrical add-on) |
| `civilcraft-road-corridor.civilcraft.json` | make-road-corridor | "Ridge Road", 1.6 km two-lane rural road, spirals, invented superelevation table |
| `civilcraft-subdivision.civilcraft.json` | make-subdivision | "Meadow Run" subdivision, placeholder IDF curve |
| `civilcraft-solar-site.civilcraft.json` | make-solar-site | "Mesa Verde Solar" ground-mount PV site (panels draw grey: known bug) |
| `modelcraft-conveyor-line.modelcraft` | make-conveyor | "Packing line" on a factory floor |
| `partcraft-machine-fixture.partcraft-asm.json` + `.partcraft-manual.json` | make-fixture | milling fixture assembly + Illustrate manual |
| `partcraft-enclosure.partcraft.json` | make-enclosure | control box enclosure (shelled box on the mesh kernel, not sheet metal) |
| `partcraft-heat-sink-thermal.partcraft.json` | make-cap-thermal | finned heat sink with a steady thermal study |
| `partcraft-wind-tunnel-car.partcraft.json` | make-cap-flow | 120 mm car-shaped body with an external Flow study |
- `cadcraft-apparel-bodice.dwg` (DWG, millimetres; CC0, ours; 0.8 Add-on Library video, 2026-10-30): two made-up pattern pieces drawn with the
  Apparel add-on in /lab/cadcraft — "Front bodice" and "Back bodice" (PLINE outlines, PIECE with a 10 mm seam allowance and the automatic
  grain line, a V notch on each side seam), sizes XS S M L XL with M as the base (GRADE › Sizes), simple grade rules (side corners 10 mm out
  per size, shoulder and neck corners up to 5 mm up, centre lines fixed), Nest view on. Not a real block. Made once by
  `videos/a08-apparel/make-showcase.mjs` (run through `videos/ramp-kit/film.mjs`; refuses to overwrite). Needs the Apparel add-on switched on
  (Settings › Global › Add-ons); without it the pieces are plain block references. Shots: open it in /lab/cadcraft, select a piece (the
  Grading section), `PIECETABLE`, `MARKER` + `MARKERADD` + `MARKERNEST`.
- `partcraft-turbo-compressor.partcraft-asm.json` (PartCraft assembly, ~27 MB; CC0, ours; 2026-11-01, the SuperCad Studio block of the Great Eight page):
  "Turbo compressor with intercooler and bypass valve", 27 distinct parts placed 53 times, every shaped part a Generated body (a CraftScript over the
  solid fields, run headless exactly as the app runs it; scripts in `tools/great-eight-media/turbo-compressor/` and in the maker): a volute casing
  (inlet pipe, shroud, vaneless diffuser, one-turn scroll, tangential outlet, three flanges, ears), a backswept impeller (11 blades + 11
  splitters, Ø64), rotor shaft, back plate and gasket, bearing housing (fins, oil feed and drain bosses, oil passages), two ball bearings, lock nut,
  8 cap screws + 8 washers, an oil fitting and line; the outlet duct with gasket, 4 screws + 4 nuts; a charge-air hose with 2 clamps; an
  intercooler (two tanks and OUR gyroid core: `generators/heat-exchanger.craft`, cell 16, 1 mm voxel, a 45 mm cube); a bypass valve (body, gasket,
  4 screws, stem and poppet, actuator bowl, spring, cover). One saved exploded view, "Exploded" (23 steps, along x / y / z). Frame (mm): rotor axis x,
  inlet towards -x, outlet going +z. A made-up design to show the tools: no compressor map, no stress, no tolerances, no balance, parts not joined
  (every part is free, so the app lists them as not joined). Mesh voxels are coarse (0.4 to 1.2 mm) to keep the file near 27 MB; two parts show
  stray shells (outlet gasket, duct) from thin features. **No Flow study is saved in it**: the compressor stage as one part with an internal Flow
  study (inlet and outlet on the two flange faces, the impeller a still obstacle in steady air: it would NOT be a rotating-machinery simulation)
  was not built; the picture is geometry and the exploded view only. Made once by `tools/great-eight-media/make-turbo-compressor.mjs`
  (refuses to overwrite; `--cache <dir>` keeps the part meshes between runs). Shots: open it in /lab/supercadcraft, Model workspace > Parts view,
  Explode view "Exploded" (Properties panel), look along (-0.55, -0.45, -0.85), zoom 1.8.
- `chip-pebble/` (CC0; 0.9 HD.10, session `chip-runners-09`): **Pebble**, the Chip design add-on's sample design — our own small RISC-style
  teaching core (Verilog, testbench, SDC), the made-up `cc_cells` teaching cell library (Liberty, LEF, Verilog models), the project file, and
  the outputs of REAL Icarus Verilog 11 + Yosys 0.9 runs (RTL waves, mapped netlist of 801 cells, gate-level waves with an SDF, STIL), plus a
  DEF/GDS placement and SDF made by the script itself (no routing; OpenROAD/KLayout/Netgen not run). Made once by
  `node tools/chip/make-sample.mjs` (refuses to overwrite; `--check` compares the sources); `node tools/chip/sync.mjs cadcraft` copies it
  into the add-on's `sample/`. Shots: /lab/cadcraft, Chip design › Project › Open the sample design.
- `scan-rim-can.stl` and `scan-var-fillet-block.stl` (binary STL; CC0, ours; 0.9 SU.1082, video 18-scan-fit, 2026-11-09): synthetic "scans" with known truth, written once from `tools/nurbs/scan-fixtures.mjs` (`roundedCan(20, 40, 4, 96, 8, 0.01)`: a can R 20, H 40 mm with a rim fillet of 4 mm, 0.01 mm noise; `varFilletBlock(60, 40, 30, x => 2 + 4x/60, 10, 0.01)`: a 60 x 40 x 30 mm block whose edge radius runs 2 to 6 mm). Shots: import in /lab/modelcraft, Surfaces › Scan › Fit (tolerance 0.1 mm) lists the Torus / Variable fillet rows, then Stitch. Not a real scan.
- `detailcraft-frame-live-load.detailcraft.json` (CC0, ours; 0.9 SU.1056, video 19-pdelta, 2026-11-09): DetailCraft's built-in sample frame with a 20 kN/m live load (case L) on its first beam, saved from the app's own model (`model.toJSON()`). Shots: open it in /lab/detailcraft, Analysis tab, Run, tick Second order (P-Delta), Run again.
- `modelcraft-step-part.modelcraft` (CC0, ours; 0.9 TW.13, video 20-conveyor-from-step, 2026-11-09): `fixtures/step/box.step` (50 x 40 x 30 mm) imported through ModelCraft's own Import and saved with `modelcraft.file()`. Shots: open it in /lab/modelcraft with the Digital twin add-on on, Behaviours on imported parts › Pick a face (top), Conveyor, Test. A plain box, not a real machine part.
- `bimcraft-hillside-ranch.ifc` (IFC4, ~2.9 MB; CC0; 2026-11-20): "Hillside ranch", a one-story 60'-0" x 30'-0" house (1,800 sq ft over the
  outside faces) on a lot that falls about 14 % from the street (north) to the back. Its own wall type `wall-stucco-2x6` (7/8" stucco,
  membrane, 1/2" OSB, 2x6 studs, 1/2" gypsum) painted Sand stucco, 2x4 partitions, 14 named rooms (living room, kitchen / dining, hall,
  laundry, 2 baths, 4 bedrooms, 4 closets), 13 doors, 12 windows, a floor and a ceiling per room, a 5/12 hip roof with 24" eaves painted
  roof tile, a crawlspace foundation whose stem walls and footings step down the slope, terrain, driveway, walk, two entry landings,
  section lines A and B, and stick framing for every wall and the roof. Plumbing (added 2026-11-20): 9 fixtures (kitchen sink, laundry
  tub, tub, shower, 2 water closets, 3 lavatories) and 17 PVC runs: fixture drains, two 3" collectors under the floor, a 4" building
  drain and sewer leaving through the south stem wall, an 8" public sewer main running east-west 30'-0" south of the project origin
  with its centre 4'-0" below the ground, three 2" vent stacks through the roof; 17 drainage fixture units reach the main. Water
  heater WH-1 (a Navien NPE-240A2 gas tankless, drawn as the generic water heater) in the laundry with a 1" cold service, 3/4" hot and
  cold trunks under the floor, 1/2" branches, a 3/4" gas line and a flue through the roof (40 runs in all). Place: Sanger, California
  (IfcSite latitude / longitude), true north = plan -x, so the back (downhill) side faces due west. The terrain hides the buried pipes in 3D: hide Terrain or use the plan. Made once through BimCraft's own ops by
  `node tools/bimcraft-test/make-hillside-ranch.mjs` (keeps an existing file; `--force` makes it again). A copy is served at
  `/lab-files/hillside-ranch.ifc`; `/lab/bimcraft?open=hillside-ranch.ifc` opens it (lab only). Shots: viewer direction (-0.6, 0.35, -1)
  for the street side, (0.7, 0.35, 1) or (1, 0.12, 0.15) for the slope and the stepped foundation.
- `detailcraft-erection-tower.detailcraft.json` and `detailcraft-erection-tower-movie.html` (DetailCraft, 2026-12-06, showcase loops; CC0): a made-up
  three-storey frame, 5 × 3 bays, braced end bays, one example crane (made-up chart): 198 lifts. Made once by
  `tools/detailcraft-test/make-erection-tower-showcase.mjs`.
- `cadcraft-substation-rev-B.dwg` / `cadcraft-substation-rev-C.dwg` / `cadcraft-substation.ccstandards` (CadCraft 0.14, 2026-12-11; CC0, ours; session showcase v2):
  two revisions of one general arrangement plan of a made-up 132/33 kV double-busbar substation ("Northport"), in metres, DWG 2018, and the
  office drawing standard taken from revision B. Revision B: 20,180 model objects (86 more inside 9 block definitions), 27 dimensions, 113
  wipeouts under equipment tags, 292 texts, 48 layers named DISCIPLINE-MAJOR-MINOR (E-EQPT-CB, E-HVBUS-A, C-ROAD-EDGE, A-BLDG-WALL ...): two
  busbars of three conductors each with post insulators, ten bays (six line bays, a bus coupler, two transformer bays, one line bay in the
  yard's east, and the reserved outline of bay 11), each phase with its bus selectors, breaker, current transformer, earth switch, surge
  arrester, voltage transformer, line trap and gantry; two 40 MVA transformers with bunds, gravel, a firewall and 33 kV stubs; a control
  building with rooms, 160 relay cubicles and doors; cable trenches (cover plates every 0.25 m); a 2 m earthing mesh with a node at every
  crossing; fence with posts, gate, ring and service roads, floodlight masts, a grid of axes A-L / 1-5, dimension strings, legend, revision
  table and title block. Revision C (20,670 objects): bay 11 added (with its tags and trench), TR2 moved 10 m east and uprated (tag, bund,
  gravel, leads, clearance dimensions), the trench to bay 105 rerouted, a dozen tags changed, the surge arresters of bay 106 removed, three
  floodlight masts moved and one removed, the pump house moved, the temporary store and the reserved outline deleted, title block, revision table and one dimension
  updated. Left in revision C on purpose, for Check standards: a layer outside the pattern (Bay11-CB) with colour overrides on three
  breakers, two tags in a text height the standard does not list, a block nobody uses (TR-OLD).
  Made once, with the released 0.14 modules in Node, by `node tools/release/showcase/make/substation.mjs` (refuses to overwrite): the
  routine `cadcraft-substation.lsp` (SUBGAB / SUBGAC) runs in CadCraft's own AutoLISP interpreter (ENTMAKE for geometry and blocks; the
  app's WIPEOUT and DIMLINEAR commands for wipeouts and dimensions), the layer colours and linetypes are set as the Layers panel does,
  and dwg-save.js writes the DWG. The standard is `standardsFromDoc` of revision B (its layers, styles, linetypes, blocks; colour and
  linetype by layer; allowed text heights). NOT a real substation and not an engineered design: positions, clearances, ratings and names are
  made up to show the tools; the symbols are plan sketches, not the one-line diagram or a regulation-checked layout. Shots: open
  revision C in /use/cadcraft, Compare with a file (COMPAREFILE) -> revision B, "The picked file is older", Gap 2, Clouds round changes,
  close and compare again (the review reads the drawing as it was when the compare opened), Review changes > Run review; or STANDARDS >
  Attach the .ccstandards > Check.
- `modelcraft-arena.modelcraft` (CC0, ours; 0.14, 2026-12-11, session `showcase`): "Lakeside Arena", a made-up round arena in metres (Z up), about 3.1 MB. 24 bowl wedges (one lower bowl and one upper deck, each a section turned 13.5 degrees by Swept solid, seats painted in colour bands, concrete elsewhere) repeated by Array round an axis, 48 columns (components that stand on a level face) by Array round an axis, 6 entrance portals by Mirror then Array round an axis, 3 ring beams, 3 concourse rails and a roof compression ring (Swept solid, turned a whole turn), a roof truss ring (2,880 struts at 0.2 m from the Pattern modifier, about 80,000 triangles when worked out), two facade bands (Pattern perforated and honeycomb), a roof skin (Solidify and Relief cells), a hung scoreboard frame (Pattern struts), a plinth, a court with lines and goals, 44 trees and 80 people from the starter entourage. 106 definitions, 294 placements (about 520 with the array copies); the app reports about 330,000 faces once the modifiers are worked out. 12 Outliner folders (two nested), 4 section styles (Concrete, Steel, Panel and Ground cut), 10 variables (for example `bowl_radius`), and one scene, "Cutaway", with a section plane that cuts the near half away and sun shadows on. Made once by `node tools/release/showcase/make/arena.mjs` (refuses to overwrite without `--force`), in Node, with the RELEASED 0.14 ModelCraft's own modules (model.js, group-mods.js, swept-solid.js with manifold-3d, the mesh modifiers, the starter entourage). Shots: open it in /use/modelcraft (Open); the Cutaway scene opens as a tab; select the scoreboard frame or the roof truss ring and Entity info lists its Pattern modifier; Model report (More tools) for the numbers. NOT an engineered design: sizes are invented, nothing is structurally sound, the bowl is solid concrete under the seats, the roof skin is a thin plate, people and trees are the starter library's simple figures. Honest limits: the picture's report counts only the selected frame; a fresh model with this many modifier results takes several seconds to work out in the browser.
- `civilcraft-hillside.civilcraft.json` (CC0, ours; 0.14 release picture, 2026-12-11; ~373 KB): "Cedar Ridge terraces", a made-up hillside of about 67 hectares
  (surveyed area about 775 x 870 m, metric) with about 100 m of relief. Existing ground: 4,745 jittered survey points about 12 m apart, a stream valley down
  the west side that turns east along the south edge, a spur and two knolls. Proposed design: four terraced pads (Terrace A to D, slopes 2:1; a retaining wall
  along the uphill side of B and D), a detention pond cut at the low south-east corner, a 1.5 km "Switchback Road" (five legs, four r = 28 m hairpins, design
  profile held under 7 %, rural corridor, sample lines every 25 m) plus two short corridors, the Terrace C and Terrace A service roads (3 corridors in all);
  six Building masses on the pads (two warehouses, a 4-floor office with a plant room, a dispatch office, a light-industrial building; 12,952 m2 of footprint,
  standing on the proposed ground with a stepped base); 736 trees from the Landscape plant library (cedar and cypress rows along the road, mixed woodland along
  the stream and on the slopes); a storm network along the road (34 structures: 11 manholes, 22 grate or combined inlets with gutter data and bypass to the inlet
  below, an outlet in the pond, catchments, 2.5 m spread limit). One kept volume surface, "Existing ground to proposed" (triangle prisms, 15 % shrink, 25 % swell):
  cut 246,292 m3, fill 256,118 m3, net 9,826 m3 fill, largest cut 12.01 m, largest fill 11.66 m, usable cut 209,348 m3, loose cut 307,865 m3. Made once by
  `node tools/release/showcase/make/hillside.mjs` (refuses to overwrite an existing file) with CivilCraft's own modules from the LAB build (`assets/apps/civilcraft/dev`);
  every number (profiles, daylight lines, graded surface, pipe inverts and sizes, inlet flows, volumes) is worked out by the app. The PICTURE is taken from the lab
  build (/lab/civilcraft, `--lab`, 3840 x 2160 on a real graphics card): its smooth cut and fill coloring, ground shading, trees and legend are lab work not in
  the released 0.14 build. Shots: open it in CivilCraft, 3D, Color "Cut and fill", Render on, 5x vertical, Show > Corridor bodies, Surfaces > Volume between
  surfaces. It is NOT an engineered design: the ground, pad levels, road grade, hydrology inputs (placeholder IDF curve, runoff C 0.4), building sizes and inlet
  sizes are invented to show the tools. Not used: Power lines (a pole line was left out for time).
- `detailcraft-site-three-frames.detailcraft.json` (DetailCraft file, ~3.6 MB; CC0, ours; 0.14, 2026-12-11): a made-up building site with THREE steel frames of different multi-sided plans at different stages, from one generator: (A) a 24-level tower (4 podium + 20 tower storeys) on a twelve-sided plan with a braced core and facade chevron bracing, topped out, on a hexagonal four-storey podium with a hexagonal lift and stair tower on its roof; (B) a 20-level tower on an eight-sided plan still going up: complete to level 13, columns and core to level 16, the newest ring of beams (level 14) half set, in later phases; (C) a seven-storey sixteen-sided drum with a ring of raking columns at its foot and a conical roof frame. Three lattice tower cranes (mast, slewing platform, cat head, jib with pendants, counter-jib with ballast plates, trolley and hook, ties to the frames) are modelled as steel, one standing inside the drum, two over the unfinished tower; a laydown of 72 stacked beams stands near one crane, on a grid of 20 m ground beams under the whole site. Counts: 7,879 members, 2,676 connections (2,564 end plates, 112 base plates) made from five named connection templates (End plate heavy stiffened, to a web, light, Base plate big, mid), about 19,000 bolts and rods, 15,675 parts, 8,220 t of steel, sections lighter up the height (W14x730 down to W14x61), 3 podium slabs with welded mesh (M-8/150 sheet, laps), 5 phases (Podium and drum, Tower A, Tower B, Tower B newest levels, Cranes and site). The Erection setup holds the three tower cranes with made-up load charts (to 80 m): 7,879 lifts, 197 over the chart, 73 over the 85 % margin, about 84,600 minutes. Made once headless in Node by `node tools/release/showcase/make/site-three-frames.mjs` (refuses to overwrite; about 2.5 minutes, the connection step) with the released 0.14 modules' own Model.change, addMember, addConnection, addTemplate, the templates' planUse + updateConnection, addRc and cleanSetup. Shots: open it in /use/detailcraft, Erection tab. NOT a real design: no loads, no member checks, joints only where a beam runs square to a column flange or web (ring beams at the corners and the beams of the drum's ring have none), the crane parts are "erected" by the cranes themselves in the plan and their hook heights are left open, charts and weights are made up, a model to show the tools, not a lift plan.
- `cadcraft-substation-rev-B.pdf` / `cadcraft-substation-rev-C.pdf` (CadCraft 0.14, 2026-12-11; CC0, ours; session showcase v2, made for MarkupCraft and TakeoffCraft): the two revisions
  of the made-up 132/33 kV "Northport" substation general arrangement (`cadcraft-substation-rev-B.dwg` / `-rev-C.dwg`, see their entry above) plotted to PDF, one page each,
  ISO A0 landscape (1189 x 841 mm), 1:500, extents of the model, monochrome plot style, 0.18 mm pen, vector (each about 540 KB; the drawing is 20,180 / 20,670 model
  objects). Made once by `node tools/release/showcase/make/substation-pdfs.mjs` (refuses to overwrite) with the RELEASED CadCraft 0.14 in the browser (/use/cadcraft): the saved DWG
  is opened, PLOT dialog, Model, ISO A0, Landscape, Extents, 1:500, Monochrome, 0.18 mm, "Save PDF"; no PDF is typed or drawn by hand. NOT a real substation, not an engineered
  design. Honest limits: the drawing's own title block still reads "SCALE 1:1000 AT A1" (it was drawn for A1; these sheets are plotted at 1:500 on A0, the same ground at twice
  the size); the dense earthing grid prints black in the monochrome style; MarkupCraft reads the sheet number from the title block and takes "YND11" (the transformer vector group
  printed on the sheet), so a scene renames the sheets with the app's own Rename sheet.
- MarkupCraft picture (`tmp/showcase-shots/v2/markupcraft.png`, 2026-12-11): the design review. Both PDFs are opened, sheets renamed (Rename sheet) E-GA-001 B / E-GA-001 C, the rev C sheet
  calibrated with the app's Calibrate dialog (preset 1:500), Compare (old = rev B, new = rev C, "Changed lines": 135 pt of lines only on the old sheet, 2,345 pt only on the new
  one) and "Cloud the changes" (the app drew 5 clouds). The reviewer's markups, signed "Reviewer", are added with the app's markup store (not drawn with the mouse):
  6 callouts, a heading text box, a stamp, 3 two-point measurements (bund to bund 29.998 m, new bay 11 trench 59.997 m, rerouted trench jog 30.998 m) and 1 area (the TR1 bund footprint, 951.902 sq m,
  perimeter 123.994 m); the labels are computed by the app from the calibration, and the 0.003 % off the drawn 30 / 60 / 31 m / 952 sq m is the rounding of the placed points, 6 numbered punch items with an assignee role (Civil contractor,
  Protection engineer, Primary plant engineer, Drawing office) and a due date. Fonts (0.14 FX.960): heading Helvetica Bold, review notes Times and Times Italic,
  measurement and area labels Courier Bold. NOT a real review of a real design.
  The reviewed copy was saved once with the app's own Save and read back: the PDF names Helvetica-Bold, Times-Roman, Times-Italic and Courier-Bold, so the fonts are saved in the PDF.
  Scene `tools/release/showcase/markupcraft.mjs` (opens the two PDFs from this folder); picture taken on the GPU workstation, 3840 x 2160. Everything in the Compare panel, the clouds,
  the punch list rows and the measurement labels is the app's own result; the reviewer's markups themselves are placed through the markup store, not with the mouse.
- `bimcraft-civic-ellipse.ifc` (IFC4, ~12 MB; CC0, ours; 0.14 release picture, 2026-12-11) and `bimcraft-civic-ellipse-tower.ifc` (IFC4, ~17 MB; CC0, ours; the same building taken further, the one the 0.14 picture and the release card use): "Harbor Rotunda", a made-up civic building. The base file is a seven-storey main volume on an ELLIPSE (44 x 32 m, wall centre line fitted with BimCraft's ellipse arcs, 28 curved walls a floor) round a round atrium (a 14 m circle) and a ring corridor, 16 rooms to a floor between radial partitions (145 named rooms: Registry, Council chamber, Reading room ..., Atrium), a straight three-storey wing beside it (six rooms, bow, bay and box windows on its street wall, a glazed barrel roof), a curved stair in the atrium on every level and a U stair in the wing, arched and round wall openings into the atrium (shaped heads), a revolving door and tall windows on the ground floor, casement windows on the curve above (262 windows, 183 doors), round columns and two rings of curved beams on every level (194 columns, 226 beams), a drum with a ring of lantern windows and a cone roof over the atrium, and the site's place (latitude 41.5, longitude -81.7: made up) so Sun hours and Sun shadows work. The tower file adds, in a second step: a 24 m glass tower of 20 curtain-wall facets (mullions and transoms) rising out of the drum, with eight storeys of floor plates, a ring of round columns and a ring of curved beams on each, a round glass pavilion of 24 facets beside the wing, and a stepped plaza of drawn floors round the building; about 3,900 elements (367 walls, 991 mullions and transoms, 1,059 glass panels, 349 slabs, 226 beams, 194 columns, 262 windows, 183 doors, 145 rooms, 44 curtain systems, 16 levels). Made once, in Node, with the released 0.14 build's own modules and operations (drawPath over ellipseArcs / circleArcs, drawWalls, placeOpening, wall openings with heads, projecting windows, placeBeams with bulges, placeColumns, Copy to levels, placeStair (curved and U), placeRoof (pitched and barrel with glazing), placeCurtain, placeDrawnFloor, newLevel, Paint, changeDerived for the room names) by `node tools/release/showcase/make/civic-ellipse.mjs` and then `node tools/release/showcase/make/civic-ellipse-tower.mjs` (each refuses to overwrite its file). A made-up design to show the tools: not an engineered or checked building. Honest limits: room names are a theme per level (one set of sixteen rooms repeats on the typical floors), the stairs are not checked against a regulation pack, there is no MEP, no terrain, and a few rooms keep a plain "Room 9" name because their id changed while renaming; the tower's floor plates are flagged by the design check "Raised and sunk floor edges" (no guard). Shots: open it in /use/bimcraft, double-click Level 3 in the Project Browser, Split; Daylight tab > Calculate, then Sun hours > Run (36,794 points); turn Sun shadows on in the plan's view bar. Render: Render a picture, Sky = White studio, Ground under the model, High quality.
Which picture uses which file: both the app-window picture (tmp/showcase-shots/v2/bimcraft.png: the Level 3 plan with sun shadows beside the whole building in 3D, the Daylight tab with the Sun hours of 145 rooms) and the release-card render (tmp/showcase-shots/hero/bimcraft-white.png: path traced by BimCraft's own renderer, White studio, 4K, 256 passes) use `bimcraft-civic-ellipse-tower.ifc` (glass pavilion centred at x -18,000 mm, y 21,000 mm, radius 9,000 mm). The base file `bimcraft-civic-ellipse.ifc` is the same building without the tower, pavilion and plaza.
- `takeoffcraft-substation-rev-B.takeoffcraft` / `takeoffcraft-substation-rev-C.takeoffcraft` (TakeoffCraft 0.14 takeoff files, JSON, ~0.5 MB each; CC0, ours; 2026-12-11, session showcase v2), each with a sealed `.handover.takeoffcraft` copy beside it (Hand over; read only): the takeoff of the made-up 132/33 kV "Northport" substation general arrangement, once for each revision of `cadcraft-substation-rev-B.dwg` and `-rev-C.dwg` (a takeoff file names the drawing by its hash, so open the DWG first, then the takeoff).
  Each takeoff holds 23 items and about 1,530 marks: 9 count items (circuit breakers CB1, disconnectors DS3, current transformers CT1, voltage transformers VT1, surge arresters SA1, floodlight masts, gantry columns GC1, power transformers TRF, earth rods ERD), 8 length items (earthing mesh conductor, cable trench with covers, busbar A and B conductors, bay conductor, jumpers, security fence, road edge kerb) and 6 area items (equipment foundations, transformer bund slab, control building floor, firewall footprint, relay cubicle footprint, marshalling kiosk footprint); the estimate is priced and signed off by "Lead estimator" (a role, no person).
  Figures the app computed (Rev B to Rev C): circuit breakers 30 to 36, disconnectors 81 to 90, current transformers 30 to 33, voltage transformers 21 to 24, surge arresters 27 to 27, floodlight masts 18 to 17, gantry columns 14 to 16, power transformers 2 to 2, earth rods 75 to 84; cable trench 1,514 m to 1,660 m, bay conductor 2,502.03 m to 2,800.87 m, jumpers 663 m to 735 m, earthing mesh 46,166.8 m both, busbars 804 m each, fence 1,954.6 m, road edge 2,387.88 m; foundations 2,981.76 m2 to 3,256.32 m2, kiosks 112 m2 to 123.2 m2, bunds 3,710.08 m2, control building 5,986.24 m2, firewall 156.8 m2, relay cubicles 169.96 m2 (unchanged). Job total $14,477,361.24 (Rev B) and $15,305,857.12 (Rev C), net change +$828,495.88.
  Made once, in the RELEASED 0.14 TakeoffCraft (/use/takeoffcraft) driven in a browser by `node tools/release/showcase/make/takeoff-substation.mjs` (makes only what is missing; refuses to overwrite): each DWG is opened as TakeoffCraft opens any DWG (Model sheet; the scale comes from the drawing's own units, meters; no calibration was needed); counts are Count from the drawing (the CAD count code path, by block name and layer; the one transformer drawn in the legend is deleted as a mark); lengths and areas are Measure drawing (the drawing's own lines, polylines and closed shapes, exact arithmetic, one layer shown at a time, a window round the yard so the legend and title block are not measured); the marks were stepped through as checked; rates typed into the items; Sign off the estimate; the file written as Save writes it. Quantity changes (the 0.14 table: before, after, difference in the unit, percent, money; net change) is the app's "Compare with another takeoff": Rev C open, Rev B chosen.
  NOT a real takeoff or a priced bid: the rates are MADE UP (for example $68,000 + $4,200 labor per circuit breaker, $310 + $85 per metre of busbar), the quantities are only as true as the made-up drawing (e.g. the control building floor of 5,986 m2 and the bunds are what the drawing's outlines enclose), blocks are counted by name on a layer (so Bay11-CB, the layer the standards check flags, is included), the earthing mesh is every conductor line on E-EART-GRID, and gravel, cover plates, earth nodes, texts and dimensions are not taken off. The surge arresters net out (bay 106's removed, bay 11's added), so that row reads 27 and 27. Shots: open `cadcraft-substation-rev-C.dwg` then `takeoffcraft-substation-rev-C.takeoffcraft` in /use/takeoffcraft (Discard changes when asked), Export > Quantity changes > Compare with another takeoff > the Rev B file, tick Hide unchanged items; Hand over / the sealed copies: open `takeoffcraft-substation-rev-C.handover.takeoffcraft` (read-only bar).

- modelcraft-sports-car.modelcraft: "Vesper GT", a made-up low mid-engine sports car, shown ghosted (clear glass over the chassis, a few paint panels). CC0, ours, made 2026-12-15 in ModelCraft 0.14.2 with its own modules in Node (tools/release/showcase/make/sports-car.mjs, helpers in car-kit.mjs). 129 placements, 83 distinct meshes, 77,646 faces as the app evaluates them, 18 file node materials. The body is ONE mesh: a 237-face control cage lofted from cross-sections with Mirror, Subdivision (2) and a shoulder crease, painted per face glass or paint. Pattern wireframe makes three space frames, Pattern honeycomb the radiator core, Pattern perforated the brake discs. One half of the car (wheels, wishbone suspension, coilovers, brakes, a V8 bank, a seat) is a group with the Mirror group modifier. Folders: Body and glass 1 part/7,632 faces; Suspension 94/56,708; Chassis and subframes 11/5,968; Cooling 3/586; Engine and exhaust 8/2,928; Transaxle 2/378; Cabin 6/3,340; Aero 4/106.
  It is NOT an engineered car: invented proportions, no real maker, badge or model, no stress or aero analysis, no moving mechanisms. The body is a subdivision shell, not a class-A surface; the glass is a rendering material; the interior has only seats, dash and wheel.
