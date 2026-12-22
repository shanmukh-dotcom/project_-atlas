import { ErrorBoundary } from './components/hud/ErrorBoundary';
import { ManualPad } from './components/hud/ManualPad';
import { MissionHud } from './components/hud/MissionHud';
import { RehearsalOverlay } from './components/hud/RehearsalOverlay';
import { NavcamHudOverlay } from './components/perception/NavcamHudOverlay';
import { MarsScene } from './components/scene/MarsScene';

export function App() {
  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#070709] text-white">
      <ErrorBoundary>
        <MarsScene />
        <NavcamHudOverlay />
        <RehearsalOverlay />
        <MissionHud />
        <ManualPad />
      </ErrorBoundary>
    </main>
  );
}

export default App;
