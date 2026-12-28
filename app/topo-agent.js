/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — tool definitions and results are read by the assistant (MCP), not shown on the page (AGENTS-SPEC §5) */
/**
 * topo-agent.js — point-by-point editing of the existing-ground TIN for AI assistants and scripts (ТЗ-001).
 * No DOM; tests/bin/test-civilcraft-topo-surface.mjs drives the tools through host.js's dispatcher.
 *
 * Every edit tool uses the journal in state.surface.edits (surface-edit.js), so:
 *   - the survey point table is never mutated by an edit;
 *   - one call = one undo step through project.change / editPointTable;
 *   - edits are replayed whenever the surface is triangulated again;
 *   - preview: true is handled by host.js with civilRollback (nothing stays in the document).
 *
 * Coordinates are in project units (eastings x, northings y, elevation z), as in surface_elevation and points_add.
 * `at` accepts [x, y] or { x, y }; `to` likewise. Point edits on a breakline or boundary vertex are refused:
 * that line must be edited instead.
 */
import * as SE from './surface-edit.js';
import { gridVolume } from './grading.js';
import { writeDxf } from './dxf.js';
import { UNITS } from './units.js';
import { t } from './i18n.js';

const LIMIT = 1000;
const r6 = (v) => (v === null || v === undefined || !Number.isFinite(v) ? null : Math.round(v * 1e6) / 1e6);
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const XY = { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } }, required: ['x', 'y'], additionalProperties: false };
const AT = { description: 'A plan point: [x, y] or {x, y} in project units.', oneOf: [{ type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 }, XY] };
const POLY = { type: 'array', items: XY, minItems: 3, maxItems: 10000 };
const xyOf = (v, name = 'point') => {
  let x, y;
  if (Array.isArray(v)) [x, y] = v;
  else if (v && typeof v === 'object') ({ x, y } = v);
  if (!num(x) || !num(y) || Math.abs(x) > 1e9 || Math.abs(y) > 1e9) throw new Error(name + ' must be finite coordinates [x, y] or {x, y} in project units.');
  return { x, y };
};
const checkZ = (z, name = 'elevation') => {
  if (!num(z) || Math.abs(z) > 1e7) throw new Error(name + ' must be a finite elevation in project units.');
  return z;
};
const surfaceOf = (p) => {
  const S = p.eg().surface;
  if (!S) throw new Error('The site has no existing-ground surface (no points with elevations).');
  return S;
};
const editState = (p, i) => p.eg().report?.edits?.[i]?.state || 'dormant';

/** Description of one journal entry for a person or an assistant. */
export function describeEdit(e) {
  const u = (v) => r6(v);
  if (e.k === 'tri') { const c = { x: (e.pts[0].x + e.pts[1].x + e.pts[2].x) / 3, y: (e.pts[0].y + e.pts[1].y + e.pts[2].y) / 3 }; return 'Deleted triangle near ' + u(c.x) + ', ' + u(c.y); }
  if (e.k === 'line') return 'Deleted triangles along ' + e.pts.length + '-point line from ' + u(e.pts[0].x) + ', ' + u(e.pts[0].y);
  if (e.k === 'add') return 'Added surface point at ' + u(e.x) + ', ' + u(e.y) + ', elevation ' + u(e.z);
  if (e.k === 'rm') return 'Removed surface point at ' + u(e.x) + ', ' + u(e.y);
  if (e.k === 'elev') return 'Changed elevation at ' + u(e.x) + ', ' + u(e.y) + ' from ' + u(e.oldZ) + ' to ' + u(e.z);
  if (e.k === 'move') return 'Moved surface point from ' + u(e.from.x) + ', ' + u(e.from.y) + ' to ' + u(e['to'].x) + ', ' + u(e['to'].y) + (num(e.z) ? ', elevation ' + u(e.z) : '');
  if (e.k === 'flip') return 'Flipped edge near ' + u((e.c.x + e.d.x) / 2) + ', ' + u((e.c.y + e.d.y) / 2);
  return e.k;
}

const FLIP_WHY = {
  none: 'No triangle there. Click on the surface.',
  border: 'That edge is on the outside of the surface: only one triangle has it.',
  fixed: 'That edge is part of a breakline or the boundary, so it stays.',
  concave: 'That edge cannot be swapped: the two triangles do not make a convex four-sided shape.',
};

