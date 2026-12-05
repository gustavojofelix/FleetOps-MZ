import { Routes } from '@angular/router';

/** Public pages: readable without an account. */
export const legalRoutes: Routes = [
  {
    path: 'terms',
    data: { titleKey: 'legal.terms.title', document: 'terms' },
    loadComponent: () => import('./legal-page/legal-page').then((m) => m.LegalPage),
  },
  {
    path: 'privacy',
    data: { titleKey: 'legal.privacy.title', document: 'privacy' },
    loadComponent: () => import('./legal-page/legal-page').then((m) => m.LegalPage),
  },
];
