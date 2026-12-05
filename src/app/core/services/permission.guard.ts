import { inject } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { CanActivateFn, Router } from '@angular/router';
import { filter, firstValueFrom } from 'rxjs';
import { Permission } from '../models';
import { EntityDirectory } from './entity-directory.service';
import { PermissionService } from './permission.service';

/**
 * Keeps a screen for the roles that have the permission; others go back to the dashboard.
 * A convenience only: the database refuses the data to anyone else (RLS).
 */
export function permissionGuard(permission: Permission): CanActivateFn {
  return async () => {
    const permissions = inject(PermissionService);
    const router = inject(Router);
    // The role comes from the members list: wait for it before deciding.
    const loaded = toObservable(inject(EntityDirectory).loading).pipe(filter((loading) => !loading));
    await firstValueFrom(loaded);
    return permissions.can(permission) ? true : router.createUrlTree(['/dashboard']);
  };
}
