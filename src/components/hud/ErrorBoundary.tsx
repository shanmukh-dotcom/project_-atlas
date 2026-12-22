import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ATLAS WebGL Error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="w-full h-full flex flex-col items-center justify-center bg-[#09090b] text-white p-6 text-center">
          <div className="hud-panel max-w-md p-6 border-orange-500/40">
            <h1 className="font-semibold tracking-[0.14em] uppercase text-lg mb-2">
              WebGL 2 Renderer Unavailable
            </h1>
            <p className="font-mono text-xs text-zinc-400 leading-relaxed mb-4">
              ATLAS requires a WebGL 2 browser with hardware acceleration enabled.
              {this.state.message ? ` Details: ${this.state.message}` : ''}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-1.5 bg-white text-black font-mono text-xs uppercase tracking-wider cursor-pointer"
            >
              Reload Lab
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
