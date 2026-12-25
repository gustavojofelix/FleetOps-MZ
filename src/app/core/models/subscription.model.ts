import { IsoDate, IsoDateTime } from './common.model';
import { Money } from './money.model';
import { CompanyApplication } from './registration.model';

/** `expired` is also what a trial or a paid period becomes once its last day has passed. */
export type SubscriptionStatus = 'trial' | 'active' | 'expired' | 'cancelled';
export const SUBSCRIPTION_STATUSES: readonly SubscriptionStatus[] = ['trial', 'active', 'expired', 'cancelled'];

export type SubscriptionPaymentMethod = 'bank_transfer' | 'mobile_money' | 'cash' | 'other';
export const SUBSCRIPTION_PAYMENT_METHODS: readonly SubscriptionPaymentMethod[] = ['bank_transfer', 'mobile_money', 'cash', 'other'];

export interface Plan {
  code: string;
  name: string;
  /** Vehicles in service allowed; null = no limit. */
  vehicleLimit: number | null;
  /** Null = price on request. */
  monthlyPrice: Money | null;
  sortOrder: number;
  active: boolean;
}

/** The subscription of the signed-in company, as the database sees it today. */
export interface SubscriptionOverview {
  status: SubscriptionStatus;
  /** False = the company can read its data but not change it. */
  writable: boolean;
  planCode: string | null;
  planName: string | null;
  vehicleLimit: number | null;
  vehiclesUsed: number;
  monthlyPrice: Money | null;
  trialEndsOn: IsoDate | null;
  currentPeriodEnd: IsoDate | null;
  /** Today in the company's time zone. */
  today: IsoDate;
}

/** A payment received outside the application and recorded by a platform administrator. */
export interface SubscriptionPayment {
  id: string;
  organizationId: string;
  amount: Money;
  paidOn: IsoDate;
  method: SubscriptionPaymentMethod;
  reference: string;
  periodFrom: IsoDate | null;
  periodTo: IsoDate | null;
  notes: string;
  recordedAt: IsoDateTime;
}

/** A customer company, as platform administrators see it. */
export interface PlatformOrganization {
  id: string;
  displayName: string;
  createdAt: IsoDateTime;
  ownerName: string;
  ownerEmail: string;
  members: number;
  vehiclesUsed: number;
  /** State today (dates applied). */
  status: SubscriptionStatus;
  /** What was last set by hand. */
  storedStatus: SubscriptionStatus | null;
  planCode: string | null;
  planName: string | null;
  vehicleLimit: number | null;
  trialEndsOn: IsoDate | null;
  currentPeriodEnd: IsoDate | null;
  notes: string;
  lastPaymentOn: IsoDate | null;
  /** What the company told us when it registered; null for companies older than the form. */
  application: CompanyApplication | null;
}

export interface SubscriptionInput {
  organizationId: string;
  status: SubscriptionStatus;
  planCode: string | null;
  trialEndsOn: IsoDate | null;
  currentPeriodEnd: IsoDate | null;
  notes: string;
}

export type PaymentInput = Omit<SubscriptionPayment, 'id' | 'recordedAt'>;
