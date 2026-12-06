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
export function parseSearchArgs(args: readonly string[]): { query: string; options: SearchCommandOptions } {
  const options: SearchCommandOptions = {};
  const positional: string[] = [];
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--json') {
      options.json = true;
    } else if (arg === '--tags' || arg === '--tag' || arg === '-t') {
      const value = args[++i];
      if (value === undefined) throw new Error(`Missing value for ${arg}`);
      options.tags = value.split(',').filter(Boolean);
    } else if (arg === '--sort') {
      const value = args[++i];
      if (value === undefined) throw new Error('Missing value for --sort');
      options.sort = value as SearchCommandOptions['sort'];
    } else if (arg === '--order') {
      const value = args[++i];
      if (value === undefined) throw new Error('Missing value for --order');
      options.order = value as SearchCommandOptions['order'];
    } else if (arg === '--limit') {
      const value = args[++i];
      if (value === undefined) throw new Error('Missing value for --limit');
      options.limit = Number(value);
    } else if (arg === '--offset') {
      const value = args[++i];
      if (value === undefined) throw new Error('Missing value for --offset');
      options.offset = Number(value);
    } else if (arg === '--root-dir' || arg === '--notes-dir' || arg === '--legacy-path') {
      const value = args[++i];
      if (value === undefined) throw new Error(`Missing value for ${arg}`);
      const key = arg === '--root-dir' ? 'rootDir' : arg === '--notes-dir' ? 'notesDir' : 'legacyPath';
      options[key] = value;
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option "${arg}"`);
    } else {
      positional.push(arg);
    }
  }
  return { query: positional.join(' ').trim(), options };
}

/** Human-readable usage text for the search CLI. */
export const SEARCH_USAGE = `Usage: node src/cli/search.ts [query...] [options]

Options:
  -t, --tags <a,b>      Filter by tags (AND semantics, lowercase kebab-case)
  --sort <field>        relevance | created_at | title | id
  --order <asc|desc>    Sort direction
  --limit <n>           Max results (0-${MAX_LIMIT}, default 20)
  --offset <n>          Skip first n results (default 0)
  --json                Print the full search response as JSON
  --root-dir <dir>      Workspace root (default: cwd)
  --notes-dir <dir>     Notes directory override
  --legacy-path <file>  Legacy NOTES.md override
  -h, --help            Show this help
`;

/** CLI entrypoint (`node src/cli/search.ts ...`). */
export async function main(argv: readonly string[] = process.argv.slice(2)): Promise<number> {
  if (argv.includes('--help') || argv.includes('-h')) {
    process.stdout.write(SEARCH_USAGE);
    return 0;
  }
  try {
    const { query, options } = parseSearchArgs(argv);
    const { exitCode } = await runSearchCommand(query, options);
    return exitCode;
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    return 2;
  }
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1].replace(/\\/g, '/')}`).href) {
  process.exitCode = await main();
}
