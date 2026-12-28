---
title: Feature groups
summary: Gather feature lines and survey points into one design object that grades as a single surface, is ordered and clipped like a pad, and can carry a terrain template.
section: tasks
order: 67
keywords: feature group, group of feature lines, design object, pad made of lines, merge and clip, clip order, terrain template shape, project browser, add feature lines, add points, outer edge, outline, proposed surface, grading object
---

A **feature group** is one design object made of feature lines and survey points. It grades as a single surface, the way a pad does: its lines are breaklines of that surface and its points are spot elevations. Use one when a piece of grading is too irregular for a pad, such as a parking lot with islands, a pond with an access ramp or a building pad with a retaining edge, and you want to order it, clip it and put a terrain template on it as one thing.

## Make a group

1. Choose **Surface › More › Feature groups…** (on a ribbon: the {{ui:Site}} tab, {{ui:Features}} group; or type FEATUREGROUPS). The panel stays open beside the plan, so you can keep drawing.
2. Choose **New feature group**, or select a feature line first and choose **New group from** that line.
3. Add lines: select a line on the plan and use the group's menu (the three dots, or a right-click) and **Add** it, or choose **Add lines by clicking them** and click the lines one after another (Esc stops). A feature line can be in any number of groups. The command {{ui:Add to feature group}} (typed FLGROUP; the Feature lines group on the Site tab) takes one or several lines and puts them in a group, or in a new group, in one step. A line's Properties say which groups it is in.
4. Add points: select survey points on the plan, then use **Add the selected points** in the menu.
5. Optionally pick a closed line and choose **Use the selected closed line as the outer edge**. Without one, the group ends at the outline round its lines and points.

The group's row shows the triangle count, plan area and the lowest and highest elevation. Tick the box in the row to lay the group into the proposed surface; clear it to leave the group out. Everything you do is one undo step and is saved with the project.

## Order and clip

A group appears in **Merge and clip** next to pads and corridors. It has an order (the higher number is on top where two objects overlap), it can be the target of a clip boundary, and its outline can be the shape of a clip boundary. The **Order and clip…** button in the panel opens that block.

A clip aimed at a group cuts everything the group grades, including its own design lines: a closed design line that is a member of the group is cut with it, and so is an open design line (the part inside the clip is left out). A design line that is not in the group, or a group that is switched off, is not touched. The block tells you how much was clipped away from the group and from each of its lines.

## Terrain templates

**Add a terrain template** in the group (under **Make a terrain**) puts a terrain template on its outline and takes you to it. In Terrain templates, the shape list includes each group's outline. A template on a group is laid on the proposed surface inside its outline.

## Project browser

In a layout with a Project browser, the **Feature groups** section lists the groups. A click zooms to the group and opens it in the panel; a right-click, or Shift+F10, shows the same actions as the panel's menu. The browser also lists **Terrains** and **Corridors** the same way.

## Make a terrain from a group

Open the group and press **Make a terrain** (or choose it in the group's menu). The terrain has the group's name, follows every change to the group, and can be exported as LandXML for a contractor. With the project's setting **Proposed surface made from: Terrains only**, a group is in the proposed surface through its terrain. See Terrains from feature lines.

## Keys

F2 renames the open group. Delete takes the focused line out of the group. In a menu, the arrow keys move and Esc closes it.
