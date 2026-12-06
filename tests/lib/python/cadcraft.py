# SPDX-License-Identifier: Apache-2.0
"""cadcraft: drive CadCraft from a Python program that runs outside the app (PY.5).

The same `cadcraft` module you meet inside the apps (the Python scripting add-on), for a batch job, a server or another
pipeline. Each function is one of the tools CadCraft offers to assistants; the function names and keyword arguments are
the same as in the app, so a script written in the app runs here with only the first lines changed:

    import cadcraft
    cc = cadcraft.connect_studio()                      # the open CadCraft Studio (a person starts Studio first)
    # or: cc = cadcraft.connect(root='~/Drawings', allow=['read', 'edit', 'save'])    # no window: files in a folder

    print(cc.tools('read')[:3])
    info = cc.drawing_describe(path='plan.dxf')         # a tool is a function, keyword arguments only
    cc.close()

How it talks. Nothing is installed in CadCraft and nothing listens for your program: the package starts CadCraft's own
`cadcraft-mcp` program (the one AI assistants use; Node 20.19 or newer, or `npx`) and speaks its protocol (MCP over
standard input and output, JSON lines). `connect_studio()` starts `cadcraft-mcp connect`, which finds the open Studio
by the file Studio writes for its own user (so no token is ever typed into your code). `connect(root=...)` starts the
headless server, which reads and writes only inside the folders you name and only the permission groups you allow
(read, edit, save, export; the default is read). What a tool can do is decided by CadCraft, never by this file.

Standard library only. One call at a time per session. A failing tool raises `cadcraft.ToolError` with the tool's own
message; a program that cannot be started or stops raises `cadcraft.ConnectionError`.
"""
from __future__ import annotations

import json
import keyword
import os
import queue
import re
import shlex
import shutil
import subprocess
import threading
import time
import types

__version__ = '0.1.0'
__all__ = ['connect', 'connect_studio', 'Session', 'ToolError', 'ConnectionError', 'tool_name']

PROTOCOL_VERSION = '2025-06-18'
DEFAULT_TIMEOUT = 120.0


class ToolError(Exception):
    """A tool refused or failed; the message is the tool's own."""


class ConnectionError(Exception):  # noqa: A001 - same word as the builtin on purpose: it says what failed
    """The CadCraft program could not be started, did not answer, or stopped."""


def tool_name(text: str) -> str:
    """Any tool or argument name -> a valid Python name (the same rule as inside the apps)."""
    s = re.sub(r'[^A-Za-z0-9_]+', '_', str(text)).strip('_') or 'x'
    if s[0].isdigit():
        s = '_' + s
    if keyword.iskeyword(s) and s != 'type':
        s += '_'
    return s


def _one_line(s) -> str:
    return re.sub(r'\s+', ' ', str(s or '')).strip()


def _type_text(p) -> str:
    if not isinstance(p, dict):
        return 'any'
    if 'enum' in p:
        return 'one of ' + ', '.join(json.dumps(x) for x in p['enum'])
    t = p.get('type')
    if isinstance(t, list):
        t = ' or '.join(t)
    return {'integer': 'int', 'number': 'float', 'string': 'str', 'boolean': 'bool', 'array': 'list', 'object': 'dict'}.get(t, t or 'any')


def _describe(defn: dict, py: str) -> dict:
    schema = defn.get('inputSchema') if isinstance(defn.get('inputSchema'), dict) else {}
    props = schema.get('properties') if isinstance(schema.get('properties'), dict) else {}
    required = set(schema.get('required') or [])
    taken, args = set(), []
    for k, p in props.items():
        if k == 'preview':
            continue
        a = tool_name(k)
        i = 2
        while a in taken:
            a = f'{tool_name(k)}_{i}'
            i += 1
        taken.add(a)
        args.append({'name': k, 'py': a, 'required': k in required, 'type': _type_text(p), 'description': _one_line(p.get('description') if isinstance(p, dict) else '')})
    args.sort(key=lambda a: not a['required'])
    lines = [_one_line(defn.get('description') or defn.get('title') or defn.get('name'))]
    if args:
        lines += ['', 'Arguments (keyword only; None means not given):']
        for a in args:
            lines.append(f"  {a['py']} ({a['type']}{', required' if a['required'] else ''})" + (f": {a['description']}" if a['description'] else ''))
    lines += ['', "Returns the tool's result as plain Python data. A failure raises cadcraft.ToolError."]
    return {'name': defn['name'], 'py': py, 'args': args, 'doc': '\n'.join(lines), 'summary': _one_line(defn.get('description') or defn.get('title') or defn['name'])[:160]}


