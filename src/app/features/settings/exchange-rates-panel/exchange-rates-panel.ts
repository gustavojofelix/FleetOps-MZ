import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { createQuery } from '../../../core/data-access/query';
import { ExchangeRateRepository } from '../../../core/data-access/repositories';
import { CURRENCIES } from '../../../core/formatting/currency';
import { CurrencyService } from '../../../core/formatting/currency.service';
import { FORMAT_PIPES } from '../../../core/formatting/format.pipes';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { TranslationService } from '../../../core/i18n/translation.service';
import { CurrencyCode, ExchangeRateEntry } from '../../../core/models';
import { ClockService } from '../../../core/services/clock.service';
import { PermissionService } from '../../../core/services/permission.service';
import { SubscriptionService } from '../../../core/services/subscription.service';
import { ExchangeRatesLoader } from '../../../core/supabase/exchange-rates.loader';
import { ConfirmService } from '../../../shared/ui/confirm-dialog/confirm.service';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { FieldError } from '../../../shared/ui/field-error/field-error';
import { Icon } from '../../../shared/ui/icon/icon';
import { ToastService } from '../../../shared/ui/toast/toast.service';
import { revealErrors } from '../../../shared/utils/form-utils';
import { SettingsScope } from '../settings-scope/settings-scope';

/** The rate that applies today for one currency, and where it comes from. */
interface CurrentRate {
  currency: CurrencyCode;
  entry: ExchangeRateEntry | null;
}

/**
 * Exchange rates of the company (MZN per unit of currency, dated). Owner / admin add a rate for
 * a day; every conversion then uses the rate in force on the day of each transaction. Until the
 * company enters a rate for a currency, the platform's default rate applies.
 */
@Component({
  selector: 'app-exchange-rates-panel',
  imports: [ReactiveFormsModule, TranslatePipe, ...FORMAT_PIPES, Icon, SettingsScope, FieldError, EmptyState],
  templateUrl: './exchange-rates-panel.html',
  styleUrl: './exchange-rates-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExchangeRatesPanel {
  private readonly repository = inject(ExchangeRateRepository);
  private readonly loader = inject(ExchangeRatesLoader);
  private readonly currency = inject(CurrencyService);
  private readonly permissions = inject(PermissionService);
  private readonly subscription = inject(SubscriptionService);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(TranslationService);
  private readonly clock = inject(ClockService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** MZN is the pivot: rates are entered for every other active currency. */
  protected readonly currencies: readonly CurrencyCode[] = this.currency.activeCurrencies.filter((code) => code !== 'MZN');
  protected readonly currencyMeta = CURRENCIES;
  /** Rates are business data: read-only once the subscription has ended. */
  protected readonly canManage = computed(() => this.permissions.can('settings.manage') && !this.subscription.readOnly());
  protected readonly saving = signal(false);
  /** Ids with a pending delete, to avoid double submissions. */
  protected readonly deleting = signal<ReadonlySet<string>>(new Set());

  protected readonly query = createQuery(
    () => this.repository.changes(),
    () => this.repository.all(),
  );

  /** Newest first; rates of currencies no longer offered (historical) are left out. */
  protected readonly history = computed(() => (this.query.value() ?? []).filter((entry) => this.currencies.includes(entry.currency)));

  protected readonly current = computed<CurrentRate[]>(() => {
    const today = this.clock.today();
    return this.currencies.map((currency) => {
      const inForce = this.history().filter((entry) => entry.currency === currency && entry.effectiveDate <= today);
      // The company's own rates take over from its first rate; history is newest first.
      return { currency, entry: inForce.find((entry) => entry.organizationId) ?? inForce[0] ?? null };
    });
  });

  protected readonly form = this.fb.group({
    currency: [this.currencies[0], Validators.required],
    effectiveDate: [this.clock.today(), Validators.required],
    rateToMzn: [null as number | null, [Validators.required, Validators.min(0.000001)]],
  });

  constructor() {
    // Conversions across the app follow what is stored, including changes made in this panel.
    effect(() => {
      const entries = this.query.value();
      if (entries) this.loader.apply(entries);
    });
  }

  protected isOwn(entry: ExchangeRateEntry): boolean {
    return entry.organizationId !== null;
  }

  protected isDeleting(id: string): boolean {
    return this.deleting().has(id);
  }

  protected async add(): Promise<void> {
    if (this.form.invalid) {
      revealErrors(this.form, this.host.nativeElement);
      this.toast.error(this.i18n.t('validation.formInvalid'));
      return;
    }
    const { currency, effectiveDate, rateToMzn } = this.form.getRawValue();
    this.saving.set(true);
    try {
      await this.repository.save({ currency, effectiveDate, rateToMzn: Number(rateToMzn) });
      this.form.reset({ currency, effectiveDate: this.clock.today(), rateToMzn: null });
      this.toast.success(this.i18n.t('settings.rates.toasts.saved', { currency }));
    } catch {
      this.toast.error(this.i18n.t('common.toasts.error'));
    } finally {
      this.saving.set(false);
    }
  }

  protected async remove(entry: ExchangeRateEntry): Promise<void> {
    const confirmed = await this.confirm.ask({
      title: this.i18n.t('settings.rates.confirm.deleteTitle', { currency: entry.currency }),
      message: this.i18n.t('settings.rates.confirm.deleteMessage'),
      confirmLabel: this.i18n.t('common.actions.delete'),
    });
    if (!confirmed) return;
    this.deleting.update((ids) => new Set(ids).add(entry.id));
    try {
      await this.repository.delete(entry.id);
      this.toast.success(this.i18n.t('settings.rates.toasts.deleted'));
    } catch {
      this.toast.error(this.i18n.t('common.toasts.error'));
    } finally {
      this.deleting.update((ids) => {
        const next = new Set(ids);
        next.delete(entry.id);
        return next;
      });
    }
  }
}
