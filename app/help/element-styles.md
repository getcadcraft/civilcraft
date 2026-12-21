---
title: Element styles
summary: Choose how civil elements are drawn, with one look for design and one for existing elements, and share the standard between drawings and companies.
section: tasks
order: 70
keywords: element style, styles, existing element, design, existing ground, standard, CSV, layer, color, line type, line weight, description keys, code list, preferences, right of way, parcel
---

An **element style** says how an element is drawn: layer, color, line type, line weight, point symbol, fill and text. Every style has two sides, **Design** and **Existing**. You do not need a second style for existing work: check **Existing element** and the element takes the Existing side of its style.

A drawing where nothing is changed or picked looks as it did before.

## Give an element a style
Select the element, or open its panel, and use **Element style** and **Existing element**:

- Feature line, pad (top, daylight and wall lines), alignment, each profile in the profiles list, offset alignment and parcel: in Properties.
- Right of way parcel and traverse: in their own window, before you add the parcel.
- Terrain: in the Terrains panel, under what the terrain shows on its own, with a dropdown for each item and its own contour interval.
- Surface display: **Element style** under Surface, and a dropdown beside each shown item. With the existing ground shown, the Existing side is used.
- Description keys: a style and an Existing answer for each key. A new key starts as existing.
- Template points and components: a style and an Existing answer for each, in the template editor.

**Default** is the standard's default style for that kind of element.

## Edit the styles
Choose **Surface > Element styles**. Pick a category, an element type and a style, then **Design** or **Existing** and the view: Plan, Profile, Cross section or 3D. A setting left as "As drawn" changes nothing.

- **Add** and **Copy** make a new style. Type its name in the box first.
- **Delete** removes a style. Elements that used it take the Default style. Default cannot be deleted.
- **Reset** and **Reset to ready standard** go back to the values CivilCraft ships with.

The drawing keeps only the styles you changed or added.

## Share a standard
- **Export** writes the whole standard as a CSV file. **Import** reads one. The first row needs the columns **Element type** and **Style name**, so a spreadsheet saved as CSV can be imported. Import adds and changes styles; it removes none. A row with only a type and a name never changes a style you already have.
- **Save to my standard** keeps your styles in this browser. **Use my standard** puts them into another drawing.

## What each view draws
- **Plan, PDF, DXF and DWG:** color, line type, line weight, layer and point symbols. DXF and DWG carry the line type on each object. They do not carry the fills. PDF does not use the text font.
- **Profile:** color, line weight and line type of the existing ground, profile lines and feature lines.
- **Cross section:** color, line weight and line type of the two surfaces and the component lines, component fill, and the color of template point marks.
- **3D:** the color of feature lines, alignments, pads and surface contours, triangles and edge.

## Description keys, curve codes and the code list
In **Description keys** you can **Export** and **Import** the keys as CSV, and type a **Begin curve (PC)** and **End curve (PT)** code. A field line with a PC point, a point on the arc and a PT point is drawn as a curve.

In the template editor, **Code list** keeps codes with their style and Existing answer. A point with a listed code takes them. You can still type any other code.

## Preferences
**Preferences** on the surface display, on a terrain and in Description keys saves the settings under a name. The set named **Default** applies by itself: surface display to a new drawing, terrain settings to a new terrain, and description keys to a drawing that has none. Preferences are kept in this browser.
