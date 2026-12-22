import { ErrorBoundary } from './components/hud/ErrorBoundary';
import { FirstTimeGuide } from './components/hud/FirstTimeGuide';
import { ManualPad } from './components/hud/ManualPad';
import { MissionHud } from './components/hud/MissionHud';
import { RehearsalOverlay } from './components/hud/RehearsalOverlay';
import { NavcamHudOverlay } from './components/perception/NavcamHudOverlay';
import { MarsScene } from './components/scene/MarsScene';
import { AtlasCentre } from './components/workspace/AtlasCentre';
import { registerProceduralResetHook } from './engines/terrain/terrainDataManager';
import { clearDtmHeightmap } from './sim/terrain';

registerProceduralResetHook(clearDtmHeightmap);

export function App() {
  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#070709] text-white">
      <ErrorBoundary>
        <MarsScene />
        <NavcamHudOverlay />
        <RehearsalOverlay />
        <MissionHud />
        <ManualPad />
        <FirstTimeGuide />
        <AtlasCentre />
      </ErrorBoundary>
    </main>
  );
}

export default App;
