/* SPDX-License-Identifier: Apache-2.0 */
/**
 * race.js — Blueprint Racer's engine: the cars (an arcade model with real grip, slides and a handbrake), the rivals that drive the
 * circuit, laps, positions, the ghost of your best lap, and the log of every line driven. No DOM (bin/test-racer.mjs runs it in Node).
 *
 * Units: metres, seconds, radians. speed 1 m/s = 3.6 km/h.
 */
import { nearest, pointAt, curvAhead, angleDiff, rng, BARRIER } from './track.js';

export const CAR = { length: 4.3, width: 1.85, wheelbase: 2.7, radius: 0.95, topSpeed: 52, steerMax: 0.5 };
export const SKILL = { easy: 0.74, normal: 0.87, hard: 0.98 };
export const MODES = ['race', 'time'];
export const NAMES = ['Ada', 'Bram', 'Cora', 'Dex', 'Elio', 'Faye', 'Gus', 'Hana'];
export const COLORS = ['#ffcf4a', '#ff6b57', '#6fe0a0', '#8ab4ff', '#ff9ff3', '#ffa94d', '#b197fc', '#63e6be'];
const BINS = 100;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function makeCar(id, name, color, bot) {
  return {
    id, name, color, bot, x: 0, y: 0, a: 0, vx: 0, vy: 0, w: 0, steer: 0, speed: 0, slip: 0, throttle: 0, brake: 0, hand: 0,
    z: 0, gear: 1, rpm: 0.2, grass: false, skid: false, braking: false, reverse: false,
    s: 0, idx: -1, lat: 0, prog: 0, lapIdx: -1, lapStart: 0, lapTimes: [], best: null, last: null, finished: false, finishTime: null, place: 0,
    auto: false, lane: 0, skill: 1, stuck: 0, wrong: 0, bump: 0, binTimes: [], bestBins: null, delta: null, lapFrames: [], dist: 0,
  };
}

/** Put a car on the track at distance s, `lat` metres left of the line, standing still, facing along it. */
export function place(car, tr, s, lat = 0) {
  const p = pointAt(tr, s, lat);
  car.x = p.x; car.y = p.y; car.a = p.a; car.vx = car.vy = car.w = car.steer = car.speed = 0;
  const q = nearest(tr, car.x, car.y, p.i, 4);
  car.s = q.s; car.idx = q.i; car.lat = q.lat; car.z = tr.z[q.i];
}

/**
 * createRace(track, { mode, laps, rivals, difficulty, seed, start }) → the race.
 *   mode 'race': you and the rivals on the grid, three seconds of lights, then go. 'time': you alone, with the ghost of your best lap.
 *   start 'back' puts you on the last row of the grid; 'front' on pole.
 *   others [{ peer, name }] = people in the same TeamWork session (lib/together.js moves their cars): no rivals then, and mySlot is
 *   your place on the grid.
 */
