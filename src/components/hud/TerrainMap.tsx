import { useEffect, useMemo, useRef } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import { CELL_SIZE, GRID_HALF, GRID_RES } from '../../sim/astar';
import { roverRuntime } from '../../sim/roverRuntime';
import {
  CAUTION_SLOPE_DEG,
  MAX_TRAVERSABLE_SLOPE_DEG,
  PLAYABLE_HALF,
  sampleHeight,
  sampleSlopeDeg,
  sampleSoilType,
} from '../../sim/terrain';
import { useSimStore } from '../../store/useSimStore';

/**
 * Interactive top-down Martian terrain map displaying geological soil units
 * (bedrock, carbonate, regolith, sand traps), slopes, science targets,
 * wheel-encoder slip drift ghost, queued comms command, and AutoNav fog-of-war.
 */
export function TerrainMap({ size = 186, allowExpand = true }: { size?: number; allowExpand?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rocks = useSimStore((s) => s.rocks);
  const waypoint = useSimStore((s) => s.waypoint);
  const route = useSimStore((s) => s.route);
  const compareRoute = useSimStore((s) => s.compareRoute);
  const showCompareRoute = useSimStore((s) => s.showCompareRoute);
  const tool = useSimStore((s) => s.tool);
  const navStatus = useSimStore((s) => s.navStatus);
  const telemetry = useSimStore((s) => s.telemetry);
  const navKnowledgeMode = useSimStore((s) => s.navKnowledgeMode);
  const samplesCollected = useSimStore((s) => s.samplesCollected);
  const queuedCommand = useSimStore((s) => s.queuedCommand);
  const terrainRebuildTick = useSimStore((s) => s.terrainRebuildTick);
  const selectWaypoint = useSimStore((s) => s.selectWaypoint);
  const placeRock = useSimStore((s) => s.placeRock);
  const showMapExpanded = useSimStore((s) => s.showMapExpanded);
  const toggleMapExpanded = useSimStore((s) => s.toggleMapExpanded);

  const mapSize = showMapExpanded && allowExpand ? 310 : size;

  const terrainBitmap = useMemo(() => {
    void terrainRebuildTick;
    const res = 148;
    const off = document.createElement('canvas');
    off.width = res;
    off.height = res;
    const ctx = off.getContext('2d')!;
    const img = ctx.createImageData(res, res);
    const data = img.data;

    for (let py = 0; py < res; py++) {
      const z = ((py / (res - 1)) * 2 - 1) * PLAYABLE_HALF;
      for (let px = 0; px < res; px++) {
        const x = ((px / (res - 1)) * 2 - 1) * PLAYABLE_HALF;
        const h = sampleHeight(x, z);
        const slope = sampleSlopeDeg(x, z);
        const soil = sampleSoilType(x, z);
        const contour = Math.abs((h / 1.4) - Math.round(h / 1.4)) < 0.08 ? 14 : 0;

        let r = 24 + (h + 4) * 3.0 + contour;
        let g = 21 + (h + 4) * 2.2 + contour;
        let b = 22 + (h + 4) * 1.8 + contour;

        if (soil === 'sand') {
          r += 26;
          g += 19;
          b += 2;
        } else if (soil === 'bedrock') {
          r -= 6;
          g -= 5;
          b -= 2;
        } else if (soil === 'carbonate') {
          r += 16;
          g += 14;
          b += 10;
        }

        if (slope >= MAX_TRAVERSABLE_SLOPE_DEG) {
          r = 128;
          g = 36;
          b = 34;
        } else if (slope >= CAUTION_SLOPE_DEG) {
          r += 26;
          g += 12;
          b -= 6;
        }

        const idx = (py * res + px) * 4;
        data[idx] = Math.max(0, Math.min(255, r));
        data[idx + 1] = Math.max(0, Math.min(255, g));
        data[idx + 2] = Math.max(0, Math.min(255, b));
        data[idx + 3] = 255;
      }
    }

    ctx.putImageData(img, 0, 0);
    return off;
  }, [terrainRebuildTick]);

  const toCanvas = (x: number, z: number) => ({
    px: ((x / PLAYABLE_HALF) * 0.5 + 0.5) * mapSize,
    py: ((z / PLAYABLE_HALF) * 0.5 + 0.5) * mapSize,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = mapSize * dpr;
    canvas.height = mapSize * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.drawImage(terrainBitmap, 0, 0, mapSize, mapSize);

    // Tactical grid lines
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 6; i++) {
      const p = (i / 6) * mapSize;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, mapSize);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(mapSize, p);
      ctx.stroke();
    }

    // AutoNav Local fog-of-war mask over unexplored cells
    if (navKnowledgeMode === 'local') {
      const cellPx = mapSize / GRID_RES;
      ctx.fillStyle = 'rgba(6, 7, 10, 0.72)';
      const explored = roverRuntime.exploredGrid;
      for (let gz = 0; gz < GRID_RES; gz++) {
        for (let gx = 0; gx < GRID_RES; gx++) {
          if (!explored[gz * GRID_RES + gx]) {
            const wx = -GRID_HALF + gx * CELL_SIZE;
            const wz = -GRID_HALF + gz * CELL_SIZE;
            const { px, py } = toCanvas(wx, wz);
            ctx.fillRect(px - cellPx * 0.5, py - cellPx * 0.5, cellPx + 0.8, cellPx + 0.8);
          }
        }
      }
    }

    // Breadcrumb trail
    const trail = roverRuntime.breadcrumb;
    if (trail.length >= 2) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      trail.forEach((pt, idx) => {
        const { px, py } = toCanvas(pt.x, pt.z);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Comparison route
    if (showCompareRoute && compareRoute?.found && compareRoute.points.length >= 2) {
      ctx.strokeStyle = 'rgba(251, 146, 60, 0.85)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      compareRoute.points.forEach((pt, idx) => {
        const { px, py } = toCanvas(pt.x, pt.z);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Active cyan A* planned route
    if (route?.found && route.points.length >= 2) {
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.28)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      route.points.forEach((pt, idx) => {
        const { px, py } = toCanvas(pt.x, pt.z);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2;
      ctx.beginPath();
      route.points.forEach((pt, idx) => {
        const { px, py } = toCanvas(pt.x, pt.z);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }

    // Rocks (in AutoNav Local mode, only reveal discovered rocks!)
    const pxPerM = mapSize / (PLAYABLE_HALF * 2);
    for (let i = 0; i < rocks.length; i++) {
      const r = rocks[i];
      if (navKnowledgeMode === 'local' && !roverRuntime.discoveredRockIds.has(r.id)) continue;
      const { px, py } = toCanvas(r.x, r.z);
      const rr = Math.max(1.8, r.radius * pxPerM);
      ctx.beginPath();
      ctx.arc(px, py, rr, 0, Math.PI * 2);
      ctx.fillStyle = r.dynamic ? '#f97316' : 'rgba(212, 162, 134, 0.55)';
      ctx.fill();
      if (r.dynamic) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Science target diamond marker
      if (r.mineral) {
        const collected = samplesCollected.some((s) => s.rockId === r.id);
        ctx.fillStyle = collected ? '#10b981' : '#f59e0b';
        ctx.beginPath();
        ctx.moveTo(px, py - 4);
        ctx.lineTo(px + 3.5, py);
        ctx.lineTo(px, py + 4);
        ctx.lineTo(px - 3.5, py);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Queued Earth-Mars uplink command reticle
    if (queuedCommand) {
      const q = toCanvas(queuedCommand.targetX, queuedCommand.targetZ);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([2, 2]);
      ctx.beginPath();
      ctx.arc(q.px, q.py, 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Active waypoint
    if (waypoint) {
      const { px, py } = toCanvas(waypoint.x, waypoint.z);
      const color = navStatus === 'BLOCKED' ? '#ef4444' : '#22d3ee';
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(px, py, 5.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(px, py, 2, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }

    // Wheel-encoder dead-reckoning drift marker (orange ring when slip drift > 0.35m)
    if (roverRuntime.voDriftM > 0.35) {
      const enc = toCanvas(roverRuntime.encoderX, roverRuntime.encoderZ);
      ctx.strokeStyle = 'rgba(249, 115, 22, 0.85)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(enc.px, enc.py, 3.8, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Rover directional arrow & FOV cone
    const rv = toCanvas(roverRuntime.x, roverRuntime.z);
    ctx.save();
    ctx.translate(rv.px, rv.py);
    const screenAngle = Math.atan2(Math.cos(roverRuntime.heading), Math.sin(roverRuntime.heading));
    ctx.rotate(screenAngle);

    ctx.fillStyle = 'rgba(34, 211, 238, 0.16)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 26, -0.5, 0.5);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(6.5, 0);
    ctx.lineTo(-4.5, -4.2);
    ctx.lineTo(-2.5, 0);
    ctx.lineTo(-4.5, 4.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [
    mapSize,
    terrainBitmap,
    rocks,
    waypoint,
    route,
    compareRoute,
    showCompareRoute,
    navStatus,
    navKnowledgeMode,
    samplesCollected,
    queuedCommand,
    telemetry.x,
    telemetry.z,
    telemetry.headingDeg,
    telemetry.exploredPct,
  ]);

  const handleMapClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const u = (e.clientX - rect.left) / rect.width;
    const v = (e.clientY - rect.top) / rect.height;
    const wx = (u * 2 - 1) * PLAYABLE_HALF;
    const wz = (v * 2 - 1) * PLAYABLE_HALF;

    if (tool === 'rock') {
      placeRock(wx, wz, 1.75, true);
    } else {
      selectWaypoint(wx, wz, true);
    }
  };

  return (
    <div className="hud-panel w-fit overflow-hidden flex flex-col">
      <div className="flex items-center justify-between px-2 py-1 border-b border-white/12 bg-black/60">
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-[9px] tracking-[0.14em] uppercase text-zinc-200">
            Terrain Map
          </span>
          <span className="font-mono text-[8px] text-cyan-300/80">
            {navKnowledgeMode === 'local' ? `${telemetry.exploredPct.toFixed(0)}% MAPPED` : tool === 'rock' ? 'ROCK' : 'WP'}
          </span>
        </div>
        {allowExpand && (
          <button
            onClick={toggleMapExpanded}
            className="text-zinc-400 hover:text-white cursor-pointer p-0.5"
            title={showMapExpanded ? 'Shrink map' : 'Expand map'}
          >
            {showMapExpanded ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
          </button>
        )}
      </div>
      <div className="relative" style={{ width: mapSize, height: mapSize }}>
        <canvas
          ref={canvasRef}
          onClick={handleMapClick}
          style={{ width: mapSize, height: mapSize }}
          className={`block ${tool === 'rock' ? 'cursor-cell' : 'cursor-crosshair'}`}
        />
        <div className="pointer-events-none absolute bottom-1 right-1 font-mono text-[8px] text-white/60 bg-black/55 px-1">
          N -Z · 108m
        </div>
      </div>
    </div>
  );
}
