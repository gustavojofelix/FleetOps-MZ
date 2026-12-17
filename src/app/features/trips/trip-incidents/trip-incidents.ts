import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { createQuery } from '../../../core/data-access/query';
import { IncidentRepository, TripRepository } from '../../../core/data-access/repositories';
import { FORMAT_PIPES } from '../../../core/formatting/format.pipes';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { StatusBadge } from '../../../shared/ui/status-badge/status-badge';

/** Incidents reported during the trip; nothing while there are none. */
@Component({
  selector: 'app-trip-incidents',
  imports: [RouterLink, TranslatePipe, ...FORMAT_PIPES, StatusBadge],
  template: `
    @if (incidents().length) {
      <section class="card">
        <header class="card__header">
          <h2 class="card__title">{{ 'incidents.title' | t }}</h2>
        </header>
        <div class="card__body stack">
          @for (incident of incidents(); track incident.id) {
            <article>
              <p class="head">
                <a class="strong" [routerLink]="['/incidents', incident.id]">{{ 'incidents.types.' + incident.type | t }}</a>
                <app-status-badge kind="incidentSeverity" [value]="incident.severity" />
                <app-status-badge kind="incident" [value]="incident.status" />
                <span class="muted text-sm">{{ incident.occurredAt | fmtDate: 'datetime' }}</span>
              </p>
              <p class="text-sm">{{ incident.description }}</p>
            </article>
          }
        </div>
      </section>
    }
  `,
  styles: `
    .head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TripIncidents {
  readonly tripId = input.required<string>();

  private readonly repository = inject(IncidentRepository);
  private readonly trips = inject(TripRepository);

  private readonly query = createQuery(
    () => ({ tripId: this.tripId(), versions: [this.trips.changes(), this.repository.changes()] }),
    ({ tripId }) => this.repository.list({ tripId }),
  );
  protected readonly incidents = computed(() => this.query.value()?.items ?? []);
}