export function createRace(tr, { mode = 'race', laps = 3, rivals = 5, difficulty = 'normal', seed = 1, start = 'back', others = null, mySlot = 0 } = {}) {
  const rand = rng(seed), skill = SKILL[difficulty] || SKILL.normal;
  const nb = mode === 'time' || others ? 0 : clamp(Math.round(rivals), 0, 7);
  const player = makeCar(0, 'You', COLORS[0], false);
  const cars = [];
  const slots = nb + 1 + (others ? others.length : 0), order = [];
  for (let i = 0; i < slots; i++) order.push(i);
  const mine = others ? clamp(mySlot, 0, slots - 1) : start === 'front' ? 0 : slots - 1;
  let b = 0;
  for (let slot = 0; slot < slots; slot++) {
    let c;
    if (slot === mine) c = player;
    else if (others) { const o = others[b++]; c = makeCar(b, o.name, COLORS[b % COLORS.length], false); c.remote = true; c.peer = o.peer; }
    else { b++; c = makeCar(b, NAMES[(b - 1) % NAMES.length], COLORS[b % COLORS.length], true); c.skill = clamp(skill + (rand() - 0.5) * 0.06, 0.6, 1); c.lane = (rand() - 0.5) * 0.7 * tr.hw; }
    const row = Math.floor(slot / 2), side = slot % 2 ? 1 : -1;
    place(c, tr, tr.length - 9 - row * 8 - (slot % 2) * 4, side * tr.hw * 0.4);
    c.prog = c.s - tr.length; c.slot = slot;
    cars.push(c);
  }
  if (mode === 'time') { place(player, tr, tr.length - 6, 0); player.prog = player.s - tr.length; }
  const race = {
    track: tr, mode, laps: clamp(Math.round(laps), 1, 20), difficulty, cars, player, t: -3.2, over: false, phase: 'countdown', events: [], seed, rand,
    log: { paths: {}, brake: [], laps: [], skids: [] }, cam: { yaw: player.a, x: player.x, y: player.y }, ghost: null, ghostFrames: null, bestLapTime: null,
    sampleAt: {}, finishedAt: null, wrongWay: false,
  };
  for (const c of cars) race.log.paths[c.id] = [];
  race.go = () => race.t >= 0;
  return race;
}

// ---- one car ----------------------------------------------------------------------------------------------------------------------------

