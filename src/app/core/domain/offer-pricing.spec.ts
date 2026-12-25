import { describe, expect, it } from 'vitest';
import { offerPrice } from './offer-pricing';

describe('offerPrice', () => {
  it('charges every truck, plus VAT', () => {
    expect(offerPrice(15, 750, 8, 0.16)).toEqual({ billableTrucks: 15, net: 11250, vat: 1800, total: 13050 });
  });

  it('charges the minimum to a smaller fleet, or while the number is missing', () => {
    expect(offerPrice(3, 1000, 8, 0.16)).toEqual({ billableTrucks: 8, net: 8000, vat: 1280, total: 9280 });
    expect(offerPrice(Number.NaN, 1000, 8, 0.16).billableTrucks).toBe(8);
  });
});
