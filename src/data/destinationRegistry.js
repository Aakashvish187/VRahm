import { AHMEDABAD_LANDMARKS, getDistanceKm } from './ahmedabadZones.js';
import { localToLatLng, isWithinPlayableBounds } from '../geo/coords.js';

const HISTORY_KEY = 'va_destination_history_v1';
const SAVED_KEY = 'va_saved_destinations_v1';

const LANDMARK_DETAILS = {
  'lm-iskcon': {
    category: 'Religious Landmark',
    description:
      'Sri Radha Govind Dham (ISKCON Temple), SG Highway — major spiritual and architectural landmark blending Gujarati Sompura and Rajasthani Khamira stonework.',
    officialWebsite: 'https://www.iskconahmedabad.com/',
    informationSource: 'OpenStreetMap + Verified Landmark Coordinates',
    landmarkModelRef: '/models/landmarks/iskcon/iskcon_ahmedabad_lod0.glb',
    arrivalRadius: 46,
  },
  'lm-grand-bhagwati': {
    category: 'Shopping and Commercial',
    description: 'The Grand Bhagwati (TGB) hotel & convention landmark on SG Highway, Bodakdev (approximate GLB model replacing OSM way/366277291).',
    officialWebsite: null,
    informationSource: 'OpenStreetMap + Verified Landmark Coordinates',
    landmarkModelRef: '/models/landmarks/grand-bhagwati/model_lod0.glb',
    arrivalRadius: 42,
  },
  'lm-rajpath-club': {
    category: 'Entertainment & Club',
    description: 'Rajpath Club landmark on SG Highway, Bodakdev (approximate GLB model replacing OSM way/366473370).',
    officialWebsite: null,
    informationSource: 'OpenStreetMap + Verified Landmark Coordinates',
    landmarkModelRef: '/models/landmarks/rajpath-club/model_lod0.glb',
    arrivalRadius: 44,
  },
  'lm-acropolis-mall': {
    category: 'Shopping Mall',
    description: 'Acropolis Mall on SG Highway, Thaltej (approximate GLB model replacing OSM way/366427999).',
    officialWebsite: null,
    informationSource: 'OpenStreetMap + Verified Landmark Coordinates',
    landmarkModelRef: '/models/landmarks/acropolis-mall/model_lod0.glb',
    arrivalRadius: 52,
  },
  'lm-iscon-mega-mall': {
    category: 'Shopping Mall',
    description: 'ISCON Mega Mall on SG Highway, Bodakdev (approximate GLB model replacing OSM way/366616742).',
    officialWebsite: null,
    informationSource: 'OpenStreetMap + Verified Landmark Coordinates',
    landmarkModelRef: '/models/landmarks/iscon-mega-mall/model_lod0.glb',
    arrivalRadius: 56,
  },
  'lm-shivalik-shilp': {
    category: 'Commercial Building',
    description: 'Shivalik Shilp commercial tower near ISKCON Cross Roads, SG Highway (approximate GLB model replacing OSM way/1006797249).',
    officialWebsite: null,
    informationSource: 'OpenStreetMap + Verified Landmark Coordinates',
    landmarkModelRef: '/models/landmarks/shivalik-shilp/model_lod0.glb',
    arrivalRadius: 48,
  },
  'lm-bodakdev': {
    category: 'Commercial & Residential Locality',
    description: 'Core playable Zone 1 neighborhood in West Ahmedabad with 3,316 mapped OSM building footprints.',
    officialWebsite: null,
    informationSource: 'OpenStreetMap',
    arrivalRadius: 42,
  },
  'lm-thaltej': {
    category: 'Residential & Commercial Locality',
    description: 'Northern Zone 1 corridor along SG Highway and Thaltej Cross Roads.',
    officialWebsite: null,
    informationSource: 'OpenStreetMap',
    arrivalRadius: 42,
  },
  'lm-sghighway': {
    category: 'Commercial Corridor',
    description: 'Sarkhej–Gandhinagar Highway (NH 147) arterial corridor connecting ISKCON, Bodakdev, and Thaltej.',
    officialWebsite: null,
    informationSource: 'OpenStreetMap',
    arrivalRadius: 42,
  },
  'lm-vastrapur-lake': {
    category: 'Parks and Gardens',
    description: 'Public urban lake and landscaped promenade in Vastrapur, West Ahmedabad.',
    officialWebsite: null,
    informationSource: 'OpenStreetMap',
    arrivalRadius: 48,
  },
  'lm-aom': {
    category: 'Shopping and Commercial',
    description: 'Ahmedabad One (AlphaOne) Mall at Vastrapur Lake.',
    officialWebsite: null,
    informationSource: 'Verified Geographic Coordinates',
    arrivalRadius: 45,
  },
  'lm-iima': {
    category: 'Historical & Educational Landmark',
    description: 'Indian Institute of Management Ahmedabad campus in Vastrapur.',
    officialWebsite: null,
    informationSource: 'Verified Geographic Coordinates',
    arrivalRadius: 48,
  },
  'lm-atal': {
    category: 'Tourist Attraction',
    description: 'Atal Pedestrian Bridge across the Sabarmati Riverfront (outside Zone 1 3D bounds; Map Preview).',
    officialWebsite: null,
    informationSource: 'Verified Geographic Coordinates',
    arrivalRadius: 45,
  },
  'lm-riverfront': {
    category: 'Parks and Gardens',
    description: 'Sabarmati Riverfront promenade along Ashram Road (outside Zone 1 3D bounds; Map Preview).',
    officialWebsite: null,
    informationSource: 'Verified Geographic Coordinates',
    arrivalRadius: 45,
  },
  'lm-kankaria': {
    category: 'Tourist Attraction',
    description: 'Kankaria Lakefront in Maninagar (outside Zone 1 3D bounds; Map Preview).',
    officialWebsite: null,
    informationSource: 'Verified Geographic Coordinates',
    arrivalRadius: 45,
  },
  'lm-scicity': {
    category: 'Entertainment & Science',
    description: 'Gujarat Science City in Hebatpur (outside Zone 1 3D bounds; Map Preview).',
    officialWebsite: null,
    informationSource: 'Verified Geographic Coordinates',
    arrivalRadius: 45,
  },
};