/** Move a car one small step. ctrl = { steer -1..1 (left +), throttle 0..1, brake 0..1, hand 0..1 }. */
export function stepCar(car, tr, dt, ctrl, events) {
  const hw = tr.hw, fx = Math.cos(car.a), fy = Math.sin(car.a);
  let u = car.vx * fx + car.vy * fy;
  const lx = -fy, ly = fx;
  car.grass = Math.abs(car.lat) > hw + 0.9;
  const grip = car.grass ? 0.55 : 1;
  const th = clamp(ctrl.throttle || 0, 0, 1), br = clamp(ctrl.brake || 0, 0, 1), hand = clamp(ctrl.hand || 0, 0, 1);
  // along the car
  let acc = 0;
  car.reverse = false;
  if (br > 0 && th === 0 && u < 0.6) { car.reverse = true; acc = -7 * br * (u > -12 ? 1 : 0); }
  else {
    if (th > 0) acc += 12 * th * Math.max(0, 1 - u / 78);
    if (br > 0 && u > 0.2) acc -= 30 * br * grip;
  }
  if (hand > 0 && u > 0.2) acc -= 5 * hand;
  acc -= 0.0014 * u * Math.abs(u) + (u > 0 ? 0.15 : -0.15);
  if (tr.hasZ) acc -= 8.5 * tr.g[((car.idx % tr.n) + tr.n) % tr.n] * (u >= 0 ? 1 : -1 * -1);   // up a hill the car slows, down it runs
  if (car.grass) acc -= u * 0.55;
  u += acc * dt;
  if (th === 0 && br === 0 && Math.abs(u) < 0.25) u *= 0.9;
  // steering: the wheels turn at a real rate, and ask for a yaw rate the grip can give
  const speed = Math.abs(u);
  const dmax = CAR.steerMax / (1 + speed / 16);
  const want = clamp(ctrl.steer || 0, -1, 1) * dmax;
  car.steer += clamp(want - car.steer, -3.2 * dt, 3.2 * dt);
  let wt = (u / CAR.wheelbase) * Math.tan(car.steer);
  const aLat = (19 + 0.004 * u * u) * grip * (hand > 0.3 ? 0.8 : 1);
  const wmax = aLat / Math.max(speed, 3);
  wt = clamp(wt, -wmax, wmax) * (hand > 0.3 ? 1.35 : 1);
  car.w += (wt - car.w) * Math.min(1, 9 * dt);
  car.a += car.w * dt;
  // the velocity keeps going while the nose turns: what is sideways to the new heading is what the tires have to take away
  const nfx = Math.cos(car.a), nfy = Math.sin(car.a), nlx = -nfy, nly = nfx;
  let fwd = car.vx * nfx + car.vy * nfy, side = car.vx * nlx + car.vy * nly;
  fwd += acc * dt;
  if (Math.sign(fwd) !== Math.sign(u) && Math.abs(u) < 0.3) fwd = u;   // brakes stop the car, they do not push it back
  const k = (hand > 0.3 ? 1.3 : Math.abs(side) > 7 ? 4.5 : 10) * grip;
  const kept = side * Math.exp(-k * dt), lost = side - kept;
  side = kept;
  fwd -= Math.abs(lost) * 0.1 * Math.sign(fwd || 1);   // scrubbing sideways costs speed
  car.slip = Math.abs(side);
  car.skid = car.slip > 3.2 || (br > 0.9 && u > 12);
  car.vx = fwd * nfx + side * nlx; car.vy = fwd * nfy + side * nly;
  car.x += car.vx * dt; car.y += car.vy * dt;
  car.speed = fwd; car.throttle = th; car.brake = br; car.hand = hand; car.braking = br > 0.1 && fwd > 0.5;
  // gears and revs, for the dial and the sound
  const g = clamp(Math.floor(Math.abs(fwd) / 9.5) + 1, 1, 6);
  car.gear = car.reverse ? -1 : g;
  const lo = (g - 1) * 9.5, rpm = (Math.abs(fwd) - lo) / 9.5;
  car.rpm += ((0.22 + 0.7 * clamp(rpm, 0, 1) * (0.5 + 0.5 * th) + 0.08 * th) - car.rpm) * Math.min(1, 12 * dt);
  // where on the track: the barrier stops you
  const q = nearest(tr, car.x, car.y, car.idx, 16);
  const limit = hw + BARRIER;
  if (Math.abs(q.lat) > limit) {
    const sg = Math.sign(q.lat), pi = q.i, nx = tr.nx[pi] * sg, ny = tr.ny[pi] * sg;   // outward
    const px = tr.x[pi] + (tr.x[(pi + 1) % tr.n] - tr.x[pi]) * q.t, py = tr.y[pi] + (tr.y[(pi + 1) % tr.n] - tr.y[pi]) * q.t;
    car.x = px + nx * limit; car.y = py + ny * limit;
    const vn = car.vx * nx + car.vy * ny;
    if (vn > 0) {
      car.vx -= 1.25 * vn * nx; car.vy -= 1.25 * vn * ny; car.vx *= 0.9; car.vy *= 0.9; car.w *= 0.4;
      if (vn > 3) events.push({ type: 'crash', id: car.id, power: vn });
      car.bump = 0.4;
    }
    const q2 = nearest(tr, car.x, car.y, car.idx, 16); car.s = q2.s; car.idx = q2.i; car.lat = q2.lat;
  } else { car.s = q.s; car.idx = q.i; car.lat = q.lat; }
  car.z = tr.z[car.idx];
}

// ---- the rivals ---------------------------------------------------------------------------------------------------------------------------

