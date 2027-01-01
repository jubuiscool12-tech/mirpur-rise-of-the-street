import type {
  BuildingKind,
  BuildingMaterialKind,
  FeatureKind,
  RoadKind,
  StructureKind,
} from '../types/world';

export type OsmTags = Record<string, string | undefined>;

export interface ClassifiedBuilding {
  kind: BuildingKind;
  featureKind: FeatureKind;
  structureKind?: StructureKind;
  material: BuildingMaterialKind;
  height: number;
  levels?: number;
  isTinShed: boolean;
}

const HOSPITAL_NAME_RE =
  /hospital|clinic|medical|health|dental|diagnostic|pharmacy|drug|homeo|nursing|pain|হেলথ|ক্লিনিক|ফার্মেস|হোমিও|মেডিকেল|হাসপাতাল|পেইন/i;
const SCHOOL_NAME_RE =
  /school|college|university|madrasa|madrasah|cadet|academy|institute|kindergarten|shikkha|coaching|মাদ্রাসা|স্কুল|কলেজ|শিক্ষা|কোচিং|ইকরা|গ্লোরি/i;
const MOSQUE_NAME_RE =
  /mosque|masjid|jame|মসজিদ|জামে|বাইতুল|বায়তুল/i;
const CHURCH_NAME_RE =
  /church|baptist|chapel|cathedral|চার্চ|গির্জা/i;
const MARKET_NAME_RE =
  /market|bazaar|bazar|best buy|supermarket|মার্কেট|বাজার|বেস্ট বাই/i;
const CIVIC_NAME_RE =
  /counselor|councillor|ward|office|wasa|brac|seep|prokolpo|কাউন্সিলর|অফিস|প্রকল্প|পল্লী মঙ্গল|সাংস্কৃতিক/i;
const TIN_MATERIAL_RE = /metal|tin|corrugat|zinc|steel|iron|sheet|gi/i;

export function parseBuildingMaterial(
  tags: OsmTags,
  featureKind: FeatureKind
): BuildingMaterialKind {
  const raw = (tags['building:material'] || tags.roof_material || tags['roof:material'] || '').toLowerCase();
  if (raw.includes('corrugat')) return 'corrugated';
  if (raw.includes('tin') || raw.includes('zinc')) return 'tin';
  if (raw.includes('metal') || raw.includes('steel') || raw.includes('iron')) return 'metal';
  if (raw.includes('brick')) return 'brick';
  if (raw.includes('concrete') || raw.includes('cement') || raw.includes('rcc')) return 'concrete';
  if (raw.includes('plaster') || raw.includes('stucco')) return 'plaster';
  if (featureKind === 'tin_shed') return 'corrugated';
  if (featureKind === 'commercial' || featureKind === 'hospital') return 'concrete';
  return 'plaster';
}

export function classifyRoadTags(
  highwayType: string
): { kind: RoadKind; featureKind: 'road_main' | 'road_lane'; width: number } | null {
  switch (highwayType) {
    case 'motorway':
    case 'trunk':
    case 'primary':
      return { kind: 'main', featureKind: 'road_main', width: 22.0 };
    case 'primary_link':
    case 'secondary':
    case 'secondary_link':
    case 'tertiary':
    case 'tertiary_link':
      return { kind: 'main', featureKind: 'road_main', width: 16.5 };
    case 'unclassified':
      return { kind: 'lane', featureKind: 'road_lane', width: 12.0 };
    case 'residential':
      return { kind: 'lane', featureKind: 'road_lane', width: 10.0 };
    case 'living_street':
    case 'service':
    case 'pedestrian':
      return { kind: 'lane', featureKind: 'road_lane', width: 8.0 };
    default:
      return null;
  }
}

export function isWaterTags(tags: OsmTags): boolean {
  const ww = tags.waterway;
  if (ww === 'canal' || ww === 'river' || ww === 'stream') return true;
  if (tags.natural === 'water') return true;
  if (tags.landuse === 'basin' || tags.landuse === 'reservoir') return true;
  return false;
}

export function isBridgeTags(tags: OsmTags): boolean {
  return tags.man_made === 'bridge' || tags.bridge === 'yes';
}

export function isParkTags(tags: OsmTags): boolean {
  return (
    tags.landuse === 'grass' ||
    tags.landuse === 'park' ||
    tags.leisure === 'park' ||
    tags.leisure === 'garden' ||
    tags.leisure === 'playground'
  );
}

/**
 * Classifies an OSM feature into a normalized FeatureKind using amenity,
 * building, highway, waterway, natural, landuse, man_made, and material tags.
 */
