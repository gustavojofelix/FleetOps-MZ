import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { TranslationService } from '../../../core/i18n/translation.service';
import { Organization } from '../../../core/models';
import { PermissionService } from '../../../core/services/permission.service';
import { CompanySettingsService } from '../../../core/state/company-settings.service';
import { CanDirective } from '../../../shared/ui/can/can.directive';
import { Icon } from '../../../shared/ui/icon/icon';
import { ToastService } from '../../../shared/ui/toast/toast.service';
import { trackSettingsForm } from '../settings-form';
import { SettingsScope } from '../settings-scope/settings-scope';

/** What the company asks of its drivers in the Driver app. */
@Component({
  selector: 'app-operations-panel',
  imports: [ReactiveFormsModule, TranslatePipe, Icon, SettingsScope, CanDirective],
  templateUrl: './operations-panel.html',
  styleUrl: './operations-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OperationsPanel {
  readonly organization = input.required<Organization>();

  private readonly settings = inject(CompanySettingsService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(TranslationService);
  private readonly permissions = inject(PermissionService);

  protected readonly saving = signal(false);
  protected readonly canManage = computed(() => this.permissions.can('settings.manage'));
  protected readonly form = inject(NonNullableFormBuilder).group({ requirePreTripInspection: [false] });
  protected readonly tracker = trackSettingsForm(
    this.form,
    computed(() => ({ requirePreTripInspection: this.organization().requirePreTripInspection })),
  );

  protected async save(): Promise<void> {
    this.saving.set(true);
    try {
      await this.settings.save(this.form.getRawValue());
      this.toast.success(this.i18n.t('settings.toasts.saved'));
    } catch {
      this.toast.error(this.i18n.t('common.toasts.error'));
    } finally {
      this.saving.set(false);
    }
  }

  protected discard(): void {
    this.tracker.discard();
    this.toast.info(this.i18n.t('settings.toasts.discarded'));
  }
}
