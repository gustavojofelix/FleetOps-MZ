import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { createQuery } from '../../../core/data-access/query';
import { InspectionRepository, TripRepository } from '../../../core/data-access/repositories';
import { FORMAT_PIPES } from '../../../core/formatting/format.pipes';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { TranslationService } from '../../../core/i18n/translation.service';
import { Inspection, InspectionItem } from '../../../core/models';
import { EntityDirectory } from '../../../core/services/entity-directory.service';
import { RecordPhotos } from '../../../shared/ui/record-photos/record-photos';
import { StatusBadge } from '../../../shared/ui/status-badge/status-badge';

interface InspectionView {
  inspection: Inspection;
  outcome: 'passed' | 'defects' | 'critical';
  failed: readonly InspectionItem[];
  notApplicable: number;
}

/** Vehicle inspections the driver made for the trip; nothing while there are none. */
@Component({
  selector: 'app-trip-inspections',
  imports: [RouterLink, TranslatePipe, ...FORMAT_PIPES, RecordPhotos, StatusBadge],
  templateUrl: './trip-inspections.html',
  styleUrl: './trip-inspections.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TripInspections {
  readonly tripId = input.required<string>();

  protected readonly directory = inject(EntityDirectory);
  private readonly inspections = inject(InspectionRepository);
  private readonly trips = inject(TripRepository);
  private readonly i18n = inject(TranslationService);

  private readonly query = createQuery(
    () => ({ tripId: this.tripId(), version: this.trips.changes() }),
    ({ tripId }) => this.inspections.listForTrip(tripId),
  );
  protected readonly views = computed<InspectionView[]>(() =>
    (this.query.value() ?? []).map((inspection) => {
      const failed = inspection.items.filter((item) => item.result === 'fail');
      return {
        inspection,
        outcome: inspection.hasSafetyCriticalFailure ? 'critical' : failed.length ? 'defects' : 'passed',
        failed,
        notApplicable: inspection.items.filter((item) => item.result === 'na').length,
      };
    }),
  );

  /** A code this version does not know is shown as it came. */
  protected itemLabel(code: string): string {
    const key = `trips.inspection.items.${code}`;
    return this.i18n.has(key) ? this.i18n.t(key) : code;
  }
}
