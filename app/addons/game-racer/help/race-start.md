---
title: Blueprint Racer: drive your own drawing
summary: A racing game for fun. A closed outline in your drawing becomes the circuit; drive it from the driver's seat or from behind the car, alone against the clock or against rivals, with a keyboard, gamepad or racing wheel. Draw the line you drove back into the drawing, or put the race on a new sheet.
section: start
order: 1
keywords: racer, race, game, fun, car, circuit, track, lap, ghost, time trial, wheel, gamepad, hills, elevation, sheet, add-on, RACE, RACEMAP, RACEPATH, RACESHEET
---

## What you'll do

1. Switch the add-on on in {{ui:Settings}} › {{ui:Add-ons}}, then press the **Racer** button in the toolbar, or type {{cmd:RACE}}.
2. Pick a **mode**, a **circuit**, the laps, the rivals and the difficulty, and choose **On the drawing** (the game is drawn on a canvas laid exactly over the drawing area) or **In a window**.
3. Press **Race**. Your drawing is the circuit: a closed outline becomes the road. A drawing with no outline gets a demo circuit drawn into it for you (one {{cmd:UNDO}} takes it out).
4. Wait for the lights. {{ui:Esc}} pauses, and the window comes back with **Resume**.
5. When the race ends, press **Draw my line here** or **Put my race on a sheet**.

## Modes

- **Race against rivals**: you start on the back of the grid with up to seven rivals; the first to finish the laps wins. Rivals follow the road, brake for corners, go to the inside, and move over for a car in the way.
- **Time trial**: you alone. The ghost of your best lap drives with you from the second lap, and the figure next to your time says how far ahead or behind your best you are.

## Race the people in a TeamWork session

In a TeamWork session, everyone has the same drawing, so everyone gets the same circuit. Each person switches the add-on on and opens {{cmd:RACE}}.

1. Tick {{ui:Race the people in this session (TeamWork)}}. The names of the people who are ready show under it.
2. One of you chooses {{ui:Start for everyone ready}}. Their laps and circuit are used; your camera, look and controls stay yours.
3. The lights count down in every window, and each window times its own car.

There are no computer rivals in a shared race, and the cars pass through each other. Pausing stops only your car. View-only guests cannot race, and the host can turn add-ons off for the session. A shared race never draws into the file: with no closed outline, a demo circuit is driven from memory.

## Controls

| Key | What it does |
|---|---|
| W or Up | Gas |
| S or Down | Brake; when stopped, reverse |
| A D or Left Right | Steer (the wheel turns gradually, as a real one does) |
| Space | Handbrake: slide the tail round a corner |
| C | Camera: the driver's seat, or behind the car |
| Tab | Top-down, laid over your real drawing |
| R | Back on the road where you are |
| M | Show or hide the minimap |
| P or Esc | Pause |

## Gamepad or racing wheel

Controllers are **ignored until you tick "Use a gamepad or wheel"**, so a plugged-in wheel or pedals can never steer by accident. A **gamepad** uses the left stick, the triggers for gas and brake, and button A or X for the handbrake. For a **wheel and pedals** choose "Wheel and pedals": the settings show every axis of the controller live, so you can see which number moves when you turn the wheel or press a pedal, and pick the steering, throttle and brake axes. Most wheels report a released pedal as -1; if yours reports +1 or 0, say so under "Pedals released at".

## Make your own circuit

Draw a closed polyline (or a circle) on the layer `RACE-LINE`, or simply draw any closed outline: the biggest one is used. The way you drew it is the way you drive, and its first point is the start line. Corners are rounded for you. The longest side of the outline plays as 420 meters, whatever units the drawing uses.

If the points of your polyline have **heights** (a 3D polyline, or a road drawn from an alignment), the circuit has hills: the car slows going up and runs going down, and the camera rises and falls with the road. {{cmd:RACEMAP}} draws a demo circuit (Flow, Stadium, Hairpins, Hills, Oval, Blocks, Meander or Summit) with its centerline, its road edges and a start line, so you can see how it is made and change it. The road width is a setting.

## Your race on paper

- {{cmd:RACEPATH}}, or **Draw my line here**, puts the line you drove (your best lap when you have one) into the drawing in three colors of speed, red slow, yellow medium, green fast, with a ring where you started braking.
- {{cmd:RACESHEET}}, or **Put my race on a sheet**, adds a new A3 sheet with the circuit, every car's line, numbered corners, the results, your lap times and a speed trace along your best lap, and opens it. One {{cmd:UNDO}} takes the sheet away again.

## Good to know

This is a game, made for fun and to show what an add-on can do: the cars, rivals, rules and circuits are our own, and none is a copy of a real circuit or game. Everything runs in the page and nothing is sent anywhere. The drawing is only changed when you ask, or when you start a race in a drawing with no outline.
