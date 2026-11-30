/* SPDX-License-Identifier: Apache-2.0 */
/**
 * learn.js — small inspection models trained in the page, from the pictures a person labels (0.12 EC.21.2). DOM-free, no libraries.
 *
 * A picture (lib/bench/vision.js: { w, h, data }) becomes a feature vector (`features`): the picture shrunk to a g × g grid by averaging
 * (g = 8: 64 brightness values) plus the average edge strength of each grid cell (Sobel, 64 values). Two models read it:
 *   - a classifier: one hidden layer of tanh units and a softmax output, trained by mini-batch gradient descent with momentum on the
 *     cross-entropy loss (textbook back-propagation, e.g. C. M. Bishop, Pattern Recognition and Machine Learning, section 5.3); features are
 *     standardised with the training set's mean and standard deviation; the random start and the shuffling come from a seeded generator,
 *     so the same labelled set and seed give the same model. `gradientCheck` compares the analytic gradient with central differences.
 *   - an anomaly model for when only good parts exist: the per-feature mean and spread of the good set, a part's score is the root mean
 *     square of its z-scores, and the limit is the largest good score times a margin.
 * Limits, said plainly: it learns what the pictures it was shown look like, in the light and position they were taken. A new light, a new
 * lens or a part in a new place needs new examples. The accuracy shown is measured on pictures the model did not train on (the
 * held-out part); with a handful of pictures it is a rough number, and it is not a safety or quality release.
 *
 *   features(img, { grid = 8 }) → Float64Array      standardiser(X) → { mean, std }
 *   trainClassifier(X, labels, { hidden = 16, epochs = 300, rate = 0.1, momentum = 0.9, batch = 16, l2 = 1e-4, seed = 1 }) → model
 *   predict(model, x) → { label, index, probs }       evaluate(model, X, labels) → { accuracy, confusion, classes, perClass }
 *   trainAnomaly(X, { margin = 1.25 }) → model        score(model, x) → { score, limit, anomalous }
 *   split(X, labels, { test = 0.25, seed = 1 }) → { train: { X, y }, test: { X, y } }      stratified, seeded
 *   gradientCheck(model, x, labelIndex) → max relative difference      toJson(model) / fromJson(text)
 *   partPicture(kind, seed, { size = 32, jitter = 1 }) → picture   made-up parts for trying it out: 'good', 'scratch', 'chip', 'dark'
 */
import { image, drawDisc, drawRect, sobel } from './vision.js';
import { rng } from './scpi.js';
import { msg } from './messages.js';

export function features(img, { grid = 8 } = {}) {
  const out = new Float64Array(2 * grid * grid), g = sobel(img);
  for (let gy = 0; gy < grid; gy++) for (let gx = 0; gx < grid; gx++) {
    const x0 = Math.floor((gx * img.w) / grid), x1 = Math.max(x0 + 1, Math.floor(((gx + 1) * img.w) / grid)), y0 = Math.floor((gy * img.h) / grid), y1 = Math.max(y0 + 1, Math.floor(((gy + 1) * img.h) / grid));
    let s = 0, e = 0, n = 0;
    for (let y = y0; y < Math.min(img.h, y1); y++) for (let x = x0; x < Math.min(img.w, x1); x++) { s += img.data[y * img.w + x]; e += g.mag[y * img.w + x]; n++; }
    out[gy * grid + gx] = s / (n * 255); out[grid * grid + gy * grid + gx] = e / (n * 255);
  }
  return out;
}
export function standardiser(X) {
  const d = X[0].length, mean = new Float64Array(d), std = new Float64Array(d);
  for (const x of X) for (let j = 0; j < d; j++) mean[j] += x[j];
  for (let j = 0; j < d; j++) mean[j] /= X.length;
  for (const x of X) for (let j = 0; j < d; j++) std[j] += (x[j] - mean[j]) ** 2;
  for (let j = 0; j < d; j++) std[j] = Math.sqrt(std[j] / X.length) || 1;
  return { mean, std };
}
const norm = (m, x) => { const z = new Float64Array(x.length); for (let j = 0; j < x.length; j++) z[j] = (x[j] - m.mean[j]) / m.std[j]; return z; };

