import { FrontMatterError } from './errors/index.ts';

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
const LINE_NUMBER_BY_KEY = new Map<string, number>();

function stripQuotes(value: string, source: string, field: string, line: number): string {
  if (value.length >= 2 && value[0] === value[value.length - 1] && (value[0] === '"' || value[0] === "'")) {
    return value.slice(1, -1);
  }
  if (value.startsWith('"') || value.startsWith("'")) {
    throw new FrontMatterError('MALFORMED_FRONT_MATTER_LINE', `Unclosed quote in value for "${field}"`, {
      source,
      field,
      line,
    });
  }
  return value;
}

/**
 * Parse a YAML-like front-matter block and its Markdown body.
 *
 * Only flat `key: value` mappings and inline comma/bracket lists are supported;
 * this keeps parsing deterministic without external YAML dependencies.
 */
