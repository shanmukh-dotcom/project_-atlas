import { Component, Suspense, type ReactNode } from 'react';
import { useSimStore } from '../../store/useSimStore';
import { PerseveranceRover } from './PerseveranceRover';
import { RoverModel } from './RoverModel';

class ModelErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/**
 * Renders the real NASA Perseverance GLB rover by default with instant
 * fallback to the procedural ATLAS-01 rover while streaming or if toggled.
 */
export function RoverSwitch() {
  const roverVariant = useSimStore((s) => s.roverVariant);

  if (roverVariant === 'procedural') {
    return <RoverModel />;
  }

  return (
    <ModelErrorBoundary fallback={<RoverModel />}>
      <Suspense fallback={<RoverModel />}>
        <PerseveranceRover />
      </Suspense>
    </ModelErrorBoundary>
  );
}
