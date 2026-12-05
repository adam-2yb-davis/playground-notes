import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  NOTE_CATEGORIES,
  FRONT_MATTER_FIELDS,
  NoteError,
  FrontMatterError,
  NoteSchemaError,
  NoteLoadError,
  isNoteError,
  parseFrontMatter,
  parseListValue,
  normalizeNote,
  isNote,
  EXIT_CODES,
  ERROR_EXIT_CODES,
  exitCodeForCode,
  exitCodeForError,
  loadNote,
  loadNotesFromDir,
  loadLegacyNotes,
  loadAllNotes,
  parseLegacyNotes,
} from '../src/core/index.ts';

const CANONICAL = `---
id: decision-cache-001
title: Adopt local cache
tags: [architecture, performance]
created_at: 2026-12-01T10:00:00
---

# Adopt local cache

Use a small in-memory cache.
`;

const LEGACY = `---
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
  const root = mkdtempSync(join(tmpdir(), 'playground-notes-'));
  try {
    return fn(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function assertCode(fn, ErrorClass, code, field) {
  assert.throws(fn, (error) => {
    assert.ok(error instanceof ErrorClass, `expected ${ErrorClass.name}, got ${error?.name}`);
    assert.ok(error instanceof NoteError);
    assert.equal(error.code, code);
    if (field) assert.equal(error.field, field);
    return true;
  });
}

test('core exports the expected schema constants and error hierarchy', () => {
  assert.deepEqual([...NOTE_CATEGORIES], ['activity', 'collaboration', 'decision', 'reference']);
  for (const field of ['id', 'title', 'tags', 'created_at', 'category', 'collaborators']) {
    assert.ok(FRONT_MATTER_FIELDS.has(field));
  }
  assert.ok(new FrontMatterError('MISSING_FRONT_MATTER', 'x') instanceof NoteError);
  assert.ok(new NoteSchemaError('INVALID_ID', 'x') instanceof NoteError);
  assert.ok(new NoteLoadError('NOTE_NOT_FOUND', 'x') instanceof NoteError);
  assert.equal(isNoteError(new Error('plain')), false);
  assert.equal(isNoteError(new NoteError('INVALID_ID', 'x')), true);
});

test('parseFrontMatter extracts metadata, body, and line numbers', () => {
  const parsed = parseFrontMatter(CANONICAL, 'decision-cache-001.md');
  assert.equal(parsed.meta.id, 'decision-cache-001');
  assert.equal(parsed.meta.tags, '[architecture, performance]');
  assert.equal(parsed.startLine, 1);
  assert.equal(parsed.endLine, 6);
  assert.equal(parsed.body, '# Adopt local cache\n\nUse a small in-memory cache.');
});

test('parseFrontMatter supports CRLF, quoted values, and blank lines in front matter', () => {
  const content = '---\r\nid: a-001\r\n\r\ntitle: "Quoted: title"\r\n---\r\n\r\nBody\r\n';
  const parsed = parseFrontMatter(content);
  assert.equal(parsed.meta.title, 'Quoted: title');
  assert.equal(parsed.endLine, 5);
  assert.equal(parsed.body, 'Body');
});

test('parseFrontMatter raises structured errors for malformed blocks', () => {
  assertCode(() => parseFrontMatter('# No front matter\n'), FrontMatterError, 'MISSING_FRONT_MATTER');
  assertCode(() => parseFrontMatter('---\nid: a-001\n'), FrontMatterError, 'UNCLOSED_FRONT_MATTER');
  assertCode(() => parseFrontMatter('---\njust text\n---\n'), FrontMatterError, 'MALFORMED_FRONT_MATTER_LINE');
  assertCode(() => parseFrontMatter('---\n1bad: value\n---\n'), FrontMatterError, 'MALFORMED_FRONT_MATTER_LINE');
  assertCode(
    () => parseFrontMatter('---\nid: a-001\nid: a-002\n---\n', 'a.md'),
    FrontMatterError,
    'DUPLICATE_FRONT_MATTER_KEY',
    'id',
  );
  assertCode(() => parseFrontMatter('---\ntitle: "unclosed\n---\n'), FrontMatterError, 'MALFORMED_FRONT_MATTER_LINE');

  const error = new FrontMatterError('DUPLICATE_FRONT_MATTER_KEY', 'dup', {
    source: 'a.md',
    field: 'id',
    line: 3,
    details: { firstLine: 2 },
  });
  assert.equal(error.location, 'a.md:3');
  assert.equal(error.format(), 'a.md:3: DUPLICATE_FRONT_MATTER_KEY: [id] dup');
  assert.equal(error.toJSON().code, 'DUPLICATE_FRONT_MATTER_KEY');
  assert.equal(error.toJSON().field, 'id');
});

test('parseListValue handles inline arrays, comma lists, and none', () => {
  assert.deepEqual(parseListValue('[a, "b", c]', 'a.md', 'tags'), ['a', 'b', 'c']);
  assert.deepEqual(parseListValue('none', 'a.md', 'collaborators'), []);
  assert.deepEqual(parseListValue('@alice, @bob', 'a.md', 'collaborators'), ['@alice', '@bob']);
  assertCode(() => parseListValue('[a, b', 'a.md', 'tags'), FrontMatterError, 'MALFORMED_LIST_VALUE', 'tags');
});

test('normalizeNote builds canonical notes from modern front matter', () => {
  const parsed = parseFrontMatter(CANONICAL);
  const note = normalizeNote(parsed.meta, parsed.body, { expectedId: 'decision-cache-001' });
  assert.equal(isNote(note), true);
  assert.deepEqual(note, {
    id: 'decision-cache-001',
    title: 'Adopt local cache',
    tags: ['architecture', 'performance'],
    created_at: '2026-12-01T10:00:00',
    body: '# Adopt local cache\n\nUse a small in-memory cache.',
  });
});

test('normalizeNote upgrades legacy notes and derives tags', () => {
  const parsed = parseFrontMatter(LEGACY);
  const note = normalizeNote(parsed.meta, parsed.body, { expectedId: 'activity-update-001' });
  assert.equal(note.created_at, '2026-12-21T22:22:22');
  assert.equal(note.recorded_at, '2026-12-21T22:22:22');
  assert.equal(note.category, 'activity');
  assert.equal(note.source, 'NOTES.md');
  assert.equal(note.migrated_on, '2026-11-24');
  assert.deepEqual(note.collaborators, []);
  assert.deepEqual(note.tags, ['activity']);
});

test('normalizeNote derives tags from category and collaborators', () => {
  const parsed = parseFrontMatter(`---
