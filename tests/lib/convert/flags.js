/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: the loader's own words are developer errors, format names and report ids; what a person reads is worded by each app. */
/**
 * flags.js — what the conversion engine OFFERS (CVT.1; owner 2026-12-07: reader flags and writer flags per format, and cross-connector rows
 * saying who can be read and written as what). The loader obeys this table: a format whose `read` is off is not opened or offered, and a
 * from -> to pair that is not listed is not written. The engine can do more than is switched on here; a switch goes on when there is a real
 * file to show for it, never to fill a table. The staff view /formats-engine reads this same file (the JSON between the two marks), so keep
 * that block strict JSON. `why` says why a switch is where it is.
 *
 * A pair is listed when a person can really do it in a lab app: open the one, export the other (through the app's model, or from the opened
 * file for IFC). `internal` pairs are used only to open a file and give no export, and are not shown as conversions. Every format that is
 * read can also be saved again as the unchanged original (original.js) unless it says `"same": false`; that is not a pair.
 */
export const FLAGS = /*json:begin*/{
  "updated": "2026-12-09",
  "formats": {
    "step":      { "read": true , "write": true, "why": "Read and written by our own STEP engine. Apps keep their own STEP reader; the engine reads one only when that reader refuses it. ModelCraft exports its flat faces as STEP (2026-12-07)." },
    "iges":      { "read": true , "write": true, "why": "Write checked by an outside referee (OpenCASCADE)." },
    "fcstd":     { "read": true , "write": true, "why": "On by the owner's word (2026-12-07). Exported from PartCraft or ModelCraft, which pack the FreeCAD document themselves (the engine's writer only rewrites a document it read). 14 made-up models opened in FreeCAD 26.3: all valid, with the solids, faces and volume of their STEP. Shapes only, no feature history." },
    "sldprt":    { "read": true , "write": true, "why": "On by the owner's word (2026-12-07). No outside referee, never opened in SolidWorks: only our own reader (59 of 65 public and made-up STEP files keep every face). The app reads each file back and asks before saving one that is short of geometry." },
    "rhino":     { "read": true , "write": true, "why": "On by the owner's word (2026-12-07). Read only as a fallback behind an app's own .3dm reader. Checked with openNURBS, never in Rhino: written from exact STEP, 17 of 65 files keep every face (curved faces are dropped); the apps then write flat facets and say so. Flat-face files are valid in openNURBS." },
    "usd":       { "read": true , "write": true, "why": "On by the owner's word (2026-12-07). The written .usda is a triangle mesh, which Pixar's USD 26.11 reads (volume within 1% on 51 of 56), with B-rep data that library does not know. Not tried in a modeling program. The apps' own .usdz export is unchanged." },
    "f3d":       { "read": true , "write": true, "why": "On by the owner's word (2026-12-07). No outside referee, never opened in Fusion: only our own reader (59 of 65 public and made-up STEP files keep every face). The app reads each file back and asks before saving one that is short of geometry." },
    "inventor":  { "read": true , "write": false, "why": "Tried on one public file." },
    "catia":     { "read": true , "write": false, "why": "Tried on one public file." },
    "nx":        { "read": true , "write": false, "why": "Tried on two public files." },
    "creo":      { "read": true , "write": false, "why": "Tried on one public file." },
    "ironcad":   { "read": true , "write": false, "why": "" },
    "sat":       { "read": true , "write": false, "why": "Tried on two public files." },
    "alibre":    { "read": true , "write": false, "why": "" },
    "solidedge": { "read": true , "write": false, "why": "On by the owner's word (2026-12-07). Tried on 2026-12-09 (engine 0.1.9) on 94 real parts from public repositories: 86 come in with faces (69 as valid solids by OpenCASCADE; 17 with faces missing, shown as open surfaces: rolling-ball blend surfaces are not read), 1 holds only curves (ModelCraft draws them as edges), 7 hold no body. Of the 50 parts that have an STL saved by Solid Edge, 47 come in as solids: every one of those boxes is within 1%, volume within 3% on 46 (the STL is faceted), 1 is far off (a torus that crosses itself). Assemblies (.asm) not tried. Colors, names and feature history are not read." },
    "pvz":       { "read": true , "write": false, "why": "On by the owner's word (2026-12-07). Tried the same day on three Creo View sample files: all three come in as triangle shapes (not exact surfaces), placed as an assembly. IFC from such a file holds those triangles. PartCraft takes only shapes that close into a solid; ModelCraft and BimCraft show them all." },
    "edrawings": { "read": true , "write": false, "why": "On by the owner's word (2026-12-07). Read in the page (lib/convert/edrawings.js, no engine module) since 2026-12-09: the triangle meshes of real .eprt and .easm files (HSF stream 19.10), worked out from the bytes; four NIST parts agree with their STEP files in volume and box (0.06 percent), five real assemblies open. Colors and display records are not read; the file holds no exact surfaces." },
    "parasolid": { "read": true , "write": false, "why": "On 2026-12-09 (engine 0.1.10). Standalone .x_t (text) and .x_b (binary) files of a free CAD-library download open as solids with their faces, text and binary alike; OpenCASCADE reads the STEP written from them with the same face and solid counts. Files from other programs (base schemas 11004 and 13006) are read with the base tables and have not been tried on a real file." },
    "threedxml": { "read": true , "write": false, "why": "On 2026-12-09. Read in the page (lib/convert/threedxml.js, no engine module): the product structure with placements and the tessellated representations (triangles, strips, fans), written as STEP faces by the apps' facet writer. Tried on five real 3D XML files (schema 4.3, one of them a NIST part that has its own STEP file to compare with). Exact surfaces (the CATIA flavor) are not read." },
    "onshape":   { "read": false, "write": false, "why": "No test file." },
    "tekla":     { "read": true , "write": false, "why": "BimCraft opens a model folder; saved as STEP or IFC. Tried on two sample models and compared with their vendor's own exports. No Tekla writer.", "same": false },
    "ifc":       { "read": false, "write": true, "why": "On by the owner's word (2026-12-07). Written from a file opened through the engine (IFC 4: exact faces for bodies of planes and cylinders, triangles for the rest) and from a Tekla model folder. The apps read IFC with their own readers and keep their own IFC export." },
    "core":      { "read": true , "write": false, "why": "The neutral model's own JSON, used inside the engine." }
  },
  "pairs": [
    ["step", "step"], ["step", "ifc"], ["step", "iges"], ["step", "fcstd"], ["step", "sldprt"], ["step", "f3d"], ["step", "rhino"], ["step", "usd"],
    ["iges", "step"], ["iges", "ifc"], ["iges", "iges"], ["iges", "fcstd"], ["iges", "sldprt"], ["iges", "f3d"], ["iges", "rhino"], ["iges", "usd"],
    ["fcstd", "step"], ["fcstd", "ifc"], ["fcstd", "iges"], ["fcstd", "fcstd"], ["fcstd", "sldprt"], ["fcstd", "f3d"], ["fcstd", "rhino"], ["fcstd", "usd"],
    ["sldprt", "step"], ["sldprt", "ifc"], ["sldprt", "iges"], ["sldprt", "fcstd"], ["sldprt", "sldprt"], ["sldprt", "f3d"], ["sldprt", "rhino"], ["sldprt", "usd"],
    ["rhino", "step"], ["rhino", "ifc"], ["rhino", "iges"], ["rhino", "fcstd"], ["rhino", "sldprt"], ["rhino", "f3d"], ["rhino", "rhino"], ["rhino", "usd"],
    ["usd", "step"], ["usd", "ifc"], ["usd", "iges"], ["usd", "fcstd"], ["usd", "sldprt"], ["usd", "f3d"], ["usd", "rhino"], ["usd", "usd"],
    ["f3d", "step"], ["f3d", "ifc"], ["f3d", "iges"], ["f3d", "fcstd"], ["f3d", "sldprt"], ["f3d", "f3d"], ["f3d", "rhino"], ["f3d", "usd"],
    ["inventor", "step"], ["inventor", "ifc"], ["inventor", "iges"], ["inventor", "fcstd"], ["inventor", "sldprt"], ["inventor", "f3d"], ["inventor", "rhino"], ["inventor", "usd"],
    ["catia", "step"], ["catia", "ifc"], ["catia", "iges"], ["catia", "fcstd"], ["catia", "sldprt"], ["catia", "f3d"], ["catia", "rhino"], ["catia", "usd"],
    ["nx", "step"], ["nx", "ifc"], ["nx", "iges"], ["nx", "fcstd"], ["nx", "sldprt"], ["nx", "f3d"], ["nx", "rhino"], ["nx", "usd"],
    ["creo", "step"], ["creo", "ifc"], ["creo", "iges"], ["creo", "fcstd"], ["creo", "sldprt"], ["creo", "f3d"], ["creo", "rhino"], ["creo", "usd"],
    ["ironcad", "step"], ["ironcad", "ifc"], ["ironcad", "iges"], ["ironcad", "fcstd"], ["ironcad", "sldprt"], ["ironcad", "f3d"], ["ironcad", "rhino"], ["ironcad", "usd"],
    ["sat", "step"], ["sat", "ifc"], ["sat", "iges"], ["sat", "fcstd"], ["sat", "sldprt"], ["sat", "f3d"], ["sat", "rhino"], ["sat", "usd"],
    ["alibre", "step"], ["alibre", "ifc"], ["alibre", "iges"], ["alibre", "fcstd"], ["alibre", "sldprt"], ["alibre", "f3d"], ["alibre", "rhino"], ["alibre", "usd"],
    ["solidedge", "step"], ["solidedge", "ifc"], ["solidedge", "iges"], ["solidedge", "fcstd"], ["solidedge", "sldprt"], ["solidedge", "f3d"], ["solidedge", "rhino"], ["solidedge", "usd"],
    ["pvz", "step"], ["pvz", "ifc"], ["pvz", "iges"], ["pvz", "fcstd"], ["pvz", "sldprt"], ["pvz", "f3d"], ["pvz", "rhino"], ["pvz", "usd"],
    ["edrawings", "step"], ["edrawings", "ifc"], ["edrawings", "iges"], ["edrawings", "fcstd"], ["edrawings", "sldprt"], ["edrawings", "f3d"], ["edrawings", "rhino"], ["edrawings", "usd"],
    ["parasolid", "step"], ["parasolid", "ifc"],
    ["threedxml", "step"],
    ["tekla", "step"], ["tekla", "ifc"]
  ],
  "internal": []
}/*json:end*/;

export const canRead = (format, flags = FLAGS) => !!(flags && flags.formats[format] && flags.formats[format].read);
export const canWrite = (format, flags = FLAGS) => !!(flags && flags.formats[format] && flags.formats[format].write);
/** May a document read from `from` be written as `to`? The target's writer and the pair must both be on. */
export const canConvert = (from, to, flags = FLAGS) => canWrite(to, flags) && flags.pairs.some(([f, t]) => f === from && t === to);
