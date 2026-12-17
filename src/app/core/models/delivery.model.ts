import { IsoDateTime } from './common.model';

export type DeliveryOutcome = 'full' | 'partial' | 'failed';
export type DeliveryFailureReason = 'receiverAbsent' | 'refusedByReceiver' | 'wrongAddress' | 'siteClosed' | 'documentationIssue' | 'other';

/** Proof of delivery recorded in the Driver app. Evidence: the web application only reads it. */
export interface Delivery {
  readonly id: string;
  readonly tripId: string;
  readonly driverId: string | null;
  readonly outcome: DeliveryOutcome;
  /** Only for a failed delivery. */
  readonly failureReason: DeliveryFailureReason | null;
  readonly receiverName: string;
  readonly receiverRole: string;
  readonly notes: string;
  readonly location: string;
  readonly deliveredAt: IsoDateTime;
  readonly signatureFileName: string | null;
  readonly photoFileNames: readonly string[];
  /** The files that are stored already; the others are still on the driver's phone. */
  readonly receivedFiles: readonly string[];
}
