import { Routes } from '@angular/router';

export default [
  {
    path: '',
    loadComponent: () => import('./platform-shell/platform-shell').then((m) => m.PlatformShell),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'errors' },
      {
        path: 'errors',
        data: { titleKey: 'platform.errors.title' },
        loadComponent: () => import('./client-errors-page/client-errors-page').then((m) => m.ClientErrorsPage),
      },
    ],
  },
] satisfies Routes;
