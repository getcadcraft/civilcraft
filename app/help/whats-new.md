---
title: What's new in 0.12.1
summary: A patch release to 0.12: a guided tour, menus that stay on screen, a full-screen crosshair, tear-off toolbars, the finished PRO-cad1 layout with a compact ribbon, a faster first paint and new Settings.
section: start
order: 5
keywords: whats new, what's new, 0.12.1, patch, release notes, changelog, changes, version, new features, guided tour, tour, start card, menus, crosshair, tear-off toolbars, pro-cad1, ribbon, compact ribbon, settings, tooltips, units, add-ons, problems panel, pen, stylus
---

This is what changed in CivilCraft 0.12.1, a patch release to 0.12. It switches on a set of interface features that were finished but until now ran only in our test builds. Everything in 0.12 is still there: see What's new in 0.12 (earlier).

## In the lab build (0.17)
- **A library folder for My objects.** Keep your own objects as files in a folder you choose, with no sign-in; a shared or synced folder carries them to your other computers. See [Your own objects](topic:my-objects).
- **Several assistant calls at once.** A connected assistant can send up to 50 independent tool calls in one request; each is checked, answered and undone on its own. See [Assistants](topic:assistants#several-calls-at-once-in-the-lab).
- **The 3D view starts even without a usable graphics card.** After a failed start the app steps down by itself: full graphics, safe graphics, then a view drawn by the processor. {{ui:Settings}} › {{ui:3D graphics}} › {{ui:Drawn with}} chooses. See [When the 3D view does not start](topic:troubleshooting#when-the-3d-view-does-not-start).
- **The activity log times what the app did.** {{ui:Help}} › {{ui:Activity log}} now lists the app being ready, files opened, commands and tools, rebuilds, undo, redo, saves and exports with how long each took, shows {{ui:Steps only}} if you like, and after {{ui:Save}} can {{ui:Keep saving to this file}} where the browser allows it. See [Report a problem](common:report-a-problem).

## In the lab build (0.16)
- **Site plan set.** One PDF of numbered civil sheets with a title block and an index: cover, site, grading, utilities, erosion control, planting and exterior lighting. A site too large for the sheet is cut into tiles with match lines. See [Site plan set](topic:site-plan-set).
- **Swiss flood maps in Address to site.** The add-on {{ui:Flood maps (Switzerland)}} says which mapped surface runoff or flood areas hold the point and the parcel's corners. See [Address to site](topic:address-to-site).
- **Keys as a text file.** CivilCraft: {{ui:Settings}} › {{ui:CivilCraft}} › {{ui:Menus, keys and mouse}} has {{ui:Save keys as text}} and {{ui:Read keys from text}}: one `key = command` a line, refused lines named by number.
- **Charts and graphs in the Python notebook.** With the Python add-on, a table under a cell can be shown as a {{ui:Line}}, {{ui:Bar}}, {{ui:Scatter}} or {{ui:Pie}} chart, {{ui:Show as graph}} draws a code cell's steps and the names passed between them, and Ask cells can be answered by a model server on your own computer (the Your own AI key add-on).
- **Ask cells in the Python notebook.** With the Python add-on, an {{ui:Ask}} cell puts a question to your assistant and keeps the answer under it, with the project summary if you tick it, and {{ui:Insert project summary}} adds the units, counts and names of the open file as a text cell.
- **A site in Switzerland.** Three new add-ons let {{ui:Address to site}} fetch the ground surface, the land parcel and building outlines from Swiss federal open data (the building outlines date from 1998 to 2006; not a survey). See [Address to site](topic:address-to-site).
- **The ground round an address.** With the add-on **Ground surface (USGS)**, {{ui:Address to site}} fetches the heights round the point and draws them as the existing ground, with contours, so streets and buildings sit on it (United States only; not a survey). See [Address to site](topic:address-to-site).
- **Survey levels by layer, or as their own surface.** Opening a DWG or DXF, tick which layers' levels come in, and keep them as survey points or as a named surface of their own. See [Check a survey drawing on import](topic:survey-check).
- **The log survives a reload.** {{ui:Help}} › {{ui:Activity log}} now has a {{ui:Session}} list with the two sessions before, kept on this device under a size cap, with a switch and {{ui:Remove earlier logs}}. A problem report can carry them when you tick {{ui:With the two sessions before}}. See [Report a problem](common:report-a-problem).
- **A slope that stays tied to its line.** {{ui:Slope to surface}} has **Keep tied**: the daylight line or graded slope is worked out again when the source line, its levels, the slope or the surface changes, in the same undo step. See [Feature lines](topic:feature-lines).
- **Activity log.** {{ui:Help}} › {{ui:Activity log}} shows what happened in this session, with warnings and errors marked, to copy or save. See [Report a problem](common:report-a-problem).
- **Safe graphics for the 3D view.** If 3D graphics draw wrong or will not start, start with the plainest settings from the message or from {{ui:Settings}}; a start that never finished turns it on by itself once.
- **Create points on the earth, and where a slope meets the ground.** {{ui:Create points}} has two more ways: a true bearing and a distance measured on the curved earth (the file needs a coordinate system; the flat grid distance and bearing are shown beside it), and a slope such as 2:1 from a point to where it first meets the existing ground.
- **Flatten a feature line, add an elevation point, type a pipe's slope or length.** A feature line's Properties has **Flatten** (to a typed height, the first, lowest or highest) and {{ui:Add elevation point}} (at a station or a click). A pipe's **Slope** and **Length** are now boxes you can type in.
- **Read a feature code library.** {{ui:Read a feature code library}} in {{ui:Description keys and line codes}} takes a `.fxl` file into the description keys and line codes, with a preview. See [Description keys and line codes](topic:description-keys).
- **Save the design for machine control.** {{ui:Machine control}} saves the surfaces, alignments, breaklines and points you tick as 12da, LandXML or DXF. See [Files you can open, save and export](topic:files).
- **Sort your recent files.** {{ui:Sort}} under {{ui:Recent files}} on the start screen orders them by last use, by name either way, or oldest first. See [Get started](topic:getting-started).
- **Find a recent file.** {{ui:Find}} under {{ui:Recent files}} on the start screen narrows the list by name, folder or description, and looks through every file the list keeps, not only those shown. See [Get started](topic:getting-started).
- **Keep the lines where two surfaces cross.** In {{ui:Volume between surfaces}}, {{ui:Keep crossing lines}} adds them as 3D feature lines with elevations from both surfaces; terrains can be compared too. See [Volume between two surfaces](topic:volume-between-surfaces).
- **Coordinate grid.** {{ui:Coordinate grid…}} draws northing and easting lines or crosses over the plan at a round or typed spacing, labeled at the edges, in PDF plots and in DWG and DXF. See [Put a coordinate grid on the plan](topic:coordinate-grid).
- **Offset surface.** Make a copy of the existing ground, the proposed ground or any extra surface raised or lowered by a typed height, cut to an outline if you like, and keep it as a named surface. See [Build and refine the surface](topic:build-surface).
- **Aspect: see which way slopes face.** Tick {{ui:Aspect}} and the surface is colored by the compass direction each slope falls toward, with a legend of the plan area facing each way, a **Flat below** limit and {{ui:Save CSV}}. See [Read contours, elevations and slopes](topic:contours).
- **Say what kind of report it is, and attach the log and a copy of the file.** {{ui:Report a problem}} (in {{ui:About}}) has three choices above the text, {{ui:A problem}}, {{ui:An idea}} and {{ui:A question}}, and two boxes you tick: {{ui:Attach the activity log}} (with {{ui:See what is sent}}) and {{ui:Attach a copy of the open file}} (your open project file, with its size). They travel in one zip that only our staff see, kept 14 days; nothing is sent until {{ui:Send}}.
- **Interface size: Automatic.** {{ui:Settings}} › {{ui:General}} › {{ui:Interface size}} has a new last entry, {{ui:Automatic}}: the bars, panels, dialogs and the touch toolbar take a size from the width of your display (90 % on a 13 inch laptop, 100 % on a 1920 monitor, 120 % from 2400 points, 130 % from 3200), a line under the list says which, and the size follows when you move the window to another screen. A size you chose before is never changed. Every app follows the choice.

- **Land records: draw a lot line on the plan.** Under Change parcels, Cut one parcel along a bent line, press **Draw on the plan** and click the line; the area and street frontage of both sides show as you draw. Type an **area of the lot** and the line slides along the street until the lot has it. See the Land records help.
- **Parcels: add or remove a corner or a side, and join parcels while keeping them.** Right-click a side for **Add a corner here** or **Remove this side**, a corner for **Remove this corner**; select two or more lots and **Join, keeping the parcels**, labeled as one, then **Take apart**. See [Draw parcels and write their legal descriptions](topic:parcels).
- **Element styles.** Choose how civil elements are drawn, with one look for design and one for existing elements, edit the styles, and share the whole standard as a CSV file. See [Element styles](topic:element-styles).
- **Assistant suggestions you have not decided are kept** in this browser and offered again when you open the file: **Bring back** or **Discard**. A file never saved keeps none. See [Let it only suggest](topic:assistants).
- **An assistant or script can work the window itself: list and press buttons, run commands, type answers and take a picture of the window.** It is off until you tick **Press buttons and take pictures of the window** under Assistants in Settings. See [Use CivilCraft with an assistant](topic:assistants).

## Fixed

- **Take the tour.** The start card's Take the tour button did nothing. It now opens the guided tour.
- **Add-ons.** CivilCraft told add-ons it offered add-on API 1.4, so add-ons that ask for 1.5 were refused. It now offers 1.5.

## Getting around

- **A guided tour.** "I'm new…" walks you through the app on your first session, from the start card.
- **Menus that stay on screen.** Menus and pop-up panels move back inside the window instead of running off an edge. When the toolbars leave the drawing too little room on a short or zoomed window, the app offers to tighten the layout (one row of tools, a folded ribbon, then icons only). Nothing changes without your Yes.
- **Tear-off toolbars.** In the classic layout, a toolbar's "…" pulls it into its own window.
- **A full-screen crosshair**, with its own switch in Settings.
- **Type anywhere.** In layouts with a docked command line (Duncan, Rhino), start typing with the pointer over the drawing and the letters land in the command line, with the matching commands listed above it.
- **Tooltips in two stages:** the tool's name and shortcut first, one line of description a moment later.
- **Units on import.** A file with no units set asks for its units once, and the answer is kept for that file.

## The finished PRO-cad1 layout

- Smaller typed fields, fonts and close, pin and menu marks in panels; one zoom, one inset and one text size for panels and menus.
- A panel's caret folds only its own section, and what you left open stays open next time.
- The ribbon gets ‹ › scroll buttons when its tools run past the edge, a group's close mark that shows when you point at the group, and shorter labels. With Settings › Toolbar buttons › Icons only, the whole ribbon gets compact.
- Menus, pop-ups and dialogs have drop shadows.
- Pick a layout for this app only or for every app. Toolbar rows (Wrap, 1 row, Automatic) work inside a layout's tool rows.
- The window paints faster at start: the layout's frame is drawn from the first bytes of the page and the app bar stays up while the layout loads.

## Settings

- The sections sit in a new order: Interface first, then Language and units, Input, Other; Input devices is under Input.
- Hardware specs shows the exact report the app would send before you share it.
- The view cube sits at the top or the bottom, the same in every app.
- One list of every "Don't show this again" and "Don't ask again", each with Show again.

## Add-ons and more

- The add-ons on your account load in every app when you are signed in, and an add-on can no longer start twice after a reload.
- An add-on that opens its own screen clears the start card.
- A new version of the Problems panel, one shared pen and stylus handler, About › Report a problem that can add the steps you took, the icon set on every button, and larger icons in the browser tab.

## In the 0.14 lab build

- Fences follow arcs and smooth curves: a fence along an alignment follows its curves, and Smooth curve through the points bends a fence along a drawn line. See [Fences](topic:fences).
- Every app: Esc stops slow work, the same as the Stop button on the working card.
