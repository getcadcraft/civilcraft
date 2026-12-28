---
title: Feature lines
summary: Draw 3D lines you grade vertex by vertex, make stepped offsets of them, and use them as breaklines of the ground or as sloped pads in the design.
section: tasks
order: 65
keywords: feature lines commands, run then pick, ribbon, add to terrain, add to feature group, slope to surface, keep tied, tied slope, untie, daylight follows, longitudinal feature, quick drape, drape, update vertical, interval, QUICKDRAPE, UPDATEVERTICAL, quick feature template, QUICKTEMPLATE, point control, boundary from outside elements, OUTSIDEBOUNDARY, outline, team lines, FLTRIM, FLEXTEND, FLBREAK, FLJOIN, FLREVERSE, FLTERRAIN, FLGROUP, FLOFFSET, FLSLOPE, FLLONG, FLTEAM, construction element, construction line, control line, hidden line, ditch control line, right of way, widening, target, tangent curve, PI, point of intersection, broken back curve, non tangent, fillet, trim, extend, break, join, reverse, arc, curve, radius, 3d arc, helix, curved curb, grade overlay, elevation overlay, grade arrows, feature line, grade, slope, elevation, stepped offset, offset, breakline, curb, ditch, berm, sloped pad, daylight, grading, 3d polyline
---

A feature line is a line with an elevation at every vertex: a curb, a ditch flow line, the top of a berm, the edge of a sloped pad. You set its elevations by number or by grade, copy it sideways with a step up or down, and choose what the surfaces do with it.

## Draw one

1. Choose **Surface** › {{ui:More}} › {{ui:Feature line}}, or press {{key:L}}.
2. Click its vertices on the plan. A click on a survey point takes the point's place and elevation; anywhere else the vertex takes the existing ground's elevation there.
3. Press {{key:Enter}} to finish an open line, or click the first vertex again to close it.

The new line is selected and starts as a breakline of the existing ground, lying on the ground.

Lines can also be made for you where two surfaces cross: see [Volume between two surfaces](topic:volume-between-surfaces).

## Curves

A curve in a feature line is a **tangent curve**: an arc that leaves the line before it and meets the line after it without a kink. You place it by its **PI**, the corner where its two tangents meet, as in the Alignment tool. Its ends sit at their own elevations, its grade runs evenly along the arc, and its length is measured along the curve.

**While drawing**

1. With the Feature line tool on, a bar at the top left of the plan shows {{ui:Curve}}, {{ui:Radius}} and {{ui:Radius from a point}}.
2. Press {{key:C}} (or {{ui:Curve}}) to turn curves on. Type the radius in the bar and press {{key:Enter}}.
3. Click the vertices. Each one you click while curves are on is a PI: once the line goes on past it, it is rounded with a curve of that radius, tangent to the line on both sides. The plan shows the curve as it will be, and the PIs joined by a thin dashed line.
4. To take the radius from the drawing instead, place the vertex after the PI, press {{key:R}} (or {{ui:Radius from a point}}), and click a point the curve should pass through. You can snap to it.
5. Press {{key:C}} again to go back to straight tangents. The curves already placed stay, and the vertices you click next are plain corners. You can turn curves on and off as often as you like in one line.

If a curve does not fit (its tangent length is longer than the line beside it, or it would run into the next curve), the line is shown dashed in the warning color and {{key:Enter}} tells you which vertex. Use a smaller radius or move on further before the next vertex.

**Afterwards**, select the line. **Properties** has a table **Curves (by PI)** with a row for every corner and every curve:

- Type a **radius** to change a curve. The PI and both tangents stay where they are; the ends of the curve slide along the tangents, at the tangents' own grades.
- Type a radius at a plain corner to round it.
- Empty the box to take the curve out. The corner comes back at the PI.
- The crosshair moves the PI to a place you click. The target takes the radius from a point the curve must pass through.
- On the plan, drag a PI (the small triangle) and the curve follows, still tangent.

The table also gives each curve's deflection, tangent length and arc length. In the **Vertices** table a curve is listed by its **PI** (the vertex you drew, where the two tangents meet), with its PC and PT on the rows beside it for their elevations and grades. Type a **Radius** at any inner vertex to round it with a tangent curve, the vertex being the PI, exactly as in the alignment's curve properties; change the radius of an existing curve at its PI row; empty the box to take the curve out, back to the vertex. A radius that does not fit is refused with the same message as the table above. The first and last vertex have no radius box. One undo takes any of it back.

