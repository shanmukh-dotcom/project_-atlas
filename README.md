# ATLAS — Mars Autonomous Navigation Simulator

Interactive browser-based 3D Mars rover simulator built around **NASA's Perseverance** GLB rover inside a Jezero Crater-inspired planetary environment. Demonstrates slope- and soil-aware A* pathfinding, reactive obstacle avoidance, `AutoNav Local` fog-of-war discovery, Mars gravity/MMRTG/thermal modeling, dynamic Sol lighting, SuperCam science sampling, and simulated Navcam perception views.

> **Simulation Notice:** Terrain is procedural Jezero-inspired (with an uploader for real grayscale NASA HiRISE/MRO `.png` DTMs). Perception overlays (bounding boxes, terrain segmentation, depth) are **simulated directly from 3D scene geometry and shaders** — no machine learning inference runs in the browser.

## Features

- **NASA Perseverance GLB + Procedural Fallback** — Loads `public/models/25042_Perseverance.glb` with split 6-wheel spinning & front/rear Ackermann-steering rigs, independent per-wheel vertical suspension grounding, Mastcam-Z head scanning, and toggleable `ATLAS-01 Proc` procedural fallback.
- **Jezero-Inspired Geological Surface** — Layered sedimentary canyon rim walls, impact craters with raised ejecta rims, tileable Sobel normal-mapped regolith ripples, pitted basalt boulders, cobble scatter, drifting dust devils, and distinct soil classes (`bedrock`, `carbonate`, `regolith`, `sand`) with physical friction `μ`, rolling resistance, sinkage, and chevron grouser tracks.
- **Slope- & Soil-Aware A* + Reactive Avoidance** — 8-connected A* costmap with `2.15m` clearance padding, corner guards, outward escape expansion, `Slope + Soil` vs `Distance-Only` comparison, reactive potential-field + tangent steering, dynamic `+ Rock on Route` replanning, and **`AutoNav Local` fog-of-war** discovery.
- **Mars Physics, MMRTG & Atmosphere** — Real `g = 3.71 m/s²`, `m = 1,025 kg`, normal force `mg cos θ`, traction limit `μN`, wheel-encoder vs. VO slip drift, steady `110 W` **MMRTG** + cold-weather heater load vs. battery buffer, `1× Real (4.2 cm/s) / 25× / 80×` time scales, dynamic **Sol Hr** (including Mie blue sunset halo) and **Dust τ** storm controls.
- **Science Cache, Comms Delay & DTM Loader** — 6 named mineral outcrops (`MÁAZ-01` .. `ROCHETTE-06`) with pulsing cyan SuperCam LIBS laser scan + sample tube log, toggleable simulated Earth–Mars one-way light-time command queue (`4s` scaled ≈ `11m` real), exportable JSON mission trace, and grayscale **HiRISE DTM (`.png`)** uploader.
- **Simulated Rover Cam (PiP & Full-Screen)** — `Mono`, occlusion-culled `Detect` boxes, `Segment` (`Safe`, `Slope / Loose Sand`, `Hazard`, `Rock`), and `Depth` (`1.5m–48m`), clearly marked `SIMULATED · GEOMETRY ONLY (NO ML)`.
- **One-Click Rehearsal Mode** — 3-second countdown + 72-second showcase sequence (`Stop` or `Esc` to cancel anytime).

## Local Setup

Requires **Node.js 22.12+** and npm.

```bash
npm install
npm run dev
```

## Production Build & Preview

```bash
npm run build
npm run preview
```

## Deploy to Vercel

1. Push this repository (including `package.json`, `package-lock.json`, and `public/models/25042_Perseverance.glb`) to GitHub.
   *(Tip: `public/models/mars_landscape.glb` and `mars_landscape (1).glb` are unused ~32.5 MB scans you can remove before pushing to keep deploys lean.)*
2. Import the repository in Vercel (`Vite` preset, build command `npm run build`, output directory `dist`).
3. Deploy and verify on desktop and mobile.

## Tech Stack

- React 19 + TypeScript
- Three.js + React Three Fiber + Drei
- Tailwind CSS v4
- Zustand
- Vite 6
