import { IsoDateTime } from './common.model';

/** Bands of people using the application in the office. */
export type OfficeUsers = '1-2' | '3-5' | '6-10' | '11+';
export const OFFICE_USERS: readonly OfficeUsers[] = ['1-2', '3-5', '6-10', '11+'];

/** How the company manages its fleet today. */
export type CurrentTool = 'paper' | 'excel' | 'whatsapp' | 'gps' | 'software' | 'none';
export const CURRENT_TOOLS: readonly CurrentTool[] = ['paper', 'excel', 'whatsapp', 'gps', 'software', 'none'];

export type SwitchReason = 'margin' | 'fuel' | 'documents' | 'manual' | 'visibility' | 'receipts' | 'growth' | 'cost';
export const SWITCH_REASONS: readonly SwitchReason[] = ['margin', 'fuel', 'documents', 'manual', 'visibility', 'receipts', 'growth', 'cost'];

/** `pilot` and `founder` are the Founding Fleets offers: applied for, then answered by the FleetOps team. */
export type RegistrationOffer = 'trial' | 'pilot' | 'founder';
export const REGISTRATION_OFFERS: readonly RegistrationOffer[] = ['trial', 'pilot', 'founder'];

/** How the company prefers to pay. Nothing is charged: there is no payment gateway yet. */
export type PreferredPaymentMethod = 'mpesa' | 'emola' | 'card' | 'bank_transfer';
export const PREFERRED_PAYMENT_METHODS: readonly PreferredPaymentMethod[] = ['mpesa', 'emola', 'card', 'bank_transfer'];

export type ApplicationStatus = 'none' | 'pending' | 'accepted' | 'declined';

/** What a company tells us when it registers. */
export interface CompanyRegistration {
  companyName: string;
  fullName: string;
  phone: string;
  city: string;
  taxId: string;
  truckCount: number;
  officeUsers: OfficeUsers;
  currentTools: CurrentTool[];
  previousSystem: string;
  switchReasons: SwitchReason[];
  notes: string;
  offer: RegistrationOffer;
  paymentMethod: PreferredPaymentMethod | null;
}

/** The stored registration, as platform administrators see it. */
export interface CompanyApplication extends Omit<CompanyRegistration, 'companyName' | 'fullName' | 'city' | 'taxId'> {
  status: ApplicationStatus;
  createdAt: IsoDateTime;
}