id: collaboration-001
title: Pairing
category: collaboration
recorded_at: 2026-12-01T09:00:00Z
collaborators: [@NobleCactus3623, @ada]
---

Body
`);
  const note = normalizeNote(parsed.meta, parsed.body);
  assert.deepEqual(note.tags, ['ada', 'collaboration', 'noblecactus3623']);
  assert.deepEqual(note.collaborators, ['@NobleCactus3623', '@ada']);
});

test('normalizeNote rejects unknown fields, missing fields, bad ids, and bad dates', () => {
  const parsed = parseFrontMatter(CANONICAL);
  assertCode(
    () => normalizeNote({ ...parsed.meta, unknown: 'x' }, ''),
    NoteSchemaError,
    'UNKNOWN_FRONT_MATTER_FIELD',
    'unknown',
  );
  assertCode(() => normalizeNote({ title: 'T', created_at: '2026-12-01T00:00:00' }, ''), NoteSchemaError, 'MISSING_REQUIRED_FIELD', 'id');
  assertCode(() => normalizeNote({ id: 'Bad_ID', title: 'T', created_at: '2026-12-01T00:00:00' }, ''), NoteSchemaError, 'INVALID_ID', 'id');
  assertCode(
    () => normalizeNote(parsed.meta, '', { expectedId: 'decision-cache-002' }),
    NoteSchemaError,
    'ID_MISMATCH',
    'id',
  );
  assertCode(
    () => normalizeNote({ ...parsed.meta, created_at: '12/01/2026' }, ''),
    NoteSchemaError,
    'INVALID_FIELD_VALUE',
    'created_at',
  );
  assertCode(
    () => normalizeNote({ ...parsed.meta, category: 'misc' }, ''),
    NoteSchemaError,
    'INVALID_FIELD_VALUE',
    'category',
  );
  assertCode(
    () => normalizeNote({ ...parsed.meta, migrated_on: '2026/11/24' }, ''),
    NoteSchemaError,
    'INVALID_FIELD_VALUE',
    'migrated_on',
  );
});

test('parseLegacyNotes extracts timestamped bullets and ignores deprecation prose', () => {
  const notes = parseLegacyNotes(`# Activity Notes (Deprecated)

This file is deprecated.

