import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Crosshair, MapPin, Minus, Plus, X } from 'lucide-react';
import type { AmbientCar } from '../three/ambientTraffic';
import type { ParkedFleetVehicle } from '../three/drivableFleet';
import type { EmergencyRadarMarker } from '../three/emergencies';
import { renderFullInteractiveMap } from '../three/minimap2d';
import type { PedestrianNpc } from '../three/pedestrians';
import type { CityTheme } from '../three/themes';
import type { Player3DState, ZoneWorldData } from '../types/world';

interface FullMapModalProps {
  open: boolean;
  onClose: () => void;
  world: ZoneWorldData | null;
  radarBase: HTMLCanvasElement | null;
  theme: CityTheme;
  playerRef: React.RefObject<Player3DState>;
  fleet: ParkedFleetVehicle[];
  activeVehicleId: number | null;
  traffic: AmbientCar[];
  pedestrians: PedestrianNpc[];
  emergencyMarkers?: EmergencyRadarMarker[];
  rotatedPortrait?: boolean;
  onTeleport: (x: number, z: number, label?: string) => void;
}

export const FullMapModal: React.FC<FullMapModalProps> = ({
  open,
  onClose,
  world,
  radarBase,
  theme,
  playerRef,
  fleet,
  activeVehicleId,
  traffic,
  pedestrians,
  emergencyMarkers = [],
  rotatedPortrait = false,
  onTeleport,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(1.6);
  const [center, setCenter] = useState({ x: 0, z: 0 });
  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    origCenterX: number;
    origCenterZ: number;
  }>({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    origCenterX: 0,
    origCenterZ: 0,
  });
  const pxPerMeterRef = useRef(0.5);

  useEffect(() => {
    if (!open) return;
    setCenter({ x: playerRef.current.x, z: playerRef.current.z });
    setZoom(1.6);
  }, [open, playerRef]);

  // Featured Mirpur landmarks matching exact 3D building structures
  const landmarks = useMemo(() => {
    if (!world) return [];
    const seen = new Set<string>();
    const out: Array<{ name: string; x: number; z: number; kind: string }> = [];
    for (const b of world.buildings) {
      const label = b.nameEn || b.name;
      if (!label) continue;
      if (!b.isFeaturedLandmark && !b.structureKind) continue;
      if (b.structureKind === 'tin_shed' && !b.isFeaturedLandmark) continue;
      if (seen.has(label)) continue;
      seen.add(label);
      out.push({
        name: label,
        x: b.centroid.x,
        z: b.centroid.z,
        kind: b.structureKind ?? b.featureKind ?? 'civic',
      });
      if (out.length >= 40) break;
    }
    return out;
  }, [world]);

  useEffect(() => {
    if (!open || !world || !radarBase) return;
    let rafId = 0;
    const draw = () => {
      const canvas = canvasRef.current;
      const box = containerRef.current;
      if (canvas && box) {
        const cssW = Math.max(200, Math.floor(box.clientWidth));
        const cssH = Math.max(200, Math.floor(box.clientHeight));
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const targetW = Math.floor(cssW * dpr);
        const targetH = Math.floor(cssH * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const res = renderFullInteractiveMap(
            ctx,
            radarBase,
            world,
            theme,
            playerRef.current,
            fleet,
            activeVehicleId,
            traffic,
            pedestrians,
            center.x,
            center.z,
            zoom,
            cssW,
            cssH,
            dpr,
            emergencyMarkers
          );
          pxPerMeterRef.current = res.pxPerMeter;
        }
      }
      rafId = requestAnimationFrame(draw);
    };
    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [
    open,
    world,
    radarBase,
    theme,
    playerRef,
    fleet,
    activeVehicleId,
    traffic,
    pedestrians,
    emergencyMarkers,
    center,
    zoom,
  ]);

  if (!open || !world) return null;

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origCenterX: center.x,
      origCenterZ: center.z,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active) return;
    const rawDx = e.clientX - dragRef.current.startX;
    const rawDy = e.clientY - dragRef.current.startY;
    const dx = rotatedPortrait ? rawDy : rawDx;
    const dy = rotatedPortrait ? -rawDx : rawDy;
    if (Math.hypot(dx, dy) > 4) dragRef.current.moved = true;
    const ppm = pxPerMeterRef.current || 0.5;
    setCenter({
      x: dragRef.current.origCenterX - dx / ppm,
      z: dragRef.current.origCenterZ - dy / ppm,
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active) return;
    const wasClick = !dragRef.current.moved;
    dragRef.current.active = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (wasClick) {
      const rect = e.currentTarget.getBoundingClientRect();
      const w = e.currentTarget.clientWidth || rect.width;
      const h = e.currentTarget.clientHeight || rect.height;
      const sx = rotatedPortrait ? e.clientY - rect.top : e.clientX - rect.left;
      const sy = rotatedPortrait ? rect.right - e.clientX : e.clientY - rect.top;
      const ppm = pxPerMeterRef.current || 0.5;
      const wx = center.x + (sx - w * 0.5) / ppm;
      const wz = center.z + (sy - h * 0.5) / ppm;
      onTeleport(wx, wz);
      onClose();
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    const factor = e.deltaY < 0 ? 1.2 : 0.84;
    setZoom((z) => Math.max(0.85, Math.min(7.5, z * factor)));
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-3 sm:p-6 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="relative flex h-[88%] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-700/90 bg-slate-950 text-slate-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5">
          <div>
            <h2 className="text-sm font-bold tracking-tight text-white">
              Mirpur: Rise of the Streets — Map
            </h2>
            <p className="text-[11px] text-slate-400">
              Drag to pan · Scroll to zoom · Click anywhere to go there · F Car · C Camera · H Horn · X Siren
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close map"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-200 transition-colors hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="relative flex flex-1 overflow-hidden">
          <div ref={containerRef} className="relative flex-1 overflow-hidden">
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onWheel={handleWheel}
              className="h-full w-full cursor-crosshair touch-none"
            />

            {/* Floating Map Controls */}
            <div className="absolute right-3 bottom-3 flex flex-col gap-1.5">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(7.5, z * 1.25))}
                aria-label="Zoom in"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-slate-950/90 text-slate-100 shadow-md hover:bg-slate-800 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.85, z * 0.8))}
                aria-label="Zoom out"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-slate-950/90 text-slate-100 shadow-md hover:bg-slate-800 cursor-pointer"
              >
                <Minus className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setCenter({ x: playerRef.current.x, z: playerRef.current.z });
                  setZoom(2.1);
                }}
                aria-label="Center on player"
                title="Center on player"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-sky-500/50 bg-slate-950/90 text-sky-300 shadow-md hover:bg-slate-800 cursor-pointer"
              >
                <Crosshair className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Optional Landmarks Quick-Jump Sidebar (Desktop) */}
          {landmarks.length > 0 && (
            <aside className="hidden w-60 flex-col border-l border-slate-800 bg-slate-950/95 sm:flex">
              <div className="border-b border-slate-800 px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Places in Mirpur
              </div>
              <div className="flex-1 space-y-0.5 overflow-y-auto p-1.5">
                {landmarks.map((lm) => (
                  <button
                    key={`${lm.name}-${Math.round(lm.x)}`}
                    type="button"
                    onClick={() => {
                      onTeleport(lm.x, lm.z, lm.name);
                      onClose();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] text-slate-200 transition-colors hover:bg-slate-800 cursor-pointer"
                  >
                    <MapPin
                      className={`h-3.5 w-3.5 shrink-0 ${
                        lm.kind === 'hospital'
                          ? 'text-red-400'
                          : lm.kind === 'school'
                            ? 'text-orange-400'
                            : lm.kind === 'mosque'
                              ? 'text-emerald-400'
                              : lm.kind === 'church'
                                ? 'text-purple-400'
                                : lm.kind === 'market'
                                  ? 'text-amber-400'
                                  : 'text-sky-400'
                      }`}
                    />
                    <span className="truncate">{lm.name}</span>
                  </button>
                ))}
              </div>
            </aside>
          )}
        </div>
      </div>
    </div>
  );
};
