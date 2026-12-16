---
title: Notebook
summary: Work a model out step by step in Python: text cells for notes and code cells you run one at a time, each with what it gave kept under it.
section: reference
order: 41
keywords: Python, notebook, cell, cells, text cell, code cell, Markdown, run all, out of date, ccnb, outputs
---

## What it is

The Python panel of CivilCraft has two tabs: **Editor** (the script editor and console) and **Notebook**. A notebook is a list of cells on one page. A **text cell** holds your notes. A **code cell** holds Python, and what it gave stays under it: the printed text, the value of the last line, a table, or the error.

Press **Code** or **Text** to add a cell. Each cell has its own buttons to run it, run it and everything below it, move it up or down, delete it (**Undo delete** puts it back) and fold it with the caret at the right. The box at the left of those buttons switches a cell between code and text.

## Running cells

- **Run** (the play button, or Ctrl+Enter) runs one cell. **Shift+Enter** runs it and goes to the next cell.
- **Run all** runs every code cell from the top; **Run this cell and every one below it** starts further down.
- All cells share one Python: a name, a function or `import cadcraft as cc` in one cell is there for the next.
- The number at the left of a code cell is the order it ran in.
- A cell marked **Out of date** ran before its own code, or a code cell above it, was changed, moved or deleted. Run it again to bring it up to date.
- An error shows its message and line under that cell; click the line to go to it. **Run all** carries on with the other cells.
- One press of a run button is one set of changes to the model. In CivilCraft each change is its own undo step.
- **Stop**, a cell that runs for more than two minutes, or more than five million lines end the running Python. The next run starts a new one with no names, so run the cells above again.
- **Clear outputs** removes every output and run number, and Python starts again with no names.
- A cell runs only when you press its button or keys. Nothing in a notebook runs when you open it.

A list of dicts or a list of lists as the last line of a cell is shown as a table.

## A first notebook

This one works in any drawing or model and changes nothing in it.

1. Open the **Python** panel, press **Notebook**, then press **Text**. Type `# What a script can read here` and press Shift+Enter.
2. Press **Code** and type:

```python
import cadcraft as cc
readers = cc.tools("read")
print(cc.app, "has", len(readers), "tools that only read")
```

3. Press **Code** again and type:

```python
[{"function": t["function"], "what it does": t["description"]} for t in readers[:5]]
```

4. Press **Run all**. The first code cell prints one line. The second shows a table of five functions.
5. In the first code cell change `"read"` to `"edit"`, and `only read` to `edit`, then run only that cell. The second code cell is marked **Out of date**. Run it, and the table lists tools that edit.
6. Press **Save** to keep the notebook as a file.

## Notes in text cells

Text cells take a small part of Markdown: `#` headings, `-` and `1.` lists, `**bold**`, `*italics*`, `` `code` ``, blocks between three backticks and links written `[words](https://…)`. A link opens in a new tab; only web and mail addresses become links. HTML is shown as the text you typed. Click a text cell to edit it; Shift+Enter or Escape shows it again.

## Saving and opening

The notebook is kept in this browser for CivilCraft, with its outputs, and is there again after you reload the page. There is one such notebook in each app, whatever model is open. **It is not kept inside the model file.**

**Save** writes it to a `.ccnb.json` file, the add-on's own notebook format: the cells, their outputs and run numbers. **Open** reads such a file in place of the notebook on screen (**Previous notebook** brings the old one back while the page stays open). **New** starts an empty one. After opening a file or reloading, the outputs are what you saw before, but Python has no names until you run the cells again.

Long outputs are cut and say so: about 20,000 characters, 200 table rows or 30 columns per cell, up to 200 cells. A notebook too large for the browser to keep leaves out its largest outputs there and tells you; the file you save has them.

## Not built yet

- The notebook kept inside the model file.
- Cells that ask an assistant.
- Opening or saving other programs' notebook files.
- A cell shown as a node in a graph.
- Lua cells: the notebook is Python only.
