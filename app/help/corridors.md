---
title: Corridors as objects, and alignments from another file
summary: See every corridor under the alignment it follows, name it, give it its own stations, add several to one alignment, link it to another alignment, and reference an alignment from another project file so different people can model different stretches.
section: tasks
order: 68
keywords: corridors panel, corridor object, several corridors, one alignment, station range, rename corridor, reference alignment, another project file, reload alignment, read-only alignment, split a long road, team modelling, project browser, team modeling
---

A **corridor** is a road, ditch or other cross-section model that follows an alignment between two stations. In the Corridors panel every corridor is an object of its own, listed under its alignment, with its own name, switch, start and end station, templates and place in Merge and clip.

## The two ways to build a corridor

Each corridor has two blocks of settings, named for how it is built:

- **Corridor - offset feature assemblies** builds the road from the alignment itself: a lane, a shoulder and side slopes at set offsets on each side, each one an offset feature line along the alignment (its **Assembly parts** can be different on each side).
- **Corridor - by templates** builds the road from reusable templates that you choose for each station range, left and right apart.

Turn on one of them for a corridor; the templates replace the assembly while they are on. **Corridor - offset feature assemblies** is a fold: it starts closed and opens with the arrow at its right end (right while closed, down while open). In the templates block, {{ui:Add}} shows the list of templates and a click on one adds it to that side; nothing is chosen for you before that.

## No end condition
By default each side ends in a side slope that runs out to the ground (the corridor's cut and fill slopes, or the **End condition** template of a side). Choose **no end condition** where the road must stop at its outer edge: at intersections, ramp gores, retaining walls, and where it matches existing work.

- **Offset feature assemblies:** tick {{ui:No end condition on the left}} or {{ui:No end condition on the right}}. The side builds no side slope; the surface ends at the outer edge of the shoulder or last part.
- **By templates:** in a side's **End condition** list choose {{ui:None: stop at the outer edge}}. Each side of each region has its own, so it can change by station.

The earthwork follows: the road's pavement is cut or filled to the ground, and the edge is left as it is. Both choices are one undo step and are saved with the project.

## Open the panel
Choose **Surface > More > Corridors...** (on a ribbon: the {{ui:Corridors}} tab, {{ui:Corridors}} group; or type CORRIDORS). Run it first, then pick: with an alignment selected the panel opens on it at once; with none selected the prompt asks you to click an alignment on the plan (Esc cancels). The panel opens on that alignment with all its corridor settings (lane, shoulder, slopes, section step, assembly, joins, templates by station, merge order and clip, targets, superelevation, and more corridors). The other alignments stay listed; their **Corridor settings** button moves the settings to them. An alignment's Properties keeps one line (how many corridors) and an **Open Corridors** button. The Project browser lists the same corridors under their alignment; right-click one for its actions.

## What you can do
- **Add a corridor** on an alignment. It starts where the last corridor ends and runs to the end of the alignment, with the same lane, shoulder and slope settings as the first one.
- **Rename** a corridor in its name box. Leave it empty to go back to the alignment's name.
- **Change its stations** in the From station and To station boxes. Type a station as `10+00` or as a plain number (`1000`): both mean the same, and the box writes it back as `10+00.00`. The end must be after the start. Empty boxes mean the start and end of the alignment. Every station box in the panel (the From and To of a corridor, the start of a template region, the named values and the super elevation table) has a {{ui:Pick}} button: press it, then click a place on the alignment in the plan, and the station of that place fills the box. A click past an end of the alignment takes the end station and says so. One pick is one undo step.
- **A corridor rebuilds by itself.** When you change a station, a slope or a template, the corridor, its volumes and its sections are built again at once. {{ui:Rebuild}} (under the corridor list of an alignment) builds them again from the model on demand; it changes nothing in the file and is not an undo step.
- **Switch it on or off.** A corridor that is off is not in the proposed surface.
- **Link it to another alignment** with the list on its row. Its stations stay as they are, so check them.
- **Remove** a corridor. The alignment stays, and the corridor's order and clip settings in Merge and clip go with it.
- **Order and clip** opens Merge and clip, where each corridor has its own place.

Every change is one undo step and is saved with the project. Older projects open as before: each alignment's corridor shows as one corridor named after the alignment.

## Model a long alignment in several files
An alignment may be many miles long. Draw it once in one file, then in each other file choose **Reference an alignment from another file...** and pick that file. The alignment is copied into your project, marked **From another file**, and kept with the name of its file and the date it was read. Because the copy lives in your project, it opens even when the other file is not there.

- Its plan and profile are **read-only**: a change is put back, and a message says so. Change it in its own file.
- The **corridors on it are yours**: add a corridor for your stretch of stations, with your own templates, and it grades into your project.
- After the source file changes, press **Reload from the file...** on the alignment and pick that file again. Your corridors stay. Reload is one undo step.
- Both files must use the same length unit. A new, empty file takes over the unit of the first file it references.

## Bring the ground and the corridors along (a file for cross sections)
Above the reference button two boxes say what else comes with the alignment, the first ticked and the second not, so the corridors on a referenced alignment stay yours unless you ask for the source's:

- **Also bring the source file's ground.** The source's existing ground and its extra surfaces are kept in your file as read-only surfaces marked with the file they came from. While your file has no survey points or surface of its own, grading and cross sections cut this ground. A file with ground of its own uses that instead and only shows the brought surface as an extra surface.
- **Also bring the corridors on that alignment.** They sit on the copy, read-only like its plan and profile, together with the templates they name. Targets and clip boundaries in the source that point at other objects there (feature lines, other alignments, pads) are not brought; the panel counts them.

So a new, empty file needs nothing opened or rebuilt by hand: reference the alignment with both boxes ticked, then use **Sample lines** and the section view. The cut and fill areas at each station equal those of the source file. Sample lines and section views are your file's own.

Each referenced alignment shows **What is referenced**: the alignment, the ground and the corridors, and the file each came from.

- **When the source file changes:** save it, press **Reload from the file...** and pick it again. The alignment, ground and corridors are replaced by the source's in one undo step, and the sample lines and section views follow.
- **When the source cannot be found or read, or no longer holds the alignment:** the panel says so in words and nothing changes. The last copy of the alignment, its ground and its corridors stay as they were. The file is picked each time, so moving or renaming it breaks nothing.
- **Save and reopen** keep all of it. A file that references another is saved as a newer file version, so an older build refuses to open it instead of quietly dropping the references.
- **Apply:** a change to a corridor's stations, widths or templates waits until you press {{ui:Apply}}, then the corridor is rebuilt once in one undo step. What is waiting is saved in the file. See [Pads and corridors wait for Apply too](topic:build-surface).
