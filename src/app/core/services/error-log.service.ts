import { ErrorHandler, Injectable, Injector, inject } from '@angular/core';
import { PlatformRepository } from '../data-access/repositories';

/** Errors sent per page load: a broken screen must not flood the log. */
export const MAX_REPORTS_PER_SESSION = 25;

function describe(error: unknown): { message: string; stack: string } {
  if (error instanceof Error) return { message: error.message || error.name, stack: error.stack ?? '' };
  if (typeof error === 'string') return { message: error, stack: '' };
  if (error && typeof error === 'object' && typeof (error as { message?: unknown }).message === 'string') {
    return { message: (error as { message: string }).message, stack: '' };
  }
  try {
    return { message: JSON.stringify(error) ?? String(error), stack: '' };
  } catch {
    return { message: String(error), stack: '' };
  }
}

/**
 * The one place errors go: the browser console and the application's error log (read by platform
 * administrators). The same error is sent once per page load. Never throws.
 */
@Injectable({ providedIn: 'root' })
export class ErrorLogService {
  private readonly injector = inject(Injector);
  private readonly seen = new Set<string>();

  /** `context` says where it happened, e.g. `documents.upload`. */
  report(error: unknown, context = ''): void {
    try {
      console.error(error);
      const { message, stack } = describe(error);
      const key = `${context}|${message}`;
      if (!message || this.seen.has(key) || this.seen.size >= MAX_REPORTS_PER_SESSION) return;
      this.seen.add(key);
      // Resolved late: the repository needs services that may themselves report errors.
      const repository = this.injector.get(PlatformRepository, null);
      repository?.logClientError({ message, stack, context, url: location.pathname }).catch(() => undefined);
    } catch {
      // Reporting an error must never cause another one.
    }
  }
}

/** Sends what nobody caught (template errors, rejected promises, window errors) to the log. */
@Injectable()
export class AppErrorHandler implements ErrorHandler {
  private readonly errors = inject(ErrorLogService);

  handleError(error: unknown): void {
    this.errors.report(error, 'unhandled');
  }
}
