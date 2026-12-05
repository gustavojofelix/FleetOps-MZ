export type CurrencyCode = 'MZN' | 'USD' | 'ZAR' | 'ZWL';

export const CURRENCY_CODES: readonly CurrencyCode[] = ['MZN', 'USD', 'ZAR', 'ZWL'];

/** An amount always travels with the currency it was transacted in. */
export interface Money {
  amount: number;
  currency: CurrencyCode;
}

export interface CurrencyMeta {
  code: CurrencyCode;
  /** Translation key for the currency's display name. */
  nameKey: string;
  fractionDigits: number;
  /** Historical currencies are kept for old records but not offered for new transactions. */
  historical: boolean;
}

export interface ExchangeRate {
  from: CurrencyCode;
  to: CurrencyCode;
  rate: number;
  /** Rates are entered by the company, not taken from the market: the UI labels conversions as indicative. */
  source: 'simulated';
  effectiveDate: string;
}

/** A stored rate: MZN per unit of `currency`, in force from `effectiveDate`. */
export interface ExchangeRateEntry {
  id: string;
  /** null for the platform default rates, which apply until a company enters its own. */
  organizationId: string | null;
  currency: CurrencyCode;
  effectiveDate: string;
  rateToMzn: number;
}

export type ExchangeRateInput = Pick<ExchangeRateEntry, 'currency' | 'effectiveDate' | 'rateToMzn'>;

export interface ConvertedMoney {
  original: Money;
  converted: Money;
  rate: number;
  simulated: boolean;
}
