/* SPDX-License-Identifier: Apache-2.0 */
/**
 * prelude.js — the Python side (PY.1): one string, run first inside CPython. It talks to the host through one device,
 * /dev/cs: a call is one JSON request written there and its answer read back at once (the read is where the host may take
 * time: runner.js suspends the WebAssembly program until the answer is in). It builds the `cadcraft` module from the job's
 * tool list, runs the script with a line budget, and reports an error with the script's own line number.
 */
export const PRELUDE = String.raw`
import json as _json, math as _math, sys as _sys, builtins as _bi, os as _os, ast as _ast, types as _types, inspect as _inspect, traceback as _tb

_fd = _os.open('/dev/cs', _os.O_RDWR)
class _Stopped(BaseException):
    pass

def _rpc(*a):
    _os.write(_fd, _json.dumps(a, allow_nan=False).encode())
    parts = []
    while True:
        b = _os.read(_fd, 1 << 20)
        if not b: break
        parts.append(b)
    r = _json.loads(b''.join(parts))
    if 'e' in r: raise _HostError(r['e'])
    return r.get('r')

class _HostError(Exception):
    pass

_job = _rpc('job')
_FILE = _job.get('file') or 'script.py'

# ---- the cadcraft module: one function per tool of the app, made from the tool list
cadcraft = _types.ModuleType('cadcraft')
cadcraft.__doc__ = 'The tools of ' + str(_job.get('app') or 'this app') + ' as Python functions. cadcraft.tools() lists them; help(cadcraft.<name>) says what one does.'
class ToolError(Exception):
    """A tool refused or failed; the message is the tool's own."""
cadcraft.ToolError = ToolError
ToolError.__module__ = 'cadcraft'

def _call(name, payload):
    try:
        return _rpc('tool', name, payload)
    except _HostError as e:
        raise ToolError(str(e)) from None
    except (TypeError, ValueError) as e:
        raise ToolError('An argument cannot be sent to the app: ' + str(e)) from None

def _make(meta):
    params = []
    for a in meta['args']:
        params.append(_inspect.Parameter(a['py'], _inspect.Parameter.KEYWORD_ONLY, default=(_inspect.Parameter.empty if a['required'] else None)))
    sig = _inspect.Signature(params)
    names = {a['py']: a['name'] for a in meta['args']}
    def f(*args, **kw):
        bound = sig.bind(*args, **kw)
        payload = {names[k]: v for k, v in bound.arguments.items() if v is not None}
        return _call(meta['name'], payload)
    f.__name__ = meta['py']
    f.__qualname__ = meta['py']
    f.__doc__ = meta['doc']
    f.__module__ = 'cadcraft'
    f.__signature__ = sig
    return f

_METAS = _job['tools']
for _m in _METAS:
    setattr(cadcraft, _m['py'], _make(_m))

def _tools(group=None):
    """A list of the tools this app offers: [{'name', 'function', 'group', 'description'}]. group = 'read', 'edit', 'save' or 'export' keeps one kind."""
    return [{'name': m['name'], 'function': m['py'], 'group': m['group'], 'description': m['summary']} for m in _METAS if group is None or m['group'] == group]
_tools.__name__ = 'tools'
cadcraft.tools = _tools
cadcraft.app = _job.get('app')
cadcraft.inputs = dict(_job.get('inputs') or {})   # PY.3: what the person typed in the form of a script button (an empty dict when there is none)
_sys.modules['cadcraft'] = cadcraft

# ---- PY.2: an app's own Python helpers (cadcraft.part in PartCraft), sent with the job and run once here
for _i, _x in enumerate(_job.get('extras') or []):
    exec(compile(_x, '<cadcraft-extra-' + str(_i) + '>', 'exec'), {'__name__': 'cadcraft_extra', '__builtins__': _bi, 'cadcraft': cadcraft})

# ---- help(): the text of the docstring, printed (the stock help() opens a pager, which does not exist here)
def _help(obj=None):
    if obj is None:
        print('Type help(cadcraft.<name>) for a tool, or cadcraft.tools() for the list.')
        return
    name = getattr(obj, '__name__', type(obj).__name__)
    try: sig = str(_inspect.signature(obj))
    except Exception: sig = ''
    print('Help on ' + name + ':\n\n' + name + sig + '\n\n' + (_inspect.getdoc(obj) or ''))
_bi.help = _help

# ---- run the script
def _run(src, ns, budget):
    code = compile(src, _FILE, 'exec')
    count = [0, 0]
    def tr(frame, event, arg):
        if event == 'line':
            count[0] += 1
            if count[0] >= 1000:
                count[0] = 0
                count[1] += 1000
                if budget and count[1] >= budget: _rpc('budget', budget)   # the host ends the program here: nothing in Python can catch it
        return tr
    _sys.settrace(tr)
    try: exec(code, ns)
    finally: _sys.settrace(None)

# ---- Step (MW.437): one top-level statement at a time in this one interpreter, so every variable stays. Before each statement the host is
# asked to "pause" with its first and last line; the answer comes when the person presses Step or Run to the cursor (or Stop ends the run).
def _run_steps(src, ns, budget):
    tree = _ast.parse(src, _FILE, 'exec')
    off = _job.get('offset', 0)
    for node in tree.body:
        first = min([node.lineno] + [d.lineno for d in getattr(node, 'decorator_list', [])])
        _rpc('pause', first + off, node.end_lineno + off)
        code = compile(_ast.Module(body=[node], type_ignores=[]), _FILE, 'exec')
        exec(code, ns)

# ---- Notebook (MW.583): one interpreter runs cell after cell in one namespace. The host is asked for the next "cell" (and given what the
# last one gave); the answer comes when the person runs one. A cell's value is its last line when that line is an expression, as at a prompt.
def _short(v):
    try: s = v if isinstance(v, str) else repr(v)
    except BaseException: s = '<' + type(v).__name__ + '>'
    return s[:201]

def _shape(v):
    try:
        if isinstance(v, (list, tuple)) and v:
            top = v[:200]
            if all(isinstance(r, dict) for r in top):
                head = []
                for r in top:
                    for k in r:
                        if k not in head: head.append(k)
                head = head[:31]
                return {'type': 'table', 'head': [_short(h) for h in head], 'rows': [[_short(r[h]) if h in r else '' for h in head] for r in top], 'total': len(v)}
            if all(isinstance(r, (list, tuple)) for r in top):
                return {'type': 'table', 'head': None, 'rows': [[_short(x) for x in r[:31]] for r in top], 'total': len(v)}
        return {'type': 'text', 'text': repr(v)[:20001]}
    except BaseException as e:
        return {'type': 'text', 'text': '<' + type(v).__name__ + '>'}

def _run_cell(src, ns, name, budget):
    count = [0, 0]
    def tr(frame, event, arg):
        if event == 'line':
            count[0] += 1
            if count[0] >= 1000:
                count[0] = 0
                count[1] += 1000
                if budget and count[1] >= budget: _rpc('budget', budget)
        return tr
    res = {}
    try:
        tree = _ast.parse(src, name, 'exec')
        last = None
        if tree.body and isinstance(tree.body[-1], _ast.Expr):
            last = _ast.Expression(body=tree.body.pop().value)
        code = compile(tree, name, 'exec')
        value = compile(last, name, 'eval') if last is not None else None
        _sys.settrace(tr)
        try:
            exec(code, ns)
            if value is not None:
                v = eval(value, ns)
                if v is not None:
                    ns['_'] = v
                    res['value'] = _shape(v)
        finally:
            _sys.settrace(None)
    except SystemExit:
        pass
    except BaseException as e:
        frames = [f for f in _tb.extract_tb(e.__traceback__) if f.filename == name]
        line = frames[-1].lineno if frames else None
        if isinstance(e, SyntaxError) and e.filename == name: line = e.lineno
        try: message = ''.join(_tb.format_exception_only(type(e), e)).strip().split('\n')[-1]
        except BaseException: message = type(e).__name__
        res['error'] = {'message': message[:2000], 'line': line}
    try:
        _sys.stdout.flush(); _sys.stderr.flush()
    except BaseException:
        pass
    return res

def _session():
    ns = {'__name__': '__main__', '__builtins__': _bi}
    reply, k = None, 0
    while True:
        c = _rpc('cell', reply)
        k += 1
        reply = _run_cell(c['src'], ns, 'cell-' + str(k), _job.get('budget') or 0)

def _main():
    if _job.get('session'):
        _session()
        return
    ns = {'__name__': '__main__', '__builtins__': _bi}
    try:
        (_run_steps if _job.get('step') else _run)(_job['src'], ns, _job.get('budget') or 0)
    except SystemExit:
        pass
    except BaseException as e:
        line = None
        frames = [f for f in _tb.extract_tb(e.__traceback__) if f.filename == _FILE]
        if frames: line = frames[-1].lineno
        if isinstance(e, SyntaxError) and e.filename == _FILE: line = e.lineno
        if line is not None: line += _job.get('offset', 0)
        out = ['Traceback (most recent call last):']
        for f in frames:
            out.append('  File "' + _FILE + '", line ' + str(f.lineno + _job.get('offset', 0)) + ', in ' + f.name)
            if f.line: out.append('    ' + f.line.strip())
        if isinstance(e, SyntaxError): out = ['  File "' + _FILE + '", line ' + str(line) + '', '    ' + (e.text or '').strip()]
        out.append(''.join(_tb.format_exception_only(type(e), e)).rstrip())
        _sys.stderr.write('\n'.join(out) + '\n')
        _rpc('error', {'message': ''.join(_tb.format_exception_only(type(e), e)).strip().split('\n')[-1], 'line': line, 'kind': 'error'})

_main()
`;
