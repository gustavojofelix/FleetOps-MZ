import { IsoDateTime } from './common.model';

/** What the application sends when something fails in the browser. */
export interface ClientErrorReport {
  message: string;
  stack: string;
  /** Where in the application it happened (e.g. `documents.upload`), or `unhandled`. */
  context: string;
  /** Path of the screen, without query string. */
  url: string;
}

/** A stored error, as platform administrators see it. */
export interface ClientError extends ClientErrorReport {
  id: string;
  occurredAt: IsoDateTime;
  appVersion: string;
  userAgent: string;
  organizationName: string;
  userEmail: string;
}
