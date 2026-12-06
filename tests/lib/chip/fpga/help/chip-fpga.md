---
title: Chip design: FPGA projects
summary: Keep an FPGA project with its constraints, check clock-domain crossings and lint the Verilog, make a test bench and see its waves, write the run scripts for your own tools, and keep version state and a pipeline file.
section: tasks
order: 75
keywords: fpga, constraints, xdc, sdc, qsf, pcf, lpf, pins, clock, clock domain crossing, cdc, synchroniser, lint, test bench, waves, bitstream, build, nextpnr, yosys, git, pipeline, workflow, synchronizer
---

## Where it is

Switch the add-on on in Settings › Add-ons (Chip design), then open the **Chip design** section of the right panel and choose the **FPGA** tab.

## The project

Choose the flow, the top module (from the Verilog files in the project), and the device: family, part, package, speed grade. Add each clock with its port and period. The project is kept as `fpga-project.json`. The flows are two vendor-tool flows (a Tcl batch script, and a settings file) and two open flows (Yosys with nextpnr for iCE40 and for ECP5 parts). None of these programs is part of CadCraft.

## Constraints

**Read a constraint file** merges its pins and clocks into the project; **Write the file** writes them in the format you pick to `fpga/<top>.<format>`. The formats are exactly these five text formats, and in each only the lines named here are understood; every other line is kept as written:

- `.xdc`: `set_property` for PACKAGE_PIN, IOSTANDARD, PULLUP, PULLDOWN, DRIVE and SLEW (also with `-dict`), and `create_clock`.
- `.sdc`: `create_clock`.
- `.qsf`: `set_location_assignment PIN_<pin> -to <port>`, the IO_STANDARD, pull-up, current and slew assignments, and the FAMILY, DEVICE and TOP_LEVEL_ENTITY settings.
- `.pcf` (iCE40 open flow): `set_io` with `-pullup`, and `set_frequency`.
- `.lpf` (ECP5 open flow): `LOCATE COMP`, `IOBUF PORT` with IO_TYPE, PULLMODE, DRIVE and SLEWRATE, and `FREQUENCY`.

I/O standard names are each tool's own words; they are written as typed, never translated between formats. The pins are checked against the top module's ports: an unknown port, a pin given twice, a port without a pin, a clock on a port that is not there.

## Crossings and lint

**Run the checks** reads the Verilog the way the reader sees it. The crossing check finds the flops, their clock domains, and where a value computed in one domain is used in another. It recognizes a two-flop (or longer) synchronizer and a handshake (data loaded under a control signal that was itself synchronized) and lists everything else: no synchronizer, one flop, logic before the first flop, a bus through a plain synchronizer, separately synchronized signals that meet again. It cannot see that the data of a handshake is held still while it is loaded, and the row says so. Tell it which clocks belong to one domain (for example two outputs of one clock source) in the box above the results.

The lint lists latches, a case with no default, a sensitivity list that misses a signal, `=` in a clocked block and `<=` outside one, one signal assigned both ways or in several places, signals used and never driven or driven and never read, loops of assignments, width mismatches in plain assigns, and a signal used as both clock and data. VHDL is not checked this round. Both are our own methods and aids while you write, not sign-off checks; rows also go to Problems.

## Test bench and waves

**Make a test bench** writes `<top>_tb.v`: it drives each clock at its period, holds reset ports (names like rst, reset, rst_n) for a few cycles, leaves other inputs at 0 for you to drive, dumps every signal and stops after the cycles you set. Add your stimulus, then **Run in Studio**: the simulation runner starts Icarus Verilog or Verilator, whichever you installed, and the waves open in the Waves tab. In the browser, **Save the run package** and run it by hand.

## Build

The Build section shows the exact command lines for the flow: the vendor Tcl script, the settings file, or the Yosys, nextpnr and pack steps. **Run in Studio** starts them one after another and reads what came back: errors and warnings (to Problems, with file and line), timing slack or clock frequencies, resource use and whether a bitstream came back. **Save the build script** writes `fpga/build.sh` and the files it needs into the project. **Open a result** reads a result zip from a run you made elsewhere.

None of the four flows was run by us from this tab with its real tools (the open flow's first step, Yosys, was). The scripts are tested for what they contain, and the log readers against recorded Yosys logs and hand-written samples of the other tools' logs, so a real run may show messages they do not know yet.

## Version state and pipeline

CadCraft's own record keeps the SHA-256 of every design file at each build and says what changed since. That is not a version control system. For git, put the output of `git status --porcelain=v2 --branch` in the project as a text file (CadCraft does not run git) and pick it: branch, commit, ahead and behind, and the changed files. **Workflow file** and **Pipeline file** write a build pipeline that checks the sources out and runs `fpga/build.sh` on a runner of your own that already has the tools; **Ignore file** writes a `.gitignore` for the tools' output folders.
