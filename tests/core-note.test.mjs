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
