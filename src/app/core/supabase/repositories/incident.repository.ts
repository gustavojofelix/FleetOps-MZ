import { Injectable, inject } from '@angular/core';
import { IncidentQuery, IncidentRepository, InspectionRepository } from '../../data-access/repositories';
import { SortSpec } from '../../data-access/query.model';
import { Incident, IncidentStatus, Inspection } from '../../models';
import { CurrentOrganization } from '../current-organization.service';
import { SUPABASE, toError } from '../supabase-client';
import { FilterBuilder, SupabaseCollection, eqIf, toCamel } from '../supabase-collection';

/** Migration `driver_inspections_incidents`: written by the Driver app; only status and response are updatable. */
@Injectable()
export class SupabaseIncidentRepository extends SupabaseCollection<Incident, IncidentQuery> implements IncidentRepository {
  protected readonly table = 'incidents';
  protected readonly searchColumns = ['reference', 'description', 'location'];
  protected readonly defaultSort: SortSpec = { field: 'occurredAt', direction: 'desc' };

  protected applyFilters(request: FilterBuilder, query: IncidentQuery): FilterBuilder {
    let filtered = request.eq('organization_id', this.organization.organizationId());
    for (const field of ['status', 'severity', 'type'] as const) filtered = eqIf(filtered, field, query[field]);
    return eqIf(filtered, 'trip_id', query.tripId);
  }

  respond(id: string, status: IncidentStatus, response: string): Promise<Incident> {
    return this.update(id, { status, response });
  }
}

/** Same migration: read-only for the company. */
@Injectable()
export class SupabaseInspectionRepository implements InspectionRepository {
  private readonly client = inject(SUPABASE);
  private readonly organization = inject(CurrentOrganization);

  listForTrip(tripId: string): Promise<Inspection[]> {
    return this.select('trip_id', tripId);
  }

  async getById(id: string): Promise<Inspection | undefined> {
    return (await this.select('id', id))[0];
  }

  private async select(column: 'id' | 'trip_id', value: string): Promise<Inspection[]> {
    const { data, error } = await this.client
      .from('inspections')
      .select('*')
      .eq('organization_id', this.organization.organizationId())
      .eq(column, value)
      .order('submitted_at', { ascending: false });
    if (error) throw toError(error);
    return ((data ?? []) as Record<string, unknown>[]).map(
      (row) => Object.fromEntries(Object.entries(row).map(([name, field]) => [toCamel(name), field])) as unknown as Inspection,
    );
  }
}
