/* SPDX-License-Identifier: Apache-2.0 */
/**
 * target.js — the interface between generated code and a place to run it (0.12 EC.14.2; DOM-free, no imports).
 *
 * BUILT: software in the loop on the person's own computer. The generated model, a small driver that reads a table of inputs from a CSV file and
 * prints every output of every step, and a Makefile are packed as files; CadCraft Studio (engine.run, the same runner the Firmware add-on uses)
 * builds and runs them with the person's own C compiler and make, and the page compares the printed numbers with its own simulation.
 * Also built: a skeleton `main` for a microcontroller (a timer tick that calls the step function), which is a starting point and nothing more.
 *
 * NOT BUILT, BLOCKED: real-time targets for rapid control prototyping and hardware-in-the-loop benches. They need devices we do not have (a
 * real-time target computer, I/O boards, a bench) and are not simulated here. Nothing in this file claims timing, jitter or I/O behavior.
 *
 *   KINDS: 'diagram' (double precision, cgen.js) · 'fixed' (integers, fixedpoint.js) · 'chart' (state machine, statechart.js)
 *   silFiles(kind, gen, { name }) → { 'model.c': …, 'model.h': …, 'sil_main.c': …, 'Makefile': … }       the file names inside are the model's own names
 *   silInputsCsv(kind, gen, steps) → text   one line per step: diagram `u1,u2` (reals), fixed `i1,i2` (integers), chart `event,in1,in2` (event or `-`)
 *   silSteps() → [steps]    the steps to hand the runner: build, then run with the printed table kept in out/sil.csv
 *   parseSilOutput(text, kind) → rows: number[][]  (a chart row is: state id, then every data variable)
 *   compareSil(rows, expected, { tol }) → { ok, count, worst: { step, column, got, want }, problems }
 *   mcuSkeleton(kind, gen, { name, hz }) → { files, notes }
 */
export const KINDS = Object.freeze(['diagram', 'fixed', 'chart']);

