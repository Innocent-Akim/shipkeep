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

/**
 * Where a domain of the application has to lead: the declared addresses of the servers that run
 * it. Before its first deployment, those of the only server that could, and none when several
 * could: a guess would send its visitors to a server that does not know it.
 */
export function addressesToPointAt(
  nodes: readonly FleetNode[],
  replicas: readonly Pick<Replica, 'nodeId'>[],
): readonly string[] {
  const running = new Set(replicas.map(({ nodeId }) => nodeId));
  const able = nodes.filter((node) => node.status === 'ready' && runsApplications(node));
  const servers = running.size
    ? nodes.filter(({ id }) => running.has(id))
    : able.length === 1
      ? able
      : [];
  return [...new Set(servers.flatMap(({ publicAddresses }) => publicAddresses))];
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
