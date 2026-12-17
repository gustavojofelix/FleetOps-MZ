import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { createQuery } from '../../../core/data-access/query';
import { IncidentRepository } from '../../../core/data-access/repositories';
import { FORMAT_PIPES } from '../../../core/formatting/format.pipes';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { INCIDENT_REPORT_SEVERITIES, INCIDENT_STATUSES, INCIDENT_REPORT_TYPES } from '../../../core/models';
import { EntityDirectory } from '../../../core/services/entity-directory.service';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { Icon } from '../../../shared/ui/icon/icon';
import { PageHeader } from '../../../shared/ui/page-header/page-header';
import { Pagination } from '../../../shared/ui/pagination/pagination';
import { StatusBadge } from '../../../shared/ui/status-badge/status-badge';
import { TableSkeleton } from '../../../shared/ui/table-skeleton/table-skeleton';
import { createListState } from '../../../shared/utils/list-state';

const oneOf = <T extends string>(values: readonly T[], value: string | undefined): T | null => values.find((candidate) => candidate === value) ?? null;

/** Incidents reported by drivers, newest first. */
@Component({
  selector: 'app-incidents-page',
  imports: [RouterLink, TranslatePipe, ...FORMAT_PIPES, PageHeader, StatusBadge, EmptyState, Icon, Pagination, TableSkeleton],
  templateUrl: './incidents-page.html',
  styleUrl: './incidents-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IncidentsPage {
  private readonly repository = inject(IncidentRepository);
  private readonly router = inject(Router);
  protected readonly directory = inject(EntityDirectory);

  /** Query params bound by the router. */
  readonly status = input<string | undefined>();
  readonly severity = input<string | undefined>();
  readonly type = input<string | undefined>();

  protected readonly statuses = INCIDENT_STATUSES;
  protected readonly severities = INCIDENT_REPORT_SEVERITIES;
  protected readonly types = INCIDENT_REPORT_TYPES;

  protected readonly list = createListState({ pageSize: 10, sort: { field: 'occurredAt', direction: 'desc' } });
  protected readonly filters = {
    status: linkedSignal(() => oneOf(INCIDENT_STATUSES, this.status())),
    severity: linkedSignal(() => oneOf(INCIDENT_REPORT_SEVERITIES, this.severity())),
    type: linkedSignal(() => oneOf(INCIDENT_REPORT_TYPES, this.type())),
  };

  protected readonly query = createQuery(
    () => ({
      search: this.list.search(),
      status: this.filters.status(),
      severity: this.filters.severity(),
      type: this.filters.type(),
      sort: this.list.sort(),
      page: this.list.page(),
      pageSize: this.list.pageSize(),
      version: this.repository.changes(),
    }),
    (params) => this.repository.list(params),
  );
  protected readonly hasFilters = computed(() => Object.values(this.filters).some((filter) => filter() !== null) || this.list.hasSearch());

  protected setFilter(name: keyof typeof this.filters, event: Event): void {
    const value = (event.target as HTMLSelectElement).value || undefined;
    if (name === 'status') this.filters.status.set(oneOf(INCIDENT_STATUSES, value));
    else if (name === 'severity') this.filters.severity.set(oneOf(INCIDENT_REPORT_SEVERITIES, value));
    else this.filters.type.set(oneOf(INCIDENT_REPORT_TYPES, value));
    this.list.resetPage();
    this.syncUrl();
  }

  protected clearFilters(): void {
    for (const filter of Object.values(this.filters)) filter.set(null);
    this.list.clearSearch();
    this.syncUrl();
  }

  private syncUrl(): void {
    void this.router.navigate([], {
      queryParams: { status: this.filters.status(), severity: this.filters.severity(), type: this.filters.type() },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
}
