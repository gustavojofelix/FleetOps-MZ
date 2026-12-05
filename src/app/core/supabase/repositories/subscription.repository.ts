import { Injectable, inject } from '@angular/core';
import { SubscriptionRepository } from '../../data-access/repositories';
import { CurrencyCode, Money, SubscriptionPaymentMethod, Plan, SubscriptionOverview, SubscriptionPayment, SubscriptionStatus } from '../../models';
import { CurrentOrganization } from '../current-organization.service';
import { SUPABASE, toError } from '../supabase-client';

type Row = Record<string, unknown>;

function money(amount: unknown, currency: unknown): Money | null {
  return amount === null || amount === undefined ? null : { amount: Number(amount), currency: (currency as CurrencyCode) ?? 'MZN' };
}

export function planFromRow(row: Row): Plan {
  return {
    code: row['code'] as string,
    name: row['name'] as string,
    vehicleLimit: (row['vehicle_limit'] as number | null) ?? null,
    monthlyPrice: money(row['monthly_price_amount'], row['monthly_price_currency']),
    sortOrder: Number(row['sort_order'] ?? 0),
    active: row['active'] !== false,
  };
}

export function paymentFromRow(row: Row): SubscriptionPayment {
  return {
    id: row['id'] as string,
    organizationId: row['organization_id'] as string,
    amount: { amount: Number(row['amount']), currency: row['currency'] as CurrencyCode },
    paidOn: row['paid_on'] as string,
    method: row['method'] as SubscriptionPaymentMethod,
    reference: (row['reference'] as string) ?? '',
    periodFrom: (row['period_from'] as string | null) ?? null,
    periodTo: (row['period_to'] as string | null) ?? null,
    notes: (row['notes'] as string) ?? '',
    recordedAt: row['recorded_at'] as string,
  };
}

/** Migration `plans_and_subscriptions`: read-only for companies. */
@Injectable()
export class SupabaseSubscriptionRepository implements SubscriptionRepository {
  private readonly client = inject(SUPABASE);
  private readonly organization = inject(CurrentOrganization);

  async overview(): Promise<SubscriptionOverview> {
    const { data, error } = await this.client.rpc('subscription_overview', { p_org: this.organization.organizationId() });
    if (error) throw toError(error);
    const row = (data ?? {}) as Row;
    return {
      status: (row['status'] as SubscriptionStatus) ?? 'active',
      writable: row['writable'] !== false,
      planCode: (row['planCode'] as string | null) ?? null,
      planName: (row['planName'] as string | null) ?? null,
      vehicleLimit: (row['vehicleLimit'] as number | null) ?? null,
      vehiclesUsed: Number(row['vehiclesUsed'] ?? 0),
      monthlyPrice: money(row['monthlyPriceAmount'], row['monthlyPriceCurrency']),
      trialEndsOn: (row['trialEndsOn'] as string | null) ?? null,
      currentPeriodEnd: (row['currentPeriodEnd'] as string | null) ?? null,
      today: row['today'] as string,
    };
  }

  async plans(): Promise<Plan[]> {
    const { data, error } = await this.client.from('plans').select('*').order('sort_order').order('code');
    if (error) throw toError(error);
    return ((data ?? []) as Row[]).map(planFromRow);
  }

  async payments(): Promise<SubscriptionPayment[]> {
    const { data, error } = await this.client
      .from('subscription_payments')
      .select('*')
      .eq('organization_id', this.organization.organizationId())
      .order('paid_on', { ascending: false })
      .order('recorded_at', { ascending: false });
    if (error) throw toError(error);
    return ((data ?? []) as Row[]).map(paymentFromRow);
  }
}