function readJson(key, fallback) {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, val) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // Ignore
  }
}

const OSM_KIND_TO_CATEGORY = {
  mall: 'Shopping Malls',
  supermarket: 'Shopping Malls',
  retail: 'Shopping & Commercial',
  commercial: 'Shopping & Commercial',
  hospital: 'Hospitals',
  clinic: 'Hospitals',
  doctors: 'Hospitals',
  blood_bank: 'Hospitals',
  university: 'Colleges & Universities',
  college: 'Colleges & Universities',
  school: 'Colleges & Universities',
  library: 'Colleges & Universities',
  hotel: 'Hotels',
  restaurant: 'Restaurants & Cafes',
  cafe: 'Restaurants & Cafes',
  fast_food: 'Restaurants & Cafes',
  bakery: 'Restaurants & Cafes',
  tea: 'Restaurants & Cafes',
  park: 'Parks & Gardens',
  garden: 'Parks & Gardens',
  water: 'Parks & Gardens',
  place_of_worship: 'Temples',
  museum: 'Museums & Art',
  gallery: 'Museums & Art',
  arts_centre: 'Museums & Art',
  artwork: 'Museums & Art',
  cinema: 'Cinemas',
  theatre: 'Cinemas',
  train_station: 'Transport',
  parking: 'Transport',
  public: 'Public Buildings',
  police: 'Public Buildings',
  fire_station: 'Public Buildings',
};

