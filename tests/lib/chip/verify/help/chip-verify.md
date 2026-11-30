---
title: Chip design: prove, test and synthesize
summary: Prove SystemVerilog assertions by bounded model checking and induction with our own solver, run constrained-random tests with coverage, compare two modules, and turn a small C function into Verilog.
section: tasks
order: 77
keywords: formal, proof, assertion, sva, assert property, cover, assume, bmc, induction, sat, counter-example, coverage, constrained random, systemverilog, verification, hls, high-level synthesis, c to verilog, equivalence
---

## Where it is

Switch the add-on on in Settings › Add-ons (Chip design), then open the **Chip design** section of the right panel and choose the **Verify** tab. Choose a SystemVerilog or Verilog file of the project and the top module, then **Read the design**.

## What it reads

Modules with parameters and ANSI ports; packages and `import`; `logic`, `bit`, `reg`, `wire`, `int`, signed and packed arrays; `typedef` of enums, packed structs and vectors; unpacked arrays with constant size; `assign`, `always_ff`, `always_comb`, `always @(posedge clk)`, `if`, `case`, `casez`, `for` and `while` with constant bounds; functions; `generate` loops, `if` and `case`; instances with named, ordered and `.*` connections; `inside`, casts, replication, indexed part selects, `$clog2`, `$bits`, `$countones`, `$onehot`. Assertions: `assert`, `assume` and `cover` on `property` with `disable iff`, `|->`, `|=>`, `##n`, `##[m:n]`, `[*n]`, `$past`, `$rose`, `$fell`, `$stable`, `$changed`, and `assert (cond)` inside always blocks. What it does not read (interfaces, classes, unions, dynamic arrays, floating point, liveness operators such as `s_eventually`, delays) is listed as a note and skipped, never silently changed.

It treats the design as one clock, two-state: every clocked block is one tick whatever its clock is called (a second clock name is reported), an asynchronous reset acts at the tick, x and z read as 0. Registers start at their initial value, or 0. Divide by zero gives all ones. Combinational loops, registers driven twice and latches are reported.

## Formal checks

**Prove the assertions** checks every assert for every possible input over the depth you set, one clock cycle at a time with a SAT solver of our own. If nothing fails it tries to prove the property for all time by induction (up to the longest induction you set); a property that holds only because of states the design cannot reach may then stay "no failure in n cycles". A failure comes with the shortest trace: **Show the trace** writes a VCD file into the project and opens it in the Waves tab. Cover lines are searched for the shortest trace that reaches them. `assume` lines hold in every cycle. A `disable iff` silences a failure when it held in any cycle the property looks at.

**Compare the two modules** checks that two modules with the same inputs give the same outputs for every input over several cycles from their start values.

## Random tests and coverage

**Run the random test** drives the inputs with random values that satisfy the constraints you type, one SystemVerilog expression per line over the input names (`a + b < 100`, `sel inside {[1:3], 7}`). Values are found with the solver, so every draw is legal and constraints nobody can meet are reported. The same seed gives the same run. Every assertion is checked each cycle; the report shows the first failure and its cycle, how many bins of each output were seen, how many bits of each output rose and fell, and which cover lines were reached.

## C to Verilog

Write or open a function in a small C subset (integer types, local scalars and arrays, `if`, `for` with constant bounds, calls of other functions in the file) and press **Make Verilog**. The loops are unrolled, both sides of every `if` are built, and the operations are put into clock cycles: the **cycle budget** (an adder is 1 unit; these units are not a process's) says how much logic chains in one cycle, and the limits on multipliers and dividers share them between cycles. The clocked form has `clk`, `rst`, `start`, the inputs, `done` and `result`; the other form is one combinational block. The Verilog is written into the project and checked against the C on a few random inputs right away. Pointers, structs, `switch`, `while` and loops whose bounds depend on data are refused with the reason.

## What this was checked against

Our solver against brute force and known hard cases; the arithmetic against exact integer arithmetic; the elaborated designs against JavaScript models; counter-example lengths worked out by hand; the C interpreter against the real C compiler; the generated Verilog against the C in our simulator and in an independent Verilog simulator. Not checked: the vendors' tools, other formal tools' results, designs of many thousands of registers (the unrolling grows with the design and the depth).
