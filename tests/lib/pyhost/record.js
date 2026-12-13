/* SPDX-License-Identifier: Apache-2.0 */
/**
 * record.js — Record steps for the Python panel (MW.437). DOM-free, no app imports; the tools are reached only through `call(name, args)`.
 * Nothing listens to edits: Record keeps a picture of the model as it is (levels, drawn walls with their doors and windows, counts of what
 * the read tools only count), and Stop compares the model with it. So Undo, a deleted step and an edited earlier step come out right with
 * no hook in the app, and the same code serves any app whose tools are named as BimCraft's are.
 *
 *   const rec = createRecorder({ call })      call(name, args) → the tool's result (the tool host's handler, schema-checked)
 *   await rec.start()          take the picture
 *   await rec.count()          → how many steps (calls + comments) the model differs by now
 *   await rec.stop()           → { text, steps, comments, calls }  the script
 *
 * What becomes a call: new levels (levels_add), new walls (walls_add: touching walls in one call, `w1 = …["walls"]`, then `w1[0]`), new
 * doors and windows (opening_add; on a wall made in the recording by that variable, on an older wall by a lookup line that comes first),
 * a wall moved or retyped (wall_change), a door or window changed (opening_change), a deleted wall, door or window (elements_delete).
 * What becomes a comment line, never dropped: a changed wall height, a level changed or removed, floors, ramps, columns and grid lines
 * the read tools only count, and an element that is in the model now but is not one the picture can tell apart.
 */

const r1 = (n) => Math.round(Number(n) * 10) / 10;
const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1;
const same = (a, b, tol = 0.05) => Math.abs(Number(a) - Number(b)) <= tol;

/** The model as the read tools tell it. */
export async function snapshot(call) {
  const d = await call('model_describe', {});
  const levels = (d.levels || []).map((l) => ({ name: l.name, guid: l.guid, elevation: l.elevation, height: l.height }));
  const walls = [];
  for (const l of levels) {
    const r = await call('walls_list', { level: l.guid });
    for (const w of r.walls || []) walls.push({ ...w, level: l.guid, levelName: l.name });
  }
  return {
    levels, walls, types: d.types || null,
    counts: { floors: d.floorsByOutline || 0, ramps: d.ramps || 0, columns: d.columns || 0 },
    grids: Array.isArray(d.grids) ? d.grids.slice() : [],
  };
}

const lit = (v) => {   // a Python literal
  if (v === null || v === undefined) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (typeof v === 'number') return String(Number.isInteger(v) ? v : r1(v));
  if (typeof v === 'string') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(lit).join(', ') + ']';
  if (v && v.__ref) return v.__ref;   // a variable or lookup the script made earlier
  if (v && typeof v === 'object') return '{' + Object.entries(v).map(([k, x]) => JSON.stringify(k) + ': ' + lit(x)).join(', ') + '}';
  return 'None';
};
export const ref = (name) => ({ __ref: name });
const call = (tool, args) => ({ tool, args });
export const callText = (s) => (s.as ? s.as + ' = ' : '') + 'cc.' + s.tool + '(' + Object.entries(s.args).map(([k, v]) => k + '=' + lit(v)).join(', ') + ')' + (s.pick ? s.pick : '') + (s.note ? '  # ' + s.note : '');

/** Walls touching end to start, in the order the tool lists them, as chains. A chain that returns to its start is closed. */
function chains(walls) {
  const out = [], used = new Set();
  for (let i = 0; i < walls.length; i++) {
    if (used.has(i)) continue;
    used.add(i);
    const c = [walls[i]];
    for (let grew = true; grew;) {
      grew = false;
      const last = c[c.length - 1];
      for (let j = 0; j < walls.length; j++) {
        if (used.has(j) || (walls[j].type || '') !== (last.type || '') || !same(walls[j].height, last.height, 1)) continue;
        if (near(walls[j].a, last.b)) { used.add(j); c.push(walls[j]); grew = true; break; }
      }
    }
    out.push(c);
  }
  return out;
}

const place = (w) => '(' + r1(w.a[0]) + ', ' + r1(w.a[1]) + ') to (' + r1(w.b[0]) + ', ' + r1(w.b[1]) + ')';

