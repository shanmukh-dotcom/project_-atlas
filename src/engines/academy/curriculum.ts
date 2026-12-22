export type AcademyDiscipline =
  | 'Planetary Science'
  | 'Rover Engineering'
  | 'Autonomous Navigation'
  | 'Robotics Sensors'
  | 'Computer Vision'
  | 'AI & Machine Learning'
  | 'Mission Operations';

export type DifficultyTier = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';

export interface GuidedModule {
  id: string;
  title: string;
  discipline: AcademyDiscipline;
  tier: DifficultyTier;
  objective: string;
  background: string;
  instructions: string;
  expectedObservations: string;
  limitations: string;
  challengeId?: string;
}

export interface ChallengeRubric {
  id: string;
  title: string;
  tier: DifficultyTier;
  criteriaText: string;
  evaluate: (ctx: {
    distanceM: number;
    replanCount: number;
    samplesCount: number;
    batteryPct: number;
    voDriftM: number;
    exploredPct: number;
    navStatus: string;
  }) => { passed: boolean; progressLabel: string };
}

export const ACADEMY_MODULES: GuidedModule[] = [
  {
    id: 'geo-01',
    title: 'Explore Jezero-Inspired Terrain',
    discipline: 'Planetary Science',
    tier: 'BEGINNER',
    objective: 'Distinguish craters, layered canyon strata, bedrock, regolith, and loose aeolian sand traps.',
    background: 'Jezero Crater preserves basaltic crater floors, river-delta sediments, and wind-sculpted ripples with different grain sizes and bearing strengths.',
    instructions: 'Open Terrain tab → toggle Elevation, Slope, Geology, and Hazard overlays while orbiting the basin.',
    expectedObservations: 'Crater walls exceed 25° (impassable red); loose sand ellipses carry high hazard scores even on flat ground.',
    limitations: 'Terrain is procedural Jezero-inspired unless you upload a real grayscale NASA HiRISE DTM PNG.',
  },
  {
    id: 'eng-01',
    title: 'Mars Gravity & Wheel Slip on Sand',
    discipline: 'Rover Engineering',
    tier: 'INTERMEDIATE',
    objective: 'Observe how Mars gravity (3.71 m/s²) limits traction across bedrock vs. loose sand.',
    background: 'Lower gravity lowers normal force N = m·g·cos(θ) (~3.80 kN for 1,025 kg) without lowering inertia, reducing Coulomb traction μ·N.',
    instructions: 'Open Physics tab → drive across bedrock and then across a golden sand patch while watching wheel slip & sinkage.',
    expectedObservations: 'Grip falls from ~2.96 kN on bedrock to ~1.26 kN on sand, spiking slip ratio and chevron track depth.',
    limitations: 'Uses a documented quasi-static approximation rather than a calibrated Bekker-Wong terramechanics solver.',
    challengeId: 'ch-slip',
  },
  {
    id: 'nav-01',
    title: 'Navigate Around Dynamic Obstacles',
    discipline: 'Autonomous Navigation',
    tier: 'BEGINNER',
    objective: 'Experience A* replanning from the rover’s current pose when a new boulder appears.',
    background: 'Planetary rovers cannot rely on static pre-drive maps; obstacles spotted mid-drive require online replanning.',
    instructions: 'Click Start, then press "+ Rock on Route" to inject an orange-ringed boulder ahead of Perseverance.',
    expectedObservations: 'The cyan chevron ribbon instantly computes a safe clearance detour and the rover continues smoothly to the waypoint.',
    limitations: 'Grid planners approximate elongated boulders using oriented ellipses; continuous curvature constraints are not enforced inside grid A*.',
    challengeId: 'ch-detour',
  },
  {
    id: 'nav-02',
    title: 'Compare Dijkstra, A*, Weighted A*, D* Lite & RRT*',
    discipline: 'Autonomous Navigation',
    tier: 'ADVANCED',
    objective: 'Quantify speed vs. optimality vs. node expansion across 5 planning algorithms.',
    background: 'Uniform-cost Dijkstra guarantees optimal grid paths with high expansion; Weighted A* trades optimality for speed; RRT* explores continuous space probabilistically.',
    instructions: 'Open Nav Lab tab → click "Run 5-Planner Benchmark" using identical terrain and deterministic seed.',
    expectedObservations: 'Weighted A* expands fewer nodes than A* and far fewer than Dijkstra; RRT* generates jagged sampling trees before rewiring.',
    limitations: 'RRT* runtime and path length depend on iteration budget and seed.',
  },
  {
    id: 'sen-01',
    title: 'Localization Drift & Sensor Fusion',
    discipline: 'Robotics Sensors',
    tier: 'INTERMEDIATE',
    objective: 'Measure why wheel encoders drift from true position under slip and how VO/IMU fusion corrects it.',
    background: 'Dead reckoning integrates wheel rotations even when tires spin in loose sand; Visual Odometry restores accuracy until dust obscures contrast.',
    instructions: 'Open Sensors tab → switch on LiDAR Cloud, drive over sand, and compare Encoder vs. Fused Pose uncertainty (σ).',
    expectedObservations: 'Encoder slip error diverges over sand; Dust τ ≥ 1.9 degrades VO fixes and inflates uncertainty.',
    limitations: 'LiDAR and stereo depth are mathematically simulated from 3D geometry — no physical waveform modeling.',
    challengeId: 'ch-map',
  },
  {
    id: 'cv-01',
    title: 'Geometry vs. Shader Perception',
    discipline: 'Computer Vision',
    tier: 'INTERMEDIATE',
    objective: 'Compare monochrome Navcam, bounding boxes, semantic terrain colors, and linear depth.',
    background: 'Understanding what each perception channel reveals prevents over-trusting any single overlay.',
    instructions: 'Switch to Navcam and toggle MONO, DET, SEG, and DPT from the exact same rover pose.',
    expectedObservations: 'DET isolates discrete rocks; SEG reveals flat sand hazards invisible in silhouette; DPT exposes exact range ordering.',
    limitations: 'All four default Navcam modes are strictly geometry/shader-based with zero ML inference.',
  },
  {
    id: 'ml-01',
    title: 'Real ONNX Runtime Web Inference Benchmark',
    discipline: 'AI & Machine Learning',
    tier: 'ADVANCED',
    objective: 'Run a genuine browser neural network (WebGPU/WASM) and benchmark IoU/F1 honestly.',
    background: 'Real ML models fail under domain shift (twilight, dust) differently than deterministic geometry shaders.',
    instructions: 'Open AI Lab tab → Load ATLAS Terrain Patch MLP (.onnx) → Run Live Inference on the Navcam frame.',
    expectedObservations: 'Displays real provider (WebGPU/WASM), inference latency (ms), mean confidence, and class histogram.',
    limitations: 'Built-in 256-param MLP is trained on synthetic Mars-palette patches for pipeline demonstration — NOT a JPL flight detector.',
  },
  {
    id: 'ops-01',
    title: 'Light-Time Comms & Science Caching',
    discipline: 'Mission Operations',
    tier: 'ADVANCED',
    objective: 'Manage delayed command uplinks, collect mineral outcrops, and export reproducible mission reports.',
    background: 'Earth–Mars one-way light time ranges from ~3–22 min, forcing autonomous execution and structured telemetry archives.',
    instructions: 'Enable Earth–Mars comms delay, queue a waypoint near a gold outcrop, fire SuperCam LIBS scan, then save/export in Missions.',
    expectedObservations: 'Commands hold in uplink queue before execution; collected sample tubes persist in IndexedDB mission records.',
    limitations: '4-second comms delay is compressed for interactive testing (not live ephemeris timing).',
    challengeId: 'ch-science',
  },
];

