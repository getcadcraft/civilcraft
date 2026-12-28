---
title: Let an AI assistant work with your site
summary: Turn on assistants in Settings so an assistant on your computer can read the open site (points, surfaces, volumes, profiles, parcels), add survey points, save and export LandXML or DWG, through CadCraft Studio. Off until you turn it on.
section: tasks
order: 60
keywords: ai, assistant, mcp, script, automation, studio, points, elevation, station, offset, alignment, volume, cut, fill, profile, parcel, landxml, dwg, usd, folders, permissions, disconnect, activity, suggest, suggestions, kept suggestions, drafts, reopen, closed the app, come back later, ask box, thinking depth, auto, low, medium, high
---

## What you will learn

How to let an AI assistant (any assistant that speaks MCP) work with the site you have open, what it can and cannot do, and how to stop it.

## What an assistant can do in CivilCraft

| It asks for | What it gets | Needs |
|---|---|---|
| The site | Name, units, coordinate system, point groups, alignments, surfaces, pads, parcels and pipes | Read |
| Survey points | Number, easting, northing, elevation and description, by group, by description or inside a box | Read |
| Surface elevations | The existing ground (or the graded surface) at any points it names | Read |
| Stations and offsets | The station and offset of points along an alignment, or the coordinates and ground elevation of stations | Read |
| A profile | Ground, design profile and graded surface elevations along an alignment, every so many feet or meters | Read |
| Cut and fill | Volumes between the existing ground and the graded surface (each pad and corridor too), or between the ground and a level | Read |
| Parcels | Corners, area (with acres or hectares), perimeter and the legal description | Read |
| A selection | The points it names are selected on the plan, as if you had picked them | Edit |
| New survey points | Points added with the numbers it gives, or the next free ones. Each call is one step you can undo | Edit |
| Save | CivilCraft's own {{ui:Save}} | Save |
| LandXML or DWG | The same files as the {{ui:LandXML}} and {{ui:DWG}} buttons | Export |
| The site in 3D | OpenUSD (.usdz, .usda or .usdc) of the ground, graded surface, pads and pipes, as the 3D view exports it | Export |
| Plants and the plant schedule | Plants found in the plant list by any name, and the plant schedule's counts | Read |
| Planting and grading | Plants, a bed or a hedge placed, or a platform, berm, swale or grading area added, each one step you can undo, with its cut and fill | Edit |
| An irrigation check | Each zone's flow, the pressure needed at its valve and at the supply, the worst-case head, run times, problems and the bill of materials, as a calculation aid that an irrigation designer checks | Read |

It works with the site that is open. In Studio it can also save and export into folders you choose (below); without a folder its files download as the buttons' do.

## Turn it on

Assistants reach CivilCraft through CadCraft Studio on your computer; the plain browser has no way in.

1. Open {{ui:Settings}} and choose the **CivilCraft** tab.
2. Under **Assistants**, tick **Let AI assistants and scripts use CivilCraft**.
3. **Read** is ticked for you. Tick **Edit**, **Save** or **Export** only when the assistant needs them.
4. To let it save and export into a folder, choose {{ui:Add a folder…}} under **Folders it may use** and pick the folder in Studio's dialog. {{ui:Remove}} takes it back at once; any other path is refused.
5. Connect the assistant in Studio (Studio shows the address and the settings to paste into it).

## While an assistant is connected

A note at the top of the right panel says which assistant is connected and what it can do. Click {{ui:Disconnect}} to end its session at once; it has to connect again to continue.

**Activity**, under **Assistants** in Settings, lists every call the assistant made, newest first, with whether it worked.

:::tip
Ask in plain words, for example "what is the ground elevation every 50 feet along Main Street?", "how much cut and fill do the pads need?" or "add a control point at these coordinates". The assistant reads the site and answers, or makes the change as one step you can undo.
:::

## The Ask box: how deeply it thinks

The four levels are in the lab build (0.17). Open the Ask box with the speech-bubble button in the app bar; the buttons show under the question when your own model answers.

