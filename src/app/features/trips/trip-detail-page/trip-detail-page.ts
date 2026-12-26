import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { createQuery } from '../../../core/data-access/query';
import { AnalyticsRepository, DocumentRepository, ExpenseRepository, FuelRepository, TripRepository } from '../../../core/data-access/repositories';
import { COST_BUCKETS } from '../../../core/domain/profitability';
import { allowedTransitions, delayHours } from '../../../core/domain/trip-rules';
import { CurrencyService } from '../../../core/formatting/currency.service';
import { FORMAT_PIPES } from '../../../core/formatting/format.pipes';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { TranslationService } from '../../../core/i18n/translation.service';
import { DriverAction, Trip, TripEvent } from '../../../core/models';
import { ClockService } from '../../../core/services/clock.service';
import { EntityDirectory } from '../../../core/services/entity-directory.service';
import { Dropdown, DropdownTrigger } from '../../../shared/ui/dropdown/dropdown';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { ExpiryBadge } from '../../../shared/ui/expiry-badge/expiry-badge';
import { Icon } from '../../../shared/ui/icon/icon';
import { IconName } from '../../../shared/ui/icon/icon-registry';
import { Money } from '../../../shared/ui/money/money';
import { Breadcrumb, PageHeader } from '../../../shared/ui/page-header/page-header';
import { SimulatedNotice } from '../../../shared/ui/simulated-notice/simulated-notice';
import { StatusBadge } from '../../../shared/ui/status-badge/status-badge';
import { ToastService } from '../../../shared/ui/toast/toast.service';
import { TooltipDirective } from '../../../shared/ui/tooltip/tooltip.directive';
import { ProofOfDelivery } from '../proof-of-delivery/proof-of-delivery';
import { TripIncidents } from '../trip-incidents/trip-incidents';
import { TripLocation } from '../trip-location/trip-location';
import { TripInspections } from '../trip-inspections/trip-inspections';
import { TripActions } from '../trip-actions.service';
import { isTripEditable } from '../trip-filters';
import { TripRevenueDialog } from '../trip-revenue-dialog/trip-revenue-dialog';
import { TripNoteDialog } from '../trip-note-dialog/trip-note-dialog';
import { TripStatusDialog } from '../trip-status-dialog/trip-status-dialog';
import { CanDirective } from '../../../shared/ui/can/can.directive';

/** What the driver recorded that did not go as planned. */
const WARNING_ACTIONS: ReadonlySet<DriverAction> = new Set(['decline', 'deliver_failed', 'inspection_failed', 'incident']);

type MarkerTone = 'accent' | 'warning' | 'danger' | 'success' | null;

interface TimelineView {
  event: TripEvent;
  icon: IconName;
  tone: MarkerTone;
  highlight: boolean;
}

const EVENT_ICONS: Record<TripEvent['type'], IconName> = {
  created: 'plus',
  status_change: 'refresh',
  checkpoint: 'map-pin',
  border_crossing: 'flag',
  note: 'file-text',
  delay: 'triangle-alert',
};

