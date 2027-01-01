import type { BuildingKind, ThemeId } from '../types/world';

export interface CityTheme {
  id: ThemeId;
  label: string;
  isDark: boolean;
  skyHex: number;
  fogHex: number;
  fogNear: number;
  fogFarOffset: number;
  groundTintHex: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiIntensity: number;
  sunHex: number;
  sunIntensity: number;
  sunPos: [number, number, number];
  mainRoadTintHex: number;
  laneRoadTintHex: number;
  sidewalkTintHex: number;
  roofTintHex: number;
  windowEmissiveHex: number;
  windowEmissiveIntensity: number;
  buildingPalettes: Record<BuildingKind, string[]>;
  treeFoliageHex: number;
  treeTrunkHex: number;
  vehicleBodyHex: number;
  vehicleAccentHex: number;
  headlightsOn: boolean;
  lampGlowHex: number;
  lampGlowIntensity: number;
  radarBg: string;
  radarBuilding: string;
  radarLane: string;
  radarMainRoad: string;
  radarPlayer: string;
  radarViewport: string;
  hudPanelBg: string;
  hudText: string;
  hudMuted: string;
  hudBorder: string;
  hudActiveBtn: string;
  hudInactiveBtn: string;
}

export const CITY_THEMES: Record<ThemeId, CityTheme> = {
  day: {
    id: 'day',
    label: 'Daylight',
    isDark: false,
    // Crisp sun-drenched GTA Dhaka daylight
    skyHex: 0x62a8eb,
    fogHex: 0xcbe3f7,
    fogNear: 180,
    fogFarOffset: 120,
    groundTintHex: 0xc8d4b8,
    hemiSkyHex: 0x99ccff,
    hemiGroundHex: 0x80705c,
    hemiIntensity: 1.0,
    sunHex: 0xfff0d0,
    sunIntensity: 1.9,
    sunPos: [155, 225, 115],
    mainRoadTintHex: 0xd9dde2,
    laneRoadTintHex: 0xd6d2ca,
    sidewalkTintHex: 0xe6dfd3,
    roofTintHex: 0xc8c0b4,
    windowEmissiveHex: 0x000000,
    windowEmissiveIntensity: 0,
    // Authentic vibrant Dhaka architectural palette (terracotta, ochre, pastel mint, peach, sky, cream)
    buildingPalettes: {
      commercial: ['#F2DFC4', '#D7EBF0', '#F5D8C6', '#E4E8D5'],
      civic: ['#F6EFE2', '#DCEAE8', '#EEDAC6', '#DAE4EE'],
      apartments: ['#F0DDD0', '#DCE7DF', '#E8DFCA', '#D9E4EC'],
      residential: ['#F2C9A5', '#D6E8CE', '#F0E3BC', '#E7CFC2'],
      industrial: ['#D5D9DC', '#CCBEA8', '#D8CEC2', '#C9CFD4'],
      generic: ['#EFE2CE', '#E0D6C6', '#D7E2D8', '#E6D2C5'],
    },
    treeFoliageHex: 0x2e8540,
    treeTrunkHex: 0x63452d,
    vehicleBodyHex: 0x0d9488,
    vehicleAccentHex: 0xfacc15,
    headlightsOn: false,
    lampGlowHex: 0xdbeafe,
    lampGlowIntensity: 0.1,
    radarBg: '#DCE6D5',
    radarBuilding: '#A89F92',
    radarLane: '#F8FAFC',
    radarMainRoad: '#F59E0B',
    radarPlayer: '#0D9488',
    radarViewport: 'rgba(15, 23, 42, 0.72)',
    hudPanelBg: 'bg-white/95',
    hudText: 'text-slate-900',
    hudMuted: 'text-slate-600',
    hudBorder: 'border-slate-200',
    hudActiveBtn: 'bg-slate-900 text-white',
    hudInactiveBtn: 'text-slate-700 hover:bg-slate-100',
  },

  market: {
    id: 'market',
    label: 'Sunset',
    isDark: false,
    skyHex: 0xe69f68,
    fogHex: 0xf0c292,
    fogNear: 150,
    fogFarOffset: 90,
    groundTintHex: 0xd6bfa2,
    hemiSkyHex: 0xffd2a1,
    hemiGroundHex: 0x8f5b3c,
    hemiIntensity: 1.05,
    sunHex: 0xffae52,
    sunIntensity: 2.05,
    sunPos: [185, 115, -95],
    mainRoadTintHex: 0xe5d6c5,
    laneRoadTintHex: 0xe3d0bc,
    sidewalkTintHex: 0xecd8c0,
    roofTintHex: 0xcfb497,
    windowEmissiveHex: 0xffb74d,
    windowEmissiveIntensity: 0.28,
    buildingPalettes: {
      commercial: ['#F7CFA8', '#F2B892', '#EED8BA', '#E6CBB0'],
      civic: ['#F6DEC1', '#E3D4C5', '#F0CBA6', '#E8D2BD'],
      apartments: ['#F2CAAD', '#E5C6B0', '#EED2B8', '#DEC4B2'],
      residential: ['#F5C19E', '#EAD0AF', '#E6B799', '#F0CBA9'],
      industrial: ['#D8C4B0', '#CCB7A3', '#DFCBB7', '#C9B8A8'],
      generic: ['#F0D0B4', '#E5C3A5', '#DDBFA3', '#EED4BA'],
    },
    treeFoliageHex: 0x3b7a32,
    treeTrunkHex: 0x5c3c24,
    vehicleBodyHex: 0xe11d48,
    vehicleAccentHex: 0xfde047,
    headlightsOn: true,
    lampGlowHex: 0xffd580,
    lampGlowIntensity: 0.9,
    radarBg: '#F0DFC9',
    radarBuilding: '#BD926C',
    radarLane: '#FFFBEB',
    radarMainRoad: '#DC2626',
    radarPlayer: '#1D4ED8',
    radarViewport: 'rgba(124, 45, 18, 0.72)',
    hudPanelBg: 'bg-amber-50/95',
    hudText: 'text-stone-900',
    hudMuted: 'text-stone-600',
    hudBorder: 'border-amber-200',
    hudActiveBtn: 'bg-amber-800 text-white',
    hudInactiveBtn: 'text-stone-700 hover:bg-amber-100',
  },

  dusk: {
    id: 'dusk',
    label: 'Night',
    isDark: true,
    skyHex: 0x0a1328,
    fogHex: 0x101c38,
    fogNear: 115,
    fogFarOffset: 65,
    groundTintHex: 0x29364f,
    hemiSkyHex: 0x4b77bd,
    hemiGroundHex: 0x0f172a,
    hemiIntensity: 0.85,
    sunHex: 0x7dd3fc,
    sunIntensity: 0.95,
    sunPos: [-120, 155, -140],
    mainRoadTintHex: 0x6b7c96,
    laneRoadTintHex: 0x5d6d85,
    sidewalkTintHex: 0x64748b,
    roofTintHex: 0x3c4960,
    windowEmissiveHex: 0xffd599,
    windowEmissiveIntensity: 1.25,
    buildingPalettes: {
      commercial: ['#7E93B0', '#879DB8', '#98A8BD', '#768AA6'],
      civic: ['#8396B0', '#7B90AB', '#92A5BD', '#7C8FA8'],
      apartments: ['#7B8AA3', '#71819B', '#8897B0', '#6E7D96'],
      residential: ['#8592A8', '#79879E', '#8F9CB2', '#758298'],
      industrial: ['#6B778A', '#606B7D', '#758094', '#636E80'],
      generic: ['#7E8DA3', '#738299', '#8A98AD', '#6F7E94'],
    },
    treeFoliageHex: 0x1e5c48,
    treeTrunkHex: 0x334155,
    vehicleBodyHex: 0x06b6d4,
    vehicleAccentHex: 0xfacc15,
    headlightsOn: true,
    lampGlowHex: 0xffcf70,
    lampGlowIntensity: 2.2,
    radarBg: '#090F1E',
    radarBuilding: '#233357',
    radarLane: '#394B73',
    radarMainRoad: '#38BDF8',
    radarPlayer: '#FACC15',
    radarViewport: 'rgba(248, 250, 252, 0.78)',
    hudPanelBg: 'bg-slate-950/95',
    hudText: 'text-slate-100',
    hudMuted: 'text-slate-400',
    hudBorder: 'border-slate-800',
    hudActiveBtn: 'bg-sky-500 text-slate-950',
    hudInactiveBtn: 'text-slate-300 hover:bg-slate-800',
  },
};
