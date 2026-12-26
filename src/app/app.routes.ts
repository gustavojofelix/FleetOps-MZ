import { Routes } from '@angular/router';
import { authRoutes, platformGuards, shellGuards } from './core/backend/backend';
import { legalRoutes } from './features/legal/legal.routes';
import { permissionGuard } from './core/services/permission.guard';
import { Shell } from './layout/shell/shell';

/** Every feature is lazy-loaded; `data.titleKey` drives the top bar and the document title, `data.permission` who may open it. */
export const routes: Routes = [
  // Public landing page.
  {
    path: '',
    pathMatch: 'full',
    data: { titleKey: 'landing.meta.title' },
    loadComponent: () => import('./features/landing/landing-page/landing-page').then((m) => m.LandingPage),
  },
  // Sign-in / onboarding (Supabase build only; empty in the demo).
  ...authRoutes,
  // Terms of use and privacy policy: public.
  ...legalRoutes,
  // Platform administration (the company that runs FleetOps), outside the company shell.
  {
    path: 'platform',
    canActivate: platformGuards,
    data: { titleKey: 'platform.title' },
    loadChildren: () => import('./features/platform/platform.routes'),
  },
  {
    path: '',
    component: Shell,
    canActivate: shellGuards,
    children: [
      { path: 'dashboard', data: { titleKey: 'navigation.dashboard' }, loadChildren: () => import('./features/dashboard/dashboard.routes') },
      {
        path: 'vehicles',
        data: { titleKey: 'navigation.vehicles', permission: 'fleet.view' },
        canActivate: [permissionGuard],
        loadChildren: () => import('./features/vehicles/vehicles.routes'),
      },
      {
        path: 'drivers',
        data: { titleKey: 'navigation.drivers', permission: 'fleet.view' },
        canActivate: [permissionGuard],
        loadChildren: () => import('./features/drivers/drivers.routes'),
      },
      {
        path: 'trailers',
        data: { titleKey: 'navigation.trailers', permission: 'fleet.view' },
        canActivate: [permissionGuard],
        loadChildren: () => import('./features/trailers/trailers.routes'),
      },
      {
        path: 'trips',
        data: { titleKey: 'navigation.trips', permission: 'trips.view' },
        canActivate: [permissionGuard],
        loadChildren: () => import('./features/trips/trips.routes'),
      },
      {
        path: 'dispatch',
        data: { titleKey: 'navigation.dispatch', permission: 'trips.view' },
        canActivate: [permissionGuard],
        loadChildren: () => import('./features/dispatch/dispatch.routes'),
      },
      {
        path: 'incidents',
        data: { titleKey: 'navigation.incidents', permission: 'trips.view' },
        canActivate: [permissionGuard],
        loadChildren: () => import('./features/incidents/incidents.routes'),
      },
      {
        path: 'customers',
        data: { titleKey: 'navigation.customers', permission: 'trips.view' },
        canActivate: [permissionGuard],
        loadChildren: () => import('./features/customers/customers.routes'),
      },
      {
        path: 'fuel',
        data: { titleKey: 'navigation.fuel', permission: 'costs.view' },
        canActivate: [permissionGuard],
        loadChildren: () => import('./features/fuel/fuel.routes'),
      },
      {
        path: 'expenses',
        data: { titleKey: 'navigation.expenses', permission: 'costs.view' },
        canActivate: [permissionGuard],
        loadChildren: () => import('./features/expenses/expenses.routes'),
      },
      {
        path: 'maintenance',
        data: { titleKey: 'navigation.maintenance', permission: 'fleet.view' },
        canActivate: [permissionGuard],
        loadChildren: () => import('./features/maintenance/maintenance.routes'),
      },
      {
        path: 'profitability',
        data: { titleKey: 'navigation.profitability', permission: 'revenue.view' },
        canActivate: [permissionGuard],
        loadChildren: () => import('./features/profitability/profitability.routes'),
      },
      {
        path: 'reports',
        data: { titleKey: 'navigation.reports', permission: 'reports.view' },
        canActivate: [permissionGuard],
        loadChildren: () => import('./features/reports/reports.routes'),
      },
      {
        path: 'documents',
        data: { titleKey: 'navigation.documents', permission: 'documents.view' },
        canActivate: [permissionGuard],
        loadChildren: () => import('./features/documents/documents.routes'),
      },
      { path: 'notifications', data: { titleKey: 'navigation.notifications' }, loadChildren: () => import('./features/notifications/notifications.routes') },
      {
        path: 'users',
        data: { titleKey: 'navigation.users', permission: 'users.manage' },
        canActivate: [permissionGuard],
        loadChildren: () => import('./features/users/users.routes'),
      },
      {
        path: 'audit',
        data: { titleKey: 'navigation.audit', permission: 'settings.manage' },
        canActivate: [permissionGuard],
        loadChildren: () => import('./features/audit/audit.routes'),
      },
      { path: 'settings', data: { titleKey: 'navigation.settings' }, loadChildren: () => import('./features/settings/settings.routes') },
      { path: '**', data: { titleKey: 'shell.notFound.title' }, loadComponent: () => import('./layout/not-found/not-found-page').then((m) => m.NotFoundPage) },
    ],
  },
];
