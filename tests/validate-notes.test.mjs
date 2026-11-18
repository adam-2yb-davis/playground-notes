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
