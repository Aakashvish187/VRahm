# VRAHM — Ahmedabad Complete Map Integration Report

**Date:** 2026-12-30  
**Reference Audited:** `C:\Users\Aakash\Downloads\VRAHM_preview.html` (`2,109,490` bytes, 3 `<script>` blocks)  
**Source Stack Preserved:** Vite `6.4.6`, Three.js `0.174.0`, MapLibre GL `6.23.1`, OpenStreetMap (ODbL)

---

## 1. Phase 1 Audit Summary
`VRAHM_preview.html` is a standalone raw-WebGL2 preview viewer containing the **exact same** combined VRAHM datasets already integrated natively in Three.js via `src/world/cityBuilder.js` and `src/world/cityExpansion.js` (no iframe, no preview wrapper, zero duplicate rendering engine):
- **Script 0 (`1,165` chars):** `window.VIEWS` camera presets (`sg`, `iskcon`, `commercial`, etc.).
- **Script 1 (`2,040,076` chars):** Combined JSON (`pois: 85`, `green: [greenery: 25, water: 5]`, `roads: 701`, `buildings: 3,316`, `kit_places: 219`, `kit_roads: 4,289`, `kit_buildings: 2,999`).
- **Script 2 (`67,070` chars):** Engine-agnostic city generator sharing VRAHM's origin (`ORIGIN_LAT = 23.036497`, `ORIGIN_LNG = 72.512598`, `+X` East, `+Y` Up, `+Z` South).

---

## 2. Phase 2 Source Data Inventory & Deduplication Validation

| Metric | Bodakdev Core (`bodakdev.json`) | East Expansion Kit (`vrahm_map.json`) | Combined Unified World |
| --- | ---: | ---: | ---: |
| Original Buildings | 3,316 | 2,999 | 6,315 raw |
| Duplicate OSM IDs Removed | — | 578 | 578 deduplicated |
| Invalid Building Polygons | 0 | 0 | 0 |
| Carriageway-Overlapping Suppressed | 46 | 0 | 46 suppressed in `cityBuilder.js` |
| **Unique Buildings** | **3,316** | **2,421** | **5,737** |
| Named Buildings | 42 | 114 | 156 |
| Kit Buildings with Estimated Heights | — | 1,451 | `heightEstimated: true` |
| Road Records | 701 polylines | 4,289 segments | Merged (`x >= 920m` seam) |
| Named POIs / Places | 85 | 219 | 304 |
| Greenery Polygons | 25 | — | 25 |
| Water Polygons | 5 | — | 5 |
| Kit Trees | — | 1,125 | 1,125 + 900 core (3 species) |

---

## 3. Phase 3 Coordinate System & Alignment Validation

- **Centralized Module:** [CoordinateTransform.js](file:///z:/vrahm/src/world/CoordinateTransform.js) (wrapping `src/geo/coords.js` + `osmToWorldXZ`)
- **Validation Module:** [MapValidation.js](file:///z:/vrahm/src/geography/MapValidation.js) (`segDistSq`, `normalizeOsmId`, `deduplicateBuildingsByOsmId`, `validateKnownLocations`, `transformAndCheckKitPoint`)
- **Origin:** `ORIGIN_LAT = 23.036497`, `ORIGIN_LNG = 72.512598`, `ORIGIN_ALT = 53m`
- **Axes:** `+X = East`, `+Y = Up`, `+Z = South` (`worldZ = -osmY`)
- **Playable Bounds:** `minX: -3702`, `maxX: 4400`, `minZ: -2756`, `maxZ: 1952` (~`38.1 sq. km`)

| Known Location | Lat | Lng | World X (m) | World Z (m) | In Playable Bounds |
| --- | ---: | ---: | ---: | ---: | --- |
| Bodakdev | 23.038700 | 72.511600 | -102.2 | -244.0 | YES |
| Thaltej | 23.049500 | 72.515500 | 297.3 | -1440.0 | YES |
| SG Highway (Bodakdev–Thaltej) | 23.038700 | 72.518000 | 553.4 | -244.0 | YES |
| ISKCON Temple (Sri Radha Govind Dham) | 23.027100 | 72.506800 | -594.0 | 1040.6 | YES |
| The Grand Bhagwati | 23.042457 | 72.514404 | 185.0 | -660.0 | YES |
| Rajpath Club | 23.034646 | 72.509347 | -333.0 | 205.0 | YES |
| Acropolis Mall | 23.049026 | 72.516063 | 355.0 | -1387.5 | YES |
| Vastrapur Lake | 23.039600 | 72.529000 | 1680.3 | -343.6 | YES |

---

## 4. Integrated Three.js World & Gameplay Systems
- **Core City:** `src/world/cityBuilder.js` (`131` merged `350m × 350m` chunks, `isBuildingOnCarriageway` validation, 3-species instanced trees, `12m` junction-aware sidewalks/curbs, paired facade + 34% randomized night-window glow maps).
- **East Expansion:** `src/world/cityExpansion.js` (`500m × 500m` streamed tiles from `vrahm_map.glb`, `920m` seam fix, overlapping `roads__*` triangle filter, OSM-ID deduplication).
- **Landmarks (6 verified GLBs):** ISKCON Temple, The Grand Bhagwati, Rajpath Club, Acropolis Mall, ISCON Mega Mall, Shivalik Shilp.
- **Places Layer:** `src/world/placesLayer.js` (distance-culled signs across 219 OSM places).
- **Preserved Gameplay:** Vehicle physics (`vehiclePhysics.js` + `refuel()`), GLB vehicles, Indian traffic (`traffic.js`, `policeAI.js`), pedestrians (`pedestrians.js`), GPS (`routePlanner.js`), fuel stations (`fuelStations.js`), simulated roadwork (`roadEvents.js`), property discovery, Builder Portal, Customer Dashboard, and Admin Center.
- **Performance:** `EffectComposer`/`GTAOPass` bypassed on `low`, `mobile`, and `medium`; DPR capped at `1.5`; adaptive FPS downgrade wired via `QualityManager.recordFrame()`.

---

## 5. Known Limitations & Verification Status
- **Live Browser Screenshots / Physical iPhone Safari:** Not captured/executed in this host environment because Chrome DevTools (`DevToolsActivePort`) is unavailable and Playwright is not installed.
- **Coverage:** Zone 1 (West Ahmedabad) and Zone 3 West (Vastrapur / University Area) are active 3D playable; Zones 2, 4, 5, and 6 remain `MAP_PREVIEW_ONLY` until regional OSM extracts for those zones are processed into chunks.
- **How to Extend:** Add new regional OSM extracts transformed through `src/world/CoordinateTransform.js`, validate with `src/geography/MapValidation.js`, and stream them as `500m` chunks through `cityExpansion.js` while merging road endpoints into `city.paths` / `city.nodes`.
