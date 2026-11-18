import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const CATEGORIES = new Set(['activity', 'collaboration', 'decision', 'reference']);
const REQUIRED_FIELDS = ['id', 'title', 'category', 'recorded_at', 'source', 'migrated_on', 'collaborators'];
const NOTE_NAME = /^([a-z]+(?:-[a-z0-9]+)*)-(\d{3})$/;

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
