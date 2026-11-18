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
