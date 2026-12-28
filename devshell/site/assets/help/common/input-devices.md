---
title: Use a trackpad, 3D mouse or controller
summary: Set what a trackpad, your mouse's side buttons, a pen, finger taps, a 3D mouse, a game controller or a MIDI controller does, for every app or for one app.
section: tasks
order: 95
keywords: trackpad, touchpad, two fingers, pinch, scroll, mouse, side button, back button, forward button, tilt wheel, pen, stylus, eraser, tap, 3D mouse, space mouse, 6 axis, game controller, gamepad, joystick, MIDI, knob, fader, pad, input device, customize, assign
---

## What you will learn

How to choose what each of your input devices does in the app. The settings are in {{ui:Settings}} › {{ui:Global}} › {{ui:Input devices}}, one card per device. Until you change something, every device works as it did before.

## Every app, or only this app

At the top, {{ui:These settings are for}}:

- {{ui:Every app}} (the start): what you set applies in every app that has no settings of its own.
- {{ui:Only}} this app: the app takes a copy of the shared settings and keeps its own from then on. Change them here without touching the other apps.

Choose {{ui:Every app}} again to drop this app's own settings and go back to the shared ones. The settings are kept on this device, in every app window and in the desktop app's apps.

## Trackpad

- {{ui:Two-finger scroll}}: {{ui:What the app does}}, {{ui:Pan the view}}, {{ui:Zoom}} or {{ui:Orbit (3D views)}}.
- {{ui:Pinch}}: zoom, as the app does, or {{ui:Nothing}}.
- {{ui:Speed}} and {{ui:Reverse the direction}} apply when you have chosen pan, zoom or orbit.

The app tells a trackpad from a mouse wheel by the way it scrolls, so a mouse wheel keeps doing what it does.

A mouse that scrolls smoothly (many small steps, as a trackpad sends) counts as a trackpad here. If its wheel moves the view and does not zoom, set {{ui:Two-finger scroll}} to {{ui:Zoom}}; tick {{ui:Reverse the direction}} if it then zooms the wrong way.

## Mouse buttons

- {{ui:Back side button}} and {{ui:Forward side button}}: run any command, such as Undo and Redo, or {{ui:Fit everything in view}}. A side button set to a command no longer takes the browser back a page.
- {{ui:Wheel tilted sideways}}: what the app does, pan the view, or nothing.

The wheel's zoom direction and which buttons pan or orbit are in the app's own tab, under {{ui:Menus, keys and mouse}}.

## Pen and finger taps

- {{ui:Side (barrel) button}}, {{ui:Second barrel button}} (on pens with two; it reaches the browser as a middle, Back or Forward button) and {{ui:Eraser end}}: what the app does, {{ui:Nothing}}, or any command, run once for each press.
- {{ui:Two-finger tap}} and {{ui:Three-finger tap}} (they start as Undo and Redo): any command, or {{ui:Nothing}}.

Palm rejection and what your fingers do once you use a pen stay under {{ui:Pen and touch}}.

## 3D mouse

Choose {{ui:Connect a 3D mouse}} and pick it in the browser's list; the browser remembers it for this site. Then push, lift, tilt and twist the cap to move the view under the pointer:

- Each movement ({{ui:Push left and right}}, {{ui:Push forward and back}}, {{ui:Lift and press}}, {{ui:Tilt forward and back}}, {{ui:Tilt left and right}}, {{ui:Twist}}) can pan, zoom, orbit or do nothing, and {{ui:Reverse}} turns it round.
- {{ui:Speed}}, {{ui:Dead zone}} (how far the cap moves before anything happens) and {{ui:Only the strongest movement at a time}}.
- Each button runs a command or fits the view.

A 3D mouse needs Chrome or Edge in the browser.

## Game controller

Plug in a controller and press any button so the browser shows it to the app. The sticks pan, orbit or zoom; the triggers zoom in and out; every button can run a command. {{ui:Speed}}, {{ui:Dead zone}} and {{ui:Reverse up and down on the sticks}} are there too.

A real controller works as soon as its sticks are at rest. Some keyboards, receivers, headsets and drawing tablets also report themselves as a game controller, with a stick held to one side. A stick or trigger that has not been at rest since it connected is ignored, and a device that does not use the usual controller layout moves nothing until one of its buttons is pressed. The {{ui:Game controller}} card names what your system reports and says why it is idle; untick {{ui:Use it}} to ignore it altogether.

## MIDI controller

Choose {{ui:Connect MIDI}}. Then, for each control: pick what it should do under {{ui:Add a control for}} (a knob or fader pans, zooms or orbits; a pad or key runs a command), choose {{ui:Learn it}}, and turn the knob or press the pad. Each learned control is listed, with a button to remove it. MIDI needs Chrome or Edge in the browser.

## Share your settings

{{ui:Export}} saves the settings shown as a file; {{ui:Import}} reads one back (settings this version doesn't know are left out, and you're told how many). {{ui:Back to the defaults}} undoes every change for the settings shown.

## Not built yet

A wheel dial (such as the ones on Windows) and the desktop app's own drivers for 3D mice are not supported yet. A 3D mouse, controller or knob moves the view only in apps that have handed their views over; their buttons work everywhere.