function forward(m, z) {
  const H = m.hidden, K = m.classes.length, d = z.length, h = new Float64Array(H), o = new Float64Array(K);
  for (let i = 0; i < H; i++) { let s = m.b1[i]; for (let j = 0; j < d; j++) s += m.W1[i * d + j] * z[j]; h[i] = Math.tanh(s); }
  let mx = -Infinity; for (let k = 0; k < K; k++) { let s = m.b2[k]; for (let i = 0; i < H; i++) s += m.W2[k * H + i] * h[i]; o[k] = s; if (s > mx) mx = s; }
  let sum = 0; for (let k = 0; k < K; k++) { o[k] = Math.exp(o[k] - mx); sum += o[k]; } for (let k = 0; k < K; k++) o[k] /= sum;
  return { h, p: o };
}
/** Gradients of the cross-entropy loss −ln p[label] for one standardised input. */
function backward(m, z, label) {
  const H = m.hidden, K = m.classes.length, d = z.length, { h, p } = forward(m, z);
  const gW2 = new Float64Array(K * H), gb2 = new Float64Array(K), gW1 = new Float64Array(H * d), gb1 = new Float64Array(H), dh = new Float64Array(H);
  for (let k = 0; k < K; k++) { const dk = p[k] - (k === label ? 1 : 0); gb2[k] = dk; for (let i = 0; i < H; i++) { gW2[k * H + i] = dk * h[i]; dh[i] += dk * m.W2[k * H + i]; } }
  for (let i = 0; i < H; i++) { const di = dh[i] * (1 - h[i] * h[i]); gb1[i] = di; for (let j = 0; j < d; j++) gW1[i * d + j] = di * z[j]; }
  return { gW1, gb1, gW2, gb2, loss: -Math.log(Math.max(p[label], 1e-300)) };
}

export function trainClassifier(X, labels, { hidden = 16, epochs = 300, rate = 0.1, momentum = 0.9, batch = 16, l2 = 1e-4, seed = 1 } = {}) {
  if (!X.length || X.length !== labels.length) throw new Error(msg('ccbench.learn.labels'));
  const classes = [...new Set(labels)].sort(); if (classes.length < 2) throw new Error(msg('ccbench.learn.classes'));
  const std = standardiser(X), Z = X.map((x) => norm(std, x)), y = labels.map((l) => classes.indexOf(l)), d = Z[0].length, K = classes.length, r = rng(seed);
  const gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += r(); return (u - 3) / 0.7071; };            // sum of six uniforms: close to a normal curve, enough for a start
  const m = { kind: 'mlp', classes, hidden, mean: std.mean, std: std.std, W1: new Float64Array(hidden * d), b1: new Float64Array(hidden), W2: new Float64Array(K * hidden), b2: new Float64Array(K) };
  for (let i = 0; i < m.W1.length; i++) m.W1[i] = gauss() / Math.sqrt(d); for (let i = 0; i < m.W2.length; i++) m.W2[i] = gauss() / Math.sqrt(hidden);
  const V = { W1: new Float64Array(m.W1.length), b1: new Float64Array(hidden), W2: new Float64Array(m.W2.length), b2: new Float64Array(K) };
  const order = Array.from({ length: Z.length }, (_, i) => i), history = [];
  for (let ep = 0; ep < epochs; ep++) {
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    let loss = 0;
    for (let s = 0; s < order.length; s += batch) {
      const idx = order.slice(s, s + batch), G = { W1: new Float64Array(m.W1.length), b1: new Float64Array(hidden), W2: new Float64Array(m.W2.length), b2: new Float64Array(K) };
      for (const i of idx) { const g = backward(m, Z[i], y[i]); loss += g.loss; for (const k of ['W1', 'b1', 'W2', 'b2']) { const src = g['g' + k], dst = G[k]; for (let q = 0; q < dst.length; q++) dst[q] += src[q]; } }
      for (const k of ['W1', 'b1', 'W2', 'b2']) { const w = m[k], v = V[k], g = G[k]; for (let q = 0; q < w.length; q++) { const grad = g[q] / idx.length + (k[0] === 'W' ? l2 * w[q] : 0); v[q] = momentum * v[q] - rate * grad; w[q] += v[q]; } }
    }
    if (ep % 10 === 0 || ep === epochs - 1) history.push({ epoch: ep + 1, loss: loss / Z.length });
  }
  m.history = history; m.trainedOn = X.length;
  return m;
}
export function predict(m, x) {
  const { p } = forward(m, norm(m, x)); let best = 0; for (let k = 1; k < p.length; k++) if (p[k] > p[best]) best = k;
  return { label: m.classes[best], index: best, probs: Object.fromEntries(m.classes.map((c, k) => [c, p[k]])) };
}
export function evaluate(m, X, labels) {
  const K = m.classes.length, conf = Array.from({ length: K }, () => new Array(K).fill(0));
  let right = 0;
  X.forEach((x, i) => { const p = predict(m, x).index, t = m.classes.indexOf(labels[i]); if (t >= 0) conf[t][p]++; if (p === t) right++; });
  const perClass = m.classes.map((c, k) => { const tp = conf[k][k], fn = conf[k].reduce((s, v) => s + v, 0) - tp, fp = conf.reduce((s, row) => s + row[k], 0) - tp; return { class: c, precision: tp + fp ? tp / (tp + fp) : null, recall: tp + fn ? tp / (tp + fn) : null, count: tp + fn }; });
  return { accuracy: X.length ? right / X.length : NaN, confusion: conf, classes: m.classes, perClass };
}
export function split(X, labels, { test = 0.25, seed = 1 } = {}) {
  const r = rng(seed), by = new Map();
  labels.forEach((l, i) => { (by.get(l) || by.set(l, []).get(l)).push(i); });
  const tr = { X: [], y: [] }, te = { X: [], y: [] };
  for (const [l, ids] of [...by.entries()].sort()) {
    for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
    const nt = ids.length > 1 ? Math.max(1, Math.round(ids.length * test)) : 0;
    ids.forEach((id, k) => { const t = k < nt ? te : tr; t.X.push(X[id]); t.y.push(l); });
  }
  return { train: tr, test: te };
}
export function gradientCheck(m, x, labelIndex, eps = 1e-6) {
  const z = norm(m, x), g = backward(m, z, labelIndex);
  let worst = 0;
  const lossAt = () => -Math.log(Math.max(forward(m, z).p[labelIndex], 1e-300));
  for (const [name, grad] of [['W1', g.gW1], ['b1', g.gb1], ['W2', g.gW2], ['b2', g.gb2]]) {
    const w = m[name], step = Math.max(1, Math.floor(w.length / 12));
    for (let q = 0; q < w.length; q += step) {
      const keep = w[q]; w[q] = keep + eps; const up = lossAt(); w[q] = keep - eps; const dn = lossAt(); w[q] = keep;
      const num = (up - dn) / (2 * eps), den = Math.max(1e-4, Math.abs(num) + Math.abs(grad[q]));
      worst = Math.max(worst, Math.abs(num - grad[q]) / den);
    }
  }
  return worst;
}

