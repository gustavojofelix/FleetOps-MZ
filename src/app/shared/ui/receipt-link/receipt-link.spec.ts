import { TestBed } from '@angular/core/testing';
import { FileStorage } from '../../../core/backend/file-storage';
import { ErrorLogService } from '../../../core/services/error-log.service';
import { ToastService } from '../toast/toast.service';
import { ReceiptLink } from './receipt-link';

describe('ReceiptLink', () => {
  const openUrl = vi.fn();
  const report = vi.fn();
  const error = vi.fn();
  const tab = { location: { href: '' }, close: vi.fn() };

  async function click(): Promise<void> {
    TestBed.configureTestingModule({
      providers: [
        { provide: FileStorage, useValue: { openUrl } },
        { provide: ErrorLogService, useValue: { report } },
        { provide: ToastService, useValue: { error } },
      ],
    });
    const fixture = TestBed.createComponent(ReceiptLink);
    fixture.componentRef.setInput('kind', 'expenses');
    fixture.componentRef.setInput('recordId', 'e1');
    fixture.componentRef.setInput('fileName', 'receipt-b2.jpg');
    fixture.componentRef.setInput('label', 'Abrir');
    await fixture.whenStable();
    fixture.nativeElement.querySelector('button').click();
    await fixture.whenStable();
  }

  beforeEach(() => {
    vi.clearAllMocks();
    tab.location.href = '';
    vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
  });

  it('opens the file the record names', async () => {
    openUrl.mockResolvedValue('https://files.test/receipt-b2.jpg');
    await click();
    expect(openUrl).toHaveBeenCalledWith('expenses', 'e1', 'receipt-b2.jpg');
    expect(tab.location.href).toBe('https://files.test/receipt-b2.jpg');
    expect(error).not.toHaveBeenCalled();
  });

  it('says so when the file is not there', async () => {
    openUrl.mockResolvedValue(null);
    await click();
    expect(tab.close).toHaveBeenCalled();
    expect(error).toHaveBeenCalled();
  });
});
