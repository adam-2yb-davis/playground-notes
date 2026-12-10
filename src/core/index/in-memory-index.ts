import { NoteIndexError } from '../errors/index.ts';
import type { Note } from '../note-schema.ts';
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
export function buildInMemoryIndex(notes: readonly Note[], options: NoteIndexOptions = {}): NoteIndex {
  if (!Array.isArray(notes)) {
    throw new NoteIndexError('INVALID_INDEX_INPUT', 'Notes must be an array', {
      field: 'notes',
      hint: 'Pass an array of canonical Note objects (for example from loadAllNotes)',
    });
  }
  const maxChunkChars = options.maxChunkChars ?? 4096;
  if (!Number.isSafeInteger(maxChunkChars) || maxChunkChars < 1) {
    throw new NoteIndexError('INVALID_INDEX_INPUT', 'maxChunkChars must be a positive safe integer', {
      field: 'maxChunkChars',
      details: { value: maxChunkChars },
      hint: 'Use a positive integer such as 4096',
    });
  }

  const entries = new Map<string, IndexedNoteEntry>();
  const rawPostings = new Map<string, Set<string>>();
  const tagSet = new Set<string>();
  let totalTokens = 0;

  for (let i = 0; i < notes.length; i += 1) {
    const note = notes[i];
    if (!note || typeof note !== 'object' || typeof note.id !== 'string' || !note.id ||
        typeof note.title !== 'string' || typeof note.body !== 'string' ||
        !Array.isArray(note.tags) || typeof note.created_at !== 'string') {
      throw new NoteIndexError('INVALID_INDEX_INPUT', `Invalid note at index ${i}; expected a canonical Note object`, {
        field: `notes[${i}]`,
        details: { index: i },
        hint: 'Build the index from normalized notes produced by normalizeNote or the note loader',
      });
    }
    if (entries.has(note.id)) {
      throw new NoteIndexError('INVALID_INDEX_INPUT', `Duplicate note id "${note.id}" in index input`, {
        field: 'id',
        details: { id: note.id, index: i },
        hint: 'Give every note a unique id before building the index',
      });
    }

    const titleLower = note.title.toLocaleLowerCase('en-US');
    const tagsLower = note.tags
      .filter((tag): tag is string => typeof tag === 'string')
      .map((tag) => tag.toLocaleLowerCase('en-US'));
    const bodyChunks = chunkBody(note.body, maxChunkChars);
    const termFreq = new Map<string, number>();
    const addTerms = (text: string): void => {
      for (const token of tokenize(text)) {
        termFreq.set(token, (termFreq.get(token) ?? 0) + 1);
      }
    };

    addTerms(titleLower);
    for (const tag of note.tags) addTerms(tag);
    for (const chunk of bodyChunks) addTerms(chunk);

    for (const [token, count] of termFreq) {
      let ids = rawPostings.get(token);
      if (!ids) {
        ids = new Set<string>();
        rawPostings.set(token, ids);
      }
      ids.add(note.id);
    }
    for (const tag of tagsLower) tagSet.add(tag);

    const createdMs = Date.parse(note.created_at);
    const tokenCount = countTokens(titleLower) +
      note.tags.reduce((sum, tag) => sum + countTokens(tag), 0) +
      bodyChunks.reduce((sum, chunk) => sum + countTokens(chunk), 0);
    totalTokens += tokenCount;

    entries.set(note.id, {
      note,
      titleLower,
      tagsLower,
      createdMs: Number.isNaN(createdMs) ? Number.NEGATIVE_INFINITY : createdMs,
      termFreq,
      tokenCount,
    });
  }

  const postings = new Map<string, string[]>();
  for (const [token, ids] of rawPostings) {
    postings.set(token, [...ids].sort());
  }

  return {
    entries,
    postings,
    get size() { return entries.size; },
    get totalTokens() { return totalTokens; },
    get(id: string): IndexedNoteEntry | undefined {
      return entries.get(id);
    },
    matchTerms(terms: string[]): string[] {
      const normalized = terms.map((term) => term.toLocaleLowerCase('en-US'));
      if (normalized.length === 0) {
        return [...entries.keys()];
      }
      let result: string[] | undefined;
      for (const term of normalized) {
        const ids = postings.get(term) ?? [];
        if (ids.length === 0) return [];
        result = result === undefined
          ? ids
          : result.filter((id) => ids.includes(id));
        if (result.length === 0) return [];
      }
      return result ?? [];
    },
    listTags(): string[] {
      return [...tagSet].sort();
    },
  };
}
