import { FileStorage } from '../../core/backend/file-storage';
import { Injectable, inject } from '@angular/core';
import { createQuery } from '../../core/data-access/query';
import { EntityInput, TRIP_OPTIONS_LIMIT } from '../../core/data-access/query.model';
import { DocumentRepository, TripRepository } from '../../core/data-access/repositories';
import { expiryStatus } from '../../core/domain/document-status';
import { addDays, daysBetween } from '../../core/formatting/date-utils';
import { TranslationService } from '../../core/i18n/translation.service';
import { DocumentStatus, DocumentType, EntityType, FleetDocument, IsoDate } from '../../core/models';
import { ClockService } from '../../core/services/clock.service';
import { EntityDirectory } from '../../core/services/entity-directory.service';
import { CompanySettingsService } from '../../core/state/company-settings.service';
import { ErrorLogService } from '../../core/services/error-log.service';

export type DocumentInput = EntityInput<FleetDocument>;

export interface EntityOption {
  id: string;
  label: string;
}

const DEFAULT_VALIDITY_DAYS = 365;

/** Document register workflows (references, renewal proposals, entity look-ups). */
@Injectable({ providedIn: 'root' })
export class DocumentsFacade {
  private readonly errors = inject(ErrorLogService);
  private readonly files = inject(FileStorage);
  private readonly repository = inject(DocumentRepository);
  private readonly directory = inject(EntityDirectory);
  private readonly trips = inject(TripRepository);
  /** The most recent trips, offered when a document is linked to a trip. */
  private readonly recentTrips = createQuery(
    () => this.trips.changes(),
    () => this.trips.list({ page: 1, pageSize: TRIP_OPTIONS_LIMIT, withTimeline: false }),
  );
  private readonly settings = inject(CompanySettingsService);
  private readonly clock = inject(ClockService);
  private readonly i18n = inject(TranslationService);

  /** Status with the company's warning window (not the 30-day default). */
  statusOf(document: Pick<FleetDocument, 'expiryDate'>): DocumentStatus {
    return expiryStatus(document.expiryDate, this.clock.today(), this.settings.expiryWarningDays());
  }

  save(id: string | null, input: DocumentInput): Promise<FleetDocument> {
    return id ? this.repository.update(id, input) : this.repository.create(input);
  }

  async delete(document: FleetDocument): Promise<void> {
    await this.repository.delete(document.id);
    await this.files.removeAll('documents', document.id).catch((error) => this.errors.report(error, 'documents.removeFiles'));
  }

  /** Short-lived link to the stored file (null when there is no file). */
  fileUrl(document: FleetDocument): Promise<string | null> {
    return document.fileName ? this.files.openUrl('documents', document.id) : Promise.resolve(null);
  }

  /** Records a document can be linked to, by entity type. */
  entityOptions(entityType: EntityType): EntityOption[] {
    const byLabel = (a: EntityOption, b: EntityOption) => a.label.localeCompare(b.label);
    switch (entityType) {
      case 'vehicle':
        return this.directory
          .vehicles()
          .map((v) => ({ id: v.id, label: `${v.plateNumber} · ${v.fleetNumber}` }))
          .sort(byLabel);
      case 'driver':
        return this.directory
          .drivers()
          .map((d) => ({ id: d.id, label: `${d.firstName} ${d.lastName}` }))
          .sort(byLabel);
      case 'trailer':
        return this.directory
          .trailers()
          .map((t) => ({ id: t.id, label: t.plateNumber }))
          .sort(byLabel);
      case 'trip':
        return (this.recentTrips.value()?.items ?? [])
          .map((t) => ({ id: t.id, label: `${t.reference} · ${this.directory.routeLabel(t)}` }))
          .sort((a, b) => b.label.localeCompare(a.label));
      case 'customer':
        return this.directory
          .customers()
          .map((c) => ({ id: c.id, label: c.name }))
          .sort(byLabel);
    }
  }

  /** "Seguro — ABL-564-SF", the convention used by the existing register. */
  suggestTitle(type: DocumentType, entityType: EntityType, entityId: string | null): string {
    const typeLabel = this.i18n.t(`documents.types.${type}`);
    if (!entityId) return typeLabel;
    const entity = this.directory.entityLabel(entityType, entityId);
    return entity === '—' ? typeLabel : `${typeLabel} — ${entity}`;
  }

  /**
   * Proposed dates for a renewal: issued today, valid for as long as the previous document,
   * counted from the previous expiry when it is still in the future.
   */
  renewalDates(document: FleetDocument): { issueDate: IsoDate; expiryDate: IsoDate | null } {
    const today = this.clock.today();
    if (!document.expiryDate) return { issueDate: today, expiryDate: null };
    const duration = daysBetween(document.issueDate, document.expiryDate);
    const validity = duration > 0 ? duration : DEFAULT_VALIDITY_DAYS;
    const start = document.expiryDate > today ? document.expiryDate : today;
    return { issueDate: today, expiryDate: addDays(start, validity) };
  }
}
