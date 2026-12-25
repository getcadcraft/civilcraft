# model-edit-demo (CivilCraft)

A switchable-by-default demo add-on for TZ-002 (`model.edit` permission, add-on API 1.5).

It lives outside the application tree. The build links to it with
`civilcraft-002/app/addons/model-edit-demo → ../../plugins/model-edit-demo`, and
`civilcraft-002/app/addons/index.json` lists `"model-edit-demo"`. Store builds
(`#cc-edition` with `"addons": "bundled"`) do not include it in the bundled set.

## Using it

1. In CivilCraft open **Settings › Add-ons** and enable **Demo site** (`model-edit-demo`,
   permission `model.edit`). It starts off so no user model is changed without consent.
2. In the panel, tick the confirmation box (or click **Create demo site** twice). The first
   click only arms the confirmation; the second applies the edit.
   `Create demo site` makes one `api.model.editGisPoints` call that adds a 5×5 grid of
   survey points (`d: 'demo'`, names from `api.model.nextId('demo')`) and one polygon
   feature in the `demo-site` GIS layer with a `cleanAddonData` stamp in `xd`.
   One call = one undo step labelled `addon.model-edit-demo: create demo site`.
3. **Clear demo site** makes one `editGisPoints` call removing only `d: 'demo'` points
   and only the `demo-site` layer's features. User points, GIS features, alignments and
   surface edits are untouched. Re-running Create is idempotent (no duplicates).
4. Switching the add-on off removes its toolbar group, panel section and `onChange`
   subscription; demo data already in the document stays and can be cleared after
   re-enabling.

The panel shows the number of demo points, demo features and the last undo step label,
updated through `api.model.onChange`.
