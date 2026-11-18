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

