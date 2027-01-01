import type { TextureQuality } from './textures';

export type GraphicsPresetId = 'low' | 'medium' | 'high' | 'ultra' | 'custom';
export type DensityLevel = 'low' | 'medium' | 'high';

export interface GraphicsSettings {
  preset: GraphicsPresetId;
  resolutionScale: 0.75 | 1.0 | 1.5 | 2.0;
  textureQuality: TextureQuality;
  drawDistance: 200 | 320 | 460 | 600;
  shadows: boolean;
  gtao: boolean;
  trafficDensity: DensityLevel;
  pedestrianDensity: DensityLevel;
  lightweightVehicles: boolean;
  hudBlur: boolean;
}

const STORAGE_KEY = 'mirpur_graphics_settings_v1';

export const GRAPHICS_PRESETS: Record<
  Exclude<GraphicsPresetId, 'custom'>,
  GraphicsSettings
> = {
  low: {
    preset: 'low',
    resolutionScale: 0.75,
    textureQuality: 'low',
    drawDistance: 200,
    shadows: false,
    gtao: false,
    trafficDensity: 'low',
    pedestrianDensity: 'low',
    lightweightVehicles: true,
    hudBlur: false,
  },
  medium: {
    preset: 'medium',
    resolutionScale: 1.0,
    textureQuality: 'standard',
    drawDistance: 320,
    shadows: false,
    gtao: false,
    trafficDensity: 'medium',
    pedestrianDensity: 'medium',
    lightweightVehicles: false,
    hudBlur: false,
  },
  high: {
    preset: 'high',
    resolutionScale: 1.5,
    textureQuality: 'standard',
    drawDistance: 460,
    shadows: false,
    gtao: false,
    trafficDensity: 'high',
    pedestrianDensity: 'high',
    lightweightVehicles: false,
    hudBlur: true,
  },
  ultra: {
    preset: 'ultra',
    resolutionScale: 2.0,
    textureQuality: '4k',
    drawDistance: 600,
    shadows: true,
    gtao: true,
    trafficDensity: 'high',
    pedestrianDensity: 'high',
    lightweightVehicles: false,
    hudBlur: true,
  },
};

export function getTrafficCountForDensity(density: DensityLevel): number {
  if (density === 'low') return 28;
  if (density === 'medium') return 52;
  return 88;
}

export function getPedestrianCountForDensity(density: DensityLevel): number {
  if (density === 'low') return 45;
  if (density === 'medium') return 95;
  return 165;
}

export function getPresetSettings(
  preset: Exclude<GraphicsPresetId, 'custom'>
): GraphicsSettings {
  return { ...GRAPHICS_PRESETS[preset] };
}

export function loadGraphicsSettings(): GraphicsSettings {
  const fallback = { ...GRAPHICS_PRESETS.high };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<GraphicsSettings>;
    const validRes = [0.75, 1.0, 1.5, 2.0].includes(Number(parsed.resolutionScale))
      ? (Number(parsed.resolutionScale) as GraphicsSettings['resolutionScale'])
      : fallback.resolutionScale;
    const validTex: TextureQuality =
      parsed.textureQuality === 'low' ||
      parsed.textureQuality === 'standard' ||
      parsed.textureQuality === '4k'
        ? parsed.textureQuality
        : fallback.textureQuality;
    const validDist = [200, 320, 460, 600].includes(Number(parsed.drawDistance))
      ? (Number(parsed.drawDistance) as GraphicsSettings['drawDistance'])
      : fallback.drawDistance;
    const validTraffic: DensityLevel =
      parsed.trafficDensity === 'low' ||
      parsed.trafficDensity === 'medium' ||
      parsed.trafficDensity === 'high'
        ? parsed.trafficDensity
        : fallback.trafficDensity;
    const validPeds: DensityLevel =
      parsed.pedestrianDensity === 'low' ||
      parsed.pedestrianDensity === 'medium' ||
      parsed.pedestrianDensity === 'high'
        ? parsed.pedestrianDensity
        : fallback.pedestrianDensity;
    const validPreset: GraphicsPresetId =
      parsed.preset === 'low' ||
      parsed.preset === 'medium' ||
      parsed.preset === 'high' ||
      parsed.preset === 'ultra' ||
      parsed.preset === 'custom'
        ? parsed.preset
        : 'custom';

    return {
      preset: validPreset,
      resolutionScale: validRes,
      textureQuality: validTex,
      drawDistance: validDist,
      shadows:
        typeof parsed.shadows === 'boolean' ? parsed.shadows : fallback.shadows,
      gtao: typeof parsed.gtao === 'boolean' ? parsed.gtao : fallback.gtao,
      trafficDensity: validTraffic,
      pedestrianDensity: validPeds,
      lightweightVehicles:
        typeof parsed.lightweightVehicles === 'boolean'
          ? parsed.lightweightVehicles
          : fallback.lightweightVehicles,
      hudBlur:
        typeof parsed.hudBlur === 'boolean' ? parsed.hudBlur : fallback.hudBlur,
    };
  } catch {
    return fallback;
  }
}

export function saveGraphicsSettings(settings: GraphicsSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota / private mode failures
  }
}

let cachedSoftwareGl: boolean | null = null;

export function isSoftwareWebGLRenderer(): boolean {
  if (cachedSoftwareGl !== null) return cachedSoftwareGl;
  if (typeof document === 'undefined') {
    cachedSoftwareGl = false;
    return false;
  }
  try {
    const c = document.createElement('canvas');
    c.width = 1;
    c.height = 1;
    const gl =
      (c.getContext('webgl2') as WebGL2RenderingContext | null) ||
      (c.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) {
      cachedSoftwareGl = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(
      gpu
    );
    return cachedSoftwareGl;
  } catch {
    cachedSoftwareGl = false;
    return false;
  }
}
