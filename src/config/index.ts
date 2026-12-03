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

function normalizeCase(path: string): string {
  return process.platform === 'win32' ? path.toLowerCase() : path;
}

/** Validate that a user-supplied path string is non-empty and contains no NUL bytes. */
export function assertValidPath(value: string, label: string): void {
  if (typeof value !== 'string' || !value.trim() || value.includes('\0')) {
    throw new NoteLoadError('INVALID_PATH', `Invalid ${label}: expected a non-empty path without NUL bytes`, {
      source: value,
      field: label,
      hint: `Provide a valid filesystem path for ${label}`,
    });
  }
}

/**
 * Verify that `target` resolves inside `rootDir`, including through symlinks.
 *
 * Both lexical containment and, when the target exists, realpath containment are
 * checked so `..` segments and symlink redirects cannot escape the workspace.
 */
export function assertInsideWorkspace(rootDir: string, target: string, label = 'path'): void {
  const root = resolve(rootDir);
  const resolved = resolve(root, target);
  const rel = relative(root, resolved);
  const lexicallyInside = rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
  if (!lexicallyInside) {
    throw new NoteLoadError('PATH_ESCAPES_WORKSPACE', `${label} escapes the workspace root: ${target}`, {
      source: target,
      field: label,
      details: { rootDir: root, resolvedPath: resolved },
      hint: `Keep ${label} inside ${root}`,
    });
  }
  if (existsSync(resolved)) {
    try {
      const realRoot = normalizeCase(realpathSync(root));
      const realTarget = normalizeCase(realpathSync(resolved));
      const realRel = relative(realRoot, realTarget);
      if (realRel === '' || realRel.startsWith('..') || isAbsolute(realRel) || realRel.split(sep).includes('..')) {
        throw new NoteLoadError('PATH_ESCAPES_WORKSPACE', `${label} escapes the workspace root via symlink: ${target}`, {
          source: target,
          field: label,
          details: { rootDir: root, resolvedPath: resolved },
          hint: `Keep ${label} inside ${root}`,
        });
      }
    } catch (cause) {
      if (cause instanceof NoteLoadError) throw cause;
      throw new NoteLoadError('NOTE_READ_ERROR', `Unable to resolve ${label}: ${target}`, {
        source: target,
        field: label,
        cause,
      });
    }
  }
}

/**
 * Resolve all default workspace paths, applying explicit overrides where given.
 *
 * Relative overrides are resolved against `rootDir`; absolute overrides are used
 * as-is. The root itself is always normalized to an absolute path and must be an
 * existing directory; overrides must stay within the workspace root.
 */
export function resolvePaths(options: PathOptions = {}): ResolvedPaths {
  const rootInput = options.rootDir ?? process.cwd();
  assertValidPath(rootInput, 'rootDir');
  const rootDir = resolve(rootInput);
  try {
    if (!statSync(rootDir).isDirectory()) {
      throw new NoteLoadError('INVALID_WORKSPACE_ROOT', `Workspace root is not a directory: ${rootDir}`, {
        source: rootDir,
        field: 'rootDir',
        hint: 'Pass an existing workspace directory as rootDir',
      });
    }
  } catch (cause) {
    if (cause instanceof NoteLoadError) throw cause;
    throw new NoteLoadError('INVALID_WORKSPACE_ROOT', `Workspace root not found: ${rootDir}`, {
      source: rootDir,
      field: 'rootDir',
      cause,
      hint: 'Pass an existing workspace directory as rootDir',
    });
  }

  const notesDirInput = options.notesDir ?? DEFAULT_NOTES_DIR;
  const legacyInput = options.legacyPath ?? DEFAULT_LEGACY_FILE;
  assertValidPath(notesDirInput, 'notesDir');
  assertValidPath(legacyInput, 'legacyPath');
  const notesDir = resolve(rootDir, notesDirInput);
  const legacyPath = resolve(rootDir, legacyInput);
  assertInsideWorkspace(rootDir, notesDir, 'notesDir');
  assertInsideWorkspace(rootDir, legacyPath, 'legacyPath');
  return {
    rootDir,
    notesDir,
    legacyPath,
    indexPath: join(notesDir, DEFAULT_INDEX_FILE),
  };
}

/** Verify that `dir` exists and is a directory, raising a structured error otherwise. */
export function assertNotesDirectory(dir: string, rootDir?: string): void {
  assertValidPath(dir, 'notesDir');
  if (rootDir) assertInsideWorkspace(rootDir, dir, 'notesDir');
  let isDirectory: boolean;
  try {
    isDirectory = statSync(dir).isDirectory();
  } catch (cause) {
    throw new NoteLoadError('INVALID_NOTES_DIRECTORY', `Notes directory not found: ${dir}`, {
      source: dir,
      field: 'notesDir',
      cause,
      hint: 'Create the notes directory or pass an existing notesDir',
    });
  }
  if (!isDirectory) {
    throw new NoteLoadError('INVALID_NOTES_DIRECTORY', `Notes path is not a directory: ${dir}`, {
      source: dir,
      field: 'notesDir',
      hint: 'Pass a directory path as notesDir',
    });
  }
}

