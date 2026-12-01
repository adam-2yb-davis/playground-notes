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
