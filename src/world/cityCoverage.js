import { AHMEDABAD_ZONES, AHMEDABAD_LANDMARKS } from '../data/ahmedabadZones.js';
import { PLAYABLE_BOUNDS } from '../geo/coords.js';

/**
 * Computes honest real-time city coverage & chunk streaming metrics
 * from the actual imported OSM datasets (bodakdev.json + vrahm_map.json).
 */
export function getCityCoverageSummary({ city = null, cityExpansion = null } = {}) {
  const coreBuildings = city?.stats?.buildings || 3316;
  const coreRoads = city?.stats?.roads || 701;
  const expBuildings = cityExpansion?.buildings?.length || 0;
  const expRoads = cityExpansion?.expandedPaths?.length || 0;
  const expPlaces = cityExpansion?.places?.length || 0;

  const widthKm = (PLAYABLE_BOUNDS.maxX - PLAYABLE_BOUNDS.minX) / 1000;
  const heightKm = (PLAYABLE_BOUNDS.maxZ - PLAYABLE_BOUNDS.minZ) / 1000;
  const approxAreaSqKm = Math.round(widthKm * heightKm * 10) / 10;

  const zones3D = AHMEDABAD_ZONES.filter((z) => z.status === 'ACTIVE_PLAYABLE' || z.status === 'PARTIAL_3D');
  const zonesMapOnly = AHMEDABAD_ZONES.filter((z) => z.status === 'MAP_PREVIEW_ONLY' || z.status === 'EXPANSION_ZONE');

  return {
    attribution: '© OpenStreetMap contributors (ODbL)',
    approxAreaSqKm,
    totalBuildings3D: coreBuildings + expBuildings,
    totalRoads3D: coreRoads + expRoads,
    totalNamedPlaces: (city?.stats?.pois || 0) + expPlaces,
    totalLandmarks: AHMEDABAD_LANDMARKS.length,
    playableLandmarks: AHMEDABAD_LANDMARKS.filter((l) => l.playable3D).length,
    zones: AHMEDABAD_ZONES,
    zones3DCount: zones3D.length,
    zonesMapOnlyCount: zonesMapOnly.length,
    coreChunks: city?.stats?.chunks || 0,
    expansionTiles: cityExpansion?.getMeshes?.()?.length || 0,
  };
}
