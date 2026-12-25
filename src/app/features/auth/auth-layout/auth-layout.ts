import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { TranslationService } from '../../../core/i18n/translation.service';
import { ThemeService } from '../../../core/state/theme.service';
import { Icon } from '../../../shared/ui/icon/icon';
import { AuthShowcase } from '../auth-showcase/auth-showcase';

/**
 * Split screen of the pages outside the application (sign-in, demonstration, registration): the
 * product on the left, on large screens only, and the form on the right. A page can replace the
 * product tour with its own content through the `[authAside]` slot.
 */
@Component({
  selector: 'app-auth-layout',
  imports: [RouterLink, TranslatePipe, Icon, AuthShowcase],
  templateUrl: './auth-layout.html',
  styleUrl: './auth-layout.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuthLayout {
  /** More room for the form (registration, role cards). */
  readonly wide = input(false);

  protected readonly i18n = inject(TranslationService);
  protected readonly theme = inject(ThemeService);
}
