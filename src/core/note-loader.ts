import { NoteLoadError, NoteSchemaError } from './errors/index.ts';
import { parseFrontMatter, type ParsedFrontMatter } from './frontmatter.ts';
import { normalizeNote, type Note, type NoteCategory } from './note-schema.ts';
import {
  assertInsideWorkspace,
  assertValidPath,
  discoverNoteFiles,
  noteStemFromPath,
  readIndexFile,
  readTextFile,
  resolvePaths,
  type PathOptions,
} from '../config/index.ts';

export interface LoadNotesOptions extends PathOptions {
  /** Include legacy `NOTES.md` entries when loading all notes (default: true). */
  includeLegacy?: boolean;
  /** Enforce that note files stay inside the resolved workspace root. */
  enforceWorkspace?: boolean;
  /** Declared text encoding for note files (default: `utf8`). */
  encoding?: string;
}

export interface LoadedNote extends Note {
  /** Absolute or relative path of the file this note came from. */
  filePath: string;
  /** Whether the note came from `docs/notes/` or legacy `NOTES.md`. */
  origin: 'docs' | 'legacy';
}

function parseNoteFile(
  filePath: string,
  expectedId?: string,
  options: { rootDir?: string; encoding?: string } = {},
): { parsed: ParsedFrontMatter; note: Note } {
  const content = readTextFile(filePath, { rootDir: options.rootDir, encoding: options.encoding });
  const parsed = parseFrontMatter(content, filePath);
  const lines = content.replace(/^\uFEFF/, '').split(/\r?\n/);
  const fieldLines: Record<string, number> = {};
  for (const key of Object.keys(parsed.meta)) {
    for (let i = 1; i < parsed.endLine; i += 1) {
      // Number of the first line containing `key:` inside the front-matter block.
      if (new RegExp(`^${key}\\s*:`).test(lines[i])) {
        fieldLines[key] = i + 1;
        break;
      }
    }
  }
  const note = normalizeNote(parsed.meta, parsed.body, {
    source: filePath,
    expectedId,
    fieldLines,
  });
  return { parsed, note };
}

/** Load and validate a single Markdown note file. */
export function loadNote(filePath: string, options: { rootDir?: string; encoding?: string } = {}): LoadedNote {
  assertValidPath(filePath, 'filePath');
  if (options.rootDir) assertInsideWorkspace(options.rootDir, filePath, 'note file');
  const { note } = parseNoteFile(filePath, noteStemFromPath(filePath), options);
  return { ...note, filePath, origin: 'docs' };
}

/** Load all `*.md` notes from `docs/notes/` (excluding `README.md`). */
export function loadNotesFromDir(
  notesDir: string,
  options: { rootDir?: string; encoding?: string } = {},
): LoadedNote[] {
  return discoverNoteFiles(notesDir, options.rootDir).map(({ filePath, stem, origin }) => {
    const { note } = parseNoteFile(filePath, stem, options);
    return { ...note, filePath, origin };
  });
}

/** Validate the notes index by loading all notes and confirming index coverage. */
export function loadIndexedNotes(options: LoadNotesOptions = {}): LoadedNote[] {
  const paths = resolvePaths(options);
  const notes = loadAllNotes(options);
  const indexPath = readIndexFile(paths.indexPath, paths.rootDir);
  for (const note of notes) {
    const expectedLink = `${note.id}.md`;
    if (!indexPath.includes(expectedLink)) {
      throw new NoteLoadError('MISSING_INDEX_FILE', `Notes index is missing a link for ${expectedLink}`, {
        source: paths.indexPath,
        field: 'index',
        details: { filePath: note.filePath, expectedLink },
        hint: `Add a link to ${expectedLink} in the notes index`,
      });
    }
  }
  return notes;
}

const CATEGORY_HINTS: Record<NoteCategory, RegExp> = {
  activity: /\b(update|activity|progress|log)\b/i,
  collaboration: /@[a-z0-9_-]+/i,
  decision: /\b(decided|decision|approved)\b/i,
  reference: /\b(reference|docs?|link|guide)\b/i,
};

function inferCategory(text: string): NoteCategory {
  for (const category of ['collaboration', 'decision', 'activity', 'reference'] as const) {
    if (CATEGORY_HINTS[category].test(text)) return category;
  }
  return 'activity';
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/@/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
    .replace(/-+$/g, '') || 'note';
}