When your own model answers the Ask box (your key, or a model on your computer), four buttons sit beside {{ui:Ask}}: **Auto**, **Low**, **Medium** and **High**. Auto is the start value, and the box remembers your choice in this browser, for each app on its own. A choice of Quick you had made before is now Low, and Thorough is now High.

- **Auto** asks the model for nothing about thinking: it uses its own default. Your own step limit applies.
- **Low** keeps a question to at most 6 tool steps, **Medium** to at most 10 (or your own limit when that is lower), and each asks the provider for its low or medium level of thinking where the model has levels.
- **High** asks for the high level, uses your own step limit, may take up to five minutes. This app has no picture tool, so after a change the box says the result was not checked by sight.
- **What it costs.** Thinking uses extra tokens: up to about 2,000 a call for Low, 8,000 for Medium and 24,000 for High. The limits count this in the worst-case cost before each call, and the line under the buttons says it. A model that refuses the setting is asked again without it, and a model on your computer is never sent it.

## Let it only suggest (in the lab)

To check an assistant's changes before they are made, open the {{ui:Suggestions}} panel (search commands for "Suggestions" if its button is not in the top bar) and, under **In this file**, choose **Assistants may only suggest here**. The file needs to have been saved. Its changes then wait in the panel until you accept or reject them.

What you have not decided is kept in this browser, not in the file, and offered again when you open the file: **Bring back** lists it as waiting and **Discard** removes it. It is kept for 30 days, for up to 20 files; a file never saved keeps none.

## Without opening CivilCraft

The CadCraft file server for assistants (`npx @getcadcraft/mcp`) and the `cadcraft` command line open saved CivilCraft projects (`.civilcraft`, or an older `.civilcraft.json`) and points files with CivilCraft's own code, no window: the same reading tools, adding points, saving the project, LandXML and the site in 3D as OpenUSD. `cadcraft convert site.civilcraft.json site.xml` writes LandXML from the command line. Opening LandXML, the DWG export and the Landscape workspace's tools still need the CivilCraft window.

## Turn it off

Untick **Let AI assistants and scripts use CivilCraft**. Every assistant is disconnected straight away, and the setting is kept for next time.

## Ask from a Python notebook cell (in the lab)

With the Python scripting add-on, the **Notebook** tab of the Python panel has **Ask cells**. Press **Ask**, type a question and press the play button (or Ctrl+Enter). The question goes where your Ask box questions go and shows there with the others. The answer stays under the cell and is saved with the notebook.

1. Set up the Ask box first: your connected AI app, or your own AI key or a local model (**Settings**, **Assistants**, **Ask box**). With none set up, the cell says so and nothing is sent.
2. Tick **Send the project summary with the question** to send the summary of the open file with your words. **Insert project summary** adds the same lines as a text cell.
3. The cell shows that it is waiting. After two minutes the notebook goes on; a later answer still shows while the page is open. **Stop** ends the wait, and Python starts again with no names.

The assistant works under the same permissions as in the Ask box, so it can change the open file if you allow that. What it changes is undone separately from what your code cells change. The add-on asks for a permission to use your assistant, listed in Settings under **About this add-on**. The Notebook topic in the add-on's own help has the rest.

**Charts, graphs and a model on your computer (in the lab).** A table result in the notebook can also be shown as a line, bar, scatter or pie chart (**Show as: Table | Chart** under the table), and **Show as graph**, beside a code cell's run button, draws the cell's steps and the names passed between them. With the **Your own AI key** add-on in a browser, Ask cells can be answered by a model server on your own computer: choose **A model server on this computer** when you set it up, then **Find models**. No key is asked. The server must allow calls from a web page. The Notebook topic has the steps for charts and graphs.

## Start with what it can do, and long jobs

Before it begins, an assistant connected through Studio can ask for an overview: which apps are open and taking assistants, what you allowed in each, what each app's tools can read, change, save or export (one line on each), which of them only check, the units the app works in, the ready-made workflows that go with it, and which tools go together (for example: try a change with a preview first, then run a check). It is made from what the apps and your allowed add-ons offer right now, so it is never out of date.

