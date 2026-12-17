import { FileStorage } from '../../core/backend/file-storage';
import { Injectable, inject } from '@angular/core';
import { EntityInput } from '../../core/data-access/query.model';
import { ExpenseRepository } from '../../core/data-access/repositories';
import { ApprovalStatus, Expense } from '../../core/models';
import { ErrorLogService } from '../../core/services/error-log.service';

export type ExpenseInput = EntityInput<Expense>;

/**
 * Expense workflows. Approval is a demo workflow: any user may approve or reject; real
 * permissions and an audit trail come with the backend.
 */
@Injectable({ providedIn: 'root' })
export class ExpensesFacade {
  private readonly errors = inject(ErrorLogService);
  private readonly files = inject(FileStorage);
  private readonly expenses = inject(ExpenseRepository);

  async save(id: string | null, input: ExpenseInput): Promise<Expense> {
    // A new expense without a reference gets the next DSP-number from the database.
    return id ? this.expenses.update(id, input) : this.expenses.create(input);
  }

  setApproval(id: string, status: ApprovalStatus, rejectionReason = ''): Promise<Expense> {
    return this.expenses.setApproval(id, status, rejectionReason);
  }

  /** Approves each expense in turn; returns how many succeeded. */
  async approveMany(ids: readonly string[]): Promise<number> {
    let approved = 0;
    for (const id of ids) {
      await this.expenses.setApproval(id, 'approved');
      approved += 1;
    }
    return approved;
  }

  async delete(id: string): Promise<void> {
    await this.expenses.delete(id);
    await this.files.removeAll('expenses', id).catch((error) => this.errors.report(error, 'expenses.removeFiles'));
  }
}
