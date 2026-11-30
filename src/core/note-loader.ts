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

