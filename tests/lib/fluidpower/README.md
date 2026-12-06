# lib/fluidpower: the fluid power engine (FX.760)

DOM-free, plain ES modules, no packages, 64-bit numbers, Apache-2.0. Written from textbooks and public facts (Merritt, *Hydraulic
Control Systems*, 1967; Manring, *Hydraulic Control Systems*, 2005; the ISO 6358 flow curve as summarised in public notes). No simulator
source was read. **An engineering aid, not an approval:** results must be reviewed by an engineer. ISO 6358 and ISO 1219 were **not read
in the original**: every number that rests on them is marked "not checked against the standard" in the catalogue below.

```
index.js             public names
circuit.js           the neutral circuit description: makeCircuit, addPart, connect, setInput, setLoad, validate, normalize, PARTS
media.js             oil and air: defaults, makeMedium, bulkEff (bulk modulus with entrained air), airDensity
flow.js              restriction laws: orifice equation, ISO 6358 flow
parts-common.js      parts that work in oil and air: throttle, check, one-way flow control, gauge, 2/2 3/2 4/2 4/3 5/2 valves, cylinders
parts-hydraulic.js   tank, prime mover, pump, relief, reducing valve, motor, accumulator, line, filter, flow meter
parts-pneumatic.js   air supply, reservoir, exhaust, regulator, quick exhaust
solve.js             compile, simulate (transient with located events), steady (operating point)
modelica-out.js      toModelica: a circuit as ONE self-contained Modelica package with the same equations (FX.761)
om-results.js        readResultCsv, readResultMat: an OpenModelica result file as the engine's result shape
om-script.js         buildMos: the .mos script of a job, strict names, quoted text
openmodelica.js      prepareJob, readJob, makePackage, studioRunner: what the OpenModelica link add-on calls (imports ../chip/run/zip.js)
driver/cc-openmodelica-run.mjs   the Node run script Studio starts (engine.run); finds and runs the person's own omc
```
Test: `node bin/test-fluidpower.mjs [--verbose] [--measure]` (181 checks, about 16 s; `--measure` also prints the size table).
Working log and decisions: `docs/fluid-power/engine.md`.

## Use

```js
import * as F from './lib/fluidpower/index.js';
const v = F.validate(circuit);          // { ok, problems }   problems name the part or net
const r = F.simulate(circuit);          // { ok, t[], series{}, units{}, events[], problems[], stats }
const s = F.steady(circuit);            // { ok, p{ net: Pa }, values{}, problems[] }   valves at their start position, pistons locked
```
`simulate(circuit, opts)` options: `tEnd`, `maxStep` (override `circuit.run`), `rtol` (default 1e-6, relative error per step),
`atolScale` (1e-8, times the state scale), `eventTol` (1e-9 s, how closely an event time is located), `minNodeVolume` (1e-6 m3, the
volume given to a junction so every node is an ODE), `maxSteps` (1e6), `init` (`'zero'` or `'steady'`). Never throws: an internal
error returns `ok: false` with a problem `engine.exception`.

## The circuit format (version 1, fixed by this file)

Plain JSON. **SI everywhere; pressures (parameters, signals, results) are GAUGE pascals** above `medium.pAtm` (absolute pressure is used
only inside the gas laws and the bulk modulus). Oil flows are volume flows (m3/s); air flows are **mass** flows (kg/s). Displacements are
m3 per radian (20 cm3/rev = 3.183e-6). Speeds are rad/s, torques N m, forces N (a load force is positive toward retracting), times s.

```
{ "format": "cadcraft-fluidpower", "version": 1,
  "medium": { "kind": "oil" | "air", ...overrides of the defaults in media.js },
  "parts":  [ { "id": "V1", "type": "valve42", "params": { ...catalogue parameters, any subset... }, "ports": ["P","T","A","B"] } ],
  "nets":   [ { "id": "N_cap", "ports": ["V1.A", "C1.A"] } ],
  "inputs": [ { "part": "V1", "signal": "position", "points": [[0,0],[0.5,1],[3,-1]] } ],
  "loads":  [ { "part": "C1", "mass": 20, "force": [[0,5000],[2,-5000]] } ],      // cylinder: mass kg + force table; motor: inertia + torque table
  "run":    { "tEnd": 5, "maxStep": 0.001, "init": "zero", "initial": { "N_press": 2e6 }, "minNodeVolume": 1e-6 } }
```
Rules the validator enforces (each refusal is a problem naming the part or net): ids are letters, digits, `_` or `-` (no dot); every type
is in the catalogue and works in the circuit's medium; `ports`, if given, are exactly the catalogue ports; every port is on exactly one
net, every net joins at least two ports of one domain (fluid or shaft); at most one tank / air supply per net and one prime mover per
shaft net; an oil circuit has a tank, an air circuit an air supply or an exhaust; every shaft net has a prime mover (pumps turn only
through a shaft net); parameters are numbers inside their range; an input names a signal the part has; points are `[time, value]`
with times not going backwards; loads go on cylinders and motors only. A signal is piecewise linear, flat before its first and after its last
point. A net with a tank or air supply is a fixed-pressure boundary (its `pressure` signal moves it). Nets are named by you; the
result series use those names (`<net>.p`).

Medium keys (all optional): oil `density` 870, `kinematicViscosity` 46e-6, `bulkModulus` 1.4e9, `airFraction` 0.005 (free gas at
atmospheric pressure; 0 switches the air term off), `airIndex` 1.4, `pAtm` 101325, `vaporPressure` 2e3 (abs), `regularize` 1e3 Pa; air `R`
287.05, `temperature` 293.15, `thermal` `"isothermal"` or `"polytropic"`, `index` 1.4 (used when polytropic), `pAtm`, `refDensity` 1.185 and
`refTemperature` 293.15 (the ISO 6358 rating reference, not checked against the standard).

### Worked example

A pump through a relief valve and a 4/2 valve to a cylinder; the valve is actuated at 0.5 s. This is the circuit `validate`d and
`simulate`d in the run quoted below (it extends 0.3 m against 5 kN with the pump flow Q = 4.995e-4 m3/s).

