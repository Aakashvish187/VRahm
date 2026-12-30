import * as THREE from 'three';

/**
 * Creates the WebGLRenderer, PerspectiveCamera, and daylight-lit city Scene
 * with a player-tracking directional shadow rig.
 */
export function createEngine() {
  const isMobInit =
    typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) < 600;
  const renderer = new THREE.WebGLRenderer({
    antialias: !isMobInit,
    powerPreference: 'high-performance',
  });
  function getViewportSize() {
    const vv = window.visualViewport;
    return {
      w: Math.max(1, Math.round(vv ? vv.width : window.innerWidth)),
      h: Math.max(1, Math.round(vv ? vv.height : window.innerHeight)),
    };
  }

  const initSize = getViewportSize();
  const isMobileScreen = Math.min(initSize.w, initSize.h) < 600;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobileScreen ? 1.15 : 1.5));
  renderer.setSize(initSize.w, initSize.h, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = isMobInit ? THREE.BasicShadowMap : THREE.PCFSoftShadowMap;
  if (isMobInit) renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  document.body.appendChild(renderer.domElement);

  const camera = new THREE.PerspectiveCamera(
    60,
    initSize.w / initSize.h,
    0.2,
    4500
  );

  function handleResize() {
    const { w, h } = getViewportSize();
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', handleResize);
  window.visualViewport?.addEventListener('resize', handleResize);
  window.addEventListener('orientationchange', () => setTimeout(handleResize, 150));

  // City scene with warm Ahmedabad daylight sky and atmospheric distance fog
  const cityScene = new THREE.Scene();
  cityScene.background = new THREE.Color(0xc8dce8);
  cityScene.fog = new THREE.Fog(0xc8dce8, 350, 2200);

  const hemiLight = new THREE.HemisphereLight(0xf6f9fc, 0x6f7368, 0.85);
  cityScene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff5e4, 1.35);
  sunLight.position.set(160, 260, 110);
  sunLight.castShadow = true;
  const shadowSize = isMobileScreen ? 1024 : 2048;
  sunLight.shadow.mapSize.width = shadowSize;
  sunLight.shadow.mapSize.height = shadowSize;
  sunLight.shadow.camera.near = 20;
  sunLight.shadow.camera.far = 900;
  const shadowExtent = 180;
  sunLight.shadow.camera.left = -shadowExtent;
  sunLight.shadow.camera.right = shadowExtent;
  sunLight.shadow.camera.top = shadowExtent;
  sunLight.shadow.camera.bottom = -shadowExtent;
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.03;
  cityScene.add(sunLight);
  cityScene.add(sunLight.target);

  const defaultSunDir = new THREE.Vector3(160, 260, 110).normalize();

  /**
   * Keeps the directional shadow frustum centered near the player/camera
   * so shadows remain crisp without needing a city-wide shadow map.
   */
  function updateSunTarget(targetPos, sunDir = defaultSunDir) {
    // Snap to 4m texel grid to prevent shadow swimming
    const snapX = Math.round(targetPos.x / 4) * 4;
    const snapZ = Math.round(targetPos.z / 4) * 4;
    const dist = 320;
    sunLight.target.position.set(snapX, 0, snapZ);
    sunLight.position.set(
      snapX + sunDir.x * dist,
      Math.max(40, sunDir.y * dist),
      snapZ + sunDir.z * dist
    );
  }

  return {
    renderer,
    camera,
    cityScene,
    sunLight,
    updateSunTarget,
  };
}
