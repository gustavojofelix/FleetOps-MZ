import { DestroyRef, Signal, inject, signal } from '@angular/core';

/**
 * Counts up while the page is being looked at and online. Read it in the parameters of a query
 * whose data arrives from outside (drivers on the road). Needs an injection context.
 */
export function refreshEvery(ms: number): Signal<number> {
  const count = signal(0);
  const timer = setInterval(() => {
    if (document.visibilityState === 'visible' && navigator.onLine) count.update((n) => n + 1);
  }, ms);
  inject(DestroyRef).onDestroy(() => clearInterval(timer));
  return count.asReadonly();
}
