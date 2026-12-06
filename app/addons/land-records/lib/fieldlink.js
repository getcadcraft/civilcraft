/* SPDX-License-Identifier: Apache-2.0 */
/**
 * fieldlink.js — a field walk straight to the office (0.13 LR.8). DOM-free; Node-tested against the real Studio Live session server (tools/landrecords/test-live.mjs).
 *
 * When the phone is in the drawing's Studio Live session, each corner it marks is also put on the drawing as a survey point at that moment, through the
 * host's own change (one undo step each, which the drawing's Live adapter sends like any other edit), so it appears on the office screen as it is taken.
 * Nothing new carries it: the session, its relay and its roles are Studio Live's; this file only decides WHAT is added and keeps it in step with the walk.
 * The walk itself is kept in the land book from the first point, in the same step as each point, so the office sees the walk grow in its Field walk list. What it never does: add anything
 * but survey points and that walk (a field walk changes nothing else of the drawing until the person puts the walk into the drawing),
 * send while the person is a viewer, or send a second time what the walk already has on the plan (`point.sent` = the point's number there).
 *
 *   makeFieldLink({ host, live, words }) → { active(), send(point, walk) → Promise<number-label | null>, unsend(point, walk) → Promise<bool>, discard(walk) → Promise<bool> }
 *     host: the add-on's host adapter (placer, anchor, change with tools.addPoints / tools.removePoints)
 *     live: { active() → bool } (the session is running and the person can edit) · words(key, vars) → the undo step's name in the person's words
 *   pointNote(point) → the description a walk point gets on the plan (the same wherever it is made)
 */
export const pointNote = (p) => 'WALK ' + p.code + (p.acc !== null && p.acc !== undefined ? ' +/-' + Number(p.acc).toLocaleString('en-US', { maximumFractionDigits: 1 }) + 'm' : '');
const copyWalk = (walk, mark) => JSON.parse(JSON.stringify({ ...walk, points: walk.points.map((p) => (mark && p === mark.point ? { ...p, sent: mark.sent } : p)).filter((p) => !(mark && mark.drop && p === mark.drop)) }));
/** The walk as the land book holds it: replaced by id, put in when it is not there yet (so the office sees it grow, in the same step as each point). */
function upsert(book, walk, mark) {
  if (!walk.id) walk.id = 'lw' + book.seq++;
  const c = copyWalk(walk, mark), i = book.walks.findIndex((w) => w.id === walk.id);
  if (i >= 0) book.walks[i] = c; else if (book.walks.length < 100) book.walks.push(c);
}

export function makeFieldLink({ host, live, words = (k) => k }) {
  const active = () => { try { return !!(live && live.active()); } catch { return false; } };
  return {
    active,
    /** Put one marked point on the drawing and the walk in the land book, in one step; sets `point.sent`, `walk.id` and `walk.place`. Resolves with the number the point has on the plan, or null when nothing was sent. */
    async send(point, walk) {
      if (!active() || !point || point.sent) return null;
      if (!walk.place) walk.place = { first: { lat: point.lat, lon: point.lon }, anchor: host.anchor() };   // the first corner anchors the site plane, once
      const pl = await host.placer(walk.place.first, walk.place.anchor);
      const xy = pl.toXY(point.lat, point.lon);
      let n = null;
      const ok = host.change(words('lr.undo.fieldpoint', { n: point.n }), (tools) => {
        [n] = tools.addPoints([{ x: xy.x, y: xy.y, z: pl.zOf(point.alt), d: pointNote(point) }]);
        upsert(tools.book, walk, { point, sent: String(n) });
      }, { points: true });
      if (!ok || n === null) return null;
      point.sent = String(n);
      return point.sent;
    },
    /** Take a point back off the drawing (and out of the walk the book holds) when the walker undoes it. `walk` has already lost it. */
    async unsend(point, walk) {
      if (!point || !point.sent) return false;
      const n = point.sent; delete point.sent;
      return host.change(words('lr.undo.fieldpoint.back', { n }), (tools) => { tools.removePoints([n]); if (walk && walk.id) upsert(tools.book, walk); }, { points: true });
    },
    /** A walk thrown away that this link made: out of the land book too. */
    async discard(walk) {
      if (!walk || !walk.id) return false;
      const id = walk.id;
      return host.change(words('lr.undo.fieldpoint.back', { n: '' }), (tools) => { tools.book.walks = tools.book.walks.filter((w) => w.id !== id); }, { points: true });
    },
  };
}