export function trainAnomaly(X, { margin = 1.5 } = {}) {
  if (X.length < 3) throw new Error(msg('ccbench.learn.good_pictures'));
  const s = standardiser(X), m = { kind: 'anomaly', mean: s.mean, std: s.std.map((v) => Math.max(v, 1e-3)), margin };
  let mx = 0; for (const x of X) mx = Math.max(mx, rawScore(m, x));
  m.limit = mx * margin; m.trainedOn = X.length;
  return m;
}
const rawScore = (m, x) => { let s = 0; for (let j = 0; j < x.length; j++) s += ((x[j] - m.mean[j]) / m.std[j]) ** 2; return Math.sqrt(s / x.length); };
export const score = (m, x) => { const v = rawScore(m, x); return { score: v, limit: m.limit, anomalous: v > m.limit }; };

export function toJson(m) { return JSON.stringify(m, (k, v) => (v instanceof Float64Array ? { f64: Array.from(v) } : v)); }
export function fromJson(text) {
  const m = JSON.parse(text, (k, v) => (v && typeof v === 'object' && Array.isArray(v.f64) ? Float64Array.from(v.f64) : v));
  if (!m || (m.kind !== 'mlp' && m.kind !== 'anomaly')) throw new Error(msg('ccbench.learn.not_model'));
  return m;
}

/** Made-up parts: a bright disc on a dark plate with a little texture; defects are a thin scratch, a chipped edge, or a dull (dark) disc. */
export function partPicture(kind, seed, { size = 32, jitter = 1 } = {}) {
  const r = rng(seed * 7919 + 13), img = image(size, size, 40), c = size / 2 + (r() - 0.5) * 2 * jitter, rad = size * 0.32 + (r() - 0.5) * 0.8 * jitter;
  drawDisc(img, c, c + (r() - 0.5) * 2 * jitter, rad, kind === 'dark' ? 120 : 210 + (r() - 0.5) * 10);
  if (kind === 'scratch') { const y = c + (r() - 0.5) * rad, x0 = c - rad * 0.6, x1 = c + rad * 0.6; drawRect(img, x0, y, x1, y + 1.2, 60); }
  if (kind === 'chip') { const a = r() * Math.PI * 2; drawDisc(img, c + Math.cos(a) * rad * 0.9, c + Math.sin(a) * rad * 0.9, rad * 0.5, 40); }
  for (let i = 0; i < img.data.length; i++) img.data[i] = Math.max(0, Math.min(255, img.data[i] + (r() - 0.5) * 8));
  return img;
}
