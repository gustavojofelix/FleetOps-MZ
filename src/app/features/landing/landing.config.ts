/**
 * Central configuration for the public FleetOps MZ landing page.
 * Replace the placeholder contact and legal details before going live.
 */
export const LANDING_CONFIG = {
  brandName: 'FleetOps MZ',
  operatorName: 'Alvor Software',
  /** WhatsApp Business number (international digits only, no + or spaces). */
  whatsappNumber: '258858946440',
  /** Display version of the WhatsApp number. */
  whatsappDisplay: '+258 85 894 6440',
  /** Contact email address. */
  contactEmail: 'gustavo.felix@alvorsoftware.com',
  /** Placeholder — replace with your registered NUIT before publishing. */
  nuit: '400 000 000',
  location: 'Beira, Moçambique',
  /** Optional public URL for the 76-second demo video (e.g. hosted MP4 or YouTube/Vimeo embed). Leave empty to show the interactive preview only. */
  demoVideoUrl: '',

  /** Pricing & benchmark constants (MZN, before IVA 16%). Aligned with GTM v1.1. */
  pricing: {
    pilotPerTruckMzn: 750,
    founderPerTruckMzn: 1000,
    listPerTruckMzn: 1500,
    minBillableTrucks: 8,
    vatRate: 0.16,
    founderTotalSlots: 5,
    /** Update as founding fleets sign on. */
    founderRemainingSlots: 5,
    tiers: [8, 10, 15, 20, 30] as readonly number[],
  },

  /** Diesel reference prices (MZN/L). April → May 2026 jump (+45.5%). */
  diesel: {
    april2026PriceMzn: 79.88,
    currentPriceMzn: 116.25,
    defaultTrucks: 15,
    defaultMonthlyKm: 7000,
    defaultConsumptionL100: 40,
  },
} as const;

export function buildWhatsappUrl(message: string): string {
  return `https://wa.me/${LANDING_CONFIG.whatsappNumber}?text=${encodeURIComponent(message)}`;
}

export interface PreviewTrip {
  readonly code: string;
  readonly route: string;
  readonly cargo: string;
  readonly distanceKm: number;
  readonly revenueMzn: number;
  readonly directCostsMzn: number;
  readonly marginPct: number;
  readonly statusKey: 'delivered' | 'inTransit' | 'review';
}

/** Illustrative Beira Corridor trips shown in the hero interactive preview. */
export const PREVIEW_TRIPS: readonly PreviewTrip[] = [
  {
    code: 'VG-2041',
    route: 'Beira → Maputo',
    cargo: 'Contentor 40"',
    distanceKm: 1185,
    revenueMzn: 185000,
    directCostsMzn: 112300,
    marginPct: 39.3,
    statusKey: 'delivered',
  },
  {
    code: 'VG-2044',
    route: 'Beira → Mutare',
    cargo: 'Fertilizante',
    distanceKm: 315,
    revenueMzn: 74000,
    directCostsMzn: 48600,
    marginPct: 34.3,
    statusKey: 'inTransit',
  },
  {
    code: 'VG-2046',
    route: 'Beira → Tete',
    cargo: 'Carga geral',
    distanceKm: 615,
    revenueMzn: 92000,
    directCostsMzn: 71400,
    marginPct: 22.4,
    statusKey: 'review',
  },
];

export interface PreviewFuelCheck {
  readonly truck: string;
  readonly litres: number;
  readonly expectedRange: string;
  readonly flagKey: 'consumption' | 'odometer' | 'ok' | 'total';
  readonly ok: boolean;
}

export const PREVIEW_FUEL_CHECKS: readonly PreviewFuelCheck[] = [
  { truck: 'ADJ-412-SF', litres: 480, expectedRange: '37–42 L/100km', flagKey: 'consumption', ok: false },
  { truck: 'AEK-108-SF', litres: 410, expectedRange: '38–42 L/100km', flagKey: 'ok', ok: true },
  { truck: 'AFM-892-SF', litres: 520, expectedRange: '36–41 L/100km', flagKey: 'total', ok: false },
  { truck: 'AFN-305-SF', litres: 395, expectedRange: '38–42 L/100km', flagKey: 'ok', ok: true },
];
