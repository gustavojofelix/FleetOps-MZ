import { InjectionToken } from '@angular/core';
import { SupabaseClient, createClient } from '@supabase/supabase-js';
import { environment } from '../../../environments/environment';

export const SUPABASE = new InjectionToken<SupabaseClient>('SUPABASE', {
  providedIn: 'root',
  factory: () =>
    createClient(environment.supabaseUrl, environment.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    }),
});

/** Supabase/PostgREST errors are plain objects; rethrow them as real Errors with the original attached. */
export function toError(error: { message: string; code?: string }): Error {
  return Object.assign(new Error(error.message), { code: error.code, cause: error });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Mock ids ("v-001") still circulate while modules migrate; they can never match a uuid column. */
export function isUuid(value: string | null | undefined): value is string {
  return !!value && UUID.test(value);
}
