import { NoteLoadError, NoteSchemaError } from './errors/index.ts';
import { parseFrontMatter, type ParsedFrontMatter } from './frontmatter.ts';
import { normalizeNote, type Note, type NoteCategory } from './note-schema.ts';
import {
  discoverNoteFiles,
  noteStemFromPath,
  readTextFile,
  resolvePaths,
  type PathOptions,
} from '../config/index.ts';

export interface LoadNotesOptions {
  /** Directory containing categorized Markdown notes (default: `docs/notes`). */
  notesDir?: string;
  /** Path to the legacy free-form notes file (default: `NOTES.md`). */
  legacyPath?: string;
  /** Workspace root used to resolve default paths (default: `process.cwd()`). */
  rootDir?: string;
  /** Include legacy `NOTES.md` entries when loading all notes (default: true). */
  includeLegacy?: boolean;
}

export interface LoadedNote extends Note {
  /** Absolute or relative path of the file this note came from. */
  filePath: string;
  /** Whether the note came from `docs/notes/` or legacy `NOTES.md`. */
  origin: 'docs' | 'legacy';
}

function readTextFile(filePath: string): string {
  if (!existsSync(filePath)) {
    throw new NoteLoadError('NOTE_NOT_FOUND', `Note file not found: ${filePath}`, { source: filePath });
  }
  try {
    return readFileSync(filePath, 'utf8');
  } catch (cause) {
    throw new NoteLoadError('NOTE_READ_ERROR', `Unable to read note file: ${filePath}`, {
      source: filePath,
      cause,
    });
  }
}

function parseNoteFile(filePath: string, expectedId?: string): { parsed: ParsedFrontMatter; note: Note } {
  const content = readTextFile(filePath);
  const parsed = parseFrontMatter(content, filePath);
  const fieldLines: Record<string, number> = {};
  for (const key of Object.keys(parsed.meta)) {
    for (let i = 1; i < parsed.endLine; i += 1) {
      // Number of the first line containing `key:` inside the front-matter block.
      if (new RegExp(`^${key}\\s*:`).test(content.split(/\r?\n/)[i])) {
        fieldLines[key] = i + 1;
        break;
      }
    }
  }
  const note = normalizeNote(parsed.meta, parsed.body, { source: filePath, expectedId, fieldLines });
  return { parsed, note };
}

/** Load and validate a single Markdown note file. */
export function loadNote(filePath: string): LoadedNote {
  const stem = basename(filePath).replace(/\.md$/i, '');
  const { note } = parseNoteFile(filePath, stem);
  return { ...note, filePath, origin: 'docs' };
}

/** Load all `*.md` notes from `docs/notes/` (excluding `README.md`). */
export function loadNotesFromDir(notesDir: string): LoadedNote[] {
  if (!existsSync(notesDir)) {
    throw new NoteLoadError('INVALID_NOTES_DIRECTORY', `Notes directory not found: ${notesDir}`, {
      source: notesDir,
    });
  }
  let files: string[];
  try {
    files = readdirSync(notesDir).filter((file) => file.endsWith('.md') && file !== 'README.md').sort();
  } catch (cause) {
    throw new NoteLoadError('NOTE_READ_ERROR', `Unable to read notes directory: ${notesDir}`, {
      source: notesDir,
      cause,
    });
  }
  return files.map((file) => {
    const filePath = join(notesDir, file);
    const stem = file.slice(0, -3);
    const { note } = parseNoteFile(filePath, stem);
    return { ...note, filePath, origin: 'docs' as const };
  });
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
    .slice(0, 40)
    .replace(/-+$/g, '') || 'note';
}

const LEGACY_ENTRY = /^-\s+(.+?)\s+\((\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?)\)\s*$/;
const LEGACY_SKIP = /^-\s+\[[^\]]+\]\(/;

/**
 * Parse legacy free-form `NOTES.md` entries into canonical notes.
 *
 * Deprecation notices and link bullets are ignored; bullet entries carrying an
 * ISO timestamp in trailing parentheses become notes with derived ids and tags.
 * A bullet that looks like a note entry but lacks a valid timestamp raises a
 * structured `INVALID_LEGACY_ENTRY` error.
 */
export function parseLegacyNotes(content: string, source = 'NOTES.md'): Note[] {
  const lines = content.split(/\r?\n/);
  const notes: Note[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('>') || LEGACY_SKIP.test(trimmed)) {
      continue;
    }
    if (!trimmed.startsWith('- ')) {
      throw new NoteSchemaError('INVALID_LEGACY_ENTRY', `Unexpected legacy line: ${trimmed}`, {
        source,
        line: i + 1,
      });
    }
    const match = LEGACY_ENTRY.exec(trimmed);
    if (!match) {
      throw new NoteSchemaError(
        'INVALID_LEGACY_ENTRY',
        'Legacy note entry must end with an ISO-8601 timestamp in parentheses',
        { source, line: i + 1, details: { text: trimmed } },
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
export function loadLegacyNotes(legacyPath: string): LoadedNote[] {
  const content = readTextFile(legacyPath);
  return parseLegacyNotes(content, legacyPath).map((note) => ({
    ...note,
    filePath: legacyPath,
    origin: 'legacy' as const,
  }));
}

/** Load notes from both `docs/notes/` and legacy `NOTES.md`, rejecting duplicate ids. */
export function loadAllNotes(options: LoadNotesOptions = {}): LoadedNote[] {
  const root = options.rootDir ?? process.cwd();
  const notesDir = options.notesDir ?? resolve(root, 'docs', 'notes');
  const legacyPath = options.legacyPath ?? resolve(root, 'NOTES.md');
  const notes = loadNotesFromDir(notesDir);
  if (options.includeLegacy !== false) {
    notes.push(...loadLegacyNotes(legacyPath));
  }
  const seen = new Map<string, string>();
  for (const note of notes) {
    const previous = seen.get(note.id);
    if (previous) {
      throw new NoteLoadError('DUPLICATE_NOTE_ID', `Duplicate note id "${note.id}"`, {
        source: note.filePath,
        field: 'id',
        details: { firstFile: previous, duplicateFile: note.filePath },
      });
    }
    seen.set(note.id, note.filePath);
  }
  return notes;
}