The assistant also hears when that list changes. When you open an app, switch assistants on or off, change what is allowed, or allow or take back an add-on's tools, an assistant connected with Studio's connect command is told within a few seconds and asks for the new list by itself. One that connects by address and token sees the change the next time it asks.

Long jobs say how far they are and can be stopped. When an assistant gives up waiting for a long call, Studio stops waiting too and tells the app to stop. A change that is already being made is finished, never left half done, so it is still one step you can undo. The progress notes reach assistants that run the command-line server; through Studio they do not yet.

## For programmers: the address, the token and the messages

A program of your own can connect to CivilCraft through **CadCraft Studio** on the same computer, with plain HTTP. No window of CivilCraft is needed beyond having it open in Studio with assistants turned on.

- **The address and the token.** Open Studio's home window and go to **Connect your AI**: it shows the address (it looks like `http://127.0.0.1:47615/mcp`, only your own computer can reach it) and the token, with a Copy button. **New token** makes a new one and disconnects every program. Send the token in every request as `Authorization: Bearer <token>`; never put it in the address.
- **Asking: POST.** Send JSON-RPC messages (the Model Context Protocol) to the address with POST. First `initialize`: the answer carries the `Mcp-Session-Id` header; send it with every later request. Then `tools/list` and `tools/call` as an assistant would.
- **Listening: GET.** A GET to the same address with `Accept: text/event-stream` and your `Mcp-Session-Id` opens a stream that stays open. Studio sends a comment line every 15 seconds so you can tell it is alive. The stream ends when you send DELETE for the session, when you press **New token** or when Studio stops. Opening a second stream for the same session closes the first. Without a session the answer is 405.
- **The messages.** Each change is one event whose `data:` line is a JSON-RPC notification, method `notifications/cadcraft/changed`, with these `params`:

| Field | What it is |
|---|---|
| `seq` | A number that only goes up. Keep the last one you saw. |
| `app`, `file` | The app (`civilcraft`) and the file it shows. |
| `kind` | `added`, `changed`, `deleted`, `drag`, `selection`, `opened`, `saved`, `closed`, `undo` or `redo`. |
| `ids` | The ids of what changed, when the app can say (up to 50). |
| `step` | The name of the undo step, when there is one. |
| `final` | `true` on the last `drag` notice of a drag. While a drag goes on there is at most one notice every 250 ms. |
| `at` | When it happened (date and time, UTC). |

- **What you do by hand.** Clicking or picking something sends a `selection` notice with its ids. Dragging something so that the file changes sends a `drag` notice with `final: true` when you let go. Moving or turning the view, or a box selection, sends no `drag`.
- **Choosing what you get.** Call the tool `changes_watch` with `kinds` and/or `apps` to hear only those; call it with nothing to hear everything again.
- **After a break.** Call `changes_since` with the last `seq` you saw. It returns the notices of the last five minutes after that number, with `missed: true` when older ones were already dropped: then read the file again with the app's read tools.

Python (no packages to install):

```python
import json, urllib.request
URL, TOKEN = "http://127.0.0.1:47615/mcp", "paste-the-token-here"
def call(body, sid=None, accept="application/json"):
    h = {"Authorization": "Bearer " + TOKEN, "Content-Type": "application/json", "Accept": accept}
    if sid: h["Mcp-Session-Id"] = sid
    return urllib.request.urlopen(urllib.request.Request(URL, json.dumps(body).encode(), h))
hello = {"protocolVersion": "2025-11-25", "capabilities": {}, "clientInfo": {"name": "my-script", "version": "1"}}
sid = call({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": hello}).headers["Mcp-Session-Id"]
call({"jsonrpc": "2.0", "method": "notifications/initialized"}, sid)
req = urllib.request.Request(URL, headers={"Authorization": "Bearer " + TOKEN,
                                           "Mcp-Session-Id": sid, "Accept": "text/event-stream"})
for line in urllib.request.urlopen(req):              # stays open: one line per piece of the stream
    if line.startswith(b"data:"):
        p = json.loads(line[5:])["params"]
        print(p["seq"], p["app"], p["kind"], p.get("ids"))
```

