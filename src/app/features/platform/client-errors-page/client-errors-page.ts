import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { createQuery } from '../../../core/data-access/query';
import { PlatformRepository } from '../../../core/data-access/repositories';
import { FORMAT_PIPES } from '../../../core/formatting/format.pipes';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { TranslationService } from '../../../core/i18n/translation.service';
import { ErrorLogService } from '../../../core/services/error-log.service';
import { ConfirmService } from '../../../shared/ui/confirm-dialog/confirm.service';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { Icon } from '../../../shared/ui/icon/icon';
import { PageHeader } from '../../../shared/ui/page-header/page-header';
import { Pagination } from '../../../shared/ui/pagination/pagination';
import { TableSkeleton } from '../../../shared/ui/table-skeleton/table-skeleton';
import { ToastService } from '../../../shared/ui/toast/toast.service';
import { createListState } from '../../../shared/utils/list-state';

/** Days of errors kept by "clear older". */
const KEEP_DAYS = 30;

/** Errors raised in the browsers of every company (platform administrators only). */
@Component({
  selector: 'app-client-errors-page',
  imports: [TranslatePipe, ...FORMAT_PIPES, PageHeader, Pagination, EmptyState, TableSkeleton, Icon],
  templateUrl: './client-errors-page.html',
  styleUrl: './client-errors-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClientErrorsPage {
  private readonly repository = inject(PlatformRepository);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(TranslationService);
  private readonly errors = inject(ErrorLogService);

  protected readonly keepDays = KEEP_DAYS;
  protected readonly list = createListState({ pageSize: 25 });
  protected readonly expanded = signal<string | null>(null);
  protected readonly clearing = signal(false);

  protected readonly query = createQuery(
    () => ({ page: this.list.page(), pageSize: this.list.pageSize() }),
    ({ page, pageSize }) => this.repository.clientErrors(page, pageSize),
  );

  protected toggle(id: string): void {
    this.expanded.update((current) => (current === id ? null : id));
  }

  /** Deletes everything (`olderThanDays` 0) or what is older than the retention period. */
  protected async clear(olderThanDays: number): Promise<void> {
    const confirmed = await this.confirm.ask({
      title: this.i18n.t(olderThanDays ? 'platform.errors.confirm.olderTitle' : 'platform.errors.confirm.allTitle', { days: olderThanDays }),
      message: this.i18n.t('platform.errors.confirm.message'),
      confirmLabel: this.i18n.t('common.actions.delete'),
      tone: 'danger',
    });
    if (!confirmed) return;
    this.clearing.set(true);
    try {
      const count = await this.repository.clearClientErrors(olderThanDays);
      this.toast.success(this.i18n.t('platform.errors.cleared', { count }));
      this.list.page.set(1);
      this.query.reload();
    } catch (error) {
      this.errors.report(error, 'platform.errors.clear');
      this.toast.error(this.i18n.t('common.toasts.error'));
    } finally {
      this.clearing.set(false);
    }
  }
}
