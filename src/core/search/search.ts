import {
  NoteQueryError,
  type NoteErrorCode,
} from './errors/index.ts';
import type { NoteIndex, IndexedNoteEntry } from './index/in-memory-index.ts';
import { tokenizeQuery } from './index/tokenizer.ts';
import type { Note } from './note-schema.ts';

export const SORT_FIELDS = ['relevance', 'created_at', 'title', 'id'] as const;
export type SortField = (typeof SORT_FIELDS)[number];
export const SORT_ORDERS = ['asc', 'desc'] as const;
export type SortOrder = (typeof SORT_ORDERS)[number];

export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 1000;

export interface SearchQuery {
  /** Case-insensitive full-text query (all terms must match; empty matches all). */
  query?: string;
  /** Tag filter(s): a string or array of lowercase kebab-case tags (AND semantics). */
  tags?: string | readonly string[];
  /** Result ordering (default: `relevance` when a query is present, else `created_at`). */
  sort?: SortField;
  /** Sort direction (default: `desc` for relevance/created_at, `asc` for title/id). */
  order?: SortOrder;
  /** Maximum results to return (default: 20, maximum: 1000). */
  limit?: number;
  /** Number of results to skip (default: 0). */
  offset?: number;
}

export interface SearchResult {
  /** Matching note in canonical form. */
  note: Note;
  /** Case-insensitive relevance score (0 when no text query is supplied). */
  score: number;
  /** Deterministic tie-breaking rank based on the sort order. */
  rank: number;
}

