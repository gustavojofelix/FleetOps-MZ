import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { TripRepository } from '../data-access/repositories';
import { Trip } from '../models';

/**
 * Trips by id, for screens that show a trip next to another record (fuel, expenses, documents).
 * Ids asked for during one render are read together in a single request and kept until a trip
 * changes. A trip that is still loading, or that does not exist, reads as `undefined`.
 */
@Injectable({ providedIn: 'root' })
export class TripLookup {
  private readonly repo = inject(TripRepository);
  private readonly cache = signal<ReadonlyMap<string, Trip | null>>(new Map());
  private readonly queued = new Set<string>();
  private readonly requested = new Set<string>();
  private generation = 0;

  constructor() {
    effect(() => {
      this.repo.changes();
      untracked(() => this.reset());
    });
  }

  get(id: string | null | undefined): Trip | undefined {
    if (!id) return undefined;
    const cached = this.cache().get(id);
    if (cached === undefined) this.request(id);
    return cached ?? undefined;
  }

  /** References of the given trips, read now: for exports, which cannot wait for a later render. */
  async references(ids: readonly (string | null | undefined)[]): Promise<Map<string, string>> {
    const wanted = [...new Set(ids.filter((id): id is string => !!id))];
    const trips = wanted.length ? await this.repo.getByIds(wanted) : [];
    return new Map(trips.map((trip) => [trip.id, trip.reference]));
  }

  private request(id: string): void {
    if (this.requested.has(id)) return;
    this.requested.add(id);
    if (this.queued.size === 0) queueMicrotask(() => void this.flush());
    this.queued.add(id);
  }

  private async flush(): Promise<void> {
    const ids = [...this.queued];
    this.queued.clear();
    const generation = this.generation;
    let trips: Trip[] = [];
    try {
      trips = await this.repo.getByIds(ids);
    } catch {
      // Leave the ids unanswered so a later read asks again.
      for (const id of ids) this.requested.delete(id);
      return;
    }
    if (generation !== this.generation) return;
    const found = new Map(trips.map((trip) => [trip.id, trip]));
    this.cache.update((cache) => {
      const next = new Map(cache);
      for (const id of ids) next.set(id, found.get(id) ?? null);
      return next;
    });
  }

  private reset(): void {
    this.generation++;
    this.queued.clear();
    this.requested.clear();
    this.cache.set(new Map());
  }
}
