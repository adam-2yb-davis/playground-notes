/**
 * Centralized path resolution, default options, and note file discovery.
 *
 * All filesystem-facing entrypoints (CLI, services, and core loader) resolve
 * workspace paths through this module so defaults cannot drift apart.
 */
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { NoteLoadError } from '../core/errors/index.ts';

/** Default relative locations of the notes directory and legacy notes file. */
export const DEFAULT_NOTES_DIR = join('docs', 'notes');
export const DEFAULT_LEGACY_FILE = 'NOTES.md';
export const DEFAULT_INDEX_FILE = 'README.md';

/** Filename excluded from note discovery in the notes directory. */
export const INDEX_FILENAME = 'README.md';

/** Suffix required for discoverable note files. */
export const NOTE_EXTENSION = '.md';

/** Only UTF-8 (with or without BOM) note files are supported. */
export const SUPPORTED_ENCODINGS = new Set(['utf8', 'utf-8']);
const UTF8_BOM = /^\uFEFF/;
const UTF16_LE_BOM = Buffer.from([0xff, 0xfe]);
const UTF16_BE_BOM = Buffer.from([0xfe, 0xff]);

export interface ResolvedPaths {
  /** Absolute workspace root. */
  rootDir: string;
  /** Absolute path to the categorized notes directory. */
  notesDir: string;
  /** Absolute path to the legacy notes file. */
  legacyPath: string;
  /** Absolute path to the notes index file. */
  indexPath: string;
}

export interface PathOptions {
  /** Workspace root used to resolve default paths (default: `process.cwd()`). */
  rootDir?: string;
  /** Override for the categorized notes directory. */
  notesDir?: string;
  /** Override for the legacy `NOTES.md` path. */
  legacyPath?: string;
}

export interface ReadTextOptions {
  /** Workspace root to enforce containment against, when supplied. */
  rootDir?: string;
  /** Declared encoding; only UTF-8 variants are accepted (default: `utf8`). */
  encoding?: string;
}

/** Extract the expected note id from a Markdown filename. */
export function noteStemFromPath(filePath: string): string {
  return basename(filePath).replace(/\.md$/i, '');
}

/** Check whether a directory entry is a discoverable note Markdown file. */
export function isNoteFilename(filename: string): boolean {
  return filename.endsWith(NOTE_EXTENSION) && filename !== INDEX_FILENAME;
}

/**
 * Resolve all default workspace paths, applying explicit overrides where given.
 *
 * Relative overrides are resolved against `rootDir`; absolute overrides are used
 * as-is. The root itself is always normalized to an absolute path.
 */
export function resolvePaths(options: PathOptions = {}): ResolvedPaths {
  const rootDir = resolve(options.rootDir ?? process.cwd());
  const notesDir = resolve(rootDir, options.notesDir ?? DEFAULT_NOTES_DIR);
  const legacyPath = resolve(rootDir, options.legacyPath ?? DEFAULT_LEGACY_FILE);
  return {
    rootDir,
    notesDir,
    legacyPath,
    indexPath: join(notesDir, DEFAULT_INDEX_FILE),
  };
}

/** Verify that `dir` exists and is a directory, raising a structured error otherwise. */
export function assertNotesDirectory(dir: string): void {
  let isDirectory: boolean;
  try {
    isDirectory = statSync(dir).isDirectory();
  } catch (cause) {
    throw new NoteLoadError('INVALID_NOTES_DIRECTORY', `Notes directory not found: ${dir}`, {
      source: dir,
      cause,
    });
  }
  if (!isDirectory) {
    throw new NoteLoadError('INVALID_NOTES_DIRECTORY', `Notes path is not a directory: ${dir}`, {
      source: dir,
    });
  }
}

/**
 * Discover note Markdown files in `notesDir`, sorted by filename.
 *
 * The index `README.md` and non-`.md` files are excluded. Missing or
 * unreadable directories raise a structured `NoteLoadError`.
 */
export function discoverNoteFiles(notesDir: string): DiscoveredFile[] {
  assertNotesDirectory(notesDir);
  let entries: string[];
  try {
    entries = readdirSync(notesDir).filter(isNoteFilename).sort();
  } catch (cause) {
    throw new NoteLoadError('NOTE_READ_ERROR', `Unable to read notes directory: ${notesDir}`, {
      source: notesDir,
      cause,
    });
  }
  return entries.map((file) => {
    const filePath = join(notesDir, file);
    return { filePath, stem: noteStemFromPath(filePath), origin: 'docs' as const };
  });
}

export interface DiscoveredFile {
  /** Absolute path to the Markdown file. */
  filePath: string;
  /** Expected note id derived from the filename stem. */
  stem: string;
  /** Whether the file belongs to `docs/notes/` or the legacy file. */
  origin: 'docs' | 'legacy';
}

/** Verify that a file exists and return its UTF-8 contents. */
export function readTextFile(filePath: string): string {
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
