import { ChangeDetectionStrategy, Component, computed, effect, signal } from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { Icon } from '../../../shared/ui/icon/icon';

type SlideKey = 'dashboard' | 'driver' | 'margin' | 'fuel';

interface Slide {
  readonly key: SlideKey;
  /** One desktop screen, or the screens of the driver app side by side. */
  readonly frame: 'browser' | 'phones';
  readonly images: readonly string[];
}

const SLIDE_MS = 7000;

/** Product tour next to the sign-in form: real screens of the web application and the Driver app. */
@Component({
  selector: 'app-auth-showcase',
  imports: [TranslatePipe, Icon],
  templateUrl: './auth-showcase.html',
  styleUrl: './auth-showcase.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(mouseenter)': 'hovered.set(true)',
    '(mouseleave)': 'hovered.set(false)',
    '(focusin)': 'focused.set(true)',
    '(focusout)': 'focused.set(false)',
  },
})
export class AuthShowcase {
  protected readonly slides: readonly Slide[] = [
    { key: 'dashboard', frame: 'browser', images: ['auth/dashboard.webp'] },
    { key: 'driver', frame: 'phones', images: ['auth/driver-trip.webp', 'auth/driver-inspection.webp'] },
    { key: 'margin', frame: 'browser', images: ['auth/trip.webp'] },
    { key: 'fuel', frame: 'browser', images: ['auth/fuel.webp'] },
  ];

  protected readonly index = signal(0);
  /** Rotation is off from the start for people who ask for less motion. */
  protected readonly playing = signal(!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  protected readonly hovered = signal(false);
  protected readonly focused = signal(false);
  protected readonly rotating = computed(() => this.playing() && !this.hovered() && !this.focused());

  constructor() {
    // Restarts with every change of slide, so a slide chosen by hand also stays its full time.
    effect((onCleanup) => {
      this.index();
      if (!this.rotating()) return;
      const timer = setTimeout(() => this.move(1), SLIDE_MS);
      onCleanup(() => clearTimeout(timer));
    });
  }

  protected move(step: number): void {
    this.index.update((index) => (index + step + this.slides.length) % this.slides.length);
  }
}
