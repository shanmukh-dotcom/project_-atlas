# ATLAS — Autonomous Terrain Analysis, Locomotion and Exploration System

Interactive browser-based 3D Mars rover simulator and modular robotics research platform built around **NASA's Perseverance** GLB rover inside a Jezero Crater-inspired planetary environment. Preserves the cinematic Mars simulation while adding an opt-in **ATLAS Research & Mission Centre** (`Centre` button in the top bar) covering Terrain Science, Rover Physics, Navigation Research, Sensor Simulation, real **ONNX Runtime Web** ML inference, Mars Environmental Science, Mission Operations/Replay, and Academy/Challenges.

> **Simulation & ML Notice:** The default terrain is procedural Jezero-inspired (with an uploader requiring explicit elevation/span metadata for real grayscale PNG / uncompressed baseline GeoTIFF DTMs). Default Navcam overlays (`MONO`, `DET`, `SEG`, `DPT`) are **simulated directly from 3D scene geometry and shaders (`SIMULATED · GEOMETRY ONLY — NO ML`)**. Real browser ML inference runs **only** when explicitly activated in `Centre → AI Lab`, using a lazy-loaded `onnxruntime-web` model (`public/models/atlas-terrain-mlp.onnx`, 181-parameter synthetic Mars-palette MLP — a real WebGPU/WASM execution & benchmarking demonstration, not a JPL/HiRISE-trained flight detector).

## Core Simulation Features (Default View)

- **NASA Perseverance GLB + Procedural Fallback** — Loads `public/models/25042_Perseverance.glb` with split 6-wheel spinning & front/rear Ackermann-steering rigs, independent per-wheel vertical suspension grounding, Mastcam-Z head scanning, and toggleable `ATLAS-01 Proc` procedural fallback.
- **Jezero-Inspired Geological Surface** — Layered sedimentary canyon rim walls, impact craters with raised ejecta rims, tileable Sobel normal-mapped regolith ripples, pitted basalt boulders, cobble scatter, drifting dust devils, and distinct soil classes (`bedrock`, `carbonate`, `regolith`, `sand`) with physical friction `μ`, rolling resistance, sinkage, and chevron grouser tracks.
- **Slope- & Soil-Aware A* + Reactive Avoidance** — 8-connected A* costmap with `2.15m` clearance padding, corner guards, outward escape expansion, `Slope + Soil` vs `Distance-Only` comparison, reactive potential-field + tangent steering, dynamic `+ Rock on Route` replanning, and **`AutoNav Local` fog-of-war** discovery.
- **Mars Physics, MMRTG & Atmosphere** — Real `g = 3.71 m/s²`, `m = 1,025 kg`, normal force `mg cos θ`, traction limit `μN`, wheel-encoder vs. VO slip drift, steady `110 W` **MMRTG** + cold-weather heater load vs. battery buffer, `1× Real (4.2 cm/s) / 25× / 80×` time scales, dynamic **Sol Hr** (including Mie blue sunset halo) and **Dust τ** storm controls.
- **Science Cache, Comms Delay & DTM Loader** — 6 named mineral outcrops (`MÁAZ-01` .. `ROCHETTE-06`) with pulsing cyan SuperCam LIBS laser scan + sample tube log, toggleable simulated Earth–Mars one-way light-time command queue (`4s` scaled ≈ `11m` real), exportable JSON mission trace, and grayscale **HiRISE DTM (`.png`)** uploader.
- **Simulated Rover Cam (PiP & Full-Screen)** — `Mono`, occlusion-culled `Detect` boxes, `Segment` (`Safe`, `Slope / Loose Sand`, `Hazard`, `Rock` via shared `uSoilTex` lookup), and `Depth` (`1.5m–48m`), clearly marked `SIMULATED · GEOMETRY ONLY (NO ML)`.
- **One-Click Rehearsal Mode** — 3-second countdown + 72-second showcase sequence (`Stop` or `Esc` to cancel anytime).

## ATLAS Research & Mission Centre (`Centre`, All Optional & Default Off)

