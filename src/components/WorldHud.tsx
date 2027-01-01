import React, { useEffect, useRef, useState } from 'react';
import {
  BellOff,
  Car,
  Eye,
  Maximize2,
  Siren,
  SlidersHorizontal,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { CameraMode, MovementMode } from '../types/world';

export interface WorldHudStats {
  x: number;
  z: number;
  speedKmh: number;
  gear: string;
  rpm: number;
  braking: boolean;
  boosting: boolean;
  fps: number;
  stamina: number;
  health: number;
  nearCar: boolean;
  nearCarLabel: string;
  activeCarLabel: string;
  sirenLabel?: string;
  toastText: string;
  toastSeq: number;
}

interface WorldHudProps {
  movementMode: MovementMode;
  cameraMode: CameraMode;
  onToggleCamera: () => void;
  onToggleVehicle: () => void;
  onHorn: () => void;
  sirenMuted: boolean;
  onToggleSiren: () => void;
  muted: boolean;
  onToggleMute: () => void;
  radarCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  radarSize: number;
  onOpenMap: () => void;
  onOpenGraphics: () => void;
  onJoystickChange: (jx: number, jy: number) => void;
  onTouchSprintChange: (pressed: boolean) => void;
  onTouchJumpChange: (pressed: boolean) => void;
  rotatedPortrait?: boolean;
  lowEnd?: boolean;
  stats: WorldHudStats;
}

function detectTouchOnlyDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const hasCoarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const hasHover = window.matchMedia?.('(any-hover: hover)').matches ?? false;
  return hasCoarse && navigator.maxTouchPoints > 0 && !hasHover;
}

