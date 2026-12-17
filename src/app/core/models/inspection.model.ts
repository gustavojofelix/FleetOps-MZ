import { IsoDateTime } from './common.model';

export interface InspectionItem {
  /** Labelled by `trips.inspection.items.<code>`; a newer Driver app may send codes unknown here. */
  readonly code: string;
  readonly category: string;
  readonly safetyCritical: boolean;
  readonly result: 'pass' | 'fail' | 'na';
  readonly notes: string;
  readonly photoFileNames: readonly string[];
}

/** Vehicle checklist filled in by the driver. Evidence: the web application only reads it. */
export interface Inspection {
  readonly id: string;
  readonly tripId: string | null;
  readonly vehicleId: string | null;
  readonly trailerId: string | null;
  readonly driverId: string | null;
  readonly submittedAt: IsoDateTime;
  readonly odometerKm: number;
  readonly items: readonly InspectionItem[];
  readonly generalNotes: string;
  readonly hasSafetyCriticalFailure: boolean;
  readonly incidentId: string | null;
  /** The photos of all items. */
  readonly photoFileNames: readonly string[];
  readonly receivedFiles: readonly string[];
}
