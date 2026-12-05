import { Injectable, inject } from '@angular/core';
import { PagedResult } from '../../data-access/query.model';
import { AuditQuery, AuditRepository } from '../../data-access/repositories';
import { AuditAction, AuditEntry, AuditFieldChange, AuditTable } from '../../models';
import { CurrentOrganization } from '../current-organization.service';
import { SUPABASE, toError } from '../supabase-client';
import { eqIf, timestampRange } from '../supabase-collection';

type Row = Record<string, unknown>;

function fromRow(row: Row): AuditEntry {
  const action = row['action'] as AuditAction;
  const changes = (row['changes'] ?? {}) as Record<string, { old: unknown; new: unknown }>;
  return {
    id: String(row['id']),
    table: row['table_name'] as AuditTable,
    recordId: (row['record_id'] as string | null) ?? null,
    recordLabel: (row['record_label'] as string) ?? '',
    action,
    changedAt: row['changed_at'] as string,
    memberId: (row['changed_by_member'] as string | null) ?? null,
    memberName: (row['changed_by_name'] as string) ?? '',
    changes:
      action === 'update'
        ? Object.entries(changes).map(([field, change]): AuditFieldChange => ({ field, old: change?.old ?? null, new: change?.new ?? null }))
        : [],
  };
}

/** `audit_log`: read-only; RLS shows it to the owner and the admins of the company. */
@Injectable()
export class SupabaseAuditRepository implements AuditRepository {
  private readonly client = inject(SUPABASE);
  private readonly organization = inject(CurrentOrganization);

  async list(query: AuditQuery): Promise<PagedResult<AuditEntry>> {
    const from = (query.page - 1) * query.pageSize;
    let request = this.client.from('audit_log').select('*', { count: 'exact' }).eq('organization_id', this.organization.organizationId());
    request = eqIf(eqIf(eqIf(request, 'table_name', query.table), 'action', query.action), 'changed_by_member', query.memberId);
    const { data, error, count } = await timestampRange(request, 'changed_at', query.from, query.to)
      .order('changed_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, from + query.pageSize - 1);
    if (error) throw toError(error);
    const items = ((data ?? []) as Row[]).map(fromRow);
    return { items, total: count ?? items.length, page: query.page, pageSize: query.pageSize };
  }
}
