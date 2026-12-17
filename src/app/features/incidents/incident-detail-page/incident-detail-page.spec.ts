import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FileStorage } from '../../../core/backend/file-storage';
import { IncidentRepository, InspectionRepository } from '../../../core/data-access/repositories';
import { FormatService } from '../../../core/formatting/format.service';
import { TranslationService } from '../../../core/i18n/translation.service';
import { Incident } from '../../../core/models';
import { EntityDirectory } from '../../../core/services/entity-directory.service';
import { ErrorLogService } from '../../../core/services/error-log.service';
import { PermissionService } from '../../../core/services/permission.service';
import { IncidentDetailPage } from './incident-detail-page';

const INCIDENT: Incident = {
  id: 'i1',
  reference: 'INC-3F2C8A',
  tripId: 't1',
  vehicleId: 'v1',
  driverId: 'd1',
  type: 'breakdown',
  severity: 'high',
  description: 'Fuga de ar no travão do reboque',
  immediateAction: '',
  location: 'EN1, Inchope',
  occurredAt: '2026-12-17T10:00:00Z',
  stopsTrip: true,
  source: 'driver',
  inspectionId: null,
  photoFileNames: ['photo-a.jpg'],
  receivedFiles: [],
  status: 'open',
  response: '',
  acknowledgedAt: null,
  acknowledgedByName: '',
  resolvedAt: null,
  resolvedByName: '',
  createdAt: '2026-12-17T10:01:00Z',
};

describe('IncidentDetailPage', () => {
  // jsdom has no modal dialogs.
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
      this.open = false;
    };
  });

  const respond = vi.fn();
  const inspectionById = vi.fn(async (id: string) => ({ id, photoFileNames: ['photo-b.jpg', 'photo-c.jpg'], receivedFiles: [] }));
  let changes = signal(0);
  let stored: Incident | undefined;

  async function render(canManage = true): Promise<ComponentFixture<IncidentDetailPage>> {
    changes = signal(0);
    respond.mockReset().mockImplementation(async (_id, status, response) => {
      stored = { ...stored!, status, response };
      changes.update((v) => v + 1);
    });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: IncidentRepository, useValue: { changes, getById: async () => stored, respond } },
        { provide: InspectionRepository, useValue: { getById: inspectionById } },
        { provide: EntityDirectory, useValue: { plate: () => 'AAA-001-MP', driverName: () => 'Rui Nhantumbo', tripReference: () => 'VG-001' } },
        { provide: FileStorage, useValue: { urls: async () => new Map() } },
        { provide: ErrorLogService, useValue: { report: vi.fn() } },
        { provide: PermissionService, useValue: { can: () => canManage, canAny: () => canManage } },
        { provide: FormatService, useValue: { date: (value: string) => value } },
      ],
    });
    const fixture = TestBed.createComponent(IncidentDetailPage);
    fixture.componentRef.setInput('id', 'i1');
    for (let i = 0; i < 3; i++) await fixture.whenStable();
    return fixture;
  }
  const t = (key: string, params = {}) => TestBed.inject(TranslationService).t(key, params);
  const button = (fixture: ComponentFixture<unknown>, label: string) =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].find((b) => b.textContent?.trim() === label);

  it('shows the report and sends the answer to the driver', async () => {
    stored = INCIDENT;
    const fixture = await render();
    const element = fixture.nativeElement as HTMLElement;
    for (const part of ['Fuga de ar', 'EN1, Inchope', 'INC-3F2C8A', 'VG-001', t('incidents.detail.cannotContinue'), t('common.files.onPhone', { count: 1 })]) {
      expect(element.textContent).toContain(part);
    }

    button(fixture, t('incidents.actions.acknowledge'))!.click();
    await fixture.whenStable();
    const textarea = element.querySelector('textarea')!;
    textarea.value = ' Mecânico a caminho ';
    textarea.dispatchEvent(new Event('input'));
    element.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    for (let i = 0; i < 3; i++) await fixture.whenStable();

    expect(respond).toHaveBeenCalledWith('i1', 'acknowledged', 'Mecânico a caminho');
    expect(element.textContent).toContain('Mecânico a caminho');
    expect(button(fixture, t('incidents.actions.acknowledge'))).toBeUndefined();
    expect(button(fixture, t('incidents.actions.resolve'))).toBeDefined();
  });

  it('shows the photos of the inspection that raised it', async () => {
    stored = { ...INCIDENT, source: 'inspection', inspectionId: 'n1', photoFileNames: [] };
    const element = (await render()).nativeElement as HTMLElement;
    expect(inspectionById).toHaveBeenCalledWith('n1');
    expect(element.textContent).toContain(t('incidents.detail.fromInspection'));
    expect(element.textContent).toContain(t('common.files.onPhone', { count: 2 }));
  });

  it('leaves answering to those who manage trips', async () => {
    stored = INCIDENT;
    const fixture = await render(false);
    expect(button(fixture, t('incidents.actions.resolve'))).toBeUndefined();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Fuga de ar');
  });

  it('says when the incident does not exist', async () => {
    stored = undefined;
    expect(((await render()).nativeElement as HTMLElement).textContent).toContain(t('incidents.detail.notFound'));
  });
});
