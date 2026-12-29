import { latLngToLocal, isWithinPlayableBounds } from '../geo/coords.js';

/**
 * Phase 19: Ahmedabad Expansion Zones & Verified Landmarks Registry.
 * Clearly distinguishes active 3D playable coverage from map-preview-only areas.
 */
export const AHMEDABAD_ZONES = [
  {
    id: 'zone1_bodakdev',
    name: 'Zone 1: Bodakdev – Thaltej – SG Highway – ISKCON',
    localities: ['Bodakdev', 'Thaltej', 'SG Highway', 'ISKCON Cross Roads', 'Satellite (North)', 'Vastrapur (West)'],
    bounds: { north: 23.05094, south: 23.02168, west: 72.50373, east: 72.52113 },
    status: 'ACTIVE_PLAYABLE',
    buildings: 3316,
    roads: 701,
    dataFile: '/data/bodakdev.json',
  },
  {
    id: 'zone2_prahladnagar',
    name: 'Zone 2: Prahlad Nagar – Jodhpur – Makarba',
    localities: ['Prahlad Nagar', 'Jodhpur', 'Makarba', 'Ambli', 'Bopal', 'South Bopal'],
    bounds: { north: 23.022, south: 23.008, west: 72.498, east: 72.523 },
    status: 'EXPANSION_ZONE',
    dataFile: '/data/zones/zone2_prahladnagar.json',
  },
  {
    id: 'zone3_central',
    name: 'Zone 3: Navrangpura – CG Road – Paldi – Ellis Bridge',
    localities: ['Navrangpura', 'CG Road', 'University Area', 'Paldi', 'Ambawadi', 'Ellis Bridge'],
    status: 'MAP_PREVIEW_ONLY',
  },
  {
    id: 'zone4_north_east',
    name: 'Zone 4: Sabarmati – Motera – Chandkheda – Maninagar',
    localities: ['Maninagar', 'Vastral', 'Naroda', 'Chandkheda', 'Motera', 'Sabarmati'],
    status: 'MAP_PREVIEW_ONLY',
  },
  {
    id: 'zone5_heritage',
    name: 'Zone 5: Old Ahmedabad – Ashram Road – Shahibaug',
    localities: ['Old Ahmedabad', 'Lal Darwaja', 'Kalupur', 'Shahibaug', 'Ashram Road'],
    status: 'MAP_PREVIEW_ONLY',
  },
];

/**
 * Verified Ahmedabad Landmarks (genuine WGS84 coordinates).
 * Landmarks outside playable 3D OSM bounds are marked Map Preview Only.
 */