```json
{"format":"cadcraft-fluidpower","version":1,"medium":{"kind":"oil","airFraction":0},
 "parts":[
  {"id":"TK","type":"tank","params":{},"ports":["T"]},
  {"id":"PM","type":"primemover","params":{"speed":157.08},"ports":["M"]},
  {"id":"PU","type":"pump","params":{"displacement":3.18e-6},"ports":["P","S","M"]},
  {"id":"RV","type":"relief","params":{"pSet":1e7},"ports":["P","T"]},
  {"id":"V1","type":"valve42","params":{"area":1e-4},"ports":["P","T","A","B"]},
  {"id":"C1","type":"cylinder2","params":{"bore":0.05,"rod":0.028,"stroke":0.3},"ports":["A","B"]}],
 "nets":[
  {"id":"N_shaft","ports":["PM.M","PU.M"]},
  {"id":"N_tank","ports":["TK.T","PU.S","RV.T","V1.T"]},
  {"id":"N_press","ports":["PU.P","RV.P","V1.P"]},
  {"id":"N_cap","ports":["V1.A","C1.A"]},
  {"id":"N_rod","ports":["V1.B","C1.B"]}],
 "inputs":[{"part":"V1","signal":"position","points":[[0,0],[0.5,0],[0.52,1]]}],
 "loads":[{"part":"C1","mass":20,"force":[[0,5000]]}],
 "run":{"tEnd":3,"maxStep":0.005}}
```
`simulate` returns `ok: true` and these events (times in s): `0.0062 RV cracks open` (the pump is dead-headed against the retracted
piston: the valve rests with P to B), `0.5020 V1 spool passes the overlap point 0.100`, `0.5026 C1 leaves the retracted end stop (extending)`,
`0.5045 RV reseats`, `1.6888 C1 reaches the extended end stop`, `1.6955 RV cracks open`. `steady` gives `N_press` = 10.977 MPa (set
pressure plus the override Q / K).

## Result shape

```
{ ok, t[], series: { "C1.x": [...], "N_cap.p": [...], "V1.qPA": [...] }, units: { "C1.x": "m", ... },
  events: [ { t, part, what } ], problems: [ { id, code, severity, text, about: [{kind, id}], source, vars } ], stats }
```
Series: every free net `<net>.p` (Pa gauge; fixed nets too); part states and outputs `<part>.<name>`: cylinder `x`, `v`, `F`
(net force before friction); motor `w`, `T`; accumulator `Vo` (oil stored), `pgas`; line `q`; valve paths `q<from><to>` (flow from the first
port to the second, for example `qPA`) and `pos`; orifice, check, relief, filter, flow meter, pump `q`; gauge `p`; air supply / tank `q`.
Time is non-decreasing from 0 to `tEnd`. A mode switch is stored as the state after the event (a velocity falls to 0 from one sample to the
next). `problems` use the shared Problems shape of `lib/sys` (`source.name` is `cc-fluidpower`); `code` plus `vars` is what a UI
translates (`text` is English for logs). Runtime codes: `cavitation` (warning, a net fell below the oil vapour pressure, the run goes on
but is not reliable after it), `maxSteps`, `maxEvents`, `noconverge`, `steady.noconverge`, `engine.exception`.

## How it works, and what that means for the answer

* **Nodes.** Every net is a node with a pressure state. Oil: `dp/dt = beta_e(p) / V (-sum q - dV/dt)`; air: `dp/dt = (n R T / V)(-sum mdot) -
  (n p_abs / V) dV/dt`. A junction with no volume gets `minNodeVolume`, so the system is always an ODE (no DAE index trouble) and stiff.
* **Integrator.** TR-BDF2 (Bank et al. 1985), second order and L-stable, error estimate after Hosea and Shampine 1996, Newton with a
  finite-difference Jacobian reused for up to 8 steps. Second order measured: halving the step cut the error of an oil-spring half period by
  3.9 to 4.0. L-stability damps what the step cannot see; resolved oscillations are not damped (amplitude after 30 cycles within 0.5 %).
* **Events.** Discrete behaviour is a mode that switches at a located time: cylinder moving or held (stiction, end stops, stick after slip),
  accumulator active or empty. Continuous elements with a kink (check valve cracking, relief valve cracking, reducing valve closing, the
  ISO 6358 choked to subsonic switch) have guards too: the step is bracketed and re-taken (secant and bisection) until the crossing is
  located to `eventTol` (1e-9 s), the state is landed just past it, the event is listed. Input kinks and spool overlap points are
  landed on exactly. End stops are inelastic: the piston is held (velocity 0) until the net force pushes it away. A part that chatters
  between two modes stops the run with problem `maxEvents` rather than looping.
* **Steady point.** `steady` runs backward Euler in pseudo-time with growing steps until the state stops changing, with each cylinder
  locked at its start position (otherwise a cylinder under pump flow has no steady state) and valves at their start position
  (`position` parameter, or the input at t = 0). Motors keep turning. A circuit with no steady state returns `steady.noconverge`.
* **What is NOT in the engine:** no temperature state (oil viscosity and air temperature are constants), no heat transfer, no cavitation or
  air release, no wave propagation in lines, no spool dynamics or flow forces, no leakage of closed valves, no seals, no mechanical
  compliance, no electrical or PLC side. See each part below.

## Size limit measured

Measured with `node bin/test-fluidpower.mjs --measure`: one Node 24 process on the shared VPS, a 5 s run, `maxStep` 1 ms, default
tolerances, a mixed circuit (pump, relief, accumulator, lines, 4/3 valves, flow controls, cylinders with friction, a motor):

| parts | states | run time | steps |
|---|---|---|---|
| 20 | 19 | 6.1 s | 104,000 |
| 25 | 28 | 10.6 s | 115,000 |
| 30 | 37 | 15.7 s (14.5 s in the test) | 113,000 |
| 45 | 64 | 44 s | 141,000 |
| 65 | 100 | 77 s | 128,000 |

