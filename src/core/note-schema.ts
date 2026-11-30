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

