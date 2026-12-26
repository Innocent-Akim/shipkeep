import type { TenantAccess } from '../../organizations/application/tenant-access';
import { domainsChanged, DomainsProtectedError } from '../domain/domain-changes';

/**
 * Refuses a change of `domains` by somebody who may deploy and does not administer the
 * organization. Called once `deploy.run` is checked, in the same transaction. `node.manage` is what
 * the owners and admins alone hold, over the servers that these names lead to.
 */
export async function assertMayChangeDomains(
  access: TenantAccess,
  userId: string,
  organizationId: string,
  before: readonly string[] | undefined,
  after: readonly string[] | undefined,
): Promise<void> {
  if (!domainsChanged(before, after)) return;
  if (!(await access.allows(userId, 'node.manage', { organizationId })))
    throw new DomainsProtectedError();
}
