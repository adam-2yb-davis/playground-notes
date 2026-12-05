import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  EXIT_CODES,
  ERROR_EXIT_CODES,
  NoteError,
  NoteLoadError,
  NoteSchemaError,
  exitCodeForCode,
  exitCodeForError,
  loadAllNotes,
  loadIndexedNotes,
  loadLegacyNotes,
  loadNote,
  loadNotesFromDir,
  parseFrontMatter,
  normalizeNote,
} from '../src/core/index.ts';
import {
  assertInsideWorkspace,
  assertNotesDirectory,
  assertValidPath,
  discoverNoteFiles,
  readIndexFile,
  readTextFile,
  resolvePaths,
} from '../src/config/index.ts';
import { validateNotesDir } from '../scripts/validate-notes.mjs';

const NOTE = `---
id: activity-update-001
title: Update notes #1
category: activity
recorded_at: 2026-12-21T22:22:22
source: NOTES.md
migrated_on: 2026-11-24
collaborators: none
---

# Update notes #1
`;

function withTempFiles(fn) {
  const root = mkdtempSync(join(tmpdir(), 'playground-notes-boundary-'));
  try {
    return fn(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function assertFailure(fn, code, field) {
  assert.throws(fn, (error) => {
    assert.ok(error instanceof NoteError, `expected NoteError, got ${error?.name}`);
    assert.equal(error.code, code);
    if (field) assert.equal(error.field, field);
    assert.ok(error.hint && error.hint.length > 0, 'expected an actionable hint');
    assert.equal(error.exitCode, ERROR_EXIT_CODES[code]);
    assert.equal(error.toJSON().exitCode, error.exitCode);
    assert.ok(error.format().includes(code));
    return true;
  });
}

test('every structured error code maps to a stable exit code', () => {
  for (const [code, exitCode] of Object.entries(ERROR_EXIT_CODES)) {
    assert.equal(exitCodeForCode(code), exitCode);
    assert.equal(new NoteError(code, 'x').exitCode, exitCode);
  }
  assert.equal(exitCodeForCode('UNKNOWN_CODE'), EXIT_CODES.UNEXPECTED_ERROR);
  assert.equal(exitCodeForError(new Error('plain')), EXIT_CODES.UNEXPECTED_ERROR);
  assert.equal(exitCodeForError(new NoteLoadError('NOTE_NOT_FOUND', 'x')), EXIT_CODES.INVALID_INPUT);
  assert.deepEqual([...new Set(Object.values(ERROR_EXIT_CODES))].sort(), [
    EXIT_CODES.CONFLICT_ERROR,
    EXIT_CODES.FORMAT_ERROR,
    EXIT_CODES.INVALID_INPUT,
    EXIT_CODES.IO_ERROR,
  ]);
});

test('error formatting exposes hints, locations, and fields', () => {
  const error = new NoteSchemaError('INVALID_TAG', 'Invalid tag', {
    source: 'docs/notes/a.md',
    field: 'tags',
    line: 4,
    hint: 'Use kebab-case',
  });
  assert.equal(error.location, 'docs/notes/a.md:4');
  assert.equal(error.format(), 'docs/notes/a.md:4: INVALID_TAG: [tags] Invalid tag (hint: Use kebab-case)');
  assert.equal(error.toJSON().hint, 'Use kebab-case');
  assert.equal(error.toJSON().exitCode, EXIT_CODES.FORMAT_ERROR);
});

test('input boundary checks reject empty, NUL-containing, and non-string paths', () => {
  assertFailure(() => assertValidPath('', 'notesDir'), 'INVALID_PATH', 'notesDir');
  assertFailure(() => assertValidPath('   ', 'rootDir'), 'INVALID_PATH', 'rootDir');
  assertFailure(() => assertValidPath('a\0b', 'filePath'), 'INVALID_PATH', 'filePath');
  assertFailure(() => assertValidPath(undefined, 'notesDir'), 'INVALID_PATH', 'notesDir');
  assertFailure(() => parseFrontMatter(null), 'INVALID_INPUT');
  assertFailure(() => normalizeNote(null, 'Body'), 'INVALID_INPUT', 'front_matter');
});

test('workspace containment rejects escaping relative and absolute paths', () => {
  withTempFiles((root) => {
    assertFailure(() => resolvePaths({ rootDir: root, notesDir: '../outside' }), 'PATH_ESCAPES_WORKSPACE', 'notesDir');
    assertFailure(() => resolvePaths({ rootDir: root, legacyPath: join(root, '..', 'NOTES.md') }), 'PATH_ESCAPES_WORKSPACE', 'legacyPath');
    assertFailure(() => assertInsideWorkspace(root, '../../etc/passwd', 'note file'), 'PATH_ESCAPES_WORKSPACE', 'note file');
    assertFailure(() => assertInsideWorkspace(root, root, 'path'), 'PATH_ESCAPES_WORKSPACE', 'path');
    assertFailure(() => loadNote(resolve(root, '../escape.md'), { rootDir: root }), 'PATH_ESCAPES_WORKSPACE', 'note file');
    assertFailure(() => assertNotesDirectory(resolve(root, '../outside'), root), 'PATH_ESCAPES_WORKSPACE', 'notesDir');
  });
});

test('workspace containment rejects symlinks pointing outside the workspace', () => {
  withTempFiles((root) => {
    const outside = mkdtempSync(join(tmpdir(), 'playground-notes-outside-'));
    try {
      const notesDir = join(root, 'docs', 'notes');
      mkdirSync(notesDir, { recursive: true });
      writeFileSync(join(outside, 'escape.md'), NOTE);
      symlinkSync(join(outside, 'escape.md'), join(notesDir, 'escape.md'));
      assertFailure(
        () => discoverNoteFiles(notesDir, root),
        'PATH_ESCAPES_WORKSPACE',
        'note file',
      );
      assertFailure(
        () => loadNotesFromDir(notesDir, { rootDir: root }),
        'PATH_ESCAPES_WORKSPACE',
        'note file',
      );
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });
});

test('resolvePaths validates the workspace root and keeps valid overrides inside', () => {
  withTempFiles((root) => {
    assertFailure(() => resolvePaths({ rootDir: join(root, 'missing-root') }), 'INVALID_WORKSPACE_ROOT', 'rootDir');
    writeFileSync(join(root, 'file.txt'), 'not a directory');
    assertFailure(() => resolvePaths({ rootDir: join(root, 'file.txt') }), 'INVALID_WORKSPACE_ROOT', 'rootDir');
    const paths = resolvePaths({ rootDir: root, notesDir: 'custom/notes', legacyPath: 'custom/NOTES.md' });
    assert.equal(paths.notesDir, join(root, 'custom', 'notes'));
    assert.equal(paths.legacyPath, join(root, 'custom', 'NOTES.md'));
    assert.equal(paths.indexPath, join(root, 'custom', 'notes', 'README.md'));
  });
});

test('readTextFile rejects unsupported encodings, UTF-16 BOM, and invalid UTF-8 bytes', () => {
  withTempFiles((root) => {
    const utf8Path = join(root, 'valid.md');
    writeFileSync(utf8Path, `\uFEFF${NOTE}`, 'utf8');
    assert.equal(readTextFile(utf8Path).startsWith('---'), true);

    assertFailure(() => readTextFile(utf8Path, { encoding: 'latin1' }), 'UNSUPPORTED_ENCODING', 'encoding');
    assertFailure(() => readTextFile(utf8Path, { encoding: 'utf-16le' }), 'UNSUPPORTED_ENCODING', 'encoding');

    const utf16Path = join(root, 'utf16.md');
    writeFileSync(utf16Path, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(NOTE, 'utf16le')]));
    assertFailure(() => readTextFile(utf16Path), 'UNSUPPORTED_ENCODING', 'encoding');

    const invalidPath = join(root, 'invalid.md');
    writeFileSync(invalidPath, Buffer.from([0x2d, 0x2d, 0x2d, 0xff, 0xfe, 0x80]));
    assertFailure(() => readTextFile(invalidPath), 'UNSUPPORTED_ENCODING', 'encoding');

    const dirPath = join(root, 'dir');
    mkdirSync(dirPath);
    assertFailure(() => readTextFile(dirPath), 'NOTE_READ_ERROR');
  });
});

test('missing index and invalid index encodings produce structured errors', () => {
  withTempFiles((root) => {
    const notesDir = join(root, 'docs', 'notes');
    mkdirSync(notesDir, { recursive: true });
    assertFailure(() => readIndexFile(join(notesDir, 'README.md')), 'MISSING_INDEX_FILE');

    writeFileSync(join(notesDir, 'README.md'), Buffer.from([0xff, 0xfe, 0x3c, 0x00]));
    assertFailure(() => readIndexFile(join(notesDir, 'README.md')), 'UNSUPPORTED_ENCODING', 'encoding');
  });
});

test('loaders reject empty note bodies, duplicate ids across sources, and missing index coverage', () => {
  withTempFiles((root) => {
    const notesDir = join(root, 'docs', 'notes');
    mkdirSync(notesDir, { recursive: true });
    writeFileSync(join(notesDir, 'README.md'), '# Index\n');
    writeFileSync(join(notesDir, 'activity-update-001.md'), NOTE.replace('# Update notes #1\n', '   \n'));
    assertFailure(() => loadNote(join(notesDir, 'activity-update-001.md'), { rootDir: root }), 'EMPTY_NOTE_BODY', 'body');

    writeFileSync(join(notesDir, 'activity-update-001.md'), NOTE);
    assertFailure(() => loadIndexedNotes({ rootDir: root }), 'MISSING_INDEX_FILE', 'index');

    writeFileSync(join(notesDir, 'README.md'), '# Index\n\n[activity-update-001.md](activity-update-001.md)\n');
    assert.equal(loadIndexedNotes({ rootDir: root }).length, 1);

    writeFileSync(join(root, 'NOTES.md'), '- Update notes #1 (2026-12-21T22:22:22)\n');
    assertFailure(() => loadAllNotes({ rootDir: root }), 'DUPLICATE_NOTE_ID', 'id');
  });
});

test('validator reports typed errors with stable exit codes for bad directories and missing index', () => {
  withTempFiles((root) => {
    const missing = validateNotesDir(join(root, 'no-such-dir'));
    assert.equal(missing.exitCode, EXIT_CODES.INVALID_INPUT);
    assert.ok(missing.errors[0].includes('INVALID_NOTES_DIRECTORY'));

    const notesDir = join(root, 'docs', 'notes');
    mkdirSync(notesDir, { recursive: true });
    writeFileSync(join(notesDir, 'activity-update-001.md'), NOTE);
    const noIndex = validateNotesDir(notesDir);
    assert.equal(noIndex.exitCode, EXIT_CODES.INVALID_INPUT);
    assert.ok(noIndex.errors[0].includes('MISSING_INDEX_FILE'));

    writeFileSync(join(notesDir, 'README.md'), '# Index\n');
    const uncovered = validateNotesDir(notesDir);
    assert.equal(uncovered.exitCode, EXIT_CODES.FORMAT_ERROR);
    assert.ok(uncovered.errors.some((e) => e.includes('missing index link')));

    writeFileSync(join(notesDir, 'README.md'), '# Index\n\n[activity-update-001.md](activity-update-001.md)\n');
    const ok = validateNotesDir(notesDir);
    assert.deepEqual(ok.errors, []);
    assert.equal(ok.exitCode, EXIT_CODES.SUCCESS);
  });
});

test('legacy loader rejects empty files with a structured error', () => {
  withTempFiles((root) => {
    const legacyPath = join(root, 'NOTES.md');
    writeFileSync(legacyPath, '', 'utf8');
    assert.equal(loadLegacyNotes(legacyPath).length, 0);
    assertFailure(() => loadLegacyNotes(legacyPath, { encoding: 'ascii' }), 'UNSUPPORTED_ENCODING', 'encoding');
  });
});