/**
 * Discover note Markdown files in `notesDir`, sorted by filename.
 *
 * The index `README.md` and non-`.md` files are excluded. Missing or
 * unreadable directories raise a structured `NoteLoadError`.
 */
export function discoverNoteFiles(notesDir: string, rootDir?: string): DiscoveredFile[] {
  assertNotesDirectory(notesDir, rootDir);
  let entries: string[];
  try {
    entries = readdirSync(notesDir).filter(isNoteFilename).sort();
  } catch (cause) {
    throw new NoteLoadError('NOTE_READ_ERROR', `Unable to read notes directory: ${notesDir}`, {
      source: notesDir,
      field: 'notesDir',
      cause,
      hint: 'Check directory permissions',
    });
  }
  return entries.map((file) => {
    const filePath = join(notesDir, file);
    if (rootDir) assertInsideWorkspace(rootDir, filePath, 'note file');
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

/** Verify that a file exists, is UTF-8 encoded, and return its text contents. */
export function readTextFile(filePath: string, options: ReadTextOptions = {}): string {
  assertValidPath(filePath, 'filePath');
  const encoding = options.encoding ?? 'utf8';
  if (!SUPPORTED_ENCODINGS.has(encoding.toLowerCase())) {
    throw new NoteLoadError('UNSUPPORTED_ENCODING', `Unsupported encoding "${encoding}"; only UTF-8 is supported`, {
      source: filePath,
      field: 'encoding',
      details: { encoding, supported: [...SUPPORTED_ENCODINGS] },
      hint: 'Save note files as UTF-8',
    });
  }
  if (options.rootDir) assertInsideWorkspace(options.rootDir, filePath, 'note file');
  if (!existsSync(filePath)) {
    throw new NoteLoadError('NOTE_NOT_FOUND', `Note file not found: ${filePath}`, {
      source: filePath,
      hint: 'Check the path or create the missing note file',
    });
  }
  let buffer: Buffer;
  try {
    if (!statSync(filePath).isFile()) {
      throw new NoteLoadError('NOTE_READ_ERROR', `Note path is not a regular file: ${filePath}`, {
        source: filePath,
        hint: 'Pass a file path rather than a directory',
      });
    }
    buffer = readFileSync(filePath);
  } catch (cause) {
    if (cause instanceof NoteLoadError) throw cause;
    throw new NoteLoadError('NOTE_READ_ERROR', `Unable to read note file: ${filePath}`, {
      source: filePath,
      cause,
      hint: 'Check file permissions',
    });
  }

  if (buffer.subarray(0, 2).equals(UTF16_LE_BOM) || buffer.subarray(0, 2).equals(UTF16_BE_BOM)) {
    throw new NoteLoadError('UNSUPPORTED_ENCODING', `UTF-16 encoded file is not supported: ${filePath}`, {
      source: filePath,
      field: 'encoding',
      details: { detected: 'utf-16' },
      hint: 'Convert the file to UTF-8',
    });
  }
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch (cause) {
    throw new NoteLoadError('UNSUPPORTED_ENCODING', `File is not valid UTF-8: ${filePath}`, {
      source: filePath,
      field: 'encoding',
      details: { detected: 'invalid-utf-8' },
      cause,
      hint: 'Convert the file to UTF-8',
    });
  }
  return text.replace(UTF8_BOM, '');
}

/** Read the notes index `README.md`, raising structured errors when missing or unreadable. */
export function readIndexFile(indexPath: string, rootDir?: string): string {
  assertValidPath(indexPath, 'indexPath');
  if (rootDir) assertInsideWorkspace(rootDir, indexPath, 'index file');
  if (!existsSync(indexPath)) {
    throw new NoteLoadError('MISSING_INDEX_FILE', `Notes index file not found: ${indexPath}`, {
      source: indexPath,
      hint: 'Create README.md in the notes directory',
    });
  }
  try {
    return readTextFile(indexPath, { rootDir });
  } catch (cause) {
    if (cause instanceof NoteLoadError && cause.code === 'NOTE_NOT_FOUND') {
      throw new NoteLoadError('MISSING_INDEX_FILE', `Notes index file not found: ${indexPath}`, {
        source: indexPath,
        cause,
        hint: 'Create README.md in the notes directory',
      });
    }
    if (cause instanceof NoteLoadError && cause.code === 'UNSUPPORTED_ENCODING') {
      throw cause;
    }
    throw new NoteLoadError('INDEX_READ_ERROR', `Unable to read notes index: ${indexPath}`, {
      source: indexPath,
      cause,
      hint: 'Check index file permissions',
    });
  }
}
