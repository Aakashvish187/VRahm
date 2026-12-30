# VRAHM — Skills Discovery & Initialization

**Initialized:** 2026-12-30  
**Skill Root:** `C:\Users\Aakash\.gemini\config\skills\`  
**Total Globally Installed Three.js Skills Discovered:** **40**  
**Project Stack Preserved:** Vite `6.4.6`, Three.js `0.174.0`, MapLibre GL `6.23.1`, OpenStreetMap data, existing GLB assets, physics, navigation, property discovery, Builder Portal, Customer Dashboard, and Admin Control Center.

---

## 1. Core Requested Skills (Read & Verified Accessible)

| Skill | Status | Role & How to Apply in VRAHM |
| --- | --- | --- |
| `threejs-game-director` | Accessible (`SKILL.md` read) | End-to-end entrypoint and phase-gated router across gameplay, graphics, VFX, UI, debugging, asset generation, and QA. Maintains continuity and ensures evidence-backed completion before shipping. |
| `threejs-game-ui-designer` | Accessible (`SKILL.md` read) | HUD, menus, overlays, pause/settings, responsive mobile landscape layout, safe-area padding, touch targets, and text-fit checks across desktop and iPhone/Android viewports without duplicating game rules in UI code. |
| `threejs-gameplay-systems` | Accessible (`SKILL.md` read) | Core loop, vehicle handling/feel, camera follow/FOV, input ownership, collision/physics discipline, and deterministic simulation updates (preserving VRAHM's existing `vehiclePhysics.js`). |
| `threejs-image-generator` | Accessible (`SKILL.md` read) | 2D asset tooling via Gemini image API (`gemini-nano-banana-3`) for seamless PBR textures, pixel-aligned normal/roughness/AO maps, decals, icons, and sky plates when API keys are set and external generation is approved. Never called at runtime. |
| `threejs-qa-release` | Accessible (`SKILL.md` read) | Production build checks, static preview, console/page/network error capture, canvas-pixel inspection (`scripts/inspect-threejs-canvas.mjs`), mobile/desktop layout QA, and audio/animation verification. |

---

## 2. All 40 Globally Installed Three.js Skills

### Game Director, Gameplay, UI & QA (10)
- `threejs-game-director`
- `threejs-gameplay-systems`
- `threejs-game-ui-designer`
- `threejs-aaa-graphics-builder`
- `threejs-aaa-vfx-builder`
- `threejs-debug-profiler`
- `threejs-qa-release`
- `threejs-3d-generator`
- `threejs-image-generator`
- `threejs-audio-generator`

### Awesome Graphics & Rendering Specialists (30)
- `threejs-skill-router`
- `threejs-reference-reading`
- `threejs-scene-composition`
- `threejs-camera-direction`
- `threejs-procedural-animation`
- `threejs-procedural-architecture`
- `threejs-procedural-fields`
- `threejs-procedural-geometry`
- `threejs-procedural-materials`
- `threejs-procedural-planets`
- `threejs-procedural-vegetation`
- `threejs-procedural-vfx`
- `threejs-atmosphere-aerial-perspective`
- `threejs-bloom`
- `threejs-exposure-color-grading`
- `threejs-image-pipeline`
- `threejs-lighting-and-gi`
- `threejs-parallax-occlusion-mapping`
- `threejs-precipitation-surfaces`
- `threejs-raymarched-space-effects`
- `threejs-rendering-performance`
- `threejs-screen-space-ambient-occlusion`
- `threejs-shadow-systems`
- `threejs-spectral-ocean`
- `threejs-temporal-stability`
- `threejs-temporal-surfaces`
- `threejs-terrain-and-landscapes`
- `threejs-visual-validation`
- `threejs-volumetric-clouds`
- `threejs-water-optics`

---

## 3. Application Protocol for Future VRAHM Work

1. **Phase-gated routing:** Start with `threejs-game-director` or `threejs-skill-router` to load only the specialist skill(s) owning the defect or feature.
2. **Audit first:** Inspect VRAHM's existing modules (`src/core/engine.js`, `src/world/`, `src/graphics/`, `src/entities/`, `src/physics/`, `src/geo/`, `src/ui/`) and preserve all working functionality.
3. **Never replace advanced systems with placeholders:** Do not migrate frameworks (no React Three Fiber / WebGPU rewrite) or drop existing GLBs, OSM data, physics, GPS, or portals.
4. **Apply technical standards:**
   - Lighting/shadows: `threejs-lighting-and-gi` (`scripts/sun-sky.mjs`), `threejs-shadow-systems`, `threejs-exposure-color-grading`.
   - Geometry/city: `threejs-procedural-architecture`, `threejs-procedural-materials`, `threejs-procedural-vegetation`.
   - Performance: `threejs-rendering-performance`, keeping `EffectComposer`/`GTAOPass` off `low`/`mobile`/`medium`.
   - UI/QA: `threejs-game-ui-designer`, `threejs-qa-release`, `threejs-visual-validation`.
5. **Honest verification:** Always run `npm run build` and report browser visual QA honestly (note when Chrome DevTools / Playwright is unavailable in the host environment).

*No game source files were modified during this initialization task.*
