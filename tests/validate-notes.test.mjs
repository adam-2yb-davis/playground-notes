import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import {
  CATEGORIES,
  parseFrontMatter,
  validateNoteFile,
  validateNotesDir,
} from '../scripts/validate-notes.mjs';

const NOTES_DIR = join(process.cwd(), 'docs', 'notes');

const validContent = `---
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

test('parseFrontMatter extracts metadata and returns null when absent', () => {
  const meta = parseFrontMatter(validContent);
  assert.equal(meta.id, 'activity-update-001');
  assert.equal(meta.collaborators, 'none');
  assert.equal(parseFrontMatter('# No front matter\n'), null);
});

test('validateNoteFile accepts a well-formed note', () => {
  const result = validateNoteFile('activity-update-001', validContent);
  assert.deepEqual(result.errors, []);
  assert.equal(result.meta.category, 'activity');
});

test('validateNoteFile rejects invalid filename and unknown categories', () => {
  const badName = validateNoteFile('Update notes 1', validContent);
  assert.ok(badName.errors.some((e) => e.includes('invalid filename')));

  const unknownCategory = validateNoteFile('activity-update-001', validContent.replace('category: activity', 'category: misc'));
  assert.ok(unknownCategory.errors.some((e) => e.includes('unknown category')));
});

test('validateNoteFile rejects missing metadata, id mismatch, and malformed dates', () => {
  const noFrontMatter = validateNoteFile('activity-update-001', '# Bare note\n');
  assert.ok(noFrontMatter.errors.some((e) => e.includes('missing YAML front matter')));

  const missingField = validateNoteFile('activity-update-001', validContent.replace('source: NOTES.md\n', ''));
  assert.ok(missingField.errors.some((e) => e.includes('missing field source')));

  const wrongId = validateNoteFile('activity-update-001', validContent.replace('id: activity-update-001', 'id: other-001'));
  assert.ok(wrongId.errors.some((e) => e.includes('must match stem')));

  const badTimestamp = validateNoteFile('activity-update-001', validContent.replace('2026-12-21T22:22:22', 'not-a-date'));
  assert.ok(badTimestamp.errors.some((e) => e.includes('invalid recorded_at')));

  const badDate = validateNoteFile('activity-update-001', validContent.replace('migrated_on: 2026-11-24', 'migrated_on: 11/24/2026'));
  assert.ok(badDate.errors.some((e) => e.includes('invalid migrated_on')));

  const categoryMismatch = validateNoteFile('activity-update-001', validContent.replace('category: activity', 'category: decision'));
  assert.ok(categoryMismatch.errors.some((e) => e.includes('disagrees with filename')));
});

test('every supported category is recognized', () => {
  assert.deepEqual([...CATEGORIES], ['activity', 'collaboration', 'decision', 'reference']);
});

test('repository notes validate and are indexed', () => {
  const { entries, errors } = validateNotesDir(NOTES_DIR);
  assert.deepEqual(errors, []);
  assert.equal(entries.length, 2);
  assert.deepEqual(entries.map((e) => e.file), ['activity-update-001.md', 'collaboration-001.md']);
});
