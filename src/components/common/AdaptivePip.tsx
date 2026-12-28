// ==============================================================================
// المنصة التعليمية الموحدة — المكوّن الذكي لشخصية Pip الحية (AdaptivePip)
// Lazy-loads shared flx-pip.js (0 KB initial bundle; never loads in Static mode).
// Automatically adapts between 3D WebGL2 -> 2.5D Canvas2D -> Zero-CPU Static SVG
// based on device capability, live FPS watchdog, battery saver, and user choice.
// ==============================================================================

import React, { useEffect, useRef, useState } from "react";
import { resolveLocalAssetUrl } from "../../lib/dataService";
import {
  reportPipLiveStatus,
  resolvePipSkinForTheme,
  shouldAvoidLoadingPipEngine,
  subscribePipRetest,
  usePipLiveStatus,
  usePipPrefs,
} from "../../lib/pipPrefs";
import type {
  FlxPipElementHandle,
  PipCapabilityReason,
  PipRuntimeTier,
} from "../../vendor/flx-pip";

const PIP_DARK_SRC = resolveLocalAssetUrl("icons/pip/pip-hero-carbon.svg");
const PIP_LIGHT_SRC = resolveLocalAssetUrl("icons/pip/pip-hero-ceramic.svg");

let pipSdkPromise: Promise<typeof import("../../vendor/flx-pip")> | null = null;

function ensurePipSdkLoaded(): Promise<typeof import("../../vendor/flx-pip")> {
  if (!pipSdkPromise) {
    pipSdkPromise = import("../../vendor/flx-pip");
  }
  return pipSdkPromise;
}

function readSiteLightMode(): boolean {
  if (typeof document === "undefined") return false;
  return document.documentElement.getAttribute("data-mode") === "light";
}

function readSiteThemeId(): string {
  if (typeof document === "undefined") return "obsidian";
  return document.documentElement.getAttribute("data-theme") || "obsidian";
}

export interface AdaptivePipProps {
  size: number;
  state?: string;
  skin?: "carbon-indigo" | "ceramic-pearl" | "ceramic-indigo" | "adaptive-carbon" | "adaptive-ceramic";
  accessory?: "grad-cap" | "none";
  interactive?: boolean;
  eyeTrack?: boolean;
  paused?: boolean;
  touchMode?: "scroll-safe" | "free";
  className?: string;
  ariaLabel?: string;
  onPipRef?: (el: FlxPipElementHandle | null) => void;
  onTap?: () => void;
  onDoubleTap?: () => void;
  onPet?: () => void;
}

