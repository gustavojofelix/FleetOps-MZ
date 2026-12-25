import { ChangeDetectionStrategy, Component, ElementRef, computed, OnInit, inject, input, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { offerPrice } from '../../../core/domain/offer-pricing';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { TranslationService } from '../../../core/i18n/translation.service';
import {
  CURRENT_TOOLS,
  CompanyRegistration,
  CurrentTool,
  OFFICE_USERS,
  OfficeUsers,
  PREFERRED_PAYMENT_METHODS,
  PreferredPaymentMethod,
  REGISTRATION_OFFERS,
  RegistrationOffer,
  SWITCH_REASONS,
  SwitchReason,
} from '../../../core/models';
import { ErrorLogService } from '../../../core/services/error-log.service';
import { CurrentOrganization } from '../../../core/supabase/current-organization.service';
import { SupabaseAuthService } from '../../../core/supabase/supabase-auth.service';
import { FieldError } from '../../../shared/ui/field-error/field-error';
import { Icon } from '../../../shared/ui/icon/icon';
import { IconName } from '../../../shared/ui/icon/icon-registry';
import { ToastService } from '../../../shared/ui/toast/toast.service';
import { phoneNumber } from '../../../shared/utils/form-utils';
import { LANDING_CONFIG, buildWhatsappUrl } from '../../landing/landing.config';
import { authErrorKey } from '../auth-errors';
import { AuthLayout } from '../auth-layout/auth-layout';

type Step = 'account' | 'company' | 'needs' | 'plan' | 'confirm';
type Outcome = 'confirmEmail' | 'applied';

const PAYMENT_ICONS: Readonly<Record<PreferredPaymentMethod, IconName>> = {
  mpesa: 'smartphone',
  emola: 'smartphone',
  card: 'credit-card',
  bank_transfer: 'landmark',
};

const OFFER_POINTS: Readonly<Record<RegistrationOffer, readonly string[]>> = {
  trial: ['p1', 'p2'],
  pilot: ['p1', 'p2', 'p3'],
  founder: ['p1', 'p2', 'p3'],
};

const atLeastOne = (control: AbstractControl): ValidationErrors | null => (control.value.length ? null : { atLeastOne: 'auth.register.chooseOne' });
const notBlank = (control: AbstractControl): ValidationErrors | null => (String(control.value).trim() ? null : { required: true });

/**
 * Registration of a company, one short step at a time: account, company, situation today, offer
 * and confirmation. On /onboarding the visitor already has a login, so the first step is left
 * out. Nothing is charged: the payment method is stored as a preference.
 */
@Component({
  selector: 'app-register-page',
  imports: [ReactiveFormsModule, RouterLink, TranslatePipe, FieldError, Icon, AuthLayout],
  templateUrl: './register-page.html',
  styleUrl: './register-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegisterPage implements OnInit {
  private readonly auth = inject(SupabaseAuthService);
  private readonly organization = inject(CurrentOrganization);
  private readonly errors = inject(ErrorLogService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly i18n = inject(TranslationService);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');

  /** Query params from the public site: `/register?offer=pilot&trucks=15`. */
  readonly offer = input<string | undefined>();
  readonly trucks = input<string | undefined>();

  /** Has a login but no company yet (/onboarding). */
  protected readonly hasAccount = !!this.auth.session();
  protected readonly steps: readonly Step[] = this.hasAccount ? ['company', 'needs', 'plan', 'confirm'] : ['account', 'company', 'needs', 'plan', 'confirm'];
  protected readonly tools = CURRENT_TOOLS;
  protected readonly reasons = SWITCH_REASONS;
  protected readonly officeUsers = OFFICE_USERS;
  protected readonly offers = REGISTRATION_OFFERS;
  protected readonly offerPoints = OFFER_POINTS;
  protected readonly payments = PREFERRED_PAYMENT_METHODS;
  protected readonly paymentIcons = PAYMENT_ICONS;
  protected readonly pricing = LANDING_CONFIG.pricing;
  protected readonly points = [
    { key: 'trial', icon: 'calendar' },
    { key: 'data', icon: 'download' },
    { key: 'hardware', icon: 'truck' },
  ] as const;

  protected readonly form = this.fb.group({
    account: this.fb.group({
      fullName: [String(this.auth.user()?.user_metadata['full_name'] ?? ''), [notBlank, Validators.maxLength(120)]],
      email: ['', [Validators.required, Validators.email]],
      password: ['', [Validators.required, Validators.minLength(8)]],
      acceptTerms: [false, Validators.requiredTrue],
    }),
    company: this.fb.group({
      companyName: ['', [notBlank, Validators.maxLength(120)]],
      phone: ['', [Validators.required, phoneNumber]],
      city: ['', Validators.maxLength(80)],
      taxId: ['', Validators.maxLength(40)],
      truckCount: [null as number | null, [Validators.required, Validators.min(1), Validators.max(5000), Validators.pattern(/^\d+$/)]],
      officeUsers: ['1-2' as OfficeUsers, Validators.required],
    }),
    needs: this.fb.group({
      currentTools: [[] as CurrentTool[], atLeastOne],
      previousSystem: ['', Validators.maxLength(120)],
      switchReasons: [[] as SwitchReason[], atLeastOne],
      notes: ['', Validators.maxLength(500)],
    }),
    plan: this.fb.group({ offer: ['trial' as RegistrationOffer, Validators.required] }),
    confirm: this.fb.group({ paymentMethod: ['mpesa' as PreferredPaymentMethod, Validators.required] }),
  });

  private readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.value });
  protected readonly selectedTools = computed(() => this.value().needs?.currentTools ?? []);
  protected readonly selectedReasons = computed(() => this.value().needs?.switchReasons ?? []);
  protected readonly selectedOffer = computed(() => this.value().plan?.offer ?? 'trial');
  protected readonly selectedPayment = computed(() => this.value().confirm?.paymentMethod ?? 'mpesa');
  protected readonly truckCount = computed(() => Number(this.value().company?.truckCount ?? 0));
  /** Only somebody who has a system is asked for its name. */
  protected readonly hasSystem = computed(() => this.selectedTools().some((tool) => tool === 'gps' || tool === 'software'));
  protected readonly price = computed(() => {
    const offer = this.selectedOffer();
    return offer === 'trial' ? null : this.priceOf(offer);
  });

  protected readonly step = signal<Step>(this.steps[0]);
  protected readonly stepIndex = computed(() => this.steps.indexOf(this.step()));
  protected readonly busy = signal(false);
  protected readonly showPassword = signal(false);
  protected readonly errorKey = signal<string | null>(null);
  protected readonly acceptMissing = signal(false);
  protected readonly outcome = signal<Outcome | null>(null);
  protected readonly email = computed(() => this.auth.user()?.email ?? this.value().account?.email ?? '');
  protected readonly whatsappUrl = computed(() =>
    buildWhatsappUrl(
      this.i18n.t('auth.register.done.message', {
        company: this.value().company?.companyName ?? '',
        offer: this.i18n.t(`auth.register.offers.${this.selectedOffer()}.name`),
        trucks: this.truckCount(),
      }),
    ),
  );

  constructor() {
    if (this.hasAccount) this.resume();
  }

  ngOnInit(): void {
    // The public site's choice, unless a saved registration already brought one.
    const offer = this.offers.find((candidate) => candidate === this.offer());
    if (offer) this.form.controls.plan.controls.offer.setValue(offer);
    const trucks = Number(this.trucks());
    if (Number.isInteger(trucks) && trucks > 0) this.form.controls.company.controls.truckCount.setValue(trucks);
  }

  protected toggle<T extends string>(control: AbstractControl<T[]>, value: T): void {
    const current = control.value;
    control.setValue(current.includes(value) ? current.filter((item) => item !== value) : [...current, value]);
    control.markAsTouched();
  }

  protected goTo(step: Step): void {
    this.step.set(step);
    this.errorKey.set(null);
    // Announces the new step and brings its beginning into view.
    setTimeout(() => {
      this.heading()?.nativeElement.focus({ preventScroll: true });
      globalThis.scrollTo?.({ top: 0 });
    });
  }

  protected back(): void {
    this.goTo(this.steps[Math.max(0, this.stepIndex() - 1)]);
  }

  protected async next(): Promise<void> {
    const group = this.form.controls[this.step()];
    this.acceptMissing.set(this.step() === 'account' && this.form.controls.account.controls.acceptTerms.invalid);
    const nameMissing = this.hasAccount && this.step() === 'company' && this.form.controls.account.controls.fullName.invalid;
    if (group.invalid || nameMissing) {
      group.markAllAsTouched();
      this.form.controls.account.controls.fullName.markAsTouched();
      return;
    }
    if (this.step() === 'confirm') await this.submit();
    else this.goTo(this.steps[this.stepIndex() + 1]);
  }

  protected signOut(): void {
    void this.auth.signOut();
  }

  protected priceOf(offer: 'pilot' | 'founder') {
    const perTruck = offer === 'pilot' ? this.pricing.pilotPerTruckMzn : this.pricing.founderPerTruckMzn;
    return { perTruck, ...offerPrice(this.truckCount(), perTruck, this.pricing.minBillableTrucks, this.pricing.vatRate) };
  }

  protected mzn(value: number): string {
    return `${new Intl.NumberFormat(this.i18n.locale(), { maximumFractionDigits: 2 }).format(value)} MZN`;
  }

  private async submit(): Promise<void> {
    if (this.busy()) return;
    const registration = this.registration();
    const { email, password, fullName } = this.form.controls.account.getRawValue();
    this.busy.set(true);
    this.errorKey.set(null);
    try {
      // After a failure in the second half the account already exists: only the company is retried.
      if (!this.auth.session()) {
        const result = await this.auth.signUp(email.trim(), password, fullName.trim(), new Date().toISOString(), registration);
        if (result.needsConfirmation) {
          this.outcome.set('confirmEmail');
          return;
        }
      }
      await this.organization.register(registration);
      if (registration.offer === 'trial') {
        this.toast.success(this.i18n.t('auth.register.created'));
        await this.router.navigateByUrl('/dashboard');
      } else {
        this.outcome.set('applied');
      }
    } catch (error) {
      const key = authErrorKey(error);
      if (key === 'auth.errors.generic') this.errors.report(error, 'register.submit');
      // These two are solved in the first step.
      if (key === 'auth.errors.alreadyRegistered' || key === 'auth.errors.weakPassword') this.goTo('account');
      this.errorKey.set(key);
    } finally {
      this.busy.set(false);
    }
  }

  private registration(): CompanyRegistration {
    const { account, company, needs, plan, confirm } = this.form.getRawValue();
    return {
      ...company,
      companyName: company.companyName.trim(),
      fullName: account.fullName.trim(),
      truckCount: Number(company.truckCount),
      ...needs,
      previousSystem: this.hasSystem() ? needs.previousSystem.trim() : '',
      offer: plan.offer,
      paymentMethod: plan.offer === 'trial' ? null : confirm.paymentMethod,
    };
  }

  /** Continues a registration saved with the account while its e-mail was being confirmed. */
  private resume(): void {
    const saved = this.auth.user()?.user_metadata['registration'] as Partial<CompanyRegistration> | undefined;
    if (!saved || typeof saved !== 'object') return;
    const { company, needs, plan, confirm } = this.form.controls;
    company.patchValue(saved);
    needs.patchValue(saved);
    plan.patchValue(saved);
    if (saved.paymentMethod) confirm.patchValue({ paymentMethod: saved.paymentMethod });
    if (company.valid && needs.valid && plan.valid) this.step.set('confirm');
  }
}