1. **Terrain Science (`src/engines/terrain/`)** — Explicit-scale PNG/WebP & uncompressed baseline GeoTIFF ingestion, elevation/slope/roughness/curvature grids, morphological geology estimation (labeled as estimate, not spectral confirmation), explainable hazard scores & thresholds, dataset switching/procedural reset, and optional 3D draped overlays (`Elevation`, `Slope`, `Roughness`, `Geology`, `Traversability`, `Hazard`).
2. **Rover Physics (`src/engines/physics/`)** — Fixed `1/60s` timestep accumulator, 6-wheel rocker-bogie differential & load-distribution model, motor torque/gear-ratio (160:1) & quasi-static soil slip/sinkage approximation (not proprietary JPL specs or validated Bekker-Wong), mobility fault codes, and separated MMRTG/computing/heater/motor/instrument/aux power-flow SVG diagram.
3. **Navigation Research (`src/engines/navigation/`)** — Independent `Dijkstra`, `A*`, `Weighted A* (ε = 1.8)`, `D* Lite`, and seeded continuous `RRT*` planners alongside the default A* engine, oriented-ellipse rock clearance, configurable cost weights, multi-waypoint queue, deterministic 5-planner benchmark, and optional 3D explored-nodes/tree overlay.
4. **Sensors & Perception (`src/engines/sensors/`)** — Central Sensor Manager with independent enable/fault toggles, stereo disparity & quadratic depth uncertainty, throttled `2 Hz` 3D LiDAR point cloud + obstacle clustering (default off), noisy/drifting 6-axis IMU, quantized 6-wheel encoders, Kalman-inspired pose fusion, and dust optical-depth degradation.
5. **AI / ML Lab (`src/engines/ml/`)** — Lazy-loaded `onnxruntime-web` adapter (WebGPU → WASM fallback, zero CDN/initial-bundle impact), one-shot live WebGL frame capture (`preserveDrawingBuffer` stays `false`), custom `.onnx` upload, pixel-level Precision/Recall/F1/IoU/mIoU benchmarking helpers against labeled masks, and explicit model provenance/limitations.
6. **Mars Environmental Science (`src/engines/environment/`)** — CO₂ ideal-gas density (`ρ = P / (188.92·T_K)`), air/surface/WEB thermal-inertia ODE, thin-air aerodynamic drag, dust optical depth/visibility/optional accumulation, Beer-Lambert solar irradiance, relative radiation index (not calibrated mSv dosimetry), and 5 reproducible environmental events (`Regional Dust Storm`, `Local Dust Devil`, `Cold Snap`, `Solar Conjunction Blackout`, etc.).
7. **Mission Operations & Replay (`src/engines/missions/`)** — 8-stage state machine, IndexedDB mission persistence with in-memory fallback, non-destructive replay timeline scrubber + SVG telemetry chart, structured mission reports, and JSON / unit-labeled CSV exports.
8. **Academy & Research Centre (`src/engines/academy/`)** — 7-discipline curriculum, Beginner/Intermediate/Advanced guided modules, 6 live pass/fail engineering challenges, and reproducible saved experiment snapshots.

## Local Setup & Tests

Requires **Node.js 22.12+** and npm.

```bash
npm install
npm test
npm run dev
```

Unit tests (`vitest`) cover all 8 engine modules under `src/engines/*/*.test.ts`.

## Production Build & Preview

```bash
npm run build
npm run preview
```

## Deploy to Vercel

1. Push this repository (including `package.json`, `package-lock.json`, `public/models/25042_Perseverance.glb`, and `public/models/atlas-terrain-mlp.onnx`) to GitHub.
   *(Tip: `public/models/mars_landscape.glb` and `mars_landscape (1).glb` are unused ~32.5 MB scans excluded by `.gitignore`.)*
2. Import the repository in Vercel (`Vite` preset, build command `npm run build`, output directory `dist`).
3. Deploy and verify on desktop and mobile.

## Tech Stack

- React 19 + TypeScript (strict)
- Three.js + React Three Fiber + Drei
- Tailwind CSS v4 + Zustand
- ONNX Runtime Web (lazy-loaded WebGPU/WASM)
- Vite 6 + Vitest 5
