import { signal } from '@angular/core';
import { ConvertedMoney, CurrencyCode, CurrencyMeta, ExchangeRate, ExchangeRateEntry, Money } from '../models';
import { dateOfTimestamp, isCalendarDate } from './date-utils';

export const CURRENCIES: Readonly<Record<CurrencyCode, CurrencyMeta>> = {
  MZN: { code: 'MZN', nameKey: 'currencies.MZN', fractionDigits: 2, historical: false },
  USD: { code: 'USD', nameKey: 'currencies.USD', fractionDigits: 2, historical: false },
  ZAR: { code: 'ZAR', nameKey: 'currencies.ZAR', fractionDigits: 2, historical: false },
  // Replaced by ZiG in 2024; kept so historical records still format correctly.
  ZWL: { code: 'ZWL', nameKey: 'currencies.ZWL', fractionDigits: 2, historical: true },
};

/** Currencies offered for new transactions and preferences. */
export const ACTIVE_CURRENCIES: readonly CurrencyCode[] = (Object.keys(CURRENCIES) as CurrencyCode[]).filter(
  (code) => !CURRENCIES[code].historical,
);

/**
 * Starting rates in MZN per unit, used until the rates of the signed-in company are loaded.
 * Rates are entered by each company (Settings → Exchange rates), not taken from the market, so
 * the UI labels every converted figure as indicative.
 */
export const SIMULATED_RATES_TO_MZN: Readonly<Record<CurrencyCode, number>> = {
  MZN: 1,
  USD: 63.9,
  ZAR: 3.55,
  ZWL: 0.0021,
};

export const SIMULATED_RATES_EFFECTIVE_DATE = '2026-10-01';

/** A rate (MZN per unit) and the day it starts to apply. */
export interface RatePoint {
  effectiveDate: string;
  rateToMzn: number;
}

/** Per currency, its rates over time, oldest first. */
export type RateTimelines = Record<CurrencyCode, readonly RatePoint[]>;

const MZN_TIMELINE: readonly RatePoint[] = [{ effectiveDate: '0001-01-01', rateToMzn: 1 }];

function startingTimelines(): RateTimelines {
  const timelines = {} as Record<CurrencyCode, readonly RatePoint[]>;
  for (const code of Object.keys(SIMULATED_RATES_TO_MZN) as CurrencyCode[]) {
    timelines[code] = [{ effectiveDate: SIMULATED_RATES_EFFECTIVE_DATE, rateToMzn: SIMULATED_RATES_TO_MZN[code] }];
  }
  return { ...timelines, MZN: MZN_TIMELINE };
}

let timelines: RateTimelines = startingTimelines();
const version = signal(0);

/** Changes whenever the rates are replaced; conversions read it, so computed values follow the rates. */
export const exchangeRatesVersion = version.asReadonly();

/**
 * Builds each currency's timeline from stored rates: the company's own rates take over from the
 * day of its first rate for that currency; before that day the platform rates apply.
 * Mirrors private.rate_to_mzn() in the database.
 */
export function rateTimelines(entries: readonly ExchangeRateEntry[]): Partial<RateTimelines> {
  const result: Partial<Record<CurrencyCode, RatePoint[]>> = {};
  for (const currency of new Set(entries.map((entry) => entry.currency))) {
    if (currency === 'MZN') continue;
    const points = (own: boolean): RatePoint[] =>
      entries
        .filter((entry) => entry.currency === currency && (entry.organizationId !== null) === own)
        .map((entry) => ({ effectiveDate: entry.effectiveDate, rateToMzn: entry.rateToMzn }))
        .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));
    const company = points(true);
    const takeover = company[0]?.effectiveDate;
    result[currency] = [...points(false).filter((point) => !takeover || point.effectiveDate < takeover), ...company];
  }
  return result;
}

