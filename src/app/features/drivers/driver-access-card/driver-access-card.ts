import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { FORMAT_PIPES } from '../../../core/formatting/format.pipes';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { TranslationService } from '../../../core/i18n/translation.service';
import { Driver } from '../../../core/models';
import { DRIVER_ACCESS_ERRORS, DriverAccessError, DriverAccessService, DriverCredentials } from '../../../core/supabase/driver-access.service';
import { CanDirective } from '../../../shared/ui/can/can.directive';
import { ConfirmService } from '../../../shared/ui/confirm-dialog/confirm.service';
import { Modal } from '../../../shared/ui/modal/modal';
import { ToastService } from '../../../shared/ui/toast/toast.service';
import { driverName } from '../driver-utils';

/** Gives a driver their login for the FleetOps Driver mobile app (phone number + PIN). */
@Component({
  selector: 'app-driver-access-card',
  imports: [TranslatePipe, ...FORMAT_PIPES, Modal, CanDirective],
  templateUrl: './driver-access-card.html',
  styleUrl: './driver-access-card.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DriverAccessCard {
  readonly driver = input.required<Driver>();

  private readonly access = inject(DriverAccessService);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(TranslationService);

  protected readonly busy = signal(false);
  /** Shown once, right after a grant or a reset. */
  protected readonly credentials = signal<DriverCredentials | null>(null);
  protected readonly granted = computed(() => !!this.driver().userId);
  protected readonly hasPhone = computed(() => this.driver().phone.replace(/\D/g, '').length >= 9);
  protected readonly name = computed(() => driverName(this.driver()));

  protected grant(): Promise<void> {
    return this.run(async () => this.credentials.set(await this.access.grant(this.driver().id)));
  }

  protected async reset(): Promise<void> {
    const confirmed = await this.confirm.ask({
      title: this.i18n.t('drivers.access.confirmReset.title', { name: this.name() }),
      message: this.i18n.t('drivers.access.confirmReset.message'),
      confirmLabel: this.i18n.t('drivers.access.reset'),
    });
    if (confirmed) await this.run(async () => this.credentials.set(await this.access.reset(this.driver().id)));
  }

  protected async revoke(): Promise<void> {
    const confirmed = await this.confirm.ask({
      title: this.i18n.t('drivers.access.confirmRevoke.title', { name: this.name() }),
      message: this.i18n.t('drivers.access.confirmRevoke.message'),
      confirmLabel: this.i18n.t('drivers.access.revoke'),
    });
    if (!confirmed) return;
    await this.run(async () => {
      await this.access.revoke(this.driver().id);
      this.toast.success(this.i18n.t('drivers.access.revoked', { name: this.name() }));
    });
  }

  private async run(work: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      await work();
    } catch (error) {
      const code = error instanceof DriverAccessError ? error.code : 'unexpected';
      const known = (DRIVER_ACCESS_ERRORS as readonly string[]).includes(code) ? code : 'unexpected';
      this.toast.error(this.i18n.t('drivers.access.errors.' + known));
    } finally {
      this.busy.set(false);
    }
  }
}
