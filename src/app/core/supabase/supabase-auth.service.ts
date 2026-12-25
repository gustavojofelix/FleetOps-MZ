import { Injectable, computed, inject, signal } from '@angular/core';
import { Session } from '@supabase/supabase-js';
import { AuthSession } from '../backend/auth-session';
import { CompanyRegistration } from '../models';
import { SUPABASE, toError } from './supabase-client';

export interface SignUpResult {
  /** True when Supabase requires the user to confirm the e-mail before signing in. */
  needsConfirmation: boolean;
}

@Injectable({ providedIn: 'root' })
export class SupabaseAuthService extends AuthSession {
  private readonly client = inject(SUPABASE);
  private readonly state = signal<Session | null>(null);

  readonly session = this.state.asReadonly();
  readonly user = computed(() => this.state()?.user ?? null);
  /** A visitor of the demonstration, without an account. */
  readonly isAnonymous = computed(() => this.user()?.is_anonymous === true);
  /** Resolves once the persisted session (if any) has been restored. Guards await it. */
  readonly ready: Promise<void>;
  /** Where the reload after signing out lands. */
  private signedOutTo = '/login';

  constructor() {
    super();
    this.ready = this.client.auth.getSession().then(({ data }) => this.state.set(data.session));
    // Keep the callback synchronous: awaiting Supabase calls inside it can deadlock the client.
    this.client.auth.onAuthStateChange((event, session) => {
      this.state.set(session);
      // Full reload: no cached data of the previous user survives in memory.
      if (event === 'SIGNED_OUT') location.assign(this.signedOutTo);
    });
  }

  async signIn(email: string, password: string): Promise<void> {
    const { error } = await this.client.auth.signInWithPassword({ email, password });
    if (error) throw toError(error);
  }

  async signInAnonymously(): Promise<void> {
    const { data, error } = await this.client.auth.signInAnonymously();
    if (error) throw toError(error);
    this.state.set(data.session);
  }

  /**
   * `termsAcceptedAt` records when the user accepted the terms of use and the privacy policy.
   * `registration` is kept with the account, so the company can still be created when the e-mail
   * has to be confirmed first (maybe on another device).
   */
  async signUp(email: string, password: string, fullName: string, termsAcceptedAt: string, registration: CompanyRegistration): Promise<SignUpResult> {
    const { data, error } = await this.client.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName, terms_accepted_at: termsAcceptedAt, registration }, emailRedirectTo: `${location.origin}/login` },
    });
    if (error) throw toError(error);
    if (data.session) this.state.set(data.session);
    return { needsConfirmation: !data.session };
  }

  async signOut(redirectTo = '/login'): Promise<void> {
    this.signedOutTo = redirectTo;
    const { error } = await this.client.auth.signOut();
    if (error) throw toError(error);
  }
}
