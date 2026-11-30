/* SPDX-License-Identifier: Apache-2.0 */
/**
 * sparse.js: a sparse symmetric positive definite direct solver for the shell analysis (0.12 DOME.11, lane fe3). Host-free, 64-bit, own code.
 *
 * CHOICE (measured, see docs/0.12-sessions/dome11-fe3.md): thin shells are badly conditioned (the bending stiffness is (t / h)^2 times the membrane stiffness),
 * but a block-Jacobi preconditioned conjugate gradient (`pcg` below, 6 x 6 node blocks) copes better than expected on this graded mesh: on the 10 m dome, own weight,
 * to a relative residual of 1e-6 it takes 128 / 224 / 296 / 551 passes at 2,070 / 6,000 / 8,394 / 21,852 equations (about the square root of the size), 0.06 / 0.16 /
 * 0.36 / 1.6 s, and its answer differs from the direct one by 4e-9. The run needs 5 to 7 load cases on one matrix, a pass of the iteration costs the same for each, whereas
 * a Cholesky factor (0.65 s at 8,394 equations, 2.3 s at 21,852) is paid once and each case is then one back substitution of about 25 ms. From the second load case on
 * the direct solver is the cheaper road, so it is the solver; the iteration stays here as the measurement and a cross-check in the tests. The ordering is MINIMUM DEGREE on the
 * graph of nodes (George and Liu, Computer Solution of Large Sparse
 * Positive Definite Systems, 1981: eliminate the node of fewest neighbours, join its neighbours into a clique), expanded to the six movements of a node.
 * The factor is the UP-LOOKING row-by-row one (the elimination tree of Liu 1990 gives each row's pattern: row k of L is the solution of a sparse triangular
 * system whose nonzeros are the nodes reached climbing the tree from the entries of column k of A), written here from that description.
 *
 * Long steps are generators that yield now and then, so a host can run them in slices (a main thread that refuses a worker) or all at once (a worker, Node).
 */
import { msg } from '../words.js';

/** Minimum degree ordering of a graph given as adjacency arrays (without self loops). → Int32Array order (order[k] = the node eliminated k-th). */
export function minDegree(n, adj) {
  const nb = adj.map((a) => new Set(a)), deg = new Int32Array(n), done = new Uint8Array(n), order = new Int32Array(n);
  // a binary heap on (degree, node) with lazy deletion
  const heap = [];
  const less = (a, b) => (a[0] !== b[0] ? a[0] < b[0] : a[1] < b[1]);
  const push = (x) => { heap.push(x); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (less(heap[i], heap[p])) { [heap[i], heap[p]] = [heap[p], heap[i]]; i = p; } else break; } };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && less(heap[l], heap[m])) m = l; if (r < heap.length && less(heap[r], heap[m])) m = r; if (m === i) break; [heap[i], heap[m]] = [heap[m], heap[i]]; i = m; } }
    return top;
  };
  for (let i = 0; i < n; i++) { deg[i] = nb[i].size; push([deg[i], i]); }
  let k = 0;
  while (k < n) {
    const [dg, v] = pop();
    if (done[v] || dg !== deg[v]) continue;
    done[v] = 1; order[k++] = v;
    const ns = [...nb[v]];
    for (const a of ns) nb[a].delete(v);
    for (let i = 0; i < ns.length; i++) { const a = ns[i]; for (let j = i + 1; j < ns.length; j++) { const b = ns[j]; if (!nb[a].has(b)) { nb[a].add(b); nb[b].add(a); } } }
    for (const a of ns) { deg[a] = nb[a].size; push([deg[a], a]); }
    nb[v] = null;
  }
  return order;
}

/**
 * Cholesky factor of an SPD matrix given as the UPPER triangle in compressed columns (Ap, Ai sorted ascending, Ax). Returns an object with
 * `steps()` (a generator: yields the fraction done every `slice` rows, returns when finished), and after that `solve(b)` / `solveMany`.
 */
