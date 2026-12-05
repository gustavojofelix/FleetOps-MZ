import { Injectable, computed, inject, signal } from '@angular/core';
import { SubscriptionRepository } from '../data-access/repositories';
import { daysBetween } from '../formatting/date-utils';
import { SubscriptionOverview } from '../models';
import { ErrorLogService } from './error-log.service';

/** Days before the end of the trial or of the paid period from which the shell warns. */
export const SUBSCRIPTION_WARNING_DAYS = 7;

/** Database errors raised by the subscription rules (migration `plans_and_subscriptions`). */
const ERROR_KEYS: Readonly<Record<string, string>> = {
  FL001: 'subscription.errors.vehicleLimit',
  FL002: 'subscription.errors.readOnly',
};

/** Message key for an error caused by the subscription (vehicle limit, read-only), or null. */
export function subscriptionErrorKey(error: unknown): string | null {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? (ERROR_KEYS[code] ?? null) : null;
}

/**
 * The subscription of the signed-in company. The screens use it to hide what the database
 * would refuse (read-only after expiry) and to warn before the end date; the rules themselves
 * live in the database.
 */
@Injectable({ providedIn: 'root' })
export class SubscriptionService {
  private readonly repository = inject(SubscriptionRepository);
  private readonly errors = inject(ErrorLogService);
  private readonly state = signal<SubscriptionOverview | null>(null);

  /** Null until loaded (or when it could not be read: nothing is blocked on a guess). */
  readonly overview = this.state.asReadonly();
  readonly readOnly = computed(() => this.state()?.writable === false);

  /** Last day of the trial or of the paid period; null when there is no end date. */
  readonly endsOn = computed(() => {
    const overview = this.state();
    if (overview?.status === 'trial') return overview.trialEndsOn;
    if (overview?.status === 'active') return overview.currentPeriodEnd;
    return null;
  });

  /** Days left including today's; null when there is no end date. */
  readonly daysLeft = computed(() => {
    const [overview, endsOn] = [this.state(), this.endsOn()];
    return overview && endsOn ? Math.max(0, daysBetween(overview.today, endsOn)) : null;
  });

  readonly endingSoon = computed(() => {
    const days = this.daysLeft();
    return !this.readOnly() && days !== null && days <= SUBSCRIPTION_WARNING_DAYS;
  });

  /** Never rejects: a company is not locked out because its subscription could not be read. */
  async load(): Promise<void> {
    try {
      this.state.set(await this.repository.overview());
    } catch (error) {
      this.errors.report(error, 'subscription.load');
    }
  }
}
