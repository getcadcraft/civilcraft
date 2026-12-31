---
title: Revit navigation
summary: Mouse, keyboard, drawing constraints and selection bindings in the default Revit navigation profile.
section: reference
order: 13
keywords: revit, navigation, middle button, pan, orbit, zoom, wheel, steeringwheels, viewcube, shift ortho, snap, tab selection, crossing window
---

**Revit** is the default navigation profile in {{ui:Settings}} › {{ui:CivilCraft}} › {{ui:Navigation profile}}. Choose **Legacy CivilCraft** there to keep the earlier bindings. The profile changes camera, drawing and selection behaviour; it never changes the project file or its Undo history.

## Camera (2D plan and 3D site view)

| Action | Input |
|---|---|
| Pan | Middle button + drag (or {{key:Shift}} + right button when there is no middle button) |
| Zoom at pointer | Mouse wheel / trackpad scroll, up = in, down = out |
| Zoom by drag | {{key:Ctrl}} + middle button + drag up/down |
| Orbit (3D) | {{key:Shift}} + middle button + drag; fallback: {{key:Shift}} + right button (release {{key:Shift}} while holding right to switch to pan) |
| Zoom to Fit | Double-click the middle button, or {{key:ZE}} / {{key:ZF}} / {{key:ZX}} |
| Zoom In Region | {{key:ZR}} / {{key:ZZ}}, then click or drag the two corners |
| Zoom All to Fit | {{key:ZA}} |
| Zoom Out 2× | {{key:ZO}} / {{key:ZV}} |
| Previous / Next Pan/Zoom | {{key:ZP}} / {{key:ZC}} and the Next button on the Navigation Bar |
| Zoom Sheet Size | {{key:ZS}} |
| SteeringWheels | {{key:F8}} or {{key:Shift}} + {{key:W}}; {{key:Esc}} closes |
| ViewCube | Left-click a face, edge or corner; drag to rotate; {{key:Home}} or Home button returns to isometric + fit; right-click opens **Orient to** |

The two-letter commands are typed into a view without {{key:Enter}}. Orbit keeps Z up ("Keep Scene Upright"); the pivot is the centre of the selected elements when there is a selection, otherwise the centre of the model. {{key:Ctrl}} + click or the **Center** sector of SteeringWheels sets an explicit pivot.

## Drawing constraints and snaps

Hold {{key:Shift}} while drawing to force the next segment horizontal or vertical (arc chords constrain to 45°/90°). Near-horizontal and near-vertical segments snap automatically when snaps are on, and dashed alignment guides follow existing vertices and edge midpoints. {{key:Tab}} / {{key:Shift}} + {{key:Tab}} cycle through competing snap candidates; {{key:SO}} turns snaps off until another snap override or {{key:SS}}.

## Selection

Hover pre-highlights an element and names it in the status bar. {{key:Tab}} / {{key:Shift}} + {{key:Tab}} cycle through overlapping elements and connected line chains; left-click selects the highlighted candidate or the whole chain. Dragging left→right draws a solid **window** (only elements fully inside); right→left draws a dashed **crossing** box (elements inside or intersecting). {{key:Ctrl}} adds, {{key:Shift}} removes, {{key:Esc}} clears, {{key:Ctrl}} + {{key:←}} restores the previous selection.