export function classifyFeatureKind(
  tags: OsmTags,
  areaM2 = 0
): FeatureKind {
  if (isWaterTags(tags)) return 'canal_water';
  if (tags.man_made === 'bridge' && !tags.highway && !tags.building) {
    return 'bridge';
  }
  if (isParkTags(tags) && !tags.building) return 'park';

  if (typeof tags.highway === 'string') {
    const r = classifyRoadTags(tags.highway);
    if (tags.bridge === 'yes' && !r) return 'bridge';
    return r ? r.featureKind : 'road_lane';
  }

  const amenity = (tags.amenity || '').toLowerCase();
  const bType = (tags.building || '').toLowerCase();
  const matRaw = (tags['building:material'] || tags['roof:material'] || '').toLowerCase();
  const name = `${tags.name || ''} ${tags['name:en'] || ''} ${tags['name:bn'] || ''}`;

  if (
    amenity === 'hospital' ||
    amenity === 'clinic' ||
    amenity === 'pharmacy' ||
    amenity === 'doctors' ||
    amenity === 'dentist' ||
    bType === 'hospital' ||
    bType === 'clinic' ||
    (bType !== '' && HOSPITAL_NAME_RE.test(name))
  ) {
    return 'hospital';
  }

  if (
    amenity === 'school' ||
    amenity === 'college' ||
    amenity === 'university' ||
    bType === 'school' ||
    bType === 'college' ||
    bType === 'university' ||
    (bType !== '' && SCHOOL_NAME_RE.test(name))
  ) {
    return 'school';
  }

  if (
    bType === 'roof' ||
    bType === 'shed' ||
    bType === 'garages' ||
    bType === 'garage' ||
    bType === 'industrial' ||
    bType === 'warehouse' ||
    bType === 'hut' ||
    bType === 'carport' ||
    TIN_MATERIAL_RE.test(matRaw)
  ) {
    return 'tin_shed';
  }

  if (
    bType === 'commercial' ||
    bType === 'retail' ||
    bType === 'office' ||
    bType === 'kiosk' ||
    bType === 'supermarket' ||
    Boolean(tags.shop)
  ) {
    return 'commercial';
  }

  if (areaM2 > 0 && areaM2 < 45 && bType === 'yes' && !tags['building:levels']) {
    // Tiny unlabelled rooftop sheds/stalls stay compact rather than towering apartments
    return 'tin_shed';
  }

  return 'residential_apt';
}

export function classifyBuildingFeature(
  tags: OsmTags,
  index: number,
  areaM2: number
): ClassifiedBuilding {
  const featureKind = classifyFeatureKind(tags, areaM2);
  const material = parseBuildingMaterial(tags, featureKind);
  const levelsRaw = parseFloat(tags['building:levels'] || '');
  const levels =
    Number.isFinite(levelsRaw) && levelsRaw >= 1 && levelsRaw <= 45
      ? levelsRaw
      : undefined;
  const rawHeight = parseFloat((tags.height || '').replace(/[^0-9.]/g, ''));

  let kind: BuildingKind = 'generic';
  let baseHeight = 8.5 + (index % 5) * 2.4;
  let isTinShed = false;

  switch (featureKind) {
    case 'hospital':
      kind = 'civic';
      baseHeight = 14 + (index % 4) * 3.4;
      break;
    case 'school':
      kind = 'civic';
      baseHeight = 11.5 + (index % 3) * 3.1;
      break;
    case 'tin_shed':
      kind = 'industrial';
      baseHeight = 3.2 + (index % 4) * 0.55; // low-height 3-5m Dhaka tin sheds
      isTinShed = true;
      break;
    case 'commercial':
      kind = 'commercial';
      baseHeight = 13 + (index % 6) * 3.2;
      break;
    case 'residential_apt':
    default:
      if (areaM2 > 420 || tags.building === 'apartments') {
        kind = 'apartments';
        baseHeight = 15 + (index % 6) * 3.4;
      } else {
        kind = 'residential';
        baseHeight = 7.2 + (index % 5) * 2.6;
      }
      break;
  }

  let height = baseHeight;
  if (Number.isFinite(rawHeight) && rawHeight > 2 && rawHeight < 140) {
    height = isTinShed ? Math.min(5.2, Math.max(3.0, rawHeight)) : rawHeight;
  } else if (levels !== undefined) {
    height = isTinShed
      ? Math.min(5.2, Math.max(3.0, levels * 3.0))
      : levels * 3.2;
  } else if (isTinShed) {
    height = Math.min(5.0, Math.max(3.0, baseHeight));
  }

  const name = `${tags.name || ''} ${tags['name:en'] || ''} ${tags['name:bn'] || ''}`;
  const bType = (tags.building || '').toLowerCase();
  const amenity = (tags.amenity || '').toLowerCase();
  let structureKind: StructureKind | undefined;

  if (
    bType === 'church' ||
    CHURCH_NAME_RE.test(name) ||
    tags.religion === 'christian'
  ) {
    structureKind = 'church';
    kind = 'civic';
    height = Math.max(10.5, Math.min(14.5, height));
  } else if (
    bType === 'mosque' ||
    (amenity === 'place_of_worship' && !CHURCH_NAME_RE.test(name)) ||
    MOSQUE_NAME_RE.test(name)
  ) {
    structureKind = 'mosque';
    kind = 'civic';
    height = Math.max(11.5, Math.min(18.0, height));
  } else if (featureKind === 'hospital') {
    structureKind = 'hospital';
    height = Math.max(9.5, height);
  } else if (featureKind === 'school') {
    structureKind = 'school';
    height = Math.max(9.5, height);
  } else if (amenity === 'marketplace' || MARKET_NAME_RE.test(name)) {
    structureKind = 'market';
    kind = 'commercial';
    height = Math.max(11.5, height);
  } else if (CIVIC_NAME_RE.test(name)) {
    structureKind = 'civic';
    kind = 'civic';
    height = Math.max(11.0, height);
  } else if (featureKind === 'tin_shed') {
    structureKind = 'tin_shed';
  }

  return {
    kind,
    featureKind,
    structureKind,
    material,
    height,
    levels,
    isTinShed,
  };
}
