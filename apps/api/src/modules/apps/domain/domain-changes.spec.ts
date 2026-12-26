import { describe, expect, it } from 'vitest';

import { domainsChanged, DomainsProtectedError } from './domain-changes';

describe('a change of the domains of an application', () => {
  it('is a name added, removed or replaced', () => {
    expect(domainsChanged(undefined, ['a.example.com'])).toBe(true);
    expect(domainsChanged(['a.example.com'], [])).toBe(true);
    expect(domainsChanged(['a.example.com'], ['b.example.com'])).toBe(true);
    expect(domainsChanged(['a.example.com'], ['a.example.com', 'b.example.com'])).toBe(true);
  });

  it('is not another order, nor an empty list instead of none', () => {
    expect(domainsChanged(['a.example.com', 'b.example.com'], ['b.example.com', 'a.example.com']))
      // Which one comes first changes nothing: each is a name of the same route.
      .toBe(false);
    expect(domainsChanged(undefined, [])).toBe(false);
    expect(domainsChanged(undefined, undefined)).toBe(false);
  });

  it('is refused as forbidden, without naming a domain', () => {
    const refusal = new DomainsProtectedError();
    expect(refusal).toMatchObject({ kind: 'forbidden', code: 'domains_protected' });
    expect(refusal.details).toBeUndefined();
  });
});
