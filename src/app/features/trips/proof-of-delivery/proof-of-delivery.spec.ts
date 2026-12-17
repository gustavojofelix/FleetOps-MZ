import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FileStorage } from '../../../core/backend/file-storage';
import { DeliveryRepository, TripRepository } from '../../../core/data-access/repositories';
import { FormatService } from '../../../core/formatting/format.service';
import { TranslationService } from '../../../core/i18n/translation.service';
import { Delivery } from '../../../core/models';
import { deliveryFromRow } from '../../../core/supabase/repositories/delivery.repository';
import { ErrorLogService } from '../../../core/services/error-log.service';
import { ProofOfDelivery } from './proof-of-delivery';

const ROW = {
  id: 'd1',
  trip_id: 't1',
  driver_id: 'm1',
  outcome: 'full',
  failure_reason: null,
  receiver_name: 'Rui Nhantumbo',
  receiver_role: 'Fiel de armazém',
  notes: '',
  location: 'Portão 2',
  delivered_at: '2026-12-17T10:00:00Z',
  signature_file_name: 'signature-a.png',
  photo_file_names: ['photo-b.jpg', 'photo-c.jpg'],
  received_files: ['signature-a.png', 'photo-b.jpg'],
};

describe('ProofOfDelivery', () => {
  const listForTrip = vi.fn<() => Promise<Delivery[]>>();
  const urls = vi.fn();

  async function render(): Promise<ComponentFixture<ProofOfDelivery>> {
    TestBed.configureTestingModule({
      providers: [
        { provide: DeliveryRepository, useValue: { listForTrip } },
        { provide: TripRepository, useValue: { changes: signal(0) } },
        { provide: FileStorage, useValue: { urls } },
        { provide: ErrorLogService, useValue: { report: vi.fn() } },
        { provide: FormatService, useValue: { date: (value: string) => value } },
      ],
    });
    const fixture = TestBed.createComponent(ProofOfDelivery);
    fixture.componentRef.setInput('tripId', 't1');
    await fixture.whenStable();
    await fixture.whenStable();
    return fixture;
  }
  const text = (fixture: ComponentFixture<unknown>) => (fixture.nativeElement as HTMLElement).textContent ?? '';
  const t = (key: string, params = {}) => TestBed.inject(TranslationService).t(key, params);

  beforeEach(() => vi.clearAllMocks());

  it('shows who received the goods, the stored files and how many are still to come', async () => {
    listForTrip.mockResolvedValue([deliveryFromRow(ROW)]);
    urls.mockResolvedValue(new Map([['signature-a.png', 'https://files.test/a.png']]));
    const fixture = await render();

    expect(urls).toHaveBeenCalledWith('deliveries', 'd1', ['signature-a.png', 'photo-b.jpg']);
    for (const part of ['Rui Nhantumbo', 'Fiel de armazém', 'Portão 2', t('trips.delivery.outcomes.full'), t('trips.delivery.missingFiles', { count: 1 })]) {
      expect(text(fixture)).toContain(part);
    }
    const images = [...fixture.nativeElement.querySelectorAll('img')] as HTMLImageElement[];
    expect(images.map((image) => image.src)).toEqual(['https://files.test/a.png']);
    expect(fixture.nativeElement.querySelectorAll('app-receipt-link')).toHaveLength(2);
  });

  it('shows the record when storage does not answer, and why a delivery failed', async () => {
    listForTrip.mockResolvedValue([deliveryFromRow({ ...ROW, outcome: 'failed', failure_reason: 'siteClosed', receiver_name: '', notes: 'Portão fechado' })]);
    urls.mockRejectedValue(new Error('offline'));
    const fixture = await render();
    expect(text(fixture)).toContain(t('trips.delivery.failureReasons.siteClosed'));
    expect(text(fixture)).toContain('Portão fechado');
    expect(text(fixture)).not.toContain(t('trips.delivery.receivedBy'));
  });

  it('stays away from a trip without a delivery', async () => {
    listForTrip.mockResolvedValue([]);
    expect(text(await render()).trim()).toBe('');
    expect(urls).not.toHaveBeenCalled();
  });
});