const LEGACY_ENTRY = /^-\s+(.+?)\s+\((\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?)\)\s*$/;
/** Deprecation guidance bullets in `NOTES.md` that point readers to the new layout. */
const LEGACY_SKIP = /^-\s+(?:New notes\b|Baseline audit\b|Change history\b|Please do not add\b)/i;

/**
 * Parse legacy free-form `NOTES.md` entries into canonical notes.
 *
 * Headings, prose, and deprecation guidance bullets are ignored; bullet entries
 * carrying an ISO timestamp in trailing parentheses become notes with derived
 * ids and tags. Any other bullet without a valid timestamp raises a structured
 * `INVALID_LEGACY_ENTRY` error.
 */
export function parseLegacyNotes(content: string, source = 'NOTES.md'): Note[] {
  if (typeof content !== 'string') {
    throw new NoteSchemaError('INVALID_INPUT', 'Legacy note content must be a string', {
      source,
      hint: 'Read NOTES.md as UTF-8 text before parsing',
    });
  }
  const lines = content.replace(/^\uFEFF/, '').split(/\r?\n/);
  const notes: Note[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('>') || LEGACY_SKIP.test(trimmed)) {
      continue;
    }
    if (!trimmed.startsWith('- ')) {
      continue;
    }
    const match = LEGACY_ENTRY.exec(trimmed);
    if (!match) {
      throw new NoteSchemaError(
        'INVALID_LEGACY_ENTRY',
        'Legacy note entry must end with an ISO-8601 timestamp in parentheses',
        {
          source,
          line: i + 1,
          details: { text: trimmed },
          hint: 'Format as "- <text> (YYYY-MM-DDTHH:MM:SS)" or remove the obsolete bullet',
        },
      );
    }
    const [, text, created_at] = match;
    const handles = [...text.matchAll(/@[a-z0-9_-]+/gi)].map((m) => m[0]);
    const category = inferCategory(text);
    const tags = new Set<string>([category, ...handles.map((h) => h.slice(1).toLowerCase())]);
    const base = `legacy-${slugify(text)}`;
    let id = base;
    let sequence = 2;
    while (seen.has(id)) {
      id = `${base}-${sequence}`;
      sequence += 1;
    }
    seen.add(id);
    notes.push({
      id,
      title: text,
      tags: [...tags].sort(),
      created_at,
      body: `- ${text} (${created_at})`,
      category,
      source,
      collaborators: handles,
    });
  }
  return notes;
}

/** Load legacy entries from `NOTES.md`. */
export function loadLegacyNotes(
  legacyPath: string,
  options: { rootDir?: string; encoding?: string } = {},
): LoadedNote[] {
  const content = readTextFile(legacyPath, { rootDir: options.rootDir, encoding: options.encoding });
  return parseLegacyNotes(content, legacyPath).map((note) => ({
    ...note,
    filePath: legacyPath,
    origin: 'legacy' as const,
  }));
}

/** Load notes from both `docs/notes/` and legacy `NOTES.md`, rejecting duplicate ids. */
export function loadAllNotes(options: LoadNotesOptions = {}): LoadedNote[] {
  const { rootDir, notesDir, legacyPath } = resolvePaths(options);
  const enforceWorkspace = options.enforceWorkspace !== false;
  const readOptions = {
    rootDir: enforceWorkspace ? rootDir : undefined,
    encoding: options.encoding,
  };
  const notes = loadNotesFromDir(notesDir, readOptions);
  if (options.includeLegacy !== false) {
    notes.push(...loadLegacyNotes(legacyPath, readOptions));
  }
  const seen = new Map<string, string>();
  for (const note of notes) {
    const previous = seen.get(note.id);
    if (previous) {
      throw new NoteLoadError('DUPLICATE_NOTE_ID', `Duplicate note id "${note.id}"`, {
        source: note.filePath,
        field: 'id',
        details: { firstFile: previous, duplicateFile: note.filePath },
        hint: `Give ${note.filePath} a unique id or remove the duplicate`,
      });
    }
    seen.set(note.id, note.filePath);
  }
  return notes;
}
