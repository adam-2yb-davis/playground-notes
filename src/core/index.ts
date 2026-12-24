/**
 * Public API of the notes core.
 *
 * Modules are re-exported explicitly so consumers have one stable entrypoint
 * for errors, parsing, schema normalization, loading, indexing, and search.
 */
export {
  EXIT_CODES,
  ERROR_EXIT_CODES,
  NoteError,
  FrontMatterError,
  NoteSchemaError,
  NoteLoadError,
  NoteIndexError,
  NoteQueryError,
  exitCodeForCode,
  exitCodeForError,
  isNoteError,
  type NoteErrorCode,
  type ExitCode,
  type NoteErrorOptions,
} from './errors/index.ts';

export { parseFrontMatter, parseListValue, type ParsedFrontMatter } from './frontmatter.ts';

export {
  NOTE_CATEGORIES,
  FRONT_MATTER_FIELDS,
  normalizeNote,
  type Note,
  type NoteCategory,
  type NormalizeNoteOptions,
} from './note-schema.ts';

export {
  loadNote,
  loadNotesFromDir,
  loadLegacyNotes,
  parseLegacyNotes,
  loadAllNotes,
  loadIndexedNotes,
  type LoadNotesOptions,
  type LoadedNote,
} from './note-loader.ts';

export {
  buildInMemoryIndex,
  tokenize,
  tokenizeQuery,
  chunkBody,
  countTokens,
  type NoteIndex,
  type IndexedNoteEntry,
  type NoteIndexOptions,
} from './index/index.ts';

export {
  searchNotes,
  SORT_FIELDS,
  SORT_ORDERS,
  DEFAULT_LIMIT,
  MAX_LIMIT,
  type SearchQuery,
  type SearchResult,
  type SearchResponse,
  type SortField,
  type SortOrder,
} from './search/index.ts';