About 0.1 to 0.6 ms per step; the step count stays near 110,000 because the undamped line and cylinder oil-spring rings (kHz) set the step
(about 45 microseconds on average) at the default `rtol` 1e-6. `rtol: 1e-4` roughly halves the time for a screening run. So: **up to about 30
parts and 40 states a 5 s run takes a quarter of a minute; 100 states take over a minute. Run it off the page's main thread** (a Worker or Studio),
never inline in the UI. The cost per step grows with the square of the states (dense finite-difference Jacobian); there is no sparse solver.

## Checked against what

`bin/test-fluidpower.mjs` checks the engine against closed forms and hand-worked cases written in the test, independent of the engine:
orifice equation, Hagen-Poiseuille and Blasius lines, dead-headed pump and relief override with volume and energy conservation, the
natural frequency of a mass on trapped oil (Merritt), cylinder speed and pressure, time to the end stop (at three step sizes and
tolerances), regeneration, stiction and sliding friction against a double integral, motor speed and torque, accumulator volumes by
p V^n = const (isothermal and adiabatic), check valve cracking time, every centre of the 4/3 valve, ISO 6358 reservoir charging (choked
ramp then arcsine) with mass conservation, a pneumatic stroke time. **Not available / not done:** no comparison with another simulator
(OpenModelica was not run; the next lane may), no reading of ISO 6358, ISO 1219-1 or ISO 5599, no measured data from real components,
no check of the entrained-air bulk modulus against measurements.

## Catalogue

Generated from `PARTS` (the data the diagram lane builds its Properties and symbol list from). A parameter marked (oil) or (air) applies
in that medium only. Pressures gauge. "Not checked against the standard" applies to everything quoting ISO 6358, ISO 1219 or ISO 5599.

#### `orifice`: Orifice or throttle
Medium: oil, air. Ports: `A` Port A; `B` Port B.

| parameter | unit | default | range | meaning |
|---|---|---|---|---|
| `area` (oil) | m2 | 0.00002 | 1e-9 to 0.1 | Flow area of the fully open restriction. |
| `cd` (oil) | 1 | 0.7 | 0.1 to 1 | Discharge coefficient (sharp-edged orifice about 0.6 to 0.7; Merritt 1967 ch. 3). |
| `C` (air) | m3/(s Pa) | 3e-8 | 1e-11 to 0.00001 | Sonic conductance by ISO 6358 (1 dm3/(s bar) = 1e-8). Not checked against the standard. |
| `b` (air) | 1 | 0.35 | 0 to 0.95 | Critical pressure ratio by ISO 6358. Not checked against the standard. |
| `opening` | 1 | 1 | 0 to 1 | Opening fraction 0 to 1 (a throttle screw); the input signal "opening" overrides it. |

Signals (inputs): `opening` [1] Opening fraction over time.

**Does NOT model / limits:** Oil: orifice equation with a smoothed square root below about 1 kPa; no cavitation, no viscosity effect on Cd. Air: ISO 6358, symmetric, no temperature change across the restriction.

*Source:* Merritt 1967 ch. 3 (orifice); ISO 6358 elliptic flow (public summaries; not checked against the standard).

#### `check`: Check valve
Medium: oil, air. Ports: `A` Inlet (flows A to B); `B` Outlet.

| parameter | unit | default | range | meaning |
|---|---|---|---|---|
| `crack` | Pa | 50000 | 0 to 100000000 | Cracking pressure difference (spring), gauge difference A minus B. |
| `area` (oil) | m2 | 0.00002 | 1e-9 to 0.1 | Flow area of the fully open restriction. |
| `cd` (oil) | 1 | 0.7 | 0.1 to 1 | Discharge coefficient (sharp-edged orifice about 0.6 to 0.7; Merritt 1967 ch. 3). |
| `C` (air) | m3/(s Pa) | 3e-8 | 1e-11 to 0.00001 | Sonic conductance by ISO 6358 (1 dm3/(s bar) = 1e-8). Not checked against the standard. |
| `b` (air) | 1 | 0.35 | 0 to 0.95 | Critical pressure ratio by ISO 6358. Not checked against the standard. |

**Does NOT model / limits:** Poppet inertia and spring dynamics are not modelled: it opens the instant the pressure difference passes the cracking pressure and the flow follows the orifice law of the open area. No leakage when closed.

*Source:* Textbook check valve (Merritt 1967 ch. 3; Manring 2005). The crossing time of the crack pressure is located and listed.

#### `flowcontrol1`: One-way flow control valve
Medium: oil, air. Ports: `A` Port A (throttled when flowing A to B); `B` Port B (free flow B to A through the check).

| parameter | unit | default | range | meaning |
|---|---|---|---|---|
| `area` (oil) | m2 | 0.00002 | 1e-9 to 0.1 | Flow area of the fully open restriction. |
| `cd` (oil) | 1 | 0.7 | 0.1 to 1 | Discharge coefficient (sharp-edged orifice about 0.6 to 0.7; Merritt 1967 ch. 3). |
| `C` (air) | m3/(s Pa) | 3e-8 | 1e-11 to 0.00001 | Sonic conductance by ISO 6358 (1 dm3/(s bar) = 1e-8). Not checked against the standard. |
| `b` (air) | 1 | 0.35 | 0 to 0.95 | Critical pressure ratio by ISO 6358. Not checked against the standard. |
| `opening` | 1 | 1 | 0 to 1 | Opening of the throttle screw 0 to 1. |
| `crack` | Pa | 20000 | 0 to 100000000 | Cracking pressure of the free-flow check. |
| `freeArea` (oil) | m2 | 0.0001 | 1e-9 to 0.1 | Free-flow check: Flow area of the fully open restriction. |
| `freeCd` (oil) | 1 | 0.7 | 0.1 to 1 | Free-flow check: Discharge coefficient (sharp-edged orifice about 0.6 to 0.7; Merritt 1967 ch. 3). |
| `freeC` (air) | m3/(s Pa) | 1.5e-7 | 1e-11 to 0.00001 | Free-flow check: Sonic conductance by ISO 6358 (1 dm3/(s bar) = 1e-8). Not checked against the standard. |
| `freeB` (air) | 1 | 0.35 | 0 to 0.95 | Free-flow check: Critical pressure ratio by ISO 6358. Not checked against the standard. |

