/* SPDX-License-Identifier: Apache-2.0 */
/**
 * cgen.js — plain C99 from a discrete block diagram (0.12 EC.14; DOM-free). The code does, step for step, what blocks.js simulate() does:
 * the same blocks in the same order, each expression written with the same operations in the same order on `double`, the constants printed
 * so they read back as the same 64-bit numbers, and time taken as k·Ts. Compiled without fused multiply-add contraction
 * (`-ffp-contract=off` on GCC and clang) the additions and multiplications give the same bits; sin, cos and exp come from the C library and
 * may differ from the simulation in the last place.
 *
 * What it takes: sources, arithmetic blocks, the discrete blocks (unit delay, discrete transfer function, discrete integrator, discrete PID,
 * sample and hold) all at ONE sample time, inports, outports and scopes. What it refuses, as problems: continuous blocks (integrator,
 * transfer function in s, PID in s, transport delay) and more than one sample time.
 *
 *   generateC(diagram, { name }) → { ok, problems, name, Ts, header, source, inputs: [names], outputs: [{ name, block }], files: { 'x.h', 'x.c' } }
 *   harness(gen, { steps, inputs: { name: number[] }, expected: { name: number[] }, tol }) → C text of a main() that runs the steps, prints every
 *     output with 17 significant digits (argument "print") or compares with the expected values and returns 0 when all are inside the tolerance
 * The interface: <name>_init(state*), <name>_step(state*, const in*, out*), one call per sample; no globals, no heap, no library but <math.h>.
 */
import { problem } from './solve.js';
import { compile, BLOCKS } from './blocks.js';
import { msg as say } from './messages.js';

const prob = (code, text, ids = [], vars = {}) => problem('cgen.' + code, 'error', text, ids.map((id) => ({ kind: 'block', id })), { vars });
/** A double as a C constant that reads back as the same number. */
export function lit(x) {
  if (!Number.isFinite(x)) throw new Error(say('blockdiagram.m.cgen.not_a_finite_number'));
  let s = String(x); if (/^-?\d+$/.test(s)) s += '.0';
  return x < 0 || Object.is(x, -0) ? '(' + s + ')' : s;
}
const C_FN = { sin: (u) => `sin(${u})`, cos: (u) => `cos(${u})`, exp: (u) => `exp(${u})`, sqrt: (u) => `sqrt(${u})`, square: (u) => `${u} * ${u}`, sign: (u) => `(double)((${u} > 0.0) - (${u} < 0.0))` };

