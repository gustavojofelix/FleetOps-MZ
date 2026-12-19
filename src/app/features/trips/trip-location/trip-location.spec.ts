import { TestBed } from '@angular/core/testing';
import { TripPositionRepository } from '../../../core/data-access/repositories';
import { FormatService } from '../../../core/formatting/format.service';
import { TranslationService } from '../../../core/i18n/translation.service';
import { TripPosition } from '../../../core/models';
import { ErrorLogService } from '../../../core/services/error-log.service';
import { TripLocation } from './trip-location';

const position = (patch: Partial<TripPosition> = {}): TripPosition => ({
  id: 'p1',
  tripId: 't1',
  driverId: 'd1',
  latitude: -19.1164,
  longitude: 33.4833,
  accuracyM: 14,
  speedKmh: 72,
  headingDeg: null,
  recordedAt: '2026-12-17T08:00:00Z',
  ...patch,
});

describe('TripLocation', () => {
  const listForTrip = vi.fn<(tripId: string) => Promise<TripPosition[]>>();

  async function render() {
    TestBed.configureTestingModule({
      providers: [
        { provide: TripPositionRepository, useValue: { listForTrip } },
        { provide: ErrorLogService, useValue: { report: vi.fn() } },
        {
          provide: FormatService,
          useValue: {
            date: (value: string) => value,
            distance: (value: number) => `${Math.round(value)} km`,
            number: (value: number) => `${value}`,
            num: (value: number) => `${value}`,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(TripLocation);
    fixture.componentRef.setInput('tripId', 't1');
    for (let i = 0; i < 3; i++) await fixture.whenStable();
    return fixture;
  }
  const t = (key: string, params = {}) => TestBed.inject(TranslationService).t(key, params);

  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });

  it('shows the last position, with its time and a link to it', async () => {
    listForTrip.mockResolvedValue([position({ id: 'p0', latitude: -19.5, recordedAt: '2026-12-17T07:55:00Z' }), position()]);
    const element = (await render()).nativeElement as HTMLElement;
    expect(element.textContent).toContain(t('trips.location.title'));
    expect(element.textContent).toContain('2026-12-17T08:00:00Z');
    expect(element.textContent).not.toContain('2026-12-17T07:55:00Z');
    expect(element.querySelector('a')!.getAttribute('href')).toBe('https://www.google.com/maps?q=-19.11640,33.48330');
  });

  it('names the place the driver is in, and the distance to one further away', async () => {
    listForTrip.mockResolvedValue([position()]);
    const near = (await render()).nativeElement as HTMLElement;
    const place = (element: HTMLElement) => element.querySelectorAll('dd')[1].textContent!.trim();
    expect(place(near)).toBe('Chimoio');

    TestBed.resetTestingModule();
    listForTrip.mockResolvedValue([position({ latitude: -19.3 })]);
    expect(place((await render()).nativeElement as HTMLElement)).toBe(t('trips.location.nearPlace', { distance: '20 km', place: 'Chimoio' }));
  });

  it('leaves out what the phone did not know', async () => {
    listForTrip.mockResolvedValue([position({ speedKmh: null })]);
    const element = (await render()).nativeElement as HTMLElement;
    expect(element.textContent).not.toContain(t('trips.location.speed'));
  });

  it('shows nothing while the driver shares nothing, nor the positions of another trip', async () => {
    listForTrip.mockResolvedValue([]);
    const fixture = await render();
    expect((fixture.nativeElement as HTMLElement).querySelector('section')).toBeNull();

    listForTrip.mockResolvedValue([position()]);
    fixture.componentRef.setInput('tripId', 't2');
    for (let i = 0; i < 3; i++) await fixture.whenStable();
    expect(listForTrip).toHaveBeenLastCalledWith('t2');
    expect((fixture.nativeElement as HTMLElement).querySelector('section')).toBeNull();
  });
});
