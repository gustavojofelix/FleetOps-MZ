import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { createQuery } from '../../../core/data-access/query';
import { PlatformRepository } from '../../../core/data-access/repositories';
import { ACTIVE_CURRENCIES } from '../../../core/formatting/currency';
import { addDays } from '../../../core/formatting/date-utils';
import { FORMAT_PIPES } from '../../../core/formatting/format.pipes';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { TranslationService } from '../../../core/i18n/translation.service';
import {
  ApplicationStatus,
  CurrencyCode,
  SUBSCRIPTION_PAYMENT_METHODS,
  SubscriptionPaymentMethod,
  Plan,
  PlatformOrganization,
  SUBSCRIPTION_STATUSES,
  SubscriptionStatus,
} from '../../../core/models';
import { ClockService } from '../../../core/services/clock.service';
import { ErrorLogService } from '../../../core/services/error-log.service';
import { FieldError } from '../../../shared/ui/field-error/field-error';
import { Icon } from '../../../shared/ui/icon/icon';
import { Modal } from '../../../shared/ui/modal/modal';
import { ToastService } from '../../../shared/ui/toast/toast.service';
import { dateOrder, emptyToNull, revealErrors } from '../../../shared/utils/form-utils';

/** Days added to the paid period by default when a payment is recorded. */
const DEFAULT_PERIOD_DAYS = 30;

/**
 * One company's subscription: plan, state and dates set by hand, and the payments received
 * outside the application. Recording a payment with a paid period activates the subscription.
 */
@Component({
  selector: 'app-company-subscription-dialog',
  imports: [ReactiveFormsModule, TranslatePipe, ...FORMAT_PIPES, Modal, FieldError, Icon],
  templateUrl: './company-subscription-dialog.html',
  styleUrl: './company-subscription-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CompanySubscriptionDialog {
  private readonly repository = inject(PlatformRepository);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(TranslationService);
  private readonly errors = inject(ErrorLogService);
  private readonly clock = inject(ClockService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** The company being managed; null closes the dialog. */
  readonly organization = input<PlatformOrganization | null>(null);
  readonly plans = input<readonly Plan[]>([]);
  readonly closed = output<void>();
  /** Something was saved: the list behind should be read again. */
  readonly changed = output<void>();

  protected readonly statuses = SUBSCRIPTION_STATUSES;
  protected readonly methods = SUBSCRIPTION_PAYMENT_METHODS;
  protected readonly currencies = ACTIVE_CURRENCIES;
  protected readonly saving = signal(false);
  protected readonly recording = signal(false);
  protected readonly answering = signal(false);
  private readonly paymentsVersion = signal(0);

  protected readonly title = computed(() => this.organization()?.displayName ?? '');

  protected readonly payments = createQuery(
    () => ({ id: this.organization()?.id ?? null, version: this.paymentsVersion() }),
    ({ id }) => (id ? this.repository.payments(id) : Promise.resolve([])),
  );

  protected readonly form = this.fb.group({
    status: ['trial' as SubscriptionStatus, Validators.required],
    planCode: [''],
    trialEndsOn: [''],
    currentPeriodEnd: [''],
    notes: [''],
  });

  protected readonly paymentForm = this.fb.group(
    {
      amount: [null as number | null, [Validators.required, Validators.min(0.01)]],
      currency: ['MZN' as CurrencyCode, Validators.required],
      paidOn: ['', Validators.required],
      method: ['bank_transfer' as SubscriptionPaymentMethod, Validators.required],
      reference: [''],
      periodFrom: [''],
      periodTo: [''],
      notes: [''],
    },
    { validators: dateOrder('periodFrom', 'periodTo') },
  );

  constructor() {
    // Each time a company is opened (or refreshed after a save) the forms follow what is stored.
    effect(() => {
      const organization = this.organization();
      if (!organization) return;
      untracked(() => {
        this.form.reset({
          status: organization.storedStatus ?? 'trial',
          planCode: organization.planCode ?? '',
          trialEndsOn: organization.trialEndsOn ?? '',
          currentPeriodEnd: organization.currentPeriodEnd ?? '',
          notes: organization.notes,
        });
        this.resetPayment(organization);
      });
    });
  }

  /** An active subscription needs a plan (the database requires it too). */
  protected readonly planMissing = signal(false);

  protected async save(): Promise<void> {
    const organization = this.organization();
    if (!organization) return;
    const value = this.form.getRawValue();
    this.planMissing.set(value.status === 'active' && !value.planCode);
    if (this.form.invalid || this.planMissing()) {
      revealErrors(this.form, this.host.nativeElement);
      this.toast.error(this.i18n.t('validation.formInvalid'));
      return;
    }
    this.saving.set(true);
    try {
      await this.repository.setSubscription({
        organizationId: organization.id,
        status: value.status,
        planCode: emptyToNull(value.planCode),
        trialEndsOn: emptyToNull(value.trialEndsOn),
        currentPeriodEnd: emptyToNull(value.currentPeriodEnd),
        notes: value.notes.trim(),
      });
      this.toast.success(this.i18n.t('platform.companies.toasts.saved', { company: organization.displayName }));
      this.changed.emit();
    } catch (error) {
      this.errors.report(error, 'platform.companies.save');
      this.toast.error(this.i18n.t('common.toasts.error'));
    } finally {
      this.saving.set(false);
    }
  }

  /** Only records the answer: the plan is activated below, once it is agreed. */
  protected async answer(status: ApplicationStatus): Promise<void> {
    const organization = this.organization();
    if (!organization) return;
    this.answering.set(true);
    try {
      await this.repository.setApplication(organization.id, status);
      this.toast.success(this.i18n.t('platform.companies.application.saved'));
      this.changed.emit();
    } catch (error) {
      this.errors.report(error, 'platform.companies.application');
      this.toast.error(this.i18n.t('common.toasts.error'));
    } finally {
      this.answering.set(false);
    }
  }

  protected async recordPayment(): Promise<void> {
    const organization = this.organization();
    if (!organization) return;
    if (this.paymentForm.invalid) {
      revealErrors(this.paymentForm, this.host.nativeElement);
      this.toast.error(this.i18n.t('validation.formInvalid'));
      return;
    }
    const value = this.paymentForm.getRawValue();
    this.recording.set(true);
    try {
      await this.repository.recordPayment({
        organizationId: organization.id,
        amount: { amount: Number(value.amount), currency: value.currency },
        paidOn: value.paidOn,
        method: value.method,
        reference: value.reference.trim(),
        periodFrom: emptyToNull(value.periodFrom),
        periodTo: emptyToNull(value.periodTo),
        notes: value.notes.trim(),
      });
      this.toast.success(this.i18n.t('platform.companies.toasts.paymentRecorded'));
      this.paymentsVersion.update((version) => version + 1);
      this.changed.emit();
    } catch (error) {
      this.errors.report(error, 'platform.companies.payment');
      this.toast.error(this.i18n.t('common.toasts.error'));
    } finally {
      this.recording.set(false);
    }
  }

  /** The next period starts the day after the current one ends (or today, when it has ended). */
  private resetPayment(organization: PlatformOrganization): void {
    const today = this.clock.today();
    const end = organization.currentPeriodEnd;
    const from = end && end >= today ? addDays(end, 1) : today;
    this.paymentForm.reset({
      amount: null,
      currency: 'MZN',
      paidOn: today,
      method: 'bank_transfer',
      reference: '',
      periodFrom: from,
      periodTo: addDays(from, DEFAULT_PERIOD_DAYS - 1),
      notes: '',
    });
  }
}