export const ACADEMY_CHALLENGES: ChallengeRubric[] = [
  {
    id: 'ch-detour',
    title: 'Obstacle Detour Recovery',
    tier: 'BEGINNER',
    criteriaText: 'Trigger ≥ 1 live A* replan and reach ARRIVED with zero stalls.',
    evaluate: (c) => ({
      passed: c.replanCount >= 1 && c.navStatus === 'ARRIVED',
      progressLabel: `Replans: ${c.replanCount} · Status: ${c.navStatus}`,
    }),
  },
  {
    id: 'ch-science',
    title: 'Jezero Core Collector',
    tier: 'INTERMEDIATE',
    criteriaText: 'Collect ≥ 2 mineral science core tubes using SuperCam laser scan.',
    evaluate: (c) => ({
      passed: c.samplesCount >= 2,
      progressLabel: `${c.samplesCount}/2 tubes cached`,
    }),
  },
  {
    id: 'ch-energy',
    title: 'Energy-Conscious Traverse',
    tier: 'INTERMEDIATE',
    criteriaText: 'Travel ≥ 25 m while keeping battery buffer ≥ 85%.',
    evaluate: (c) => ({
      passed: c.distanceM >= 25 && c.batteryPct >= 85,
      progressLabel: `${c.distanceM.toFixed(1)}m · Batt ${c.batteryPct.toFixed(0)}%`,
    }),
  },
  {
    id: 'ch-map',
    title: 'AutoNav Local Explorer',
    tier: 'ADVANCED',
    criteriaText: 'Map ≥ 25% of the navigable Mars basin in AutoNav Local mode.',
    evaluate: (c) => ({
      passed: c.exploredPct >= 25,
      progressLabel: `${c.exploredPct.toFixed(0)}% / 25% mapped`,
    }),
  },
  {
    id: 'ch-slip',
    title: 'Observe Slip-Induced Drift',
    tier: 'INTERMEDIATE',
    criteriaText: 'Accumulate ≥ 0.5 m wheel-encoder slip drift vs. VO/true pose.',
    evaluate: (c) => ({
      passed: c.voDriftM >= 0.5,
      progressLabel: `Drift ${c.voDriftM.toFixed(2)}m / 0.50m`,
    }),
  },
  {
    id: 'ch-marathon',
    title: 'Long-Range Multi-Detour',
    tier: 'ADVANCED',
    criteriaText: 'Travel ≥ 75 m with ≥ 2 dynamic replans.',
    evaluate: (c) => ({
      passed: c.distanceM >= 75 && c.replanCount >= 2,
      progressLabel: `${c.distanceM.toFixed(1)}m · ${c.replanCount}/2 replans`,
    }),
  },
];
