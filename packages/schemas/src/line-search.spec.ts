import { lineSearchQuerySchema } from './line-search.js';

/**
 * Returns the field and code of each issue found in the given query.
 */
function issues(query: unknown): string[] {
  const result = lineSearchQuerySchema.safeParse(query);
  return (result.error?.issues ?? []).map((issue) => `${issue.path.join('.')}:${issue.message}`);
}

describe('lineSearchQuerySchema', () => {
  it('accepts a line code or a place and trims it', () => {
    expect(lineSearchQuerySchema.parse({ q: '  8000 ' })).toEqual({ q: '8000' });
    expect(lineSearchQuerySchema.parse({ q: 'Lapa' })).toEqual({ q: 'Lapa' });
  });

  it('reports a missing query as required', () => {
    expect(issues({})).toEqual(['q:query_required']);
  });

  it('refuses a query shorter than 2 characters once trimmed', () => {
    expect(issues({ q: ' 8 ' })).toEqual(['q:query_too_short']);
  });

  it('refuses a query longer than 60 characters', () => {
    expect(issues({ q: 'a'.repeat(61) })).toEqual(['q:query_too_long']);
  });

  it('refuses a query sent twice', () => {
    expect(issues({ q: ['8000', 'Lapa'] })).toEqual(['q:query_invalid']);
  });
});