Signals (inputs): `opening` [1] Throttle opening over time.

**Does NOT model / limits:** A throttle in parallel with a check valve (the throttle also passes flow B to A, as the real valve does). Same limits as the throttle and the check valve.

*Source:* Textbook (throttle in parallel with a check).

#### `gauge`: Pressure gauge
Medium: oil, air. Ports: `P` Measuring point.

**Does NOT model / limits:** Ideal: no volume, no flow, no response time. Reads the gauge pressure of its net.

*Source:* none

#### `valve22`: 2/2 directional valve
Medium: oil, air. Ports: `P` Port P; `A` Port A.

| parameter | unit | default | range | meaning |
|---|---|---|---|---|
| `area` (oil) | m2 | 0.00002 | 1e-9 to 0.1 | Flow area of the fully open restriction. |
| `cd` (oil) | 1 | 0.7 | 0.1 to 1 | Discharge coefficient (sharp-edged orifice about 0.6 to 0.7; Merritt 1967 ch. 3). |
| `C` (air) | m3/(s Pa) | 3e-8 | 1e-11 to 0.00001 | Sonic conductance by ISO 6358 (1 dm3/(s bar) = 1e-8). Not checked against the standard. |
| `b` (air) | 1 | 0.35 | 0 to 0.95 | Critical pressure ratio by ISO 6358. Not checked against the standard. |
| `overlap` | 1 | 0.1 | 0.01 to 0.5 | Spool travel (fraction of full) over which a path opens or closes: the paths of the two positions overlap here, all closed at this travel. |
| `position` | 1 | 0 | -1 to 1 | Start position of the spool when there is no input signal (0 = rest). |
| `normallyOpen` | 1 | 0 | 0 to 1 | 1 = open at rest (position 0), 0 = closed at rest. |

Signals (inputs): `position` [1] Spool position over time (0 rest, 1 actuated; 4/3 valve: -1 to 1).

**Does NOT model / limits:** Ideal switching spool: position follows the input exactly (no spool dynamics, no flow forces, no leakage when closed). Paths open linearly with travel after the overlap.

*Source:* Textbook valve areas by spool travel (Merritt 1967 ch. 5); ISO 1219-1 symbol semantics.

#### `valve32`: 3/2 directional valve
Medium: oil, air. Ports: `P` Port P; `A` Port A; `T` Port T.

| parameter | unit | default | range | meaning |
|---|---|---|---|---|
| `area` (oil) | m2 | 0.00002 | 1e-9 to 0.1 | Flow area of the fully open restriction. |
| `cd` (oil) | 1 | 0.7 | 0.1 to 1 | Discharge coefficient (sharp-edged orifice about 0.6 to 0.7; Merritt 1967 ch. 3). |
| `C` (air) | m3/(s Pa) | 3e-8 | 1e-11 to 0.00001 | Sonic conductance by ISO 6358 (1 dm3/(s bar) = 1e-8). Not checked against the standard. |
| `b` (air) | 1 | 0.35 | 0 to 0.95 | Critical pressure ratio by ISO 6358. Not checked against the standard. |
| `overlap` | 1 | 0.1 | 0.01 to 0.5 | Spool travel (fraction of full) over which a path opens or closes: the paths of the two positions overlap here, all closed at this travel. |
| `position` | 1 | 0 | -1 to 1 | Start position of the spool when there is no input signal (0 = rest). |
| `normallyOpen` | 1 | 0 | 0 to 1 | 1 = P to A at rest; 0 = A vented to T at rest and P blocked. |

Signals (inputs): `position` [1] Spool position over time (0 rest, 1 actuated; 4/3 valve: -1 to 1).

**Does NOT model / limits:** As the 2/2 valve. T is the tank (oil) or exhaust (air) port.

*Source:* As the 2/2 valve.

#### `valve42`: 4/2 directional valve
Medium: oil. Ports: `P` Port P; `T` Port T; `A` Port A; `B` Port B.

| parameter | unit | default | range | meaning |
|---|---|---|---|---|
| `area` (oil) | m2 | 0.00002 | 1e-9 to 0.1 | Flow area of the fully open restriction. |
| `cd` (oil) | 1 | 0.7 | 0.1 to 1 | Discharge coefficient (sharp-edged orifice about 0.6 to 0.7; Merritt 1967 ch. 3). |
| `C` (air) | m3/(s Pa) | 3e-8 | 1e-11 to 0.00001 | Sonic conductance by ISO 6358 (1 dm3/(s bar) = 1e-8). Not checked against the standard. |
| `b` (air) | 1 | 0.35 | 0 to 0.95 | Critical pressure ratio by ISO 6358. Not checked against the standard. |
| `overlap` | 1 | 0.1 | 0.01 to 0.5 | Spool travel (fraction of full) over which a path opens or closes: the paths of the two positions overlap here, all closed at this travel. |
| `position` | 1 | 0 | -1 to 1 | Start position of the spool when there is no input signal (0 = rest). |

Signals (inputs): `position` [1] Spool position over time (0 rest, 1 actuated; 4/3 valve: -1 to 1).

**Does NOT model / limits:** As the 2/2 valve. Rest: P to B and A to T; actuated: P to A and B to T.

*Source:* As the 2/2 valve.

#### `valve43`: 4/3 directional valve
Medium: oil. Ports: `P` Port P; `T` Port T; `A` Port A; `B` Port B.

