/** Monthly price of an offer, from the number of trucks in service (trailers do not count). */
export interface OfferPrice {
  /** Trucks charged: never fewer than the minimum of the program. */
  billableTrucks: number;
  net: number;
  vat: number;
  total: number;
}

export function offerPrice(trucks: number, pricePerTruck: number, minBillableTrucks: number, vatRate: number): OfferPrice {
  const billableTrucks = Math.max(minBillableTrucks, Math.floor(trucks) || 0);
  const net = billableTrucks * pricePerTruck;
  const vat = Math.round(net * vatRate * 100) / 100;
  return { billableTrucks, net, vat, total: net + vat };
}
