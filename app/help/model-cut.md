---
title: Cut a section through the model
summary: Draw a line by two or more points anywhere, with no alignment, and get a section through the ground, the design and everything the line cuts - terrain template layers, pipes, structures, feature lines, pad edges, parcels and building masses.
section: tasks
order: 48
keywords: section, free section, model cut, 3d cut, two point section, section without alignment, pad section, pond section, site section, topsoil, terrain template, pipe in section, structure in section, crossing, plan set
---

A cross section belongs to an alignment. For a pad, a pond or any other site feature, cut a **free section** instead: a line drawn anywhere.

## Cut one

1. Under {{ui:Surface}} › {{ui:More}}, choose {{ui:Free section}} (or type {{cmd:FREESECTION}}).
2. Click the two ends of the section line. Click more points if the line should bend.
3. Press {{key:Enter}}.

A dialog draws the section, looking from the first point to the last.

## What the section shows

- The **existing ground** (solid) and the **proposed surface** (dashed blue) with the cut and fill between them shaded, and their areas.
- **Terrain template layers** (topsoil and the like) as filled bands at their true thickness, where the line crosses the template's shape.
- **Pipes** cut by the line, as a ring at the pipe's size with its invert where the line crosses it. With vertical exaggeration a round pipe is drawn tall.
- **Structures** the line passes through, from sump to rim.
- **Feature lines** and **alignments** that cross, as a mark at their elevation there (an alignment needs a design profile to have one).
- **Pad edges** and **daylight lines**.
- **Parcel lines**, as a dash-dot tick on the ground.
- **Building masses**, as a box from the ground to the roof.

Everything is numbered along the line. The table under the drawing gives each number's kind, name, distance along the line, elevation and detail (a pipe's size and crown, a structure's sump and depth, an alignment's station). Untick {{ui:Show what the line cuts through}} for the plain section of the two ground lines.

{{ui:Save as SVG}} gives the drawing for a plan sheet; {{ui:Save as CSV}} gives the ground and design elevations, then the layers and the numbered elements. {{ui:Save this line}} keeps the line with the project; open it again from {{ui:Surface}} › {{ui:More}} › {{ui:Saved section lines…}}.

## Terrain templates in sections and in 3D

A terrain template placed on a pad, a parcel or the whole terrain ([Terrain templates](topic:corridor-templates#terrain-templates)) is drawn:

- in an alignment's **cross sections**, as a filled band wherever a sample line crosses the template's shape (and on the section sheets, as lines);
- in a **free section**, as above;
- in the **3D view**, as a tinted area lying on its surface with a band round its edge at the layers' true thickness. A layer that goes into the ground (topsoil to strip) is under the surface, so its part of the band is hidden by the terrain. Turn it off with {{ui:Terrain templates}} under **Show** in the 3D view.

The layers are drawn, not graded: they do not change the proposed surface or the cut and fill.

## Things to know

- Corridor template components (pavement courses) are shown in the alignment's cross sections, not in a free section.
- Detention ponds are sized from a storage table and have no outline of their own; cut a pond you graded as a pad or with feature lines.
- A pipe with no inverts set is listed in the table but not drawn.
