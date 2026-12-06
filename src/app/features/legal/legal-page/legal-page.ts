import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FORMAT_PIPES } from '../../../core/formatting/format.pipes';
import { LanguageCode } from '../../../core/i18n/languages';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { TranslationService } from '../../../core/i18n/translation.service';
import { Icon } from '../../../shared/ui/icon/icon';
import { LEGAL_OPERATOR, LEGAL_SECTIONS, LEGAL_UPDATED_ON, LegalDocument } from '../legal';

/** Terms of use or privacy policy (route data `document`), outside the application shell. */
@Component({
  selector: 'app-legal-page',
  imports: [RouterLink, TranslatePipe, ...FORMAT_PIPES, Icon],
  templateUrl: './legal-page.html',
  styleUrl: './legal-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LegalPage {
  private readonly location = inject(Location);
  protected readonly i18n = inject(TranslationService);

  /** Route data, bound by the router. */
  readonly document = input<LegalDocument>('terms');

  protected readonly params = { operator: LEGAL_OPERATOR };
  protected readonly updatedOn = LEGAL_UPDATED_ON;
  protected readonly base = computed(() => `legal.${this.document()}`);
  protected readonly sections = computed(() => LEGAL_SECTIONS[this.document()]);
  protected readonly other = computed<LegalDocument>(() => (this.document() === 'terms' ? 'privacy' : 'terms'));

  /** Back to where the reader came from (sign-up form, settings…). */
  protected back(): void {
    this.location.back();
  }

  protected setLanguage(code: LanguageCode): void {
    void this.i18n.use(code);
  }
}
