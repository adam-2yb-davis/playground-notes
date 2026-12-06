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

/**
 * Split a body into deterministic search chunks.
 *
 * Very large bodies are chunked by line boundaries into blocks of at most
 * `maxChunkChars` characters (default 4096). Line breaks are inserted between
 * joined lines so words at line boundaries never merge. Overlong single lines
 * are cut on word boundaries where possible.
 */
export function chunkBody(body: string, maxChunkChars = 4096): string[] {
  if (typeof body !== 'string' || !body) return [];
  if (!Number.isSafeInteger(maxChunkChars) || maxChunkChars < 1) {
    throw new RangeError('maxChunkChars must be a positive safe integer');
  }
  const lines = body.split(/\r?\n/);
  const chunks: string[] = [];
  let current = '';

  const pushLine = (line: string): void => {
    let remaining = line;
    while (remaining.length > maxChunkChars) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      let cut = remaining.lastIndexOf(' ', maxChunkChars);
      if (cut < Math.floor(maxChunkChars / 2)) cut = maxChunkChars;
      chunks.push(remaining.slice(0, cut));
      remaining = remaining.slice(cut).replace(/^ +/, '');
    }
    const addition = current ? `${current}\n${remaining}` : remaining;
    if (addition.length > maxChunkChars) {
      chunks.push(current);
      current = remaining;
    } else {
      current = addition;
    }
  };

  for (const line of lines) pushLine(line);
  if (current) chunks.push(current);
  return chunks;
}
