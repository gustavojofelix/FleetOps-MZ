import { IsoDateTime } from './common.model';

/** Where a driver was on the road, shared from the Driver app. Kept for 90 days. */
export interface TripPosition {
  readonly id: string;
  readonly tripId: string;
  readonly driverId: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly accuracyM: number;
  readonly speedKmh: number | null;
  readonly headingDeg: number | null;
  /** When the phone was there; it can arrive much later. */
  readonly recordedAt: IsoDateTime;
}