export function generateC(d, o = {}) {
  const c = compile(d), problems = c.problems.filter((p) => p.severity === 'error');
  const name = String(o.name || d.name || 'model').toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^[^a-z]+/, '').slice(0, 24) || 'model';
  if (problems.length) return { ok: false, problems, name };
  const cont = c.blocks.filter((r) => BLOCKS[r.type].memory === 'cont');
  if (cont.length) problems.push(prob('continuous', say('blockdiagram.m.cgen.c_code_is_made_from', { cont: cont.map((r) => r.id).join(', ') }), cont.map((r) => r.id), { ids: cont.map((r) => r.id).join(', ') }));
  const rates = [...new Set(c.blocks.filter((r) => r.disc).map((r) => r.disc.Ts))];
  if (rates.length > 1) problems.push(prob('rates', say('blockdiagram.m.cgen.the_discrete_blocks_have_different', { length: rates.length, rates: rates.join(', ') }), [], { n: rates.length, list: rates.join(', ') }));
  const outsR = c.blocks.filter((r) => r.type === 'outport' || r.type === 'scope');
  if (!outsR.length) problems.push(prob('nooutput', say('blockdiagram.m.cgen.the_diagram_has_no_outport')));
  if (problems.length) return { ok: false, problems, name };
  const Ts = rates.length ? rates[0] : (d.sim && d.sim.dt) || 1;
  const N = name.toUpperCase(), v = (r) => 'v_' + r.id, in1 = (r, i = 0) => v(r.src[i]);
  const inputs = c.blocks.filter((r) => r.type === 'inport').map((r) => r.p.name);
  const outputs = outsR.map((r) => ({ name: r.type === 'outport' ? r.p.name : 'scope_' + r.id, block: r.id }));
  const state = ['uint32_t k;'], init = ['s->k = 0U;'], body = [], update = [];
  let usesT = false, usesMath = false;
  for (const r of c.blocks) {
    const p = r.p; let e;
    switch (r.type) {
      case 'constant': e = lit(p.value); break;
      case 'step': usesT = true; e = `(t >= ${lit(p.time)}) ? ${lit(p.after)} : ${lit(p.before)}`; break;
      case 'ramp': usesT = true; e = `(t > ${lit(p.start)}) ? (${lit(p.slope)} * (t - ${lit(p.start)})) : 0.0`; break;
      case 'sine': usesT = true; usesMath = true; e = `${lit(p.offset)} + (${lit(p.amp)} * sin((${lit(r.w)} * t) + ${lit(p.phase)}))`; break; // i18n-ignore: generated C source: text written into a file a C compiler reads
      case 'pulse': usesT = true; usesMath = true; body.push(`const double tt_${r.id} = t - ${lit(p.delay)};`); e = `(tt_${r.id} < 0.0) ? 0.0 : (((tt_${r.id} - (${lit(p.period)} * floor(tt_${r.id} / ${lit(p.period)}))) < ${lit(p.width)}) ? ${lit(p.amp)} : 0.0)`; break;
      case 'inport': e = `u->${p.name}`; break;
      case 'gain': e = `${lit(p.k)} * ${in1(r)}`; break;
      case 'sum': e = (p.signs[0] === '-' ? '-' : '') + in1(r, 0); for (let i = 1; i < r.nIn; i++) e = `(${e}) ${p.signs[i]} ${in1(r, i)}`; break;
      case 'product': e = p.ops[0] === '/' ? `1.0 / ${in1(r, 0)}` : in1(r, 0); for (let i = 1; i < r.nIn; i++) e = `(${e}) ${p.ops[i]} ${in1(r, i)}`; break;
      case 'abs': usesMath = true; e = `fabs(${in1(r)})`; break;
      case 'saturation': e = `(${in1(r)} > ${lit(p.hi)}) ? ${lit(p.hi)} : ((${in1(r)} < ${lit(p.lo)}) ? ${lit(p.lo)} : ${in1(r)})`; break;
      case 'deadzone': e = `(${in1(r)} > ${lit(p.hi)}) ? (${in1(r)} - ${lit(p.hi)}) : ((${in1(r)} < ${lit(p.lo)}) ? (${in1(r)} - ${lit(p.lo)}) : 0.0)`; break;
      case 'fn': if (p.f !== 'square' && p.f !== 'sign') usesMath = true; e = C_FN[p.f](in1(r)); break;
      case 'switch': e = `(${in1(r, 1)} >= ${lit(p.threshold)}) ? ${in1(r, 0)} : ${in1(r, 2)}`; break;
      case 'zoh': case 'scope': case 'outport': e = in1(r); break;
      case 'unitDelay': state.push(`double d_${r.id};`); init.push(`s->d_${r.id} = ${lit(p.ic)};`); e = `s->d_${r.id}`; update.push(`s->d_${r.id} = ${in1(r)};`); break;
      case 'dintegrator': state.push(`double d_${r.id};`); init.push(`s->d_${r.id} = ${lit(p.ic)};`); e = `s->d_${r.id}`; update.push(`s->d_${r.id} = s->d_${r.id} + (${lit(r.kts)} * ${in1(r)});`); break;
      case 'dpid':
        state.push(`double xi_${r.id};`, `double e1_${r.id};`); init.push(`s->xi_${r.id} = 0.0;`, `s->e1_${r.id} = 0.0;`);
        e = `((${lit(p.Kp)} * ${in1(r)}) + s->xi_${r.id}) + (${lit(r.kdts)} * (${in1(r)} - s->e1_${r.id}))`;
        update.push(`s->xi_${r.id} = s->xi_${r.id} + (${lit(r.kits)} * ${in1(r)});`, `s->e1_${r.id} = ${in1(r)};`); break;
      case 'dtf': {
        const { b, a } = r.coef, n = a.length - 1, z = (i) => `s->z_${r.id}[${i}]`;
        if (n) { state.push(`double z_${r.id}[${n}];`); for (let i = 0; i < n; i++) init.push(`${z(i)} = 0.0;`); }
        e = n ? (r.ft ? `(${lit(b[0])} * ${in1(r)}) + ${z(0)}` : z(0)) : `${lit(b[0])} * ${in1(r)}`;
        for (let i = 0; i < n; i++) update.push(i < n - 1 ? `${z(i)} = ((${lit(b[i + 1])} * ${in1(r)}) + ${z(i + 1)}) - (${lit(a[i + 1])} * ${v(r)});` : `${z(i)} = (${lit(b[i + 1])} * ${in1(r)}) - (${lit(a[i + 1])} * ${v(r)});`);
        break;
      }
      default: problems.push(prob('block', say('blockdiagram.m.cgen.the_block_type_has_no', { id: r.id, type: r.type }), [r.id], { id: r.id, type: r.type })); e = '0.0';
    }
    body.push(`const double ${v(r)} = ${e};${' '.repeat(Math.max(1, 2))}/* ${r.id}: ${r.type} */`);
  }
  if (problems.length) return { ok: false, problems, name };
  const head = `/* ${name}: made by CadCraft Block diagram from the diagram "${String(d.name || '').replace(/[^\w .-]/g, '')}". C99, no globals, no heap. */`;
  const header = [
    head, `#ifndef ${N}_H`, `#define ${N}_H`, '', '#include <stdint.h>', '',
    `/* the sample time in seconds: call ${name}_step() once every ${N}_TS */`, `#define ${N}_TS (${lit(Ts)})`, '',
    `typedef struct {`, ...(inputs.length ? inputs.map((n) => `    double ${n};`) : ['    double unused;   /* the diagram has no inport */']), `} ${name}_in_t;`, '',
    `typedef struct {`, ...outputs.map((x) => `    double ${x.name};`), `} ${name}_out_t;`, '',
    `typedef struct {`, ...state.map((s) => '    ' + s), `} ${name}_state_t;`, '',
    `void ${name}_init(${name}_state_t *s);`, `void ${name}_step(${name}_state_t *s, const ${name}_in_t *u, ${name}_out_t *y);`, '', `#endif /* ${N}_H */`, '',
  ].join('\n');
  const source = [
    head, ...(usesMath ? ['#include <math.h>'] : []), `#include "${name}.h"`, '',
    `void ${name}_init(${name}_state_t *s)`, '{', ...init.map((l) => '    ' + l), '}', '', // i18n-ignore: generated C source: text written into a file a C compiler reads
    `void ${name}_step(${name}_state_t *s, const ${name}_in_t *u, ${name}_out_t *y)`, '{', // i18n-ignore: generated C source: text written into a file a C compiler reads
    ...(usesT ? [`    const double t = (double)s->k * ${N}_TS;`] : []),
    ...body.map((l) => '    ' + l), '',
    ...(inputs.length ? [] : ['    (void)u;']),
    ...outputs.map((x) => `    y->${x.name} = v_${x.block};`),
    ...update.map((l) => '    ' + l), '    s->k++;', '}', '',
  ].join('\n');
  return { ok: true, problems: [], name, Ts, header, source, inputs, outputs, files: { [name + '.h']: header, [name + '.c']: source } };
}

