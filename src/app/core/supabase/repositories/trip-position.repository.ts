import { Injectable, inject } from '@angular/core';
import { TripPositionRepository } from '../../data-access/repositories';
import { TripPosition } from '../../models';
import { CurrentOrganization } from '../current-organization.service';
import { SUPABASE, toError } from '../supabase-client';
import { toCamel } from '../supabase-collection';

/** At one position every five minutes: more than three days without a pause. */
const MAX_POSITIONS = 1000;

/** Migration `driver_positions`: written by the Driver app, read-only for the company. */
@Injectable()
export class SupabaseTripPositionRepository implements TripPositionRepository {
  private readonly client = inject(SUPABASE);
  private readonly organization = inject(CurrentOrganization);

  async listForTrip(tripId: string): Promise<TripPosition[]> {
    const { data, error } = await this.client
      .from('trip_positions')
      .select('*')
      .eq('organization_id', this.organization.organizationId())
      .eq('trip_id', tripId)
      .order('recorded_at', { ascending: false })
      .limit(MAX_POSITIONS);
    if (error) throw toError(error);
    return fromRows(data).reverse();
  }

  async latest(tripIds: readonly string[]): Promise<TripPosition[]> {
    if (!tripIds.length) return [];
    const { data, error } = await this.client
      .from('trip_last_positions')
      .select('*')
      .eq('organization_id', this.organization.organizationId())
      .in('trip_id', [...tripIds]);
    if (error) throw toError(error);
    return fromRows(data);
  }
}

function fromRows(data: unknown[] | null): TripPosition[] {
  return ((data ?? []) as Record<string, unknown>[]).map(
    (row) => Object.fromEntries(Object.entries(row).map(([name, field]) => [toCamel(name), field])) as unknown as TripPosition,
  );
}
