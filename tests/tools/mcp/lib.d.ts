/* SPDX-License-Identifier: Apache-2.0 */
/** Types of lib.mjs, the package as a JavaScript library. */

export type PermissionGroup = 'read' | 'edit' | 'save' | 'export';

export type ErrorCode =
  | 'invalid_argument' | 'not_found' | 'permission_needed' | 'outside_folders' | 'busy' | 'not_open'
  | 'unsupported' | 'too_large' | 'result_too_large' | 'conflict' | 'needs_person' | 'failed';

/** What a failed open(), call() or convert() throws. `message` is the tool's own sentence. */
export class CadCraftError extends Error {
  constructor(message: string, code?: ErrorCode, next?: string[]);
  code: ErrorCode;
  /** Things to try. */
  next: string[];
}

export interface ToolDefinition {
  name: string;
  title: string;
  description: string;
  /** JSON Schema of the arguments. */
  inputSchema: { type: 'object'; properties?: Record<string, unknown>; required?: string[]; [key: string]: unknown };
  annotations?: Record<string, unknown>;
  outputSchema?: Record<string, unknown>;
  _meta?: Record<string, unknown>;
}

export interface OpenOptions {
  /** A file name for bytes: its ending says what they are. */
  name?: string;
  /** Folders files may be read from and written to. Default: the current folder and the opened file's folder. */
  roots?: string[];
  /** Permission groups. Default: all four. */
  allow?: PermissionGroup[];
}

export type FileKind = 'drawing' | 'ifc' | 'takeoff' | 'part' | 'site' | 'project';

export interface Session {
  /** The handle of the opened file. call() fills it in for tools that take `doc`. */
  readonly doc: string;
  readonly kind: FileKind;
  /** Null when the session was opened from bytes. */
  readonly path: string | null;
  /** What the opening tool answered. */
  readonly info: Record<string, any>;
  tools(): ToolDefinition[];
  /** Run a tool; its answer as plain data. Answers over 64 KB are refused: page with `limit` and `offset`. */
  call<T = any>(name: string, args?: Record<string, unknown>): Promise<T>;
  /** Free the file. Unsaved edits are dropped. */
  close(): Promise<void>;
}

export interface ConvertOptions {
  /** Drawing version: '2000' to '2018'. */
  version?: string;
  /** Drawing format: 'dwg', 'dxf' (R12), 'dxf2000' to 'dxf2018'. */
  format?: string;
  /** STEP schema for a part: '203', '214' or '242'. */
  ap?: string;
  paper?: 'a4' | 'a3' | 'letter' | 'tabloid';
  view?: string | number;
  layout?: 'pages' | 'sheet';
  instructions?: boolean;
}

export interface ConvertResult {
  ok: true;
  from: string;
  out?: string;
  bytes?: number;
  notes?: string[];
  [key: string]: unknown;
}

export const version: string;
export function open(source: string | URL | Uint8Array | ArrayBuffer, options?: OpenOptions): Promise<Session>;
export function tools(): ToolDefinition[];
/** Run a tool that needs no file opened by open() (ifc_new, files_list). Handles last until close(). Folder: the current one. */
export function call<T = any>(name: string, args?: Record<string, unknown>): Promise<T>;
/** Drop what call() opened. A session from open() has its own close(). */
export function close(): Promise<void>;
export function convert(input: string | URL, output: string | URL, options?: ConvertOptions): Promise<ConvertResult>;