/** Replaces the rates used by every conversion (after sign-in and whenever a rate is saved). */
export function setRateTimelines(next: Partial<RateTimelines>): void {
  const merged = { ...timelines };
  for (const code of Object.keys(next) as CurrencyCode[]) {
    const points = next[code];
    if (points?.length) merged[code] = points;
  }
  timelines = { ...merged, MZN: MZN_TIMELINE };
  version.update((v) => v + 1);
}

/** Replaces the rates with a single rate per currency, in force from `effectiveDate`. */
export function setExchangeRates(ratesToMzn: Partial<Record<CurrencyCode, number>>, effectiveDate: string): void {
  const next: Partial<Record<CurrencyCode, readonly RatePoint[]>> = {};
  for (const code of Object.keys(ratesToMzn) as CurrencyCode[]) next[code] = [{ effectiveDate, rateToMzn: ratesToMzn[code] as number }];
  setRateTimelines(next);
}

/**
 * The rate in force for a currency on a day (date or timestamp); the latest rate when no day is
 * given. For a day before every known rate, the oldest rate applies.
 */
export function rateOn(currency: CurrencyCode, on?: string | null): RatePoint {
  version();
  const points = timelines[currency];
  if (!on) return points[points.length - 1];
  const day = isCalendarDate(on) ? on : dateOfTimestamp(on);
  let match = points[0];
  for (const point of points) {
    if (point.effectiveDate > day) break;
    match = point;
  }
  return match;
}

/** The latest rates (MZN per unit) and the most recent day one of them started to apply. */
export function exchangeRatesInUse(): { ratesToMzn: Readonly<Record<CurrencyCode, number>>; effectiveDate: string } {
  const ratesToMzn = {} as Record<CurrencyCode, number>;
  let effectiveDate = '';
  for (const code of Object.keys(timelines) as CurrencyCode[]) {
    const point = rateOn(code);
    ratesToMzn[code] = point.rateToMzn;
    if (code !== 'MZN' && point.effectiveDate > effectiveDate) effectiveDate = point.effectiveDate;
  }
  return { ratesToMzn, effectiveDate };
}

/** Rate between two currencies on a day (the latest rates when no day is given). */
export function exchangeRate(from: CurrencyCode, to: CurrencyCode, on?: string | null): ExchangeRate {
  const [source, target] = [rateOn(from, on), rateOn(to, on)];
  // MZN is the pivot and has no date of its own: report the date of the foreign rate(s).
  const dates = [from === 'MZN' ? '' : source.effectiveDate, to === 'MZN' ? '' : target.effectiveDate].sort();
  return {
    from,
    to,
    rate: from === to ? 1 : source.rateToMzn / target.rateToMzn,
    source: 'simulated',
    effectiveDate: dates[1] || exchangeRatesInUse().effectiveDate,
  };
}

const roundTo = (value: number, digits: number): number => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

/**
 * Converts without mutating the original; the original amount and currency stay available.
 * Pass the day of the transaction to use the rate in force then.
 */
export function convertMoney(money: Money, to: CurrencyCode, on?: string | null): ConvertedMoney {
  const { rate } = exchangeRate(money.currency, to, on);
  return {
    original: { ...money },
    converted: { amount: roundTo(money.amount * rate, CURRENCIES[to].fractionDigits), currency: to },
    rate,
    simulated: money.currency !== to,
  };
}

/** Sums dated amounts into a target currency, each at the rate in force on its day; rounded once. */
export function sumDatedInCurrency(amounts: readonly { money: Money; on: string | null }[], to: CurrencyCode): number {
  return roundTo(
    amounts.reduce((total, { money, on }) => total + money.amount * exchangeRate(money.currency, to, on).rate, 0),
    CURRENCIES[to].fractionDigits,
  );
}

/** Sums amounts in mixed currencies into a target currency at the latest rates. */
export function sumInCurrency(amounts: readonly Money[], to: CurrencyCode): number {
  return roundTo(
    amounts.reduce((total, money) => total + money.amount * exchangeRate(money.currency, to).rate, 0),
    CURRENCIES[to].fractionDigits,
  );
}