export const AdaptivePip: React.FC<AdaptivePipProps> = ({
  size,
  state = "idle",
  skin,
  accessory = "grad-cap",
  interactive = true,
  eyeTrack = true,
  paused = false,
  touchMode = "scroll-safe",
  className = "",
  ariaLabel = "شخصية Pip التفاعلية",
  onPipRef,
  onTap,
  onDoubleTap,
  onPet,
}) => {
  const [prefs] = usePipPrefs();
  const liveStatus = usePipLiveStatus();
  const [sdkReady, setSdkReady] = useState<boolean>(
    () => typeof customElements !== "undefined" && Boolean(customElements.get("flx-pip"))
  );
  const [isLight, setIsLight] = useState<boolean>(readSiteLightMode);
  const [siteTheme, setSiteTheme] = useState<string>(readSiteThemeId);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const pipElRef = useRef<FlxPipElementHandle | null>(null);
  const callbacksRef = useRef({ onPipRef, onTap, onDoubleTap, onPet });
  callbacksRef.current = { onPipRef, onTap, onDoubleTap, onPet };

  const stayStatic = paused || shouldAvoidLoadingPipEngine(prefs, liveStatus);

  // Sync automatically with site light/dark mode and active theme attribute
  useEffect(() => {
    if (typeof MutationObserver === "undefined") return;
    const sync = () => {
      setIsLight(readSiteLightMode());
      setSiteTheme(readSiteThemeId());
    };
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-mode", "data-theme"],
    });
    return () => obs.disconnect();
  }, []);

  // Lazy-load shared flx-pip.js ONLY when live rendering is genuinely needed
  useEffect(() => {
    if (stayStatic || sdkReady) return;
    let alive = true;
    ensurePipSdkLoaded()
      .then(() => {
        if (alive) setSdkReady(true);
      })
      .catch(() => {
        // Keep clean static SVG fallback if chunk fails offline before first cache
      });
    return () => {
      alive = false;
    };
  }, [stayStatic, sdkReady]);

  // Report static fallback reason when engine intentionally stays unmounted
  useEffect(() => {
    if (paused) return;
    if (prefs.quality === "static") {
      reportPipLiveStatus({ tier: "static", reason: "manual" });
    } else if (stayStatic) {
      const reduced =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
      reportPipLiveStatus({
        tier: "static",
        reason: reduced ? "reduced-motion" : "battery-critical",
      });
    }
  }, [paused, prefs.quality, stayStatic]);

  // Mount and synchronize the real <flx-pip> custom element
  useEffect(() => {
    const host = hostRef.current;
    if (!host || stayStatic || !sdkReady) {
      if (pipElRef.current) {
        pipElRef.current.remove();
        pipElRef.current = null;
        callbacksRef.current.onPipRef?.(null);
      }
      return;
    }

    let el = pipElRef.current;
    if (!el) {
      el = document.createElement("flx-pip") as FlxPipElementHandle;
      host.innerHTML = "";
      host.appendChild(el);
      pipElRef.current = el;
      callbacksRef.current.onPipRef?.(el);
    }

    const curated = resolvePipSkinForTheme(siteTheme, isLight, prefs.matchTheme);
    const resolvedSkin = skin || curated.skin;
    const rendererAttr = prefs.quality === "auto" ? "auto" : prefs.quality;

    el.setAttribute("size", String(Math.round(size)));
    el.setAttribute("skin", resolvedSkin);
    el.setAttribute("primary", curated.primary);
    el.setAttribute("secondary", curated.secondary);
    el.setAttribute("theme", isLight ? "light" : "dark");
    el.setAttribute("renderer", rendererAttr);
    el.setAttribute("battery-saver", prefs.batterySaver ? "true" : "false");
    el.setAttribute("sound", prefs.sound ? "true" : "false");
    el.setAttribute("touch-mode", touchMode);
    el.setAttribute("accessory", accessory);
    el.setAttribute("interactive", interactive ? "true" : "false");
    el.setAttribute("eye-track", eyeTrack ? "true" : "false");
    if (state) el.setAttribute("state", state);

    const reportCurrent = () => {
      if (!el) return;
      reportPipLiveStatus({
        tier: el.activeTier || "2.5d",
        reason: el.tierReason || "auto-3d",
      });
    };
    reportCurrent();

    const onTierChange = (ev: Event) => {
      const detail = (ev as CustomEvent<{ tier: PipRuntimeTier; reason: PipCapabilityReason }>).detail;
      if (detail) reportPipLiveStatus({ tier: detail.tier, reason: detail.reason });
    };
    const onTapEv = () => callbacksRef.current.onTap?.();
    const onDoubleTapEv = () => callbacksRef.current.onDoubleTap?.();
    const onPetEv = () => callbacksRef.current.onPet?.();

    const unsubRetest = subscribePipRetest(() => {
      el?.retestCapability?.();
      reportCurrent();
    });

    el.addEventListener("pip-tier-change", onTierChange);
    el.addEventListener("pip-tap", onTapEv);
    el.addEventListener("pip-double-tap", onDoubleTapEv);
    el.addEventListener("pip-pet", onPetEv);

    return () => {
      unsubRetest();
      el?.removeEventListener("pip-tier-change", onTierChange);
      el?.removeEventListener("pip-tap", onTapEv);
      el?.removeEventListener("pip-double-tap", onDoubleTapEv);
      el?.removeEventListener("pip-pet", onPetEv);
    };
  }, [stayStatic, sdkReady, size, skin, accessory, isLight, siteTheme, prefs.quality, prefs.batterySaver, prefs.sound, prefs.matchTheme, touchMode, interactive, eyeTrack, state]);

  // Clean unmount teardown
  useEffect(() => {
    return () => {
      if (pipElRef.current) {
        pipElRef.current.remove();
        pipElRef.current = null;
        callbacksRef.current.onPipRef?.(null);
      }
    };
  }, []);

  if (stayStatic || !sdkReady) {
    return (
      <span
        className={`pip-static-emblem pip-adaptive-fallback ${className}`}
        style={{ width: size, height: size }}
        aria-label={ariaLabel}
      >
        <img
          src={PIP_DARK_SRC}
          alt=""
          className="pip-svg-dark"
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
        />
        <img
          src={PIP_LIGHT_SRC}
          alt=""
          className="pip-svg-light"
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
        />
      </span>
    );
  }

  return (
    <div
      ref={hostRef}
      className={`pip-adaptive-live ${className}`}
      style={{ width: size, height: size }}
      aria-label={ariaLabel}
    />
  );
};