export function topoTools(app, P) {
  /** One journal edit, one undo step. */
  const addEdit = (label, edit, app) => {
    P().change(label, (s) => { (s.surface.edits ||= []).push(edit); });
    app.changed?.();
    const i = P().state.surface.edits.length - 1;
    return { edit, index: i, state: editState(P(), i), describe: describeEdit(edit), triangles: surfaceOf(P()).nT, edits: P().state.surface.edits.length, undo: label };
  };
  /** Find the TIN vertex at `at`, and refuse edits on breakline / boundary vertices. */
  const pickVertex = (p, at, action) => {
    const S = surfaceOf(p), q = xyOf(at, 'at'), v = SE.nearestVertex(S, q.x, q.y, 5e-4);
    if (!v) throw new Error('No surface vertex at ' + r6(q.x) + ', ' + r6(q.y) + ' (within 0.0005 project units). Nothing was changed.');
    if (SE.vertexOnLine(v, p.egBreaklines(), p.state.surface.boundary)) throw new Error('That vertex belongs to a breakline or the boundary, so it cannot be ' + action + '. Edit the line instead.');
    return { S, q, v };
  };
  const similar = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) <= 5e-4;
  const poly = (v, name, min = 3) => {
    if (!Array.isArray(v) || v.length < min || v.length > 10000) throw new Error(name + ' must be an array of at least ' + min + ' {x, y} points.');
    return v.map((q, i) => xyOf(q, name + '[' + i + ']'));
  };

  return [
    {
      name: 'toposurface_describe', group: 'read', title: 'Describe the topographic surface',
      description: 'Existing-ground TIN of the open CivilCraft site: points, triangles, z range, area, bounds, breaklines, boundary, longest outside edge, contour interval, display style and surface edits.',
      run: () => {
        const p = P(), s = p.state, S = p.eg().surface;
        if (!S) return { name: s.surface.name || t('surface.eg'), surface: null, edits: { total: (s.surface.edits || []).length, applied: 0, dormant: 0 } };
        const st = S.stats(), E = s.surface.edits || [], states = p.eg().report?.edits || [];
        return {
          name: s.surface.name || t('surface.eg'), units: s.units, surface: 'existingGround',
          method: s.surface.method || 'tin',
          points: st.points, triangles: st.triangles, minZ: r6(st.minZ), maxZ: r6(st.maxZ), meanZ: r6(st.meanZ),
          area2d: r6(st.area2d), area3d: r6(st.area3d), bounds: st.bounds,
          breaklines: p.egBreaklines().length, boundary: s.surface.boundary ? s.surface.boundary.length : 0,
          longestOutsideEdge: r6(Number(s.surface.maxEdge) || 0), contourInterval: r6(Number(s.display.interval) || 0),
          style: { points: !!s.display.points, triangles: !!s.display.triangles, contours: !!s.display.contours, breaklines: !!s.display.breaklines },
          report: { errors: p.eg().report?.errors || [], notes: p.eg().report?.notes || [] },
          edits: { total: E.length, applied: states.filter((x) => x.state === 'applied').length, dormant: states.filter((x) => x.state === 'dormant').length },
        };
      },
    },
    {
      name: 'topo_elevation', group: 'read', title: 'Topographic surface elevations',
      description: 'Elevation of the existing-ground surface at given points; null where a point is off the surface.',
      inputSchema: { type: 'object', properties: { points: { type: 'array', items: XY, minItems: 1, maxItems: LIMIT, description: 'Points {x, y} in project units.' } }, required: ['points'], additionalProperties: false },
      run: (a) => {
        const S = surfaceOf(P());
        return { surface: 'existingGround', points: a.points.map((q) => ({ x: q.x, y: q.y, z: r6(S.elevationAt(q.x, q.y)) })) };
      },
    },
    {
      name: 'topo_volume', group: 'read', title: 'Cut and fill of the topographic surface',
      description: 'Cut and fill (grid method) between the existing ground and the graded surface inside a region, or between the existing ground and a flat datum.',
      inputSchema: { type: 'object', properties: { datum: { type: 'number' }, region: { ...POLY, description: 'Closed outline [{x, y}, …].' }, cell: { type: 'number', minimum: 0.001, maximum: 1e6 } }, additionalProperties: false },
      run: (a) => {
        const p = P(), eg = surfaceOf(p), u = UNITS[p.state.units] || UNITS.ft;
        const shape = (v) => ({ cut: r6(v.cut / u.volPer), fill: r6(v.fill / u.volPer), net: r6((v.fill - v.cut) / u.volPer), unit: u.vol, area: r6(v.area), cell: r6(v.cell), cells: v.cells });
        if (a.datum !== undefined) {
          const flat = { bounds: eg.bounds, elevationAt: (x, y) => (eg.elevationAt(x, y) === null ? null : a.datum) };
          return { between: 'existing ground and elevation ' + a.datum, ...shape(gridVolume(eg, flat, { region: a.region || null, cell: a.cell })) };
        }
        const g = p.graded().surface;
        if (!g || g === eg) throw new Error('The site has no graded surface yet: give `datum` to measure against a level.');
        return { between: 'existing ground and graded surface', ...shape(gridVolume(eg, g, { region: a.region || null, cell: a.cell })) };
      },
    },
    {
      name: 'topo_edits_list', group: 'read', title: 'List surface edits',
      description: 'The Definition › Edits journal of the existing-ground surface: order, type, position, old/new values and whether each edit is applied or dormant.',
      run: () => {
        const p = P(), E = p.state.surface.edits || [], states = p.eg().report?.edits || [];
        return {
          total: E.length,
          applied: states.filter((x) => x.state === 'applied').length,
          dormant: states.filter((x) => x.state === 'dormant').length,
          edits: E.map((e, i) => ({ n: i + 1, k: e.k, state: states[i]?.state || 'dormant', count: states[i]?.n || 0, edit: e, description: describeEdit(e) })),
        };
      },
    },
    {
      name: 'toposurface_create', group: 'edit', rollbackPreview: true, title: 'Create or rebuild the topographic surface',
      description: 'Set the existing-ground survey points (when `points` is given), breaklines, boundary, longest outside edge and contour interval. One undo step. Needs at least 3 non-collinear points with elevations.',
      inputSchema: { type: 'object', properties: {
        points: { type: 'array', maxItems: 100000, description: 'Survey points {x, y, z, n?, d?}; replaces the current point table.', items: { type: 'object', properties: { n: { type: 'string', maxLength: 40 }, x: { type: 'number' }, y: { type: 'number' }, z: { type: ['number', 'null'] }, d: { type: 'string', maxLength: 200 } }, required: ['x', 'y'] } },
        breaklines: { type: 'array', maxItems: 1000, description: 'Drawn breaklines: arrays of {x, y, z} points.', items: { type: 'array', minItems: 2, maxItems: 10000, items: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' }, z: { type: 'number' } }, required: ['x', 'y', 'z'] } } },
        boundary: { ...POLY, description: 'Outer boundary [{x, y}, …], or null to remove it.' },
        longestOutsideEdge: { type: 'number', minimum: 0, description: 'Longest outside edge (0 keeps all triangles).' },
        interval: { type: 'number', minimum: 0, description: 'Contour interval (0 hides contours).' },
        name: { type: 'string', maxLength: 200 },
      }, additionalProperties: false },
      run: (a) => {
        const p = P(), s = p.state;
        if (a.boundary && !SE.isSimple(a.boundary)) throw new Error('The boundary crosses itself or has fewer than 3 distinct corners. Nothing was changed.');
        if (a.breaklines) for (const b of a.breaklines) { poly(b, 'breakline', 2); for (let i = 0; i < b.length; i++) checkZ(b[i].z, 'breakline[' + i + '].z'); }
        let pts = null;
        if (a.points) {
          if (a.points.length < 3) throw new Error('A surface needs at least 3 points with elevations.');
          let next = Math.max(0, ...p.points.map((q) => Number(q.n)).filter(Number.isInteger)) + 1;
          const used = new Set();
          pts = a.points.map((q, i) => {
            xyOf(q, 'points[' + i + ']');
            if (q.z !== undefined && q.z !== null) checkZ(q.z, 'points[' + i + '].z');
            let n = q.n !== undefined ? String(q.n).trim() : null;
            if (!n) { while (used.has(String(next))) next++; n = String(next++); }
            if (used.has(n)) throw new Error('Point number ' + n + ' is used twice. Nothing was changed.');
            used.add(n);
            return { n, x: q.x, y: q.y, z: q.z ?? null, d: String(q.d || '').replace(/[\u0000-\u001f]/g, ' ') };
          });
          if (pts.filter((q) => num(q.z)).length < 3) throw new Error('A surface needs at least 3 points with elevations.');
        }
        const label = 'Assistant: create topographic surface';
        const applyState = (st) => {
          if (a.breaklines) st.surface.breaklines = a.breaklines.map((b, i) => ({ name: 'Breakline ' + (i + 1), pts: b.map((q) => ({ x: q.x, y: q.y, ...(num(q.z) ? { z: q.z } : {}) })) }));
          if (a.boundary !== undefined) st.surface.boundary = a.boundary ? a.boundary.map((q) => ({ x: q.x, y: q.y })) : null;
          if (a.longestOutsideEdge !== undefined) st.surface.maxEdge = a.longestOutsideEdge;
          if (a.interval !== undefined) st.display.interval = a.interval;
          if (a.name !== undefined) st.surface.name = a.name;
        };
        if (pts) p.editPointTable(label, (ed, st) => { ed.removeWhere(() => true); ed.add(pts); applyState(st); });
        else p.change(label, applyState);
        app.changed?.();
        const r = p.eg();
        if (!r.surface) throw new Error((r.report.errors || []).join(' ') || 'The points cannot make a surface (at least 3 non-collinear points with elevations are needed).');
        const stt = r.surface.stats();
        return { name: p.state.surface.name, points: stt.points, triangles: stt.triangles, minZ: r6(stt.minZ), maxZ: r6(stt.maxZ), area2d: r6(stt.area2d), report: r.report, undo: label };
      },
    },
    {
      name: 'topo_point_add', group: 'edit', rollbackPreview: true, title: 'Add a point to the topographic surface',
      description: 'Add a surface point at {x, y, z} as a journal edit (the survey table is unchanged). One undo step.',
      inputSchema: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' }, z: { type: 'number' } }, required: ['x', 'y', 'z'], additionalProperties: false },
      run: (a) => {
        xyOf(a, 'point'); checkZ(a.z);
        surfaceOf(P());
        return addEdit('Assistant: add surface point', { k: 'add', x: a.x, y: a.y, z: a.z }, app);
      },
    },
    {
      name: 'topo_point_delete', group: 'edit', rollbackPreview: true, title: 'Remove a point from the surface',
      description: 'Leave the surface vertex at `at` out of the triangulation as a journal edit. The survey point stays in the project. Breakline and boundary vertices are refused.',
      inputSchema: { type: 'object', properties: { at: AT }, required: ['at'], additionalProperties: false },
      run: (a) => {
        const p = P(), { v } = pickVertex(p, a.at, 'removed');
        return addEdit('Assistant: remove surface point', { k: 'rm', x: v.x, y: v.y, oldZ: r6(v.z) }, app);
      },
    },
    {
      name: 'topo_point_move', group: 'edit', rollbackPreview: true, title: 'Move a surface point',
      description: 'Move the surface vertex at `at` to `to` in plan, and to `z` as well when `z` is given. The survey point stays untouched; one journal edit and one undo step.',
      inputSchema: { type: 'object', properties: { at: AT, to: AT, z: { type: 'number' } }, required: ['at', 'to'], additionalProperties: false },
      run: (a) => {
        const p = P(), { v } = pickVertex(p, a.at, 'moved'), to = xyOf(a['to'], 'to');
        if (Math.hypot(to.x - v.x, to.y - v.y) <= 5e-4 && (a.z === undefined || Math.abs(a.z - v.z) <= 1e-9)) throw new Error('The new position is the same as the current one. Nothing was changed.');
        if (a.z !== undefined) checkZ(a.z);
        return addEdit('Assistant: move surface point', { k: 'move', from: { x: v.x, y: v.y }, to, ...(a.z !== undefined ? { z: a.z } : {}), oldZ: r6(v.z) }, app);
      },
    },
    {
      name: 'topo_point_elevation', group: 'edit', rollbackPreview: true, title: 'Elevation point: set a surface vertex elevation',
      description: 'Change only the elevation Z of the surface vertex at `at`. The survey point stays untouched; one journal edit and one undo step.',
      inputSchema: { type: 'object', properties: { at: AT, z: { type: 'number' } }, required: ['at', 'z'], additionalProperties: false },
      run: (a) => {
        const p = P(), { v } = pickVertex(p, a.at, 'modified'), z = checkZ(a.z);
        if (Math.abs(z - v.z) <= 1e-9) throw new Error('The elevation is already ' + r6(v.z) + '. Nothing was changed.');
        return addEdit('Assistant: modify surface point elevation', { k: 'elev', x: v.x, y: v.y, z, oldZ: r6(v.z) }, app);
      },
    },
    {
      name: 'topo_edge_swap', group: 'edit', rollbackPreview: true, title: 'Swap a TIN edge',
      description: 'Swap the diagonal of the two triangles sharing the edge nearest `at`. Clicking the swapped diagonal again removes the flip edit. Outer edges, breaklines, boundary edges and concave pairs are refused with a reason.',
      inputSchema: { type: 'object', properties: { at: AT }, required: ['at'], additionalProperties: false },
      run: (a) => {
        const p = P(), S = surfaceOf(p), q = xyOf(a.at, 'at'), f = SE.flipAt(S, q.x, q.y);
        if (!f.ok) throw new Error((FLIP_WHY[f.why] || f.why) + ' Nothing was changed.');
        const E = p.state.surface.edits || [];
        const back = E.findIndex((e) => e.k === 'flip' && ((similar(e.c, f.a) && similar(e.d, f.b)) || (similar(e.c, f.b) && similar(e.d, f.a))));
        if (back >= 0) {
          p.change('Assistant: put edge back', (s) => { s.surface.edits.splice(back, 1); if (!s.surface.edits.length) delete s.surface.edits; });
          app.changed?.();
          return { undone: true, index: back, triangles: surfaceOf(p).nT, edits: (p.state.surface.edits || []).length, undo: 'Assistant: put edge back' };
        }
        return addEdit('Assistant: swap TIN edge', { k: 'flip', a: f.a, b: f.b, c: f.c, d: f.d }, app);
      },
    },
    {
      name: 'topo_triangle_delete', group: 'edit', rollbackPreview: true, title: 'Delete a TIN triangle',
      description: 'Delete the triangle containing `at`, as a journal edit kept on retriangulation.',
      inputSchema: { type: 'object', properties: { at: AT }, required: ['at'], additionalProperties: false },
      run: (a) => {
        const S = surfaceOf(P()), q = xyOf(a.at, 'at'), T = SE.triangleAt(S, q.x, q.y);
        if (!T) throw new Error('No triangle at ' + r6(q.x) + ', ' + r6(q.y) + '. Nothing was changed.');
        return addEdit('Assistant: delete surface triangle', { k: 'tri', pts: T.pts.map((v) => ({ x: v.x, y: v.y })) }, app);
      },
    },
    {
      name: 'topo_delete_by_line', group: 'edit', rollbackPreview: true, title: 'Delete TIN triangles along a line',
      description: 'Delete every triangle a polyline passes through. A line that only runs along edges deletes nothing.',
      inputSchema: { type: 'object', properties: { points: { ...POLY, minItems: 2, description: 'Polyline [{x, y}, …] in project units.' } }, required: ['points'], additionalProperties: false },
      run: (a) => {
        const S = surfaceOf(P()), pts = poly(a.points, 'points', 2), n = SE.crossedBy(S, pts);
        if (!n) throw new Error('The line passes through no triangles. Nothing was changed.');
        return addEdit('Assistant: delete triangles by line', { k: 'line', pts }, app);
      },
    },
    {
      name: 'topo_boundary_set', group: 'edit', rollbackPreview: true, title: 'Set the surface boundary',
      description: 'Trim the existing-ground TIN to a simple closed outline [{x, y}, …], in one undo step. Replaces any existing boundary.',
      inputSchema: { type: 'object', properties: { points: POLY }, required: ['points'], additionalProperties: false },
      run: (a) => {
        const b = poly(a.points, 'points');
        if (!SE.isSimple(b)) throw new Error('The boundary crosses itself or has zero area. Nothing was changed.');
        P().change('Assistant: set surface boundary', (s) => { s.surface.boundary = b; });
        app.changed?.();
        const r = P().eg();
        if (!r.surface) throw new Error((r.report.errors || []).join(' ') || 'No triangles are left inside the boundary.');
        return { corners: b.length, triangles: r.surface.nT, area2d: r6(r.surface.stats().area2d), notes: r.report.notes, undo: 'Assistant: set surface boundary' };
      },
    },
    {
      name: 'topo_boundary_remove', group: 'edit', rollbackPreview: true, title: 'Remove the surface boundary',
      description: 'Remove the outer boundary and retriangulate to the limits of the points, in one undo step.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      run: () => {
        const p = P();
        if (p.state.surface.tin) throw new Error('A surface read from a file as triangles has no boundary of its own.');
        if (!p.state.surface.boundary) throw new Error('The surface has no boundary to remove.');
        p.change('Assistant: remove surface boundary', (s) => { s.surface.boundary = null; });
        app.changed?.();
        return { boundary: null, triangles: surfaceOf(p).nT, undo: 'Assistant: remove surface boundary' };
      },
    },
    {
      name: 'topo_breakline_add', group: 'edit', rollbackPreview: true, title: 'Add a breakline to the surface',
      description: 'Add a drawn breakline through {x, y, z?} points. Missing elevations are sampled from the current surface. Triangles will not cross it. One undo step.',
      inputSchema: { type: 'object', properties: { points: { type: 'array', minItems: 2, maxItems: 10000, items: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' }, z: { type: 'number' } }, required: ['x', 'y'], additionalProperties: false } }, name: { type: 'string', maxLength: 200 } }, required: ['points'], additionalProperties: false },
      run: (a) => {
        const p = P(), S = surfaceOf(p), pts = [];
        for (let i = 0; i < a.points.length; i++) {
          const q = xyOf(a.points[i], 'points[' + i + ']');
          let z = a.points[i].z;
          if (z !== undefined) checkZ(z, 'points[' + i + '].z');
          else { z = S.elevationAt(q.x, q.y); if (!Number.isFinite(z)) throw new Error('Breakline point ' + i + ' is outside the surface: give its elevation z.'); }
          pts.push({ x: q.x, y: q.y, z });
        }
        const name = String(a.name || 'Breakline ' + ((p.state.surface.breaklines || []).length + 1));
        p.change('Assistant: add breakline', (s) => { (s.surface.breaklines ||= []).push({ name, pts }); });
        app.changed?.();
        const r = p.eg(), rep = r.report;
        if (rep.constraintFailures || (rep.notes || []).some((n) => n.match(/breakline/i))) throw new Error('Breakline could not be forced into the surface: ' + (rep.notes || []).join(' '));
        return { name, segments: pts.length - 1, triangles: r.surface?.nT ?? 0, breaklines: p.egBreaklines().length, notes: rep.notes, undo: 'Assistant: add breakline' };
      },
    },
    {
      name: 'topo_reset', group: 'edit', rollbackPreview: true, title: 'Remove all surface edits',
      description: 'Retriangulate the existing ground from its points and lines and drop every edit in the journal. Requires confirm: true; one undo step puts the edits back.',
      inputSchema: { type: 'object', properties: { confirm: { type: 'boolean', description: 'Must be true to remove all edits.' } }, additionalProperties: false },
      run: (a) => {
        if (a.confirm !== true) throw new Error('Pass confirm: true to remove all surface edits (Ctrl+Z puts them back).');
        const p = P(), n = (p.state.surface.edits || []).length;
        if (!n) throw new Error('There are no surface edits to remove.');
        p.change('Assistant: remove all surface edits', (s) => { delete s.surface.edits; });
        app.changed?.();
        return { removed: n, triangles: surfaceOf(p).nT, undo: 'Assistant: remove all surface edits' };
      },
    },
    {
      name: 'topo_contours_export', group: 'export', title: 'Export topographic contours as DXF',
      description: 'Write the current existing-ground contours to a DXF file (R12) at the given interval (default: the display interval). Without `path`, the bytes are returned.',
      inputSchema: { type: 'object', properties: { path: { type: 'string', maxLength: 4096 }, interval: { type: 'number', minimum: 0 }, overwrite: { type: 'boolean', default: false } }, additionalProperties: false },
      run: async (a) => {
        const p = P(), S = surfaceOf(p), interval = a.interval !== undefined ? a.interval : Number(p.state.display.interval) || 1;
        if (!(interval > 0)) throw new Error('The contour interval must be greater than zero (0 hides contours).');
        const contours = S.contours(interval), layer = 'C-TOPO-CONTR';
        const entities = contours.map((c) => ({ type: 'poly', layer, pts: c.pts.map((q) => ({ x: q.x, y: q.y })), closed: !!c.closed, elev: c.z }));
        const { text, report } = writeDxf({ units: p.state.units, layers: [{ name: layer, color: 'brown' }], entities });
        const bytes = new TextEncoder().encode(text);
        if (a.path) {
          if (!app.files?.available) throw new Error('File paths work only in CadCraft Studio (the desktop app).');
          const r = await app.files.write(a.path, bytes, { overwrite: a.overwrite });
          return { path: a.path, written: !!r, contours: contours.length, report };
        }
        if (app.download) app.download(bytes, (p.state.name || 'site').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_') + '-contours.dxf', 'application/dxf');
        return { contours: contours.length, bytes: bytes.length, report, ...(app.download ? { downloaded: true } : { text }) };
      },
    },
  ];
}
