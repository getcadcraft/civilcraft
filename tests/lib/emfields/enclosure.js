/* SPDX-License-Identifier: Apache-2.0 */
/**
 * enclosure.js — emissions and immunity of a small board in a metal enclosure with a slot (0.12 EC.9.2), on the 3-D solver (fdtd3d.js).
 * A short current element (a trace stub carrying a pulse) sits in the middle of a thin-walled metal box. The field a short distance outside the slot is
 * read with the box and without it; shielding effectiveness is the ratio, SE = 20 log10 |E without| / |E with| (the usual definition: IEEE Std 299 idea,
 * stated here as a ratio of two runs at one point). Immunity: the coupling between a source and a point is the same in either direction in a linear,
 * reciprocal medium (Lorentz reciprocity, Balanis, Advanced Engineering Electromagnetics, §1.8), so the same SE describes a field arriving from outside
 * at the board. Closed forms used: box resonances (Pozar eq. 6.42) and the slot rule of thumb SE ~ 20 log10 (lambda / (2 L)) for a slot of length L
 * shorter than half a wavelength (textbook rule, e.g. Ott, Electromagnetic Compatibility Engineering, ch. 6; a rough guide, not a check).
 * Limits: walls are infinitely thin and perfect, the slot is one cell wide, the board is a current element (not a layout), near field at one point,
 * pulse ring-down is cut off after the step count, staircase edges. An aid for comparing designs, not a test result.
 */
import { Fdtd3D, C0, fourier, modulatedPulse, spectrum, findPeaks, cavityFrequencies } from './fdtd3d.js';

/** o: { a, b, c (inner size, m), dx (m), slotLen (m, 0 = none), slotZ (0..1 up the wall), srcLen (cells), freqs (Hz[]), steps, margin (cells), pml (cells), distance (cells) } */
export function shielding(o) {
  const dx = o.dx, na = Math.round(o.a / dx), nb = Math.round(o.b / dx), nc = Math.round(o.c / dx), m = o.margin ?? 6, pml = o.pml ?? 6, gap = m + pml;
  const nx = na + 2 * gap, ny = nb + 2 * gap, nz = nc + 2 * gap, x0 = gap * dx, y0 = gap * dx, z0 = gap * dx, x1 = x0 + na * dx, y1 = y0 + nb * dx, z1 = z0 + nc * dx;
  const slotCells = Math.round((o.slotLen || 0) / dx), steps = o.steps ?? 2000, freqs = o.freqs;
  const yc = y0 + nb * dx / 2, zs = z0 + Math.round((o.slotZ ?? 0.5) * nc) * dx, dist = (o.distance ?? 3) * dx;
  const srcCells = Math.max(1, Math.min(o.srcLen ?? 2, nc - 2));
  const tau = 1 / (Math.PI * Math.max(...freqs)) * 1.1, t0 = 4 * tau, f0 = Math.max(...freqs) * 0.5;
  const wave = modulatedPulse({ f0, tau, t0 });
  const run = (withBox) => {
    const g = new Fdtd3D({ nx, ny, nz, dx, pml: { cells: pml, faces: 'xXyYzZ' } });
    if (withBox) {
      g.addPlate({ axis: 'x', at: x0, lo: [y0, z0], hi: [y1, z1] });
      g.addPlate({ axis: 'x', at: x1, lo: [y0, z0], hi: [y1, z1] });
      g.addPlate({ axis: 'y', at: y0, lo: [z0, x0], hi: [z1, x1] });
      g.addPlate({ axis: 'y', at: y1, lo: [z0, x0], hi: [z1, x1] });
      g.addPlate({ axis: 'z', at: z0, lo: [x0, y0], hi: [x1, y1] });
      g.addPlate({ axis: 'z', at: z1, lo: [x0, y0], hi: [x1, y1] });
      if (slotCells > 0) g.setMaterial({ box: [x1 - 0.25 * dx, yc - slotCells * dx / 2, zs - dx / 2, x1 + 0.25 * dx, yc + slotCells * dx / 2, zs + dx / 2], er: 1 });
    }
    const cx = x0 + na * dx / 2, cz = z0 + nc * dx / 2 - (srcCells - 1) * dx / 2;
    for (let s = 0; s < srcCells; s++) g.addSource({ comp: 'z', at: [cx, yc, cz + s * dx], wave });
    const obs = [x1 + dist, yc, zs], probes = ['x', 'y', 'z'].map((comp) => g.addProbe({ comp, at: obs }));
    const inside = g.addProbe({ comp: 'z', at: [cx + 3 * dx, yc + 2 * dx, z0 + nc * dx / 2] });
    g.run(steps);
    return { dt: g.dt, series: probes.map((p) => p.series), inside: inside.series };
  };
  const free = (o.reuse && o.reuse.free) || (o.skipFree ? { dt: 0.99 * dx / (C0 * Math.sqrt(3)), series: [[], [], []], inside: [] } : run(false)), box = run(true);   // o.reuse = a previous result's .reuse, valid for the same grid, step count and frequencies
  const wsrc = Float64Array.from({ length: steps }, (_, n) => wave((n + 0.5) * free.dt) * srcCells);   // total moment in cells x amperes
  // the pulse ends early but a box rings on: the last half of every record is tapered to zero (one-sided Hann) so the ring does not leak into other frequencies
  const taper = (x) => { const N = x.length; return Float64Array.from(x, (v, n) => (n < N / 2 ? v : v * 0.5 * (1 + Math.cos(Math.PI * (n - N / 2) / (N / 2))))); };
  const amp = (r, f) => Math.sqrt(r.series.reduce((s, x) => { const z = fourier(taper(x), r.dt, f, 0); return s + z.re * z.re + z.im * z.im; }, 0));
  const rows = freqs.map((f) => {
    const I = fourier(taper(wsrc), free.dt, f, 0.5 * free.dt), i = Math.hypot(I.re, I.im) / srcCells, ef = amp(free, f), eb = amp(box, f);
    return { f, free: ef / i, box: eb / i, se: eb > 0 ? 20 * Math.log10(ef / eb) : Infinity, rule: slotCells > 0 ? Math.max(0, 20 * Math.log10((C0 / f) / (2 * slotCells * dx))) : Infinity };
  });
  const spec = spectrum(box.inside, box.dt, 0.15 * Math.min(...freqs), 1.1 * Math.max(...freqs), 600), peaks = findPeaks(spec, { min: 0.1, count: 4 });
  const analytic = cavityFrequencies({ a: na * dx, b: nb * dx, d: nc * dx, count: 12 });
  return { reuse: { free }, rows, peaks, analytic, cells: [nx, ny, nz], steps, dt: free.dt, slotCells, tm110: C0 / 2 * Math.sqrt((1 / (na * dx)) ** 2 + (1 / (nb * dx)) ** 2) };
}