/** What a rival does: follow the track a little ahead, to the inside at the corner, and brake for what is coming. */
export function drive(car, race) {
  const tr = race.track, u = Math.max(0, car.speed), sk = car.skill || 0.9;
  const la = 8 + u * 0.55;
  const kt = pointAt(tr, car.s + la * 1.2).k;
  let lane = car.lane + Math.sign(kt) * tr.hw * 0.5 * Math.min(1, Math.abs(kt) * 55);
  // a car just ahead in my way: slide over to the side with more room
  for (const o of race.cars) {
    if (o === car) continue;
    let ahead = o.s - car.s; if (ahead < -tr.length / 2) ahead += tr.length; if (ahead > tr.length / 2) ahead -= tr.length;
    if (ahead > 0 && ahead < 16 && Math.abs(o.lat - car.lat) < 2.6) lane += (car.lat >= o.lat ? 1 : -1) * tr.hw * 0.4;
  }
  lane = clamp(lane, -tr.hw * 0.75, tr.hw * 0.75);
  const tp = pointAt(tr, car.s + la, lane);
  const dx = tp.x - car.x, dy = tp.y - car.y, c = Math.cos(car.a), s = Math.sin(car.a);
  const fx = dx * c + dy * s, fy = -dx * s + dy * c, dist = Math.max(3, Math.hypot(dx, dy));
  const delta = Math.atan2(2 * CAR.wheelbase * (fy / dist), dist) * (fx < 0 ? -1 : 1);
  const dmax = CAR.steerMax / (1 + Math.abs(car.speed) / 16);
  const steer = clamp(delta / dmax, -1, 1);
  // the speed the road ahead allows: the corner's own limit, brought back by the braking it would take to get there
  const aLat = 15.5 * sk * sk, brake = 18 * sk, top = CAR.topSpeed * sk;
  let allow = top;
  for (let d = 0; d <= u * u / (2 * brake) + 30; d += tr.ds) {
    const kk = Math.abs(pointAt(tr, car.s + d).k), v = kk > 1e-4 ? Math.sqrt(aLat / kk) : top;
    allow = Math.min(allow, Math.sqrt(v * v + 2 * brake * d));
  }
  if (Math.abs(car.lat) > tr.hw) allow = Math.min(allow, 22);
  let throttle = 0, br = 0;
  if (u < allow - 1) throttle = clamp((allow - u) / 5, 0, 1);
  else if (u > allow + 1.5) br = clamp((u - allow) / 9, 0, 1);
  // a hard slide: lift
  if (car.slip > 5) { throttle *= 0.3; }
  return { steer, throttle, brake: br, hand: 0 };
}

// ---- the race -----------------------------------------------------------------------------------------------------------------------------

function bump(a, b, events) {
  for (const da of [-1.1, 1.1]) for (const db of [-1.1, 1.1]) {
    const ax = a.x + Math.cos(a.a) * da, ay = a.y + Math.sin(a.a) * da, bx = b.x + Math.cos(b.a) * db, by = b.y + Math.sin(b.a) * db;
    const dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy), min = CAR.radius * 2;
    if (d < min && d > 1e-6) {
      const nx = dx / d, ny = dy / d, o = (min - d) / 2;
      a.x -= nx * o; a.y -= ny * o; b.x += nx * o; b.y += ny * o;
      const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rv < 0) { const j = -(1 + 0.15) * rv / 2; a.vx -= j * nx; a.vy -= j * ny; b.vx += j * nx; b.vy += j * ny; if (rv < -3) events.push({ type: 'bump', power: -rv }); }
      return;
    }
  }
}

function followCamera(race, dt) {
  const p = race.player, cam = race.cam, v = Math.hypot(p.vx, p.vy);
  let target = p.a;
  if (v > 8 && p.speed > 0) target = p.a + 0.5 * angleDiff(Math.atan2(p.vy, p.vx), p.a);
  cam.yaw += angleDiff(target, cam.yaw) * Math.min(1, 5 * dt);
  cam.x = p.x; cam.y = p.y;
}

function lapDone(race, car) {
  const tr = race.track, lapTime = race.t - car.lapStart;
  car.lapTimes.push(lapTime); car.last = lapTime;
  const best = car.best === null || lapTime < car.best;
  if (best) car.best = lapTime;
  race.log.laps.push({ id: car.id, lap: car.lapTimes.length, time: lapTime, best });
  if (car === race.player) {
    race.events.push({ type: best ? 'best' : 'lap', lap: car.lapTimes.length, time: lapTime });
    if (best) { race.ghostFrames = car.lapFrames.slice(); car.bestBins = car.binTimes.slice(); race.bestLapTime = lapTime; race.bestLapPath = (race.log.paths[car.id] || []).filter((p) => p.lap === car.lapTimes.length - 1 + 0).slice(); }
  }
  car.lapStart = race.t; car.lapFrames = []; car.binTimes = [];
}

