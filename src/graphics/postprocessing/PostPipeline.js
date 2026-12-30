import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { VolumetricFogPass } from './VolumetricFogPass.js';
import { DepthOfFieldPass } from './DepthOfFieldPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ColorGradingPass } from './ColorGradingPass.js';

/**
 * Single centralized post-processing pipeline for VRAHM (three@0.174.0).
 * Uses GTAOPass with Poisson denoising for subtle tire-to-road, building-to-ground,
 * and architectural contact occlusion, automatically scaling or bypassing on mobile/low.
 */
export function createPostPipeline({ renderer, scene, camera }) {
  const size = renderer.getSize(new THREE.Vector2());
  const w = Math.max(1, Math.round(size.x));
  const h = Math.max(1, Math.round(size.y));

  let composer = null;
  let renderPass = null;
  let gtaoPass = null;
  let volumetricPass = null;
  let dofPass = null;
  let bloomPass = null;
  let colorGradePass = null;
  let outputPass = null;

  let aoEnabled = true;
  let volumetricEnabled = true;
  let dofEnabled = true;
  let bloomEnabled = true;
  let colorGradeEnabled = true;
  let qualityMode = 'medium'; // 'low' | 'medium' | 'high' | 'ultra'
  let curW = w;
  let curH = h;

  function ensureComposer() {
    if (composer) return;
    composer = new EffectComposer(renderer);
    renderPass = new RenderPass(scene, camera);
    composer.addPass(renderPass);

    gtaoPass = new GTAOPass(scene, camera, curW, curH);
    gtaoPass.output = GTAOPass.OUTPUT.Default;
    gtaoPass.blendIntensity = 0.45;
    gtaoPass.updateGtaoMaterial({
      radius: 1.65,
      distanceExponent: 1.6,
      thickness: 1.0,
      scale: 1.0,
      samples: 16,
      distanceFallOff: 0.85,
    });
    gtaoPass.updatePdMaterial({
      lumaPhi: 10,
      depthPhi: 2,
      normalPhi: 3,
      radius: 6,
    });
    composer.addPass(gtaoPass);

    volumetricPass = new VolumetricFogPass(camera, curW, curH);
    volumetricPass.setDepthTexture(gtaoPass.depthTexture);
    composer.addPass(volumetricPass);

    dofPass = new DepthOfFieldPass(camera, curW, curH);
    dofPass.setDepthTexture(gtaoPass.depthTexture);
    composer.addPass(dofPass);

    bloomPass = new UnrealBloomPass(new THREE.Vector2(curW, curH), 0.22, 0.45, 0.92);
    composer.addPass(bloomPass);

    colorGradePass = new ColorGradingPass();
    composer.addPass(colorGradePass);

    outputPass = new OutputPass();
    composer.addPass(outputPass);
    applyQualityParams();
  }

  function applyQualityParams() {
    if (!gtaoPass) return;
    const isMobileViewport =
      typeof window !== 'undefined' &&
      (window.innerWidth < 768 ||
        (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0 && Math.min(window.innerWidth, window.innerHeight) < 768));
    const useMobileProfile = isMobileViewport || qualityMode === 'medium';

    if (qualityMode === 'low' || qualityMode === 'mobile' || !aoEnabled) {
      gtaoPass.enabled = false;
      if (volumetricPass) volumetricPass.enabled = false;
      if (dofPass) dofPass.enabled = false;
      if (bloomPass) bloomPass.enabled = false;
      if (colorGradePass) colorGradePass.enabled = false;
      return;
    }

    gtaoPass.enabled = true;
    const aoScale = useMobileProfile ? 0.65 : 1.0;
    const aoW = Math.max(1, Math.round(curW * aoScale));
    const aoH = Math.max(1, Math.round(curH * aoScale));
    gtaoPass.setSize(aoW, aoH);
    gtaoPass.pdSamples = useMobileProfile ? 8 : 16;
    gtaoPass.blendIntensity = useMobileProfile ? 0.38 : 0.48;
    gtaoPass.updateGtaoMaterial({
      radius: 1.65,
      distanceExponent: 1.6,
      thickness: 1.0,
      scale: 1.0,
      samples: useMobileProfile ? 10 : 16,
      distanceFallOff: 0.85,
    });

    if (volumetricPass) {
      // Enable volumetric fog/headlight beams on desktop High & Ultra (disabled on low/mobile)
      volumetricPass.enabled = volumetricEnabled && !isMobileViewport && (qualityMode === 'high' || qualityMode === 'ultra');
    }
    if (dofPass) {
      const allowDof = dofEnabled && !isMobileViewport && (qualityMode === 'high' || qualityMode === 'ultra');
      dofPass.enabled = allowDof;
      dofPass.setSampleCount(qualityMode === 'ultra' ? 12 : 8);
    }
    if (bloomPass) {
      bloomPass.enabled = bloomEnabled && !isMobileViewport && (qualityMode === 'high' || qualityMode === 'ultra');
    }
    if (colorGradePass) {
      colorGradePass.enabled = colorGradeEnabled && qualityMode !== 'low';
    }
  }

  function setQualityMode(mode) {
    qualityMode = mode || 'medium';
    if (qualityMode === 'low' || qualityMode === 'mobile') {
      if (gtaoPass) gtaoPass.enabled = false;
      return;
    }
    if (aoEnabled) {
      ensureComposer();
      applyQualityParams();
    }
  }

  function setAoEnabled(flag) {
    aoEnabled = Boolean(flag);
    if (aoEnabled && qualityMode !== 'low') {
      ensureComposer();
      applyQualityParams();
    } else if (gtaoPass) {
      gtaoPass.enabled = false;
    }
  }

  function setVolumetricEnabled(flag) {
    volumetricEnabled = Boolean(flag);
    applyQualityParams();
  }

  function setDofEnabled(flag) {
    dofEnabled = Boolean(flag);
    applyQualityParams();
  }

  function setDofParams(params) {
    dofPass?.updateFocus(params);
  }

  function setBloomEnabled(flag) {
    bloomEnabled = Boolean(flag);
    applyQualityParams();
  }

  function setColorGradeEnabled(flag) {
    colorGradeEnabled = Boolean(flag);
    applyQualityParams();
  }

  function setColorGradeProfile(profileId, opts) {
    colorGradePass?.setProfile(profileId, opts);
  }

  function setVolumetricParams(params) {
    volumetricPass?.updateParams(params);
  }

  function setSize(width, height) {
    curW = Math.max(1, Math.round(width));
    curH = Math.max(1, Math.round(height));
    if (composer) {
      composer.setSize(curW, curH);
      volumetricPass?.setSize(curW, curH);
      dofPass?.setSize(curW, curH);
      bloomPass?.setSize(curW, curH);
      applyQualityParams();
    }
  }

  function render(targetScene = scene, targetCamera = camera) {
    // Bypass EffectComposer completely on low/mobile/medium quality (60fps default), AO-disabled, or alternate scenes
    if (!aoEnabled || qualityMode === 'low' || qualityMode === 'mobile' || qualityMode === 'medium' || targetScene !== scene) {
      renderer.render(targetScene, targetCamera);
      return;
    }
    ensureComposer();
    if (renderPass) {
      renderPass.scene = targetScene;
      renderPass.camera = targetCamera;
    }
    if (gtaoPass) {
      gtaoPass.camera = targetCamera;
    }
    if (volumetricPass) {
      volumetricPass.camera = targetCamera;
    }
    if (dofPass) {
      dofPass.camera = targetCamera;
    }
    composer.render();
  }

  function dispose() {
    colorGradePass?.dispose?.();
    bloomPass?.dispose?.();
    dofPass?.dispose?.();
    volumetricPass?.dispose?.();
    gtaoPass?.dispose?.();
    composer?.dispose?.();
    composer = null;
    colorGradePass = null;
    bloomPass = null;
    dofPass = null;
    volumetricPass = null;
    gtaoPass = null;
    renderPass = null;
    outputPass = null;
  }

  return {
    setQualityMode,
    setAoEnabled,
    isAoEnabled: () => aoEnabled && qualityMode !== 'low' && qualityMode !== 'mobile',
    setVolumetricEnabled,
    isVolumetricEnabled: () => Boolean(volumetricPass?.enabled),
    setVolumetricParams,
    setDofEnabled,
    isDofEnabled: () => Boolean(dofPass?.enabled),
    setDofParams,
    setBloomEnabled,
    isBloomEnabled: () => Boolean(bloomPass?.enabled),
    setColorGradeEnabled,
    isColorGradeEnabled: () => Boolean(colorGradePass?.enabled),
    setColorGradeProfile,
    getQualityMode: () => qualityMode,
    setSize,
    render,
    dispose,
  };
}
