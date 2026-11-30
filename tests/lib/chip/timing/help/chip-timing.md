---
title: Chip design: timing analysis and closing timing
summary: Check setup and hold on a gate-level netlist with a Liberty library and SDC constraints, see the worst paths, and let the add-on swap cells for stronger drives to close timing.
section: tasks
order: 78
keywords: timing, sta, static timing analysis, setup, hold, slack, wns, tns, liberty, sdc, spef, clock, closure, critical path, netlist, fmax
---

## Where it is

Switch the add-on on in Settings › Add-ons (Chip design), then open the **Chip design** section of the right panel and choose the **Timing** tab.

## What you need in the project

A gate-level Verilog netlist (cells of your library connected by name), a Liberty library (`.lib`) with the cells' timing tables, and an SDC file with at least a clock (`create_clock`) and input and output delays. A SPEF file with the wire parasitics is optional (the Draw tab writes one for a drawn cell; the Layout tab reads others). Choose the files and the top module, then **Check timing**.

## What it works out

For every register input and every output with a delay, the latest arrival (for setup) and the earliest (for hold), rise and fall kept apart, with the signal's slew carried along the path and looked up in the library's tables at each cell's real load (the pin capacitances on the net plus the wire capacitance from the SPEF file). If a SPEF file is given, each wire also adds its Elmore delay. Setup is checked against the next edge of the capture clock after the launch edge and hold against the edge one period earlier; falling-edge registers, clock uncertainty, clock latency, false paths and multicycle paths are read from the SDC.

The result shows **worst setup slack** (WNS), **total negative slack** (TNS), the same for hold, the highest clock rate the worst path allows, and the worst paths cell by cell. Negative slack rows also go to the Problems list. The report is written into the project as `<top>.timing.txt`.

## Closing timing

**Close timing** takes the worst failing setup path, tries each cell on it against the stronger drives of the same function in the library (same footprint, or the same name apart from the drive number), checks the whole design again for each, and keeps the swap that helps most for its added area. It repeats until the slack is met or nothing helps (at most 60 swaps). It writes `<top>.fixed.v` beside your netlist with the cell names changed; your netlist is not touched. It does not add buffers, split nets or move anything. On a design of many thousands of cells each step costs a full analysis, so for those use it on a block.

## Limits

One corner at a time (run it once per library). No crosstalk, no on-chip variation or derating, no latches with time borrowing, no clock gating checks, no minimum pulse width; generated clocks and max-delay constraints are listed as not used. A loop of gates with no register in it is reported and its timing is not a real answer. An aid for working towards a sign-off tool's numbers, not a replacement for it; nothing here was compared with a commercial timer.