export function cholesky(n, Ap, Ai, Ax) {
  // elimination tree
  const parent = new Int32Array(n).fill(-1), anc = new Int32Array(n).fill(-1);
  for (let k = 0; k < n; k++) {
    for (let p = Ap[k]; p < Ap[k + 1]; p++) {
      let i = Ai[p];
      while (i !== -1 && i < k) { const nx = anc[i]; anc[i] = k; if (nx === -1) parent[i] = k; i = nx; }
    }
  }
  // column counts of L from the row subtrees
  const cnt = new Int32Array(n).fill(1), mark = new Int32Array(n).fill(-1);
  for (let k = 0; k < n; k++) {
    mark[k] = k;
    for (let p = Ap[k]; p < Ap[k + 1]; p++) {
      let i = Ai[p];
      if (i >= k) continue;
      while (mark[i] !== k) { cnt[i]++; mark[i] = k; i = parent[i]; }
    }
  }
  const Lp = new Int32Array(n + 1);
  for (let j = 0; j < n; j++) Lp[j + 1] = Lp[j] + cnt[j];
  const nnz = Lp[n], Li = new Int32Array(nnz), Lx = new Float64Array(nnz), fill = new Int32Array(n);
  for (let j = 0; j < n; j++) { Li[Lp[j]] = j; fill[j] = Lp[j] + 1; }
  const x = new Float64Array(n), stack = new Int32Array(n), mk = new Int32Array(n).fill(-1);
  const F = { n, nnz, Lp, Li, Lx, parent, failed: null, flops: 0 };
  F.steps = function* (slice = 1500) {
    for (let k = 0; k < n; k++) {
      let d = 0, top = 0;
      mk[k] = k;
      for (let p = Ap[k]; p < Ap[k + 1]; p++) {
        const i = Ai[p];
        if (i === k) { d = Ax[p]; continue; }
        x[i] = Ax[p];
        let q = i;
        while (mk[q] !== k) { stack[top++] = q; mk[q] = k; q = parent[q]; }
      }
      const pat = stack.subarray(0, top).sort();   // ascending: a valid order for the triangular solve (a parent is always above its child)
      for (let a = 0; a < top; a++) {
        const j = pat[a], lkj = x[j] / Lx[Lp[j]];
        x[j] = 0;
        for (let p = Lp[j] + 1; p < fill[j]; p++) x[Li[p]] -= Lx[p] * lkj;
        F.flops += fill[j] - Lp[j];
        d -= lkj * lkj;
        Li[fill[j]] = k; Lx[fill[j]++] = lkj;
      }
      if (!(d > 0)) { F.failed = { row: k, pivot: d }; throw new Error(msg('dome.lib.fe.notpd', { row: k, pivot: d })); }
      Lx[Lp[k]] = Math.sqrt(d);
      if ((k + 1) % slice === 0) yield (k + 1) / n;
    }
    F.done = true;
  };
  /** Solve A x = b (b overwritten with x). */
  F.solve = (b) => {
    for (let j = 0; j < n; j++) { const yj = (b[j] /= Lx[Lp[j]]); if (yj !== 0) for (let p = Lp[j] + 1; p < Lp[j + 1]; p++) b[Li[p]] -= Lx[p] * yj; }
    for (let j = n - 1; j >= 0; j--) { let s = b[j]; for (let p = Lp[j] + 1; p < Lp[j + 1]; p++) s -= Lx[p] * b[Li[p]]; b[j] = s / Lx[Lp[j]]; }
    return b;
  };
  return F;
}

/**
 * Preconditioned conjugate gradient with a block-Jacobi preconditioner (the 6 x 6 node blocks inverted by Cholesky), for the measurement in the log and the
 * test only: matvec(x, y) writes A x into y; blocks = the diagonal blocks as arrays of 6 x 6 (here: any size m) row-major, in order. → { x, iterations, residual }.
 */
export function pcg(n, matvec, b, precond, tol = 1e-8, maxIt = 20000) {
  const x = new Float64Array(n), r = Float64Array.from(b), z = new Float64Array(n), p = new Float64Array(n), q = new Float64Array(n);
  const nb = Math.sqrt(b.reduce((s, v) => s + v * v, 0)) || 1;
  precond(r, z); p.set(z);
  let rz = 0; for (let i = 0; i < n; i++) rz += r[i] * z[i];
  let it = 0, res = 1;
  for (; it < maxIt; it++) {
    matvec(p, q);
    let pq = 0; for (let i = 0; i < n; i++) pq += p[i] * q[i];
    const al = rz / pq;
    let rn = 0;
    for (let i = 0; i < n; i++) { x[i] += al * p[i]; r[i] -= al * q[i]; rn += r[i] * r[i]; }
    res = Math.sqrt(rn) / nb;
    if (res < tol) { it++; break; }
    precond(r, z);
    let rz2 = 0; for (let i = 0; i < n; i++) rz2 += r[i] * z[i];
    const be = rz2 / rz; rz = rz2;
    for (let i = 0; i < n; i++) p[i] = z[i] + be * p[i];
  }
  return { x, iterations: it, residual: res };
}