JavaScript (Node 18 or later):

```js
const URL = "http://127.0.0.1:47615/mcp", TOKEN = "paste-the-token-here";
const head = { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json", Accept: "application/json" };
const post = (body, sid) => fetch(URL, { method: "POST", headers: sid ? { ...head, "Mcp-Session-Id": sid } : head, body: JSON.stringify(body) });
const hello = { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "my-script", version: "1" } };
const sid = (await post({ jsonrpc: "2.0", id: 1, method: "initialize", params: hello })).headers.get("mcp-session-id");
await post({ jsonrpc: "2.0", method: "notifications/initialized" }, sid);
const stream = await fetch(URL, { headers: { Authorization: "Bearer " + TOKEN, "Mcp-Session-Id": sid, Accept: "text/event-stream" } });
const text = new TextDecoder();
for await (const piece of stream.body) {               // stays open: pieces arrive as things change
  for (const line of text.decode(piece).split("\n")) {
    if (line.startsWith("data:")) { const p = JSON.parse(line.slice(5)).params; console.log(p.seq, p.app, p.kind, p.ids); }
  }
}
```

Change notices come from CivilCraft's tools (an assistant's edit) and from the undo steps you make by hand. The stream needs Studio 0.14 or later.

## For programmers: pictures of the window and pressing controls (in the lab)

An assistant or a script can also work CivilCraft's own window, as you would with a mouse and keyboard. This has its own switch in Settings, under Assistants: **Press buttons and take pictures of the window**. It is off until you tick it, and it is as strong as sitting at the keyboard: a pressed button or a typed command can edit, save and export, whatever the other boxes say. While it is off, each of these calls is refused and the answer says how to switch it on. No call can reach the Assistants switches themselves.

The calls go the same way as every other tool (`tools/call`, or `tools.call` on the control channel):

| Tool | What it does |
|---|---|
| `ui_list` | The app's commands and the controls on screen, each with an id, its kind, its label and its state. `filter` narrows the list. |
| `ui_run` | Starts a command by name: `{"command": "line"}`. |
| `ui_type` | Answers what the running command asks, for example `{"text": "0,0"}`. With an `id` it fills that box. Enter is pressed unless `enter` is `false`. |
| `ui_press` | Clicks a control: `{"id": "..."}` with an id from `ui_list`. |
| `ui_screenshot` | A PNG of the whole window (`"window"`), the drawing or model view (`"view"`), or one panel or control by its id. The browser does not ask to share the screen. |

The picture is drawn from the page itself, so a few things can differ from what is on your screen: pictures from other web sites and some decorations may be missing.

Each of these calls is listed in {{ui:Activity}} with the others. A project rule that narrows what assistants may do also takes this permission away. In the lab: the switch reaches CivilCraft in CadCraft Studio with a later Studio build, and Studio run with no display cannot be started with this permission.

## Several calls at once (in the lab)

An assistant can send up to 50 independent tool calls in one request with the `batch` tool. Each call is checked and answered on its own, as if it came alone: the same permissions, the same question before a save or an export, its own line in the activity log and its own undo step. The calls run in order, and none can use another's answer. A call that fails does not stop the others (unless the assistant asks the batch to stop at the first error), and nothing is taken back. One answer carries at most 12 pictures and about 4 MB, or about 60 KB through the connector for assistants outside the browser, which also starts no new call after 45 seconds. The calls whose results do not fit still run, and the assistant is told to ask for those alone.

## See also

- [Recipes for AI assistants](common:assistants-recipes): worked examples, each with the tools it calls.
- [Lay out a horizontal alignment](topic:alignment)
- [Build and refine the surface](topic:build-surface)
- [Select, copy and paste survey points](topic:copy-paste-points)
- [CivilCraft settings](topic:settings)