export const WorldHud: React.FC<WorldHudProps> = ({
  movementMode,
  cameraMode,
  onToggleCamera,
  onToggleVehicle,
  onHorn,
  sirenMuted,
  onToggleSiren,
  muted,
  onToggleMute,
  radarCanvasRef,
  radarSize,
  onOpenMap,
  onOpenGraphics,
  onJoystickChange,
  onTouchSprintChange,
  onTouchJumpChange,
  rotatedPortrait = false,
  lowEnd = false,
  stats,
}) => {
  const joyRef = useRef<HTMLDivElement | null>(null);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0, active: false });
  const [isMobileTouch, setIsMobileTouch] = useState<boolean>(detectTouchOnlyDevice);

  useEffect(() => {
    if (isMobileTouch) return;
    const onTouchStart = () => setIsMobileTouch(true);
    window.addEventListener('touchstart', onTouchStart, {
      passive: true,
      once: true,
    });
    return () => {
      window.removeEventListener('touchstart', onTouchStart);
    };
  }, [isMobileTouch]);

  const updateJoystick = (clientX: number, clientY: number) => {
    const el = joyRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const maxR = Math.min(rect.width, rect.height) * 0.38;
    const physDx = clientX - cx;
    const physDy = clientY - cy;
    let dx = rotatedPortrait ? physDy : physDx;
    let dy = rotatedPortrait ? -physDx : physDy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setJoyKnob({ x: dx, y: dy, active: true });
    onJoystickChange(dx / maxR, dy / maxR);
  };

  const resetJoystick = () => {
    setJoyKnob({ x: 0, y: 0, active: false });
    onJoystickChange(0, 0);
  };

  const inVehicle = movementMode === 'vehicle';
  const sirenIsOn = Boolean(stats.sirenLabel?.startsWith('Siren ON'));

  const rpmSegments = 20;
  const activeSegments = Math.round(
    Math.max(0, Math.min(1, stats.rpm)) * rpmSegments
  );

  return (
    <div className="pointer-events-none fixed inset-0 z-10 select-none">
      {/* Top-Left FPS Counter */}
      <div
        className={`fixed top-3 left-3 sm:top-5 sm:left-5 flex items-baseline gap-1.5 rounded-lg border border-white/10 px-2.5 py-1 shadow-md ${
          lowEnd ? 'bg-slate-950/90' : 'bg-slate-950/70 backdrop-blur-sm'
        }`}
      >
        <span
          className={`font-mono-tabular text-xs font-bold ${
            stats.fps >= 45
              ? 'text-emerald-400'
              : stats.fps >= 25
                ? 'text-amber-400'
                : 'text-rose-400'
          }`}
        >
          {stats.fps}
        </span>
        <span className="text-[10px] font-semibold tracking-wider text-slate-400">
          FPS
        </span>
      </div>

      {/* Top-Right Compact Graphics, Camera & Mute Audio Toggles */}
      <div className="fixed top-3 right-3 sm:top-5 sm:right-5 flex items-center gap-2">
        <button
          type="button"
          onClick={onOpenGraphics}
          aria-label="Open graphics settings"
          title="Graphics Settings (O)"
          className="pointer-events-auto flex h-10 items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-950/85 px-3 text-xs font-medium text-slate-200 shadow-lg transition-colors hover:bg-slate-900 cursor-pointer sm:h-9"
        >
          <SlidersHorizontal className="h-4 w-4 text-sky-400" />
          <span className="hidden sm:inline whitespace-nowrap">Graphics</span>
        </button>
        <button
          type="button"
          onClick={onToggleCamera}
          aria-label={cameraMode === 'first' ? 'Switch to 3rd person view' : 'Switch to first person view'}
          title={cameraMode === 'first' ? '3rd Person View (C)' : 'First Person View (C)'}
          className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-950/85 text-slate-200 shadow-lg transition-colors hover:bg-slate-900 cursor-pointer sm:h-9 sm:w-9"
        >
          {cameraMode === 'first' ? (
            <Eye className="h-4 w-4 text-sky-400" />
          ) : (
            <Video className="h-4 w-4 text-slate-300" />
          )}
        </button>
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          title={muted ? 'Unmute (M)' : 'Mute (M)'}
          className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-950/85 text-slate-200 shadow-lg transition-colors hover:bg-slate-900 cursor-pointer sm:h-9 sm:w-9"
        >
          {muted ? (
            <VolumeX className="h-4 w-4 text-slate-400" />
          ) : (
            <Volume2 className="h-4 w-4 text-emerald-400" />
          )}
        </button>
      </div>

      {/* Brief floating status popup */}
      {stats.toastText && (
        <div
          key={stats.toastSeq}
          className="fixed top-14 left-1/2 -translate-x-1/2 rounded-xl border border-sky-400/50 bg-slate-950/90 px-4 py-1.5 text-xs sm:text-sm font-bold tracking-tight text-sky-200 shadow-xl"
        >
          {stats.toastText}
        </div>
      )}

      {/* Desktop Contextual Enter/Exit Car Prompt (bottom-center) */}
      {!isMobileTouch && (inVehicle || stats.nearCar) && (
        <div className="pointer-events-auto fixed bottom-6 left-1/2 -translate-x-1/2">
          <button
            type="button"
            onClick={onToggleVehicle}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700/80 bg-slate-950/88 px-3.5 py-1.5 text-xs font-medium text-slate-100 shadow-md cursor-pointer transition-colors hover:bg-slate-900"
          >
            <Car className="h-3.5 w-3.5 text-amber-400" />
            <span>
              {inVehicle
                ? `Exit ${stats.activeCarLabel}`
                : `Enter ${stats.nearCarLabel}`}
            </span>
            <kbd className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-mono-tabular text-slate-300">
              F
            </kbd>
          </button>
        </div>
      )}

      {/* Bottom-Left GTA-Style Rotating Minimap + Health & Stamina Bars (Mobile Joystick shown ONLY on touch devices) */}
      <div className="fixed bottom-3 left-3 sm:bottom-5 sm:left-5 flex flex-col items-start gap-2">
        {isMobileTouch && (
          <div
            ref={joyRef}
            onPointerDown={(e) => {
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // ignore unsupported pointer capture
              }
              updateJoystick(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (!joyKnob.active) return;
              updateJoystick(e.clientX, e.clientY);
            }}
            onPointerUp={(e) => {
              try {
                e.currentTarget.releasePointerCapture(e.pointerId);
              } catch {
                // ignore
              }
              resetJoystick();
            }}
            onPointerCancel={resetJoystick}
            aria-label="Movement joystick"
            className="pointer-events-auto relative flex h-20 w-20 items-center justify-center rounded-full border border-slate-700/80 bg-slate-950/75 shadow-md"
          >
            <div
              style={{
                transform: `translate3d(${joyKnob.x}px, ${joyKnob.y}px, 0)`,
              }}
              className="h-8 w-8 rounded-full bg-white/90 shadow-sm"
            />
          </div>
        )}

        <button
          type="button"
          onClick={onOpenMap}
          aria-label="Click to open interactive map"
          title="Click to open full map (Tab / G)"
          className="pointer-events-auto group relative overflow-hidden rounded-xl border-2 border-slate-900/90 bg-slate-950 text-left shadow-xl transition-all hover:border-sky-400/80 cursor-pointer"
        >
          <canvas
            ref={radarCanvasRef}
            width={radarSize}
            height={radarSize}
            style={{ width: radarSize, height: radarSize }}
            className="block"
          />
          <span className="pointer-events-none absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-md bg-slate-950/80 text-slate-200 opacity-85 transition-opacity group-hover:opacity-100">
            <Maximize2 className="h-3 w-3" />
          </span>
          <div className="grid grid-cols-2 gap-1 bg-slate-950 p-1">
            <div
              className="h-1.5 overflow-hidden rounded-[2px] bg-emerald-950"
              title="Health"
            >
              <div
                className="h-full bg-emerald-500 transition-[width] duration-150"
                style={{ width: `${Math.max(0, Math.min(100, stats.health))}%` }}
              />
            </div>
            <div
              className="h-1.5 overflow-hidden rounded-[2px] bg-sky-950"
              title="Stamina"
            >
              <div
                className={`h-full transition-[width] duration-75 ${
                  stats.stamina < 20 ? 'bg-amber-400' : 'bg-sky-400'
                }`}
                style={{ width: `${Math.max(0, Math.min(100, stats.stamina))}%` }}
              />
            </div>
          </div>
        </button>
      </div>

      {/* Bottom-Right: Siren ON/OFF Button (Police / Ambulance) + Touch Action Buttons on Mobile ONLY */}
      <div className="fixed bottom-3 right-3 sm:bottom-5 sm:right-5 flex flex-col items-end gap-2">
        {isMobileTouch && (
          <div className="pointer-events-auto flex items-center gap-1.5">
            {inVehicle && (
              <button
                type="button"
                onClick={onHorn}
                className="flex h-11 items-center justify-center rounded-full border border-slate-700/80 bg-slate-950/85 px-3 text-[11px] font-semibold text-amber-300 shadow-md"
              >
                Horn
              </button>
            )}
            {(inVehicle || stats.nearCar) && (
              <button
                type="button"
                onClick={onToggleVehicle}
                className="flex h-11 items-center gap-1 rounded-full border border-slate-700/80 bg-slate-950/85 px-3 text-xs font-semibold text-amber-400 shadow-md"
              >
                <Car className="h-4 w-4" />
                <span>{inVehicle ? 'Exit' : stats.nearCarLabel}</span>
              </button>
            )}
            <button
              type="button"
              onPointerDown={() => onTouchSprintChange(true)}
              onPointerUp={() => onTouchSprintChange(false)}
              onPointerCancel={() => onTouchSprintChange(false)}
              className="flex h-11 w-13 items-center justify-center rounded-full border border-slate-700/80 bg-slate-950/85 text-[11px] font-semibold text-sky-300 shadow-md"
            >
              Run
            </button>
            {!inVehicle && (
              <button
                type="button"
                onPointerDown={() => onTouchJumpChange(true)}
                onPointerUp={() => onTouchJumpChange(false)}
                onPointerCancel={() => onTouchJumpChange(false)}
                className="flex h-11 w-13 items-center justify-center rounded-full border border-slate-700/80 bg-slate-950/85 text-[11px] font-semibold text-white shadow-md"
              >
                Jump
              </button>
            )}
          </div>
        )}

        {inVehicle && stats.sirenLabel && (
          <button
            type="button"
            onClick={onToggleSiren}
            title="Toggle Siren ON / OFF (X)"
            className={`pointer-events-auto inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold tracking-tight shadow-md transition-colors cursor-pointer ${
              sirenMuted
                ? 'border-slate-700/80 bg-slate-950/88 text-slate-300 hover:bg-slate-900'
                : sirenIsOn
                  ? 'border-red-500/80 bg-red-950/92 text-red-100 hover:bg-red-900/90'
                  : 'border-sky-500/60 bg-slate-950/88 text-sky-200 hover:bg-slate-900'
            }`}
          >
            {sirenMuted ? (
              <BellOff className="h-3.5 w-3.5 text-slate-400" />
            ) : (
              <Siren
                className={`h-3.5 w-3.5 ${
                  sirenIsOn ? 'text-red-400' : 'text-sky-400'
                }`}
              />
            )}
            <span>{stats.sirenLabel.replace(/\s*\[X\]$/, '')}</span>
            <kbd className="rounded bg-slate-800/90 px-1.5 py-0.5 text-[10px] font-mono-tabular text-slate-200">
              X
            </kbd>
          </button>
        )}

        {/* GTA 6 Style Digital & Segmented RPM Speedometer Cluster */}
        {inVehicle && (
          <div
            className={`-skew-x-6 rounded-xl border border-white/12 px-3.5 py-2 sm:px-4 sm:py-2.5 shadow-[0_12px_32px_rgba(0,0,0,0.55)] ${
              lowEnd ? 'bg-slate-950/92' : 'bg-slate-950/76 backdrop-blur-md'
            } ${
              isMobileTouch ? 'origin-bottom-right scale-90' : ''
            }`}
          >
            <div className="flex items-end justify-between gap-3">
              <div className="flex flex-col items-start gap-1">
                <div className="flex items-center gap-1">
                  <span
                    className={`inline-flex h-5 min-w-5 items-center justify-center rounded px-1 font-speedo text-xs font-bold leading-none ${
                      stats.gear === 'R'
                        ? 'bg-rose-500/25 text-rose-300 border border-rose-400/40'
                        : 'bg-white/12 text-amber-300 border border-white/15'
                    }`}
                  >
                    {stats.gear}
                  </span>
                  {stats.braking && (
                    <span className="rounded bg-rose-500/25 px-1 py-0.5 text-[9px] font-bold tracking-wider text-rose-300">
                      BRK
                    </span>
                  )}
                  {stats.boosting && !stats.braking && (
                    <span className="rounded bg-sky-500/25 px-1 py-0.5 text-[9px] font-bold tracking-wider text-sky-300">
                      BST
                    </span>
                  )}
                </div>
                <span className="text-[9px] font-semibold tracking-widest text-slate-400">
                  GEAR
                </span>
              </div>

              <div className="flex items-baseline gap-1.5">
                <span className="font-speedo text-4xl sm:text-[42px] font-bold leading-[0.88] tracking-tight text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.6)]">
                  {Math.round(stats.speedKmh)}
                </span>
                <span className="font-speedo text-[11px] font-semibold tracking-widest text-slate-300">
                  KM/H
                </span>
              </div>
            </div>

            <div className="mt-2 flex items-end gap-[2.5px]">
              {Array.from({ length: rpmSegments }, (_, idx) => {
                const active = idx < activeSegments;
                const isRedline = idx >= 17;
                const isAmber = idx >= 14 && idx < 17;
                const hClass =
                  idx < 6
                    ? 'h-1.5'
                    : idx < 12
                      ? 'h-2'
                      : idx < 17
                        ? 'h-2.5'
                        : 'h-3';
                const colorClass = !active
                  ? 'bg-white/15'
                  : isRedline
                    ? 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.85)]'
                    : isAmber
                      ? 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.65)]'
                      : 'bg-white shadow-[0_0_6px_rgba(255,255,255,0.45)]';
                return (
                  <span
                    key={idx}
                    className={`w-[5px] sm:w-[6px] rounded-[1px] transition-colors duration-75 ${hClass} ${colorClass}`}
                  />
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
