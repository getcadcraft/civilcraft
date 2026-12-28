/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-ifc is a standalone library; its notes are English (an app translates what it shows). */
/**
 * geometry.js — the geometry of IFC products for cc-ifc. For each product with a placement and a shape it returns the
 * pieces to draw: a mesh in the file's length unit, the matrix that places it in the world (file units, Z up) and a
 * colour. Representation items read: mapped items (IfcRepresentationMap + IfcCartesianTransformationOperator), swept
 * solids and CSG primitives (geo-solid.js), breps and face sets (geo-brep.js), booleans, half-spaces and CSG trees
 * (geo-bool.js); what is added to an element (IfcRelProjectsElement) is joined to it and openings (IfcRelVoidsElement) are cut from it. Identical items shared through a
 * representation map are built once (geometry ids are shared then).
 *
 *   const geo = new Geometry(file)            file = model.js IfcFile
 *   geo.products({ types, exclude })          ids to draw (default: every product with a shape except openings and spaces)
 *   geo.pieces(productId) → [{ geomId, matrix, color }]
 *   geo.mesh(geomId) → Mesh                   (built pieces are kept until clear())
 *   geo.notes → Map(text → count)             what could not be drawn and why
 */

import { GeoCtx } from './geo-ctx.js';
import { Mesh } from './geo-mesh.js';
import { Styles } from './geo-style.js';
import { extruded, revolved, sweptDisk, sweptArea, primitive } from './geo-solid.js';
import { brep, faceSet, surfaceModel, boundingBox, shellFaces } from './geo-brep.js';
import { boolean, halfSpaceCut, hasManifold, subtractAll } from './geo-bool.js';
import { mul, invert, I4 } from './geo-math.js';
import { withCircleSegments } from './geo-curve.js';
import { advancedBrep } from './geo-nurbs.js';
import { sectionedSolid } from './geo-align.js';

const BODY_IDS = new Set(['BODY', 'FACETATION', 'MESH', 'TESSELLATION', 'SURFACE', 'BODY-FALLBACK']);
const SKIP_IDS = new Set(['AXIS', 'FOOTPRINT', 'BOX', 'ANNOTATION', 'PROFILE', 'CLEARANCE', 'REFERENCE', 'LIGHTING', 'COG', 'PLAN', 'SURVEYPOINTS', 'TEXT']);
const SOLID_TYPES = new Set(['SWEPTSOLID', 'ADVANCEDSWEPTSOLID', 'BREP', 'ADVANCEDBREP', 'CSG', 'CLIPPING', 'SURFACEMODEL', 'TESSELLATION', 'SOLIDMODEL', 'MAPPEDREPRESENTATION', 'BOUNDINGBOX', 'SECTIONEDSPINE', 'ADVANCEDSURFACE', 'SURFACE3D', 'CURVE3D']);
// openings are cut from their elements and spaces are rooms (an app streams them on their own); everything else with a
// body is drawn — products that only have 2D or axis representations give no pieces
const DEFAULT_EXCLUDE = ['IFCOPENINGELEMENT', 'IFCPROJECTIONELEMENT', 'IFCSPACE'];   // a projection is drawn as part of its element

export const GEOM_ID_BASE = 2 ** 28;   // above any express ID a file uses in practice; geometry ids are ours

export class Geometry {
  constructor(file) {
    this.f = file;
    this.g = new GeoCtx(file);
    this.st = new Styles(this.g);
    this.store = new Map();          // geomId → Mesh
    this.itemGeom = new Map();       // item id → geomId (items whose mesh does not depend on the product)
    this.nextId = GEOM_ID_BASE;
    this.voids = null;
    this.projs = null;
    this.tracking = false;           // 0.10 PERF.8 / 23: see sweep()
    this.fresh = []; this.shared = new Set(); this.direct = new Map();
  }

  get notes() { return this.g.notes; }

  clear() { this.store.clear(); this.itemGeom.clear(); this.g.places.clear(); this.voids = null; this.projs = null; }