| parameter | unit | default | range | meaning |
|---|---|---|---|---|
| `area` (oil) | m2 | 0.00002 | 1e-9 to 0.1 | Flow area of the fully open restriction. |
| `cd` (oil) | 1 | 0.7 | 0.1 to 1 | Discharge coefficient (sharp-edged orifice about 0.6 to 0.7; Merritt 1967 ch. 3). |
| `C` (air) | m3/(s Pa) | 3e-8 | 1e-11 to 0.00001 | Sonic conductance by ISO 6358 (1 dm3/(s bar) = 1e-8). Not checked against the standard. |
| `b` (air) | 1 | 0.35 | 0 to 0.95 | Critical pressure ratio by ISO 6358. Not checked against the standard. |
| `overlap` | 1 | 0.1 | 0.01 to 0.5 | Spool travel (fraction of full) over which a path opens or closes: the paths of the two positions overlap here, all closed at this travel. |
| `position` | 1 | 0 | -1 to 1 | Start position of the spool when there is no input signal (0 = rest). |
| `centre` | - | closed | closed / open / tandem / float | Centre position: closed (all blocked), open (P, T, A, B all connected), tandem (P to T, A and B blocked), float (A and B to T, P blocked). |
| `centreFraction` (oil) | 1 | 0.5 | 0.01 to 1 | Flow area of the centre-position paths as a fraction of the full area. |

Signals (inputs): `position` [1] Spool position over time (0 rest, 1 actuated; 4/3 valve: -1 to 1).

**Does NOT model / limits:** As the 2/2 valve. Positive spool: P to A and B to T. Negative: P to B and A to T. The centre paths fade out over the overlap travel.

*Source:* Centre types: ISO 1219-1 / textbook (Merritt 1967 ch. 5). Not checked against the standard.

#### `valve52`: 5/2 directional valve
Medium: air. Ports: `P` Port P; `A` Port A; `B` Port B; `EA` Port EA; `EB` Port EB.

| parameter | unit | default | range | meaning |
|---|---|---|---|---|
| `area` (oil) | m2 | 0.00002 | 1e-9 to 0.1 | Flow area of the fully open restriction. |
| `cd` (oil) | 1 | 0.7 | 0.1 to 1 | Discharge coefficient (sharp-edged orifice about 0.6 to 0.7; Merritt 1967 ch. 3). |
| `C` (air) | m3/(s Pa) | 3e-8 | 1e-11 to 0.00001 | Sonic conductance by ISO 6358 (1 dm3/(s bar) = 1e-8). Not checked against the standard. |
| `b` (air) | 1 | 0.35 | 0 to 0.95 | Critical pressure ratio by ISO 6358. Not checked against the standard. |
| `overlap` | 1 | 0.1 | 0.01 to 0.5 | Spool travel (fraction of full) over which a path opens or closes: the paths of the two positions overlap here, all closed at this travel. |
| `position` | 1 | 0 | -1 to 1 | Start position of the spool when there is no input signal (0 = rest). |

Signals (inputs): `position` [1] Spool position over time (0 rest, 1 actuated; 4/3 valve: -1 to 1).

**Does NOT model / limits:** As the 2/2 valve. Rest: P to B and A to EA; actuated: P to A and B to EB. (ISO 5599 numbers: P 1, B 2, EB 3, A 4, EA 5.)

*Source:* As the 2/2 valve; ISO 6358 flow. Port numbers not checked against ISO 5599.

#### `cylinder2`: Double acting cylinder
Medium: oil, air. Ports: `A` Cap side (pressure here extends); `B` Rod side.

| parameter | unit | default | range | meaning |
|---|---|---|---|---|
| `bore` | m | 0.05 | 0.002 to 1 | Piston diameter. |
| `rod` | m | 0.028 | 0.001 to 0.9 | Rod diameter (smaller than the bore). |
| `stroke` | m | 0.3 | 0.0001 to 100 | Stroke. |
| `x0` | m | 0 | 0 to 100 | Start position (0 = retracted). |
| `pistonMass` | kg | 2 | 0.01 to 1000000 | Moving mass of piston and rod; a load mass from "loads" is added. |
| `friction` | N | 50 | 0 to 10000000 | Coulomb (sliding) friction force. |
| `stiction` | N | 60 | 0 to 10000000 | Breakaway (static) friction force; at least the sliding friction. |
| `viscous` | N s/m | 200 | 0 to 100000000 | Viscous friction coefficient. |
| `deadFraction` | 1 | 0.02 | 0 to 1 | Dead volume at the end of each chamber as a fraction of that chamber swept volume. |
| `leakage` | m3/(s Pa) or kg/(s Pa) | 0 | 0 to 0.000001 | Internal leakage conductance across the piston (volume flow for oil, mass flow for air per Pa). |

**Does NOT model / limits:** Lumped piston: Coulomb friction with stiction (stick / slip located in time), viscous friction, leakage across the piston, inelastic end stops (the piston is held until the net force pushes it away). No seal friction as a function of pressure, no cushioning, no rod buckling, no mechanical compliance of the load. Load force positive acts toward retracting.

*Source:* Merritt 1967 ch. 6 (piston and load); Manring 2005 ch. 4; force on the rod = (pA - patm) Ap - (pB - patm) Ar.

#### `cylinder1`: Single acting cylinder, spring return
Medium: oil, air. Ports: `A` Pressure side (pressure here extends).

| parameter | unit | default | range | meaning |
|---|---|---|---|---|
| `bore` | m | 0.05 | 0.002 to 1 | Piston diameter. |
| `springRate` | N/m | 2000 | 0 to 100000000 | Return spring rate. |
| `springPreload` | N | 20 | 0 to 10000000 | Spring force at the retracted end (acts toward retracting). |
| `stroke` | m | 0.3 | 0.0001 to 100 | Stroke. |
| `x0` | m | 0 | 0 to 100 | Start position (0 = retracted). |
| `pistonMass` | kg | 2 | 0.01 to 1000000 | Moving mass of piston and rod; a load mass from "loads" is added. |
| `friction` | N | 50 | 0 to 10000000 | Coulomb (sliding) friction force. |
| `stiction` | N | 60 | 0 to 10000000 | Breakaway (static) friction force; at least the sliding friction. |
| `viscous` | N s/m | 200 | 0 to 100000000 | Viscous friction coefficient. |
| `deadFraction` | 1 | 0.02 | 0 to 1 | Dead volume at the end of each chamber as a fraction of that chamber swept volume. |

