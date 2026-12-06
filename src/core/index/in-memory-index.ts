import { NoteIndexError } from './errors/index.ts';
import type { Note } from './note-schema.ts';
import { chunkBody, countTokens, tokenize } from './tokenizer.ts';

export interface IndexedNoteEntry {
  /** Canonical note object retained for sorting and result projection. */
  note: Note;
  /** Lowercased searchable title. */
  titleLower: string;
  /** Lowercased tag tokens (`tag.lower`, `category`, collaborator handles). */
  tagsLower: string[];
  /** Milliseconds since epoch derived from `created_at`. */
  createdMs: number;
  /** Case-insensitive term frequency map across title, tags, and body. */
  termFreq: Map<string, number>;
  /** Number of searchable tokens in the entry. */
  tokenCount: number;
}

export interface NoteIndexOptions {
  /** Maximum characters per body chunk for large notes (default: 4096). */
  maxChunkChars?: number;
}

export interface NoteIndex {
  /** Entries keyed by note id, in deterministic insertion order. */
  readonly entries: ReadonlyMap<string, IndexedNoteEntry>;
  /** Inverted index: lowercase token -> sorted note ids containing it. */
  readonly postings: ReadonlyMap<string, string[]>;
  /** Number of indexed notes. */
  readonly size: number;
  /** Total number of indexed tokens across all notes. */
  readonly totalTokens: number;
  /** Look up a single indexed note by id. */
  get(id: string): IndexedNoteEntry | undefined;
  /** Return indexed note ids matching all query terms (AND semantics). */
  matchTerms(terms: string[]): string[];
  /** Return sorted unique tag tokens present in the index. */
  listTags(): string[];
}

/**
 * Build an immutable in-memory index over a collection of notes.
 *
 * Duplicate ids raise `INVALID_INDEX_INPUT`. Optional metadata (`category`,
 * `tags`, `collaborators`, `source`, `recorded_at`, `migrated_on`) is
 * tolerated when absent; `created_at` is parsed defensively so a non-standard
 * but schema-accepted timestamp never crashes indexing.
 */
