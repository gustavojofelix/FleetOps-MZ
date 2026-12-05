import { Injectable, inject, signal } from '@angular/core';
import { ExchangeRateRepository } from '../../data-access/repositories';
import { CurrencyCode, ExchangeRateEntry, ExchangeRateInput } from '../../models';
import { CurrentOrganization } from '../current-organization.service';
import { SUPABASE, toError } from '../supabase-client';

const COLUMNS = 'id, organization_id, currency, effective_date, rate_to_mzn';

interface RateRow {
  id: string;
  organization_id: string | null;
  currency: CurrencyCode;
  effective_date: string;
  rate_to_mzn: number | string;
}

const fromRow = (row: RateRow): ExchangeRateEntry => ({
  id: row.id,
  organizationId: row.organization_id,
  currency: row.currency,
  effectiveDate: row.effective_date,
  rateToMzn: Number(row.rate_to_mzn),
});

/** `exchange_rates`: RLS returns the platform rates plus the rates of the user's company. */
@Injectable()
export class SupabaseExchangeRateRepository implements ExchangeRateRepository {
  private readonly client = inject(SUPABASE);
  private readonly organization = inject(CurrentOrganization);
  private readonly version = signal(0);

  readonly changes = this.version.asReadonly();

  async all(): Promise<ExchangeRateEntry[]> {
    const { data, error } = await this.client
      .from('exchange_rates')
      .select(COLUMNS)
      .order('effective_date', { ascending: false })
      .order('currency');
    if (error) throw toError(error);
    return (data as RateRow[]).map(fromRow);
  }

  async save(input: ExchangeRateInput): Promise<ExchangeRateEntry> {
    const { data, error } = await this.client
      .from('exchange_rates')
      .upsert(
        {
          organization_id: this.organization.organizationId(),
          currency: input.currency,
          effective_date: input.effectiveDate,
          rate_to_mzn: input.rateToMzn,
          source: 'manual',
        },
        { onConflict: 'organization_id,currency,effective_date' },
      )
      .select(COLUMNS)
      .single();
    if (error) throw toError(error);
    this.version.update((v) => v + 1);
    return fromRow(data as RateRow);
  }

  async delete(id: string): Promise<void> {
    const { error } = await this.client.from('exchange_rates').delete().eq('id', id);
    if (error) throw toError(error);
    this.version.update((v) => v + 1);
  }
}
