---
title: Grid study: the studies
summary: What each section of the Grid study tab works out, what it needs from the tables, and where its limits are.
section: reference
order: 2
keywords: load flow, reactive limit, short circuit, voltage factor, peak current, heating current, earth fault, zero sequence, stability, critical clearing time, protection, grading margin, fuse curve, cable damage, solar, battery, self-sufficiency, weather file, SCL, schema, connectivity node
---

## Load flow

Newton-Raphson in polar form. A generator that reaches **Qmin** or **Qmax** stops holding its voltage and the flow is solved again; the result says which. Voltages outside 0.95 to 1.05 pu and branches over their **Rating** are reported and go to Problems.

## Short circuit

The fault current is worked out the IEC 60909 way: a voltage source c·Un/√3 at the fault, the transformer and generator correction factors, and every voltage level referred to the fault through the rated transformer ratios. Loads and line charging are left out. Pick **Largest** or **Smallest** current and the fault types.

- The table gives the initial current I"k, the peak ip, the breaking and heating currents and the short-circuit power.
- An earth fault needs a path: give lines **R0** and **X0**, a transformer its **Vector** group, and a machine or feeder a **Z0/Z1** ratio. Where there is no path the table says "No earth path".
- Breaking, steady and heating currents are worked out as for a fault far from generators. Near a generator they are lower, and that is not modeled.
- A network with no voltages in kV gives currents in per unit.

## Stability

Pick the bus where a three-phase fault happens, when it starts and how long it lasts, and whether clearing it opens a branch. Each machine is a fixed voltage behind **x'd** with inertia **H**; a network feeder is an infinite bus. The chart shows every rotor angle against time. **Find the critical clearing time** searches for the longest fault the machines survive. It answers the first swing only: no voltage regulator, governor or damper windings.

## Protection curves

List the devices from the load towards the source: relays with an IEC or IEEE inverse curve, fuses or breakers as their maker's curve typed as points, and cables with their k and cross-section. **Draw curves and check grading** draws them on logarithmic axes and checks, at the fault currents you list, that each device operates before the one behind it with the margin you set. No maker's data is built in. In CadCraft, **Draw the chart** puts the chart into the drawing.

## Solar and battery plant

One year, hour by hour: the array's yield against a load, with a battery that stores the surplus. Open a weather file (.epw) to use real light; without one the year is only a clear-sky shape scaled to the yearly yield you type, and the result says so. **Fill the sizing table** tries the array and battery sizes you list and picks the smallest (or, with your own costs, the cheapest) that covers the share of the load you ask for. It is energy bookkeeping: no ageing, tariffs or grid charging.

## IEC 61850 file

**Open an SCL file** reads a station file, sums up its substations, IEDs, networks and data type templates, and checks it against the structure of the IEC 61850-6 schema, edition 2007B4: elements and attributes, order and counts, fixed value lists, unique names, and references that must resolve. **Save the network as SCL** writes the tables as a system specification with one bay per bus; our own numbers ride in Private elements so the file reads back complete. **Use its substation as the network** takes the topology of a file from another tool; such a file carries no impedances, so you type them in. A file with no finding is not proved valid: name shapes, number formats and the data model of IEC 61850-7 are not checked.
