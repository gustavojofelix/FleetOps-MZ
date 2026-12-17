import { IsoDateTime } from './common.model';

export type IncidentReportType = 'breakdown' | 'accident' | 'delay' | 'cargoDamage' | 'theft' | 'roadObstruction' | 'safetyIssue' | 'other';
export type IncidentReportSeverity = 'low' | 'medium' | 'high' | 'critical';
export type IncidentStatus = 'open' | 'acknowledged' | 'resolved';

export const INCIDENT_REPORT_TYPES: readonly IncidentReportType[] = ['breakdown', 'accident', 'delay', 'cargoDamage', 'theft', 'roadObstruction', 'safetyIssue', 'other'];
export const INCIDENT_REPORT_SEVERITIES: readonly IncidentReportSeverity[] = ['low', 'medium', 'high', 'critical'];
export const INCIDENT_STATUSES: readonly IncidentStatus[] = ['open', 'acknowledged', 'resolved'];

/**
 * Reported by a driver in the Driver app (not `DriverIncident`, the history the office keeps of a
 * driver). The company changes only the status and its answer.
 */
export interface Incident {
  readonly id: string;
  readonly reference: string;
  readonly tripId: string | null;
  readonly vehicleId: string | null;
  readonly driverId: string | null;
  readonly type: IncidentReportType;
  readonly severity: IncidentReportSeverity;
  readonly description: string;
  readonly immediateAction: string;
  readonly location: string;
  readonly occurredAt: IsoDateTime;
  /** The driver cannot continue. */
  readonly stopsTrip: boolean;
  /** `inspection`: created by a safety-critical failure of an inspection. */
  readonly source: 'driver' | 'inspection';
  readonly inspectionId: string | null;
  readonly photoFileNames: readonly string[];
  /** The photos that are stored already; the others are still on the driver's phone. */
  readonly receivedFiles: readonly string[];
  readonly status: IncidentStatus;
  /** What the office answered; the driver reads it in the app. */
  readonly response: string;
  readonly acknowledgedAt: IsoDateTime | null;
  readonly acknowledgedByName: string;
  readonly resolvedAt: IsoDateTime | null;
  readonly resolvedByName: string;
  readonly createdAt: IsoDateTime;
}
