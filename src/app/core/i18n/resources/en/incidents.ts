import type { incidents as source } from '../pt-MZ/incidents';
import { TranslationOf } from '../../translation.types';

export const incidents: TranslationOf<typeof source> = {
  title: 'Incidents',
  subtitle: 'Breakdowns, accidents and other problems reported by drivers.',
  searchPlaceholder: 'Search reference, description or location…',
  empty: {
    title: 'No incidents',
    description: 'What drivers report in the FleetOps Driver app appears here.',
  },
  filters: {
    allStatuses: 'All statuses',
    allSeverities: 'All severities',
    allTypes: 'All types',
  },
  columns: {
    incident: 'Incident',
    occurredAt: 'When',
    vehicle: 'Vehicle and driver',
  },
  fields: {
    status: 'Status',
    severity: 'Severity',
    type: 'Type',
    trip: 'Trip',
    vehicle: 'Vehicle',
    driver: 'Driver',
    description: 'What happened',
    immediateAction: 'Immediate action taken',
    response: 'Message to the driver',
  },
  types: {
    breakdown: 'Breakdown',
    accident: 'Accident',
    delay: 'Delay',
    cargoDamage: 'Cargo damage',
    theft: 'Theft or suspected theft',
    roadObstruction: 'Road obstruction',
    safetyIssue: 'Safety issue',
    other: 'Other',
  },
  severities: {
    low: 'Low',
    medium: 'Medium',
    high: 'High',
    critical: 'Critical',
  },
  status: {
    open: 'Open',
    acknowledged: 'Acknowledged',
    resolved: 'Resolved',
  },
  actions: {
    acknowledge: 'Acknowledge',
    resolve: 'Mark as resolved',
    reopen: 'Reopen',
  },
  respond: {
    titles: {
      open: 'Reopen {reference}',
      acknowledged: 'Acknowledge {reference}',
      resolved: 'Resolve {reference}',
      message: 'Message about {reference}',
    },
    description: 'The driver reads this message in the app, next to the incident.',
    placeholder: 'E.g. The mechanic arrives at 15:00. Stay with the vehicle.',
  },
  detail: {
    report: 'Driver report',
    context: 'Context',
    cannotContinue: 'The driver indicated that the vehicle cannot continue.',
    fromInspection: 'Created automatically by a critical failure in the pre-trip inspection.',
    responseHint: 'Visible to the driver in the app.',
    noResponse: 'No message has been sent yet.',
    noTrip: 'Not linked to a trip',
    received: 'Reached the office',
    acknowledged: 'Acknowledged',
    resolved: 'Resolved',
    notFound: 'Incident not found',
  },
  toasts: {
    saved: 'Incident {reference} updated.',
  },
};
