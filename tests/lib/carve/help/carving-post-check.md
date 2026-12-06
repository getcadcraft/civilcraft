---
title: The post-processor and the program check
summary: Change the text the G-code has around the cuts to suit your machine, and what the check of the program looks for.
section: tasks
order: 4
keywords: bit change, touch plate, park, pause, probe, z zero, post-processor, post processor, g-code, grbl, linuxcnc, mach3, fanuc, header, footer, tool change, spindle, check, simulation
---

## The post-processor

A post-processor is the text a machine needs around the cuts: the start of the program, what to do for a tool change, how to start and stop the spindle, and the end. Under {{ui:Post-processor}} choose a dialect: GRBL (hobby routers and lasers), LinuxCNC, Mach3 or Fanuc style. These are generic: check them against your machine's manual.

Open {{ui:Edit the post-processor}} to change the lines. {rpm} {tool} {name} {safe} {feed} {unit} are filled in. Your changes are kept for that dialect, and {{ui:Back to the built-in}} drops them. You can also number the blocks (N10, N20 …).

GRBL has no tool change command, so the program stops with a pause that names the tool; resume once you have changed it.

## Bit changes

A job with two bits (a clearing bit and then a V-bit) can stop at the change. Under {{ui:Bit change}} tick what you want:

- {{ui:Park at a place}} lifts the bit and moves to the X and Y you give (where the collet is easy to reach).
- {{ui:Pause with the spindle off}} stops the program after the spindle is off, with a line that names the next bit. GRBL already stops there; LinuxCNC, Mach3 and Fanuc style stop at their own tool-change line (T M6), which stays in the program.
- {{ui:Touch plate: set Z again}} writes the dialect's touch-plate lines after the bit is changed: the bit goes down slowly (the {{ui:Probe feed}}, at most the {{ui:Probe distance}}) until it touches the plate, Z zero is set to the {{ui:Plate thickness}}, the bit lifts, and the program stops a second time. The lift before the change is the safe height plus the plate, so the plate fits under the bit. The probe moves are written between G91 and G90, so the program is back in absolute moves after them.
- {{ui:Not before the first bit}} is on by default: nothing is written before the first operation. Untick it to write the block there too.

With all three ticks off the program is the same as before. A job with one bit says "this job has one bit: nothing to change".

At each pause: change the bit, put the touch plate under it and clip its lead on, press resume; the machine probes; when it stops again take the plate away and press resume. On Mach3 the touch plate sets Z with G92, which is an offset: the program clears it with G92.1 at its end (only when the touch plate is on), but if you stop the job early clear it yourself. Fanuc style has no touch-plate lines of ours: the tick is off until you type your own under {{ui:Edit the post-processor}}, in the box {{ui:Touch plate after a bit change}} ({dist} {pfeed} {plate} {safe} {name} are filled in; the units follow the program units).

The check understands these lines: a probe is not a cut, and it warns when a probe has no line after it that sets Z zero, or when a pause comes with the spindle on.

Untested: a real machine, a real touch plate and each controller. Run the first time with the bit in the air and a hand on the stop.

## The check

Every program is read back and checked for what would crash or waste a job: a cut before any feed rate, a cut below the top with the spindle off, a fast move across the work below its top, a move outside the table (give the table size), a cut deeper than the material, no millimeters or inches declared, and no program end. To check a program from somewhere else, choose {{ui:Check a G-code file}} and pick the file (.gcode, .nc, .ngc, .tap, .txt): its problems are listed the same way. An AI assistant can run the same check on any program through the add-on's engine.

If the job is larger than the table, the check says so; tick {{ui:Tiles}} to cut it into pieces that fit (see [Tiles](topic:carving-tiles)).

## What it does not know

The check does not know your machine's limits, your clamps or your bit's real length. It is a second pair of eyes, not a guarantee.
