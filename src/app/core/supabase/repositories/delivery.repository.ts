import { Injectable, inject } from '@angular/core';
import { DeliveryRepository } from '../../data-access/repositories';
import { Delivery, DeliveryFailureReason, DeliveryOutcome } from '../../models';
import { CurrentOrganization } from '../current-organization.service';
import { SUPABASE, toError } from '../supabase-client';

type Row = Record<string, unknown>;

export function deliveryFromRow(row: Row): Delivery {
  return {
    id: row['id'] as string,
    tripId: row['trip_id'] as string,
    driverId: (row['driver_id'] as string | null) ?? null,
    outcome: row['outcome'] as DeliveryOutcome,
    failureReason: (row['failure_reason'] as DeliveryFailureReason | null) ?? null,
    receiverName: (row['receiver_name'] as string) ?? '',
    receiverRole: (row['receiver_role'] as string) ?? '',
    notes: (row['notes'] as string) ?? '',
    location: (row['location'] as string) ?? '',
    deliveredAt: row['delivered_at'] as string,
    signatureFileName: (row['signature_file_name'] as string | null) ?? null,
    photoFileNames: (row['photo_file_names'] as string[] | null) ?? [],
    receivedFiles: (row['received_files'] as string[] | null) ?? [],
  };
}

/** Migration `driver_deliveries`: written by the Driver app, read-only for the company. */
@Injectable()
export class SupabaseDeliveryRepository implements DeliveryRepository {
  private readonly client = inject(SUPABASE);
  private readonly organization = inject(CurrentOrganization);

  async listForTrip(tripId: string): Promise<Delivery[]> {
    const { data, error } = await this.client
      .from('deliveries')
      .select('*')
      .eq('organization_id', this.organization.organizationId())
      .eq('trip_id', tripId)
      .order('delivered_at', { ascending: false });
    if (error) throw toError(error);
    return ((data ?? []) as Row[]).map(deliveryFromRow);
  }
}
