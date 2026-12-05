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
  | 'INVALID_LEGACY_ENTRY';

export interface NoteErrorOptions {
  /** File path or logical source (for example `NOTES.md`) associated with the failure. */
  source?: string;
  /** Front-matter field or schema field involved in the failure. */
  field?: string;
  /** 1-based line number in the source file, when known. */
  line?: number;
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
  readonly details?: Record<string, unknown>;

  constructor(code: NoteErrorCode, message: string, options: NoteErrorOptions = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = new.target.name;
    this.code = code;
    this.source = options.source;
    this.field = options.field;
    this.line = options.line;
    this.details = options.details;
  }

  /** Human-readable location prefix, e.g. `docs/notes/a.md:4`. */
  get location(): string {
    const parts: string[] = [];
    if (this.source) parts.push(this.source);
    if (this.line !== undefined) parts.push(String(this.line));
    return parts.join(':');
  }

  /** Stable, JSON-serializable representation for logs and CLI consumers. */
  toJSON(): Record<string, unknown> {
    const result: Record<string, unknown> = {
      name: this.name,
      code: this.code,
      message: this.message,
    };
    if (this.source !== undefined) result.source = this.source;
    if (this.field !== undefined) result.field = this.field;
    if (this.line !== undefined) result.line = this.line;
    if (this.details !== undefined) result.details = this.details;
    return result;
  }

  /** One-line diagnostic including location and field context. */
  format(): string {
    const prefix = this.location ? `${this.location}: ` : '';
    const field = this.field ? `[${this.field}] ` : '';
    return `${prefix}${this.code}: ${field}${this.message}`;
  }
}

/** Raised when the front-matter delimiters or key/value lines are malformed. */
export class FrontMatterError extends NoteError {}

/** Raised when parsed metadata does not satisfy the note schema. */
export class NoteSchemaError extends NoteError {}

/** Raised when files or directories cannot be read or notes collide. */
export class NoteLoadError extends NoteError {}

/** Type guard for callers handling errors from the loader. */
export function isNoteError(value: unknown): value is NoteError {
  return value instanceof NoteError;
}
