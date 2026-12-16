---
title: Fences
summary: A fence along a line, parcel or pad: posts, rails, panels or pickets, gates, raked or stepped on the ground, a schedule, plan symbols and IFC elements. Also available to an assistant.
section: tasks
order: 66
keywords: fence type, library, fence, posts, rails, panels, pickets, gate, raked, stepped, terrain, schedule, ifc, railing, boundary
---

Make a fence along a feature line, an alignment, a parcel or a pad, with its posts and gates placed for you.

## Make a fence

1. Select a line, a parcel or a pad.
2. Open **Surface, More, Fences...** (on a ribbon: the {{ui:Site}} tab, {{ui:Site design}} group).
3. Choose the style (panels, rails or pickets), raked or stepped, the height, the post spacing and the gate width, then **Fence along selection**, or **With a gate** to put a gate in the middle of the longest straight run.

**Fence type** takes a fence type from the Library (Types, Barriers, with the sub-type fence): its style, height, post spacing, rails and picket sizes become the new fence's, and the fence keeps the type's name for the schedule and the IFC. Choose a type the Library lists, or **From a Library item file...** to read one you saved. A height or post spacing you type in the window wins over the type's. **No Library type** goes back to the window's own choices.

Posts go at the ends, at each corner (a vertex that turns by 20 degrees or more), at both edges of every gate and at equal bays in between, none longer than the spacing. **Raked** panels follow the ground between their posts. **Stepped** panels stay level and step at the posts; the gap under a panel is widest at its downhill post, and the window warns when that gap is over the limit, or when the ground rises through a panel. Gates of 6 feet (1.8 m) and wider get two leaves; the plan shows the leaves open with their swing.

**Smooth curve through the points.** Tick this before **Fence along selection** and a fence along a line of three points or more bends smoothly through them, as along a curved drive or garden edge. Posts stand at equal spacing measured along the curve; a panel fence has straight panels between posts (the spacing is made shorter on a tight curve), a rail fence has rails bent to the curve. A gate stands on a straight part only, so **With a gate** is refused on a smooth curve. A fence along an alignment follows its curves as the alignment is drawn. 

## Reshape a placed fence

In the Fences window, choose {{ui:Edit points}} on the fence. The window closes and the fence's points show on the plan:

- Drag a square to move a point.
- Drag a round handle to add a point there.
- Click a point and press **Delete** to remove it, or right-click it and choose **Delete point**.
- Press **Esc** when you are done.

Each drag or deletion is one undo step, and the posts and panels are laid out again. A gate keeps its distance from the start of its straight part; a change that leaves it no room is refused with the reason. A fence made along an alignment has many points close together, so it is easier to change the alignment and make the fence again.

## Schedule and outputs

Each fence shows its length, posts by kind, panels, gates and steps, with a **CSV** schedule of posts, panels, rails, pickets and gates. The plan has fence layers (C-FENC, C-FENC-POST, C-FENC-GATE) for PDF, DXF and DWG. The IFC export holds the posts (IfcMember, post), panels (IfcRailing, user defined fence panel), rails (IfcMember) and gates (IfcDoor, gate), one system per fence.

## From an assistant

`fence_build` makes a fence (points or a named line, parcel or pad, gates by station) and `fence_list` lists the fences with their schedule.

## What is not done

The starting sizes are usual choices, not a code. Types from the Library are carried as a name only. Gates must lie in one straight run. BimCraft has its own fences, drawn with the Railing tool.
