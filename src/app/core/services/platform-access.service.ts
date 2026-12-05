import { Injectable, inject, signal } from '@angular/core';
import { PlatformRepository } from '../data-access/repositories';
import { ErrorLogService } from './error-log.service';

/** Whether the signed-in user administers the platform (asked once; the session ends with a reload). */
@Injectable({ providedIn: 'root' })
export class PlatformAccess {
  private readonly repository = inject(PlatformRepository);
  private readonly errors = inject(ErrorLogService);
  private readonly state = signal(false);
  private loaded: Promise<boolean> | null = null;

  readonly isAdmin = this.state.asReadonly();

  load(): Promise<boolean> {
    this.loaded ??= this.repository.isAdmin().then(
      (admin) => {
        this.state.set(admin);
        return admin;
      },
      (error: unknown) => {
        this.errors.report(error, 'platform.access');
        this.loaded = null;
        return false;
      },
    );
    return this.loaded;
  }
}
