import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { TripRepository } from '../../../core/data-access/repositories';
import { ACTIVE_CURRENCIES } from '../../../core/formatting/currency';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { TranslationService } from '../../../core/i18n/translation.service';
import { CurrencyCode, Trip } from '../../../core/models';
import { Icon } from '../../../shared/ui/icon/icon';
import { Modal } from '../../../shared/ui/modal/modal';
import { ToastService } from '../../../shared/ui/toast/toast.service';

/**
 * Sets what a trip is charged, and nothing else of it. For whoever prices trips without planning
 * them (finance), at any moment of the trip, also after it has finished.
 */
@Component({
  selector: 'app-trip-revenue-dialog',
  imports: [Modal, TranslatePipe, Icon],
  templateUrl: './trip-revenue-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TripRevenueDialog {
  readonly trip = input<Trip | null>(null);
  /** Currency proposed for a trip that has no value yet (the customer's). */
  readonly preferredCurrency = input<CurrencyCode | undefined>();
  readonly closed = output<void>();

  private readonly trips = inject(TripRepository);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(TranslationService);

  protected readonly currencies = ACTIVE_CURRENCIES;
  protected readonly amount = linkedSignal<Trip | null, number | null>({ source: this.trip, computation: (trip) => trip?.revenue.amount || null });
  protected readonly currency = linkedSignal<CurrencyCode>(() => {
    const trip = this.trip();
    if (!trip) return 'MZN';
    const preferred = this.preferredCurrency();
    return !trip.revenue.amount && preferred && ACTIVE_CURRENCIES.includes(preferred) ? preferred : trip.revenue.currency;
  });
  protected readonly attempted = linkedSignal({ source: this.trip, computation: () => false });
  protected readonly saving = signal(false);
  protected readonly invalid = computed(() => !((this.amount() ?? 0) > 0));

  protected setAmount(event: Event): void {
    const value = (event.target as HTMLInputElement).valueAsNumber;
    this.amount.set(Number.isNaN(value) ? null : value);
  }

  protected setCurrency(event: Event): void {
    this.currency.set((event.target as HTMLSelectElement).value as CurrencyCode);
  }

  protected async confirm(): Promise<void> {
    const trip = this.trip();
    if (!trip) return;
    this.attempted.set(true);
    if (this.invalid()) return;
    this.saving.set(true);
    try {
      await this.trips.setRevenue(trip.id, { amount: this.amount()!, currency: this.currency() });
      this.toast.success(this.i18n.t('trips.toasts.revenueSet', { reference: trip.reference }));
      this.closed.emit();
    } catch {
      this.toast.error(this.i18n.t('common.toasts.error'));
    } finally {
      this.saving.set(false);
    }
  }
}
