// Hand-placed map features for docs/map/index.html. All coordinates are [lat, lon] in degrees,
// approximate, written from general knowledge for a low-res reference map. They are not
// sourced data and not canon. Phase 2 (the data pipeline) replaces them with real data.

// Mountain ranges: a spine (polyline) and a half-width in degrees. Drawn as soft bands and used
// as a crossing cost when region borders are computed.
export const RANGES = [
  { name: "Cascades", w: 0.42, spine: [[49.0, -121.0], [47.4, -121.4], [46.2, -121.5], [45.37, -121.7], [44.4, -121.85], [43.0, -122.1], [42.0, -122.2], [41.4, -122.2], [40.5, -121.5]], label: [44.15, -121.7] },
  { name: "Olympics", minor: true, w: 0.3, spine: [[47.85, -123.95], [47.75, -123.3]], label: [47.8, -123.6] },
  { name: "Oregon Coast Range", minor: true, w: 0.25, spine: [[46.1, -123.6], [45.0, -123.65], [43.6, -123.75]], label: [44.6, -123.7] },
  { name: "Klamath Mountains", w: 0.45, spine: [[43.0, -123.45], [42.1, -123.4], [41.2, -123.0], [40.6, -122.75]], label: [41.25, -122.75] },
  { name: "California Coast Ranges", w: 0.3, spine: [[40.2, -123.3], [39.2, -122.8], [38.4, -122.5], [37.4, -122.0], [36.3, -121.3], [35.3, -120.5], [34.8, -120.2]], label: [36.4, -121.2] },
  { name: "Sierra Nevada", w: 0.4, spine: [[40.3, -121.05], [39.3, -120.4], [38.3, -119.75], [37.2, -118.85], [36.3, -118.3], [35.5, -118.35]], label: [37.4, -119.2] },
  { name: "Transverse Ranges", minor: true, w: 0.2, spine: [[34.6, -119.7], [34.45, -118.5], [34.3, -117.6], [34.15, -116.9]], label: [34.45, -118.2] },
  { name: "Peninsular Ranges", minor: true, w: 0.2, spine: [[33.8, -116.75], [33.2, -116.6], [32.6, -116.4]], label: [33.2, -116.6] },
  { name: "Blue Mountains", w: 0.3, spine: [[46.05, -117.75], [45.3, -118.3], [44.6, -118.75]], label: [45.3, -118.3] },
  { name: "Wallowas", minor: true, w: 0.22, spine: [[45.35, -117.45], [45.1, -117.15]], label: [45.2, -117.3] },
  { name: "Idaho mountains", w: 0.75, spine: [[46.3, -115.6], [45.3, -115.3], [44.3, -115.1], [43.8, -114.6]], label: [44.9, -115.2] },
  { name: "Bitterroots", minor: true, w: 0.25, spine: [[47.1, -115.1], [46.4, -114.6], [45.7, -114.35]], label: [46.4, -114.7] },
  { name: "Coeur d'Alene Mountains", minor: true, w: 0.3, spine: [[47.8, -116.2], [47.2, -115.8]], label: [47.5, -116.0] },
  { name: "Great Basin ranges", w: 0.18, spine: [[40.7, -115.4], [40.1, -115.5]], label: [39.9, -116.6] },
  { name: "", w: 0.16, spine: [[39.6, -117.1], [38.6, -117.3]] },
  { name: "", w: 0.16, spine: [[39.3, -114.3], [38.7, -114.3]] },
  { name: "", w: 0.16, spine: [[40.3, -118.0], [39.6, -118.2]] },
  { name: "", w: 0.14, spine: [[37.85, -118.25], [37.3, -118.15]] },
  { name: "", w: 0.14, spine: [[36.45, -115.75], [36.1, -115.65]] },
  { name: "Steens", minor: true, w: 0.15, spine: [[42.85, -118.6], [42.45, -118.7]], label: [42.65, -118.65] },
];

