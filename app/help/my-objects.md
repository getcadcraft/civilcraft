---
title: Your own objects in CivilCraft
summary: Keep objects in a private list that only you can see, find them again in CivilCraft, and save one back out as an object file.
section: tasks
order: 63
keywords: library, my objects, private objects, object file, item.json, library folder, shared folder, synced folder, no sign-in
---

## What you'll do

My objects is your own list of Library objects. Only you (and staff, for takedowns) can see it. CivilCraft lists them and keeps them for you; {{ui:Save the file}} gives one back as an object file that another app's Library takes.

## Steps

1. Open {{ui:Edit}}, then {{ui:More}}, then {{ui:My objects}}.
2. If it asks, choose {{ui:Sign in to the library}} and approve the sign-in in the window that opens. The sign-in lasts for this browser session.
3. To add an object, choose {{ui:Keep a file}} and pick an object file (`.json`, the file an object is saved as in the Library). Pick several at once to keep them together.
4. Search by name, maker or model, and read the object's drawing, maker, model and version on its card.
5. Choose {{ui:Save the file}} on a card to download the object as `<name>.item.json`.
6. To take an object out of the list, choose {{ui:Remove}} and confirm. The number above the list shows how many you keep.

## What {{ui:Save the file}} does

CivilCraft has no place of its own to put a Library object on a plan, so {{ui:Save the file}} hands the object back as an object file. Open that file in an app that places objects (CadCraft, BimCraft, ModelCraft, PartCraft) under {{ui:Files}} in its Library panel.

## Folders and keeping a folder on this computer

Sort your objects into folders (up to four levels): choose {{ui:New folder}}, then drag an object or a folder onto a folder row, or use {{ui:Move to}} on a card. {{ui:Rename}} and {{ui:Remove folder}} work on a folder; removing a folder moves its objects up one level and deletes none. Search looks through every folder. Folders are saved on your account, so they show in every app that has My objects.

On a folder, {{ui:Keep on this computer}} stores its object files in this browser, with a mark that shows the room taken. With no connection the kept folders still list and their objects can still be used. {{ui:Refresh}} brings in changes and {{ui:Stop keeping}} frees the room. If the browser has no room or refuses to store files, nothing is stored and the panel says so.

## A library folder, with no sign-in

CivilCraft can also keep your own objects as files in a folder you choose, with no sign-in. Put the folder somewhere a sync program or a shared drive already copies, and your other computers see the same objects. This works in Chromium-based browsers (Chrome, Edge) and in the desktop app; where a browser cannot open a folder, the button is not shown.

1. In {{ui:My objects}}, choose {{ui:Choose a library folder…}} and pick the folder. Its objects are listed at once, under the folder's name, with its own folders up to four levels.
2. Use, search, {{ui:Save the file}}, {{ui:Move to}}, dragging onto a folder, {{ui:New folder}}, {{ui:Rename}} and {{ui:Remove folder}} work as they do for account objects. Here the folders are real folders, and {{ui:Remove}} on a card deletes that file (it asks first).
3. {{ui:Keep a file}} writes the object into the folder, named after the object. It never writes over a file: a second one is named `name (2).item.json`.
4. {{ui:Refresh}} reads the folder again; it is also read each time the panel opens.
5. The folder is remembered in this browser. On a later visit the browser may ask for permission again: choose the folder's line once. {{ui:Stop using this folder}} forgets it and deletes nothing.

With the folder open and the library signed in, both lists show, each card is marked {{ui:Folder}} or {{ui:Account}}, and {{ui:Keep a file}} asks where to keep it.

Know what the folder does and does not do:

- A sync program copies the folder; the panel itself does not sync anything.
- When two computers change the same object at once, the sync program leaves a second copy. It is listed with the mark {{ui:a copy left by a sync program}}; nothing is merged or deleted for you.
- Up to 2,000 objects are listed and a file may be up to 2 MB. Files beyond that are counted as not listed, and other `.json` files are counted as skipped. They are left as they are.
- Anyone who can open the folder can read and change the files in it.
- Renaming or removing a folder here moves the object files only. Other files stay where they are, and the panel says how many folders stayed. In the desktop app, a folder left empty is not listed.
- {{ui:Keep on this computer}} belongs to account folders only; it is not offered for the folder you chose.
- Each app remembers its own folder. Choose the same one in another app to see the same objects there.

## Good to know

- Account objects stay on your account, not in the project file you are working on.
- {{ui:Sign out of the library}} forgets the sign-in in this browser tab.
- Account objects kept in one app are there in every app that has My objects.
