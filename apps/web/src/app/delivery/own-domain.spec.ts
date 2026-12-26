import { type FleetNode } from '../fleet/fleet-api';

import { type DomainStatus, type Replica } from './delivery-api';
import { hasTestAddress, readHostname, recordsFor, toPoint, whereToPoint } from './own-domain';

const node = (id: string, change: Partial<FleetNode> = {}): FleetNode =>
  ({
    id,
    status: 'ready',
    facts: { role: 'worker' },
    publicAddresses: [`203.0.113.${id}`],
    ...change,
  }) as FleetNode;
const domain = (hostname: string, change: Partial<DomainStatus> = {}): DomainStatus =>
  ({ hostname, automatic: false, status: 'public', match: 'serving', ...change }) as DomainStatus;

describe('a domain of its own for an application', () => {
  it('is read as typed, or from an address pasted from a browser', () => {
    expect(readHostname(' Shop.Example.com. ')).toBe('shop.example.com');
    expect(readHostname('https://shop.example.com/cart?id=1')).toBe('shop.example.com');
    expect(readHostname('example.com')).toBe('example.com');
  });

  it('is nothing else: no wildcard, port, address, single word, nor a name too long', () => {
    for (const text of [
      '',
      'shop',
      '*.example.com',
      'shop.example.com:8080',
      '203.0.113.4',
      'shop_1.example.com',
      'a b.example.com',
      'shop.example.com;rm',
      '<script>.example.com',
      'user@example.com',
      `${'a'.repeat(64)}.example.com`,
      `${'a.'.repeat(130)}example.com`,
    ])
      expect(readHostname(text)).toBeNull();
  });

  const on = (nodeId: string, state: string | null = 'running') => ({ nodeId, state }) as Replica;
  const missing = (reason: string) => ({ addresses: [], missing: reason });

  it('points at the servers that run the application', () => {
    const nodes = [node('1'), node('2'), node('3')];
    expect(whereToPoint(nodes, [on('2'), on('2')]).addresses).toEqual(['203.0.113.2']);
    expect(whereToPoint(nodes, [on('1'), on('3')]).addresses).toEqual([
      '203.0.113.1',
      '203.0.113.3',
    ]);
  });

  it('leaves out a server where its replica does not run, or that answers nobody', () => {
    const nodes = [node('1'), node('2', { status: 'down' })];
    for (const state of ['exited', 'missing', 'dead', 'created', null])
      expect(whereToPoint([node('1'), node('2')], [on('1'), on('2', state)]).addresses).toEqual([
        '203.0.113.1',
      ]);
    expect(whereToPoint(nodes, [on('1'), on('2')]).addresses).toEqual(['203.0.113.1']);
    // Placed and not running: the only server that could run it is no answer either.
    expect(whereToPoint([node('1')], [on('1', 'exited')])).toEqual(missing('running'));
  });

  it('points before the first deployment at the only server that can run it, and never guesses', () => {
    const controlPlane = node('9', { facts: { role: 'control-plane-only' } });
    expect(whereToPoint([node('1'), controlPlane], []).addresses).toEqual(['203.0.113.1']);
    expect(whereToPoint([node('1'), node('2')], [])).toEqual(missing('deploy'));
    expect(whereToPoint([node('1', { status: 'down' })], [])).toEqual(missing('deploy'));
  });

  it('says nothing of what was not read, nor of a server without an address', () => {
    expect(whereToPoint(null, [on('1')])).toEqual(missing('unread'));
    expect(whereToPoint([node('1')], null)).toEqual(missing('unread'));
    expect(whereToPoint([node('1', { publicAddresses: [] })], [on('1')])).toEqual(
      missing('address'),
    );
  });

  it('takes one record for each address, by its kind', () => {
    expect(recordsFor('shop.example.com', ['203.0.113.4', '2001:db8::4'])).toEqual([
      { type: 'A', name: 'shop.example.com', value: '203.0.113.4' },
      { type: 'AAAA', name: 'shop.example.com', value: '2001:db8::4' },
    ]);
  });

  it('is still to point while no record, or another one, answers', () => {
    const left = toPoint([
      domain('done.example.com'),
      domain('none.example.com', { status: 'none', match: 'not_running' }),
      domain('partial.example.com', { match: 'partial' }),
      domain('elsewhere.example.com', { match: 'elsewhere' }),
      domain('unread.example.com', { status: 'unknown', match: 'unknown' }),
      // The record answers, and nothing says that it is wrong.
      domain('stopped.example.com', { match: 'not_running' }),
      domain('web.203-0-113-7.sslip.io', { automatic: true, match: 'elsewhere' }),
    ]);
    expect(left.map(({ hostname }) => hostname)).toEqual([
      'none.example.com',
      'partial.example.com',
      'elsewhere.example.com',
      'unread.example.com',
    ]);
  });

  it('replaces a test address, not one under the domain of the server', () => {
    expect(hasTestAddress([domain('web.203-0-113-7.sslip.io', { automatic: true })])).toBe(true);
    expect(hasTestAddress([domain('web.apps.example.com', { automatic: true })])).toBe(false);
  });
});
