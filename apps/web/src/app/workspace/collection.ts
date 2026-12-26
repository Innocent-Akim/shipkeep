import { signal } from '@angular/core';

import { IdentityRequestError } from '../identity/identity-api';

/** A list loaded from the API, with a bounded, server-detail-free error message. */
export class Collection<T> {
  private readonly values = signal<readonly T[]>([]);
  private readonly status = signal<'loading' | 'ready' | 'failed'>('loading');
  private readonly failure = signal<string | null>(null);
  private readonly read = signal(false);
  private revision = 0;
  readonly items = this.values.asReadonly();
  readonly state = this.status.asReadonly();
  readonly problem = this.failure.asReadonly();
  /** The items were read at least once since the start or the last `reset`: empty says none. */
  readonly known = this.read.asReadonly();

  constructor(private readonly load: () => Promise<readonly T[]>) {}

  /** What was read was for something else: it goes at once, and so does an answer on its way. */
  reset(): void {
    this.revision++;
    this.values.set([]);
    this.read.set(false);
    this.status.set('loading');
    this.failure.set(null);
  }

  /**
   * True when this refresh's list was loaded and applied: not failed, not superseded. A quiet
   * refresh of a loaded list (a page following its items) keeps them shown meanwhile, and keeps
   * them on a failure too: the next one may succeed.
   */
  async refresh(quiet = false): Promise<boolean> {
    const revision = ++this.revision;
    const keep = quiet && this.status() === 'ready';
    if (!keep) this.status.set('loading');
    try {
      const items = await this.load();
      if (revision !== this.revision) return false;
      this.values.set(items);
      this.read.set(true);
      this.status.set('ready');
      this.failure.set(null);
      return true;
    } catch (error: unknown) {
      if (revision !== this.revision || keep) return false;
      this.status.set('failed');
      this.failure.set(
        error instanceof IdentityRequestError ? error.message : 'This list could not be loaded.',
      );
      return false;
    }
  }
}