  products({ types = null, exclude = DEFAULT_EXCLUDE } = {}) {
    const f = this.f, s = f.schema;
    const out = [];
    const skip = new Set(exclude.flatMap((t) => s.subtypes(t)));
    const roots = types ? types.flatMap((t) => s.subtypes(t)) : s.subtypes('IFCPRODUCT');
    for (const t of new Set(roots)) {
      if (skip.has(t) && !(types && types.includes(t))) continue;
      for (const id of f.ofType(t)) {
        if (f.attr(id, 'Representation') && f.attr(id, 'ObjectPlacement') !== undefined) out.push(id);
      }
    }
    return out.sort((a, b) => a - b);
  }

  /** The body representations of a product (IfcShapeRepresentation ids). */
  bodyReps(pid) {
    const g = this.g;
    const pds = g.ref(g.a(pid, 'Representation'));
    if (pds === null) return [];
    const reps = g.refs(g.a(pds, 'Representations'));
    const body = [], other = [];
    for (const r of reps) {
      const ident = String(g.str(g.a(r, 'RepresentationIdentifier')) || '').toUpperCase();
      const type = String(g.str(g.a(r, 'RepresentationType')) || '').toUpperCase().replace(/[\s_-]/g, '');
      if (BODY_IDS.has(ident)) body.push(r);
      else if (!ident && SOLID_TYPES.has(type)) other.push(r);
      else if (!SKIP_IDS.has(ident) && SOLID_TYPES.has(type) && type !== 'CURVE3D') other.push(r);
    }
    return body.length ? body : other;
  }

  /** Opening meshes of an element (one per opening item), in the element's own frame; null when it has none. */
  openings(pid, world) {
    if (!this.voids) this.voids = this.f.inverse('IFCRELVOIDSELEMENT', 'RelatingBuildingElement');
    return this.features(this.voids.get(pid), 'RelatedOpeningElement', world);
  }

  /** Meshes of what IfcRelProjectsElement adds to an element, in the element's own frame; null when nothing is. */
  projections(pid, world) {
    if (!this.projs) this.projs = this.f.inverse('IFCRELPROJECTSELEMENT', 'RelatingElement');
    return this.features(this.projs.get(pid), 'RelatedFeatureElement', world);
  }

  features(rels, end, world) {
    if (!rels || !rels.length) return null;
    const g = this.g;
    const inv = invert(world) || I4();
    const out = [];
    for (const r of rels) {
      const op = g.ref(g.a(r, end));
      if (op === null) continue;
      const ow = g.placement(g.ref(g.a(op, 'ObjectPlacement')));
      const toLocal = mul(inv, ow);
      for (const rep of this.bodyReps(op)) for (const it of g.refs(g.a(rep, 'Items'))) {
        for (const p of this.item(it, I4(), null, 0, true)) {
          const m = new Mesh().append(this.store.get(p.geomId) || p.mesh, mul(toLocal, p.matrix));
          if (!m.isEmpty) out.push(m);
        }
      }
    }
    return out.length ? out : null;
  }

  pieces(pid) {
    const g = this.g;
    const world = g.placement(g.ref(g.a(pid, 'ObjectPlacement')));
    const fallback = this.st.productColor(pid);
    const raw = [];
    for (const rep of this.bodyReps(pid)) for (const it of g.refs(g.a(rep, 'Items'))) raw.push(...this.item(it, I4(), null, 0, false));
    if (!raw.length) return [];
    const cuts = this.openings(pid, world), adds = this.projections(pid, world);
    const out = [];
    if (adds) {   // body and what is added joined into one piece, the openings cut from the whole
      let body = null;
      for (const p of raw) {
        const m = new Mesh().append(this.store.get(p.geomId) || p.mesh, p.matrix);
        body = body ? this.join(body, m) : m;
      }
      for (const m of adds) body = this.join(body, m);
      if (cuts) body = subtractAll(body, cuts, g) || body;
      const id = this.keep(body);
      return body.isEmpty ? [] : [{ geomId: id, matrix: world, color: raw[0].color || fallback || Styles.DEFAULT }];
    }
    for (const p of raw) {
      const color = p.color || fallback || Styles.DEFAULT;
      if (cuts) {
        // bake the piece into the element's frame and cut the openings from it
        const baked = new Mesh().append(this.store.get(p.geomId) || p.mesh, p.matrix);
        const cut = subtractAll(baked, cuts, g);
        if (cut && cut.isEmpty && !baked.isEmpty) g.note('An element lies wholly inside its own openings and is cut away (as the file says)');
        const id = this.keep(cut || baked);
        out.push({ geomId: id, matrix: world, color });
      } else {
        const id = p.geomId ?? this.keep(p.mesh);
        out.push({ geomId: id, matrix: mul(world, p.matrix), color });
      }
    }
    return out.filter((p) => !this.store.get(p.geomId).isEmpty);
  }

