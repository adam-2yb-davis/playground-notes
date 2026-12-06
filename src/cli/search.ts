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

/** Run a search over workspace notes and write the rendered output. */
export async function runSearchCommand(
  queryText: string,
  options: SearchCommandOptions = {},
): Promise<SearchCommandResult> {
  const stdout = options.stdout ?? process.stdout;
  const stderr = options.stderr ?? process.stderr;
  try {
    const notes = await loadAllNotes(options);
    const index: NoteIndex = buildInMemoryIndex(notes);
    const response = searchNotes(index, {
      query: queryText,
      tags: options.tags,
      sort: options.sort,
      order: options.order,
      limit: options.limit,
      offset: options.offset,
    });
    stdout.write(renderSearchResults(response, options.json));
    return { response, exitCode: 0 };
  } catch (error) {
    const message = isNoteError(error) ? error.format() : String(error);
    stderr.write(`${message}\n`);
    return { response: emptyResponse(queryText, options), exitCode: isNoteError(error) ? error.exitCode : 1 };
  }
}

function emptyResponse(queryText: string, options: SearchCommandOptions): SearchResponse {
  const sort = options.sort ?? (queryText.trim() ? 'relevance' : 'created_at');
  const order = options.order ?? (sort === 'relevance' || sort === 'created_at' ? 'desc' : 'asc');
  return {
    results: [],
    total: 0,
    query: queryText,
    tags: Array.isArray(options.tags) ? [...options.tags] : options.tags ? [options.tags] : [],
    sort: SORT_FIELDS.includes(sort) ? sort : 'created_at',
    order: SORT_ORDERS.includes(order) ? order : 'desc',
    limit: Math.min(options.limit ?? 20, MAX_LIMIT),
    offset: options.offset ?? 0,
  };
}

/** Parse CLI arguments for `search` into a query string and command options. */
