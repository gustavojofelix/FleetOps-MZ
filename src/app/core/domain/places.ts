/** [latitude, longitude] in decimal degrees. */
export type LatLng = [number, number];

/**
 * Approximate coordinates of towns, border posts and road junctions in Mozambique and on the
 * corridors to its neighbours. They place a trip on the map when there is no GPS: positions
 * are estimated between these points. A place that is not here is simply not drawn.
 */
export const PLACES: Readonly<Record<string, LatLng>> = {
  // Maputo province and city
  Maputo: [-25.9692, 32.5732],
  Matola: [-25.9622, 32.4589],
  Boane: [-26.0433, 32.3269],
  Namaacha: [-25.9833, 32.0167],
  Moamba: [-25.5972, 32.2431],
  'Ressano Garcia': [-25.4428, 31.9953],
  Marracuene: [-25.7389, 32.6742],
  'Manhiça': [-25.4022, 32.8072],
  // Gaza
  Macia: [-25.0269, 33.0989],
  'Xai-Xai': [-25.0519, 33.6442],
  'Chókwè': [-24.5333, 32.9833],
  Chibuto: [-24.6867, 33.5306],
  // Inhambane
  Quissico: [-24.7256, 34.7661],
  Inhambane: [-23.865, 35.3833],
  Maxixe: [-23.8597, 35.3472],
  Massinga: [-23.3264, 35.3806],
  Pambarra: [-21.9333, 35.0667],
  Vilankulo: [-22.0, 35.3167],
  Save: [-21.1333, 34.5667],
  // Sofala
  'Muxúngue': [-20.3833, 33.9333],
  Beira: [-19.8436, 34.8389],
  Dondo: [-19.6094, 34.7431],
  Nhamatanda: [-19.2667, 34.2167],
  Inchope: [-19.2097, 33.9333],
  Gorongosa: [-18.6833, 34.0667],
  Caia: [-17.8214, 35.3378],
  // Manica
  Chimoio: [-19.1164, 33.4833],
  Vanduzi: [-18.95, 33.27],
  Manica: [-18.9344, 32.8758],
  Machipanda: [-18.99, 32.74],
  Catandica: [-18.0667, 33.1667],
  // Tete
  Changara: [-16.8333, 33.2667],
  Tete: [-16.1564, 33.5867],
  Moatize: [-16.1167, 33.7333],
  'Zóbuè': [-15.6, 34.42],
  Songo: [-15.6167, 32.7667],
  'Ulónguè': [-14.7167, 34.3667],
  Cassacatiza: [-14.3, 32.33],
  // Zambézia
  Quelimane: [-17.8786, 36.8883],
  Nicoadala: [-17.6078, 36.8197],
  Mocuba: [-16.8392, 36.9856],
  Milange: [-16.0972, 35.7722],
  'Gurué': [-15.4625, 36.9869],
  'Alto Molócuè': [-15.6328, 37.6892],
  // Nampula
  Nampula: [-15.1165, 39.2666],
  Monapo: [-14.9122, 40.2981],
  Nacala: [-14.5428, 40.6728],
  Angoche: [-16.2325, 39.9086],
  // Niassa
  Cuamba: [-14.8031, 36.5372],
  Mandimba: [-14.3525, 35.65],
  Lichinga: [-13.3128, 35.2406],
  // Cabo Delgado
  Pemba: [-12.974, 40.5178],
  Montepuez: [-13.1256, 38.9997],
  Mueda: [-11.6733, 39.5539],
  'Mocímboa da Praia': [-11.3461, 40.3528],
  // South Africa and Eswatini
  Komatipoort: [-25.4333, 31.95],
  Nelspruit: [-25.4753, 30.9694],
  eMalahleni: [-25.8713, 29.2332],
  'Pretória': [-25.7479, 28.2293],
  Joanesburgo: [-26.2041, 28.0473],
  Durban: [-29.8587, 31.0218],
  Mbabane: [-26.3054, 31.1367],
  Manzini: [-26.4833, 31.3667],
  // Zimbabwe
  Mutare: [-18.9707, 32.6709],
  Rusape: [-18.5333, 32.1167],
  Marondera: [-18.1853, 31.5519],
  Harare: [-17.8292, 31.0522],
  Masvingo: [-20.0744, 30.8328],
  Gweru: [-19.45, 29.8167],
  Bulawayo: [-20.15, 28.5833],
  // Malawi
  Mwanza: [-15.6, 34.52],
  Blantyre: [-15.7861, 35.0058],
  Lilongwe: [-13.9626, 33.7741],
  Mzuzu: [-11.4656, 34.0207],
  // Zambia and DR Congo
  Chipata: [-13.6333, 32.65],
  Petauke: [-14.2426, 31.3253],
  Nyimba: [-14.5566, 30.8149],
  'Luangwa Bridge': [-14.97, 30.22],
  Lusaka: [-15.4167, 28.2833],
  Ndola: [-12.9587, 28.6366],
  Kitwe: [-12.8024, 28.2132],
  Lubumbashi: [-11.6876, 27.5026],
  // Tanzania
  Mtwara: [-10.2736, 40.1828],
  'Dar es Salaam': [-6.7924, 39.2083],
};

/** Other names people type for the same place (normalised: no accents, lower case). */
const ALIASES: Readonly<Record<string, string>> = {
  johannesburg: 'Joanesburgo',
  jhb: 'Joanesburgo',
  pretoria: 'Pretória',
  tshwane: 'Pretória',
  mbombela: 'Nelspruit',
  witbank: 'eMalahleni',
  'lourenco marques': 'Maputo',
  'cidade de maputo': 'Maputo',
  'maputo cidade': 'Maputo',
  'cidade da beira': 'Beira',
  'cidade de nampula': 'Nampula',
  'cidade de tete': 'Tete',
  vilanculos: 'Vilankulo',
  vilankulos: 'Vilankulo',
  'nacala porto': 'Nacala',
  'nacala-porto': 'Nacala',
  'rio save': 'Save',
  zobue: 'Zóbuè',
  lebombo: 'Komatipoort',
  forbes: 'Mutare',
};

function normalise(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

const BY_NORMALISED_NAME: ReadonlyMap<string, string> = new Map([
  ...Object.keys(PLACES).map((name): [string, string] => [normalise(name), name]),
  ...Object.entries(ALIASES),
]);

/** The name under which a place is known here (accents, case and common variants ignored). */
export function placeName(name: string | null | undefined): string | null {
  return name ? (BY_NORMALISED_NAME.get(normalise(name)) ?? null) : null;
}

/** Coordinates of a place by name, or undefined when it is not known. */
export function findPlace(name: string | null | undefined): LatLng | undefined {
  const known = placeName(name);
  return known ? PLACES[known] : undefined;
}

/** Shown when there is nothing to fit the map to: the whole of Mozambique. */
export const DEFAULT_MAP_BOUNDS: { southWest: LatLng; northEast: LatLng } = {
  southWest: [-26.9, 30.2],
  northEast: [-10.4, 40.9],
};
