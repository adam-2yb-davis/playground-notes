/**
 * Structured error codes emitted by the note schema, front-matter parser, and loader.
 */
export type NoteErrorCode =
  | 'NOTE_NOT_FOUND'
  | 'NOTE_READ_ERROR'
  | 'INVALID_NOTES_DIRECTORY'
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
