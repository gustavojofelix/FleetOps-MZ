import { TestBed } from '@angular/core/testing';
import { SubscriptionRepository } from '../data-access/repositories';
import { SubscriptionOverview } from '../models';
import { SubscriptionService, subscriptionErrorKey } from './subscription.service';

const BASE: SubscriptionOverview = {
  status: 'trial',
  writable: true,
  planCode: null,
  planName: null,
  vehicleLimit: null,
  vehiclesUsed: 3,
  monthlyPrice: null,
  trialEndsOn: '2026-12-20',
  currentPeriodEnd: null,
  today: '2026-12-05',
};

describe('SubscriptionService', () => {
  let next: SubscriptionOverview | Error;
  let service: SubscriptionService;

  beforeEach(() => {
    next = BASE;
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    TestBed.configureTestingModule({
      providers: [
        {
          provide: SubscriptionRepository,
          useValue: { overview: () => (next instanceof Error ? Promise.reject(next) : Promise.resolve(next)) },
        },
      ],
    });
    service = TestBed.inject(SubscriptionService);
  });

  afterEach(() => vi.restoreAllMocks());

  it('blocks nothing before the subscription is known, or when it cannot be read', async () => {
    expect(service.readOnly()).toBe(false);
    next = new Error('offline');
    await service.load();
    expect(service.overview()).toBeNull();
    expect(service.readOnly()).toBe(false);
  });

  it('counts the days left of a trial and warns in its last week', async () => {
    await service.load();
    expect(service.endsOn()).toBe('2026-12-20');
    expect(service.daysLeft()).toBe(15);
    expect(service.endingSoon()).toBe(false);

    next = { ...BASE, trialEndsOn: '2026-12-10' };
    await service.load();
    expect(service.daysLeft()).toBe(5);
    expect(service.endingSoon()).toBe(true);
  });

  it('follows the paid period of an active subscription; no end date, no warning', async () => {
    next = { ...BASE, status: 'active', planCode: 'base', trialEndsOn: '2026-11-01', currentPeriodEnd: null };
    await service.load();
    expect(service.endsOn()).toBeNull();
    expect(service.daysLeft()).toBeNull();
    expect(service.endingSoon()).toBe(false);
  });

  it('is read-only once the subscription has ended, without an "ending soon" warning', async () => {
    next = { ...BASE, status: 'expired', writable: false };
    await service.load();
    expect(service.readOnly()).toBe(true);
    expect(service.endingSoon()).toBe(false);
  });

  it('recognises the errors raised by the subscription rules', () => {
    expect(subscriptionErrorKey(Object.assign(new Error('limit'), { code: 'FL001' }))).toBe('subscription.errors.vehicleLimit');
    expect(subscriptionErrorKey(Object.assign(new Error('read-only'), { code: 'FL002' }))).toBe('subscription.errors.readOnly');
    expect(subscriptionErrorKey(new Error('other'))).toBeNull();
    expect(subscriptionErrorKey(null)).toBeNull();
  });
});
