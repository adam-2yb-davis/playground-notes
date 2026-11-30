import { NoteSchemaError } from './errors/index.ts';
import { parseListValue } from './frontmatter.ts';

export const NOTE_CATEGORIES = ['activity', 'collaboration', 'decision', 'reference'] as const;
export type NoteCategory = (typeof NOTE_CATEGORIES)[number];

/** Canonical fields of the reusable note model. */
export interface Note {
  id: string;
  title: string;
  tags: string[];
  /** ISO-8601 timestamp describing when the note was originally created. */
  created_at: string;
  body: string;
  /** Optional provenance metadata for notes migrated from the legacy layout. */
  category?: NoteCategory;
  source?: string;
  recorded_at?: string;
  migrated_on?: string;
  collaborators?: string[];
}

/** Front-matter keys accepted by the schema (canonical plus legacy provenance). */
export const FRONT_MATTER_FIELDS = new Set([
  'id',
  'title',
  'tags',
  'created_at',
  'category',
  'recorded_at',
  'source',
  'migrated_on',
  'collaborators',
]);

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const ISO_TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?$/;

export interface NormalizeNoteOptions {
  /** Source path or identifier used in structured errors. */
  source?: string;
  /** Expected file stem; when given, `id` must match it. */
  expectedId?: string;
  /** 1-based line numbers for front-matter fields, used in diagnostics. */
  fieldLines?: Record<string, number>;
}

function fieldLine(options: NormalizeNoteOptions, field: string): number | undefined {
  return options.fieldLines?.[field];
}

function requireText(
  meta: Record<string, string>,
  field: string,
  options: NormalizeNoteOptions,
): string {
  const value = meta[field]?.trim();
  if (!value) {
    throw new NoteSchemaError('MISSING_REQUIRED_FIELD', `Required field "${field}" is missing or empty`, {
      source: options.source,
      field,
      line: fieldLine(options, field),
    });
  }
  return value;
}

function checkIsoTimestamp(value: string, field: string, options: NormalizeNoteOptions): string {
  if (!ISO_TIMESTAMP_PATTERN.test(value) || Number.isNaN(Date.parse(value))) {
    throw new NoteSchemaError('INVALID_FIELD_VALUE', `Field "${field}" must be a valid ISO-8601 timestamp`, {
      source: options.source,
      field,
      line: fieldLine(options, field),
      details: { value },
    });
  }
  return value;
}