  /** a ∪ b; both kept as they are (overlapping) when no boolean engine can join them. */
  join(a, b) {
    const r = hasManifold() ? boolean('UNION', a, b, this.g) : null;
    if (r) return r;
    this.g.note('What is added to an element could not be joined to it and is drawn over it');
    return new Mesh().append(a).append(b);
  }

  /**
   * Figures of a product with curved parts as its true curves give them, whatever cuts it (openings, clippings, booleans, revolves):
   * the shape is built with 72, 144 and 288 segments to a circle and the limit taken (the error falls with the square of the segment
   * count). `figures(pieces [{pos, idx, matrix}], lengthUnit)` → {name: number}. Returns the limits of the names that change with the
   * segment count and converge that way (the drawn mesh's own number stands for any other), or null: nothing curved.
   */
  trueFigures(pid, figures) {
    if (!this.hasCurves(pid)) return null;
    const at = (n) => withCircleSegments(n, () => {
      // one finer builder per segment count, kept: it reads the file's styles and voids once, not once per element
      this.fine = this.fine || new Map();
      let fresh = this.fine.get(n);
      if (!fresh) this.fine.set(n, fresh = new Geometry(this.f));
      const out = figures(fresh.pieces(pid).map((p) => ({ ...fresh.mesh(p.geomId), matrix: p.matrix })), fresh.g.lengthUnit || 1);
      fresh.clear();
      return out;
    });
    const a = at(72), b = at(144), c = at(288), out = {};
    for (const k of Object.keys(c)) {
      const d1 = b[k] - a[k], d2 = c[k] - b[k];
      if (!(c[k] > 0) || Math.abs(d2) <= 1e-10 * c[k]) continue;   // nothing that changes with the segment count
      if (d1 / d2 > 3 && d1 / d2 < 5) out[k] = c[k] + d2 / 3;     // the square law (else: a cut that came out differently, say)
    }
    return out;
  }