/** The steps that turn `before` into `after`: { steps: [{ tool, args, as?, pick?, note? }], comments: [text], lookups: [{ name, level, index, note }] } */
export function diff(before, after) {
  const steps = [], comments = [], lookups = [];
  const beforeWalls = new Map(before.walls.map((w) => [w.guid, w])), afterWalls = new Map(after.walls.map((w) => [w.guid, w]));
  const beforeLevels = new Map(before.levels.map((l) => [l.guid, l])), afterLevels = new Map(after.levels.map((l) => [l.guid, l]));
  const lowest = Math.min(...after.levels.map((l) => l.elevation));

  // levels
  const newLevels = after.levels.filter((l) => !beforeLevels.has(l.guid));
  if (newLevels.length) steps.push(call('levels_add', { elevations: newLevels.map((l) => r1(l.elevation - lowest)) }));
  for (const l of before.levels) {
    const n = afterLevels.get(l.guid);
    if (!n) comments.push('Level "' + l.name + '" was removed (no tool removes a level).');   // i18n-ignore: comment and code text written into the generated script, addressed to the script reader
    else if (n.name !== l.name || !same(n.elevation, l.elevation, 0.5) || !same(n.height, l.height, 0.5)) comments.push('Level "' + l.name + '" was changed (name, height or elevation; no tool changes a level yet).');   // i18n-ignore: comment and code text written into the generated script, addressed to the script reader
  }

  // lookups for the older walls the steps need
  const lookupFor = (w) => {
    let k = lookups.find((x) => x.guid === w.guid);
    if (k) return k;
    const onLevel = before.walls.filter((x) => x.level === w.level);
    k = { guid: w.guid, name: 'old' + (lookups.length + 1), level: w.levelName, index: onLevel.findIndex((x) => x.guid === w.guid), note: 'wall ' + place(w) };
    lookups.push(k);
    return k;
  };

  // walls made
  const madeVar = new Map();   // guid → "w1[0]"
  let nw = 0;
  for (const l of after.levels) {
    const fresh = after.walls.filter((w) => w.level === l.guid && !beforeWalls.has(w.guid));
    for (const c of chains(fresh)) {
      const v = 'w' + (++nw), closed = c.length >= 3 && near(c[c.length - 1].b, c[0].a);
      const pts = [c[0].a, ...c.map((w) => w.b)].map((p) => [r1(p[0]), r1(p[1])]);
      if (closed) pts.pop();
      const args = { level: l.name, points: pts, ...(closed ? { closed: true } : {}), ...(c[0].type ? { type: c[0].type } : {}) };
      if (!same(c[0].height, l.height, 1)) args.height = r1(c[0].height);
      steps.push({ ...call('walls_add', args), as: v, pick: '["walls"]' });
      c.forEach((w, i) => madeVar.set(w.guid, v + '[' + i + ']'));
    }
  }

  // doors and windows made, on a made wall or an older one
  const beforeOpen = new Map();
  for (const w of before.walls) for (const o of w.openings || []) beforeOpen.set(o.guid, { o, w });
  for (const w of after.walls) {
    for (const o of w.openings || []) {
      if (beforeOpen.has(o.guid)) continue;
      const host = madeVar.get(w.guid) || (beforeWalls.has(w.guid) ? ref(lookupFor({ ...beforeWalls.get(w.guid) }).name) : null);
      if (!host) { comments.push('A ' + o.kind + ' on a wall that cannot be told apart was added.'); continue; }   // i18n-ignore: comment and code text written into the generated script, addressed to the script reader
      steps.push(call('opening_add', { wall: typeof host === 'string' ? ref(host) : host, kind: o.kind, ...(o.type ? { type: o.type } : {}), offset: r1(o.offset), width: r1(o.width), height: r1(o.height), ...(o.sill ? { sill: r1(o.sill) } : {}) }));
    }
  }

  // older walls and openings changed or deleted
  const dead = [];
  for (const w of before.walls) {
    const n = afterWalls.get(w.guid);
    if (!n) { dead.push(ref(lookupFor(w).name)); continue; }
    const a = {};
    if (!near(n.a, w.a)) a.a = [r1(n.a[0]), r1(n.a[1])];
    if (!near(n.b, w.b)) a.b = [r1(n.b[0]), r1(n.b[1])];
    if ((n.type || '') !== (w.type || '')) a.type = n.type;
    if (Object.keys(a).length) steps.push({ ...call('wall_change', { guid: ref(lookupFor(w).name), ...a }), note: 'was ' + place(w) });
    if (!same(n.height, w.height, 1)) comments.push('The wall ' + place(w) + ' changed height from ' + r1(w.height) + ' to ' + r1(n.height) + ' (no tool changes a wall\'s height yet).');   // i18n-ignore: comment and code text written into the generated script, addressed to the script reader
  }
  for (const [guid, { o, w }] of beforeOpen) {
    const hostGone = !afterWalls.has(w.guid);
    const n = (afterWalls.get(w.guid)?.openings || []).find((x) => x.guid === guid) || after.walls.flatMap((x) => x.openings || []).find((x) => x.guid === guid);
    if (!n) { if (!hostGone) dead.push(ref(lookupOpening(w, o, lookups, beforeWalls))); continue; }
    const a = {};
    if (!same(n.offset, o.offset)) a.offset = r1(n.offset);
    if (!same(n.width, o.width)) a.width = r1(n.width);
    if (!same(n.height, o.height)) a.height = r1(n.height);
    if (n.type !== o.type && n.type) a.type = n.type;
    if (Object.keys(a).length) steps.push({ ...call('opening_change', { guid: ref(lookupOpening(w, o, lookups, beforeWalls)), ...a }), note: 'the ' + o.kind + ' on ' + place(w) });
  }
  if (dead.length) steps.push(call('elements_delete', { guids: dead }));

  // what the read tools only count
  const more = (k, label) => { const d = after.counts[k] - before.counts[k]; if (d > 0) comments.push(d + (d === 1 ? ' ' : ' ') + label + ' added by hand (the read tools count them only; add them with the tool for them).'); else if (d < 0) comments.push((-d) + ' ' + label + ' removed by hand.'); };   // i18n-ignore: comment and code text written into the generated script, addressed to the script reader
  more('floors', 'floor(s) drawn by outline'); more('ramps', 'ramp(s)'); more('columns', 'column(s)');
  const g = after.grids.filter((x) => !before.grids.includes(x));
  if (g.length) comments.push('Grid lines added: ' + g.join(', ') + ' (grid_add needs the spacing; not recorded).');   // i18n-ignore: comment and code text written into the generated script, addressed to the script reader
  return { steps, comments, lookups };
}

