/**
 * Deterministic case-insensitive tokenization for the in-memory note index.
 *
 * Unicode letters and digits split words while anything else (including Markdown
 * punctuation) acts as a separator. Tokens are lowercased and folded with
 * `toLocaleLowerCase('en-US')` so searches behave identically across locales.
 */
const WORD_SEGMENT = /[\p{L}\p{N}]+/gu;

/** Normalize arbitrary text to lowercase searchable words. */
export function tokenize(text: string): string[] {
  if (typeof text !== 'string' || !text) return [];
  return text.toLocaleLowerCase('en-US').match(WORD_SEGMENT) ?? [];
}

/** Normalize one or more query terms into lowercase words. */
export function tokenizeQuery(query: string): string[] {
  return tokenize(query);
}

/** Count token occurrences without building an intermediate array. */
export function countTokens(text: string): number {
  if (typeof text !== 'string' || !text) return 0;
  const matches = text.toLocaleLowerCase('en-US').match(WORD_SEGMENT);
  return matches ? matches.length : 0;
}