**Does NOT model / limits:** Lumped piston: Coulomb friction with stiction (stick / slip located in time), viscous friction, leakage across the piston, inelastic end stops (the piston is held until the net force pushes it away). No seal friction as a function of pressure, no cushioning, no rod buckling, no mechanical compliance of the load. Load force positive acts toward retracting. The spring side is vented to atmosphere and does not breathe through any restriction.

*Source:* As the double acting cylinder; spring F = preload + rate x.

#### `tank`: Tank
Medium: oil. Ports: `T` Tank connection.

| parameter | unit | default | range | meaning |
|---|---|---|---|---|
| `pressure` | Pa | 0 | -90000 to 10000000 | Gauge pressure of the oil in the tank (0 = vented to atmosphere). |

Signals (inputs): `pressure` [Pa] Tank pressure over time (also usable as an ideal pressure source in tests).

**Does NOT model / limits:** An infinite reservoir at a fixed pressure: no level, no temperature, no air release, no suction line losses. A net with a tank is a pressure boundary.

*Source:* Textbook boundary condition.

#### `primemover`: Prime mover (constant speed)
Medium: oil. Ports: `M` (shaft) Shaft.

| parameter | unit | default | range | meaning |
|---|---|---|---|---|
| `speed` | rad/s | 157.08 | 0 to 2000 | Shaft speed (157.08 rad/s = 1500 rev/min). |

Signals (inputs): `speed` [rad/s] Shaft speed over time.

**Does NOT model / limits:** Ideal speed source: any torque is available, the speed never droops, no electrical model, no start-up current. Its power is not reported.

*Source:* Textbook boundary condition.

#### `pump`: Fixed displacement pump
Medium: oil. Ports: `P` Outlet; `S` Suction; `M` (shaft) Shaft.

| parameter | unit | default | range | meaning |
|---|---|---|---|---|
| `displacement` | m3/rad | 0.00000318 | 1e-9 to 0.01 | Volume per radian of shaft turn (20 cm3/rev = 3.183e-6). |
| `leakage` | m3/(s Pa) | 1e-12 | 0 to 0.000001 | Internal leakage conductance outlet to suction. |
| `volume` | m3 | 0.00002 | 1e-8 to 1 | Oil volume at the outlet port (pump chambers and port). |

**Does NOT model / limits:** Ideal displacement flow minus a linear leakage. No flow ripple, no cavitation at the suction, no case drain, no torque or efficiency report (volumetric loss only).

*Source:* q = D w - C_l (pP - pS): Merritt 1967 ch. 6, Manring 2005 ch. 5.

#### `relief`: Pressure relief valve
Medium: oil. Ports: `P` Pressure side; `T` Tank side.

| parameter | unit | default | range | meaning |
|---|---|---|---|---|
| `pSet` | Pa | 10000000 | 10000 to 1000000000 | Cracking pressure (gauge difference P minus T). |
| `qRated` | m3/s | 0.0005 | 1e-8 to 1 | Rated flow at which the pressure has risen by the override. |
| `pOverride` | Pa | 1000000 | 1000 to 1000000000 | Pressure rise above the cracking pressure at the rated flow. |

**Does NOT model / limits:** Static characteristic only: flow = qRated (p - pSet) / pOverride above the cracking pressure (linear override), no poppet dynamics, no hysteresis, no leakage below cracking. The crossing of the cracking pressure is located in time and listed.

*Source:* Linear override model, Merritt 1967 ch. 5 / Manring 2005 ch. 4 (pressure relief as a pressure-flow characteristic).

#### `reducer`: Pressure reducing valve
Medium: oil. Ports: `P` Inlet; `A` Outlet.

| parameter | unit | default | range | meaning |
|---|---|---|---|---|
| `pSet` | Pa | 5000000 | 1000 to 1000000000 | Set pressure at the outlet (gauge). |
| `band` | Pa | 200000 | 100 to 1000000000 | Pressure band over which the valve goes from fully open to closed (proportional band). |
| `area` (oil) | m2 | 0.00002 | 1e-9 to 0.1 | Flow area of the fully open restriction. |
| `cd` (oil) | 1 | 0.7 | 0.1 to 1 | Discharge coefficient (sharp-edged orifice about 0.6 to 0.7; Merritt 1967 ch. 3). |
| `C` (air) | m3/(s Pa) | 3e-8 | 1e-11 to 0.00001 | Sonic conductance by ISO 6358 (1 dm3/(s bar) = 1e-8). Not checked against the standard. |
| `b` (air) | 1 | 0.35 | 0 to 0.95 | Critical pressure ratio by ISO 6358. Not checked against the standard. |

**Does NOT model / limits:** Normally open two-way, proportional closing over the band, no pilot or drain flow, no relieving function: a load that pushes the outlet pressure above the set pressure is not relieved. Static characteristic.

*Source:* Textbook pressure reducing valve as a pressure-controlled restriction (Merritt 1967 ch. 5).

#### `motor`: Hydraulic motor
Medium: oil. Ports: `A` Port A (flow A to B turns it forward); `B` Port B.

| parameter | unit | default | range | meaning |
|---|---|---|---|---|
| `displacement` | m3/rad | 0.00000318 | 1e-9 to 0.01 | Volume per radian of shaft turn. |
| `leakage` | m3/(s Pa) | 1e-12 | 0 to 0.000001 | Internal leakage conductance A to B. |
| `efficiency` | 1 | 0.92 | 0.1 to 1 | Mechanical (torque) efficiency: shaft torque = efficiency D (pA - pB). |
| `inertia` | kg m2 | 0.01 | 1e-9 to 1000000 | Rotating inertia of motor and load; "loads" inertia is added. |
| `friction` | N m s | 0.005 | 0 to 10000 | Viscous friction torque coefficient. |
| `loadTorque` | N m | 0 | -1000000 to 1000000 | Constant load torque opposing forward rotation; a "loads" torque table is added to it. |
| `x0` | rad/s | 0 | -2000 to 2000 | Start speed. |
| `volume` | m3 | 0.00002 | 1e-8 to 1 | Oil volume at each port. |

