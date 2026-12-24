import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { LanguageCode } from '../../../core/i18n/languages';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { TranslationService } from '../../../core/i18n/translation.service';
import { ThemeService } from '../../../core/state/theme.service';
import { SupabaseAuthService } from '../../../core/supabase/supabase-auth.service';
import { Icon } from '../../../shared/ui/icon/icon';
import { IconName } from '../../../shared/ui/icon/icon-registry';
import { LANDING_CONFIG, PREVIEW_FUEL_CHECKS, PREVIEW_TRIPS, buildWhatsappUrl } from '../landing.config';

type PreviewTab = 'margin' | 'fuel' | 'docs';
type ShowcaseTab = 'exec' | 'map' | 'costs';

interface PillarView {
  readonly key: 'p1' | 'p2' | 'p3';
  readonly icon: IconName;
}

interface ChartBar {
  readonly label: string;
  readonly revPct: number;
  readonly costPct: number;
}

@Component({
  selector: 'app-landing-page',
  imports: [RouterLink, TranslatePipe, Icon],
  templateUrl: './landing-page.html',
  styleUrl: './landing-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LandingPage implements AfterViewInit, OnDestroy {
  protected readonly i18n = inject(TranslationService);
  protected readonly theme = inject(ThemeService);
  private readonly auth = inject(SupabaseAuthService);
  private readonly hostRef = inject(ElementRef<HTMLElement>);

  private observer: IntersectionObserver | null = null;

  protected readonly config = LANDING_CONFIG;
  protected readonly previewTrips = PREVIEW_TRIPS;
  protected readonly previewFuelChecks = PREVIEW_FUEL_CHECKS;
  protected readonly currentYear = new Date().getFullYear();

  protected readonly isSignedIn = computed(() => Boolean(this.auth.session()));
  protected readonly mobileMenuOpen = signal(false);
  protected readonly activePreviewTab = signal<PreviewTab>('margin');
  protected readonly activeShowcaseTab = signal<ShowcaseTab>('exec');
  protected readonly selectedTierTrucks = signal<number>(15);
  protected readonly openFaqKey = signal<string | null>('f1');

  // Interactive ROI calculator state
  protected readonly calcTrucks = signal<number>(LANDING_CONFIG.diesel.defaultTrucks);
  protected readonly calcMonthlyKm = signal<number>(LANDING_CONFIG.diesel.defaultMonthlyKm);
  protected readonly calcConsumption = signal<number>(LANDING_CONFIG.diesel.defaultConsumptionL100);
  protected readonly calcDieselPrice = signal<number>(LANDING_CONFIG.diesel.currentPriceMzn);
  protected readonly calcVariancePct = signal<number>(3);

  protected readonly varianceOptions = [1, 3, 5] as const;
  protected readonly contextKeys = ['k1', 'k2', 'k3', 'k4'] as const;
  protected readonly pillars: readonly PillarView[] = [
    { key: 'p1', icon: 'trending-up' },
    { key: 'p2', icon: 'fuel' },
    { key: 'p3', icon: 'shield-check' },
  ];
  protected readonly driverPointKeys = ['p1', 'p2', 'p3', 'p4'] as const;
  protected readonly includedKeys = ['inc1', 'inc2', 'inc3', 'inc4', 'inc5', 'inc6'] as const;
  protected readonly timelineKeys = ['t1', 't2', 't3', 't4'] as const;
  protected readonly yesKeys = ['y1', 'y2', 'y3', 'y4', 'y5'] as const;
  protected readonly noKeys = ['n1', 'n2', 'n3', 'n4', 'n5'] as const;
  protected readonly faqKeys = ['f1', 'f2', 'f3', 'f4', 'f5', 'f6'] as const;
  protected readonly previewDocs = [
    { key: 'd1', urgent: true },
    { key: 'd2', urgent: false },
    { key: 'd3', urgent: false },
    { key: 'd4', urgent: true },
  ] as const;

  // Illustrative dashboard showcase chart data
  protected readonly showcaseBars: readonly ChartBar[] = [
    { label: 'Jul', revPct: 68, costPct: 44 },
    { label: 'Ago', revPct: 76, costPct: 50 },
    { label: 'Set', revPct: 72, costPct: 46 },
    { label: 'Out', revPct: 84, costPct: 52 },
    { label: 'Nov', revPct: 91, costPct: 56 },
    { label: 'Dez', revPct: 96, costPct: 58 },
  ];

  protected readonly showcaseRoutes = [
    { name: 'Beira → Maputo', pct: 39.3, val: '72,7k MZN', warn: false },
    { name: 'Beira → Mutare', pct: 34.3, val: '25,4k MZN', warn: false },
    { name: 'Beira → Tete', pct: 22.4, val: '20,6k MZN', warn: true },
    { name: 'Beira → Chimoio', pct: 36.8, val: '18,9k MZN', warn: false },
  ] as const;

  // Preview aggregate metrics (computed from illustrative trips)
  protected readonly previewTotals = computed(() => {
    const revenue = this.previewTrips.reduce((sum, trip) => sum + trip.revenueMzn, 0);
    const costs = this.previewTrips.reduce((sum, trip) => sum + trip.directCostsMzn, 0);
    const margin = revenue - costs;
    const marginPct = revenue > 0 ? (margin / revenue) * 100 : 0;
    return { revenue, costs, margin, marginPct };
  });

  // Live ROI calculations (pure math matching GTM v1.1 §7)
  protected readonly roi = computed(() => {
    const trucks = Math.max(1, this.calcTrucks());
    const km = Math.max(1000, this.calcMonthlyKm());
    const l100 = Math.max(15, this.calcConsumption());
    const price = Math.max(50, this.calcDieselPrice());
    const variancePct = this.calcVariancePct();

    const monthlyLitres = trucks * km * (l100 / 100);
    const monthlySpend = monthlyLitres * price;
    const extraSinceApril = monthlyLitres * Math.max(0, price - LANDING_CONFIG.diesel.april2026PriceMzn);

    const billableTrucks = Math.max(LANDING_CONFIG.pricing.minBillableTrucks, trucks);
    const pilotFee = billableTrucks * LANDING_CONFIG.pricing.pilotPerTruckMzn;
    const pilotSharePct = monthlySpend > 0 ? (pilotFee / monthlySpend) * 100 : 0;
    const litresPerTruck = price > 0 ? pilotFee / price / trucks : 0;

    const recoveredValue = monthlySpend * (variancePct / 100);
    const multiple = pilotFee > 0 ? recoveredValue / pilotFee : 0;

    return {
      monthlyLitres,
      monthlySpend,
      extraSinceApril,
      pilotFee,
      pilotSharePct,
      litresPerTruck,
      recoveredValue,
      multiple,
    };
  });

  // Pre-filled WhatsApp links (reactive to language and user selections)
  protected readonly heroWhatsappUrl = computed(() => buildWhatsappUrl(this.i18n.t('landing.hero.whatsappMessage')));
  protected readonly finalWhatsappUrl = computed(() => buildWhatsappUrl(this.i18n.t('landing.finalCta.whatsappMessage')));
  protected readonly calculatorWhatsappUrl = computed(() =>
    buildWhatsappUrl(
      this.i18n.t('landing.calculator.outputs.whatsappMessage', {
        trucks: this.calcTrucks(),
        litres: this.formatNumber(this.roi().monthlyLitres, 0),
      }),
    ),
  );
  protected readonly pricingWhatsappUrl = computed(() =>
    buildWhatsappUrl(
      this.i18n.t('landing.pricing.whatsappMessage', {
        trucks: this.selectedTierTrucks(),
      }),
    ),
  );

  ngAfterViewInit(): void {
    const root = this.hostRef.nativeElement as HTMLElement;
    const targets = Array.from(root.querySelectorAll('[data-reveal]'));
    if (typeof IntersectionObserver === 'undefined') {
      targets.forEach((el) => el.classList.add('is-revealed'));
      return;
    }
    this.observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-revealed');
            this.observer?.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -30px 0px' },
    );
    targets.forEach((el) => this.observer?.observe(el));
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
  }

  protected setLanguage(code: LanguageCode): void {
    void this.i18n.use(code);
  }

  protected toggleTheme(): void {
    this.theme.toggle();
  }

  protected toggleMobileMenu(): void {
    this.mobileMenuOpen.update((open) => !open);
  }

  protected closeMobileMenu(): void {
    this.mobileMenuOpen.set(false);
  }

  protected setPreviewTab(tab: PreviewTab): void {
    this.activePreviewTab.set(tab);
  }

  protected setShowcaseTab(tab: ShowcaseTab): void {
    this.activeShowcaseTab.set(tab);
  }

  protected toggleFaq(key: string): void {
    this.openFaqKey.update((current) => (current === key ? null : key));
  }

  protected onTrucksChange(value: string): void {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) this.calcTrucks.set(Math.min(60, Math.max(5, Math.round(parsed))));
  }

  protected onKmChange(value: string): void {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) this.calcMonthlyKm.set(Math.min(18000, Math.max(2000, Math.round(parsed))));
  }

  protected onConsumptionChange(value: string): void {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) this.calcConsumption.set(Math.min(65, Math.max(20, parsed)));
  }

  protected onDieselPriceChange(value: string): void {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) this.calcDieselPrice.set(Math.min(200, Math.max(60, parsed)));
  }

  protected selectTier(trucks: number): void {
    this.selectedTierTrucks.set(trucks);
    this.calcTrucks.set(trucks);
  }

  protected formatMzn(value: number): string {
    return `${this.formatNumber(value, 0)} MZN`;
  }

  protected formatNumber(value: number, maxFractionDigits = 0): string {
    return new Intl.NumberFormat(this.i18n.locale(), { maximumFractionDigits: maxFractionDigits }).format(value);
  }

  protected formatDecimal(value: number, digits = 1): string {
    return new Intl.NumberFormat(this.i18n.locale(), {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(value);
  }
}
