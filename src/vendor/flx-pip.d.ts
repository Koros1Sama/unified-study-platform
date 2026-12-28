export type PipRuntimeTier = "3d" | "2.5d" | "static";

export type PipCapabilityReason =
  | "manual"
  | "auto-3d"
  | "small-size"
  | "software-gpu"
  | "low-hardware"
  | "save-data"
  | "watchdog"
  | "battery-low"
  | "battery-critical"
  | "reduced-motion"
  | "webgl-unavailable";

export interface PipBatterySnapshot {
  supported: boolean;
  level: number;
  charging: boolean;
}

export interface PipCapabilityDecision {
  tier: PipRuntimeTier;
  reason: PipCapabilityReason;
  recommendedFps: number;
}

export interface FlxPipElementHandle extends HTMLElement {
  readonly activeTier: PipRuntimeTier;
  readonly tierReason: PipCapabilityReason;
  setState(nameOrId: string | number): void;
  wake(): void;
  sleep(): void;
  triggerBonk(nx?: number, ny?: number): void;
  triggerDizzy(): void;
  triggerGiggle(): void;
  triggerCelebrate(): void;
  retestCapability(): void;
  triggerGlance(dx: number, dy: number, durationMs?: number): void;
  nudgeFlight(vx?: number, vy?: number): void;
  reactScroll(deltaY: number): void;
}

export function probePipWebGLSupport(): {
  supported: boolean;
  software: boolean;
  rendererName: string;
} ;

export function detectPipDeviceCapability(opts?: {
  sizePx?: number;
  batteryState?: PipBatterySnapshot | null;
  batterySaver?: boolean;
}): PipCapabilityDecision;

export function subscribePipBattery(
  onUpdate: (state: PipBatterySnapshot) => void
): () => void;

export function clearCachedPipWatchdogTier(): void;
