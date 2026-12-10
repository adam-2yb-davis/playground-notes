import {
  NoteQueryError,
  type NoteErrorCode,
} from '../errors/index.ts';
import type { NoteIndex, IndexedNoteEntry } from '../index/in-memory-index.ts';
import { tokenizeQuery } from '../index/tokenizer.ts';
import type { Note } from '../note-schema.ts';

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

export interface SearchResponse {
  results: SearchResult[];
  /** Total matching notes before pagination. */
  total: number;
  /** Effective query string used for matching. */
  query: string;
  /** Normalized tag filters (lowercase, deduplicated, sorted). */
  tags: string[];
  sort: SortField;
  order: SortOrder;
  limit: number;
  offset: number;
}

const TAG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function queryError(code: NoteErrorCode, message: string, field: string, details?: Record<string, unknown>): NoteQueryError {
  return new NoteQueryError(code, message, {
    source: '<query>',
    field,
    details,
    hint: `Check the "${field}" option`,
  });
}

function normalizeTags(input: SearchQuery['tags']): string[] {
  if (input === undefined) return [];
  const rawList: unknown[] = typeof input === 'string'
    ? [input]
    : Array.isArray(input)
      ? [...input]
      : [input];
  const normalized = new Set<string>();
  for (const item of rawList) {
    if (typeof item !== 'string') {
      throw queryError('INVALID_TAG_FILTER', 'Tag filter must be a string or array of strings', 'tags', { value: item });
    }
    const candidate = item.trim().toLocaleLowerCase('en-US');
    if (!TAG_PATTERN.test(candidate)) {
      throw queryError('INVALID_TAG_FILTER', `Invalid tag filter "${item}"; expected lowercase kebab-case`, 'tags', {
        value: item,
        pattern: TAG_PATTERN.source,
      });
    }
    normalized.add(candidate);
  }
  return [...normalized].sort();
}

function validateSortAndOrder(query: SearchQuery): { sort: SortField; order: SortOrder } {
  const sort = query.sort ?? (query.query?.trim() ? 'relevance' : 'created_at');
  if (!SORT_FIELDS.includes(sort)) {
    throw queryError('INVALID_SORT', `Unknown sort field "${String(sort)}"`, 'sort', { allowed: SORT_FIELDS });
  }
  const defaultOrder: SortOrder = sort === 'relevance' || sort === 'created_at' ? 'desc' : 'asc';
  const order = query.order ?? defaultOrder;
  if (!SORT_ORDERS.includes(order)) {
    throw queryError('INVALID_ORDER', `Unknown sort order "${String(order)}"`, 'order', { allowed: SORT_ORDERS });
  }
  return { sort, order };
}

function validatePagination(query: SearchQuery): { limit: number; offset: number } {
  const limit = query.limit ?? DEFAULT_LIMIT;
  if (typeof limit !== 'number' || !Number.isSafeInteger(limit) || limit < 0 || limit > MAX_LIMIT) {
    throw queryError('INVALID_LIMIT', `limit must be an integer between 0 and ${MAX_LIMIT}`, 'limit', {
      value: limit,
      max: MAX_LIMIT,
    });
  }
  const offset = query.offset ?? 0;
  if (typeof offset !== 'number' || !Number.isSafeInteger(offset) || offset < 0) {
    throw queryError('INVALID_OFFSET', 'offset must be a non-negative safe integer', 'offset', { value: offset });
  }
  return { limit, offset };
}

function scoreEntry(entry: IndexedNoteEntry, terms: string[]): number {
  if (terms.length === 0) return 0;
  let score = 0;
  for (const term of terms) {
    const tf = entry.termFreq.get(term) ?? 0;
    if (tf === 0) return 0;
    score += 1 + Math.log1p(tf);
  }
  return score;
}

function compareResults(a: SearchResult, b: SearchResult, sort: SortField, order: SortOrder): number {
  let primary = 0;
  switch (sort) {
    case 'relevance':
      primary = a.score - b.score;
      break;
    case 'created_at':
      primary = a.note.created_at.localeCompare(b.note.created_at, 'en');
      break;
    case 'title':
      primary = a.note.title.localeCompare(b.note.title, 'en', { sensitivity: 'base' });
      break;
    case 'id':
      primary = a.note.id.localeCompare(b.note.id, 'en');
      break;
  }
  if (primary !== 0) return order === 'asc' ? primary : -primary;
  // Deterministic tie-breaker independent of sort direction.
  return a.rank - b.rank;
}

/**
 * Search an in-memory note index with case-insensitive full-text matching,
 * tag filters, sorting, and limit/offset pagination.
 *
 * All query terms must be present (AND). Tag filters are applied with AND
 * semantics. Missing optional metadata never causes a failure; an empty index
 * returns `{ results: [], total: 0 }` for any valid query.
 */
export function searchNotes(index: NoteIndex, query: SearchQuery = {}): SearchResponse {
  if (!query || typeof query !== 'object' || Array.isArray(query) ||
      typeof (query as { matchTerms?: unknown }).matchTerms !== 'function') {
    throw queryError('INVALID_INDEX_INPUT', 'A valid in-memory note index is required', 'index');
  }
  if (query.query !== undefined && typeof query.query !== 'string') {
    throw queryError('INVALID_QUERY', 'query must be a string', 'query', { value: query.query });
  }
  const queryText = query.query ?? '';
  const terms = tokenizeQuery(queryText);
  const tags = normalizeTags(query.tags);
  const { sort, order } = validateSortAndOrder(query);
  const { limit, offset } = validatePagination(query);

  let candidateIds: string[];
  try {
    candidateIds = index.matchTerms(terms);
  } catch (cause) {
    throw new NoteQueryError('INVALID_INDEX_INPUT', 'Failed to read from the note index', {
      source: '<index>',
      field: 'index',
      cause,
      hint: 'Rebuild the index with buildInMemoryIndex',
    });
  }

  const results: SearchResult[] = [];
  for (let rank = 0; rank < candidateIds.length; rank += 1) {
    const entry = index.get(candidateIds[rank]);
    if (!entry) continue;
    if (tags.length > 0 && !tags.every((tag) => entry.tagsLower.includes(tag))) continue;
    const score = scoreEntry(entry, terms);
    if (terms.length > 0 && score === 0) continue;
    results.push({ note: entry.note, score, rank });
  }

  results.sort((a, b) => compareResults(a, b, sort, order));
  const total = results.length;
  return {
    results: results.slice(offset, offset + limit),
    total,
    query: queryText,
    tags,
    sort,
    order,
    limit,
    offset,
  };
}
