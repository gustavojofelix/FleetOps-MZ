import { Routes } from '@angular/router';

export default [
  {
    path: '',
    loadComponent: () => import('./platform-shell/platform-shell').then((m) => m.PlatformShell),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'companies' },
      {
        path: 'companies',
        data: { titleKey: 'platform.companies.title' },
        loadComponent: () => import('./companies-page/companies-page').then((m) => m.CompaniesPage),
      },
      {
        path: 'plans',
        data: { titleKey: 'platform.plans.title' },
        loadComponent: () => import('./plans-page/plans-page').then((m) => m.PlansPage),
      },
      {
        path: 'errors',
        data: { titleKey: 'platform.errors.title' },
        loadComponent: () => import('./client-errors-page/client-errors-page').then((m) => m.ClientErrorsPage),
      },
    ],
  },
] satisfies Routes;