/** A test main(): feeds the inputs, then prints or compares. Arrays are written out in full, so keep `steps` modest (the panel uses 200). */
export function harness(gen, { steps, inputs = {}, expected = {}, tol = 1e-9 } = {}) {
  const n = gen.name, arr = (a) => a.slice(0, steps).map((x) => lit(x)).join(', ');
  const L = [
    `/* ${n}_check: runs ${steps} steps of ${n}_step() and checks them against the values the simulation gave. */`,
    '#include <stdio.h>', '#include <string.h>', '#include <math.h>', `#include "${n}.h"`, '', `#define STEPS ${steps}`, '',
    ...gen.inputs.map((k) => `static const double in_${k}[STEPS] = { ${arr(inputs[k] || new Array(steps).fill(0))} };`),
    ...gen.outputs.map((x) => `static const double want_${x.name}[STEPS] = { ${arr(expected[x.name] || new Array(steps).fill(0))} };`), '',
    'static int check(const char *what, int k, double got, double want)', '{', // i18n-ignore: generated C source: text written into a file a C compiler reads
    `    const double tol = ${lit(tol)};`, '    if (fabs(got - want) <= tol * (1.0 + fabs(want))) {', '        return 0;', '    }',
    '    printf("step %d %s: got %.17g, the simulation gave %.17g\\n", k, what, got, want);', '    return 1;', '}', '',
    'int main(int argc, char **argv)', '{', `    ${n}_state_t s;`, `    ${n}_in_t u;`, `    ${n}_out_t y;`, '    int k;', '    int bad = 0;', // i18n-ignore: generated C source: text written into a file a C compiler reads
    '    const int print = (argc > 1) && (strcmp(argv[1], "print") == 0);', '', '    memset(&u, 0, sizeof u);', `    ${n}_init(&s);`,
    '    for (k = 0; k < STEPS; k++) {',
    ...gen.inputs.map((kk) => `        u.${kk} = in_${kk}[k];`),
    `        ${n}_step(&s, &u, &y);`,
    '        if (print) {', `            printf("${gen.outputs.map(() => '%.17g').join(' ')}\\n", ${gen.outputs.map((x) => 'y.' + x.name).join(', ')});`, '        } else {',
    ...gen.outputs.map((x) => `            bad += check("${x.name}", k, y.${x.name}, want_${x.name}[k]);`), '        }', '    }',
    '    if (!print) {', '        printf("%d steps, %d values outside the tolerance\\n", STEPS, bad);', '    }', '    return (bad == 0) ? 0 : 1;', '}', '',
  ];
  return L.join('\n');
}