export function createDestinationRegistry(propertyStore = null) {
  let history = readJson(HISTORY_KEY, []);
  let savedIds = new Set(readJson(SAVED_KEY, []));
  let expandedPlaces = [];

  function setExpandedPlaces(places = []) {
    expandedPlaces = Array.isArray(places) ? places : [];
  }

  function getAllDestinations() {
    const landmarkRecords = AHMEDABAD_LANDMARKS.map((lm) => {
      const extra = LANDMARK_DETAILS[lm.id] || {};
      return {
        id: lm.id,
        name: lm.name,
        locality: lm.locality,
        category: extra.category || lm.category || 'Tourist Attraction',
        description: extra.description || `${lm.name} in ${lm.locality}, Ahmedabad.`,
        lat: lm.lat,
        lng: lm.lng,
        x: lm.x,
        z: lm.z,
        arrivalRadius: extra.arrivalRadius || 42,
        destinationType: 'landmark',
        playable3D: Boolean(lm.playable3D),
        landmarkModelRef: extra.landmarkModelRef || null,
        images: [],
        officialWebsite: extra.officialWebsite || null,
        informationSource: extra.informationSource || 'Verified Geographic Coordinates',
        verificationStatus: lm.playable3D ? 'Verified • 3D Playable' : 'Verified • Map Preview Only',
        hasInteractive3D: Boolean(extra.landmarkModelRef),
      };
    });

    const props = (propertyStore?.getAll?.() || []).map((p) => {
      const ll = p.fixedPlot
        ? { lat: p.lat ?? null, lng: p.lng ?? null }
        : p.lat && p.lng
          ? { lat: p.lat, lng: p.lng }
          : localToLatLng(p.x, p.z);
      const playable = isWithinPlayableBounds(p.x, p.z);
      return {
        id: p.id,
        name: p.name,
        locality: p.locality || 'Bodakdev',
        category: p.type === 'Commercial' ? 'Commercial Developments' : 'Real-Estate Projects',
        description: p.description || `${p.name} in ${p.locality || 'Bodakdev'}, Ahmedabad.`,
        lat: ll.lat,
        lng: ll.lng,
        x: p.x,
        z: p.z,
        parkingX: p.parkingX,
        parkingZ: p.parkingZ,
        arrivalRadius: 26,
        destinationType: 'property',
        playable3D: playable,
        landmarkModelRef: p.modelUrl || null,
        images: Array.isArray(p.images) ? p.images : Array.isArray(p.photos) ? p.photos : [],
        officialWebsite: p.website || null,
        informationSource: p.verified ? 'Verified Builder Listing' : 'FICTIONAL DEMO — Not a real project',
        verificationStatus: p.verified ? 'Verified Property' : 'DEMO / UNVERIFIED',
        hasInteractive3D: Boolean(p.modelUrl || p.interiorModelUrl),
        propertyRef: p,
      };
    });

    const baseList = [...landmarkRecords, ...props];
    const extraPlaces = [];
    for (const ep of expandedPlaces) {
      const dup = baseList.some(
        (d) =>
          (d.name && ep.name && d.name.toLowerCase() === ep.name.toLowerCase()) ||
          Math.hypot((d.x || 0) - ep.x, (d.z || 0) - ep.z) < 42
      );
      if (dup) continue;
      extraPlaces.push({
        id: ep.id,
        name: ep.name,
        locality: 'West Ahmedabad (Expanded)',
        category: OSM_KIND_TO_CATEGORY[ep.kind] || 'Mapped Places',
        description: `${ep.name} (${ep.kind.replace(/_/g, ' ')}) mapped from OpenStreetMap (ODbL).`,
        lat: ep.lat,
        lng: ep.lng,
        x: ep.x,
        z: ep.z,
        arrivalRadius: 38,
        destinationType: 'osm_place',
        playable3D: true,
        landmarkModelRef: null,
        images: [],
        officialWebsite: null,
        informationSource: 'OpenStreetMap (ODbL)',
        verificationStatus: 'OpenStreetMap Place',
        hasInteractive3D: false,
      });
    }

    return [...baseList, ...extraPlaces];
  }

  function getById(id) {
    return getAllDestinations().find((d) => d.id === id) || null;
  }

  function recordArrival(dest) {
    if (!dest) return;
    const now = new Date().toISOString();
    const existing = history.find((h) => h.id === dest.id);
    if (existing) {
      existing.arrivedAt = now;
      existing.completed = true;
      existing.visitCount = (existing.visitCount || 1) + 1;
    } else {
      history.unshift({
        id: dest.id,
        name: dest.name,
        category: dest.category,
        arrivedAt: now,
        completed: true,
        visitCount: 1,
        storageScope: 'local_session',
      });
    }
    history = history.slice(0, 40);
    writeJson(HISTORY_KEY, history);
  }

  function toggleSaved(id) {
    if (savedIds.has(id)) savedIds.delete(id);
    else savedIds.add(id);
    writeJson(SAVED_KEY, [...savedIds]);
    return savedIds.has(id);
  }

  function getWithDistances(playerX, playerZ) {
    const pLL = localToLatLng(playerX, playerZ);
    return getAllDestinations().map((d) => ({
      ...d,
      distanceKm: Number(getDistanceKm(pLL.lat, pLL.lng, d.lat, d.lng).toFixed(2)),
      visited: history.some((h) => h.id === d.id && h.completed),
      saved: savedIds.has(d.id),
    }));
  }

  return {
    getAllDestinations,
    setExpandedPlaces,
    getById,
    recordArrival,
    toggleSaved,
    isSaved: (id) => savedIds.has(id),
    isVisited: (id) => history.some((h) => h.id === id && h.completed),
    getHistory: () => [...history],
    getWithDistances,
  };
}
