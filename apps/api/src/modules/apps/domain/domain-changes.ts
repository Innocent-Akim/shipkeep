import { DomainError } from '@shipkeep/domain';

/** Whether a configuration gives other `domains` than the one before it, in whatever order. */
export function domainsChanged(
  before: readonly string[] | undefined,
  after: readonly string[] | undefined,
): boolean {
  const names = (list: readonly string[] = []) => [...new Set(list)].sort().join('\n');
  return names(before) !== names(after);
}

/**
 * A domain is the organization's name in front of its visitors: its owners and admins alone give
 * one to an application, or take it away. Whoever may deploy still changes everything else.
 */
export class DomainsProtectedError extends DomainError {
  readonly kind = 'forbidden' as const;
  readonly code = 'domains_protected';

  constructor() {
    super(
      'Only an owner or an admin of the organization can change the domains of an application.',
    );
  }
}
