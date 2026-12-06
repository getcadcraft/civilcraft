// Photo match solver: known cameras project known boxes, the solver must give the camera back.
import { solvePhotoMatch, projectSolved, fovFromFocal35, focal35FromFov } from '../../public_html/assets/apps/modelcraft/dev/photo-match.js';

const DEG = Math.PI / 180;
let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('FAIL', m); } };
const near = (a, b, t, m) => ok(Math.abs(a - b) <= t, `${m}: ${a} vs ${b} (tol ${t})`);

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };

// camera: eye, target, fov (vertical), roll deg about the view direction; picture w x h; optional pixel shift of the principal point
function camera(eye, target, fov, roll = 0) {
  const z = unit(sub(eye, target));
  let x = unit(cross([0, 0, 1], z)), y = cross(z, x);
  const r = roll * DEG, c = Math.cos(r), s = Math.sin(r);
  const x2 = x.map((v, i) => v * c + y[i] * s), y2 = y.map((v, i) => -x[i] * s + v * c);
  return { eye, x: x2, y: y2, z, fov };
}
function proj(cam, W, H, p, pp = [0, 0]) {
  const d = sub(p, cam.eye), cx = dot(d, cam.x), cy = dot(d, cam.y), cz = dot(d, cam.z);
  const f = H / 2 / Math.tan(cam.fov * DEG / 2);
  return [W / 2 + pp[0] + f * cx / -cz, H / 2 - pp[1] - f * cy / -cz];
}
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };

// box corner O at world `org`, size 4 x 3 x 2.5; edges as 3D segments
function inputFor(cam, W, H, { noise = 0, shift = [0, 0], three = false, org = [0, 0, 0], extra = {} } = {}) {
  const P = (p) => { const q = proj(cam, W, H, [p[0] + org[0], p[1] + org[1], p[2] + org[2]], shift); return noise ? [q[0] + rnd() * 2 * noise, q[1] + rnd() * 2 * noise] : q; };
  const seg = (a, b) => [P(a), P(b)];
  const pairs = {
    x: [seg([0, 0, 0], [4, 0, 0]), seg([0, 3, 0], [4, 3, 0])],
    y: [seg([0, 0, 0], [0, 3, 0]), seg([4, 0, 0], [4, 3, 0])],
  };
  if (three) pairs.z = [seg([0, 0, 0], [0, 0, 2.5]), seg([4, 3, 0], [4, 3, 2.5])];
  return { width: W, height: H, pairs, origin: P([0, 0, 0]), ...extra };
}

const t0 = Date.now();
const W = 1200, H = 800;
const cases = [
  { eye: [9, -8, 5], target: [2, 1.5, 1], fov: 40, roll: 0 },
  { eye: [-7, -9, 6], target: [1, 1, 1], fov: 25, roll: 0 },
  { eye: [10, 9, 3], target: [2, 1.5, 1], fov: 60, roll: 0 },
  { eye: [8, -10, 7], target: [2, 1.5, 1], fov: 35, roll: 12 },
  { eye: [8, -6, 2], target: [2, 1.5, 1.2], fov: 50, roll: -20 },
];
for (const [ci, c] of cases.entries()) {
  const cam = camera(c.eye, c.target, c.fov, c.roll);
  for (const three of [false, true]) {
    // scale from the 4 m edge, exact input
    const inp = inputFor(cam, W, H, { three });
    inp.scale = { a: inp.pairs.x[0][0], b: inp.pairs.x[0][1], axis: 'x', length: 4 };
    let r = solvePhotoMatch(inp);
    if (r.ok && Math.abs(r.eye[0] - c.eye[0]) > 1e-3) r = solvePhotoMatch({ ...inp, flip: true });
    ok(r.ok, `case ${ci} three=${three} solves: ${r.message}`);
    if (!r.ok) continue;
    near(r.fov, c.fov, 1e-6, `case ${ci} fov`);
    for (let i = 0; i < 3; i++) near(r.eye[i], c.eye[i], 1e-6, `case ${ci} eye${i}`);
    near(r.roll, c.roll, 1e-6, `case ${ci} roll`);
    // box covers the photo box
    let worst = 0;
    for (const p of [[0, 0, 0], [4, 0, 0], [4, 3, 0], [0, 3, 0], [0, 0, 2.5], [4, 3, 2.5]]) {
      const a = projectSolved(r, W, H, p), b = proj(cam, W, H, p);
      worst = Math.max(worst, Math.hypot(a[0] - b[0], a[1] - b[1]));
    }
    near(worst, 0, 1e-6, `case ${ci} corners`);
    ok(r.error < 1e-6, `case ${ci} error ${r.error}`);
    if (three) near(Math.hypot(...r.principal), 0, 1e-6, `case ${ci} principal`);
  }
}