- New notes: follow the rules in [README.md](README.md).
- Update notes #1 (2026-12-21T22:22:22)
- Collaborative note #1 with @noblecactus3623 (2026-12-21T22:23:02)
- Update notes #1 (2026-12-22T10:00:00)
`);
  assert.equal(notes.length, 3);
  assert.equal(notes[0].id, 'legacy-update-notes-1');
  assert.equal(notes[0].category, 'activity');
  assert.equal(notes[1].id, 'legacy-collaborative-note-1-with-noblecactus3623');
  assert.deepEqual(notes[1].collaborators, ['@noblecactus3623']);
  assert.ok(notes[1].tags.includes('noblecactus3623'));
  assert.equal(notes[2].id, 'legacy-update-notes-1-2');
});

test('parseLegacyNotes raises structured errors for malformed bullet entries', () => {
  assertCode(
    () => parseLegacyNotes('- Missing timestamp\n', 'NOTES.md'),
    NoteSchemaError,
    'INVALID_LEGACY_ENTRY',
  );
  assertCode(
    () => parseLegacyNotes('- [link](README.md)\n', 'NOTES.md'),
    NoteSchemaError,
    'INVALID_LEGACY_ENTRY',
  );
});

test('loadNote and loadNotesFromDir use the core loader', () => {
  withTempFiles((root) => {
    const notesDir = join(root, 'docs', 'notes');
    mkdirSync(notesDir, { recursive: true });
    writeFileSync(join(notesDir, 'README.md'), '# Index\n');
    writeFileSync(join(notesDir, 'activity-update-001.md'), LEGACY);
    const single = loadNote(join(notesDir, 'activity-update-001.md'));
    assert.equal(single.id, 'activity-update-001');
    assert.equal(single.origin, 'docs');
    const all = loadNotesFromDir(notesDir);
    assert.equal(all.length, 1);
    assert.equal(all[0].title, 'Update notes #1');
  });
});

test('loadAllNotes merges modern and legacy notes and rejects duplicate ids', () => {
  withTempFiles((root) => {
    const notesDir = join(root, 'docs', 'notes');
    mkdirSync(notesDir, { recursive: true });
    writeFileSync(join(notesDir, 'README.md'), '# Index\n');
    writeFileSync(join(notesDir, 'decision-cache-001.md'), CANONICAL);
    const legacyPath = join(root, 'NOTES.md');
    writeFileSync(legacyPath, '# Deprecated\n\n- Update notes #1 (2026-12-21T22:22:22)\n');

    const notes = loadAllNotes({ rootDir: root });
    assert.equal(notes.length, 2);
    assert.deepEqual(notes.map((n) => n.origin), ['docs', 'legacy']);
    assert.deepEqual(notes.map((n) => n.id), ['decision-cache-001', 'legacy-update-notes-1']);

    const excludeLegacy = loadAllNotes({ rootDir: root, includeLegacy: false });
    assert.equal(excludeLegacy.length, 1);

    writeFileSync(legacyPath, '# Deprecated\n\n- Legacy (2026-12-21T22:22:22)\n');
    writeFileSync(join(notesDir, 'legacy-legacy.md'), CANONICAL.replace('decision-cache-001', 'legacy-legacy'));
    assertCode(() => loadAllNotes({ rootDir: root }), NoteLoadError, 'DUPLICATE_NOTE_ID', 'id');
  });
});

test('loadAllNotes raises structured errors for missing paths', () => {
  withTempFiles((root) => {
    assertCode(() => loadNotesFromDir(resolve(root, 'missing')), NoteLoadError, 'INVALID_NOTES_DIRECTORY');
    assertCode(() => loadNote(resolve(root, 'missing.md')), NoteLoadError, 'NOTE_NOT_FOUND');
    assertCode(() => loadLegacyNotes(resolve(root, 'NOTES.md')), NoteLoadError, 'NOTE_NOT_FOUND');
  });
});

test('normalizeNote rejects empty bodies and invalid tags', () => {
  const parsed = parseFrontMatter(CANONICAL);
  assertCode(() => normalizeNote(parsed.meta, '   \n\t  '), NoteSchemaError, 'EMPTY_NOTE_BODY', 'body');
  for (const badTag of ['Bad Tag', 'under_score', 'a--b', '-leading', 'trailing-', '@handle', 'a/b']) {
    assert.throws(
      () => normalizeNote({ ...parsed.meta, tags: `[${badTag}]` }, 'Body'),
      (error) => error instanceof NoteSchemaError && error.code === 'INVALID_TAG' && error.field === 'tags',
      `expected INVALID_TAG for ${badTag}`,
    );
  }
  assertCode(
    () => normalizeNote({ ...parsed.meta, collaborators: ['nope'] }, 'Body'),
    NoteSchemaError,
    'INVALID_FIELD_VALUE',
    'collaborators',
  );
});

test('parseListValue rejects empty items, stray brackets, and unclosed quotes', () => {
  assertCode(() => parseListValue('[a, , b]', 'a.md', 'tags'), FrontMatterError, 'MALFORMED_LIST_VALUE', 'tags');
  assertCode(() => parseListValue('[a, b', 'a.md', 'tags'), FrontMatterError, 'MALFORMED_LIST_VALUE', 'tags');
  assertCode(() => parseListValue('["unclosed]', 'a.md', 'tags'), FrontMatterError, 'MALFORMED_LIST_VALUE', 'tags');
  assertCode(() => parseListValue('a, b]', 'a.md', 'tags'), FrontMatterError, 'MALFORMED_LIST_VALUE', 'tags');
});
