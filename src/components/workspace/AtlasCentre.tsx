import { useEffect } from 'react';
import {
  Activity,
  Brain,
  Compass,
  GraduationCap,
  Layers,
  Radar,
  Route,
  Wind,
  X,
} from 'lucide-react';
import { useWorkspaceStore, type WorkspaceTab } from '../../store/useWorkspaceStore';
import { TerrainTab } from './tabs/TerrainTab';
import { EnvironmentTab, PhysicsTab } from './tabs/PhysicsAndEnvTabs';
import { NavLabTab, SensorsTab } from './tabs/NavAndSensorsTabs';
import { AcademyTab, AiLabTab, MissionsTab } from './tabs/AiMissionsAcademyTabs';

const TABS: Array<{ id: WorkspaceTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'terrain', label: 'Terrain', icon: Layers },
  { id: 'physics', label: 'Physics', icon: Activity },
  { id: 'navigation', label: 'Nav Lab', icon: Route },
  { id: 'sensors', label: 'Sensors', icon: Radar },
  { id: 'ai', label: 'AI Lab', icon: Brain },
  { id: 'environment', label: 'Environment', icon: Wind },
  { id: 'missions', label: 'Missions', icon: Compass },
  { id: 'academy', label: 'Academy', icon: GraduationCap },
];

/**
 * Sleek dark-glass Research & Mission Centre overlay — closed by default
 * so the baseline 3D Martian experience remains 100% visually unchanged on load.
 */
export function AtlasCentre() {
  const isOpen = useWorkspaceStore((s) => s.isOpen);
  const setOpen = useWorkspaceStore((s) => s.setOpen);
  const activeTab = useWorkspaceStore((s) => s.activeTab);
  const setActiveTab = useWorkspaceStore((s) => s.setActiveTab);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, setOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 md:p-6 bg-black/55 backdrop-blur-sm pointer-events-auto">
      <div className="hud-panel-strong w-full max-w-5xl max-h-[88vh] flex flex-col overflow-hidden border border-white/18 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/12 bg-black/75">
          <div className="flex items-center gap-2.5">
            <span className="w-2 h-2 bg-orange-500 rotate-45 inline-block" />
            <span className="font-semibold tracking-[0.14em] text-xs md:text-sm uppercase text-white">
              ATLAS <span className="font-normal text-zinc-400">Research &amp; Mission Centre</span>
            </span>
          </div>
          <button
            onClick={() => setOpen(false)}
            className="text-zinc-400 hover:text-white cursor-pointer p-1"
            aria-label="Close ATLAS Centre"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Horizontal Tab Rail */}
        <nav className="shrink-0 flex overflow-x-auto overflow-y-hidden border-b border-white/12 bg-black/60">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id)}
                className={`shrink-0 flex items-center gap-1.5 px-3.5 py-2.5 font-mono text-[10px] uppercase tracking-[0.1em] whitespace-nowrap cursor-pointer border-b-2 transition ${
                  active
                    ? 'border-orange-500 text-white bg-orange-500/12'
                    : 'border-transparent text-zinc-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <Icon className="w-3.5 h-3.5 text-cyan-400" />
                {t.label}
              </button>
            );
          })}
        </nav>

        {/* Active Module Content */}
        <div className="flex-1 overflow-y-auto p-4 bg-[#08090d]/85">
          {activeTab === 'terrain' && <TerrainTab />}
          {activeTab === 'physics' && <PhysicsTab />}
          {activeTab === 'navigation' && <NavLabTab />}
          {activeTab === 'sensors' && <SensorsTab />}
          {activeTab === 'ai' && <AiLabTab />}
          {activeTab === 'environment' && <EnvironmentTab />}
          {activeTab === 'missions' && <MissionsTab />}
          {activeTab === 'academy' && <AcademyTab />}
        </div>
      </div>
    </div>
  );
}
