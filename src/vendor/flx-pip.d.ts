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
  triggerCapHop(strength?: number): void;
  feedAccel(ax?: number, ay?: number): void;
  retestCapability(): void;
  triggerGlance(dx: number, dy: number, durationMs?: number): void;
  nudgeFlight(vx?: number, vy?: number): void;
  reactScroll(deltaY: number): void;
  rig?: Record<string, unknown>;
}

export interface PipBoundsRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export declare class PipPlaygroundController {
  mode: string;
  motionState: string;
  bounds: PipBoundsRect;
  pipRadius: number;
  homeX: number;
  homeY: number;
  posX: number;
  posY: number;
  vx: number;
  vy: number;
  spinDeg: number;
  spinVel: number;
  bounceCombo: number;
  thrusterGlow: number;
  dragging: boolean;
  obstacles: PipBoundsRect[];
  trail: Array<{ x: number; y: number; age: number }>;
  sparks: Array<{ x: number; y: number; vx: number; vy: number; age: number; life: number; sz: number; col: string }>;
  rings: Array<{ x: number; y: number; r0: number; r1: number; age: number; life: number; col: string }>;
  popups: Array<{ x: number; y: number; vy: number; age: number; life: number; text: string; col: string }>;
  constructor();
  setLayout(bounds: PipBoundsRect, homeX: number, homeY: number, radius?: number): void;
  resetHome(): void;
  onGrabStart(ptrX: number, ptrY: number, rig: Record<string, unknown>): void;
  onPointerMove(ptrX: number, ptrY: number, rig: Record<string, unknown>): void;
  onGrabRelease(rig: Record<string, unknown>): void;
  hasActiveMotion(): boolean;
  step(dtRaw: number, rig: Record<string, unknown>): void;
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
