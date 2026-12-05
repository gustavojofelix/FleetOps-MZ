import { Injectable, inject } from '@angular/core';
import { environment } from '../../../../environments/environment';
import { PagedResult } from '../../data-access/query.model';
import { PlatformRepository } from '../../data-access/repositories';
import { ClientError, ClientErrorReport } from '../../models';
import { CurrentOrganization } from '../current-organization.service';
import { SupabaseAuthService } from '../supabase-auth.service';
import { SUPABASE, toError } from '../supabase-client';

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
}
