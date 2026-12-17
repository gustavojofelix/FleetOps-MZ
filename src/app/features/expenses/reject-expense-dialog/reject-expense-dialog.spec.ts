import { TestBed } from '@angular/core/testing';
import { Expense } from '../../../core/models';
import { RejectExpenseDialog } from './reject-expense-dialog';

describe('RejectExpenseDialog', () => {
  // jsdom has no modal dialogs.
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
      this.open = false;
    };
  });

  it('asks for a reason before rejecting', async () => {
    const fixture = TestBed.createComponent(RejectExpenseDialog);
    const reasons: string[] = [];
    fixture.componentInstance.confirmed.subscribe((reason) => reasons.push(reason));
    fixture.componentRef.setInput('expense', { id: 'e1', reference: 'DSP-00001', submittedByDriverId: 'd1' } as Expense);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const submit = () => element.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));

    submit();
    await fixture.whenStable();
    expect(reasons).toEqual([]);
    expect(element.querySelector('[role=alert]')).not.toBeNull();

    const textarea = element.querySelector('textarea')!;
    textarea.value = '  O recibo não se lê ';
    textarea.dispatchEvent(new Event('input'));
    submit();
    expect(reasons).toEqual(['O recibo não se lê']);
  });
});
