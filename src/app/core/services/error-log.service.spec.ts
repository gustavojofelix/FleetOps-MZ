import { TestBed } from '@angular/core/testing';
import { PlatformRepository } from '../data-access/repositories';
import { ClientErrorReport } from '../models';
import { ErrorLogService, MAX_REPORTS_PER_SESSION } from './error-log.service';

describe('ErrorLogService', () => {
  let sent: ClientErrorReport[];
  let fail: boolean;
  let service: ErrorLogService;

  beforeEach(() => {
    sent = [];
    fail = false;
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    TestBed.configureTestingModule({
      providers: [
        {
          provide: PlatformRepository,
          useValue: {
            logClientError: (report: ClientErrorReport) => {
              if (fail) return Promise.reject(new Error('offline'));
              sent.push(report);
              return Promise.resolve();
            },
          },
        },
      ],
    });
    service = TestBed.inject(ErrorLogService);
  });

  afterEach(() => vi.restoreAllMocks());

  it('sends the message, the stack and where it happened', () => {
    service.report(new Error('boom'), 'documents.upload');
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ message: 'boom', context: 'documents.upload' });
    expect(sent[0].stack).toContain('boom');
  });

  it('sends the same error once', () => {
    service.report(new Error('boom'), 'a');
    service.report(new Error('boom'), 'a');
    service.report(new Error('boom'), 'b');
    expect(sent).toHaveLength(2);
  });

  it('understands errors that are not Error objects', () => {
    service.report('plain text');
    service.report({ message: 'from the API', code: '42501' });
    service.report({ status: 500 });
    expect(sent.map((report) => report.message)).toEqual(['plain text', 'from the API', '{"status":500}']);
  });

  it('stops after the limit for one page load', () => {
    for (let i = 0; i < MAX_REPORTS_PER_SESSION + 10; i++) service.report(new Error(`error ${i}`));
    expect(sent).toHaveLength(MAX_REPORTS_PER_SESSION);
  });

  it('never throws, even when the log cannot be reached', async () => {
    fail = true;
    expect(() => service.report(new Error('boom'))).not.toThrow();
    await Promise.resolve();
  });
});