// Passes and corridors.
export const PASSES = [
  { name: "Snoqualmie", at: [47.42, -121.41] },
  { name: "Stevens", at: [47.75, -121.09] },
  { name: "White Pass", at: [46.64, -121.38] },
  { name: "Columbia Gorge", at: [45.66, -121.9], corridor: true },
  { name: "Santiam", at: [44.42, -121.87] },
  { name: "Willamette Pass", at: [43.59, -122.04] },
  { name: "Siskiyou", at: [42.07, -122.6] },
  { name: "Donner", at: [39.32, -120.33] },
  { name: "Carson", at: [38.69, -119.99] },
  { name: "Sonora", at: [38.33, -119.64] },
  { name: "Tioga", at: [37.91, -119.26] },
  { name: "Walker", at: [35.66, -118.03] },
  { name: "Tehachapi", at: [35.1, -118.3] },
  { name: "Tejon", at: [34.81, -118.88] },
  { name: "Cajon", at: [34.32, -117.44] },
  { name: "San Gorgonio", at: [33.92, -116.8] },
  { name: "Pacheco", at: [37.07, -121.22] },
  { name: "Lolo", at: [46.64, -114.58] },
  { name: "Lookout", at: [47.46, -115.7] },
];

// Cities: tier 1 major, tier 2 secondary.
export const CITIES = [
  { name: "Seattle", at: [47.61, -122.33], t: 1 },
  { name: "Tacoma", at: [47.25, -122.44], t: 2 },
  { name: "Spokane", at: [47.66, -117.43], t: 1 },
  { name: "Yakima", at: [46.6, -120.51], t: 2 },
  { name: "Walla Walla", at: [46.06, -118.34], t: 2 },
  { name: "Astoria", at: [46.19, -123.83], t: 2 },
  { name: "Portland", at: [45.52, -122.68], t: 1 },
  { name: "Salem", at: [44.94, -123.04], t: 2 },
  { name: "Eugene", at: [44.05, -123.09], t: 2 },
  { name: "The Dalles", at: [45.6, -121.18], t: 2 },
  { name: "Bend", at: [44.06, -121.31], t: 2 },
  { name: "Medford", at: [42.33, -122.87], t: 2 },
  { name: "Lewiston", at: [46.42, -117.02], t: 1 },
  { name: "Coeur d'Alene", at: [47.68, -116.78], t: 2 },
  { name: "Boise", at: [43.62, -116.2], t: 1 },
  { name: "Twin Falls", at: [42.56, -114.46], t: 2 },
  { name: "Pocatello", at: [42.87, -112.45], t: 2 },
  { name: "Idaho Falls", at: [43.49, -112.03], t: 2 },
  { name: "Reno", at: [39.53, -119.81], t: 1 },
  { name: "Carson City", at: [39.16, -119.77], t: 2 },
  { name: "Elko", at: [40.83, -115.76], t: 2 },
  { name: "Ely", at: [39.25, -114.89], t: 2 },
  { name: "Winnemucca", at: [40.97, -117.74], t: 2 },
  { name: "Las Vegas", at: [36.17, -115.14], t: 1 },
  { name: "Eureka", at: [40.8, -124.16], t: 2 },
  { name: "Redding", at: [40.59, -122.39], t: 2 },
  { name: "Sacramento", at: [38.58, -121.49], t: 1 },
  { name: "San Francisco", at: [37.77, -122.42], t: 1 },
  { name: "San Jose", at: [37.34, -121.89], t: 2 },
  { name: "Stockton", at: [37.96, -121.29], t: 2 },
  { name: "Monterey", at: [36.6, -121.89], t: 2 },
  { name: "Fresno", at: [36.74, -119.79], t: 1 },
  { name: "Bakersfield", at: [35.37, -119.02], t: 2 },
  { name: "Santa Barbara", at: [34.42, -119.7], t: 2 },
  { name: "Los Angeles", at: [34.05, -118.24], t: 1 },
  { name: "San Bernardino", at: [34.11, -117.29], t: 2 },
  { name: "San Diego", at: [32.72, -117.16], t: 1 },
];

