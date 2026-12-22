<div align="center">

<!-- ═══════════════════════════════════════════════════════════════════════ -->
<!--                      🚀 ATLAS · MARS MISSION LAB 🪐                    -->
<!-- ═══════════════════════════════════════════════════════════════════════ -->

# 🚀 ◈ ATLAS 🪐

### 🧑‍🚀 **Autonomous Terrain Analysis, Locomotion & Exploration System** 🛰️

*A cinematic, browser-native 3D Mars rover simulator & robotics research platform powered by NASA's Perseverance rover model, slope/soil-aware pathfinding, physics-inspired modeling, and real WebGPU ONNX inference.* 🌌

<br/>

[![Live Demo](https://img.shields.io/badge/LIVE_DEMO-Launch_on_Mars_🚀-f97316?style=for-the-badge)](https://project-atlas-five-liard.vercel.app/)
[![React 19](https://img.shields.io/badge/React-19-0f172a?style=for-the-badge&logo=react&logoColor=22d3ee)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-0f172a?style=for-the-badge&logo=typescript&logoColor=38bdf8)](https://www.typescriptlang.org)
[![Three.js](https://img.shields.io/badge/Three.js-R3F-0f172a?style=for-the-badge&logo=threedotjs&logoColor=f97316)](https://threejs.org)
[![ONNX Runtime Web](https://img.shields.io/badge/ONNX_Runtime-WebGPU_%2F_WASM-0f172a?style=for-the-badge&logo=onnx&logoColor=22d3ee)](https://onnxruntime.ai)
[![Vitest](https://img.shields.io/badge/Tests-31%2F31_Passing-0f172a?style=for-the-badge&logo=vitest&logoColor=10b981)](#local-setup--testing)

<br/>

[**🪐 Live App (Vercel)**](https://project-atlas-five-liard.vercel.app/)
&nbsp;·&nbsp;
[**🚀 Watch Full Demo (3:49)**](https://github.com/shanmukh-dotcom/project_-atlas/releases/download/v1.0.0/atlas-linkedin-demo-v3.mp4)
&nbsp;·&nbsp;
[**🛰️ Mission Gallery**](#-mission-gallery)
&nbsp;·&nbsp;
[**⚙️ Architecture**](#%EF%B8%8F-system-architecture)
&nbsp;·&nbsp;
[**🧑‍🚀 Research Modules**](#-engineering-modules-centre)

<br/>

<!-- Animated Preview GIF (autoplays silently right on GitHub!) -->
<img src="docs/screenshots/atlas-preview.gif" alt="ATLAS Mars Rover Live A* Replanning Preview" width="760" />

<br/>

> 🛸 **Live Mission Control:** **[https://project-atlas-five-liard.vercel.app/](https://project-atlas-five-liard.vercel.app/)** — opens straight into smooth **`Cinematic`** view with a quick guided pop-up tour for first-time explorers! 🧑‍🚀

</div>

---

## ☄️ Full Narrated Demo Video 🎬

Watch the complete **3 min 49 sec pure `Cinematic` walkthrough** — narrated step by step with visible cursor actions covering live A\* boulder replanning, `Navcam` perception, `Geology` overlays, 5-planner benchmarking, 3D LiDAR point clouds, real **WebGPU ONNX** inference, and Martian dust storms: 🌠

<div align="center">

[![Watch Full ATLAS Cinematic Demo](docs/screenshots/dust-storm-finale.png)](https://github.com/shanmukh-dotcom/project_-atlas/releases/download/v1.0.0/atlas-linkedin-demo-v3.mp4)

**[🚀 Download / Play `atlas-linkedin-demo-v3.mp4` (1280×720 · H.264 · GitHub Release `v1.0.0`)](https://github.com/shanmukh-dotcom/project_-atlas/releases/download/v1.0.0/atlas-linkedin-demo-v3.mp4)**

</div>

---

## ✨ Why ATLAS? 🌌

Testing planetary rover autonomy normally means configuring heavy stacks like **ROS 2 + Gazebo**. **ATLAS** was built for **🧑‍🚀 robotics students, 🛰️ aerospace engineers, 🔬 researchers, and 🔭 space enthusiasts** who want to open a single browser tab and:

- 🚀 Drive **NASA's Perseverance rover** across Jezero-inspired Martian terrain (defaults straight into smooth **`Cinematic`** tracking camera, then **auto-switches to `Chase`** as soon as you pick a destination!).
- 🪨 Drop boulders onto the live path and **watch slope- and soil-aware A\* replan in real time** with reactive steering and zero stalling.
- 🧭 Learn every control effortlessly via the **first-time guided pop-up bubble tour** (auto-advances in `3–5 s` per section, replayable anytime inside `Lab`).
- 📡 Inspect **6-wheel rocker-bogie loads, `110 W` MMRTG power flow, sensor noise, Kalman fusion, and 3D LiDAR scans**.
- 🧠 Compare **five independent path planners** (`Dijkstra`, `A*`, `Weighted A*`, `D* Lite`, `RRT*`) and run **genuine `onnxruntime-web` GPU inference via WebGPU**.

---

## 🛰️ Mission Gallery 🔭

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/hero-cinematic.png" alt="Hero Cinematic View" />
      <br/><b>🚀 Cinematic Hero View (Default)</b><br/><sub>NASA Perseverance GLB, canyon rim, Terrain Map &amp; live Rover Cam PiP</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/live-replanning.png" alt="Live A* Replanning" />
      <br/><b>☄️ Live A* Boulder Detour</b><br/><sub><code>+ Rock on Route</code> triggers dynamic replanning &amp; critical hazard boxes</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/terrain-geology.png" alt="Terrain Science Geology Overlay" />
      <br/><b>🪐 Terrain Science · Geology Overlay</b><br/><sub>Optional bedrock, regolith, carbonate &amp; loose sand strata layer</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/lidar-pointcloud.png" alt="3D LiDAR Point Cloud" />
      <br/><b>📡 3D LiDAR Point Cloud</b><br/><sub>Throttled 2 Hz laser returns scanning craters, terrain &amp; boulders</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/nav-benchmark.png" alt="5-Planner Benchmark Suite" />
      <br/><b>🛸 Nav Lab · 5-Planner Benchmark</b><br/><sub>Dijkstra, A*, Weighted A*, D* Lite &amp; continuous RRT* side by side</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/ai-lab-webgpu.png" alt="AI Lab WebGPU ONNX Inference" />
      <br/><b>🧠 AI Lab · Real WebGPU ONNX</b><br/><sub>Live pixel-level neural network segmentation running directly on GPU</sub>
    </td>
  </tr>
</table>

---

## ⚙️ System Architecture 🛰️

```mermaid
flowchart LR
    subgraph Scene["3D Mars Viewport (Three.js / R3F)"]
        A["Perseverance GLB\n6-Wheel Rig + Suspension"]
        B["Jezero-Inspired Terrain\n& Layered Canyon Rim"]
        C["Dynamic Sol Sky\n& Dust Atmosphere"]
        D["Optional 3D Overlays\nGeology · LiDAR · Nav Tree"]
    end

    subgraph Core["Simulation Core"]
        S["Zustand Stores\nuseSimStore / useWorkspaceStore"]
        P["RoverSimulationLoop\ng = 3.71 m/s² · A* + Reactive"]
        N["NavcamPipRenderer\nGeometry Shaders + Frame Capture"]
    end

    subgraph Centre["ATLAS Research & Mission Centre (8 Modular Engines)"]
        E1["Terrain Science\nPNG / GeoTIFF DEM"]
        E2["Rover Physics\nRocker-Bogie & MMRTG"]
        E3["Nav Research\n5 Planners + Benchmarks"]
        E4["Sensors\nStereo · LiDAR · IMU · Kalman"]
        E5["AI Lab\nLazy ONNX Runtime WebGPU"]
        E6["Environment\nCO₂ · Thermal · Storms"]
        E7["Missions\nIndexedDB + Replay + CSV"]
        E8["Academy\n7 Disciplines · 6 Challenges"]
    end

    Scene <--> P
    P <--> S
    N --> E5
    S <--> Centre
    E1 --> D
    E3 --> D
    E4 --> D
```

---

## 🛸 Core Simulator Features (Zero-Clutter Default View)

- **🎬 Smart Camera Flow (`Cinematic` → `Chase`)** — Opens in smooth **`Cinematic`** tracking orbit around Perseverance and **automatically switches to `Chase`** as soon as you pick a destination on Mars or the `Terrain Map`.
- **💬 First-Time Guided Tour** — Highlighted mission-control pop-up bubbles introduce every section (`Camera Views`, `Terrain Map`, `Rover Cam`, `Drive Controls`, `Centre`, `Lab`) for `3–5 s` each based on content length, with a countdown bar, `Next`/`Skip`, and **`Replay Quick Guide`** inside `Lab`.
- **🚀 NASA Perseverance GLB + Procedural Fallback** — Loads `public/models/25042_Perseverance.glb` with split 6-wheel spinning & Ackermann-steering rigs, independent vertical suspension travel (`[-0.22 m, +0.16 m]`), Mastcam-Z head scanning, and toggleable `ATLAS-01 Proc` fallback.
- **🪐 Jezero-Inspired Geological Terrain** — Layered sedimentary canyon walls, impact craters with raised ejecta rims, Sobel normal-mapped regolith ripples, basalt boulders, cobble scatter, dust devils, and four soil classes (`bedrock`, `carbonate`, `regolith`, `sand`).
- **🧭 Slope- & Soil-Aware A\* + Reactive Avoidance** — 8-connected A\* costmap with `2.15 m` clearance padding, corner guards, outward escape expansion, `Slope + Soil` vs `Distance-Only` comparison, dynamic `+ Rock on Route` replanning, and **`AutoNav Local` fog-of-war** discovery.
- **🔬 Science Cache & Comms Delay** — 6 named mineral outcrops (`MÁAZ-01` .. `ROCHETTE-06`) with SuperCam LIBS laser scan + sample tube cache, plus simulated Earth–Mars one-way light-time command queue (`4 s` sim ≈ `11 min` light time).
- **📷 Simulated Rover Cam (PiP & Full-Screen)** — `Mono`, occlusion-culled `Detect` boxes, `Segment`, and `Depth` (`1.5 m–48 m`), explicitly labeled **`SIMULATED · GEOMETRY ONLY (NO ML)`**.

---

## 🧑‍🚀 Engineering Modules (`Centre`)

All advanced engineering workspaces open cleanly via **`Centre`** in the top bar (all 3D overlays default **OFF** so the cinematic landing scene stays pristine):

| # | Module | Directory | Capabilities |
| :-: | :--- | :--- | :--- |
| 1 | **🪐 Terrain Science** | `src/engines/terrain/` | Explicit-scale PNG/WebP & uncompressed baseline GeoTIFF ingestion, elevation/slope/roughness/curvature grids, morphological geology estimates, explainable hazard scoring & 6 optional 3D overlays. |
| 2 | **⚙️ Rover Physics** | `src/engines/physics/` | Fixed `1/60 s` timestep accumulator, Mars `g = 3.71 m/s²`, 6-wheel rocker-bogie differential & load model, motor torque/gear ratio (`160:1`), slip/sinkage, fault codes & separated **`110 W` radioisotope MMRTG** power-flow SVG. |
| 3 | **🛸 Nav Research** | `src/engines/navigation/` | Independent `Dijkstra`, `A*`, `Weighted A* (ε = 1.8)`, `D* Lite`, and seeded continuous `RRT*`, oriented-ellipse clearance, tunable cost weights, multi-waypoint queue & deterministic 5-planner benchmark. |
| 4 | **📡 Sensor Suite** | `src/engines/sensors/` | Central Sensor Manager with fault injection, stereo disparity & uncertainty, throttled `2 Hz` 3D LiDAR point cloud + clusters, noisy/drifting 6-axis IMU, quantized wheel encoders, Kalman pose fusion & dust degradation. |
| 5 | **🧠 AI / ML Lab** | `src/engines/ml/` | Lazy-loaded **`onnxruntime-web`** (WebGPU → WASM fallback, zero initial bundle bloat), one-shot WebGL capture (`preserveDrawingBuffer: false`), custom `.onnx` upload & Precision/Recall/F1/IoU/mIoU helpers. |
| 6 | **🌪️ Environment** | `src/engines/environment/` | Ideal-gas CO₂ density (`ρ = P / (188.92·T_K)`), air/surface/WEB thermal-inertia ODE, thin-air drag, visibility/dust accumulation, Beer-Lambert irradiance, relative radiation index & 5 reproducible Mars events. |
| 7 | **🛰️ Missions & Replay** | `src/engines/missions/` | 8-stage mission state machine, IndexedDB persistence with in-memory fallback, non-destructive timeline scrubber + SVG telemetry chart, structured mission reports & JSON / unit-labeled CSV export. |
| 8 | **🧑‍🚀 Academy** | `src/engines/academy/` | 7-discipline curriculum (`Beginner` / `Intermediate` / `Advanced`), 6 live pass/fail engineering challenges & reproducible saved experiment snapshots. |

---

## 🛡️ Honest Simulation & ML Provenance Notice

ATLAS intentionally separates **verified calculations**, **engineering approximations**, and **real ML**:

- **Terrain:** Default Mars basin is procedural Jezero-inspired (not measured HiRISE telemetry unless you upload a scaled DEM raster). Geological classes are morphological estimates, not spectral mineral confirmations.
- **Default Navcam Views:** Purely geometry/shader projections — **no ML runs** in `MONO`, `DET`, `SEG`, or `DPT`.
- **AI Lab ONNX Model:** `public/models/atlas-terrain-mlp.onnx` (`1,087 B`, ONNX IR v7 / Opset 13) is a real `5 → 16 → 5` ReLU/Softmax MLP (`181` params) trained on synthetic Mars-palette patches to demonstrate genuine WebGPU/WASM execution & benchmarking — **not** a JPL/HiRISE-trained flight detector.
- **Physics & Environment:** Soil/rocker-bogie dynamics are documented quasi-static engineering approximations (not validated Bekker-Wong or proprietary JPL specs), and the radiation index is relative exposure (not calibrated mSv dosimetry).

---

## ⌨️ Controls & Shortcuts

| Input | Action |
| :--- | :--- |
| `Orbit` / `Chase` / `Cinematic` / `Navcam` | Switch camera view (defaults to **`Cinematic`**, auto-switches to **`Chase`** when picking a waypoint) |
| `W A S D` / Arrow Keys | Manual driving (auto-switches from `Auto` to `Manual`) |
| `Space` | Pause / Resume simulation |
| `Esc` | Dismiss Guide, close `Centre`, exit `Navcam`, close `Lab`, or cancel `Rehearse` |
| Click terrain / map | Set waypoint (switches to **`Chase`**) or place boulder |
| `+ Rock on Route` | Drop a boulder onto the active cyan path to trigger live replanning |

---

## Local Setup & Testing 🔬

Requires **Node.js 22.12+** and npm.

```bash
git clone https://github.com/shanmukh-dotcom/project_-atlas.git
cd project_-atlas
npm install
npm test      # Runs Vitest suite (8 files · 31 unit tests)
npm run dev   # Starts local Vite dev server
```

### Production Build & Preview

```bash
npm run build
npm run preview
```

### Live Deployment (Vercel) ▲

- **Production:** [https://project-atlas-five-liard.vercel.app/](https://project-atlas-five-liard.vercel.app/)
- **One-click clone & deploy:** [Deploy on Vercel](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fshanmukh-dotcom%2Fproject_-atlas)
- [vercel.json](vercel.json) automatically serves `.wasm` (`application/wasm`), `.onnx` (`application/octet-stream`), and `.glb` (`model/gltf-binary`) with explicit MIME headers.

---

## 🧰 Tech Stack

`React 19` · `TypeScript 5.8 (strict)` · `Three.js` · `React Three Fiber` · `Drei` · `Tailwind CSS v4` · `Zustand` · `ONNX Runtime Web (WebGPU / WASM)` · `Vite 6` · `Vitest 5`

<div align="center">

<br/>

🚀 Built by **[Shanmukh](https://github.com/shanmukh-dotcom)** 🧑‍🚀 · Explore Mars. Question every equation. 🌌🪐

</div>
