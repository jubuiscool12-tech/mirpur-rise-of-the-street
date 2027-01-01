import React from 'react';
import { RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import {
  getPresetSettings,
  type DensityLevel,
  type GraphicsPresetId,
  type GraphicsSettings,
} from '../three/graphicsSettings';
import type { TextureQuality } from '../three/textures';

interface GraphicsModalProps {
  open: boolean;
  onClose: () => void;
  settings: GraphicsSettings;
  onChange: (next: GraphicsSettings) => void;
  fps: number;
}

function SegmentedRow<T extends string | number>({
  label,
  hint,
  value,
  options,
  onSelect,
}: {
  label: string;
  hint?: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onSelect: (v: T) => void;
}) {
  return (
    <div className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-800/80 last:border-b-0">
      <div className="min-w-0">
        <div className="text-xs sm:text-sm font-medium text-slate-100">
          {label}
        </div>
        {hint && (
          <div className="mt-0.5 text-[11px] text-slate-400">{hint}</div>
        )}
      </div>
      <div className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/90 p-1">
        {options.map((opt) => {
          const active = opt.value === value;
          return (
            <button
              key={String(opt.value)}
              type="button"
              onClick={() => onSelect(opt.value)}
              className={`min-h-[34px] px-2.5 sm:px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                active
                  ? 'bg-sky-500 text-slate-950 font-semibold shadow-sm'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export const GraphicsModal: React.FC<GraphicsModalProps> = ({
  open,
  onClose,
  settings,
  onChange,
  fps,
}) => {
  if (!open) return null;

  const updateField = <K extends keyof GraphicsSettings>(
    key: K,
    val: GraphicsSettings[K]
  ) => {
    onChange({
      ...settings,
      preset: 'custom',
      [key]: val,
    });
  };

  const applyPreset = (preset: Exclude<GraphicsPresetId, 'custom'>) => {
    onChange(getPresetSettings(preset));
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Graphics Customization"
        className="relative flex max-h-[90%] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-700/90 bg-slate-950 text-slate-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-4 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <SlidersHorizontal className="h-4 w-4 shrink-0 text-sky-400" />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold tracking-tight text-white truncate">
                Graphics Settings
              </h2>
              <p className="text-[11px] text-slate-400 font-mono-tabular">
                {fps} FPS · {settings.preset.toUpperCase()} · Saved automatically
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => applyPreset('high')}
              title="Reset to High default"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close graphics settings"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-200 transition-colors hover:bg-slate-800 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Settings Body */}
        <div className="flex-1 overflow-y-auto px-4 py-2 touch-pan-y">
          {/* Quality Presets */}
          <div className="py-3 border-b border-slate-800">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200">
                Quality Preset
              </span>
              {settings.preset === 'custom' && (
                <span className="text-[11px] font-medium text-sky-400">
                  Custom
                </span>
              )}
            </div>
            <div className="grid grid-cols-4 gap-1.5 rounded-xl border border-slate-800 bg-slate-900/90 p-1">
              {(['low', 'medium', 'high', 'ultra'] as const).map((preset) => {
                const active = settings.preset === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className={`min-h-[38px] rounded-lg px-2 py-1.5 text-xs font-semibold capitalize whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? 'bg-sky-500 text-slate-950 shadow-sm'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          <SegmentedRow<GraphicsSettings['resolutionScale']>
            label="Resolution Scale"
            hint="Lower improves frame rate on phones"
            value={settings.resolutionScale}
            options={[
              { value: 0.75, label: '0.75x' },
              { value: 1.0, label: '1.0x' },
              { value: 1.5, label: '1.5x' },
              { value: 2.0, label: '2.0x' },
            ]}
            onSelect={(v) => updateField('resolutionScale', v)}
          />

          <SegmentedRow<TextureQuality>
            label="Textures"
            hint="Road, building, and terrain surface detail"
            value={settings.textureQuality}
            options={[
              { value: 'low', label: 'Low' },
              { value: 'standard', label: 'Standard' },
              { value: '4k', label: '4K' },
            ]}
            onSelect={(v) => updateField('textureQuality', v)}
          />

          <SegmentedRow<GraphicsSettings['drawDistance']>
            label="Draw Distance"
            hint="How far ahead buildings and streets stay visible"
            value={settings.drawDistance}
            options={[
              { value: 200, label: '200m' },
              { value: 320, label: '320m' },
              { value: 460, label: '460m' },
              { value: 600, label: '600m' },
            ]}
            onSelect={(v) => updateField('drawDistance', v)}
          />

          <SegmentedRow<DensityLevel>
            label="Traffic Cars"
            hint="Active vehicles on Mirpur streets"
            value={settings.trafficDensity}
            options={[
              { value: 'low', label: 'Low' },
              { value: 'medium', label: 'Medium' },
              { value: 'high', label: 'High' },
            ]}
            onSelect={(v) => updateField('trafficDensity', v)}
          />

          <SegmentedRow<DensityLevel>
            label="Pedestrians"
            hint="Sidewalk crowd density"
            value={settings.pedestrianDensity}
            options={[
              { value: 'low', label: 'Low' },
              { value: 'medium', label: 'Medium' },
              { value: 'high', label: 'High' },
            ]}
            onSelect={(v) => updateField('pedestrianDensity', v)}
          />

          <SegmentedRow<'off' | 'on'>
            label="Real-Time Shadows"
            hint="Sun shadows across roads and trees"
            value={settings.shadows ? 'on' : 'off'}
            options={[
              { value: 'off', label: 'Off' },
              { value: 'on', label: 'On' },
            ]}
            onSelect={(v) => updateField('shadows', v === 'on')}
          />

          <SegmentedRow<'off' | 'on'>
            label="Ambient Occlusion"
            hint="Soft contact shading (GPU heavy)"
            value={settings.gtao ? 'on' : 'off'}
            options={[
              { value: 'off', label: 'Off' },
              { value: 'on', label: 'On' },
            ]}
            onSelect={(v) => updateField('gtao', v === 'on')}
          />

          <SegmentedRow<'off' | 'on'>
            label="Lite 3D Models"
            hint="Lighter cars and fewer tower models to save RAM"
            value={settings.lightweightVehicles ? 'on' : 'off'}
            options={[
              { value: 'off', label: 'Off' },
              { value: 'on', label: 'On' },
            ]}
            onSelect={(v) => updateField('lightweightVehicles', v === 'on')}
          />

          <SegmentedRow<'off' | 'on'>
            label="HUD Glass Blur"
            hint="Turn off for smoother UI on low-end GPUs"
            value={settings.hudBlur ? 'on' : 'off'}
            options={[
              { value: 'off', label: 'Off' },
              { value: 'on', label: 'On' },
            ]}
            onSelect={(v) => updateField('hudBlur', v === 'on')}
          />
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end border-t border-slate-800 px-4 py-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] rounded-lg bg-slate-100 px-5 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-white whitespace-nowrap cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