**Does NOT model / limits:** Flow = D w + leakage dp, torque = efficiency D dp. Efficiency is one constant, not a map; the same in both directions; no case drain, no starting torque loss, no cavitation, no braking valve.

*Source:* Merritt 1967 ch. 6; Manring 2005 ch. 5 (motor equations).

#### `accumulator`: Gas-charged accumulator
Medium: oil. Ports: `P` Oil connection.

| parameter | unit | default | range | meaning |
|---|---|---|---|---|
| `volume` | m3 | 0.001 | 1e-7 to 10 | Gas volume at the pre-charge pressure (nominal size). |
| `preCharge` | Pa | 5000000 | 0 to 1000000000 | Gas pre-charge pressure (gauge). |
| `index` | 1 | 1.4 | 1 to 1.67 | Gas polytropic index: 1 isothermal (slow), 1.4 adiabatic (fast). |
| `conductance` | m3/(s Pa) | 1e-8 | 1e-12 to 0.001 | Oil port conductance (flow per pressure difference to the gas). |
| `initialOil` | m3 | 0 | 0 to 10 | Oil stored at the start. |

**Does NOT model / limits:** Lumped gas volume, one polytropic index for the whole run (no heat transfer, no bladder inertia), oil port as a linear conductance. Empty (bladder against the stop) and full (gas squeezed to 2 % of its size) are handled; nothing is said about the bladder lifetime. Gas pre-charge is not corrected for temperature.

*Source:* Gas law p V^n = const (textbook; for example Esposito, Fluid Power with Applications); port as a linear resistance.

#### `line`: Line (pipe or hose)
Medium: oil. Ports: `A` End A; `B` End B.

| parameter | unit | default | range | meaning |
|---|---|---|---|---|
| `length` | m | 2 | 0.001 to 10000 | Length. |
| `diameter` | m | 0.016 | 0.001 to 1 | Inside diameter. |
| `inertanceFactor` | 1 | 1 | 0.001 to 100 | Multiplier of the oil inertance rho l / A (1 = full). |

**Does NOT model / limits:** One lumped pi section: half the oil volume at each end (compliance by the oil bulk modulus; the wall is rigid), inertance rho l / A, friction by the larger of Hagen-Poiseuille (laminar) and Blasius (turbulent) pressure drop. No wave propagation along the line, no wall elasticity, no bends or fittings.

*Source:* Hagen-Poiseuille dp = 128 mu l Q / (pi d^4); Blasius lambda = 0.3164 Re^-0.25 (any fluid mechanics text); lumped line after Merritt 1967 ch. 3.

#### `filter`: Filter
Medium: oil. Ports: `A` Inlet; `B` Outlet.

| parameter | unit | default | range | meaning |
|---|---|---|---|---|
| `qRated` | m3/s | 0.0005 | 1e-8 to 1 | Rated flow. |
| `dpRated` | Pa | 100000 | 100 to 100000000 | Pressure drop at the rated flow. |

**Does NOT model / limits:** A laminar (linear) resistance: no clogging, no bypass valve, no viscosity dependence, no volume.

*Source:* Textbook resistance.

#### `flowmeter`: Flow meter
Medium: oil. Ports: `A` Inlet; `B` Outlet.

| parameter | unit | default | range | meaning |
|---|---|---|---|---|
| `qRated` | m3/s | 0.0005 | 1e-8 to 1 | Rated flow. |
| `dpRated` | Pa | 10000 | 100 to 100000000 | Pressure drop at the rated flow (small). |

**Does NOT model / limits:** Reports the exact flow through it ("<id>.q"); modelled as a small linear resistance (a true zero-drop meter would merge two nets), so it costs the stated pressure drop. No response time.

*Source:* Textbook resistance.

#### `airsupply`: Compressed air supply
Medium: air. Ports: `P` Supply connection.

| parameter | unit | default | range | meaning |
|---|---|---|---|---|
| `pressure` | Pa | 600000 | 0 to 100000000 | Gauge pressure of the supply (6e5 = 6 bar). |

Signals (inputs): `pressure` [Pa] Supply pressure over time.

**Does NOT model / limits:** An ideal pressure source of unlimited capacity at the reference temperature: no compressor, no dryer, no supply line losses, no pressure drop under load.

*Source:* Textbook boundary condition.

#### `reservoir`: Air reservoir
Medium: air. Ports: `P` Connection.

| parameter | unit | default | range | meaning |
|---|---|---|---|---|
| `volume` | m3 | 0.001 | 1e-7 to 100 | Volume. |

**Does NOT model / limits:** A rigid volume at the thermal assumption of the medium (isothermal or polytropic): no heat exchange model, no condensate.

*Source:* Ideal gas: p V = m R T (any thermodynamics text).

#### `exhaust`: Exhaust / silencer
Medium: air. Ports: `P` Connection.

| parameter | unit | default | range | meaning |
|---|---|---|---|---|
| `area` (oil) | m2 | 0.00002 | 1e-9 to 0.1 | Flow area of the fully open restriction. |
| `cd` (oil) | 1 | 0.7 | 0.1 to 1 | Discharge coefficient (sharp-edged orifice about 0.6 to 0.7; Merritt 1967 ch. 3). |
| `C` (air) | m3/(s Pa) | 1e-7 | 1e-11 to 0.00001 | Sonic conductance by ISO 6358 (1 dm3/(s bar) = 1e-8). Not checked against the standard. |
| `b` (air) | 1 | 0.35 | 0 to 0.95 | Critical pressure ratio by ISO 6358. Not checked against the standard. |
| `opening` | 1 | 1 | 0 to 1 | Open fraction (1 = a free port). |

**Does NOT model / limits:** A restriction to the atmosphere by ISO 6358 (a silencer is a smaller C). Nothing flows in from the atmosphere except through the same restriction when the net is below atmospheric pressure.