def _unwrap(result):
    """An MCP tool result -> plain data, or ToolError with the tool's message."""
    if isinstance(result, dict) and isinstance(result.get('content'), list):
        text = '\n'.join(b.get('text', '') for b in result['content'] if isinstance(b, dict) and b.get('type') == 'text')
        if result.get('isError'):
            raise ToolError(text or 'The tool failed.')
        if result.get('structuredContent') is not None:
            return result['structuredContent']
        try:
            return json.loads(text)
        except ValueError:
            return text
    return result


class Session:
    """One running CadCraft program and its tools as Python functions. Use as `with connect(...) as cc:` or call `close()`."""

    def __init__(self, argv, env=None, timeout=DEFAULT_TIMEOUT):
        self.timeout = timeout
        self._argv = list(argv)
        self._lock = threading.Lock()
        self._id = 0
        self._lines: 'queue.Queue[str | None]' = queue.Queue()
        self._metas: dict = {}
        self._closed = False
        try:
            self._proc = subprocess.Popen(self._argv, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                          env={**os.environ, **(env or {})}, text=True, encoding='utf-8', bufsize=1)
        except OSError as e:
            raise ConnectionError(f'Could not start {self._argv[0]}: {e}') from None
        threading.Thread(target=self._read, daemon=True).start()
        try:
            init = self._request('initialize', {'protocolVersion': PROTOCOL_VERSION, 'capabilities': {}, 'clientInfo': {'name': 'cadcraft-python', 'version': __version__}})
            self.server = init.get('serverInfo') if isinstance(init, dict) else None
            self._send({'jsonrpc': '2.0', 'method': 'notifications/initialized'})
            self.refresh()
        except BaseException:
            self.close()
            raise

    # ---- transport
    def _read(self):
        try:
            for line in self._proc.stdout:
                self._lines.put(line)
        finally:
            self._lines.put(None)

    def _send(self, msg):
        try:
            self._proc.stdin.write(json.dumps(msg, allow_nan=False) + '\n')
            self._proc.stdin.flush()
        except (OSError, ValueError) as e:
            raise ConnectionError('CadCraft stopped: ' + str(e)) from None

    def _request(self, method, params=None, timeout=None):
        with self._lock:
            self._id += 1
            rid = self._id
            self._send({'jsonrpc': '2.0', 'id': rid, 'method': method, 'params': params or {}})
            deadline = time.monotonic() + (timeout or self.timeout)
            while True:
                left = deadline - time.monotonic()
                if left <= 0:
                    raise ConnectionError(f'CadCraft did not answer {method} within {int(timeout or self.timeout)} seconds.')
                try:
                    line = self._lines.get(timeout=left)
                except queue.Empty:
                    continue
                if line is None:
                    raise ConnectionError('CadCraft stopped before it answered. ' + self._hint())
                try:
                    m = json.loads(line)
                except ValueError:
                    continue
                if not isinstance(m, dict) or m.get('id') != rid:
                    continue    # a notification, or an answer to something else
                if 'error' in m:
                    e = m['error'] if isinstance(m['error'], dict) else {}
                    raise ToolError(str(e.get('message') or 'The request failed.'))
                return m.get('result')

    def _hint(self):
        return 'Is Node 20.19 or newer installed, and (for connect_studio) is CadCraft Studio open?'

    # ---- tools
    def refresh(self):
        """Read the tool list again (Studio's list changes with the apps that are open)."""
        defs, cursor = [], None
        for _ in range(50):
            r = self._request('tools/list', {'cursor': cursor} if cursor else {}) or {}
            defs += [d for d in r.get('tools', []) if isinstance(d, dict) and isinstance(d.get('name'), str)]
            cursor = r.get('nextCursor')
            if not cursor:
                break
        used, metas = {'tools', 'call', 'close', 'refresh', 'server', 'timeout', 'ToolError'}, {}
        for d in defs:
            py = tool_name(d['name'])
            i = 2
            while py in used:
                py = f'{tool_name(d["name"])}_{i}'
                i += 1
            used.add(py)
            metas[py] = _describe(d, py)
        self._metas = metas
        return len(metas)

    def tools(self, group=None):
        """The tools: [{'name', 'function', 'description'}]. `group` is accepted for scripts written in the app (read/edit/save/export); the program already
        offers only the groups you allowed, so it filters nothing here."""
        return [{'name': m['name'], 'function': m['py'], 'description': m['summary']} for m in self._metas.values()]

    def call(self, name, **arguments):
        """Call a tool by its own name (the one the app lists); same as the function."""
        meta = next((m for m in self._metas.values() if m['name'] == name), None)
        if meta is None:
            raise ToolError(f'There is no tool "{name}" here. cc.tools() lists them.')
        return self._call(meta, arguments)

    def _call(self, meta, arguments):
        names = {a['py']: a['name'] for a in meta['args']}
        unknown = [k for k in arguments if k not in names]
        if unknown:
            raise TypeError(f"{meta['py']}() got an unexpected argument '{unknown[0]}'")
        missing = [a['py'] for a in meta['args'] if a['required'] and arguments.get(a['py']) is None]
        if missing:
            raise TypeError(f"{meta['py']}() missing required argument '{missing[0]}'")
        payload = {names[k]: v for k, v in arguments.items() if v is not None}
        try:
            return _unwrap(self._request('tools/call', {'name': meta['name'], 'arguments': payload}))
        except (TypeError, ValueError) as e:
            raise ToolError('An argument cannot be sent: ' + str(e)) from None

    def __getattr__(self, py):
        if py.startswith('_'):
            raise AttributeError(py)
        meta = self.__dict__.get('_metas', {}).get(py)
        if meta is None:
            raise AttributeError(f"This CadCraft session has no tool '{py}'. cc.tools() lists them.")

        def f(*args, **kw):
            if args:
                raise TypeError(f"{py}() takes keyword arguments only")
            return self._call(meta, kw)
        f.__name__ = py
        f.__doc__ = meta['doc']
        return f

    def __dir__(self):
        return sorted(set(super().__dir__()) | set(self._metas))

    # ---- end
    def close(self):
        if self._closed:
            return
        self._closed = True
        try:
            self._proc.stdin.close()
        except Exception:
            pass
        try:
            self._proc.wait(timeout=3)
        except Exception:
            self._proc.kill()

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()


