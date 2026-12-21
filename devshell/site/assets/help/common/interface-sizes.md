---
title: The interface on a small laptop and on a very large screen
summary: The interface picks a compact, normal or comfortable step for your window by itself, keeps side panels at a width that suits it, and folds extra tools into a menu instead of wrapping.
section: start
order: 43
keywords: density, compact, comfortable, small screen, laptop, 13 inch, large screen, ultrawide, 4k, panel width, toolbar wrap, scale, window size, responsive
---

The interface follows the size of your window. You do not have to set anything.

## Three steps

- **Compact** on a small laptop screen (a window under 1600 pixels wide or 900 high), so the drawing gets the room.
- **Normal** on a regular monitor.
- **Comfortable** on a very wide, large screen (3000 pixels wide and 1200 high or more), where targets and type grow a little.

The step is chosen again when you resize the window or move it to another screen. It is separate from the Comfortable / Compact choice in the panels (see [Arrange the panels](common:arrange-panels)). A touch screen is never made compact.

## Panels and bars

Side panels keep a width that fits the step and the window, so a panel is never a third of a small screen and never a sliver on an ultrawide. A bar of tools never wraps onto a second line: the tools that do not fit fold into a {{ui:⋯}} menu at its end, and come back when the window is wider.

## Interface size: Automatic

{{ui:Settings}} › {{ui:General}} › {{ui:Interface size}} has {{ui:Automatic}} as its last entry. The bars, toolbars, panels and dialogs (Settings, About, file dialogs) and the touch toolbar then take a size from the width of your display, and a line under the list says which: for example "Automatic: this display is 3840 points wide at 1 pixel per point: 130 %".

| Display (width in points) | Size |
|---|---|
| 3200 or more | 130 % |
| 2400 to 3199 | 120 % |
| 1367 to 2399 (a 1920 monitor) | 100 % |
| 1366 or less (a 13 inch laptop at 1280 by 800) | 90 % |
| A touch screen of any width | not below 100 % |
| A phone | 100 % (the phone layout has its own) |

- The width is the one the browser reports in points, which is already after the system's display scale, so it is not scaled twice. A desktop app that tells the page its display scale uses that scale instead (nearest step, 80 to 140 %).
- Move the window to another screen or change the display scale and the size changes by itself, within a second, with no reload.
- While the page itself is zoomed in or out, Automatic leaves the size alone and the line says so.
- Choosing a percent turns Automatic off. A percent you chose before is never changed by Automatic. {{ui:Reset}} in Settings puts the size back to 100 %; Reset the layout leaves it.
- A window only grows the interface as far as its width allows (about 125 % at 1600 points wide, 100 % up to 1280), so a large size on a small window shows less than the list says.
- Every open window follows the choice at once, but each works out its own size for its own display, so two windows on two displays do not undo each other.

## Good to know

This is in the lab (the version for testing) and is not released yet. There is no setting to pick a step yourself yet. To hide the interface and show only the drawing, see [Present a drawing](common:present).
