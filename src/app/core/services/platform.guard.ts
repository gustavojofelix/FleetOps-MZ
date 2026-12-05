import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { PlatformAccess } from './platform-access.service';

/**
 * Keeps the platform area for platform administrators. A convenience only: every platform
 * function checks the caller in the database.
 */
export const platformGuard: CanActivateFn = async () => {
  const access = inject(PlatformAccess);
  const router = inject(Router);
  return (await access.load()) ? true : router.createUrlTree(['/dashboard']);
};
