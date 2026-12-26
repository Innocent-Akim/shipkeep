import { ChangeDetectionStrategy, Component, inject, input, linkedSignal } from '@angular/core';

import { PRIVATE_CLIPBOARD } from '../identity/private-clipboard';
import { Icon } from '../shell/icon';
import { T } from '../ui/i18n';

import { type DnsRecord } from './application-domain';

/** The records to create where a domain is managed, each name and value with its copy button. */
@Component({
  selector: 'sk-dns-records',
  imports: [Icon, T],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div>
      <div class="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 class="text-[12.5px] font-medium">
          {{ 'The record to create where this domain is managed' | t }}
        </h3>
        <p class="text-[12px] text-mute2" role="status">{{ copied() ?? '' | t }}</p>
      </div>
      <ul class="m-0 mt-2 flex list-none flex-col gap-2 p-0">
        @for (record of records(); track record.value) {
          <li
            class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 rounded-[10px] border border-line bg-black px-3.5 py-3 text-[12.5px] sm:grid-cols-[auto_minmax(0,1.4fr)_minmax(0,1fr)]"
          >
            <div>
              <div class="text-[11px] text-mute2">{{ 'Type' | t }}</div>
              <div class="mt-0.5 flex min-h-[27px] items-center font-mono">
                {{ record.type }}
              </div>
            </div>
            <div>
              <div class="text-[11px] text-mute2">{{ 'Name' | t }}</div>
              <div class="mt-0.5 flex items-center gap-1.5">
                <span class="min-w-0 font-mono break-all">{{ record.name }}</span>
                <button
                  type="button"
                  class="btn btn-xs shrink-0"
                  [attr.aria-label]="'Copy {value}' | t: { value: record.name }"
                  (click)="copy(record.name)"
                >
                  <sk-icon name="copy" />
                </button>
              </div>
            </div>
            <div class="max-sm:col-start-2">
              <div class="text-[11px] text-mute2">{{ 'Value' | t }}</div>
              <div class="mt-0.5 flex items-center gap-1.5">
                <span class="min-w-0 font-mono break-all">{{ record.value }}</span>
                <button
                  type="button"
                  class="btn btn-xs shrink-0"
                  [attr.aria-label]="'Copy {value}' | t: { value: record.value }"
                  (click)="copy(record.value)"
                >
                  <sk-icon name="copy" />
                </button>
              </div>
            </div>
          </li>
        }
      </ul>
    </div>
  `,
})
export class DnsRecords {
  private readonly clipboard = inject(PRIVATE_CLIPBOARD);
  readonly records = input.required<readonly DnsRecord[]>();
  /** What the last copy did, until the records change. */
  protected readonly copied = linkedSignal<readonly DnsRecord[], string | null>({
    source: this.records,
    computation: () => null,
  });

  protected async copy(value: string): Promise<void> {
    try {
      await this.clipboard(value);
      this.copied.set('Copied.');
    } catch {
      this.copied.set('Could not copy. Select the text and copy it manually.');
    }
  }
}