// half-pixel noise: state the error
{
  seed = 11;
  const cam = camera([9, -8, 5], [2, 1.5, 1], 40, 0);
  const rows = [];
  for (const three of [false, true]) {
    let maxF = 0, maxE = 0, maxPx = 0, N = 40;
    for (let k = 0; k < N; k++) {
      const inp = inputFor(cam, W, H, { noise: 0.5, three });
      inp.scale = { a: inp.pairs.x[0][0], b: inp.pairs.x[0][1], axis: 'x', length: 4 };
      let r = solvePhotoMatch(inp);
      if (!r.ok) { ok(false, 'noise solve ' + r.message); continue; }
      if (Math.abs(r.eye[0] - 9) > 1) r = solvePhotoMatch({ ...inp, flip: true });
      maxF = Math.max(maxF, Math.abs(r.fov - 40));
      maxE = Math.max(maxE, Math.hypot(r.eye[0] - 9, r.eye[1] + 8, r.eye[2] - 5) / Math.hypot(9, 8, 4));
      maxPx = Math.max(maxPx, r.error);
    }
    console.log(`half-pixel noise, ${three ? 'three' : 'two'} pairs: worst fov error ${maxF.toFixed(2)} deg, worst eye error ${(maxE * 100).toFixed(1)} %, worst rms ${maxPx.toFixed(2)} px`);
    ok(maxF < 3, 'noise fov bounded');
  }
}

// off-axis origin (origin of the box not at the world origin of the picture): the solver only sees the picture
{
  const cam = camera([12, -9, 6], [5, 3, 0.5], 30, 5);
  const inp = inputFor(cam, W, H, { three: true, org: [3, 2, 0] });
  const r = solvePhotoMatch({ ...inp, distance: 10 });
  ok(r.ok, 'off-axis origin solves');
  near(r.fov, 30, 1e-6, 'off-axis fov');
}

// cropped picture: principal point off the centre. two pairs: off; three pairs: recovers the principal point
{
  const cam = camera([9, -8, 5], [2, 1.5, 1], 40, 0);
  const shift = [150, -90];
  const two = solvePhotoMatch({ ...inputFor(cam, W, H, { shift }), distance: 12 });
  ok(two.ok, 'cropped two pairs solves');
  ok(Math.abs(two.fov - 40) > 0.3 || two.error > 0.5, 'cropped two pairs is visibly off or reports error');
  const three = solvePhotoMatch(inputFor(cam, W, H, { shift, three: true }));
  ok(three.ok, 'cropped three pairs solves');
  near(three.fov, 40, 1e-4, 'cropped three pairs fov');
  near(three.principal[0], shift[0], 1e-4, 'principal x');
  near(three.principal[1], shift[1], 1e-4, 'principal y');
  ok(!three.good, 'a principal point far off the centre is flagged');
}

// refusals
{
  const cam = camera([9, -8, 5], [2, 1.5, 1], 40, 0);
  const inp = inputFor(cam, W, H);
  let r = solvePhotoMatch({ ...inp, origin: null });
  ok(!r.ok && r.code === 'origin', 'refuses with no origin');
  r = solvePhotoMatch({ ...inp, pairs: { x: inp.pairs.x } });
  ok(!r.ok && r.code === 'pairs', 'refuses with one pair');
  // wrong edges: red pair on both X edges and green pair also on X edges swapped in the picture -> directions not square
  const bad = { ...inp, pairs: { x: inp.pairs.x, y: [inp.pairs.x[0], inp.pairs.x[1]] } };
  r = solvePhotoMatch(bad);
  ok(!r.ok && r.code === 'not-square', 'refuses lines on the wrong edges (' + (r.code || 'solved') + ')');
  // front-on: verticals and horizontals parallel in the picture
  const front = {
    width: W, height: H, origin: [300, 600],
    pairs: {
      x: [[[300, 600], [900, 600]], [[300, 300], [900, 300]]],
      z: [[[300, 600], [300, 300]], [[900, 600], [900, 300]]],
    },
  };
  r = solvePhotoMatch(front);
  ok(!r.ok && r.code === 'one-point', 'front-on is refused in words: ' + r.message);
  ok(/lens/i.test(r.message), 'the refusal mentions the lens');
  r = solvePhotoMatch({ ...front, fov: 45, distance: 8 });
  ok(r.ok, 'front-on solves with a typed lens: ' + r.message);
  near(r.fov, 45, 1e-9, 'typed lens kept');
  near(Math.abs(r.up[2]), 1, 1e-9, 'front-on camera is level');
  const r35 = solvePhotoMatch({ ...front, focalMm35: 35, distance: 8 });
  near(r35.fov, fovFromFocal35(35, W, H), 1e-9, '35 mm focal length');
  near(focal35FromFov(r35.fov, W, H), 35, 1e-9, '35 mm round trip');
  r = solvePhotoMatch({ ...inp, fov: 400 });
  ok(!r.ok && r.code === 'fov', 'refuses a silly lens angle');
}