function silMain(kind, gen) {
  const n = gen.name;
  const L = [`/* sil_main.c: software-in-the-loop driver for ${n}. Reads a CSV table of inputs (argument 1, default inputs.csv), runs one step per line and prints the outputs. Made by CadCraft. */`, '#include <stdio.h>', '#include <stdlib.h>', '#include <string.h>', '#include <math.h>', `#include "${n}.h"`, ''];
  if (kind === 'chart') {
    const evs = gen.eventNames || [];
    L.push(`static ${n}_event_t event_of(const char *s)`, '{', `    ${n}_event_t e = ${gen.N}_EV_NONE;`, ...evs.map((e) => `    if (strcmp(s, "${e}") == 0) {\n        e = ${gen.N}_EV_${e.toUpperCase()};\n    }`), '    return e;', '}', ''); // i18n-ignore: generated C source: text written into a file a C compiler reads
    L.push('int main(int argc, char **argv)', '{', `    ${n}_t c;`, `    ${n}_in_t in;`, '    char line[512];', '    FILE *f = fopen((argc > 1) ? argv[1] : "inputs.csv", "r");', '    if (f == NULL) {', '        (void)fputs("cannot open the inputs file\\n", stderr);', '        return 2;', '    }', '    (void)memset(&in, 0, sizeof in);', `    ${n}_init(&c);`); // i18n-ignore: generated C source: text written into a file a C compiler reads
    const dump = () => { const fmt = ['%d', ...gen.dataTypes.map((t) => (t === 'real' ? '%.17g' : '%d'))].join(','); const args = ['(int)c.state', ...gen.data.map((d, i) => (gen.dataTypes[i] === 'real' ? `c.${d}` : `(int)c.${d}`))]; return `    (void)printf("${fmt}\\n", ${args.join(', ')});`; }; // i18n-ignore: generated C source: text written into a file a C compiler reads
    L.push(dump(), '    while (fgets(line, (int)sizeof line, f) != NULL) {', '        char *tok = strtok(line, ",\\r\\n");', '        char *rest;', `        ${n}_event_t ev = ${gen.N}_EV_NONE;`, '        if (tok != NULL) {', '            ev = event_of(tok);');
    gen.inputs.forEach((nm, i) => { const t = gen.inputTypes[i]; L.push('            rest = strtok(NULL, ",\\r\\n");', '            if (rest != NULL) {', t === 'real' ? `                in.${nm} = strtod(rest, NULL);` : t === 'bool' ? `                in.${nm} = (strtol(rest, NULL, 10) != 0);` : `                in.${nm} = (int32_t)strtol(rest, NULL, 10);`, '            }'); });
    L.push('        }', `        ${n}_step(&c, ev, &in);`, dump(), '    }', '    (void)fclose(f);', '    return 0;', '}', '');
    return L.join('\n');
  }
  const fixed = kind === 'fixed';
  const ins = fixed ? gen.inports.map((x) => ({ name: x.name })) : gen.inputs.map((x) => ({ name: x }));
  L.push('int main(int argc, char **argv)', '{', `    ${n}_state_t s;`, `    ${n}_in_t u;`, `    ${n}_out_t y;`, '    char line[512];', '    FILE *f = fopen((argc > 1) ? argv[1] : "inputs.csv", "r");', '    if (f == NULL) {', '        (void)fputs("cannot open the inputs file\\n", stderr);', '        return 2;', '    }', '    (void)memset(&u, 0, sizeof u);', `    ${n}_init(&s);`, '    while (fgets(line, (int)sizeof line, f) != NULL) {', '        char *tok = strtok(line, ",\\r\\n");'); // i18n-ignore: generated C source: text written into a file a C compiler reads
  ins.forEach((x, i) => { L.push('        if (tok != NULL) {', fixed ? `            u.${x.name} = (${'int' + gen.inports[i].W + '_t'})strtol(tok, NULL, 10);` : `            u.${x.name} = strtod(tok, NULL);`, '        }', '        tok = strtok(NULL, ",\\r\\n");'); });
  L.push(`        ${n}_step(&s, &u, &y);`, `        (void)printf("${gen.outputs.map(() => (fixed ? '%d' : '%.17g')).join(',')}\\n", ${gen.outputs.map((x) => (fixed ? '(int)y.' + x.name : 'y.' + x.name)).join(', ')});`, '    }', '    (void)fclose(f);', '    return 0;', '}', '');
  return L.join('\n');
}
export function silFiles(kind, gen) {
  if (!KINDS.includes(kind) || !gen || !gen.ok) throw new Error('target_no_code');
  const n = gen.name;
  const files = { ...gen.files, 'sil_main.c': silMain(kind, gen) };
  files.Makefile = `# Software in the loop for ${n}: made by CadCraft. \`make run\` builds with your own C compiler and prints one line per step (and nothing else).\nCC ?= cc\nCFLAGS ?= -std=c99 -O2 -Wall -Wextra -ffp-contract=off\n\nsil: ${n}.c sil_main.c ${n}.h\n\t$(CC) $(CFLAGS) -o sil ${n}.c sil_main.c -lm\n\nrun: sil\n\t@./sil inputs.csv\n\n.PHONY: run\n`;
  return files;
}
export function silInputsCsv(kind, gen, steps) {
  if (kind === 'chart') return steps.map((st) => [st.event || '-', ...gen.inputs.map((nm) => (st.inputs && nm in st.inputs ? st.inputs[nm] : 0))].join(',')).join('\n') + '\n';
  return steps.map((row) => gen.inputs.map((nm) => (kind === 'fixed' ? Number(row[nm]) : row[nm] === undefined ? 0 : Number(row[nm])).toString()).join(',')).join('\n') + '\n';
}
export const silSteps = () => [{ tool: 'make', args: ['sil'], label: 'build' }, { tool: 'make', args: ['run'], label: 'run', stdout: 'out/sil.csv' }];
export function parseSilOutput(text) {
  return String(text).split(/\r?\n/).filter((l) => l.trim()).map((l) => l.split(',').map(Number));
}
export function compareSil(rows, expected, { tol = 1e-9 } = {}) {
  const problems = []; let worst = { err: -1 };
  if (rows.length !== expected.length) problems.push({ code: 'target.count', got: rows.length, want: expected.length });
  const n = Math.min(rows.length, expected.length);
  for (let k = 0; k < n; k++) {
    if (rows[k].length !== expected[k].length) { problems.push({ code: 'target.columns', step: k }); break; }
    for (let c = 0; c < rows[k].length; c++) {
      const a = rows[k][c], b = expected[k][c]; const err = Number.isFinite(a) && Number.isFinite(b) ? Math.abs(a - b) / Math.max(1, Math.abs(b)) : (a === b ? 0 : Infinity);
      if (err > worst.err) worst = { err, step: k, column: c, got: a, want: b };
    }
  }
  const ok = problems.length === 0 && worst.err <= tol;
  return { ok, count: n, worst: worst.err < 0 ? null : worst, problems };
}
export function mcuSkeleton(kind, gen, { hz = 0 } = {}) {
  if (!gen || !gen.ok) throw new Error('target_no_code');
  const n = gen.name, rate = hz > 0 ? hz : gen.Ts ? Math.round(1 / gen.Ts) : 1000;
  const stepCall = kind === 'chart' ? `${n}_step(&model, ${gen.N}_EV_NONE, &in);` : `${n}_step(&state, &in, &out);`;
  const decl = kind === 'chart' ? [`static ${n}_t model;`, `static ${n}_in_t in;`] : [`static ${n}_state_t state;`, `static ${n}_in_t in;`, `static ${n}_out_t out;`];
  const init = kind === 'chart' ? `${n}_init(&model);` : `${n}_init(&state);`;
  const main = `/* main_target.c: a SKELETON for running ${n} on a microcontroller, made by CadCraft. It is not built for any chip and uses no vendor library:
 * fill in the three marked places from your own board's support package. The model is called once per tick, ${rate} times a second. */
#include <stdint.h>
#include "${n}.h"

${decl.join('\n')}
static volatile uint32_t ticks = 0U;

/* 1. Call this from a timer interrupt that fires ${rate} times a second. */
void timer_tick_handler(void)
{
    ticks = ticks + 1U;
}

/* 2. Read your sensors into \`in\` here. */
static void read_inputs(void)
{
    /* TODO: in.<name> = value from an ADC, a bus or a register */
}

/* 3. Send the results to your outputs here. */
static void write_outputs(void)
{
    /* TODO: a DAC, a PWM duty, a bus message ... */
}

int main(void)
{
    uint32_t done = 0U;
    ${init}
    /* TODO: set up the clock, the timer interrupt and the inputs and outputs of your board */
    for (;;) {
        if (ticks != done) {
            done = ticks;
            read_inputs();
            ${stepCall}
            write_outputs();
        }
    }
}
`;
  return { files: { 'main_target.c': main }, notes: ['blockdiagram.target.mcu.note'], rate };
}
