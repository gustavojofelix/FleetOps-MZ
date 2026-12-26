import { roleHasPermission } from '../core/domain/permissions';
import { UserRole } from '../core/models';
import { NAVIGATION, visibleNavigation } from './navigation';

const menuOf = (role: UserRole) => visibleNavigation((permission) => roleHasPermission(role, permission)).flatMap((section) => section.items.map((item) => item.path));
const everything = NAVIGATION.flatMap((section) => section.items.map((item) => item.path));
const hiddenFrom = (role: UserRole) => everything.filter((path) => !menuOf(role).includes(path));

describe('sidebar menu', () => {
  it('shows everything to the owner and administrators', () => {
    expect(menuOf('owner')).toEqual(everything);
    expect(menuOf('admin')).toEqual(everything);
  });

  it('hides from the other roles what their permissions do not cover', () => {
    expect(hiddenFrom('fleet_manager')).toEqual(['/users', '/audit', '/settings']);
    expect(hiddenFrom('dispatcher')).toEqual(['/reports', '/documents', '/users', '/audit', '/settings']);
    expect(hiddenFrom('finance')).toEqual(['/documents', '/users', '/audit', '/settings']);
    expect(hiddenFrom('viewer')).toEqual(['/documents', '/users', '/audit', '/settings']);
  });

  it('leaves out sections without any screen', () => {
    const sections = visibleNavigation(() => false);
    expect(sections.flatMap((section) => section.items.map((item) => item.path))).toEqual(['/dashboard', '/notifications']);
    expect(sections.every((section) => section.items.length > 0)).toBe(true);
  });
});
