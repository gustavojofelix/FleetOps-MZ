import { IsoDateTime } from './common.model';

export type AuditAction = 'insert' | 'update' | 'delete';
export const AUDIT_ACTIONS: readonly AuditAction[] = ['insert', 'update', 'delete'];

/** Tables whose changes are recorded (migration `audit_log`). */
export type AuditTable =
  | 'vehicles'
  | 'drivers'
  | 'trailers'
  | 'customers'
  | 'routes'
  | 'trips'
  | 'incidents'
  | 'fuel_records'
  | 'expenses'
  | 'maintenance_records'
  | 'documents'
  | 'organization_members'
  | 'exchange_rates'
  | 'organizations';

export const AUDIT_TABLES: readonly AuditTable[] = [
  'trips',
  'incidents',
  'vehicles',
  'drivers',
  'trailers',
  'customers',
  'routes',
  'fuel_records',
  'expenses',
  'maintenance_records',
  'documents',
  'organization_members',
  'exchange_rates',
  'organizations',
];

export interface AuditFieldChange {
  /** Column name in the database. */
  field: string;
  old: unknown;
  new: unknown;
}

/** One recorded change. Written by the database only. */
export interface AuditEntry {
  id: string;
  table: AuditTable;
  recordId: string | null;
  /** Plate, reference or name of the record when it was changed. */
  recordLabel: string;
  action: AuditAction;
  changedAt: IsoDateTime;
  /** Member who made the change; null for changes made outside the app. */
  memberId: string | null;
  memberName: string;
  /** Columns that changed (updates only). */
  changes: AuditFieldChange[];
}
