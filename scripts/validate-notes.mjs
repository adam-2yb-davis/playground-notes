import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  EXIT_CODES,
  NOTE_CATEGORIES,
  NoteError,
  exitCodeForError,
  parseFrontMatter as parseCoreFrontMatter,
  loadNotesFromDir,
  normalizeNote,
} from '../src/core/index.ts';
import { readIndexFile, resolvePaths } from '../src/config/index.ts';

export const CATEGORIES = new Set(NOTE_CATEGORIES);
export { EXIT_CODES, exitCodeForError };

const FILENAME_PATTERN = /^([a-z]+(?:-[a-z0-9]+)*)-(\d{3})$/;
const LEGACY_PROVENANCE_FIELDS = ['category', 'recorded_at', 'source', 'migrated_on', 'collaborators'];

/** Backwards-compatible adapter over the core front-matter parser. */
export function parseFrontMatter(content) {
  try {
    return parseCoreFrontMatter(content).meta;
  } catch (error) {
    if (error instanceof NoteError && error.code === 'MISSING_FRONT_MATTER') return null;
    throw error;
  }
}

/** Backwards-compatible adapter over the core note schema. */
export function validateNoteFile(stem, content) {
  const errors = [];
  const name = FILENAME_PATTERN.exec(stem);
  if (!name) {
    errors.push(`invalid filename: ${stem}.md`);
  } else if (!CATEGORIES.has(name[1].split('-')[0])) {
    errors.push(`unknown category in filename: ${stem}.md`);
  }

  let parsed;
  try {
    parsed = parseCoreFrontMatter(content, `${stem}.md`);
  } catch (error) {
    if (error instanceof NoteError) {
      errors.push(`${stem}.md: ${error.code === 'MISSING_FRONT_MATTER' ? 'missing YAML front matter' : error.message}`);
      return { meta: null, errors };
    }
    throw error;
  }
  for (const field of LEGACY_PROVENANCE_FIELDS) {
    if (!parsed.meta[field]) errors.push(`${stem}.md: missing field ${field}`);
  }
  if (name && parsed.meta.category && !stem.startsWith(`${parsed.meta.category}-`)) {
    errors.push(`${stem}.md: category "${parsed.meta.category}" disagrees with filename`);
  }
  try {
    normalizeNote(parsed.meta, parsed.body, { source: `${stem}.md`, expectedId: stem });
  } catch (error) {
    if (error instanceof NoteError) {
      let message = error.message;
      if (error.code === 'MISSING_REQUIRED_FIELD') {
        message = `missing field ${error.field}`;
      } else if (error.code === 'ID_MISMATCH') {
        message = `id "${parsed.meta.id}" must match stem`;
      } else if (error.code === 'INVALID_FIELD_VALUE' && error.field === 'recorded_at') {
        message = `invalid recorded_at "${parsed.meta.recorded_at}"`;
      } else if (error.code === 'INVALID_FIELD_VALUE' && error.field === 'migrated_on') {
        message = `invalid migrated_on "${parsed.meta.migrated_on}"`;
      } else if (error.code === 'INVALID_FIELD_VALUE' && error.field === 'category') {
        message = CATEGORIES.has(parsed.meta.category)
          ? `category "${parsed.meta.category}" disagrees with filename`
          : `unknown category "${parsed.meta.category}"`;
      }
      errors.push(`${stem}.md: ${message}`);
    } else {
      throw error;
    }
  }
  return { meta: parsed.meta, errors };
}

/** Validate files in `notesDir` plus index coverage and duplicate ids. */
export function validateNotesDir(notesDir, options = {}) {
  const errors = [];
  let entries;
  let indexPath;
  let rootDir;
  try {
    const paths = resolvePaths({ ...options, notesDir });
    indexPath = paths.indexPath;
    rootDir = paths.rootDir;
    const notes = loadNotesFromDir(paths.notesDir, {
      rootDir: options.enforceWorkspace === false ? undefined : paths.rootDir,
      encoding: options.encoding,
    });
    entries = notes.map((note) => ({
      file: `${note.id}.md`,
      meta: {
        id: note.id,
        title: note.title,
        category: note.category,
        recorded_at: note.recorded_at,
        created_at: note.created_at,
        tags: note.tags.join(', '),
        source: note.source,
        migrated_on: note.migrated_on,
        collaborators: note.collaborators?.join(', ') ?? 'none',
      },
    }));
  } catch (error) {
    if (error instanceof NoteError) {
      errors.push(error.format());
      return { entries, errors, exitCode: error.exitCode };
    }
    throw error;
  }

  try {
    const index = readIndexFile(indexPath, options.enforceWorkspace === false ? undefined : rootDir);
    const seenIds = new Set();
    for (const { file, meta } of entries) {
      if (!index.includes(file)) errors.push(`README.md: missing index link for ${file}`);
      if (meta.id) {
        if (seenIds.has(meta.id)) errors.push(`duplicate id "${meta.id}"`);
        seenIds.add(meta.id);
      }
    }
  } catch (error) {
    if (error instanceof NoteError) {
      errors.push(error.format());
      return { entries, errors, exitCode: error.exitCode };
    }
    throw error;
  }
  return { entries, errors, exitCode: errors.length ? EXIT_CODES.FORMAT_ERROR : EXIT_CODES.SUCCESS };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = validateNotesDir(join(process.cwd(), 'docs', 'notes'));
    if (result.errors.length) {
      for (const error of result.errors) console.error(`ERROR: ${error}`);
      process.exitCode = result.exitCode;
    } else {
      console.log('All notes passed validation.');
    }
  } catch (error) {
    if (error instanceof NoteError) {
      console.error(`ERROR: ${error.format()}`);
      process.exitCode = error.exitCode;
    } else {
      console.error(`ERROR: UNEXPECTED_ERROR: ${error instanceof Error ? error.message : String(error)}`);
      process.exitCode = exitCodeForError(error);
    }
  }
}
