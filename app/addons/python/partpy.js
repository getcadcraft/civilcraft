/* SPDX-License-Identifier: Apache-2.0 */
/**
 * partpy.js — PY.2: the Python comfort layer for PartCraft, `cadcraft.part`. Pure Python, run after the `cadcraft` module is built
 * (prelude.js runs every job.extras entry). It only calls the tools (cadcraft.feature_add, sketch_add …): nothing here knows the
 * part's rules, and an error is the tool's own message (cadcraft.ToolError). Mounted by main.js for PartCraft only.
 */
export const PART_PY = String.raw`
import types as _types
cc = cadcraft
part = _types.ModuleType('cadcraft.part')
part.__doc__ = """PartCraft's feature history, in small helpers over the tools.

features() lists the history; add(kind, **inputs) adds a feature; sketch(plane) gives a builder for a sketch (line, rect, circle, arc, dim, constrain, finish);
param(name, value) reads or sets a parameter; face(name), edge(a, b), faces(), edges() and bodies() reach the built part by name, fillet() and chamfer() round and bevel those edges; kernel(name) names the kernel the part is built on; rebuild() rebuilds and says what failed. Every helper calls one tool, and a refusal raises cadcraft.ToolError with the tool's message.
Units are millimeters and degrees; the model is Y up. One run of a script is one undo step."""
cadcraft.part = part

def features(inputs=False):
    """The feature history in order: a list of dicts with id, index, name, type, state ('ok', 'failed' with a message, 'suppressed' ...). inputs=True adds each feature's inputs."""
    return cc.features_list(inputs=bool(inputs))['features']
part.features = features

def add(kind, /, name=None, equations=None, allow_failure=False, **inputs):
    """Add a feature of this kind (see cadcraft.feature_kinds()) with its inputs as keywords: add('extrude', sketch='Sketch1', depth=10).
    equations={'depth': 'thick * 2'} drives a number from the parameters. A feature that fails to build is refused unless allow_failure=True. Returns the tool's result; ['feature']['id'] and ['name'] name the new feature."""
    a = {'kind': kind, 'inputs': inputs}
    if name is not None: a['name'] = name
    if equations: a['equations'] = equations
    if allow_failure: a['allow_failure'] = True
    return cc.feature_add(**a)
part.add = add

def edit(feature, equations=None, allow_failure=False, **inputs):
    """Change inputs of a feature (id or name): edit('Extrude1', depth=25). equations={'depth': None} removes an equation."""
    a = {'feature': feature, 'inputs': inputs}
    if equations: a['equations'] = equations
    if allow_failure: a['allow_failure'] = True
    return cc.feature_edit(**a)
part.edit = edit

def rename(feature, name):
    """Give a feature a new name."""
    return cc.feature_rename(feature=feature, name=name)
part.rename = rename

def suppress(feature, suppressed=True, allow_failure=False):
    """Turn a feature off (or on again with suppressed=False). Refused when a feature that needs it would then fail, unless allow_failure=True."""
    return cc.feature_suppress(feature=feature, suppressed=bool(suppressed), allow_failure=bool(allow_failure))
part.suppress = suppress

def delete(feature, cascade=False):
    """Delete a feature. Refused (and says which features need it) unless cascade=True, which deletes those too."""
    return cc.feature_delete(feature=feature, cascade=bool(cascade))
part.delete = delete

def move(feature, to=None, after=None):
    """Move a feature to index to, or just after the feature named after. Refused with the reason when it would come before something it needs."""
    a = {'feature': feature}
    if to is not None: a['to'] = to
    if after is not None: a['after'] = after
    return cc.feature_move(**a)
part.move = move

def rollback(to=None):
    """Roll the history back so that feature 'to' is the last one built; rollback() with nothing rolls forward to the end."""
    return cc.history_rollback(to=to)
part.rollback = rollback

def kernel(name=None):
    """kernel('exact') names the kernel the part is built on: 'exact' (the Exact Solids add-on) or 'mesh' (the default kernel); it is saved with the part. kernel() returns what the part names, or None."""
    if name is None: return cc.part_kernel()['kernel']
    return cc.part_kernel(kernel=name)
part.kernel = kernel

def param(name, value=None):
    """param('width') returns the parameter's value in mm; param('width', 80) sets it (a number or an expression such as 'depth * 2'), adding the parameter when it does not exist yet, and rebuilds."""
    ps = cc.params_list()['variables']
    cur = [p for p in ps if p['name'] == name]
    if value is None:
        if not cur: raise cc.ToolError('There is no parameter "' + name + '".')
        return cur[0]['value']
    if cur: cc.param_set(name=name, value=value)
    else: cc.param_add(name=name, value=value)
    return param(name)
part.param = param

def rebuild():
    """Rebuild the part and return {'features': [...states...], 'failing': [...], 'solid': {...volume, bbox...}}."""
    return cc.part_rebuild()
part.rebuild = rebuild

def volume():
    """The volume of the built solid in mm3 (all bodies), or 0 when there is none."""
    return sum(b['volume'] for b in cc.bodies_list()['bodies'])
part.volume = volume

class Ref(dict):
    """A face or an edge of the part, found by its name. Give it to a feature as an input: fillet([ref], 2), sketch(ref). It prints as its name."""
    def __init__(self, ref, name):
        super().__init__(ref); self.name = name
    def __repr__(self): return self.name
    __str__ = __repr__
part.Ref = Ref

def _find(**what):
    r = cc.names_list(**{k: v for k, v in what.items() if v is not None})
    return Ref(r['ref'], r['name'])

def face(name, at=None):
    """A face by name: face('Extrude1.end'), face('Extrude1.side:L1') (L1 = the first line of the sketch; a name given to a sketch entity works too). at=[x, y, z] picks one of several pieces with one name."""
    return _find(face=name, at=None if at is None else list(at))
part.face = face
_face = face

def edge(a, b, at=None):
    """The edge between two faces: edge('Extrude1.end', 'Extrude1.side:L1'). a and b are names or faces from face(). When several edges join the two faces, at=[x, y, z] picks the nearest."""
    a, b = [x.name if isinstance(x, Ref) else x for x in (a, b)]
    return _find(edge=[a, b], at=None if at is None else list(at))
part.edge = edge

def faces():
    """Every named face of the built part."""
    return [Ref(f['ref'], f['name']) for f in cc.names_list()['faces']]
part.faces = faces

def edges(face=None):
    """Every named edge of the built part; edges('Extrude1.end') keeps the edges around that face."""
    es = cc.names_list()['edges']
    if face is not None:
        want = (face if isinstance(face, Ref) else _face(face)).name
        es = [e for e in es if want in e['faces']]
    return [Ref(e['ref'], e['name']) for e in es]
part.edges = edges

def bodies():
    """The names of the bodies of the built part, whole (not cut short)."""
    return [b['name'] for b in cc.names_list()['bodies']]
part.bodies = bodies

def _named_part(name):
    """A placed part of the open assembly by its name: its id, name, position (mm) and turn. The assembly tools take that name."""
    offset = 0
    while True:
        d = cc.assembly_describe(offset=offset, limit=1000)
        rows = d.get('parts', d.get('instances', []))
        for r in rows:
            if r['name'] == name: return r
        offset += len(rows)
        if len(rows) < 1000: raise cc.ToolError('There is no part "' + name + '" in this assembly.')
part.part = _named_part
assembly = _types.SimpleNamespace(part=_named_part)   # cadcraft.assembly.part('Bracket left'), the same as cadcraft.part.part
cadcraft.assembly = assembly

def fillet(edges, r, name=None, **inputs):
    """Round edges: fillet(edge('Extrude1.end', 'Extrude1.side:L1'), 2), or a list of edges."""
    return add('fillet', name=name, edges=[edges] if isinstance(edges, (Ref, str)) else list(edges), r=r, **inputs)
part.fillet = fillet

def chamfer(edges, d, name=None, **inputs):
    """Bevel edges: chamfer(edge(...), 1), or a list of edges."""
    return add('chamfer', name=name, edges=[edges] if isinstance(edges, (Ref, str)) else list(edges), d=d, **inputs)
part.chamfer = chamfer

class Sketch:
    """A sketch being described. Add geometry with line / rect / circle / arc / point / polyline, then dim() and constrain(), then finish(): the sketch is made in one step.
    Give an entity name= to use it in dim() and constrain(): a line's ends are 'name.start' and 'name.end', a circle's center 'name.center', a rect's lines 'name.bottom' 'name.right' 'name.top' 'name.left' and corners 'name.p1' to 'name.p4'."""
    def __init__(self, plane, name=None):
        self.plane = plane; self.name = name; self._e = []; self._d = []; self._c = []; self.result = None
    def _add(self, e, name, construction):
        if name is not None: e['name'] = name
        if construction: e['construction'] = True
        self._e.append(e); return self
    def line(self, p1, p2, name=None, construction=False):
        """A line from [x, y] to [x, y]."""
        return self._add({'type': 'line', 'from': list(p1), 'to': list(p2)}, name, construction)
    def rect(self, corner, opposite=None, width=None, height=None, name=None, construction=False):
        """A rectangle from a corner to the opposite corner, or from a corner with width and height."""
        e = {'type': 'rect', 'corner': list(corner)}
        if opposite is not None: e['opposite'] = list(opposite)
        if width is not None: e['width'] = width
        if height is not None: e['height'] = height
        return self._add(e, name, construction)
    def circle(self, center, radius, name=None, construction=False):
        """A circle about [x, y] with this radius."""
        return self._add({'type': 'circle', 'center': list(center), 'radius': radius}, name, construction)
    def arc(self, center, start, end, name=None, construction=False):
        """An arc about center, counter-clockwise from start to end (end sets the direction; the radius is the start's)."""
        return self._add({'type': 'arc', 'center': list(center), 'start': list(start), 'end': list(end)}, name, construction)
    def point(self, at, name=None):
        """A point: where a hole goes."""
        return self._add({'type': 'point', 'at': list(at)}, name, False)
    def polyline(self, points, closed=False, name=None, construction=False):
        """Lines through the points, joined end to end; closed=True joins the last to the first."""
        return self._add({'type': 'polyline', 'points': [list(p) for p in points], 'closed': bool(closed)}, name, construction)
    def dim(self, kind, *refs, value=None, equation=None):
        """A dimension: kind is 'distance', 'hdistance', 'vdistance', 'radius', 'diameter' or 'angle'; refs name the entities (or points like 'a.start'); value in mm or degrees; equation='width / 2' drives it from a parameter."""
        d = {'type': kind, 'refs': list(refs)}
        if value is not None: d['value'] = value
        if equation is not None: d['equation'] = equation
        self._d.append(d); return self
    def constrain(self, kind, *refs):
        """A relation the solver has: 'coincident', 'horizontal', 'vertical', 'parallel', 'perpendicular', 'tangent', 'equal', 'concentric', 'midpoint', 'symmetric', 'fix' ..."""
        self._c.append({'type': kind, 'refs': list(refs)}); return self
    def finish(self, allow_failure=False):
        """Make the sketch. Returns the tool's result; the sketch's name is then in .name (and ['feature']['id'] in the result)."""
        a = {'plane': self.plane, 'entities': self._e}
        if self._d: a['dimensions'] = self._d
        if self._c: a['constraints'] = self._c
        if self.name is not None: a['name'] = self.name
        if allow_failure: a['allow_failure'] = True
        self.result = cc.sketch_add(**a)
        self.name = self.result['feature']['name']; self.id = self.result['feature']['id']
        return self.result

def sketch(plane, name=None):
    """Start describing a sketch on a plane: 'front', 'top', 'right', a face (a handle from cadcraft.faces_list(), or a name like 'f2.end') or a plane feature's name. Returns a builder; call .finish() to make it."""
    return Sketch(plane, name)
part.sketch = sketch
part.Sketch = Sketch
`;
