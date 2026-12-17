import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { createQuery } from '../../../core/data-access/query';
import { AuditRepository } from '../../../core/data-access/repositories';
import { FORMAT_PIPES } from '../../../core/formatting/format.pipes';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { TranslationService } from '../../../core/i18n/translation.service';
import { AUDIT_ACTIONS, AUDIT_TABLES, AuditAction, AuditEntry, AuditFieldChange, AuditTable } from '../../../core/models';
import { ClockService } from '../../../core/services/clock.service';
import { EntityDirectory } from '../../../core/services/entity-directory.service';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { Icon } from '../../../shared/ui/icon/icon';
import { IconName } from '../../../shared/ui/icon/icon-registry';
import { PageHeader } from '../../../shared/ui/page-header/page-header';
import { Pagination } from '../../../shared/ui/pagination/pagination';
import { PeriodFilter } from '../../../shared/ui/period-filter/period-filter';
import { createListState } from '../../../shared/utils/list-state';
import { PeriodSelection, resolvePeriod } from '../../../shared/utils/period';

interface ChangeView {
  label: string;
  old: string;
  new: string;
}

interface EntryView {
  entry: AuditEntry;
  icon: IconName;
  tone: 'success' | 'accent' | 'danger';
  /** Detail page of the record, when it has one and still exists. */
  link: string[] | null;
  changes: ChangeView[];
  hiddenChanges: number;
}

const ACTION_VIEW: Record<AuditAction, { icon: IconName; tone: EntryView['tone'] }> = {
  insert: { icon: 'plus', tone: 'success' },
  update: { icon: 'pencil', tone: 'accent' },
  delete: { icon: 'trash', tone: 'danger' },
};

/** Tables whose records have a detail page. */
const DETAIL_PATHS: Partial<Record<AuditTable, string>> = {
  vehicles: '/vehicles',
  drivers: '/drivers',
  trailers: '/trailers',
  customers: '/customers',
  trips: '/trips',
  incidents: '/incidents',
};

/** Columns shown per entry before "and N more". */
const VISIBLE_CHANGES = 6;
const MAX_VALUE_LENGTH = 80;

/** Who changed what and when (Administration → Audit). Owner and admins only. */
@Component({
  selector: 'app-audit-page',
  imports: [RouterLink, TranslatePipe, ...FORMAT_PIPES, PageHeader, PeriodFilter, Pagination, EmptyState, Icon],
  templateUrl: './audit-page.html',
  styleUrl: './audit-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuditPage {
  private readonly repository = inject(AuditRepository);
  private readonly directory = inject(EntityDirectory);
  private readonly i18n = inject(TranslationService);
  private readonly clock = inject(ClockService);

  protected readonly tables = AUDIT_TABLES;
  protected readonly actions = AUDIT_ACTIONS;
  protected readonly skeletonRows = [1, 2, 3, 4, 5, 6];
  protected readonly list = createListState({ pageSize: 25 });
  protected readonly tableFilter = signal<AuditTable | null>(null);
  protected readonly actionFilter = signal<AuditAction | null>(null);
  protected readonly memberFilter = signal<string | null>(null);
  protected readonly period = signal<PeriodSelection>(resolvePeriod('last30Days', this.clock.today()));
  protected readonly expanded = signal<ReadonlySet<string>>(new Set());

  protected readonly query = createQuery(
    () => ({
      table: this.tableFilter(),
      action: this.actionFilter(),
      memberId: this.memberFilter(),
      from: this.period().from,
      to: this.period().to,
      page: this.list.page(),
      pageSize: this.list.pageSize(),
    }),
    (params) => this.repository.list(params),
  );

  protected readonly members = computed(() =>
    this.directory
      .users()
      .map((user) => ({ id: user.id, name: user.fullName || user.email }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  );

  protected readonly hasFilters = computed(() => !!this.tableFilter() || !!this.actionFilter() || !!this.memberFilter());

  protected readonly entries = computed<EntryView[]>(() => {
    this.i18n.revision();
    const expanded = this.expanded();
    return (this.query.value()?.items ?? []).map((entry) => {
      const path = DETAIL_PATHS[entry.table];
      const changes = entry.changes.map((change) => this.changeView(change));
      const visible = expanded.has(entry.id) ? changes : changes.slice(0, VISIBLE_CHANGES);
      return {
        entry,
        ...ACTION_VIEW[entry.action],
        link: path && entry.recordId && entry.action !== 'delete' ? [path, entry.recordId] : null,
        changes: visible,
        hiddenChanges: changes.length - visible.length,
      };
    });
  });

  protected author(entry: AuditEntry): string {
    return this.directory.user(entry.memberId)?.fullName || entry.memberName || this.i18n.t('audit.system');
  }

  protected setTable(event: Event): void {
    this.tableFilter.set(((event.target as HTMLSelectElement).value || null) as AuditTable | null);
    this.list.resetPage();
  }

  protected setAction(event: Event): void {
    this.actionFilter.set(((event.target as HTMLSelectElement).value || null) as AuditAction | null);
    this.list.resetPage();
  }

  protected setMember(event: Event): void {
    this.memberFilter.set((event.target as HTMLSelectElement).value || null);
    this.list.resetPage();
  }

  protected setPeriod(period: PeriodSelection): void {
    this.period.set(period);
    this.list.resetPage();
  }

  protected clearFilters(): void {
    this.tableFilter.set(null);
    this.actionFilter.set(null);
    this.memberFilter.set(null);
    this.list.resetPage();
  }

  protected showAll(id: string): void {
    this.expanded.update((current) => new Set(current).add(id));
  }

  private changeView(change: AuditFieldChange): ChangeView {
    const key = `audit.fields.${change.field}`;
    return {
      label: this.i18n.has(key) ? this.i18n.t(key) : change.field.replace(/_/g, ' '),
      old: this.valueText(change.old),
      new: this.valueText(change.new),
    };
  }

  private valueText(value: unknown): string {
    if (value === null || value === undefined || value === '') return this.i18n.t('audit.values.empty');
    if (typeof value === 'boolean') return this.i18n.t(value ? 'common.labels.yes' : 'common.labels.no');
    const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
    return text.length > MAX_VALUE_LENGTH ? `${text.slice(0, MAX_VALUE_LENGTH)}…` : text;
  }
}
