import { Injectable, inject } from '@angular/core';
import { environment } from '../../../../environments/environment';
import { PagedResult } from '../../data-access/query.model';
import { PlatformRepository } from '../../data-access/repositories';
import {
  ApplicationStatus,
  ClientError,
  ClientErrorReport,
  CompanyApplication,
  PaymentInput,
  Plan,
  PlatformOrganization,
  SubscriptionInput,
  SubscriptionPayment,
  SubscriptionStatus,
} from '../../models';
import { CurrentOrganization } from '../current-organization.service';
import { SupabaseAuthService } from '../supabase-auth.service';
import { SUPABASE, toError } from '../supabase-client';
import { paymentFromRow } from './subscription.repository';

type Row = Record<string, unknown>;

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

function errorFromRow(row: Row): ClientError {
  return {
    id: String(row['id']),
    occurredAt: row['occurred_at'] as string,
    message: text(row['message']),
    stack: text(row['stack']),
    context: text(row['context']),
    url: text(row['url']),
    appVersion: text(row['app_version']),
    userAgent: text(row['user_agent']),
    organizationName: text(row['organization_name']),
    userEmail: text(row['user_email']),
  };
}

function applicationFromRow(row: Row | null | undefined): CompanyApplication | null {
  if (!row) return null;
  return {
    phone: text(row['contact_phone']),
    truckCount: Number(row['truck_count']),
    officeUsers: row['office_users'] as CompanyApplication['officeUsers'],
    currentTools: row['current_tools'] as CompanyApplication['currentTools'],
    previousSystem: text(row['previous_system']),
    switchReasons: row['switch_reasons'] as CompanyApplication['switchReasons'],
    notes: text(row['notes']),
    offer: row['offer'] as CompanyApplication['offer'],
    paymentMethod: (row['payment_method'] as CompanyApplication['paymentMethod']) ?? null,
    status: row['application_status'] as ApplicationStatus,
    createdAt: row['created_at'] as string,
  };
}

function organizationFromRow(row: Row): PlatformOrganization {
  return {
    id: row['id'] as string,
    displayName: text(row['display_name']),
    createdAt: row['created_at'] as string,
    ownerName: text(row['owner_name']),
    ownerEmail: text(row['owner_email']),
    members: Number(row['members'] ?? 0),
    vehiclesUsed: Number(row['vehicles_used'] ?? 0),
    status: row['status'] as SubscriptionStatus,
    storedStatus: (row['stored_status'] as SubscriptionStatus | null) ?? null,
    planCode: (row['plan_code'] as string | null) ?? null,
    planName: (row['plan_name'] as string | null) ?? null,
    vehicleLimit: (row['vehicle_limit'] as number | null) ?? null,
    trialEndsOn: (row['trial_ends_on'] as string | null) ?? null,
    currentPeriodEnd: (row['current_period_end'] as string | null) ?? null,
    notes: text(row['notes']),
    lastPaymentOn: (row['last_payment_on'] as string | null) ?? null,
    application: applicationFromRow(row['registration'] as Row | null),
  };
}

/** Platform functions (migration `platform_and_client_errors`); the database checks who calls. */
@Injectable()
export class SupabasePlatformRepository implements PlatformRepository {
  private readonly client = inject(SUPABASE);
  private readonly auth = inject(SupabaseAuthService);
  private readonly organization = inject(CurrentOrganization);

  async isAdmin(): Promise<boolean> {
    const { data, error } = await this.client.rpc('is_platform_admin');
    if (error) throw toError(error);
    return data === true;
  }

  async logClientError(report: ClientErrorReport): Promise<void> {
    if (!this.auth.session()) return;
    const { error } = await this.client.rpc('log_client_error', {
      p_message: report.message,
      p_stack: report.stack,
      p_context: report.context,
      p_url: report.url,
      p_app_version: environment.appVersion,
      p_user_agent: navigator.userAgent,
      p_organization: this.organization.membership()?.organizationId ?? null,
    });
    if (error) throw toError(error);
  }

  async clientErrors(page: number, pageSize: number): Promise<PagedResult<ClientError>> {
    const { data, error } = await this.client.rpc('platform_client_errors', { p_limit: pageSize, p_offset: (page - 1) * pageSize });
    if (error) throw toError(error);
    const result = (data ?? {}) as { total?: number; items?: Row[] };
    return { items: (result.items ?? []).map(errorFromRow), total: result.total ?? 0, page, pageSize };
  }

  async clearClientErrors(olderThanDays: number): Promise<number> {
    const { data, error } = await this.client.rpc('platform_clear_client_errors', { p_older_than_days: olderThanDays });
    if (error) throw toError(error);
    return Number(data ?? 0);
  }

  async organizations(): Promise<PlatformOrganization[]> {
    const { data, error } = await this.client.rpc('platform_organizations');
    if (error) throw toError(error);
    return ((data ?? []) as Row[]).map(organizationFromRow);
  }

  async setSubscription(input: SubscriptionInput): Promise<void> {
    const { error } = await this.client.rpc('platform_set_subscription', {
      p_org: input.organizationId,
      p_status: input.status,
      p_plan: input.planCode,
      p_trial_ends_on: input.trialEndsOn,
      p_current_period_end: input.currentPeriodEnd,
      p_notes: input.notes,
    });
    if (error) throw toError(error);
  }

  async setApplication(organizationId: string, status: ApplicationStatus): Promise<void> {
    const { error } = await this.client.rpc('platform_set_application', { p_org: organizationId, p_status: status });
    if (error) throw toError(error);
  }

  async recordPayment(input: PaymentInput): Promise<void> {
    const { error } = await this.client.rpc('platform_record_payment', {
      p_org: input.organizationId,
      p_amount: input.amount.amount,
      p_currency: input.amount.currency,
      p_paid_on: input.paidOn,
      p_method: input.method,
      p_reference: input.reference,
      p_period_from: input.periodFrom,
      p_period_to: input.periodTo,
      p_notes: input.notes,
    });
    if (error) throw toError(error);
  }

  async payments(organizationId: string): Promise<SubscriptionPayment[]> {
    const { data, error } = await this.client.rpc('platform_payments', { p_org: organizationId });
    if (error) throw toError(error);
    return ((data ?? []) as Row[]).map(paymentFromRow);
  }

  async savePlan(plan: Plan): Promise<void> {
    const { error } = await this.client.rpc('platform_save_plan', {
      p_code: plan.code,
      p_name: plan.name,
      p_vehicle_limit: plan.vehicleLimit,
      p_monthly_price_amount: plan.monthlyPrice?.amount ?? null,
      p_monthly_price_currency: plan.monthlyPrice?.currency ?? 'MZN',
      p_active: plan.active,
      p_sort_order: plan.sortOrder,
    });
    if (error) throw toError(error);
  }
}
