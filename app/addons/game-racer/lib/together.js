/* SPDX-License-Identifier: Apache-2.0 */
/**
 * together.js — Blueprint Racer over TeamWork (add-on API api.live, shared state only). Everyone in the session has the same
 * drawing, so everyone builds the same circuit; each window drives its own car and tells the others where it is. No DOM.
 *
 * What one person shares: { r: 1 ready for a race,  g: { id, grid: [ids], cfg } the race I started,  in: the race I am in,
 *                           c: my car [x, y, z, a, vx, vy, steer, braking, prog, lap, finished, finishTime, best] }
 * Each window starts its own lights when the start arrives and times its own car, so a slow connection costs nobody time.
 */

export const GRID_MAX = 12;
const KEYS = ['track', 'laps', 'width', 'hills'];

export const raceConfig = (s) => Object.fromEntries(KEYS.map((k) => [k, s[k]]));
export const readyIds = (players) => players.filter((p) => p.same && p.state && p.state.r).map((p) => p.id);

/** The state a person publishes to start a race for everyone who is ready. */
export function startMessage(me, players, settings, id) {
  const grid = [me, ...readyIds(players).filter((x) => x !== me)].sort((a, b) => a - b).slice(0, GRID_MAX);
  return { id, grid, cfg: raceConfig(settings) };
}

/** A start I am on the grid of and have not taken yet, from anyone; else null. */
export function findStart(players, me, seen) {
  for (const p of players) {
    const g = p.same && p.state && p.state.g;
    if (g && !seen.has(g.id) && Array.isArray(g.grid) && g.grid.includes(me)) return { ...g, by: p.name };
  }
  return null;
}

const r2 = (v) => Math.round((v || 0) * 100) / 100;
export const packCar = (c) => [r2(c.x), r2(c.y), r2(c.z), r2(c.a), r2(c.vx), r2(c.vy), r2(c.steer), c.braking ? 1 : 0, r2(c.prog), c.lapIdx, c.finished ? 1 : 0, r2(c.finishTime), c.best === null ? null : Math.round(c.best * 1000) / 1000];

/**
 * Move the other people's cars to where they say they are, carried forward by their speed since the word arrived.
 * `seen` = a Map kept by the caller: peer id → { car, at }. A car whose driver left the race is taken off the track.
 */
export function applyOthers(race, players, raceId, now, dt, seen) {
  const tr = race.track;
  for (let i = race.cars.length - 1; i >= 0; i--) {
    const car = race.cars[i];
    if (!car.remote) continue;
    const p = players.find((q) => q.id === car.peer), st = p && p.same && p.state;
    if (!st || st.in !== raceId) {
      // a finished driver who closed the window keeps their result
      if (!car.finished) { car.gone = (car.gone || 0) + dt; if (car.gone > 3) race.cars.splice(i, 1); }
      continue;
    }
    car.gone = 0;
    const c = st.c;
    if (!Array.isArray(c) || c.length < 13 || !c.slice(0, 6).every(Number.isFinite)) continue;
    let h = seen.get(car.peer);
    const sig = c.join(',');
    if (!h || h.sig !== sig) seen.set(car.peer, (h = { sig, at: now }));
    const age = Math.min(0.25, Math.max(0, (now - h.at) / 1000));
    const [x, y, z, a, vx, vy, steer, braking, prog, lap, finished, finishTime, best] = c;
    const tx = x + vx * age, ty = y + vy * age, k = Math.hypot(tx - car.x, ty - car.y) > 25 ? 1 : Math.min(1, 14 * dt);
    car.x += (tx - car.x) * k; car.y += (ty - car.y) * k; car.z = z;
    car.a += Math.atan2(Math.sin(a - car.a), Math.cos(a - car.a)) * k;
    car.vx = vx; car.vy = vy; car.speed = vx * Math.cos(a) + vy * Math.sin(a); car.steer = steer; car.braking = !!braking;
    car.prog = prog; car.lapIdx = lap; car.s = ((prog % tr.length) + tr.length) % tr.length;
    car.finished = !!finished; car.finishTime = finished ? finishTime : null;
    if (Number.isFinite(best)) car.best = best;
  }
}
