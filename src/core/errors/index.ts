/**
 * Structured error codes emitted by the note schema, front-matter parser, loader, and CLI.
 */
export type NoteErrorCode =
  | 'NOTE_NOT_FOUND'
  | 'NOTE_READ_ERROR'
  | 'INVALID_NOTES_DIRECTORY'
  | 'INVALID_WORKSPACE_ROOT'
  | 'INVALID_PATH'
  | 'PATH_ESCAPES_WORKSPACE'
  | 'UNSUPPORTED_ENCODING'
  | 'MISSING_INDEX_FILE'
  | 'INDEX_READ_ERROR'
  | 'MISSING_FRONT_MATTER'
  | 'UNCLOSED_FRONT_MATTER'
  | 'MALFORMED_FRONT_MATTER_LINE'
  | 'DUPLICATE_FRONT_MATTER_KEY'
  | 'MALFORMED_LIST_VALUE'
  | 'UNKNOWN_FRONT_MATTER_FIELD'
  | 'MISSING_REQUIRED_FIELD'
  | 'INVALID_FIELD_VALUE'
  | 'INVALID_ID'
  | 'ID_MISMATCH'
  | 'DUPLICATE_NOTE_ID'
  | 'INVALID_TAG'
  | 'EMPTY_NOTE_BODY'
  | 'INVALID_LEGACY_ENTRY'
  | 'INVALID_INDEX_INPUT'
  | 'INVALID_QUERY'
  | 'INVALID_TAG_FILTER'
  | 'INVALID_SORT'
  | 'INVALID_ORDER'
  | 'INVALID_LIMIT'
  | 'INVALID_OFFSET'
  | 'INVALID_INPUT';

/** Stable process exit codes shared by the CLI and library consumers. */
export const EXIT_CODES = {
  SUCCESS: 0,
  UNEXPECTED_ERROR: 1,
  INVALID_INPUT: 2,
  FORMAT_ERROR: 3,
  CONFLICT_ERROR: 4,
  IO_ERROR: 5,
} as const;

export type ExitCode = (typeof EXIT_CODES)[keyof typeof EXIT_CODES];

/** Deterministic mapping from every structured error code to a process exit code. */
export const ERROR_EXIT_CODES: Record<NoteErrorCode, ExitCode> = {
  NOTE_NOT_FOUND: EXIT_CODES.INVALID_INPUT,
  NOTE_READ_ERROR: EXIT_CODES.IO_ERROR,
  INVALID_NOTES_DIRECTORY: EXIT_CODES.INVALID_INPUT,
  INVALID_WORKSPACE_ROOT: EXIT_CODES.INVALID_INPUT,
  INVALID_PATH: EXIT_CODES.INVALID_INPUT,
  PATH_ESCAPES_WORKSPACE: EXIT_CODES.INVALID_INPUT,
  UNSUPPORTED_ENCODING: EXIT_CODES.INVALID_INPUT,
  MISSING_INDEX_FILE: EXIT_CODES.INVALID_INPUT,
  INDEX_READ_ERROR: EXIT_CODES.IO_ERROR,
  MISSING_FRONT_MATTER: EXIT_CODES.FORMAT_ERROR,
  UNCLOSED_FRONT_MATTER: EXIT_CODES.FORMAT_ERROR,
  MALFORMED_FRONT_MATTER_LINE: EXIT_CODES.FORMAT_ERROR,
  DUPLICATE_FRONT_MATTER_KEY: EXIT_CODES.CONFLICT_ERROR,
  MALFORMED_LIST_VALUE: EXIT_CODES.FORMAT_ERROR,
  UNKNOWN_FRONT_MATTER_FIELD: EXIT_CODES.FORMAT_ERROR,
  MISSING_REQUIRED_FIELD: EXIT_CODES.FORMAT_ERROR,
  INVALID_FIELD_VALUE: EXIT_CODES.FORMAT_ERROR,
  INVALID_ID: EXIT_CODES.FORMAT_ERROR,
  ID_MISMATCH: EXIT_CODES.CONFLICT_ERROR,
  DUPLICATE_NOTE_ID: EXIT_CODES.CONFLICT_ERROR,
  INVALID_TAG: EXIT_CODES.FORMAT_ERROR,
  EMPTY_NOTE_BODY: EXIT_CODES.FORMAT_ERROR,
  INVALID_LEGACY_ENTRY: EXIT_CODES.FORMAT_ERROR,
  INVALID_INDEX_INPUT: EXIT_CODES.INVALID_INPUT,
  INVALID_QUERY: EXIT_CODES.INVALID_INPUT,
  INVALID_TAG_FILTER: EXIT_CODES.INVALID_INPUT,
  INVALID_SORT: EXIT_CODES.INVALID_INPUT,
  INVALID_ORDER: EXIT_CODES.INVALID_INPUT,
  INVALID_LIMIT: EXIT_CODES.INVALID_INPUT,
  INVALID_OFFSET: EXIT_CODES.INVALID_INPUT,
  INVALID_INPUT: EXIT_CODES.INVALID_INPUT,
};