export const AHMEDABAD_LANDMARKS = [
  { id: 'lm-bodakdev', name: 'Bodakdev', locality: 'Bodakdev', lat: 23.0387, lng: 72.5116, category: 'Locality / Core' },
  { id: 'lm-thaltej', name: 'Thaltej', locality: 'Thaltej', lat: 23.0495, lng: 72.5155, category: 'Locality / North' },
  { id: 'lm-sghighway', name: 'SG Highway (Bodakdev–Thaltej)', locality: 'SG Highway', lat: 23.0387, lng: 72.5180, category: 'Highway Corridor' },
  { id: 'lm-iskcon', name: 'ISKCON Temple (Sri Radha Govind Dham)', locality: 'SG Highway', lat: 23.0271, lng: 72.5068, category: 'Temple / Landmark' },
  { id: 'lm-grand-bhagwati', name: 'The Grand Bhagwati', locality: 'SG Highway / Bodakdev', lat: 23.042457, lng: 72.514404, category: 'Hotel / Landmark' },
  { id: 'lm-rajpath-club', name: 'Rajpath Club', locality: 'SG Highway / Bodakdev', lat: 23.034646, lng: 72.509347, category: 'Club / Landmark' },
  { id: 'lm-acropolis-mall', name: 'Acropolis Mall', locality: 'Thaltej / SG Highway', lat: 23.049026, lng: 72.516063, category: 'Shopping Mall' },
  { id: 'lm-iscon-mega-mall', name: 'ISCON Mega Mall', locality: 'SG Highway / Bodakdev', lat: 23.030542, lng: 72.507107, category: 'Shopping Mall' },
  { id: 'lm-shivalik-shilp', name: 'Shivalik Shilp', locality: 'ISKCON Cross Roads / SG Highway', lat: 23.026808, lng: 72.506360, category: 'Commercial Building' },
  { id: 'lm-vastrapur-lake', name: 'Vastrapur Lake', locality: 'Vastrapur', lat: 23.0396, lng: 72.5290, category: 'Lake / Public Park' },
  { id: 'lm-aom', name: 'Ahmedabad One Mall (AlphaOne)', locality: 'Vastrapur', lat: 23.0402, lng: 72.5316, category: 'Commercial / Mall' },
  { id: 'lm-himalaya-mall', name: 'Himalaya Mall', locality: 'Drive-In Road / Memnagar', lat: 23.046812, lng: 72.530957, category: 'Shopping Mall' },
  { id: 'lm-hyatt', name: 'Hotel Hyatt Ahmedabad', locality: 'Vastrapur', lat: 23.039210, lng: 72.530624, category: 'Hotel / Landmark' },
  { id: 'lm-iima', name: 'IIM Ahmedabad', locality: 'Vastrapur', lat: 23.0315, lng: 72.5326, category: 'Education / Heritage' },
  { id: 'lm-gujarat-uni', name: 'Gujarat University', locality: 'Navrangpura / University Area', lat: 23.037306, lng: 72.544748, category: 'Education / Landmark' },
  { id: 'lm-cept', name: 'CEPT University', locality: 'University Area', lat: 23.037669, lng: 72.550241, category: 'Education / Architecture' },
  { id: 'lm-ldce', name: 'LD College of Engineering', locality: 'University Area', lat: 23.033133, lng: 72.546584, category: 'Education / Heritage' },
  { id: 'lm-gufa', name: 'Ahmedabad ni Gufa', locality: 'University Area', lat: 23.036232, lng: 72.549686, category: 'Arts & Culture' },
  { id: 'lm-sunset-drivein', name: 'Sunset Drive-in Cinema', locality: 'Drive-In Road / Thaltej', lat: 23.048423, lng: 72.528860, category: 'Cinema / Landmark' },
  { id: 'lm-scicity', name: 'Gujarat Science City', locality: 'Science City / Hebatpur', lat: 23.0802, lng: 72.4956, category: 'Landmark / Science' },
  { id: 'lm-riverfront', name: 'Sabarmati Riverfront', locality: 'Ashram Road', lat: 23.0268, lng: 72.5734, category: 'Public Waterfront' },
  { id: 'lm-atal', name: 'Atal Pedestrian Bridge', locality: 'Sabarmati Riverfront', lat: 23.0186, lng: 72.5762, category: 'Bridge / Landmark' },
  { id: 'lm-kankaria', name: 'Kankaria Lake', locality: 'Maninagar', lat: 23.0063, lng: 72.6011, category: 'Lake / Public Park' },
  { id: 'lm-stadium', name: 'Narendra Modi Stadium', locality: 'Motera', lat: 23.0917, lng: 72.5975, category: 'Stadium' },
  { id: 'lm-adalaj', name: 'Adalaj Stepwell (Adalaj ni Vav)', locality: 'Adalaj', lat: 23.1667, lng: 72.5801, category: 'Heritage Monument' },
  { id: 'lm-airport', name: 'Sardar Vallabhbhai Patel International Airport', locality: 'Hansol', lat: 23.0734, lng: 72.6266, category: 'Airport' },
].map((lm) => {
  const local = latLngToLocal(lm.lat, lm.lng);
  return {
    ...lm,
    x: local.x,
    z: local.z,
    playable3D: isWithinPlayableBounds(local.x, local.z),
  };
});

export function getDistanceKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