/** Everything that happens in dt seconds. `input` = the player's controls { steer, throttle, brake, hand }. */
export function step(race, dt, input = {}) {
  dt = clamp(dt, 0, 0.1);
  const tr = race.track;
  const n = Math.max(1, Math.ceil(dt / (1 / 60)));
  for (let k = 0; k < n; k++) sub(race, dt / n, input);
  followCamera(race, dt);
  race.events.length = race.events.length;   // the caller reads and clears
}

function sub(race, dt, input) {
  const tr = race.track, cars = race.cars;
  const before = Math.floor(race.t) , t0 = race.t;
  race.t += dt;
  if (race.t < 0) {
    const c = Math.ceil(-race.t);
    if (race.sampleAt.count !== c) { race.sampleAt.count = c; race.events.push({ type: 'count', n: c }); }
    return;
  }
  if (race.phase === 'countdown') { race.phase = 'racing'; race.events.push({ type: 'go' }); for (const c of cars) c.lapStart = race.t; }
  if (race.over) { for (const c of cars) stepCar(c, tr, dt, { steer: 0, throttle: 0, brake: 0.4 }, race.events); return; }
  for (const c of cars) {
    if (c.remote) continue;   // another person's car: their window drives it
    const ctrl = (c.bot || c.auto) ? drive(c, race) : input;
    if (c.bot && c.speed < 1.5 && !c.finished) c.stuck += dt; else c.stuck = 0;
    if (c.finished && c.bot) { ctrl.throttle = Math.min(ctrl.throttle, 0.2); }
    stepCar(c, tr, dt, ctrl, race.events);
    if (c.bump > 0) c.bump -= dt;
    // bots that are stuck or facing backwards are put back on the line
    if (c.bot || c.auto) {
      const off = Math.abs(angleDiff(c.a, tr.a[c.idx])) > 2.2;
      if (c.stuck > 3 || (off && c.speed < 3)) { place(c, tr, c.s, 0); c.stuck = 0; }
    }
  }
  for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) if (!cars[i].remote && !cars[j].remote) bump(cars[i], cars[j], race.events);
  // progress, laps, the line you drove
  for (const c of cars) {
    if (c.remote) {   // laps and finish come with their state; only the line is kept, for the race sheet
      c.idx = nearest(tr, c.x, c.y, c.idx, 16).i;
      const lg = race.log.paths[c.id];
      if (lg.length < 20000 && (!lg.length || race.t - lg[lg.length - 1].t >= 0.25)) lg.push({ x: c.x, y: c.y, v: Math.abs(c.speed), b: c.braking, lap: c.lapIdx, t: race.t, s: c.s });
      continue;
    }
    const q = nearest(tr, c.x, c.y, c.idx, 16);
    let d = q.s - ((c.prog % tr.length) + tr.length) % tr.length;
    if (d > tr.length / 2) d -= tr.length; else if (d < -tr.length / 2) d += tr.length;
    c.prog += d; c.s = q.s; c.idx = q.i; c.lat = q.lat;
    const li = Math.floor(c.prog / tr.length);
    if (li > c.lapIdx) {
      if (c.lapIdx >= 0 && !c.finished) lapDone(race, c);
      else if (c.lapIdx === -1) { c.lapStart = race.t; c.lapFrames = []; c.binTimes = []; }
      c.lapIdx = li;
      if (li >= race.laps && !c.finished) {
        c.finished = true; c.finishTime = race.t; c.place = cars.filter((o) => o.finished && !(o.remote && o.finishTime > race.t)).length;
        if (c === race.player) { c.auto = true; race.events.push({ type: 'finish', place: c.place }); if (race.finishedAt === null) race.finishedAt = race.t; }
      }
    }
    if (!c.finished && c.lapIdx >= 0) {
      const bin = Math.floor(((c.prog % tr.length) / tr.length) * BINS);
      if (c.binTimes.length <= bin) {
        for (let b = c.binTimes.length; b <= bin; b++) c.binTimes[b] = race.t - c.lapStart;
        if (c.bestBins && c.bestBins[bin] !== undefined && c === race.player) c.delta = c.binTimes[bin] - c.bestBins[bin];
      }
    }
    // frames for the ghost, and the path log
    const mark = (c.id === 0 ? 0.05 : 0.25);
    if (race.sampleAt[c.id] === undefined || race.t - race.sampleAt[c.id] >= mark) {
      race.sampleAt[c.id] = race.t;
      if (c.lapIdx >= 0 && !c.finished && c === race.player) c.lapFrames.push({ t: race.t - c.lapStart, x: c.x, y: c.y, a: c.a });
      const lg = race.log.paths[c.id];
      if (lg.length < 20000 && (c.id === 0 ? race.t - (lg.length ? lg[lg.length - 1].t : -1) >= 0.1 : true)) lg.push({ x: c.x, y: c.y, v: Math.abs(c.speed), b: c.braking, lap: c.lapIdx, t: race.t, s: c.s });
    }
  }
  // wrong way: the line says one way and you go the other
  const p = race.player, wrong = p.speed > 6 && Math.abs(angleDiff(p.a, tr.a[p.idx])) > 2.0 && !p.auto;
  p.wrong = wrong ? p.wrong + dt : 0;
  if (p.wrong > 1.2 && !race.wrongWay) { race.wrongWay = true; race.events.push({ type: 'wrong' }); } else if (!wrong) race.wrongWay = false;
  // ghost
  if (race.ghostFrames && race.ghostFrames.length > 1 && p.lapIdx >= 0 && !p.finished) {
    const f = race.ghostFrames, now = race.t - p.lapStart;
    let i = 0; while (i < f.length - 2 && f[i + 1].t < now) i++;
    const a = f[i], b = f[i + 1], u = clamp((now - a.t) / Math.max(1e-6, b.t - a.t), 0, 1);
    race.ghost = now <= f[f.length - 1].t + 0.2 ? { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, a: a.a + angleDiff(b.a, a.a) * u } : null;
  } else race.ghost = null;
  // positions, and the end
  rank(race);
  if (race.mode === 'time') { if (p.finished && race.t - p.finishTime > 3) race.over = true; }
  else if (cars.every((c) => c.finished) || (race.finishedAt !== null && race.t - race.finishedAt > 25) || (p.finished && race.t - p.finishTime > 6 && cars.filter((c) => !c.finished).every((c) => c.lapIdx >= race.laps - 1 && false))) race.over = true;
  else if (p.finished && race.t - p.finishTime > 6) race.over = true;
  void before; void t0;
}

