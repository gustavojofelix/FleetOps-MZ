import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { FileKind, FileStorage } from '../../../core/backend/file-storage';
import { TranslationService } from '../../../core/i18n/translation.service';
import { ErrorLogService } from '../../../core/services/error-log.service';
import { Icon } from '../icon/icon';
import { ToastService } from '../toast/toast.service';
import { TooltipDirective } from '../tooltip/tooltip.directive';

/** Opens the receipt stored with a record in a new tab. */
@Component({
  selector: 'app-receipt-link',
  imports: [Icon, TooltipDirective],
  template: `
    <button
      type="button"
      class="btn btn--ghost btn--icon btn--sm"
      [class.btn--loading]="opening()"
      [disabled]="opening()"
      [attr.aria-label]="label()"
      [appTooltip]="label()"
      (click)="open()"
    >
      <app-icon name="paperclip" [size]="16" />
    </button>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReceiptLink {
  readonly kind = input.required<FileKind>();
  readonly recordId = input.required<string>();
  readonly fileName = input.required<string>();
  readonly label = input.required<string>();

  private readonly files = inject(FileStorage);
  private readonly errors = inject(ErrorLogService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(TranslationService);

  protected readonly opening = signal(false);

  protected async open(): Promise<void> {
    this.opening.set(true);
    // Open the tab synchronously (popup blockers), then point it at the signed URL.
    const tab = window.open('', '_blank');
    try {
      const url = await this.files.openUrl(this.kind(), this.recordId(), this.fileName());
      if (!url) throw new Error('No stored file');
      if (tab) tab.location.href = url;
      else window.location.href = url;
    } catch (error) {
      this.errors.report(error, 'receipts.open');
      tab?.close();
      this.toast.error(this.i18n.t('common.toasts.openFailed'));
    } finally {
      this.opening.set(false);
    }
  }
}
