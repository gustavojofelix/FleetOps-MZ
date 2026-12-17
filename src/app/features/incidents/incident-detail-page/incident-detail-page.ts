import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { createQuery } from '../../../core/data-access/query';
import { IncidentRepository, InspectionRepository } from '../../../core/data-access/repositories';
import { FORMAT_PIPES } from '../../../core/formatting/format.pipes';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { TranslationService } from '../../../core/i18n/translation.service';
import { Incident, IncidentStatus } from '../../../core/models';
import { EntityDirectory } from '../../../core/services/entity-directory.service';
import { CanDirective } from '../../../shared/ui/can/can.directive';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { Icon } from '../../../shared/ui/icon/icon';
import { Breadcrumb, PageHeader } from '../../../shared/ui/page-header/page-header';
import { RecordPhotos } from '../../../shared/ui/record-photos/record-photos';
import { StatusBadge } from '../../../shared/ui/status-badge/status-badge';
import { ToastService } from '../../../shared/ui/toast/toast.service';
import { IncidentAnswer, IncidentResponseDialog } from '../incident-response-dialog/incident-response-dialog';

@Component({
  selector: 'app-incident-detail-page',
  imports: [RouterLink, TranslatePipe, ...FORMAT_PIPES, PageHeader, StatusBadge, EmptyState, Icon, RecordPhotos, IncidentResponseDialog, CanDirective],
  templateUrl: './incident-detail-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IncidentDetailPage {
  /** Route param, bound by the router. */
  readonly id = input.required<string>();

  protected readonly directory = inject(EntityDirectory);
  private readonly repository = inject(IncidentRepository);
  private readonly inspections = inject(InspectionRepository);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(TranslationService);

  protected readonly answer = signal<IncidentAnswer | null>(null);
  protected readonly saving = signal(false);

  protected readonly query = createQuery(
    () => ({ id: this.id(), version: this.repository.changes() }),
    async ({ id }) => (await this.repository.getById(id)) ?? null,
  );
  protected readonly incident = computed(() => this.query.value() ?? undefined);
  /** The inspection that raised the incident has the photos of what failed. */
  private readonly inspectionQuery = createQuery(
    () => this.incident()?.inspectionId ?? null,
    async (id) => (id ? ((await this.inspections.getById(id)) ?? null) : null),
  );
  protected readonly inspection = computed(() => this.inspectionQuery.value() ?? null);
  protected readonly breadcrumbs = computed<Breadcrumb[]>(() => [
    { label: 'incidents.title', link: '/incidents', translate: true },
    { label: this.incident()?.reference ?? '…' },
  ]);

  protected open(incident: Incident, status: IncidentStatus): void {
    this.answer.set({ incident, status });
  }

  protected async respond(message: string): Promise<void> {
    const answer = this.answer();
    if (!answer) return;
    this.saving.set(true);
    try {
      await this.repository.respond(answer.incident.id, answer.status, message);
      this.answer.set(null);
      this.toast.success(this.i18n.t('incidents.toasts.saved', { reference: answer.incident.reference }));
    } catch {
      this.toast.error(this.i18n.t('common.toasts.error'));
    } finally {
      this.saving.set(false);
    }
  }
}
