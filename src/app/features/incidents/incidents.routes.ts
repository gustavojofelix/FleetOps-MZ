import { Routes } from '@angular/router';

export default [
  { path: '', loadComponent: () => import('./incidents-page/incidents-page').then((m) => m.IncidentsPage) },
  { path: ':id', loadComponent: () => import('./incident-detail-page/incident-detail-page').then((m) => m.IncidentDetailPage) },
] satisfies Routes;
