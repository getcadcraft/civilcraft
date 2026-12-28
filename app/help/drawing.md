---
title: Draw linework
summary: Draw lines, polylines, arcs, circles and rectangles in CivilCraft, move, copy, rotate and offset them, and trace them as feature lines, pads and parcels.
section: tasks
order: 66
keywords: drawing tab, draw, line, polyline, arc, tangent arc, fillet, arc between elements, ARCBETWEEN, FILLET, TANGENTARC, circle, radius, rectangle, move, copy, rotate, offset, trace, construction geometry, linework, snap, LINE, PLINE, ARC, CIRCLE, RECTANGLE, MOVE, COPY, ROTATE, OFFSET, TRACEFEATURE, TRACEPAD, TRACEPARCEL, base point, parallel, concentric, feature line, pad, parcel
---

The **Drawing** tab (after Home) draws plain linework right in CivilCraft, with no other app needed. Drawn linework is **construction geometry**: it grades nothing, is never a breakline of a surface, and is drawn dashed. {{ui:Feature line}}, {{ui:Pad}} and {{ui:Parcel}} snap to it and can trace it.

## Draw

Pick a tool; it stays on after each shape so you can draw the next one. Press {{key:Esc}} or choose {{ui:Select}} to stop. A click snaps to survey points, drawn vertices, middles, crossings and the nearest place on a line; hold {{key:Alt}} to place freely.

| Tool | Clicks |
|---|---|
| {{ui:Line}} | the start, then the end |
| {{ui:Polyline}} | each vertex; {{key:Enter}} or a double click finishes, the first vertex again closes it |
| {{ui:Arc}} | the start, a point on the arc, then the end |
| {{ui:Tangent arc}} | the end of an existing element, then the end of the arc (see below) |
| {{ui:Circle}} | the center, then a point on the circle, or type the radius and press {{key:Enter}} |
| {{ui:Rectangle}} | one corner, then the opposite corner |

### Circle by radius

After the center click a **Radius** box appears at the top of the plan and has the focus: type the radius and press {{key:Enter}}. **D 30** is a diameter of 30. Clicking a point on the circle still works.

### Tangent arc

Most arcs on a civil project leave the end of the element they connect to, tangent to it. Choose {{ui:Tangent arc}} (Drawing tab, Draw group; or type TANGENTARC).

1. The arc starts at the end of the element you have selected (a line you just drew is selected), or click near the free end of any line, arc, polyline or feature line. {{ui:Continue from last}} in the panel does the first again; {{ui:Start elsewhere}} lets you click another end.
2. Click where the arc ends. The arc is drawn live, leaving the element in its own direction. **Or** type a **Radius** in the panel and a **Length** or a **Deflection angle**, then press {{ui:Left}} or {{ui:Right}} (Enter picks the side the pointer is on).
3. The next arc continues from the end of the one just drawn, tangent to it. Esc ends the tool.

A place straight ahead (that is a line) or straight behind the start is refused and said. The new arc is a separate shape; the element it started from is not changed. A closed shape has no free end.

### Arc between elements

{{ui:Arc between elements}} (Drawing tab, Modify group; typed ARCBETWEEN or FILLET) draws an arc of the radius you give, tangent to two elements.

1. Click the first element, then the second (a line, an arc, or one segment of a polyline or feature line).
2. In the small panel type the **Radius** (the last one is remembered) and choose **Trim**. The arc shows on the plan before you press {{key:Enter}} or {{ui:Draw arc}}.

It uses the tangent directions of the two elements and the side where you clicked them, for line and line, line and arc, and arc and arc, whether the elements cross, meet or fall short of each other. **Trim**: *Neither* (the default) leaves both elements exactly as they are; *Both* cuts or lengthens each to its tangent point; *First only* does that to the first. A corner in the middle of a polyline, or a closed shape, is never trimmed (the arc is still drawn and the panel says so). If no arc of that radius fits (for example parallel lines), the panel says so and nothing changes. The whole job is one undo step.

Arcs stay true arcs when you save and reopen, and in DXF and DWG export (written as short pieces plus an arc record, read back by CivilCraft as the one arc).

A drawn shape is a feature line marked as a construction element, so its Properties, grips, vertex table, Delete and Undo work as for any feature line. If construction elements were hidden (Show › Construction elements), drawing turns them on again so you can see what you drew. A sheet or an export leaves construction elements out unless you ask for them in the export dialog.

### Section line
**Section line** (Drawing tools, or type `SECTIONLINE`) draws a land survey section line: click the corners, then press Enter. It is a real line of the drawing with the **Section line** style (you can pick Section quarter line or Section sixteenth line in its Properties), so it prints and exports. For the lines where cross sections are cut, use [sample lines](topic:sections).

## Move, copy, rotate, offset

Select a drawn shape first, or run the command and click the shape. A shape that was not drawn on this tab is refused.

- {{ui:Move}}: click a base point, then the place to move to. A dashed copy follows the pointer.
- {{ui:Copy}}: click a base point, then each place to copy to; {{key:Enter}} ends.
- {{ui:Rotate}}: a small panel with the center (the middle of the shape, or {{ui:Pick}} a point), the angle in degrees (counter-clockwise; negative turns clockwise) and whether to keep the original.
- {{ui:Offset}}: a small panel with the distance and a side button: Left or Right of the way the line was drawn, Outside or Inside for a closed shape. It makes a parallel copy and keeps the original. Arcs and circles stay concentric (the radius changes by the distance), other corners are mitred. A circle cannot be offset inward past its center.

Each click or Apply is one undo step.

## Trace

{{ui:Feature line}}, {{ui:Pad}} and {{ui:Parcel}} under **Trace as** make that object from a drawn shape. The shape stays.

- Feature line: arcs are kept, elevations come from the existing ground.
- Pad: needs a closed shape (a closed polyline, a circle or a rectangle); arcs become short straight pieces within 0.01.
- Parcel: needs a closed shape; arcs are kept, so a circle's area is exact.

Typed words in the Drafting style: LINE, PLINE, ARC, TANGENTARC, CIRCLE, RECTANGLE, MOVE, COPY, ROTATE, OFFSET, ARCBETWEEN (FILLET), TRACEFEATURE, TRACEPAD, TRACEPARCEL.
