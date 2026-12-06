import type { subscription as source } from '../pt-MZ/subscription';
import { TranslationOf } from '../../translation.types';

export const subscription: TranslationOf<typeof source> = {
  title: 'Subscription',
  subtitle: 'The plan of the company, how much of it is used and until when it is valid.',
  readOnlyNotice: 'The subscription has ended: the company is read-only. The data stays available but cannot be changed until the subscription is renewed.',
  noPlan: 'No plan (trial)',
  noEndDate: 'No end date',
  daysLeft: {
    one: '{count} day left',
    other: '{count} days left',
  },
  vehiclesOfLimit: '{used} of {limit} vehicles',
  vehiclesNoLimit: '{used} vehicles, no limit',
  vehiclesHint: 'Vehicles in service are counted; inactive vehicles do not count towards the limit of the plan.',
  status: {
    trial: 'Trial',
    active: 'Active',
    expired: 'Expired',
    cancelled: 'Cancelled',
  },
  fields: {
    status: 'Status',
    plan: 'Plan',
    trialEndsOn: 'End of the trial',
    validUntil: 'Valid until',
    vehicles: 'Vehicles in service',
  },
  plans: {
    title: 'Available plans',
    plan: 'Plan',
    vehicles: 'Vehicles',
    price: 'Price',
    current: 'Current plan',
    upTo: {
      one: 'Up to {count} vehicle',
      other: 'Up to {count} vehicles',
    },
    unlimited: 'No limit',
    perMonth: '{price} per month',
    onRequest: 'On request',
  },
  howToPay: {
    title: 'How to activate or renew',
    description:
      'Contact the FleetOps team to choose a plan and receive the payment details. Once the payment is confirmed, our team activates the plan and it is recorded on this page.',
  },
  payments: {
    title: 'Recorded payments',
    paidOn: 'Date',
    amount: 'Amount',
    method: 'Method',
    reference: 'Reference',
    period: 'Paid period',
    empty: 'No payments have been recorded yet.',
  },
  methods: {
    bank_transfer: 'Bank transfer',
    mobile_money: 'Mobile money',
    cash: 'Cash',
    other: 'Other',
  },
  banner: {
    expired: 'The subscription has ended: the company is read-only.',
    cancelled: 'The subscription was cancelled: the company is read-only.',
    trialEndsToday: 'The trial ends today.',
    periodEndsToday: 'The subscription ends today.',
    trialEnding: {
      one: 'The trial ends in {count} day ({date}).',
      other: 'The trial ends in {count} days ({date}).',
    },
    periodEnding: {
      one: 'The subscription ends in {count} day ({date}).',
      other: 'The subscription ends in {count} days ({date}).',
    },
    action: 'View subscription',
  },
  errors: {
    vehicleLimit: 'The plan of the company does not allow more vehicles in service. Make a vehicle inactive or ask for a plan change.',
    readOnly: 'The subscription of the company has ended: the data cannot be changed.',
  },
};
