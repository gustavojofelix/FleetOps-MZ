import { Injectable, computed, inject } from '@angular/core';
import { UserRole } from '../models';
import { SUPABASE, toError } from './supabase-client';
import { SupabaseAuthService } from './supabase-auth.service';

/**
 * The public demonstration. Each visitor is signed in anonymously and gets a private company with
 * the demo scenario (`start_demo`), deleted after 24 hours. Changing role links the visitor to
 * another member of that company, so the database applies the real rules of the role.
 */
@Injectable({ providedIn: 'root' })
export class DemoService {
  private readonly client = inject(SUPABASE);
  private readonly auth = inject(SupabaseAuthService);

  readonly active = computed(() => this.auth.isAnonymous());

  /** Creates the sandbox, or reuses the one this visitor already has. */
  async start(role: UserRole): Promise<void> {
    await this.auth.ready;
    if (!this.auth.session()) await this.auth.signInAnonymously();
    const { error } = await this.client.rpc('start_demo', { p_role: role });
    if (error) throw toError(error);
  }

  async switchRole(role: UserRole): Promise<void> {
    const { error } = await this.client.rpc('switch_demo_role', { p_role: role });
    if (error) throw toError(error);
  }
}

/** Message key for a demonstration that could not start. */
export function demoErrorKey(error: unknown): string {
  const code = (error as { code?: string } | null)?.code ?? '';
  if (code === 'FL010' || code.startsWith('over_')) return 'auth.demo.errors.busy';
  // Anonymous sign-ins are off in the Supabase project, or the migration is not applied yet.
  if (code === 'anonymous_provider_disabled' || code === 'PGRST202') return 'auth.demo.errors.unavailable';
  return 'auth.errors.generic';
}
