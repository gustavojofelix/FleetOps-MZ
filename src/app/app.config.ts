import { ApplicationConfig, ErrorHandler, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { TitleStrategy, provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';
import { routes } from './app.routes';
import { provideBackend } from './core/backend/backend';
import { TranslatedTitleStrategy } from './core/i18n/translated-title.strategy';
import { TranslationService } from './core/i18n/translation.service';
import { AppErrorHandler } from './core/services/error-log.service';
import { CompanySettingsService } from './core/state/company-settings.service';
import { ThemeService } from './core/state/theme.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // Uncaught errors go to the console and to the application's error log.
    { provide: ErrorHandler, useClass: AppErrorHandler },
    provideRouter(routes, withComponentInputBinding(), withInMemoryScrolling({ scrollPositionRestoration: 'top', anchorScrolling: 'enabled' })),
    // Binds the data-access contracts to Supabase: see core/backend/backend.ts.
    provideBackend(),
    { provide: TitleStrategy, useClass: TranslatedTitleStrategy },
    provideAppInitializer(async () => {
      inject(ThemeService);
      const settings = inject(CompanySettingsService);
      const i18n = inject(TranslationService);
      // With a real backend there is no organization before sign-in: start with the defaults
      // and let the organization guard load the settings afterwards.
      const organization = await settings.load().catch(() => null);
      await i18n.init(organization?.defaultLanguage);
    }),
  ],
};
