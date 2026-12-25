import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { TranslationService } from '../i18n/translation.service';
import { CompanySettingsService } from '../state/company-settings.service';
import { CurrentOrganization } from './current-organization.service';
import { ExchangeRatesLoader } from './exchange-rates.loader';
import { ErrorLogService } from '../services/error-log.service';
import { SubscriptionService } from '../services/subscription.service';
import { SupabaseAuthService } from './supabase-auth.service';

/** Requires a signed-in user; otherwise goes to /login and comes back afterwards. */
export const authGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(SupabaseAuthService);
  const router = inject(Router);
  await auth.ready;
  return auth.session() ? true : router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
};

/**
 * Sign-in and registration are for somebody who is leaving the demonstration: its session is
 * closed first, with a reload, so nothing of the demo company stays in memory.
 */
export const leaveDemoGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(SupabaseAuthService);
  await auth.ready;
  if (!auth.isAnonymous()) return true;
  await auth.signOut(state.url);
  return false;
};

/** The demonstration is for visitors: somebody with an account goes to their company. */
export const visitorGuard: CanActivateFn = async () => {
  const auth = inject(SupabaseAuthService);
  const router = inject(Router);
  await auth.ready;
  return auth.session() && !auth.isAnonymous() ? router.createUrlTree(['/dashboard']) : true;
};

/** Requires an organization membership; users without one go through onboarding. */
export const organizationGuard: CanActivateFn = async () => {
  const organization = inject(CurrentOrganization);
  const settings = inject(CompanySettingsService);
  const i18n = inject(TranslationService);
  const rates = inject(ExchangeRatesLoader);
  const errors = inject(ErrorLogService);
  const subscription = inject(SubscriptionService);
  const router = inject(Router);
  const auth = inject(SupabaseAuthService);
  try {
    const membership = await organization.load();
    // The demonstration of this visitor was deleted after its 24 hours.
    if (!membership && auth.isAnonymous()) {
      await auth.signOut('/demo?expired=1');
      return false;
    }
    if (!membership) return router.createUrlTree(['/onboarding']);
    // Company settings (currency, units, default language) for this organization.
    // After a page reload the app initializer already has the settings, but not the rates and the subscription.
    const loaded = settings.organization();
    const current = loaded?.id === membership.organizationId ? loaded : null;
    if (!current || !subscription.overview()) {
      const [company] = await Promise.all([current ?? settings.load(), rates.load(), subscription.load()]);
      await i18n.applyCompanyDefault(company.defaultLanguage);
    }
    return true;
  } catch (error) {
    errors.report(error, 'organization.load');
    return router.createUrlTree(['/login'], { queryParams: { error: 'membership' } });
  }
};

/** Onboarding is only for users who do not belong to an organization yet. */
export const noOrganizationGuard: CanActivateFn = async () => {
  const organization = inject(CurrentOrganization);
  const router = inject(Router);
  try {
    return (await organization.load()) ? router.createUrlTree(['/dashboard']) : true;
  } catch {
    return true;
  }
};
