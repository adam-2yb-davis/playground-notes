import { searchNotes, SORT_FIELDS, SORT_ORDERS, MAX_LIMIT, type SearchQuery, type SearchResponse } from '../core/search/index.ts';
import { buildInMemoryIndex, type NoteIndex } from '../core/index/index.ts';
import { loadAllNotes, type LoadNotesOptions } from '../core/note-loader.ts';
import { isNoteError } from '../core/errors/index.ts';

export interface SearchCommandOptions extends LoadNotesOptions, Omit<SearchQuery, 'query'> {
  /** Output results as JSON instead of human-readable text. */
  json?: boolean;
  /** Output stream used by `renderSearchResults` (default: process.stdout). */
  stdout?: { write(text: string): unknown };
  /** Error stream used by `runSearchCommand` (default: process.stderr). */
  stderr?: { write(text: string): unknown };
}

export interface SearchCommandResult {
  response: SearchResponse;
  exitCode: number;
}

/** Render a search response as deterministic text or JSON. */
export function renderSearchResults(response: SearchResponse, json = false): string {
  if (json) {
    return `${JSON.stringify(response, null, 2)}\n`;
  }
  const lines = [
    `Matches: ${response.total} (showing ${response.results.length}, offset ${response.offset})`,
  ];
  for (const { note, score } of response.results) {
    lines.push(`- ${note.id} | ${note.title} | score=${score.toFixed(4)}`);
  }
  return `${lines.join('\n')}\n`;
}
