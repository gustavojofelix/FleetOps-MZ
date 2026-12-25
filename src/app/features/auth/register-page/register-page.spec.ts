import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ErrorLogService } from '../../../core/services/error-log.service';
import { CurrentOrganization } from '../../../core/supabase/current-organization.service';
import { SupabaseAuthService } from '../../../core/supabase/supabase-auth.service';
import { RegisterPage } from './register-page';

describe('RegisterPage', () => {
  let session: object | null;
  let user: { email: string; user_metadata: Record<string, unknown> } | null;
  const signUp = vi.fn();
  const register = vi.fn();

  const create = () => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        { provide: SupabaseAuthService, useValue: { session: () => session, user: () => user, signUp, signOut: vi.fn() } },
        { provide: CurrentOrganization, useValue: { register } },
        { provide: ErrorLogService, useValue: { report: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(RegisterPage);
    fixture.detectChanges();
    // Protected members are the template's API; the test drives the component through them.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return fixture.componentInstance as any;
  };

  const fill = (page: ReturnType<typeof create>, offer: string) => {
    page.form.controls.account.setValue({ fullName: ' Ana Sitoe ', email: 'ana@x.test', password: 'Senha-123', acceptTerms: true });
    page.form.controls.company.patchValue({ companyName: 'Púnguè', phone: '+258 84 000 0000', truckCount: 5 });
    page.form.controls.needs.patchValue({ currentTools: ['excel'], previousSystem: 'Antigo', switchReasons: ['margin'] });
    page.form.controls.plan.setValue({ offer });
  };
  const finish = async (page: ReturnType<typeof create>) => {
    for (let i = 0; i < 5; i++) await page.next();
  };

  beforeEach(() => {
    session = null;
    user = null;
    signUp.mockReset().mockImplementation(async () => {
      session = {};
      return { needsConfirmation: false };
    });
    register.mockReset().mockResolvedValue({});
  });

  it('does not leave a step with missing answers', async () => {
    const page = create();
    await page.next();
    expect(page.step()).toBe('account');
    expect(page.acceptMissing()).toBe(true);
  });

  it('creates the account and the company, and shows the application', async () => {
    const page = create();
    fill(page, 'pilot');
    expect(page.price()).toMatchObject({ billableTrucks: 8, total: 6960 });
    await finish(page);
    expect(signUp).toHaveBeenCalledTimes(1);
    // The old system is only kept from somebody who said they have one.
    expect(register).toHaveBeenCalledWith(expect.objectContaining({ fullName: 'Ana Sitoe', truckCount: 5, offer: 'pilot', paymentMethod: 'mpesa', previousSystem: '' }));
    expect(page.outcome()).toBe('applied');
  });

  it('retries only the company when the account was already created', async () => {
    register.mockRejectedValueOnce(new Error('network'));
    const page = create();
    fill(page, 'founder');
    await finish(page);
    expect(page.errorKey()).toBe('auth.errors.generic');
    await page.next();
    expect(signUp).toHaveBeenCalledTimes(1);
    expect(register).toHaveBeenCalledTimes(2);
  });

  it('goes back to the first step when the e-mail is taken', async () => {
    signUp.mockReset().mockRejectedValue(Object.assign(new Error('taken'), { code: 'user_already_exists' }));
    const page = create();
    fill(page, 'trial');
    await finish(page);
    expect(page.step()).toBe('account');
    expect(page.errorKey()).toBe('auth.errors.alreadyRegistered');
    expect(register).not.toHaveBeenCalled();
  });

  it('continues at the confirmation once the e-mail is confirmed', () => {
    session = {};
    user = {
      email: 'ana@x.test',
      user_metadata: {
        full_name: 'Ana Sitoe',
        registration: {
          companyName: 'Púnguè',
          phone: '+258 84 000 0000',
          truckCount: 9,
          officeUsers: '3-5',
          currentTools: ['gps'],
          switchReasons: ['fuel'],
          offer: 'founder',
          paymentMethod: 'card',
        },
      },
    };
    const page = create();
    expect(page.steps).not.toContain('account');
    expect(page.step()).toBe('confirm');
    expect(page.selectedPayment()).toBe('card');
  });
});
