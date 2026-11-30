---
title: Grid study: getting started
summary: Describe an electrical network as tables, see it as a single-line drawing, and run a load flow, short-circuit currents, a stability check, protection grading, a solar and battery plant, and checks on IEC 61850 files. A study aid, not an approval.
section: start
order: 1
keywords: grid, network, single-line, load flow, power flow, Newton-Raphson, short circuit, IEC 60909, stability, swing equation, protection, time-current curve, relay, grading, solar, battery, plant, yield, IEC 61850, SCL, SCD, substation, add-on
---

## What you'll do

1. Switch the add-on on in {{ui:Settings}} › {{ui:Add-ons}}, then open the **Grid study** tab.
2. Under **Network**, press **Load example** to start from the IEEE 14-bus test case or from a small feeder, transformer and cable network. Or type your own buses, lines, transformers, machines and feeders into the three tables, or open a file.
3. Open **Single-line drawing** to see the network. In CadCraft, **Draw the single-line** puts it into your drawing on GRID- layers.
4. Open **Load flow** and press **Run load flow**. Read the voltage and angle at every bus and the power in every branch.
5. Open the other sections for short circuit, stability, protection curves, a solar and battery plant, and IEC 61850 files.

## The network tables

- **Buses**: an id, a voltage in kV (leave 0 for a network given only in per unit), the type (one swing bus, voltage-controlled buses, load buses), the voltage set point, and the load in MW and MVAr.
- **Lines and transformers**: the two buses and the impedance. A line is in per unit on the base power or in ohms. A transformer is in per unit or by its nameplate: rated MVA, uk % and ur %. The first bus of a transformer is its high-voltage side.
- **Machines and network feeders**: the power a machine generates, its reactive limits, and the figures the other studies need: rated power, x"d for short circuit, x'd and H for stability. A network feeder takes its short-circuit power.

Hover over a column heading to read what the column means.

## Files

- **Save network** writes a `.gridstudy.json` file with the tables and the protection devices. **Open a file** reads it back.
- **Open a file** also reads a load flow case in the IEEE Common Data Format (the format the public test case archive uses), and an IEC 61850 SCL file.
- **Save results (CSV)** and **Calculation page (.md)** are under Load flow once it has run. In SuperCad Studio the calculation page goes into the project's report binder while the tab is open.

## What it is not

Every result is an aid for an engineer to check. It is not a protection setting, a grid connection study or a certificate. The short-circuit formulas and factors were read in public sources that quote IEC 60909-0, not in the standard itself, and the panel says so beside the results.
