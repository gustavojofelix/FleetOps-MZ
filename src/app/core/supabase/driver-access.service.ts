import { Injectable, inject } from '@angular/core';
import { DriverRepository } from '../data-access/repositories';
import { SUPABASE } from './supabase-client';
import { SupabaseCollection } from './supabase-collection';

export type DriverAccessAction = 'grant' | 'reset' | 'revoke';

/** What the manager hands to the driver. The PIN is returned once and never stored here. */
export interface DriverCredentials {
  loginPhone: string;
  pin: string;
}

/** Error codes of the `driver-access` edge function that have their own message. */
export const DRIVER_ACCESS_ERRORS = ['phone_invalid', 'phone_in_use', 'driver_inactive', 'forbidden'] as const;

export class DriverAccessError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

/**
 * The login a driver uses in the FleetOps Driver mobile app (phone number + PIN). It is created,
 * reset and removed by the edge function `driver-access`; the database decides who may ask.
 */
@Injectable({ providedIn: 'root' })
export class DriverAccessService {
  private readonly client = inject(SUPABASE);
  private readonly drivers = inject(DriverRepository);

  grant(driverId: string): Promise<DriverCredentials> {
    return this.call<DriverCredentials>('grant', driverId);
  }

  /** A new PIN; also moves the login to the driver's current phone number. */
  reset(driverId: string): Promise<DriverCredentials> {
    return this.call<DriverCredentials>('reset', driverId);
  }

  async revoke(driverId: string): Promise<void> {
    await this.call('revoke', driverId);
  }

  private async call<T>(action: DriverAccessAction, driverId: string): Promise<T> {
    const { data, error } = await this.client.functions.invoke('driver-access', { body: { action, driverId } });
    if (error) throw new DriverAccessError(await errorCode(error));
    // The function changed the driver's row: lists and the directory read it again.
    if (this.drivers instanceof SupabaseCollection) this.drivers.markChanged();
    return data as T;
  }
}

/** The function answers errors as `{ error: code }`; anything else is "unexpected". */
async function errorCode(error: unknown): Promise<string> {
  try {
    const body = await (error as { context?: Response }).context?.json();
    if (typeof body?.error === 'string') return body.error;
  } catch {
    // Not a JSON answer (network failure, function not deployed).
  }
  return 'unexpected';
}