@Component({
  selector: 'app-trip-detail-page',
  imports: [
    RouterLink,
    TranslatePipe,
    ...FORMAT_PIPES,
    PageHeader,
    StatusBadge,
    ExpiryBadge,
    EmptyState,
    Icon,
    Money,
    SimulatedNotice,
    Dropdown,
    DropdownTrigger,
    TooltipDirective,
    ProofOfDelivery,
    TripIncidents,
    TripLocation,
    TripInspections,
    TripStatusDialog,
    TripNoteDialog,
    TripRevenueDialog,
    CanDirective,
  ],
  templateUrl: './trip-detail-page.html',
  styleUrl: './trip-detail-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TripDetailPage {
  /** Route param, bound by the router. */
  readonly id = input.required<string>();

  protected readonly directory = inject(EntityDirectory);
  private readonly analytics = inject(AnalyticsRepository);
  private readonly tripRepo = inject(TripRepository);
  private readonly fuelRepo = inject(FuelRepository);
  private readonly expenseRepo = inject(ExpenseRepository);
  private readonly documentRepo = inject(DocumentRepository);
  private readonly currency = inject(CurrencyService);
  private readonly clock = inject(ClockService);
  private readonly actions = inject(TripActions);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(TranslationService);

  protected readonly buckets = COST_BUCKETS;
  protected readonly statusTarget = signal<Trip | null>(null);
  protected readonly noteTarget = signal<Trip | null>(null);
  protected readonly revenueTarget = signal<Trip | null>(null);

  private readonly tripQuery = createQuery(
    () => ({ id: this.id(), version: this.tripRepo.changes() }),
    async ({ id }) => (await this.tripRepo.getById(id)) ?? null,
  );
  protected readonly trip = computed(() => this.tripQuery.value() ?? undefined);
  protected readonly loading = computed(() => this.tripQuery.initialLoading() || this.directory.loading());
  protected readonly vehicle = computed(() => this.directory.vehicle(this.trip()?.vehicleId));
  protected readonly driver = computed(() => this.directory.driver(this.trip()?.driverId));
  protected readonly trailer = computed(() => this.directory.trailer(this.trip()?.trailerId));
  protected readonly customer = computed(() => this.directory.customer(this.trip()?.customerId));
  protected readonly route = computed(() => this.directory.routeById().get(this.trip()?.routeId ?? ''));
  /** Margin of the trip; recalculated when the trip or one of its costs changes. */
  private readonly profitQuery = createQuery(
    () => ({ id: this.id(), versions: [this.tripRepo.changes(), this.fuelRepo.changes(), this.expenseRepo.changes()] }),
    async ({ id }) => (await this.analytics.tripProfitability({ tripIds: [id] }))[0] ?? null,
  );
  protected readonly profit = computed(() => this.profitQuery.value() ?? undefined);

  protected readonly canEdit = computed(() => {
    const trip = this.trip();
    return !!trip && isTripEditable(trip.status);
  });
  protected readonly transitions = computed(() => {
    const trip = this.trip();
    return trip ? allowedTransitions(trip.status) : [];
  });
  protected readonly crossBorder = computed(() => {
    const trip = this.trip();
    return !!trip && (trip.origin.country !== trip.destination.country || !!this.route()?.crossBorder);
  });

  protected readonly delay = computed(() => {
    const trip = this.trip();
    return trip ? delayHours(trip, this.clock.now()) : 0;
  });

  protected readonly breadcrumbs = computed<Breadcrumb[]>(() => [
    { label: 'trips.detail.backToList', link: '/trips', translate: true },
    { label: this.trip()?.reference ?? '…' },
  ]);

  protected readonly timeline = computed<TimelineView[]>(() =>
    [...(this.trip()?.timeline ?? [])]
      .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
      .map((event) => ({ event, icon: EVENT_ICONS[event.type], tone: this.toneOf(event), highlight: event.type === 'border_crossing' })),
  );

  private readonly fuelQuery = createQuery(
    () => ({ tripId: this.id(), version: this.fuelRepo.changes() }),
    ({ tripId }) => this.fuelRepo.list({ tripId, sort: { field: 'timestamp', direction: 'asc' } }),
  );
  protected readonly fuelRecords = computed(() => this.fuelQuery.value()?.items ?? []);

  private readonly expensesQuery = createQuery(
    () => ({ tripId: this.id(), version: this.expenseRepo.changes() }),
    ({ tripId }) => this.expenseRepo.list({ tripId, sort: { field: 'date', direction: 'asc' } }),
  );
  protected readonly expenses = computed(() => this.expensesQuery.value()?.items ?? []);

  protected readonly costTotals = computed(() => {
    const reporting = this.currency.reporting();
    const fuel = this.fuelRecords().map((record) => record.totalAmount);
    const counted = this.expenses().filter((expense) => expense.approvalStatus !== 'rejected');
    const expenses = counted.map((expense) => expense.amount);
    const fuelTotal = this.currency.sumToReporting(fuel);
    const expensesTotal = this.currency.sumToReporting(expenses);
    return {
      fuel: fuelTotal,
      expenses: expensesTotal,
      total: Math.round((fuelTotal + expensesTotal) * 100) / 100,
      mixed: [...fuel, ...expenses].some((money) => money.currency !== reporting),
      hasRejected: counted.length !== this.expenses().length,
    };
  });

  private readonly documentsQuery = createQuery(
    () => ({ entityId: this.id(), version: this.documentRepo.changes() }),
    ({ entityId }) => this.documentRepo.list({ entityType: 'trip', entityId, sort: { field: 'issueDate', direction: 'asc' } }),
  );
  protected readonly documents = computed(() => this.documentsQuery.value()?.items ?? []);

  protected openEdit(trip: Trip): void {
    if (!isTripEditable(trip.status)) {
      this.toast.warning(this.i18n.t('trips.toasts.cannotEdit'));
      return;
    }
    void this.router.navigate(['/trips', trip.id, 'edit']);
  }

  protected async remove(trip: Trip): Promise<void> {
    if (await this.actions.remove(trip)) void this.router.navigate(['/trips']);
  }

  private toneOf(event: TripEvent): MarkerTone {
    if (event.type === 'delay' || event.status === 'delayed' || (event.driverAction && WARNING_ACTIONS.has(event.driverAction))) return 'warning';
    if (event.type === 'border_crossing') return 'accent';
    if (event.status === 'cancelled') return 'danger';
    if (event.status === 'delivered' || event.status === 'completed') return 'success';
    if (event.type === 'created' || event.type === 'status_change') return 'accent';
    return null;
  }
}