/** Order the cars: the finished by their time, then the rest by how far round they are. Sets car.place and race.order. */
export function rank(race) {
  const o = race.cars.slice().sort((a, b) => (a.finished && b.finished ? a.finishTime - b.finishTime : a.finished ? -1 : b.finished ? 1 : b.prog - a.prog));
  o.forEach((c, i) => { c.place = i + 1; });
  race.order = o;
  return o;
}

/** The numbers of the race for the results. */
export function summary(race) {
  const p = race.player, o = rank(race);
  return {
    mode: race.mode, laps: race.laps, time: Math.max(0, race.t), place: p.place, of: race.cars.length, finished: p.finished, total: p.finishTime,
    best: p.best, lapTimes: p.lapTimes.slice(), topSpeed: race.topSpeed || 0,
    table: o.map((c) => ({ id: c.id, name: c.name, you: c === p, place: c.place, best: c.best, total: c.finishTime, laps: Math.max(0, c.lapIdx) })),
  };
}

/** m:ss.mmm */
export function fmt(s) {
  if (s === null || s === undefined || !Number.isFinite(s)) return '–:––.–––';
  const sign = s < 0 ? '-' : '', a = Math.abs(s), m = Math.floor(a / 60), r = a - m * 60;
  return `${sign}${m}:${r < 10 ? '0' : ''}${r.toFixed(3)}`;
}
