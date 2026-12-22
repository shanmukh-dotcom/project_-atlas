export type MarsEventId =
  | 'dust-storm'
  | 'dust-devil'
  | 'cold-snap'
  | 'wind-gust'
  | 'comms-blackout';

export interface MarsEnvironmentEvent {
  id: MarsEventId;
  label: string;
  description: string;
  tauDelta: number;
  windDeltaMs: number;
  solHourOverride?: number;
  commsBlackout?: boolean;
  durationSec: number;
}

export const MARS_EVENT_CATALOG: Record<MarsEventId, MarsEnvironmentEvent> = {
  'dust-storm': {
    id: 'dust-storm',
    label: 'Regional Dust Storm',
    description: 'Raises optical depth τ to ~1.95, shrinks visibility, degrades Navcam/LiDAR/VO.',
    tauDelta: 1.5,
    windDeltaMs: 14,
    durationSec: 45,
  },
  'dust-devil': {
    id: 'dust-devil',
    label: 'Convective Dust Devil',
    description: 'Localized vortex gust (+11 m/s wind, slight τ pulse) with partial surface dust blow-off.',
    tauDelta: 0.25,
    windDeltaMs: 11,
    durationSec: 18,
  },
  'cold-snap': {
    id: 'cold-snap',
    label: 'Pre-Dawn Cold Snap',
    description: 'Jumps to 05:30 MTC pre-dawn (~-78°C air), spiking MMRTG survival heater demand.',
    tauDelta: 0,
    windDeltaMs: 0,
    solHourOverride: 5.5,
    durationSec: 30,
  },
  'wind-gust': {
    id: 'wind-gust',
    label: 'Strong Katabatic Gust',
    description: 'Raises wind velocity to ~24 m/s to compare thin CO₂ drag vs. Earth air.',
    tauDelta: 0.15,
    windDeltaMs: 18,
    durationSec: 20,
  },
  'comms-blackout': {
    id: 'comms-blackout',
    label: 'Orbiter Relay Blackout',
    description: 'Interrupts Earth–Mars command uplink/acknowledgement link until cleared.',
    tauDelta: 0,
    windDeltaMs: 0,
    commsBlackout: true,
    durationSec: 25,
  },
};
