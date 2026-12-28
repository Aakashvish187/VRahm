import { localToLatLng } from '../geo/coords.js';

/**
 * Local OpenStreetMap Building Intelligence Database.
 * - Preserves all 3,316 building footprints from bodakdev.json
 * - Uses recovered map.osm way IDs, names, addresses, types, websites, and phones
 * - Falls back to "Building 0001"..."Building 3316" when no real OSM name exists
 * - Never fabricates missing building names, addresses, or websites
 */
export function enrichBuildingRecord(record, nearbyPois = []) {
  const ll = localToLatLng(record.cx, record.cz);
  const bm = record.meta || null;
  const closestPoi = nearbyPois[0] || null;

  const fallbackLabel = `Building ${String((record.idx ?? 0) + 1).padStart(4, '0')}`;
  const displayName = bm?.name || fallbackLabel;

  let matchConfidence = 'Unverified (Footprint Only)';
  if (bm?.name) {
    matchConfidence = 'Verified OSM Way Tag';
  } else if (closestPoi && closestPoi.dist <= 22) {
    matchConfidence = 'Nearby OSM POI (<22m, Not Auto-Assigned)';
  } else if (bm?.osmId) {
    matchConfidence = 'OSM Way ID Matched (Unnamed)';
  }

  const categoryParts = [bm?.type && bm.type !== 'yes' ? bm.type : '', bm?.shop, bm?.office].filter(Boolean);
  const buildingType = categoryParts.length
    ? categoryParts.join(' / ')
    : record.height > 18
      ? 'Multi-Storey Structure (Approx.)'
      : 'Mapped Footprint';

  return {
    osmId: record.id,
    displayName,
    buildingType,
    address: bm?.addr || 'Information not available.',
    website: bm?.website || null,
    phone: bm?.phone || null,
    height: record.height,
    floors: record.floors,
    approxAreaSqm: record.approxAreaSqm,
    lat: ll.lat,
    lng: ll.lng,
    dataSource: bm?.osmId ? 'OpenStreetMap (map.osm + bodakdev.json)' : 'OpenStreetMap (bodakdev.json)',
    verificationStatus: bm?.name ? 'OSM Named Building' : bm?.osmId ? 'OSM Way Mapped' : 'Footprint Mapped',
    matchConfidence,
    nearbyPois,
    osmUrl: `https://www.openstreetmap.org/${bm?.osmId || `?mlat=${ll.lat.toFixed(6)}&mlon=${ll.lng.toFixed(6)}#map=18/${ll.lat.toFixed(6)}/${ll.lng.toFixed(6)}`}`,
  };
}
