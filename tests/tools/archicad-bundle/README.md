<!-- SPDX-License-Identifier: Apache-2.0 -->
# Project bundle exporter

Public copy (since 2026-10-20): https://github.com/getcadcraft/bim-project-bundle (clone `tmp/public-repos/bim-project-bundle`:
the script, README, FORMAT.md, LICENSE, `test/fake_archicad.py`; the Node tests stay here). Change the script here, then copy it.

Write a **project bundle** from a project open in Archicad (a BIM program by Graphisoft): one `.zip` that CadCraft's BimCraft opens as a whole project.

- the model as IFC (with the IFC translator you choose: zones as spaces, properties, classifications),
- every layout as PDF and DWG,
- `manifest.json` with what IFC leaves out: the view map (each view's storey, layer combination, scale, model view
  options), the layout book (layouts, the drawings placed on them, masters), property definitions with their groups and
  classifications, and the standards (layers, layer combinations, pen sets, line types, fills, surfaces, composites,
  building materials) as far as Archicad's JSON API gives them.

It is one Python file using the standard library only, so it runs in Archicad's Python palette or from a terminal with
nothing to install. It talks to the JSON API Archicad itself serves on `127.0.0.1`; it never reads `.pln` / `.tpl` files
and uses no Graphisoft or ODA SDK. Whatever the API of your Archicad version does not give is listed in the manifest's
`notes`, never guessed.

Archicad is a trademark of Graphisoft SE. This project is not made, endorsed or supported by Graphisoft.

## Use

1. Open the project in Archicad (24 or later). Optional: install the free Tapir add-on for the project name and the
   storey list.
2. Make a publisher set named **CadCraft bundle** once (Navigator › Publisher Sets: the 3D view as IFC with your translator, every layout as PDF, every layout as DWG; files on disk, flat, named by layout number): the whole model as IFC, every layout as PDF
   and as DWG.
3. Run:

```
python archicad_bundle.py --probe --out <folder>     # first time: which API commands your Archicad answers (probe.json)
python archicad_bundle.py --out <folder> --translator "IFC4 Reference View"
```

Options: `--port` (default: the first JSON API port that answers from 19723), `--publisher-set <name>`, `--no-publish
--files <ifc> <pdfs…> <dwgs…>` (pack files you exported by hand), `--name`, `--kind project|archive|template`.

**"No IFC file was published"?** The script asks Archicad to publish the set into a temporary folder, then into a folder beside the bundle, and
watches each for `--wait` seconds (default 20) in case the files arrive late. The message lists the file types the set did write and
Archicad's own answer. If the set keeps its own destination (its *Save to* folder in the Publisher Set settings), run again with
`--publish-dir <that folder>`: the set is then published without an output path and the files that appear there are packed. The IFC
must be a plain `.ifc` (not IFC zip or IFC XML).

Open `<project>.ccbundle.zip` in BimCraft (Choose a file, or drop it).

## Format

`cadcraft-project-bundle` version 1: see `FORMAT.md` (the same text as CadCraft's `docs/spikes/archicad-bundle.md` § 1–2).

## Tests

`node test/test-exporter.mjs` runs the exporter against `test/fake_archicad.py`, a stand-in JSON API whose answers follow
our reading of Graphisoft's reference (not a recording of a real Archicad), and checks the bundle with BimCraft's reader.
The real check is the `--probe` run on a machine with Archicad.

## License

Apache-2.0 (`LICENSE`).