// lane 2: the canonical camera takes an optional `up`; without it everything is as before
{
  const { Camera } = await import('../../public_html/assets/apps/modelcraft/dev/camera.js');
  const a = new Camera(), b = new Camera();
  a.eye = b.eye = [9, -12, 8];
  ok(JSON.stringify(a.toJSON()) === JSON.stringify(b.toJSON()) && !('up' in a.toJSON()), 'camera without up: JSON has no up');
  const m0 = a.viewProj().join(',');
  b.set({ eye: [9, -12, 8], target: [0, 0, 1], fov: 35, persp: true });
  ok(b.viewProj().join(',') === m0 && b.up === null, 'camera without up: view-projection identical bit for bit');
  const sol = solvePhotoMatch({ width: 1200, height: 800, origin: [600, 500], fov: 40, distance: 10,
    pairs: { x: [[[100, 700], [600, 500]], [[300, 780], [900, 560]]], y: [[[600, 500], [1100, 600]], [[900, 560], [1190, 700]]] } });
  if (sol.ok) {
    const c = new Camera(); c.setSize(1200, 800); c.set({ eye: sol.eye, target: sol.target, fov: sol.fov, persp: true, up: sol.up });
    const q = c.project([0, 0, 0]), pm = projectSolved(sol, 1200, 800, [0, 0, 0]), q2 = c.project([1, 2, 0.5]), pm2 = projectSolved(sol, 1200, 800, [1, 2, 0.5]);
    near(q[0], pm[0], 1e-6, 'camera with up projects the origin like the solver (x)'); near(q[1], pm[1], 1e-6, '... (y)');
    near(q2[0], pm2[0], 1e-6, 'a rolled camera projects a point like the solver (x)'); near(q2[1], pm2[1], 1e-6, '... (y)');
    ok(c.toJSON().up && c.toJSON().up.length === 3, 'camera with up saves it');
    c.orbit(10, 5); ok(c.up === null && !('up' in c.toJSON()), 'orbit leaves the matched camera');
  } else ok(false, 'solve for the camera test: ' + sol.message);
  const { cleanScene } = await import('../../public_html/assets/apps/modelcraft/dev/model.js');
  const base = { name: 'x', cam: { eye: [1, 2, 3], target: [0, 0, 0] } };
  ok(!('photo' in cleanScene(base)) && !('up' in cleanScene(base).cam), 'a scene without photo saves as before');
  const ph = cleanScene({ ...base, cam: { ...base.cam, up: [0, 0.6, 0.8] }, photo: { data: 'data:image/jpeg;base64,/9j/AAAA', iw: 800, ih: 600, opacity: 0.4, match: { origin: [1, 2] } } });
  ok(ph.photo && ph.photo.iw === 800 && ph.photo.opacity === 0.4 && ph.photo.match.origin[1] === 2 && Math.abs(Math.hypot(...ph.cam.up) - 1) < 1e-12, 'a photo scene keeps photo, opacity, marks and a unit up');
  ok(!cleanScene({ ...base, photo: { data: 'javascript:alert(1)', iw: 8, ih: 8 } }).photo, 'a photo that is not an image data URL is dropped');
}

console.log(`photo-match: ${n - fails}/${n} checks passed in ${Date.now() - t0} ms`);
process.exit(fails ? 1 : 0);
