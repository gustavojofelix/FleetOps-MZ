import { roleHasPermission } from '../core/domain/permissions';
import { UserRole } from '../core/models';
import { routes } from '../app.routes';
import { NAVIGATION, visibleNavigation } from './navigation';

const menuOf = (role: UserRole) => visibleNavigation((permission) => roleHasPermission(role, permission)).flatMap((section) => section.items.map((item) => item.path));
const everything = NAVIGATION.flatMap((section) => section.items.map((item) => item.path));
const hiddenFrom = (role: UserRole) => everything.filter((path) => !menuOf(role).includes(path));

/** The permission each route asks for; null when it has no guard. */
const guardOf = (path: string) => (routes.find((route) => route.component)?.children ?? []).find((route) => `/${route.path}` === path)?.data?.['permission'] ?? null;

describe('sidebar menu', () => {
  it('asks for the same permission as the address of the screen', () => {
    for (const item of NAVIGATION.flatMap((section) => section.items)) expect(guardOf(item.path), item.path).toBe(item.permission ?? null);
  });

  it('shows everything to the owner and administrators', () => {
    expect(menuOf('owner')).toEqual(everything);
    expect(menuOf('admin')).toEqual(everything);
  });

  it('hides from the other roles what their permissions do not cover', () => {
    expect(hiddenFrom('fleet_manager')).toEqual(['/users', '/audit']);
    expect(hiddenFrom('dispatcher')).toEqual(['/fuel', '/expenses', '/profitability', '/reports', '/users', '/audit']);
    expect(hiddenFrom('finance')).toEqual(['/users', '/audit']);
    expect(hiddenFrom('viewer')).toEqual(['/users', '/audit']);
  });

  it('leaves out sections without any screen', () => {
    const sections = visibleNavigation(() => false);
    expect(sections.flatMap((section) => section.items.map((item) => item.path))).toEqual(['/dashboard', '/notifications', '/settings']);
    expect(sections.every((section) => section.items.length > 0)).toBe(true);
  });
});
