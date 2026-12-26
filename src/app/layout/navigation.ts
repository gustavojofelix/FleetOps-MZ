import { Permission } from '../core/models';
import { IconName } from '../shared/ui/icon/icon-registry';

export interface NavItem {
  labelKey: string;
  icon: IconName;
  path: string;
  /**
   * Shown only to roles with this permission (everyone when omitted). Follows what each
   * permission is described to cover in the roles matrix (`users.permissionDescriptions`).
   */
  permission?: Permission;
}

export interface NavSection {
  labelKey: string;
  items: NavItem[];
}

export const NAVIGATION: readonly NavSection[] = [
  {
    labelKey: 'navigation.sections.overview',
    items: [{ labelKey: 'navigation.dashboard', icon: 'dashboard', path: '/dashboard' }],
  },
  {
    labelKey: 'navigation.sections.fleetOperations',
    items: [
      { labelKey: 'navigation.vehicles', icon: 'truck', path: '/vehicles', permission: 'fleet.view' },
      { labelKey: 'navigation.drivers', icon: 'id-card', path: '/drivers', permission: 'fleet.view' },
      { labelKey: 'navigation.trailers', icon: 'container', path: '/trailers', permission: 'fleet.view' },
      { labelKey: 'navigation.trips', icon: 'route', path: '/trips', permission: 'trips.view' },
      { labelKey: 'navigation.dispatch', icon: 'kanban', path: '/dispatch', permission: 'trips.view' },
      { labelKey: 'navigation.incidents', icon: 'siren', path: '/incidents', permission: 'trips.view' },
      { labelKey: 'navigation.customers', icon: 'building', path: '/customers', permission: 'trips.view' },
    ],
  },
  {
    labelKey: 'navigation.sections.fleetCosts',
    items: [
      { labelKey: 'navigation.fuel', icon: 'fuel', path: '/fuel', permission: 'costs.view' },
      { labelKey: 'navigation.expenses', icon: 'receipt', path: '/expenses', permission: 'costs.view' },
      { labelKey: 'navigation.maintenance', icon: 'wrench', path: '/maintenance', permission: 'costs.view' },
      { labelKey: 'navigation.profitability', icon: 'trending-up', path: '/profitability', permission: 'costs.view' },
      { labelKey: 'navigation.reports', icon: 'chart-column', path: '/reports', permission: 'reports.view' },
    ],
  },
  {
    labelKey: 'navigation.sections.administration',
    items: [
      { labelKey: 'navigation.documents', icon: 'file-text', path: '/documents', permission: 'documents.manage' },
      { labelKey: 'navigation.notifications', icon: 'bell', path: '/notifications' },
      { labelKey: 'navigation.users', icon: 'users', path: '/users', permission: 'users.manage' },
      { labelKey: 'navigation.audit', icon: 'history', path: '/audit', permission: 'settings.manage' },
      { labelKey: 'navigation.settings', icon: 'settings', path: '/settings', permission: 'settings.manage' },
    ],
  },
];

/** The menu without the screens the user may not open, nor the sections left empty. */
export function visibleNavigation(allowed: (permission: Permission) => boolean): NavSection[] {
  return NAVIGATION.map((section) => ({
    ...section,
    items: section.items.filter((item) => !item.permission || allowed(item.permission)),
  })).filter((section) => section.items.length > 0);
}
