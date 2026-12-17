import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FileStorage } from '../../../core/backend/file-storage';
import { InspectionRepository, TripRepository } from '../../../core/data-access/repositories';
import { FormatService } from '../../../core/formatting/format.service';
import { TranslationService } from '../../../core/i18n/translation.service';
import { Inspection, InspectionItem } from '../../../core/models';
import { EntityDirectory } from '../../../core/services/entity-directory.service';
import { ErrorLogService } from '../../../core/services/error-log.service';
import { TripInspections } from './trip-inspections';

const item = (code: string, patch: Partial<InspectionItem> = {}): InspectionItem => ({
  code,
  category: 'brakes',
  safetyCritical: false,
  result: 'pass',
  notes: '',
  photoFileNames: [],
  ...patch,
});
const inspection = (patch: Partial<Inspection> = {}): Inspection => ({
  id: 'n1',
  tripId: 't1',
  vehicleId: 'v1',
  trailerId: null,
  driverId: 'd1',
  submittedAt: '2026-12-17T06:00:00Z',
  odometerKm: 120_000,
  items: [item('tyres'), item('mirrors', { result: 'na' })],
  generalNotes: '',
  hasSafetyCriticalFailure: false,
  incidentId: null,
  photoFileNames: [],
  receivedFiles: [],
  ...patch,
});

describe('TripInspections', () => {
  const listForTrip = vi.fn<() => Promise<Inspection[]>>();
  const urls = vi.fn();

  async function render(): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: InspectionRepository, useValue: { listForTrip } },
        { provide: TripRepository, useValue: { changes: signal(0) } },
        { provide: EntityDirectory, useValue: { plate: () => 'AAA-001-MP' } },
        { provide: FileStorage, useValue: { urls } },
        { provide: ErrorLogService, useValue: { report: vi.fn() } },
        { provide: FormatService, useValue: { date: (value: string) => value, distance: (value: number) => `${value} km` } },
      ],
    });
    const fixture = TestBed.createComponent(TripInspections);
    fixture.componentRef.setInput('tripId', 't1');
    for (let i = 0; i < 3; i++) await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }
  const t = (key: string, params = {}) => TestBed.inject(TranslationService).t(key, params);

  beforeEach(() => vi.clearAllMocks());

  it('shows what failed, with its photos and the incident', async () => {
    urls.mockResolvedValue(new Map([['photo-a.jpg', 'https://files.test/a.jpg']]));
    listForTrip.mockResolvedValue([
      inspection({
        hasSafetyCriticalFailure: true,
        incidentId: 'i1',
        receivedFiles: ['photo-a.jpg'],
        items: [
          item('brakes', { result: 'fail', safetyCritical: true, notes: 'Sem pressão', photoFileNames: ['photo-a.jpg', 'photo-b.jpg'] }),
          item('newerItem', { result: 'fail', notes: 'Partido' }),
          item('tyres'),
        ],
      }),
    ]);
    const element = await render();
    for (const part of [
      t('trips.inspection.outcomes.critical'),
      'brakes',
      'Sem pressão',
      'newerItem',
      'AAA-001-MP',
      t('trips.inspection.checkedValue', { passed: 1, total: 3 }),
      t('common.files.onPhone', { count: 1 }),
    ]) {
      expect(element.textContent).toContain(part);
    }
    expect(element.textContent).not.toContain('tyres');
    expect(urls).toHaveBeenCalledWith('inspections', 'n1', ['photo-a.jpg']);
    expect(element.querySelector('img')?.src).toBe('https://files.test/a.jpg');
    expect(element.querySelector('a')?.getAttribute('href')).toBe('/incidents/i1');
  });

  it('tells a clean inspection from one with small defects', async () => {
    listForTrip.mockResolvedValue([inspection(), inspection({ id: 'n2', items: [item('mirrors', { result: 'fail', notes: 'Partido' })] })]);
    const element = await render();
    expect(element.textContent).toContain(t('trips.inspection.outcomes.passed'));
    expect(element.textContent).toContain(t('trips.inspection.outcomes.defects'));
    expect(urls).not.toHaveBeenCalled();
  });

  it('stays away from a trip without an inspection', async () => {
    listForTrip.mockResolvedValue([]);
    expect((await render()).textContent?.trim()).toBe('');
  });
});
