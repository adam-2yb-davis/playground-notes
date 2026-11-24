import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  NOTE_CATEGORIES,
  NoteError,
  parseFrontMatter as parseCoreFrontMatter,
  loadNotesFromDir,
  normalizeNote,
} from '../src/core/index.ts';

export const CATEGORIES = new Set(NOTE_CATEGORIES);

const FILENAME_PATTERN = /^([a-z]+(?:-[a-z0-9]+)*)-(\d{3})$/;
const LEGACY_PROVENANCE_FIELDS = ['category', 'recorded_at', 'source', 'migrated_on', 'collaborators'];

/** Backwards-compatible adapter over the core front-matter parser. */
export function parseFrontMatter(content) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(content);
  if (!match) return null;
  const meta = {};
  for (const line of match[1].split(/\r?\n/)) {
    if (!line.trim()) continue;
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    meta[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
  }
  return meta;
}

export function validateNoteFile(stem, content) {
  const errors = [];
  const name = NOTE_NAME.exec(stem);
  if (!name) {
    errors.push(`invalid filename: ${stem}.md`);
  } else if (!CATEGORIES.has(name[1].split('-')[0])) {
    errors.push(`unknown category in filename: ${stem}.md`);
  }

  const meta = parseFrontMatter(content);
  if (!meta) {
    errors.push(`${stem}.md: missing YAML front matter`);
    return { meta: null, errors };
  }

  for (const field of REQUIRED_FIELDS) {
    if (!meta[field]) errors.push(`${stem}.md: missing field ${field}`);
  }
  if (meta.id && meta.id !== stem) errors.push(`${stem}.md: id "${meta.id}" must match stem`);
  if (meta.category && !CATEGORIES.has(meta.category)) {
    errors.push(`${stem}.md: unknown category "${meta.category}"`);
  }
  if (name && meta.category && !stem.startsWith(`${meta.category}-`)) {
    errors.push(`${stem}.md: category "${meta.category}" disagrees with filename`);
  }
  if (meta.recorded_at && Number.isNaN(Date.parse(meta.recorded_at))) {
    errors.push(`${stem}.md: invalid recorded_at "${meta.recorded_at}"`);
  }
  if (meta.migrated_on && !/^\d{4}-\d{2}-\d{2}$/.test(meta.migrated_on)) {
    errors.push(`${stem}.md: invalid migrated_on "${meta.migrated_on}"`);
  }
  return { meta, errors };
}

export function validateNotesDir(notesDir) {
  const files = readdirSync(notesDir).filter((f) => f.endsWith('.md') && f !== 'README.md').sort();
  const errors = [];
  const entries = [];
  for (const file of files) {
    const stem = file.slice(0, -3);
    const { meta, errors: fileErrors } = validateNoteFile(stem, readFileSync(join(notesDir, file), 'utf8'));
    errors.push(...fileErrors);
    entries.push({ file, meta });
  }
  const index = readFileSync(join(notesDir, 'README.md'), 'utf8');
  const seenIds = new Set();
  for (const { file, meta } of entries) {
    if (!index.includes(file)) errors.push(`README.md: missing index link for ${file}`);
    if (meta?.id) {
      if (seenIds.has(meta.id)) errors.push(`duplicate id "${meta.id}"`);
      seenIds.add(meta.id);
    }
  }
  return { entries, errors };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { errors } = validateNotesDir(join(process.cwd(), 'docs', 'notes'));
  if (errors.length) {
    for (const error of errors) console.error(`ERROR: ${error}`);
    process.exitCode = 1;
  } else {
    console.log('All notes passed validation.');
  }
}
