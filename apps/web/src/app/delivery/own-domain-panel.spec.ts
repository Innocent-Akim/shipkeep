import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { type OrganizationRole } from '../access/access-api';
import { type FleetNode } from '../fleet/fleet-api';
import { IdentityRequestError } from '../identity/identity-api';
import { PRIVATE_CLIPBOARD } from '../identity/private-clipboard';
import { I18n } from '../ui/i18n';

import { ConfigForms } from './config-forms';
import { type Application, DeliveryApi, type DomainStatus, type Replica } from './delivery-api';
import { OwnDomainPanel } from './own-domain-panel';

const ORG = '0190f5a8-7b1c-7e2d-8f3a-0000000000aa';
const config = {
  version: 1,
  name: 'shop',
  build: { type: 'image', image: 'ghcr.io/acme/shop:1.4' },
  run: { port: 3000 },
  auto_domain: true,
};
const image = {
  id: '0190f5a8-7b1c-7e2d-8f3a-0000000000dd',
  name: 'shop',
  source: 'image',
  repository: null,
  config,
  configSha: 'a'.repeat(64),
} as unknown as Application;
const git = {
  ...image,
  source: 'git',
  repository: { fullName: 'acme-corp/shop', branch: 'main', configPath: 'shipkeep.yml' },
} as unknown as Application;
const FILE = 'version: 1\nname: shop\nbuild:\n  type: dockerfile\nrun:\n  port: 3000\n';
const test: DomainStatus = {
  hostname: 'shop.203-0-113-4.sslip.io',
  automatic: true,
  https: true,
  status: 'public',
  addresses: ['203.0.113.4'],
  match: 'serving',
} as unknown as DomainStatus;

/** The panel where the page has it: inside the forms, which give it their draft. */
@Component({
  imports: [ConfigForms, OwnDomainPanel],
  template: `<sk-config-forms
    [environment]="environment"
    [application]="application()"
    section="domains"
    [copy]="copy"
    (saved)="application.set($event)"
  >
    <sk-own-domain
      [environment]="environment"
      [application]="application()"
      [domains]="domains()"
      [replicas]="replicas()"
      [nodes]="nodes()"
      [role]="role()"
      [unchecked]="unchecked()"
      (recheck)="checks = checks + 1"
    />
  </sk-config-forms>`,
})
class Host {
  readonly environment = {
    organizationId: ORG,
    projectId: '0190f5a8-7b1c-7e2d-8f3a-0000000000bb',
    environmentId: '0190f5a8-7b1c-7e2d-8f3a-0000000000cc',
  };
  readonly copy = { title: 'Domains', desc: '', blocks: [] };
  readonly application = signal(image);
  readonly domains = signal<readonly DomainStatus[]>([test]);
  readonly replicas = signal<readonly Replica[] | null>([
    { nodeId: 'n1', state: 'running' } as Replica,
  ]);
  readonly nodes = signal<readonly FleetNode[] | null>([
    { id: 'n1', status: 'ready', facts: {}, publicAddresses: ['203.0.113.4'] },
  ] as unknown as FleetNode[]);
  readonly role = signal<OrganizationRole | null>('owner');
  readonly unchecked = signal(false);
  checks = 0;
}