:::note
A curve that is **not** tangent (a broken-back curve) can still come in from a file, or from a line drawn before version 0.12, (the **Vertices** table no longer makes one: a radius there is always a tangent curve at the vertex). **Properties** then says how many joints are not tangent and rings them on the plan. {{ui:Make tangent}} puts a curve of the same radius at the PI where its two lines meet. Where an arc meets another arc at an angle there is no single answer, so that one is left for you.
:::

Spirals are not built: a feature line's curves are circular arcs.

The selected line shows each arc's radius next to its grade. **Length** is along the arcs in plan; **3D length** also counts the rise and fall. Stepped offsets keep the arcs: an arc on the outside of a bend grows, one on the inside shrinks, and an offset past an arc's center is refused.

The surfaces, the 3D view and DXF and DWG take each arc as short straight pieces that stay within 0.01 of the curve. LandXML keeps them as arcs (see **Arcs in other files** below).

## The feature line commands

The tools that work on a feature line are commands you run first and then point at a line, the way other civil design programs do it. They are in the **Feature lines** group on the {{ui:Site}} tab of the Civil ribbon (next to {{ui:Pad}}, {{ui:Feature line}} and {{ui:Feature groups}}; the large button is {{ui:Add to terrain}}, the rest are under the group's arrow), in **Surface** › {{ui:More}} in the toolbar, on the {{ui:Site}} tab in Drafting classic too, and typed in the command line:

| Command | Typed | Picks | Then |
|---|---|---|---|
| {{ui:Trim line}} | FLTRIM | one line | the line to trim against, then the part to take away |
| {{ui:Extend line}} | FLEXTEND | one line | the line to extend it to |
| {{ui:Break line}} | FLBREAK | one line | the place to break it |
| {{ui:Join lines}} | FLJOIN | one line | the line to join to it |
| {{ui:Reverse line}} | FLREVERSE | one line | nothing: it is turned round |
| {{ui:Add to terrain}} | FLTERRAIN, ADDTOTERRAIN | one or several lines | a small panel: a terrain to add them to, or a new terrain |
| {{ui:Add to feature group}} | FLGROUP, ADDTOGROUP | one or several lines | a small panel: a group, or a new group |
| {{ui:Stepped offset}} | FLOFFSET, STEPOFFSET | one or several lines, alignments or curve returns | a small panel: distance, rise or slope |
| {{ui:Slope to surface}} | FLSLOPE, SLOPETOSURFACE | one or several lines | a small panel: side, slope, surface; each line over its whole length when several are picked |
| {{ui:Longitudinal feature}} | FLLONG, LONGITUDINAL | one line, alignment or curve return | a small panel: an offset that changes along the line |
| {{ui:Quick drape element}} | QUICKDRAPE, DRAPE | one line, alignment or curve return | start station, end station, profile |
| {{ui:Quick feature template}} | QUICKTEMPLATE, QUICKFEATURETEMPLATE | the source element, a first point control element, a second one | right-click or {{key:Enter}} to finish with one control |
| {{ui:Boundary from outside elements}} | OUTSIDEBOUNDARY, BOUNDARYFROMELEMENTS | the elements around the outside | right-click or {{key:Enter}} to finish |
| {{ui:Update vertical}} | UPDATEVERTICAL, FLUPDATE | one or several made lines | nothing: their elevations are read again |
| {{ui:Team lines}} | FLTEAM, TEAMLINES | one line | a small panel: share, send, get the team's version, stop |

**Run it, then pick.** Start the command; the status line says what to click. If a feature line is already selected, it is used and nothing more is asked. For the commands that take several lines, click each line (it is ringed on the plan; click it again to take it out), then press {{key:Enter}}; {{key:Esc}} cancels. Each run is one step for {{key:Mod+Z}}, however many lines it took.

**In Properties** a selected line has one compact **Tools** row of buttons that start the same commands with that line already picked, and a line saying which terrains and feature groups it is in.

## Trim, extend, break and join

Run {{ui:Trim line}}, {{ui:Extend line}}, {{ui:Break line}}, {{ui:Join lines}} or {{ui:Reverse line}} (or select a line and use the **Tools** row):

| Button | What it does |
|---|---|
| {{ui:Trim line}} | Click the line to cut against, then the part of the selected line to take away. The line ends at the crossing, at its own elevation there. A part taken out of the middle leaves two lines. |
| {{ui:Extend line}} | Click the line to reach. The nearer end of the selected line is carried on until it meets that line: a straight end straight on, an arc round its own circle. The elevation carries on at the end's own grade. |
| {{ui:Break line}} | Click where to cut the line in two. A closed line is opened there instead. |
| {{ui:Join lines}} | Click the line to add to this one. The nearest ends are joined. If they do not meet, a straight segment bridges the gap, and the message says how wide the gap was and how far the elevations were apart. |
| {{ui:Reverse line}} | The line runs the other way: stations start from the other end and grades change sign. |

Lines and arcs are met exactly, not on the short pieces an arc is drawn with. Each of these is one step for {{key:Mod+Z}}. A piece cut off a line stays in the terrains its line was in (see [Terrains from feature lines](topic:terrains)).

## Set elevations and grades

**Properties** lists the vertices with their distance along the line, their **Elevation** and the **Grade to next** (in percent). Type either and press {{key:Enter}}:

- An elevation moves only that vertex.
- A grade sets the elevation at the far end of its segment; the vertices after it stay where they are, so the next segment's grade changes.

Also in **Properties**:

| Action | What it does |
|---|---|
| **Raise or lower all by** | Adds the height you type to every vertex. |
| {{ui:Elevations from the ground}} | Puts every vertex back on the existing ground (vertices off the surface keep theirs, and are listed). |
| {{ui:One grade, first to last}} | Keeps the first and last elevations and puts the vertices between on one even grade. |
| **Flatten** | Sets every vertex to one height. Under **To**, choose {{ui:Typed height}} and type it, or {{ui:First}}, {{ui:Lowest}} or {{ui:Highest}}. To flatten only a stretch, click the numbers of its two end vertices in the table first. |
| {{ui:Add elevation point}} | Type a station (distance along the line, such as 1+25) under **At station**, or use {{ui:Click on the line}}. A point marked **EP** appears there at the height the line already had. Change its elevation to change the grades on either side; the line keeps its shape in plan, arcs too. |

Both are also Feature lines commands, {{ui:Flatten line}} and {{ui:Elevation point}}, and each is one step for {{key:Mod+Z}}. Daylight slopes and terrains built on the line follow, as for any elevation edit.

The selected line shows its elevations at the vertices and its grades along the segments on the plan. Drag a vertex with {{ui:Select}} to move it; its elevation stays.

## Alignments and curve returns as the source

{{ui:Stepped offset}}, {{ui:Longitudinal feature}} and {{ui:Quick drape element}} take a feature line, an alignment, an offset alignment or a curve return. Click it on the plan, or select it first. The elevations come from the element's active profile: an alignment's design profile, an offset alignment's or curve return's own. The line made is a new feature line that is only drawn; put it in a feature group or a terrain. The alignments themselves are not put in either.

**Interval** (in the panel) can be on or off. On, the new line has a point at every interval along the source; leave the box empty to use the source element's own stroking interval (10 ft, or 3 m, when it has none). Off, it has points only where the source's shape or profile changes: on a vertical curve the elevation then runs straight between those places. It starts on for alignments and curve returns and off for feature lines.

## Quick drape element

Run {{ui:Quick drape element}}, then:

1. Click the element to drape.
2. Click the start station. **Right-click** to take the source's limits (the whole element) and go to the profile.
3. Click the end station (right-click: the source's limits).
4. The profile: **right-click** or {{key:Enter}} for the source element, or type **D** for the design surface or **E** for the existing ground.

It uses the source element's interval. On a closed line the stretch runs from the start to the end in the line's direction; the same place twice takes the whole loop.

## Update vertical

A line made by Quick drape, Longitudinal feature or Stepped offset remembers its source element and the values you gave. After the source's profile changes, run {{ui:Update vertical}} (or the button in the line's **Tools** row). The plan of the line stays; its elevations are made again from the source. It runs only when you ask. Elevations you typed on that line are replaced.

## Stepped offsets

Run {{ui:Stepped offset}} and pick one or several lines. In its panel, type a **Distance** (positive to the right of the line's direction, negative to the left), then a height (up or down by) or a slope in percent, and click {{ui:Make the offset line}}. The copy is a new feature line: for example the back of a curb 0.5 ft to the side and 0.5 ft higher, or a ditch edge 6 ft out at 2 %. A distance that would fold the copy over itself at a tight bend is refused.

## Slope to a surface

Run {{ui:Slope to surface}} and pick one or several lines. In its panel, choose the **Side**, the stretch of the line and the slope (for example 3:1), and make either the daylight line or the closed outline of the slope. A slope runs square to the line, up where the surface is higher and down where it is lower, until it meets the surface.

At a corner on the **outside** of a bend, where the line turns away from the side you chose, the slope is swept round the corner: a fan of slope lines about the corner point, so the daylight line is a rounded curve and leaves no sharp point or gap. On the **inside** of a bend the two slopes cut each other at the corner and the daylight line meets itself cleanly. A bend that already has a radius is followed along its curve as before.

### Keep tied

**Keep tied** is in the {{ui:Slope to surface}} panel and is ticked each time the panel opens; it applies to the lines you make then, not to lines already in the drawing. The new line or outline then stays tied to the line it was made from: a small link mark sits on it, and it is worked out again when the source line moves, one of its levels changes, the slope is changed or the surface changes (for example a survey point is added near the toe). The change and the new position are one step: one {{key:Mod+Z}} puts both back.

Select a tied line to see what it follows. Type a new slope and click {{ui:Edit slope}}; {{ui:Update now}} works it out again; {{ui:Untie}} makes it a plain line. Moving or editing a vertex of a tied line by hand asks **Untie and edit?** first; if another tool moves it, it is put back where it belongs and the message says so. Trimming, extending, breaking, joining or reversing it, or making a stepped offset of it, gives plain lines.

If the source line is deleted the result stays and is no longer tied. If the slope can no longer reach the surface the line is left as it was and Properties say why. A graded slope to the proposed surface cannot be kept tied, because it is part of that surface and would follow itself. Untick **Keep tied** to make a one-time line.

## Grades and elevations on the screen

Press {{key:E}}, or tick **Grades and elevations on feature lines** under Display, to see every feature line's grade along each segment (with a small arrow pointing downhill) and its elevation at the vertices. They show on the screen only: nothing is added to the drawing, and the PDF, DXF and DWG stay as they are. Short segments and crowded vertices are left unlabeled until you zoom in. The selected line always shows its own grades and elevations.

## In the profile view

A feature line that crosses an alignment shows in that alignment's profile view, with its name and elevation at the crossing; lines running beside it can be shown as well. See [Design a vertical profile](topic:profile).

## Construction elements

A **construction element** is a line used only for design: a control line for a ditch bottom, the toe or top of a slope, a right-of-way limit that grading must stay inside, a line that widens a pavement, or a shape you clip with. Tick **Construction element** in the line's Properties.

- It is drawn **dashed in its own color** (violet) on its own layer, C-GRAD-CONS. A closed construction line is dashed all the way round, its closing side included.
- It **grades nothing**: it is not part of the proposed surface and is never a breakline of a terrain, a feature group or a terrain filter (a filter does not pick it, and adding it to a terrain adds nothing). Its volumes and areas are zero.
- It **still works** as a clip boundary shape, as a terrain template shape, and as a target for a corridor or a feature template, wherever a feature line can be picked. The pick lists mark it "(construction element)".
- You can hide it. Under **Show**, untick {{ui:Construction elements}} to clear the clutter. A hidden line still controls every template, target and clip exactly as before; only the screen changes (and it cannot be clicked while hidden, so turn it back on to select it).
- It is **left out of printed sheets, PDF, DXF and DWG and LandXML** by default. The DXF/DWG and PDF dialogs have {{ui:Include construction elements}}, off until you tick it. LandXML never carries construction elements.
- Un-tick the box and the line is an ordinary line again, with the use it had before.
- An **alignment** can be a construction element too: tick **Construction element** in its Properties. It is drawn as a dashed center line only, and corridors and targets still use it.

Older builds open the file and show a construction line as a line that is only drawn.

A corridor of the type **Corridor - offset feature assemblies** (see [Corridors as objects](topic:corridors#the-two-ways-to-build-a-corridor)) makes its lane, shoulder and slope edges as offset feature lines from the alignment; a corridor **by templates** takes its points from templates and can use a feature line as a target.

## What the surfaces do with it

Choose **Use**:

| Use | What happens |
|---|---|
| Breakline of the existing ground | The existing ground runs through the line at its elevations, like a drawn breakline. |
| Graded into the design | A **closed** line becomes a sloped pad: the proposed surface inside it is graded to its edge. Turn on **Daylight to the ground** to run cut and fill slopes (horizontal to 1 vertical) from its edge to the ground, as a pad does; each slope starts at the edge's own elevation there. |
| Only drawn | It stays on the plan and goes out in DXF, DWG and PDF (layer C-GRAD-FEAT, 3D polylines), but the surfaces ignore it. |

Volumes, sections and the 3D view include feature lines graded into the design, like pads. Each change is one step: {{key:Mod+Z}} undoes it.

## Feature groups

A feature line can be in any number of [feature groups](topic:feature-groups). Run {{ui:Add to feature group}} and pick one or several lines to put them in a group, or to make a new group from them. A line's Properties say which groups it is in. The same goes for [terrains](topic:terrains): {{ui:Add to terrain}}.

## Longitudinal feature

Run {{ui:Longitudinal feature}} and pick a line, alignment or curve return. In its panel, choose the **Side**, the **Start station** and **End station** (type them, or use the buttons beside the boxes and click on the plan), the offset at each end and how the elevations change (by slope, to elevations, by grade from an elevation, or by slope up to a target elevation). The result is a new feature line whose distance from the picked line and whose elevations change along it.

## Quick feature template

For grading that follows control elements, such as the return of an intersection.

1. Run {{ui:Quick feature template}} (**Surface** › {{ui:More}}, or the **Feature lines** group of the {{ui:Site}} ribbon tab). Its panel has a **Template** list: the one you used last, or your first pavement or site template. A drawing without one gets the two-lane example.
2. Click the **source element**: a feature line, alignment, offset alignment or curve return.
3. Click the **first point control element**. Right-click (or press {{key:Enter}}) to stop here.
4. Click the **second point control element**.

The feature template is made along the source. On each side with a control, the outermost top point of the template follows that element, from where the element starts to where it ends along the source, with a section placed exactly at those limits. Its elevation follows the element too, except for a construction line, which steers the plan only. It has no end condition. It is one step for {{key:Mod+Z}}, and it is edited like any [feature template](topic:terrain-template-shapes) afterwards.

## Boundary from outside elements

Run {{ui:Boundary from outside elements}}, click the elements around the outside (click one again to take it out), then right-click or press {{key:Enter}}. The outline of what you picked becomes a closed [construction element](topic:feature-lines) named **Outside boundary**, which you can use as the boundary of a [feature group](topic:feature-groups) or a [terrain](topic:terrains). Elements that lie inside the outline are not used.

Where ends do not meet, nothing is made yet: the panel lists each gap with its size and place, and you choose whether to close them or pick again. When the elements do not go all the way round, the panel says so.

## Stroking interval and tags

In a feature line's Properties:

- **Stroking interval** adds hidden vertices along the straight segments of the line, that far apart (blank = 10 ft, or 3 m in a metric project; 0 = off). A template laid along the line (**Add a template to this line**) is drawn at the same interval, and also at every corner and the ends of each curve. They are used only to triangulate where the line is a breakline of a terrain or of the existing ground, so a 500 ft line with two vertices beside a line with a vertex every 5 ft no longer makes long thin triangles that contour badly. The hidden vertices are never stored as vertices of the line and never shown, and their elevations follow the segment's grade. Curves are already in short pieces and are left as they are. The value is saved with the file; older builds ignore it.
- **Tag** is free text such as *Pond 1*. {{ui:Add by filter…}} in a terrain's menu picks lines by tag (see [Terrains from feature lines](topic:terrains)).

## Sharing lines with your team

In a drawing opened from your cloud files in CadCraft Studio, on a team plan, the project's Properties (nothing selected) has a **Team** section with {{ui:Team lines…}}: the lines your team has shared, each with its revision, without selecting a feature line first. To share a line, run {{ui:Team lines}} (FLTEAM) and pick it; its panel shares, pushes a new revision, pulls the team's, or stops sharing. Outside that setting the panel says what it needs.

## Arcs in other files

| File | What happens to a feature line with arcs |
|---|---|
| CivilCraft project | Kept exactly. |
| LandXML | Written as a plan feature of lines and arcs with their elevations, and read back with its arcs. A feature line from another program comes in as **Only drawn**: choose its **Use** to put it in a surface. |
| DWG and DXF | A 3D polyline can't hold an arc, so the line is written as short pieces within 0.01 of each arc. CivilCraft also notes in the drawing which pieces were arcs: when you open the drawing as linework, {{ui:Feature lines}} brings the lines back as feature lines with their arcs. Other programs see an ordinary 3D polyline. |

