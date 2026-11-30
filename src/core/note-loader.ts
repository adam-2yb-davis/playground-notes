import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { NoteLoadError, NoteSchemaError } from './errors/index.ts';
import { parseFrontMatter, type ParsedFrontMatter } from './frontmatter.ts';
import { normalizeNote, type Note, type NoteCategory } from './note-schema.ts';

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
