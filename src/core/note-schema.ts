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
const TAG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const HANDLE_PATTERN = /^@[A-Za-z0-9_-]+$/;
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
      hint: `Add a non-empty "${field}" field to the front matter`,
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
      hint: 'Use YYYY-MM-DDTHH:MM:SS (optionally with fractional seconds and timezone)',
    });
  }
  return value;
}

function checkIsoDate(value: string, field: string, options: NormalizeNoteOptions): string {
  if (!ISO_DATE_PATTERN.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
    throw new NoteSchemaError('INVALID_FIELD_VALUE', `Field "${field}" must be an ISO date (YYYY-MM-DD)`, {
      source: options.source,
      field,
      line: fieldLine(options, field),
      details: { value },
      hint: 'Use YYYY-MM-DD',
    });
  }
  return value;
}

function validateTags(
  raw: string | undefined,
  category: NoteCategory | undefined,
  collaborators: string[],
  options: NormalizeNoteOptions,
): string[] {
  const tags = raw === undefined
    ? []
    : parseListValue(raw, options.source ?? '<content>', 'tags', fieldLine(options, 'tags'));
  const normalized: string[] = [];
  for (const tag of tags) {
    const candidate = tag.trim().toLowerCase();
    if (!TAG_PATTERN.test(candidate)) {
      throw new NoteSchemaError('INVALID_TAG', `Invalid tag "${tag}"; expected lowercase kebab-case`, {
        source: options.source,
        field: 'tags',
        line: fieldLine(options, 'tags'),
        details: { value: tag, pattern: TAG_PATTERN.source },
        hint: 'Use lowercase letters, digits, and single hyphens (for example "architecture")',
      });
    }
    normalized.push(candidate);
  }
  const derived = new Set<string>(normalized);
  if (category) derived.add(category);
  for (const handle of collaborators) derived.add(handle.replace(/^@/, '').toLowerCase());
  return [...derived].sort();
}

function validateCollaborators(raw: string | undefined, options: NormalizeNoteOptions): string[] {
  if (raw === undefined) return [];
  const handles = parseListValue(raw, options.source ?? '<content>', 'collaborators', fieldLine(options, 'collaborators'));
  for (const handle of handles) {
    if (!HANDLE_PATTERN.test(handle)) {
      throw new NoteSchemaError('INVALID_FIELD_VALUE', `Invalid collaborator handle "${handle}"; expected @handle`, {
        source: options.source,
        field: 'collaborators',
        line: fieldLine(options, 'collaborators'),
        details: { value: handle },
        hint: 'Use "none" or @-prefixed handles such as [@ada, @grace]',
      });
    }
  }
  return handles;
}

/**
 * Validate raw front-matter metadata and produce a canonical `Note` object.
 *
 * Legacy notes without `tags` or `created_at` are supported by deriving tags from
 * `category`/`collaborators` and using `recorded_at` as `created_at`.
 */
export function normalizeNote(
  meta: Record<string, string>,
  body: string,
  options: NormalizeNoteOptions = {},
): Note {
  const source = options.source ?? '<content>';
  if (typeof meta !== 'object' || meta === null || Array.isArray(meta)) {
    throw new NoteSchemaError('INVALID_INPUT', 'Note metadata must be a key/value object', {
      source,
      field: 'front_matter',
      hint: 'Provide parsed front-matter fields as an object',
    });
  }
  for (const key of Object.keys(meta)) {
    if (!FRONT_MATTER_FIELDS.has(key)) {
      throw new NoteSchemaError('UNKNOWN_FRONT_MATTER_FIELD', `Unsupported front-matter field "${key}"`, {
        source,
        field: key,
        line: fieldLine(options, key),
        details: { allowedFields: [...FRONT_MATTER_FIELDS] },
        hint: `Allowed fields: ${[...FRONT_MATTER_FIELDS].join(', ')}`,
      });
    }
  }

  const id = requireText(meta, 'id', options);
  if (!ID_PATTERN.test(id)) {
    throw new NoteSchemaError('INVALID_ID', `Invalid note id "${id}"; expected lowercase kebab-case`, {
      source,
      field: 'id',
      line: fieldLine(options, 'id'),
      details: { value: id },
      hint: 'Use lowercase letters, digits, and single hyphens (for example "activity-update-001")',
    });
  }
  if (options.expectedId && id !== options.expectedId) {
    throw new NoteSchemaError('ID_MISMATCH', `Note id "${id}" must match file stem "${options.expectedId}"`, {
      source,
      field: 'id',
      line: fieldLine(options, 'id'),
      details: { expected: options.expectedId, actual: id },
      hint: `Set "id: ${options.expectedId}" or rename the file to ${id}.md`,
    });
  }

  const title = requireText(meta, 'title', options);

  let category: NoteCategory | undefined;
  if (meta.category !== undefined) {
    const value = meta.category.trim();
    if (!(NOTE_CATEGORIES as readonly string[]).includes(value)) {
      throw new NoteSchemaError('INVALID_FIELD_VALUE', `Unknown category "${value}"`, {
        source,
        field: 'category',
        line: fieldLine(options, 'category'),
        details: { value, allowed: NOTE_CATEGORIES },
        hint: `Choose one of: ${NOTE_CATEGORIES.join(', ')}`,
      });
    }
    category = value as NoteCategory;
  }

  const collaborators = validateCollaborators(meta.collaborators, options);

  const createdAtRaw = meta.created_at?.trim() || meta.recorded_at?.trim();
  if (!createdAtRaw) {
    throw new NoteSchemaError('MISSING_REQUIRED_FIELD', 'Required field "created_at" (or legacy "recorded_at") is missing', {
      source,
      field: 'created_at',
      hint: 'Add "created_at: YYYY-MM-DDTHH:MM:SS" to the front matter',
    });
  }
  const created_at = checkIsoTimestamp(createdAtRaw, meta.created_at ? 'created_at' : 'recorded_at', options);

  let recorded_at: string | undefined;
  if (meta.recorded_at !== undefined) {
    recorded_at = checkIsoTimestamp(meta.recorded_at.trim(), 'recorded_at', options);
  }
  let migrated_on: string | undefined;
  if (meta.migrated_on !== undefined) {
    migrated_on = checkIsoDate(meta.migrated_on.trim(), 'migrated_on', options);
  }

  const trimmedBody = typeof body === 'string' ? body.trim() : '';
  if (!trimmedBody) {
    throw new NoteSchemaError('EMPTY_NOTE_BODY', 'Note body is empty', {
      source,
      field: 'body',
      line: options.fieldLines?.body,
      hint: 'Add non-whitespace Markdown content after the closing "---" delimiter',
    });
  }

  const note: Note = {
    id,
    title,
    tags: normalizeTags(meta.tags, category, collaborators, options),
    created_at,
    body: body.trim(),
  };
  if (category) note.category = category;
  if (meta.source?.trim()) note.source = meta.source.trim();
  if (recorded_at) note.recorded_at = recorded_at;
  if (migrated_on) note.migrated_on = migrated_on;
  if (meta.collaborators !== undefined) note.collaborators = collaborators;
  return note;
}

/** Return true when a value is a normalized `Note` object. */
export function isNote(value: unknown): value is Note {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.id === 'string'
    && typeof candidate.title === 'string'
    && Array.isArray(candidate.tags)
    && typeof candidate.created_at === 'string'
    && typeof candidate.body === 'string';
}
