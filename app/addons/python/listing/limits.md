A script can do what the app's tools can do, and no more: the functions are the tools the app offers to assistants, with their limits and their messages. It can change, save and export the open file, so read a script you did not write before you run it.

Python is the standard library only: no third-party packages, no way to add them. A script has no files on your computer, no network and no access to the page. A run of the editor starts a fresh interpreter, so nothing carries over from one run to the next except what the script changed in the app; the Notebook's cells share one interpreter until Stop, a limit or a reload ends it.

It needs a recent Chrome or Edge (version 137 or newer), because it relies on WebAssembly stack switching; other browsers show a plain message instead of running. The first run needs a connection to fetch the runtime (about 7 MB), later runs use the browser's copy, and Studio carries it. Keep Python on this device, or Save for offline with this add-on on, makes it work with no connection. A script is stopped after two minutes or five million lines. Python is slower than the app's own code, and a script that makes thousands of calls takes the time those calls take.

In ModelCraft, MarkupCraft, TakeoffCraft, CivilCraft and DetailCraft each change a script makes is its own undo step. The script cannot yet be kept inside the file: save it as a `.py` file, or in Scripts (kept in this browser). A plug-in folder is read as text and runs only when you press a button or type a command; read a folder you did not write before you add it. The package for outside programs needs Node 20.19 or newer and a running Studio (or a folder it may touch); it is a file you download, not something published to a package index.

This is an aid for doing your own work faster. It does not check the work, and it is not an approval: you stay responsible for what a script changes.

Lua scripts have no `io`, no `os` beyond the clock and date, and no packages. Record steps, Step, Run to cursor and the plug-in folder are for Python only. Lua needs a connection the first time (the engine is about 1 MB), unless Save for offline kept it.

The Notebook is Python only and is kept in this browser, one per app, or in its own `.ccnb.json` file; it is not kept inside the model file. It has no cells that ask an assistant, does not read or write other programs' notebook files and does not show a cell as a node in a graph.