def _launcher(command):
    if command:
        return list(command) if isinstance(command, (list, tuple)) else shlex.split(command)
    env = os.environ.get('CADCRAFT_MCP')
    if env:
        return shlex.split(env)
    exe = shutil.which('cadcraft-mcp')
    if exe:
        return [exe]
    npx = shutil.which('npx')
    if npx:
        return [npx, '-y', '@getcadcraft/mcp']
    raise ConnectionError('Neither cadcraft-mcp nor npx was found. Install Node 20.19 or newer, then run `npm i -g @getcadcraft/mcp` (or set CADCRAFT_MCP to the command).')


def connect(root, allow=('read',), command=None, timeout=DEFAULT_TIMEOUT):
    """Start CadCraft's headless server on one or more folders: files only inside them, tools only from `allow`
    ('read', 'edit', 'save', 'export'). No window is needed. `command` overrides how cadcraft-mcp is started."""
    roots = [root] if isinstance(root, (str, os.PathLike)) else list(root)
    if not roots:
        raise ValueError('connect() needs at least one folder (root=...)')
    argv = _launcher(command)
    for r in roots:
        argv += ['--root', os.path.abspath(os.path.expanduser(os.fspath(r)))]
    argv += ['--allow', ','.join(allow)]
    return Session(argv, timeout=timeout)


def connect_studio(command=None, timeout=DEFAULT_TIMEOUT):
    """Connect to the open CadCraft Studio on this computer, through its own hub. Studio's Settings > Assistants decides which
    tools you get and shows what your program does. Studio must be running."""
    return Session(_launcher(command) + ['connect'], timeout=timeout)
