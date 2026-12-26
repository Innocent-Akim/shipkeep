import { type DnsRecord } from '../fleet/application-domain';
import { type FleetNode, runsApplications } from '../fleet/fleet-api';

import { type DomainStatus, type Replica } from './delivery-api';

/** What `domains` takes, wildcards left out: the API refuses them for now. */
const HOSTNAME = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const MAX_HOSTNAME = 253;

/** The domain typed, or the one of an address pasted from a browser; null when it is none. */
export function readHostname(text: string): string | null {
  const hostname = text
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/\.$/, '');
  return hostname.length <= MAX_HOSTNAME && HOSTNAME.test(hostname) ? hostname : null;
}

/** The addresses to point at, or why there is none to give. */
export type PointAt =
  | { readonly addresses: readonly string[]; readonly missing: null }
  | {
      readonly addresses: readonly [];
      readonly missing: 'unread' | 'deploy' | 'running' | 'address';
    };

/** Servers that answer nobody: a record must not lead there. */
const SILENT: ReadonlySet<string> = new Set(['enrolling', 'down', 'removed']);

/**
 * Where a domain of the application has to lead: the declared addresses of the servers where a
 * replica runs. Before its first deployment, those of the only server that could, and none when
 * several could: a guess would send its visitors to a server that does not know it. Null is what
 * was not read yet, of the servers or of this application's replicas.
 */
export function whereToPoint(
  nodes: readonly FleetNode[] | null,
  replicas: readonly Pick<Replica, 'nodeId' | 'state'>[] | null,
): PointAt {
  const none = (missing: NonNullable<PointAt['missing']>): PointAt => ({ addresses: [], missing });
  if (!nodes || !replicas) return none('unread');
  const running = new Set(
    replicas.filter(({ state }) => state === 'running').map(({ nodeId }) => nodeId),
  );
  const able = nodes.filter((node) => node.status === 'ready' && runsApplications(node));
  if (!replicas.length && able.length !== 1) return none('deploy');
  const servers = replicas.length
    ? nodes.filter(({ id, status }) => running.has(id) && !SILENT.has(status))
    : able;
  if (!servers.length) return none('running');
  const addresses = [...new Set(servers.flatMap(({ publicAddresses }) => publicAddresses))];
  return addresses.length ? { addresses, missing: null } : none('address');
}

/** One record for each address, under the domain's full name. */
export function recordsFor(hostname: string, addresses: readonly string[]): DnsRecord[] {
  return addresses.map((value) => ({
    type: value.includes(':') ? 'AAAA' : 'A',
    name: hostname,
    value,
  }));
}

/** The application's own domains whose records are to create, to correct, or could not be read. */
export function toPoint(domains: readonly DomainStatus[]): readonly DomainStatus[] {
  return domains.filter(
    ({ automatic, match, status }) =>
      !automatic &&
      (['partial', 'elsewhere'].includes(match) || ['none', 'unknown'].includes(status)),
  );
}

/** It answers at a test address, which an application with a domain of its own no longer has. */
export function hasTestAddress(domains: readonly DomainStatus[]): boolean {
  return domains.some(({ automatic, hostname }) => automatic && hostname.endsWith('.sslip.io'));
}
