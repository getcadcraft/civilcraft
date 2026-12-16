---
title: Python scripting
summary: Write a short Python script, press Run, and it works the app through the same functions the app offers to assistants: read, edit, save and export.
section: reference
order: 40
keywords: Python, script, scripting, console, cadcraft module, tools, automation, run, stop, undo
---

## What it is

The Python scripting add-on puts a **Python** panel in CivilCraft: a code editor, a console, and a list of the functions your script can call. Add it from the Library, then switch it on under Settings, Add-ons.

A script starts with one line:

```python
import cadcraft as cc
```

After that, `cc` holds one function per tool CivilCraft offers to assistants. A function takes keyword arguments and returns plain Python data: a dict, a list, a number or a string. `cc.tools()` lists the functions with their group (read, edit, save, export) and a one-line description, `cc.app` is the app's name, and `help(cc.name)` shows what one function does and which arguments it takes. Press **Tools** in the panel to search the list; clicking a function inserts a call.

If a tool refuses or fails, the function raises `cadcraft.ToolError` with the tool's own message. Arguments are checked against the tool's description before it runs, so a wrong or missing argument is refused with a plain message and the line it was on.

## Run, Stop and undo

- **Run** (F5) runs the whole script. **Run selection** (Ctrl+Enter) runs only the selected lines.
- **Stop** ends the script at once, even in the middle of a loop.
- A script runs only when you press Run. It never runs when a file opens, when you switch the add-on on, or by itself.
- Each edit the script makes is its own undo step in CivilCraft, so undo as many times as the script made changes.
- A script that runs for more than two minutes, or more than five million lines, is stopped.
- Errors show in the console with the line number; click the number to go to the line.

You can open a `.py` file into the editor and save the script as a `.py` file. The editor remembers your last script in this browser; to keep several, use **Scripts**.

## Scripts as buttons, with a form

Press **Scripts** in the panel, then **Save this script**. Give it a name and, if you like, tick **Show it as a button in the toolbar**: the button appears in a Python group at the end of the toolbar of CivilCraft and runs the script when you press it. The script is kept in this browser (not in the file), up to 100 scripts; **Edit** puts one back in the editor, and the bin deletes it.

The first comment lines of a script say what it is:

```python
# button: Make a plate
# icon: bi-square
# tip: Draws a plate with a hole
# input width: number(1..500) = 100 | Width in mm
# input kind: choice(plate, tube) = plate | Kind
# input name: text = Plate | Name
# input solid: bool = yes | Make it solid
# input count: integer(1..10) = 3 | Copies
import cadcraft as cc
print(cc.inputs['width'], cc.inputs['kind'])
```

Each `# input` line is one field of a small form that opens before the script runs, with Run and Cancel. The types are `number`, `integer`, `text`, `bool` and `choice(a, b, c)`; a range such as `(1..500)` is checked before the script starts, and the form remembers your last answers while the page stays open. The answers reach the script as `cc.inputs`, a dictionary with the names you gave. A script with no `# input` lines runs at once. The same form opens when you press Run on a script that has inputs. If an input line cannot be read, the console says which, and the script does not run.

## Plug-in folders

Press **Scripts**, then **Plug-in folder** and pick a folder of Python files. Each file with a `# button:` or `# command:` line is added as a script of this add-on: a toolbar button, a command, or both. A file with neither (a helper) is skipped, and the console lists what was skipped and why. Picking a folder runs nothing, and the files are only read as text, at most 50 files of 100 KB each.

A `# command: PLATE` line (capital letters, digits and underscore) makes the script a typed command in CadCraft, PartCraft and the other apps that have a command line; where an app has none, or the name is already taken (a built-in, a LISP routine, another add-on), the script keeps its button and its place in the Scripts box. A plug-in cannot replace a command.

A plug-in is a script, nothing more. It runs in the same sealed Python as any script: the standard library, the app's tools through `cadcraft`, no files, no network, one undo step in the apps that group runs. It starts only when you press its button, type its command or press Run. Read the files of a folder you did not write before you add it, as you would any script: through the tools it can change and save the open file. **Remove** takes a folder's scripts away again.

## With no connection

The Python runtime is two files, about 7 MB over the network once. There are three ways to have it with no connection:

- **CadCraft Studio** carries the runtime in the app. Scripts run with no network at all.
- **Keep Python on this device** (the button under the console): fetches the runtime now and keeps it in this browser, so later runs need no connection. **Forget it** removes it again.
- **Save for offline**: with this add-on switched on, the app's saved offline copy includes the runtime.

If you run a script with no connection and the runtime is not on the device, the console says so and says what to do.

## From a Python program outside the app

**Download cadcraft.py** (under the console) gives you one file, standard library only, with the same `cadcraft` functions for a batch job, a server or another pipeline. It starts CadCraft's own `cadcraft-mcp` program (Node 20.19 or newer, or `npx`) and talks to it over standard input and output:

```python
import cadcraft
cc = cadcraft.connect_studio()          # CadCraft Studio must be open on this computer
# or, with no window, on a folder: cc = cadcraft.connect(root='~/Drawings', allow=['read', 'edit', 'save'])
print(cc.tools()[:5])
cc.close()
```

The function names and keyword arguments are the same as inside the app. `connect_studio()` finds the open Studio by the file Studio writes for you alone, so no token goes into your code, and Studio's Settings under Assistants decides which tools you get. `connect(root=...)` touches only the folders you name and only the permission groups you allow (read by default). A failing tool raises `cadcraft.ToolError` with the tool's own message.

## Write the script in Lua

Pick **Lua** in the Language box at the top of the panel to write the script in Lua 5.4 instead of Python. It works the same tools in the same sealed worker, with the same Run, Run selection, Stop, limits and one undo step per run. Each language keeps its own text in the editor, and the choice is remembered for the app. A `.lua` file opened in the editor switches the choice by itself.

- **Calling a tool.** `cc` is already there (or `local cc = require('cadcraft')`). A tool is one call with named values in a table: `cc.walls_add{ level = "Level 1", points = { {0, 0}, {5000, 0} } }`, or `cc.model_describe()` with none. A tool whose name is a Lua word gets an underscore (`cc.end_`). The Tools list inserts calls in this form.
- **Lists of tools.** `cc.tools()` lists the names, `cc.help('name')` tells what a tool takes, `cc.app` is the app's name.
- **Tables in.** A table with string keys is an object, a sequence is a list (1-based in Lua, 0-based in the tool), numbers stay numbers, an empty table is a list or an object as the tool asks, and `cc.null` stands for null.
- **Tables out.** The answer is a plain table: lists start at 1, a key whose value is null is left out.
- **Errors.** A wrong argument gives the tool's own message, with the script's line number, before anything is changed. A tool that fails raises a Lua error with its message; wrap the call in `pcall(function() ... end)` to go on after it.
- **Output.** `print` goes to the console.
- **Same as Python.** The Tools list, Examples, Run selection, saving a script (with `-- button:`, `-- icon:`, `-- tip:`, `-- command:` and `-- input name: type = default | Label` lines for a toolbar button and its form; a form's answers are in `cc.inputs`), Stop at once, the two-minute limit, and one Undo for a whole run.
- **Not in Lua.** Record steps (it writes Python), Step and Run to cursor, the plug-in folder (Python files only) and the PartCraft Script workspace. A Lua script has no `io`, no `os` beyond the clock and date, no `require` of anything but `cadcraft`, no `load` of compiled chunks and no way into the page.
- **The engine.** The first Lua run fetches the Lua engine (about 1 MB, once). Save for offline keeps it; Keep Python on this device does not, so Lua needs a connection the first time.

```lua
-- Four walls in a square, one call each; print shows each answer.
local corners = { {0, 0}, {5000, 0}, {5000, 5000}, {0, 5000} }
for i = 1, 4 do
  local a, b = corners[i], corners[i % 4 + 1]
  local r = cc.walls_add{ level = "Level 1", points = { a, b } }
  print(i, #r.walls)
end
```

## The sandbox

The script runs in a sealed Python, CPython's own WebAssembly build, in a separate worker. A fresh interpreter starts for every run of the editor. The **Notebook** tab (see the topic Notebook) keeps one interpreter alive between its cells, in the same sealed worker.

- It can use the Python standard library: math, json, re, statistics, itertools and so on.
- It has **no packages beyond the standard library**, **no files** on your computer and **no network**. It cannot reach anything in the page.
- Through `cadcraft` it can call every tool the app offers, so it **can change, save and export** the open file, as an assistant you allow could. Read the script before you run one you did not write.
- The first run fetches the Python runtime (about 7 MB over the network, once; the browser keeps it). The console shows the progress.

## Examples that run in CivilCraft

**1. See what is on offer**

```python
import cadcraft as cc
print(cc.app)
for t in cc.tools():
    print(t['group'], t['function'])
```

**2. Call the first read function that needs no arguments**

```python
import cadcraft as cc
import inspect
for t in cc.tools('read'):
    f = getattr(cc, t['function'])
    if all(p.default is not inspect.Parameter.empty for p in inspect.signature(f).parameters.values()):
        print(t['function'], '->', str(f())[:300])
        break
```

**3. Read the help of a function**

```python
import cadcraft as cc
first = cc.tools('read')[0]['function']
help(getattr(cc, first))
```

## Limits

- Python needs a recent Chrome or Edge (version 137 or newer): it relies on WebAssembly stack switching.
- The script is not kept inside the file yet. Save it as a `.py` file to keep it with your work.
- Output over a few megabytes slows the console; print summaries, not whole models.
