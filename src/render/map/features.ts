// Reference labels for the campaign map: named mountain ranges and passes, so Eric can find them on
// the relief. APPROXIMATE: copied by hand from scripts/map/features.mjs (the pre-pipeline reference
// map), written from general knowledge. They are not sourced data, not game data and not canon.
// Coordinates are [lat, lon] in degrees.

export interface RangeLabel { name: string; at: [number, number]; minor?: boolean }
export interface PassLabel { name: string; at: [number, number]; corridor?: boolean }

export const RANGE_LABELS: RangeLabel[] = [
  { name: 'Cascades', at: [44.15, -121.7] },
  { name: 'Olympics', at: [47.8, -123.6], minor: true },
  { name: 'Oregon Coast Range', at: [44.6, -123.7], minor: true },
  { name: 'Klamath Mountains', at: [41.25, -122.75] },
  { name: 'California Coast Ranges', at: [36.4, -121.2] },
  { name: 'Sierra Nevada', at: [37.4, -119.2] },
  { name: 'Transverse Ranges', at: [34.45, -118.2], minor: true },
  { name: 'Peninsular Ranges', at: [33.2, -116.6], minor: true },
  { name: 'Blue Mountains', at: [45.3, -118.3] },
  { name: 'Wallowas', at: [45.2, -117.3], minor: true },
  { name: 'Idaho mountains', at: [44.9, -115.2] },
  { name: 'Bitterroots', at: [46.4, -114.7], minor: true },
  { name: "Coeur d'Alene Mountains", at: [47.5, -116.0], minor: true },
  { name: 'Great Basin ranges', at: [39.9, -116.6] },
  { name: 'Steens', at: [42.65, -118.65], minor: true },
];

export const PASS_LABELS: PassLabel[] = [
  { name: 'Snoqualmie', at: [47.42, -121.41] },
  { name: 'Stevens', at: [47.75, -121.09] },
  { name: 'White Pass', at: [46.64, -121.38] },
  { name: 'Columbia Gorge', at: [45.66, -121.9], corridor: true },
  { name: 'Santiam', at: [44.42, -121.87] },
  { name: 'Willamette Pass', at: [43.59, -122.04] },
  { name: 'Siskiyou', at: [42.07, -122.6] },
  { name: 'Donner', at: [39.32, -120.33] },
  { name: 'Carson', at: [38.69, -119.99] },
  { name: 'Sonora', at: [38.33, -119.64] },
  { name: 'Tioga', at: [37.91, -119.26] },
  { name: 'Walker', at: [35.66, -118.03] },
  { name: 'Tehachapi', at: [35.1, -118.3] },
  { name: 'Tejon', at: [34.81, -118.88] },
  { name: 'Cajon', at: [34.32, -117.44] },
  { name: 'San Gorgonio', at: [33.92, -116.8] },
  { name: 'Pacheco', at: [37.07, -121.22] },
  { name: 'Lolo', at: [46.64, -114.58] },
  { name: 'Lookout', at: [47.46, -115.7] },
];
