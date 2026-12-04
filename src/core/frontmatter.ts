import { FrontMatterError, NoteSchemaError } from './errors/index.ts';

export interface ParsedFrontMatter {
  /** Raw string values keyed by front-matter field name. */
  meta: Record<string, string>;
  /** Markdown body following the closing delimiter, with surrounding blank lines removed. */
  body: string;
  /** 1-based line number of the opening `---` delimiter. */
  startLine: number;
  /** 1-based line number of the closing `---` delimiter. */
  endLine: number;
}

const DELIMITER = '---';
const KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

function stripQuotes(value: string, source: string, field: string, line: number): string {
  if (value.length >= 2 && value[0] === value[value.length - 1] && (value[0] === '"' || value[0] === "'")) {
    return value.slice(1, -1);
  }
  if (value.startsWith('"') || value.startsWith("'")) {
    throw new FrontMatterError('MALFORMED_FRONT_MATTER_LINE', `Unclosed quote in value for "${field}"`, {
      source,
      field,
      line,
      hint: 'Close the quoted value or remove the leading quote',
    });
  }
  return value;
}

function validateListItem(item: string, source: string, field: string, line?: number): string {
  const trimmed = item.trim();
  const stripped = trimmed.replace(/^["']|["']$/g, '');
  if (trimmed.startsWith('"') || trimmed.startsWith("'")) {
    if (trimmed.length < 2 || trimmed[trimmed.length - 1] !== trimmed[0]) {
      throw new FrontMatterError('MALFORMED_LIST_VALUE', `Unclosed quote in "${field}" list item`, {
        source,
        field,
        line,
        hint: 'Close the quote around the list item',
      });
    }
  }
  return stripped;
}

/**
 * Parse a YAML-like front-matter block and its Markdown body.
 *
 * Only flat `key: value` mappings and inline comma/bracket lists are supported;
 * this keeps parsing deterministic without external YAML dependencies.
 */
export function parseFrontMatter(content: string, source = '<content>'): ParsedFrontMatter {
  if (typeof content !== 'string') {
    throw new NoteSchemaError('INVALID_INPUT', 'Note content must be a string', {
      source,
      hint: 'Read the note file as UTF-8 text before parsing',
    });
  }
  const lines = content.replace(/^\uFEFF/, '').split(/\r?\n/);
  if (lines[0]?.trim() !== DELIMITER) {
    throw new FrontMatterError('MISSING_FRONT_MATTER', 'Note must start with a "---" front-matter delimiter', {
      source,
      line: 1,
      hint: 'Add a leading "---" line followed by key: value metadata and a closing "---"',
    });
  }

  let closingIndex = -1;
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i].trim() === DELIMITER) {
      closingIndex = i;
      break;
    }
  }
  if (closingIndex === -1) {
    throw new FrontMatterError('UNCLOSED_FRONT_MATTER', 'Front-matter block is missing a closing "---" delimiter', {
      source,
      line: lines.length,
      hint: 'Add a closing "---" line after the metadata fields',
    });
  }

  const lineNumberByKey = new Map<string, number>();
  const meta: Record<string, string> = {};
  for (let i = 1; i < closingIndex; i += 1) {
    const lineNo = i + 1;
    const raw = lines[i];
    if (!raw.trim()) continue;
    const separator = raw.indexOf(':');
    if (separator === -1) {
      throw new FrontMatterError('MALFORMED_FRONT_MATTER_LINE', `Expected "key: value", got: ${raw.trim()}`, {
        source,
        line: lineNo,
        hint: 'Use "key: value" syntax for each metadata line',
      });
    }
    const key = raw.slice(0, separator).trim();
    if (!KEY_PATTERN.test(key)) {
      throw new FrontMatterError('MALFORMED_FRONT_MATTER_LINE', `Invalid front-matter key "${key}"`, {
        source,
        line: lineNo,
        hint: 'Keys must start with a letter or underscore and contain only letters, digits, or underscores',
      });
    }
    if (lineNumberByKey.has(key)) {
      throw new FrontMatterError('DUPLICATE_FRONT_MATTER_KEY', `Duplicate front-matter key "${key}"`, {
        source,
        field: key,
        line: lineNo,
        details: { firstLine: lineNumberByKey.get(key) },
        hint: `Remove the duplicate "${key}" line or keep only one value`,
      });
    }
    lineNumberByKey.set(key, lineNo);
    const rawValue = raw.slice(separator + 1).trim();
    meta[key] = stripQuotes(rawValue, source, key, lineNo);
  }

  const body = lines.slice(closingIndex + 1).join('\n').replace(/^\n+|\n+$/g, '');
  return { meta, body, startLine: 1, endLine: closingIndex + 1 };
}

/**
 * Split a front-matter list value such as `[a, b]`, `a, b`, or `none` into tokens.
 */
export function parseListValue(raw: string, source: string, field: string, line?: number): string[] {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'none' || trimmed === '[]') return [];
  let content = trimmed;
  if (content.startsWith('[')) {
    if (!content.endsWith(']')) {
      throw new FrontMatterError('MALFORMED_LIST_VALUE', `Unclosed list for "${field}"`, {
        source,
        field,
        line,
        hint: 'Close the list with "]" or use a comma-separated value',
      });
    }
    content = content.slice(1, -1);
  } else if (content.includes(']') || content.includes('[')) {
    throw new FrontMatterError('MALFORMED_LIST_VALUE', `Unexpected bracket in "${field}" list`, {
      source,
      field,
      line,
      hint: 'Use "[a, b]" or "a, b" without stray brackets',
    });
  }

  const parts = content.split(',');
  const items: string[] = [];
  for (let i = 0; i < parts.length; i += 1) {
    const item = parts[i].trim();
    if (!item) {
      if (i === parts.length - 1) continue;
      throw new FrontMatterError('MALFORMED_LIST_VALUE', `Empty item in "${field}" list`, {
        source,
        field,
        line,
        hint: 'Remove empty entries between commas',
      });
    }
    items.push(validateListItem(item, source, field, line));
  }
  return content
    .split(',')
    .map((item) => item.trim().replace(/^["']|["']$/g, ''))
    .filter((item) => item.length > 0);
}
