import { ChangeDetectionStrategy, Component, ElementRef, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { createQuery } from '../../../core/data-access/query';
import { PlatformRepository, SubscriptionRepository } from '../../../core/data-access/repositories';
import { ACTIVE_CURRENCIES } from '../../../core/formatting/currency';
import { FORMAT_PIPES } from '../../../core/formatting/format.pipes';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { TranslationService } from '../../../core/i18n/translation.service';
import { CurrencyCode, Plan } from '../../../core/models';
import { ErrorLogService } from '../../../core/services/error-log.service';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { FieldError } from '../../../shared/ui/field-error/field-error';
import { Icon } from '../../../shared/ui/icon/icon';
import { Modal } from '../../../shared/ui/modal/modal';
import { PageHeader } from '../../../shared/ui/page-header/page-header';
import { TableSkeleton } from '../../../shared/ui/table-skeleton/table-skeleton';
import { ToastService } from '../../../shared/ui/toast/toast.service';
import { revealErrors } from '../../../shared/utils/form-utils';

/** Same rule as the `plans.code` check in the database. */
const PLAN_CODE = /^[a-z][a-z0-9_]{1,30}$/;

/** Plans offered to companies: name, vehicle limit and price (platform administrators only). */
@Component({
  selector: 'app-plans-page',
  imports: [ReactiveFormsModule, TranslatePipe, ...FORMAT_PIPES, PageHeader, EmptyState, TableSkeleton, Modal, FieldError, Icon],
  templateUrl: './plans-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlansPage {
  private readonly repository = inject(PlatformRepository);
  private readonly subscriptions = inject(SubscriptionRepository);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(TranslationService);
  private readonly errors = inject(ErrorLogService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly currencies = ACTIVE_CURRENCIES;
  protected readonly formOpen = signal(false);
  /** Code of the plan being edited; null while creating one. */
  protected readonly editing = signal<string | null>(null);
  protected readonly saving = signal(false);

  protected readonly query = createQuery(
    () => null,
    () => this.subscriptions.plans(),
  );

  protected readonly form = this.fb.group({
    code: ['', [Validators.required, Validators.pattern(PLAN_CODE)]],
    name: ['', Validators.required],
    vehicleLimit: [null as number | null, Validators.min(1)],
    price: [null as number | null, Validators.min(0)],
    currency: ['MZN' as CurrencyCode],
    sortOrder: [0],
    active: [true],
  });

  protected create(): void {
    this.editing.set(null);
    this.form.reset({ sortOrder: (this.query.value()?.length ?? 0) + 1 });
    this.form.controls.code.enable();
    this.formOpen.set(true);
  }

  protected edit(plan: Plan): void {
    this.editing.set(plan.code);
    this.form.reset({
      code: plan.code,
      name: plan.name,
      vehicleLimit: plan.vehicleLimit,
      price: plan.monthlyPrice?.amount ?? null,
      currency: plan.monthlyPrice?.currency ?? 'MZN',
      sortOrder: plan.sortOrder,
      active: plan.active,
    });
    // The code identifies the plan in every subscription: it cannot change.
    this.form.controls.code.disable();
    this.formOpen.set(true);
  }

  protected async save(): Promise<void> {
    if (this.form.invalid) {
      revealErrors(this.form, this.host.nativeElement);
      this.toast.error(this.i18n.t('validation.formInvalid'));
      return;
    }
    const value = this.form.getRawValue();
    const hasPrice = value.price !== null && String(value.price) !== '';
    this.saving.set(true);
    try {
      await this.repository.savePlan({
        code: value.code.trim(),
        name: value.name.trim(),
        vehicleLimit: value.vehicleLimit ? Math.trunc(Number(value.vehicleLimit)) : null,
        monthlyPrice: hasPrice ? { amount: Number(value.price), currency: value.currency } : null,
        sortOrder: Math.trunc(Number(value.sortOrder) || 0),
        active: value.active,
      });
      this.toast.success(this.i18n.t('common.toasts.saved'));
      this.formOpen.set(false);
      this.query.reload();
    } catch (error) {
      this.errors.report(error, 'platform.plans.save');
      this.toast.error(this.i18n.t('common.toasts.error'));
    } finally {
      this.saving.set(false);
    }
  }
}
