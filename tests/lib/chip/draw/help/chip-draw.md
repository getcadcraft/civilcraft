---
title: Chip design: draw a custom layout
summary: Draw and edit shapes, cells and arrays on a layout, make transistors, resistors and capacitors from a technology file, see width, spacing and enclosure checks as you draw, and write a SPICE netlist of the devices.
section: tasks
order: 70
keywords: chip, layout, draw, custom layout, analog, transistor, resistor, capacitor, device generator, technology file, tech, width, spacing, enclosure, design rule, spice, netlist, gds, gdsii, oasis, cell, array, undo, sky130
---

## Where it is

Switch the add-on on in Settings › Add-ons (Chip design), then open the **Chip design** section of the right panel and choose the **Draw** tab.

## Draw and edit

Pick a layer from the layer buttons, then a tool: **Select**, **Rectangle**, **Polygon**, **Path**, **Label** or **Place**. Everything snaps to the technology's grid. Click twice for a rectangle; click points for a polygon or a path and press Enter or double-click to finish. With Select, drag a shape to move it, drag an edge or a corner of the one selected shape to stretch it, press Delete to remove. Every change is one step of **Undo** and **Redo** (Ctrl+Z, Ctrl+Y); moving by dragging is one step.

A layout is made of **cells**. Add a cell with the name box and the plus button, switch between cells with the Cell list. **Place** puts another cell into the one you are drawing, turned by 0, 90, 180 or 270 degrees, optionally flipped, and as an **array** of columns and rows at a pitch you type.

Save keeps the drawing in the project as `<name>.cclay.json`. **GDSII** and **OASIS** write the layout with the add-on's own writers, with a layer map file beside it. A GDSII or OASIS file in the project can be opened from the file list; it opens as shapes and cells, but its devices are not recognised.

## The technology file

The technology file lists layers (with their GDS numbers), the width, spacing, enclosure, extension and area rules that are checked, which layers conduct and which cuts join them, and the device generators. It is a plain JSON file of our own format: write your own and put it in the project as `<name>.tech.json`; it then shows in the technology list.

One is built in, written for the open 130 nm process kit from the kit's public rule documents (the periphery rules, layers, parasitic tables and device details pages, read 2026-11-24; the sources are listed in the Technology section). No kit file is part of CadCraft. It holds a part of the rules only, and what it leaves out is listed in the same section: **rules not in the file are not checked**.

## Checks while you draw

After every change the cell is checked against the width, spacing, enclosure, extension, exact-size and area rules of the technology file, and the violations are listed with the rule, what was found and what is needed. Click one to zoom to it; each is also a row in Problems. This is our own method on rectangles; a shape with an edge at an angle is not checked (the list says how many), and spacing corner to corner between two different layers is not checked. It is an aid while you draw, not a sign-off: the foundry's own rule deck, run in its own checker, decides what can be made.

## Devices

The generators make a transistor (width, length, fingers), a resistor (width, length) and a capacitor (two metal plates) as a cell from the technology file's rules, and place it into the cell you are drawing. The capacitor is two plain metal plates with the published parallel-plate value; the kit's own capacitor device is not drawn.

## Netlist

**Write the netlist** writes the generated devices of the cell and the nets that join their terminals, as a plain SPICE netlist, to `<cell>.spice` in the project. Nets take their names from labels you draw on them. A transistor's body is a net name in the device data, not a drawn contact. Devices drawn by hand are not recognised, no parasitic resistance or capacitance is written, and this is not a layout-versus-schematic check.

## Parasitics

The **Parasitics** section finds the resistance of the wires and the capacitance between nets of the cell you are drawing, from the tables in the technology file (sheet resistance of each layer, the resistance of one contact or via, plate capacitance between layers, fringe capacitance along edges, read from the open kit's public extraction page).

Each wire piece becomes a strip with a node wherever something attaches to it (a device terminal, a contact, another piece); the strip's resistance is the sheet resistance times its length over its width, and a contact or via is the table's value for one cut, so several in parallel share the current. Capacitance is counted between two different nets only: the area where two layers overlap times the plate value, plus the length of an edge that lies over or under a piece of another layer times the fringe value. You can type a capacitance per area to ground for every layer; without it there is none, because the tables read have no substrate value.

**Extract resistance and capacitance** lists each net with its total capacitance and the resistance from its first terminal to the others, and writes three files into the project: `<cell>.rc.spice` (the resistors and capacitors), `<cell>.post.spice` (the device netlist with each terminal on its own wire node, so it can be simulated) and `<cell>.spef` (the same data in SPEF, which the Timing tab and the Layout tab read).

What it does not do: capacitance to the substrate, coupling between neighbours on one layer, sheet resistance that changes with width, diffusion and well resistance, anything inside a device. It is an aid, not a sign-off extraction; the kit's own extraction decides.

## RF devices

The **RF devices** section draws two devices and works out a circuit model for each.

The **spiral inductor** is a square spiral on the top metal with an underpass on the metal below and a via at each end of the underpass. You give the number of turns, the outer size, the track width and the gap; it refuses sizes the technology file's rules do not allow and tells you why. The inductance is the sum of the self inductance of every straight bar and the mutual inductance of every pair of parallel bars (a minus sign where the currents run opposite ways), the method of Greenhouse; the numbers are checked in the tests against the closed form for two parallel bars worked out numerically and against the modified Wheeler expression (within 12 % for ordinary tracks; a very wide track, a fifth of the outline, differs by up to about a fifth). The series resistance and the crossing capacitance come from the technology file's tables. The **Q** and the self-resonance shown are **metal only**: there is no substrate loss in the model, so they are upper limits. The thickness of the metal is our estimate and is marked as not checked in the technology file.

The **plate capacitor** is the two-plate capacitor of the Devices section with a model: the plate capacitance, the series resistance of the two plates (one third of the end-to-end resistance, as for a distributed plate) and the Q at a frequency. It is not the process's own capacitor device.

**Work out the model** shows the numbers and a SPICE sub-circuit. **Place in the drawing** adds the cell to the drawing and writes the sub-circuit into the project as `<cell>.model.spice`.