// River labels (the lines themselves come from Natural Earth).
export const RIVER_LABELS = [
  { name: "Columbia", at: [46.32, -123.35] },
  { name: "Columbia", at: [47.9, -119.4] },
  { name: "Snake", at: [42.6, -114.9] },
  { name: "Snake", at: [46.75, -117.9] },
  { name: "Willamette", at: [44.45, -122.95] },
  { name: "Sacramento", at: [39.7, -122.25] },
  { name: "San Joaquin", at: [37.1, -120.75] },
  { name: "Klamath", at: [41.85, -123.25] },
  { name: "Humboldt", at: [40.85, -117.0] },
  { name: "Colorado", at: [35.0, -114.45] },
];

// Faction homelands from ROADMAP.md, rough outlines. Basin and Plateau is computed from the
// grid instead (Nevada, Idaho, and Oregon and Washington east of the Cascades).
export const HOMELANDS = {
  valley: { name: "Valley", poly: [[40.7, -122.5], [40.1, -121.7], [38.8, -121.0], [37.4, -120.1], [36.2, -119.3], [35.2, -118.85], [35.0, -119.35], [35.9, -120.3], [36.9, -121.6], [37.5, -122.6], [38.0, -123.05], [38.7, -122.9], [39.9, -122.5]] },
  southland: { name: "Southland", poly: [[34.45, -120.5], [34.9, -119.2], [35.35, -118.4], [35.8, -117.6], [35.8, -115.6], [35.1, -114.62], [34.3, -114.4], [32.72, -114.72], [32.53, -117.12], [33.45, -117.7], [33.95, -118.55], [34.1, -119.4]] },
  cascadia: { name: "Cascadia", poly: [[49.0, -123.1], [48.9, -122.0], [47.6, -121.75], [46.4, -121.8], [45.6, -122.0], [44.4, -122.35], [43.6, -122.65], [43.6, -123.5], [44.6, -124.1], [46.3, -124.1], [47.9, -124.7], [48.4, -124.7], [48.2, -123.2]] },
};

// Eric's geography overrides (ROADMAP.md).
export const OVERRIDES = {
  routes: [
    { name: "Columbia and lower Snake, navigable to Lewiston", line: [[46.25, -124.05], [46.19, -123.83], [46.15, -123.25], [46.1, -122.9], [45.65, -122.76], [45.57, -122.1], [45.7, -121.5], [45.6, -121.18], [45.72, -120.6], [45.9, -119.7], [46.18, -119.05], [46.3, -118.8], [46.58, -118.2], [46.66, -117.6], [46.42, -117.03]] },
    { name: "Willamette, navigable from the sea (no Willamette Falls)", line: [[45.65, -122.76], [45.52, -122.68], [45.36, -122.61], [45.2, -122.85], [44.94, -123.04], [44.56, -123.26], [44.05, -123.09]] },
  ],
  marks: [
    { name: "Columbia bar stays as it is", at: [46.25, -124.05] },
    { name: "Boats stop at Lewiston: Hells Canyon above", at: [45.4, -116.7] },
    { name: "Lake Pend Oreille: lake fleet, no sea access", at: [48.15, -116.45] },
  ],
};

// Ore sites named in ROADMAP.md.
export const ORES = [
  { name: "Temescal tin", at: [33.75, -117.47], ore: "tin" },
  { name: "Eagle Mountain iron", at: [33.86, -115.48], ore: "iron" },
  { name: "Comstock silver", at: [39.31, -119.65], ore: "silver" },
  { name: "Yerington copper", at: [38.99, -119.16], ore: "copper" },
  { name: "Ely copper", at: [39.27, -114.98], ore: "copper" },
  { name: "Sierra gold (Mother Lode)", at: [38.4, -120.65], ore: "gold", band: [[39.6, -121.0], [38.9, -120.8], [38.2, -120.5], [37.5, -120.1]] },
];