*Source:* ISO 6358 (not checked against the standard).

#### `regulator`: Pressure regulator
Medium: air. Ports: `P` Inlet; `A` Outlet.

| parameter | unit | default | range | meaning |
|---|---|---|---|---|
| `pSet` | Pa | 5000000 | 1000 to 1000000000 | Set pressure at the outlet (gauge). |
| `band` | Pa | 200000 | 100 to 1000000000 | Pressure band over which the valve goes from fully open to closed (proportional band). |
| `area` (oil) | m2 | 0.00002 | 1e-9 to 0.1 | Flow area of the fully open restriction. |
| `cd` (oil) | 1 | 0.7 | 0.1 to 1 | Discharge coefficient (sharp-edged orifice about 0.6 to 0.7; Merritt 1967 ch. 3). |
| `C` (air) | m3/(s Pa) | 3e-8 | 1e-11 to 0.00001 | Sonic conductance by ISO 6358 (1 dm3/(s bar) = 1e-8). Not checked against the standard. |
| `b` (air) | 1 | 0.35 | 0 to 0.95 | Critical pressure ratio by ISO 6358. Not checked against the standard. |

**Does NOT model / limits:** Non-relieving regulator: proportional closing over the band, no relieving seat, no hysteresis, no dynamics. Flow by ISO 6358 (not checked against the standard).

*Source:* As the hydraulic pressure reducing valve; ISO 6358 flow.

#### `quickexhaust`: Quick exhaust valve
Medium: air. Ports: `P` Supply; `A` Cylinder; `R` Exhaust.

| parameter | unit | default | range | meaning |
|---|---|---|---|---|
| `area` (oil) | m2 | 0.00002 | 1e-9 to 0.1 | Flow area of the fully open restriction. |
| `cd` (oil) | 1 | 0.7 | 0.1 to 1 | Discharge coefficient (sharp-edged orifice about 0.6 to 0.7; Merritt 1967 ch. 3). |
| `C` (air) | m3/(s Pa) | 1.5e-7 | 1e-11 to 0.00001 | Sonic conductance by ISO 6358 (1 dm3/(s bar) = 1e-8). Not checked against the standard. |
| `b` (air) | 1 | 0.35 | 0 to 0.95 | Critical pressure ratio by ISO 6358. Not checked against the standard. |
| `exhC` (air) | m3/(s Pa) | 3e-7 | 1e-11 to 0.00001 | Sonic conductance by ISO 6358 (1 dm3/(s bar) = 1e-8). Not checked against the standard. |
| `exhB` (air) | 1 | 0.35 | 0 to 0.95 | Critical pressure ratio by ISO 6358. Not checked against the standard. |

**Does NOT model / limits:** Ideal changeover: supply to the cylinder while the supply pressure is above the cylinder pressure, cylinder to exhaust (R) otherwise, switched over a 1 kPa band; the shuttle does not move or leak.

*Source:* Textbook shuttle valve; ISO 6358 flow (not checked against the standard).


## For the next lanes

* Read the catalogue from `PARTS` (JSON-safe: type, title, group `hydraulic | pneumatic | common`, media, ports with domain and meaning,
  params with unit / default / min / max / meaning / `media` / `type` (`bool`, `enum`), signals, limits, source, `fixes`). Build symbols, Properties and the
  "limits" text from it; do not copy values.
* The diagram reader must produce exactly the format above; it can lay parts out and connect any ports of one domain. A pump needs a
  prime mover on its shaft net, every port must be on a net, and a tank (oil) or air supply / exhaust (air) is required: `validate`
  says so by part id.
* Modelica writer: gauge pressures here, Modelica Fluid works in absolute pressure: add `medium.pAtm`. Oil flows are volume flows, air flows are
  mass flows. The cylinder, end stops, stiction, the accumulator empty mode and the check / relief characteristics are the places where a
  Modelica model needs the same simplifications to give the same numbers (the engine's parts are written so each equation is one line).
* Result series names are `<part>.<name>` and `<net>.p`; keep them in the Modelica result reader.

## Modelica and OpenModelica (FX.761, lane modelica)

`toModelica(circuit, { name })` writes the circuit as one package that needs no library (not even the Modelica Standard Library: `pi` is a
constant of the package, every quantity is `Real` with a `unit` string). Same equations as the engine: gauge pressures (`pAtm` is a stated
constant), oil volume flows, air mass flows, every free net a `Node` (a pressure state with the volume of the parts on it, `Vmin` = the engine's
`minNodeVolume`), one `Path` model for the restriction law (orifice equation, or ISO 6358 with a Boolean `choked` so the switch is a located
event). Discrete behaviour is written with the engine's modes (cylinder held / moving with stiction, inelastic end stops with `reinit`,
accumulator empty mode); check, relief and reducing valves are `if` on a relation, so Modelica locates their kinks as state events; a signal
is an if-chain in `time` (every breakpoint a time event). `map.series` gives, for each of our series names, the variable in the result file.
Not expressible: `run.init: "steady"` (warning `modelica.init`: the package starts from the zero or `run.initial` state). Nothing else
of the catalogue is left out: all 26 part types are written.

Read a result with `readResultCsv(text, map)` (OpenModelica `outputFormat="csv"`) or `readResultMat(bytes, map)` (its default MATLAB file); the
result has the engine's shape (`t`, `series`, `units`, `problems`; `events` is empty: OpenModelica's event times are the repeated time rows).
`openmodelica.js` is the small API for the add-on (prepare the job files, read what came back, the Studio bridge); `driver/` holds the run
script. Checked against the real OpenModelica 1.27.2 (user-space copy, not a system install) by `bin/test-fluidpower-modelica.mjs`:
10 circuits from the engine's own test written as Modelica, run, read back and compared with the engine; the largest difference was
3.2e-4 of the series' full scale (the undamped oil spring), under 6e-5 in the others; mode events agree to 1e-6 s (2e-8 s except the undamped oil spring). Details and the
comparison table: `docs/fluid-power/modelica.md`. An engineering aid, not an approval.