function lookupOpening(w, o, lookups, beforeWalls) {
  const k = lookups.find((x) => x.oguid === o.guid);
  if (k) return k.name;
  const wi = (w.openings || []).findIndex((x) => x.guid === o.guid);
  const wl = (() => { let l = lookups.find((x) => x.guid === w.guid); if (!l) { const onLevel = [...beforeWalls.values()].filter((x) => x.level === w.level); l = { guid: w.guid, name: 'old' + (lookups.length + 1), level: w.levelName, index: onLevel.findIndex((x) => x.guid === w.guid), note: 'wall ' + place(w) }; lookups.push(l); } return l; })();
  const name = 'old' + (lookups.length + 1);
  lookups.push({ name, oguid: o.guid, wall: wl, opening: wi, note: 'the ' + o.kind + ' on ' + place(w) });
  return name;
}

/** The script text of a diff. Lookups come first (they read the model as it was), then levels, walls, doors; comments last. */
export function render(d) {
  const L = ['import cadcraft as cc', ''];   // i18n-ignore: comment and code text written into the generated script, addressed to the script reader
  const look = [];
  const emitted = new Set();
  const lookLine = (k) => {
    if (emitted.has(k.name)) return;
    if (k.wall) { lookLine(k.wall); look.push(k.name + ' = ' + k.wall.name + '_w["openings"][' + k.opening + ']["guid"]  # ' + k.note); }
    else look.push(k.name + '_w = cc.walls_list(level=' + lit(k.level) + ')["walls"][' + k.index + ']' + '\n' + k.name + ' = ' + k.name + '_w["guid"]  # ' + k.note);
    emitted.add(k.name);
  };
  for (const k of d.lookups) lookLine(k);
  if (look.length) L.push('# Elements that were there before Record, found again by their place in the lists.', ...look, '');
  const calls = d.steps.map(callText);
  L.push(...calls);
  if (d.comments.length) { if (calls.length) L.push(''); L.push(...d.comments.map((c) => '# ' + c)); }
  return L.join('\n') + '\n';
}

export const stepCount = (d) => d.steps.length + d.comments.length;

export function createRecorder({ call: callTool }) {
  let before = null;
  return {
    get active() { return !!before; },
    async start() { before = await snapshot(callTool); return before; },
    async count() { if (!before) return 0; return stepCount(diff(before, await snapshot(callTool))); },
    async stop() {
      if (!before) return { text: '', steps: 0, comments: 0, calls: [] };
      const d = diff(before, await snapshot(callTool));
      before = null;
      return { text: render(d), steps: stepCount(d), comments: d.comments.length, calls: d.steps };
    },
    cancel() { before = null; },
  };
}
