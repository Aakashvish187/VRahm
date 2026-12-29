import fs from 'fs';
import path from 'path';
import { LANDMARK_REGISTRY } from '../src/data/landmarkRegistry.js';

const landmarksDir = path.resolve('public/models/landmarks');
const folders = fs.readdirSync(landmarksDir, { withFileTypes: true })
  .filter((d) => d.isDirectory() && d.name !== 'backup')
  .map((d) => d.name);

const report = folders.map((folder) => {
  const dir = path.join(landmarksDir, folder);
  const metaPath = path.join(dir, 'model_metadata.json');
  const hasMeta = fs.existsSync(metaPath);
  const meta = hasMeta ? JSON.parse(fs.readFileSync(metaPath, 'utf8')) : null;
  const reg = LANDMARK_REGISTRY.find((r) => r.id === folder || r.id.startsWith(folder));
  const lodFiles = ['model_lod0.glb', 'model_lod1.glb', 'model_lod2.glb', 'iskcon_ahmedabad_lod0.glb', 'iskcon_ahmedabad_lod1.glb', 'iskcon_ahmedabad_lod2.glb']
    .filter((f) => fs.existsSync(path.join(dir, f)));

  return {
    folder,
    registeredId: reg?.id || null,
    lodFilesCount: lodFiles.length,
    dimensions: meta?.boundsIncludingPaving_xyz || reg?.dimensions || null,
    geographicStatus: reg?.geographicStatus || 'needs_verification',
    osmBuildingId: reg?.osmBuildingId || null,
    placementVerified: Boolean(reg?.placement?.verified),
  };
});

console.log(JSON.stringify(report, null, 2));
