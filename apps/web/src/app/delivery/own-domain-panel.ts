import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { type ShipkeepConfig } from '@shipkeep/config-schema';

import { type OrganizationRole } from '../access/access-api';
import { type DnsRecord } from '../fleet/application-domain';
import { DnsRecords } from '../fleet/dns-records';
import { type FleetNode } from '../fleet/fleet-api';
import { Icon } from '../shell/icon';
import { T } from '../ui/i18n';

import { sectionFields } from './config-form';
import { ConfigFormsStore } from './config-forms-store';
import {
  type Application,
  type DomainStatus,
  type EnvironmentRef,
  type Replica,
} from './delivery-api';
import { hasTestAddress, readHostname, recordsFor, toPoint, whereToPoint } from './own-domain';

/**
 * A domain of the user's own for the application: its name, the records to create for it, and the
 * change to shipkeep.yml, which the forms around this review and save like any other. Owners and
 * admins only, as the API has it; the records stay shown until each domain leads to its server.
 */
@Component({
  selector: 'sk-own-domain',
  imports: [DnsRecords, Icon, RouterLink, T],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (manages()) {
      <section aria-labelledby="own-domain-title" class="card flex flex-col gap-4 p-5">
        <div>
          <h2 id="own-domain-title" class="text-[15px] font-medium">
            {{ 'Use your own domain' | t }}
          </h2>
          <p id="own-domain-help" class="mt-1.5 text-[13px] leading-[1.55] text-fg3">
            {{
              'Create its DNS record, add it here, then deploy. HTTPS follows by itself once the record leads to the server.'
                | t
            }}
          </p>
        </div>
        @if (offered()) {
          <form class="flex flex-col gap-1.5" novalidate (submit)="$event.preventDefault(); add()">
            <label for="own-domain" class="text-[12px] text-fg3">{{ 'Your domain' | t }}</label>
            <div class="flex flex-wrap gap-2.5">
              <input
                #field
                id="own-domain"
                class="input min-w-[200px] flex-1 font-mono text-[13px]"
                placeholder="app.example.com"
                [value]="typed()"
                [readOnly]="forms.busy()"
                [attr.aria-invalid]="message() ? 'true' : null"
                aria-describedby="own-domain-help own-domain-error"
                autocomplete="off"
                autocapitalize="none"
                spellcheck="false"
                maxlength="300"
                (input)="type(field.value)"
              />
              <button class="btn btn-primary" type="submit" [disabled]="forms.busy()">
                {{ 'Add this domain' | t }}
              </button>
            </div>
            <p id="own-domain-error" class="field-error" role="alert">
              @if (message(); as m) {
                {{ m | t }}
              }
            </p>
          </form>
        }

        @if (shown().length) {
          @if (!point().missing) {
            @for (hostname of shown(); track hostname) {
              <sk-dns-records [records]="records(hostname)" />
            }
            <p class="text-[12px] leading-[1.55] text-mute2">
              {{
                'Some providers want only the part before your domain as the name, or @ for the domain itself. Remove any other A or AAAA record of the same name.'
                  | t
              }}
            </p>
          } @else if (point().missing === 'unread') {
            <p class="note m-0" role="status">
              {{ 'The record shows here once the servers that run it are read.' | t }}
            </p>
          } @else {
            <div class="note note-warn flex-wrap items-center" role="status">
              <sk-icon name="alert-triangle" class="text-amber" />
              <span class="min-w-[200px] flex-1">{{
                (point().missing === 'address'
                  ? 'The server that runs it has no public address yet, and the record needs one.'
                  : point().missing === 'running'
                    ? 'No server runs it right now: the record shows once one does.'
                    : 'Deploy it first: the record is the address of the server that runs it.'
                ) | t
              }}</span>
              @if (point().missing === 'address') {
                <a
                  class="btn btn-xs"
                  [routerLink]="['/orgs', environment().organizationId, 'servers']"
                  >{{ 'Servers' | t }}</a
                >
              }
            </div>
          }
        }
        @if (testAddress() && shown().length) {
          <p class="note note-warn m-0" role="status">
            {{
              'Its test address stops with the deployment that adds your domain: create the record first.'
                | t
            }}
          </p>
        }
        @if (unchecked()) {
          <p class="alert m-0" role="alert">
            {{ 'The check did not go through: what is shown is the last answer. Try again.' | t }}
          </p>
        }
        @if (waiting().length) {
          <div class="flex flex-wrap items-center gap-2.5">
            <button
              class="btn btn-sm"
              type="button"
              [disabled]="checking()"
              (click)="recheck.emit()"
            >
              {{ (checking() ? 'Checking…' : 'Check the record') | t }}
            </button>
            <span class="min-w-[200px] flex-1 text-[12px] text-mute2">{{
              'A new record can take a few minutes to be seen.' | t
            }}</span>
          </div>
        }
      </section>
    } @else if (role()) {
      <p class="note m-0">
        {{
          'Only an owner or an admin of the organization can change the domains of an application.'
            | t
        }}
      </p>
    }
  `,
})
export class OwnDomainPanel {
  /** The draft of the forms that this panel is shown in: both write the same file. */
  protected readonly forms = inject(ConfigFormsStore);
  readonly environment = input.required<EnvironmentRef>();
  readonly application = input.required<Application>();
  readonly domains = input.required<readonly DomainStatus[]>();
  /** Null until they were read for this application. */
  readonly replicas = input.required<readonly Replica[] | null>();
  readonly nodes = input.required<readonly FleetNode[] | null>();
  readonly role = input.required<OrganizationRole | null>();
  readonly checking = input(false);
  /** The last check asked for failed. */
  readonly unchecked = input(false);
  readonly recheck = output();

  protected readonly manages = computed(() => ['owner', 'admin'].includes(this.role() ?? ''));
  private readonly id = computed(() => this.application().id);
  private readonly config = computed(() => this.application().config as unknown as ShipkeepConfig);
  protected readonly typed = linkedSignal<string, string>({
    source: this.id,
    computation: () => '',
  });
  protected readonly message = signal<string | null>(null);
  /** The domain handed to the forms, until the application has it. */
  private readonly added = linkedSignal<string, string | null>({
    source: this.id,
    computation: () => null,
  });
  /** The forms take over while they are open; a file not merged yet has none to start from. */
  protected readonly offered = computed(
    () =>
      !this.forms.editing() &&
      !this.application().repository?.pendingFile &&
      sectionFields('domains', this.config()).length > 0,
  );
  protected readonly point = computed(() => whereToPoint(this.nodes(), this.replicas()));
  protected readonly testAddress = computed(() => hasTestAddress(this.domains()));
  protected readonly waiting = computed(() => toPoint(this.domains()));
  /** The domain being typed or added first, then those that do not lead to their server yet. */
  protected readonly shown = computed((): readonly string[] => {
    const listed = new Set(this.domains().map(({ hostname }) => hostname));
    const added = this.added();
    // Kept while it is reviewed, then until the page looked it up: its record is still to create.
    const saved = !!added && !!this.config().domains?.includes(added);
    const next = this.forms.editing() || this.forms.written() || saved ? added : null;
    const typed = this.offered() ? readHostname(this.typed()) : null;
    const fresh = [typed, next].filter((name) => name !== null && !listed.has(name)) as string[];
    return [...new Set([...fresh, ...this.waiting().map(({ hostname }) => hostname)])];
  });

  protected records(hostname: string): readonly DnsRecord[] {
    return recordsFor(hostname, this.point().addresses);
  }

  protected type(value: string): void {
    this.typed.set(value);
    this.message.set(null);
  }

  /** Opens the forms with the domain in them, reviewed: what is left is to save it. */
  protected async add(): Promise<void> {
    const hostname = readHostname(this.typed());
    if (!hostname) {
      this.message.set('Enter a full name such as app.example.com.');
      return;
    }
    if (this.config().domains?.includes(hostname)) {
      this.message.set('This application already has this domain.');
      return;
    }
    this.added.set(hostname);
    this.typed.set('');
    await this.forms.addDomain(this.environment(), this.application(), hostname);
  }
}