  /** The volume (m³) from trueFigures, or null. */
  trueVolume(pid) {
    return this.trueFigures(pid, (pieces, u) => {
      let v = 0;
      for (const { pos, idx, matrix: m } of pieces) {
        let sum = 0;
        for (let i = 0; i < idx.length; i += 3) {
          const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
          sum += (pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) - pos[a + 1] * (pos[b] * pos[c + 2] - pos[b + 2] * pos[c]) + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c])) / 6;
        }
        v += Math.abs(sum * (m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2])));
      }
      return { volume: v * u * u * u };
    })?.volume ?? null;
  }

  /** Does the body, or an opening in it, name a curve or a round solid anywhere? */
  hasCurves(pid) {
    const g = this.g;
    if (!this.voids) this.voids = this.f.inverse('IFCRELVOIDSELEMENT', 'RelatingBuildingElement');
    const seen = new Set(), todo = [...this.bodyReps(pid)];
    for (const r of this.voids.get(pid) || []) { const op = g.ref(g.a(r, 'RelatedOpeningElement')); if (op !== null) todo.push(...this.bodyReps(op)); }
    if (!this.projs) this.projs = this.f.inverse('IFCRELPROJECTSELEMENT', 'RelatingElement');
    for (const r of this.projs.get(pid) || []) { const op = g.ref(g.a(r, 'RelatedFeatureElement')); if (op !== null) todo.push(...this.bodyReps(op)); }
    const walk = (v) => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') { if ('ref' in v) todo.push(v.ref); else if ('value' in v) walk(v.value); } };
    while (todo.length && seen.size < 4000) {
      const id = todo.pop();
      if (seen.has(id)) continue;
      seen.add(id);
      const t = g.t(id);
      if (/CIRCLE|ELLIPSE|CIRCULAR|SPHERE|REVOLVED|SWEPTDISK|CYLINDRICAL/.test(t || '')) return true;
      if (t === 'IFCINDEXEDPOLYCURVE' && JSON.stringify(this.f.params(id)).includes('IFCARCINDEX')) return true;   // straight outlines use it too
      if (t !== 'IFCGEOMETRICREPRESENTATIONCONTEXT' && t !== 'IFCGEOMETRICREPRESENTATIONSUBCONTEXT') walk(this.f.params(id));
    }
    return false;
  }

  keep(mesh) { const id = this.nextId++; this.store.set(id, mesh); if (this.tracking) this.fresh.push(id); return id; }

  /**
   * 0.10 PERF.8 / PERF.23: while a whole model is streamed into a viewer, every mesh was kept in `store` (and every leaf item in `itemGeom`) for the
   * life of the model: about 1 GB of JS heap per 100 MB of IFC. With tracking on, sweep() (called after each element has been copied out) drops what
   * that element made, except leaf meshes reached through a mapped item (those are shared by every instance of the type and stay). Anything dropped
   * is built again on demand, so a later GetFlatMesh gives the same result.
   */
  sweep() {
    for (const id of this.fresh) {
      if (this.shared.has(id)) continue;
      this.store.delete(id);
      const it = this.direct.get(id);
      if (it !== undefined) { this.itemGeom.delete(it); this.direct.delete(id); }
    }
    this.fresh.length = 0;
  }

  mesh(id) { return this.store.get(id) || null; }

  /**
   * One representation item → [{ geomId | mesh, matrix (item → representation frame), color }]. Leaf meshes that do not
   * depend on their product are stored once by item id.
   */
  item(id, m, color, depth, forCut) {
    const g = this.g;
    if (id === null || depth > 24) return [];
    const t = g.t(id);
    const own = this.st.itemColor(id) || color;
    if (t === 'IFCMAPPEDITEM') {
      const src = g.ref(g.a(id, 'MappingSource'));
      const origin = g.ref(g.a(src, 'MappingOrigin'));
      const om = g.t(origin)?.startsWith('IFCCARTESIANTRANSFORMATIONOPERATOR') ? g.operator(origin) : g.axis2(origin);
      const tm = mul(m, mul(g.operator(g.ref(g.a(id, 'MappingTarget'))), om));
      const rep = g.ref(g.a(src, 'MappedRepresentation'));
      return g.refs(g.a(rep, 'Items')).flatMap((it) => this.item(it, tm, own, depth + 1, forCut));
    }
    let geomId = this.itemGeom.get(id);
    if (geomId === undefined) {
      let mesh;
      try { mesh = this.leaf(id, t, depth); } catch (e) { g.note('A ' + (g.s.pretty(t) || 'shape') + ' could not be built: ' + e.message); mesh = null; }
      if (!mesh) return [];
      geomId = this.keep(mesh);
      this.itemGeom.set(id, geomId);
      if (depth > 0) this.shared.add(geomId); else this.direct.set(geomId, id);
    }
    return [{ geomId, matrix: m, color: own }];
  }

  /** A leaf item's mesh in its own frame (booleans resolved here), or null. */
  leaf(id, t, depth) {
    const g = this.g;
    switch (t) {
      case 'IFCEXTRUDEDAREASOLID': case 'IFCEXTRUDEDAREASOLIDTAPERED': return extruded(g, id);
      case 'IFCREVOLVEDAREASOLID': case 'IFCREVOLVEDAREASOLIDTAPERED': return revolved(g, id);
      case 'IFCSWEPTDISKSOLID': case 'IFCSWEPTDISKSOLIDPOLYGONAL': return sweptDisk(g, id);
      case 'IFCSURFACECURVESWEPTAREASOLID': case 'IFCFIXEDREFERENCESWEPTAREASOLID': case 'IFCDIRECTRIXCURVESWEPTAREASOLID': return sweptArea(g, id);
      case 'IFCBLOCK': case 'IFCRIGHTCIRCULARCYLINDER': case 'IFCRIGHTCIRCULARCONE': case 'IFCSPHERE': case 'IFCRECTANGULARPYRAMID': return primitive(g, id);
      case 'IFCFACETEDBREP': case 'IFCFACETEDBREPWITHVOIDS': return brep(g, id);
      case 'IFCADVANCEDBREP': case 'IFCADVANCEDBREPWITHVOIDS': return advancedBrep(g, id);
      case 'IFCPOLYGONALFACESET': case 'IFCTRIANGULATEDFACESET': case 'IFCTRIANGULATEDIRREGULARNETWORK': return faceSet(g, id);
      case 'IFCSHELLBASEDSURFACEMODEL': case 'IFCFACEBASEDSURFACEMODEL': return surfaceModel(g, id);
      case 'IFCCLOSEDSHELL': case 'IFCOPENSHELL': case 'IFCCONNECTEDFACESET': { const m = new Mesh(); shellFaces(g, id, m); return m; }
      case 'IFCBOUNDINGBOX': return boundingBox(g, id);
      case 'IFCSECTIONEDSOLIDHORIZONTAL': return sectionedSolid(g, id);
      case 'IFCCSGSOLID': return this.operand(g.ref(g.a(id, 'TreeRootExpression')), depth + 1);
      case 'IFCBOOLEANRESULT': case 'IFCBOOLEANCLIPPINGRESULT': return this.booleanResult(id, depth);
      case 'IFCGEOMETRICSET': case 'IFCGEOMETRICCURVESET': case 'IFCPOLYLINE': case 'IFCINDEXEDPOLYCURVE': case 'IFCCOMPOSITECURVE':
      case 'IFCTRIMMEDCURVE': case 'IFCCARTESIANPOINT': case 'IFCTEXTLITERAL': case 'IFCTEXTLITERALWITHEXTENT': case 'IFCANNOTATIONFILLAREA':
      case 'IFCCIRCLE': case 'IFCLINE': case 'IFCSTYLEDITEM':
        return null;   // curves, points and text: not part of a body
      default:
        if (t) g.note(g.s.pretty(t) + ' is not drawn yet');
        return null;
    }
  }

  /** A boolean operand: a solid, a half-space (only as a second operand), a nested boolean or a CSG primitive. */
  operand(id, depth) {
    const t = this.g.t(id);
    return this.leaf(id, t, depth + 1) || new Mesh();
  }

  booleanResult(id, depth) {
    const g = this.g;
    const op = g.enm(g.a(id, 'Operator')) || 'DIFFERENCE';
    const a = this.operand(g.ref(g.a(id, 'FirstOperand')), depth);
    const bId = g.ref(g.a(id, 'SecondOperand'));
    const bt = g.t(bId);
    if (bt && g.s.isA(bt, 'IFCHALFSPACESOLID')) {
      if (op === 'DIFFERENCE') return halfSpaceCut(g, a, bId);
      g.note('Only differences with half-spaces are cut');
      return a;
    }
    const b = this.operand(bId, depth);
    if (op === 'UNION' && !hasManifold()) return new Mesh().append(a).append(b);
    const r = boolean(op, a, b, g);
    if (r) return r;
    g.note(hasManifold() ? 'A boolean was left uncut (an operand is not a closed solid)' : 'Booleans are not cut (no boolean engine loaded)');
    return op === 'UNION' ? new Mesh().append(a).append(b) : a;
  }
}
