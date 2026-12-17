import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output } from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { Expense } from '../../../core/models';
import { Icon } from '../../../shared/ui/icon/icon';
import { Modal } from '../../../shared/ui/modal/modal';

/** Asks why an expense is rejected: whoever submitted it needs to know what to correct. */
@Component({
  selector: 'app-reject-expense-dialog',
  imports: [Modal, TranslatePipe, Icon],
  templateUrl: './reject-expense-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RejectExpenseDialog {
  /** Dialog is open while an expense is set. */
  readonly expense = input<Expense | null>(null);
  readonly saving = input(false);
  readonly confirmed = output<string>();
  readonly closed = output<void>();

  /** Cleared whenever a different expense is opened. */
  protected readonly reason = linkedSignal({ source: this.expense, computation: () => '' });
  protected readonly touched = linkedSignal({ source: this.expense, computation: () => false });
  protected readonly invalid = computed(() => this.reason().trim().length < 3);
  protected readonly showError = computed(() => this.touched() && this.invalid());

  protected submit(): void {
    this.touched.set(true);
    if (this.invalid()) return;
    this.confirmed.emit(this.reason().trim());
  }
}