async function setup(prepare: (host: Host) => void = () => undefined) {
  const copied: string[] = [];
  const api = {
    updateConfig: vi.fn((...args: unknown[]) =>
      Promise.resolve({ ...image, config: args[3], configSha: 'b'.repeat(64) }),
    ),
    repositoryConfig: vi.fn(() =>
      Promise.resolve({ blobSha: 'd'.repeat(40), text: FILE, valid: true }),
    ),
    previewRepositoryConfig: vi.fn((..._args: unknown[]) =>
      Promise.resolve({
        blobSha: 'd'.repeat(40),
        changedText: FILE,
        diff: [{ kind: 'added', text: '  - shop.example.com' }],
        writeMode: 'pull_request',
      }),
    ),
    changeRepositoryConfig: vi.fn(() =>
      Promise.resolve({ via: 'pull_request', number: 12, url: 'https://github.com/x/y/pull/12' }),
    ),
  };
  TestBed.configureTestingModule({
    imports: [Host],
    providers: [
      provideRouter([]),
      { provide: DeliveryApi, useValue: api },
      {
        provide: PRIVATE_CLIPBOARD,
        useValue: (text: string) => {
          copied.push(text);
          return Promise.resolve();
        },
      },
    ],
  });
  TestBed.inject(I18n).use('en');
  const fixture = TestBed.createComponent(Host);
  prepare(fixture.componentInstance);
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  const settle = async () => {
    for (let i = 0; i < 12; i++) {
      await Promise.resolve();
      fixture.detectChanges();
    }
    await fixture.whenStable();
    fixture.detectChanges();
  };
  await settle();
  return {
    api,
    copied,
    root,
    settle,
    host: fixture.componentInstance,
    text: () => root.textContent.replace(/\s+/g, ' ').trim(),
    type: async (value: string) => {
      const field = root.querySelector<HTMLInputElement>('#own-domain');
      if (!field) throw new Error('no field');
      field.value = value;
      field.dispatchEvent(new Event('input'));
      await settle();
    },
    press: async (label: string) => {
      const found = [...root.querySelectorAll('button')].find(
        (one) => (one.getAttribute('aria-label') ?? one.textContent).trim() === label,
      );
      if (!found) throw new Error(`no button ${label}: ${root.textContent}`);
      found.click();
      await settle();
    },
  };
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('a domain of its own, from the page of an application', () => {
  it('shows the record while the name is typed, and saves the domain once reviewed', async () => {
    const page = await setup();
    expect(page.text()).not.toContain('The record to create');
    await page.type('https://Shop.example.com/');
    expect(page.text()).toContain('The record to create where this domain is managed');
    expect(page.text()).toContain('Its test address stops with the deployment');
    await page.press('Copy shop.example.com');
    await page.press('Copy 203.0.113.4');
    expect(page.copied).toEqual(['shop.example.com', '203.0.113.4']);

    await page.press('Add this domain');
    // Nothing is saved before the lines are confirmed, and the record stays in sight.
    expect(page.api.updateConfig).not.toHaveBeenCalled();
    expect(page.root.querySelector('.diff-added')).not.toBeNull();
    expect(page.root.querySelector('#own-domain')).toBeNull();
    expect(page.text()).toContain('The record to create');
    await page.press('Save configuration');
    expect(page.api.updateConfig.mock.calls[0]?.[3]).toEqual({
      ...config,
      domains: ['shop.example.com'],
    });
    // The page has not looked the domain up yet: its record is still there to copy.
    expect(page.text()).toContain('Configuration saved.');
    expect(page.text()).toContain('The record to create');
  });

  it('opens a pull request for an application from a repository, and keeps the record shown', async () => {
    const page = await setup((host) => {
      host.application.set(git);
    });
    await page.type('shop.example.com');
    await page.press('Add this domain');
    expect(page.api.previewRepositoryConfig.mock.calls[0]?.[2]).toMatchObject({
      domains: ['shop.example.com'],
    });
    await page.press('Open a pull request');
    expect(page.text()).toContain('Pull request #12 opened');
    expect(page.text()).toContain('shop.example.com');
  });

  it('still adds the domain when the first read of the repository failed', async () => {
    const page = await setup((host) => {
      host.application.set(git);
    });
    page.api.repositoryConfig.mockRejectedValueOnce(new Error('GitHub is away'));
    await page.type('shop.example.com');
    await page.press('Add this domain');
    expect(page.text()).toContain('The file could not be read from the repository.');
    expect(page.api.previewRepositoryConfig).not.toHaveBeenCalled();
    await page.press('Try again');
    expect(page.api.previewRepositoryConfig.mock.calls[0]?.[2]).toMatchObject({
      domains: ['shop.example.com'],
    });
  });

  it('refuses what is no domain, or one it has, before anything is opened', async () => {
    const page = await setup((host) => {
      host.application.set({ ...image, config: { ...config, domains: ['www.example.com'] } });
    });
    await page.type('*.example.com');
    await page.press('Add this domain');
    expect(page.text()).toContain('Enter a full name such as app.example.com.');
    await page.type('www.example.com');
    await page.press('Add this domain');
    expect(page.text()).toContain('This application already has this domain.');
    expect(page.root.querySelector('.diff-added')).toBeNull();
  });

  it('keeps the record of a domain that does not lead to its server, and looks again', async () => {
    const waiting = { ...test, hostname: 'shop.example.com', automatic: false, status: 'none' };
    const page = await setup((host) => {
      host.domains.set([{ ...waiting, match: 'elsewhere', addresses: [] } as DomainStatus]);
    });
    expect(page.text()).toContain('shop.example.com');
    await page.press('Check the record');
    expect(page.host.checks).toBe(1);
    expect(page.text()).not.toContain('did not go through');
    page.host.unchecked.set(true);
    await page.settle();
    expect(page.text()).toContain('The check did not go through');
    page.host.unchecked.set(false);
    page.host.domains.set([{ ...waiting, status: 'public', match: 'serving' }]);
    await page.settle();
    expect(page.text()).not.toContain('The record to create');
  });

  it('says what is missing when no address is known to point at', async () => {
    const page = await setup((host) => {
      host.nodes.set([
        { id: 'n1', status: 'ready', facts: {}, publicAddresses: [] },
      ] as unknown as FleetNode[]);
    });
    await page.type('shop.example.com');
    expect(page.text()).toContain('has no public address yet');
    page.host.replicas.set(null);
    await page.settle();
    expect(page.text()).toContain('once the servers that run it are read');
    page.host.replicas.set([{ nodeId: 'n1', state: 'exited' } as Replica]);
    await page.settle();
    expect(page.text()).toContain('No server runs it right now');
    page.host.replicas.set([]);
    page.host.nodes.set([]);
    await page.settle();
    expect(page.text()).toContain('Deploy it first');
  });

  it('is for owners and admins, and tells the others', async () => {
    const page = await setup((host) => {
      host.role.set('member');
    });
    expect(page.root.querySelector('#own-domain')).toBeNull();
    expect(page.text()).toContain('Only an owner or an admin of the organization');
    page.host.role.set('admin');
    await page.settle();
    expect(page.root.querySelector('#own-domain')).not.toBeNull();
    page.host.role.set(null);
    await page.settle();
    expect(page.text()).not.toContain('Only an owner');
  });

  it('says why the API refuses the domains of somebody who only deploys', () => {
    expect(new IdentityRequestError(403, 0, { code: 'domains_protected' }).message).toContain(
      'Only an owner or an admin of the organization',
    );
  });
});