/** Resolve the stable exit code for a code known to this module (defaults to unexpected error). */
export function exitCodeForCode(code: string): ExitCode {
  return Object.hasOwn(ERROR_EXIT_CODES, code)
    ? ERROR_EXIT_CODES[code as NoteErrorCode]
    : EXIT_CODES.UNEXPECTED_ERROR;
}

/** Resolve the stable exit code for any thrown value. */
export function exitCodeForError(error: unknown): ExitCode {
  return isNoteError(error) ? exitCodeForCode(error.code) : EXIT_CODES.UNEXPECTED_ERROR;
}

export interface NoteErrorOptions {
  /** File path or logical source (for example `NOTES.md`) associated with the failure. */
  source?: string;
  /** Front-matter field or schema field involved in the failure. */
  field?: string;
  /** 1-based line number in the source file, when known. */
  line?: number;
  /** Actionable remediation text shown in diagnostics. */
  hint?: string;
  /** Additional machine-readable context. */
  details?: Record<string, unknown>;
  cause?: unknown;
}

/** Base class for every structured error raised while parsing or loading notes. */
export class NoteError extends Error {
  readonly code: NoteErrorCode;
  readonly source?: string;
  readonly field?: string;
  readonly line?: number;
  readonly hint?: string;
  readonly details?: Record<string, unknown>;

  constructor(code: NoteErrorCode, message: string, options: NoteErrorOptions = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = new.target.name;
    this.code = code;
    this.source = options.source;
    this.field = options.field;
    this.line = options.line;
    this.hint = options.hint;
    this.details = options.details;
  }

  /** Human-readable location prefix, e.g. `docs/notes/a.md:4`. */
  get location(): string {
    const parts: string[] = [];
    if (this.source) parts.push(this.source);
    if (this.line !== undefined) parts.push(String(this.line));
    return parts.join(':');
  }

  /** Stable exit code for CLI and automation consumers. */
  get exitCode(): ExitCode {
    return exitCodeForCode(this.code);
  }

  /** Stable, JSON-serializable representation for logs and CLI consumers. */
  toJSON(): Record<string, unknown> {
    const result: Record<string, unknown> = {
      name: this.name,
      code: this.code,
      exitCode: this.exitCode,
      message: this.message,
    };
    if (this.source !== undefined) result.source = this.source;
    if (this.field !== undefined) result.field = this.field;
    if (this.line !== undefined) result.line = this.line;
    if (this.hint !== undefined) result.hint = this.hint;
    if (this.details !== undefined) result.details = this.details;
    return result;
  }

  /** One-line diagnostic including location, field context, and actionable hint. */
  format(): string {
    const prefix = this.location ? `${this.location}: ` : '';
    const field = this.field ? `[${this.field}] ` : '';
    const hint = this.hint ? ` (hint: ${this.hint})` : '';
    return `${prefix}${this.code}: ${field}${this.message}${hint}`;
  }
}

/** Raised when the front-matter delimiters or key/value lines are malformed. */
export class FrontMatterError extends NoteError {}

/** Raised when parsed metadata does not satisfy the note schema. */
export class NoteSchemaError extends NoteError {}

/** Raised when files or directories cannot be read or notes collide. */
export class NoteLoadError extends NoteError {}

/** Raised when an in-memory note index receives invalid input. */
export class NoteIndexError extends NoteError {}

/** Raised when a search query or its options are invalid. */
export class NoteQueryError extends NoteError {}

/** Type guard for callers handling errors from the loader. */
export function isNoteError(value: unknown): value is NoteError {
  return value instanceof NoteError;
}
