import { Injectable, inject } from '@angular/core';
import { ExchangeRateRepository } from '../data-access/repositories';
import { rateTimelines, setRateTimelines } from '../formatting/currency';
import { ExchangeRateEntry } from '../models';

/** Loads the stored exchange rates into the conversion functions (core/formatting/currency.ts). */
@Injectable({ providedIn: 'root' })
export class ExchangeRatesLoader {
  private readonly repository = inject(ExchangeRateRepository);
  private loaded: Promise<void> | null = null;

  /** Loads the rates once per session. */
  load(): Promise<void> {
    this.loaded ??= this.repository
      .all()
      .then((entries) => this.apply(entries))
      .catch((error) => {
        this.loaded = null;
        throw error;
      });
    return this.loaded;
  }

  /** Makes every conversion use these rates (after the company adds or deletes one). */
  apply(entries: readonly ExchangeRateEntry[]): void {
    setRateTimelines(rateTimelines(entries));
  }
}
