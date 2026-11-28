import { BiomeId, BossKind } from '../types/game';

export interface BiomeDef {
  id: BiomeId;
  name: string;
  skyTop: string;
  skyBottom: string;
  sideBg: string;
  sideAccent: string;
  roadColor: string;
  roadStripe: string;
  curbA: string;
  curbB: string;
  waterEffect: boolean;
  snowEffect: boolean;
  emberEffect: boolean;
  bossKind: BossKind;
}

export const BIOMES: Record<BiomeId, BiomeDef> = {
  ocean_bridge: {
    id: 'ocean_bridge',
    name: 'Ocean Bridge',
    skyTop: '#0d3147',
    skyBottom: '#1c6b8c',
    sideBg: '#0b4d6c',
    sideAccent: '#3ba3c7',
    roadColor: '#3f4b54',
    roadStripe: '#d9e3ea',
    curbA: '#cfd8dc',
    curbB: '#e65100',
    waterEffect: true,
    snowEffect: false,
    emberEffect: false,
    bossKind: 'giant_cyclops'
  },
  desert_highway: {
    id: 'desert_highway',
    name: 'Desert Highway',
    skyTop: '#54351c',
    skyBottom: '#b8763b',
    sideBg: '#c99352',
    sideAccent: '#9c6b30',
    roadColor: '#453e38',
    roadStripe: '#f5c451',
    curbA: '#d7ccc8',
    curbB: '#a1887f',
    waterEffect: false,
    snowEffect: false,
    emberEffect: false,
    bossKind: 'skeleton_warrior'
  },
  destroyed_city: {
    id: 'destroyed_city',
    name: 'Destroyed City',
    skyTop: '#1c1f24',
    skyBottom: '#434a54',
    sideBg: '#2b2f36',
    sideAccent: '#515863',
    roadColor: '#34383f',
    roadStripe: '#cfd8dc',
    curbA: '#78909c',
    curbB: '#ff7043',
    waterEffect: false,
    snowEffect: false,
    emberEffect: true,
    bossKind: 'armored_giant'
  },
  snow_battlefield: {
    id: 'snow_battlefield',
    name: 'Snow Battlefield',
    skyTop: '#1f3547',
    skyBottom: '#6a93b0',
    sideBg: '#cfe0ea',
    sideAccent: '#90b4c9',
    roadColor: '#4e5d6b',
    roadStripe: '#eceff1',
    curbA: '#ffffff',
    curbB: '#4fc3f7',
    waterEffect: false,
    snowEffect: true,
    emberEffect: false,
    bossKind: 'armored_giant'
  },
  forest_road: {
    id: 'forest_road',
    name: 'Forest Road',
    skyTop: '#162b1c',
    skyBottom: '#2d5736',
    sideBg: '#234729',
    sideAccent: '#3f7844',
    roadColor: '#4a4339',
    roadStripe: '#e0d6c3',
    curbA: '#689f38',
    curbB: '#33691e',
    waterEffect: false,
    snowEffect: false,
    emberEffect: false,
    bossKind: 'giant_mutant'
  },
  industrial_zone: {
    id: 'industrial_zone',
    name: 'Industrial Zone',
    skyTop: '#1f1c18',
    skyBottom: '#4d4133',
    sideBg: '#32302d',
    sideAccent: '#61584d',
    roadColor: '#3d3c3a',
    roadStripe: '#ffb300',
    curbA: '#ffb300',
    curbB: '#212121',
    waterEffect: false,
    snowEffect: false,
    emberEffect: true,
    bossKind: 'mechanical_war_machine'
  },
  military_base: {
    id: 'military_base',
    name: 'Military Base',
    skyTop: '#111b14',
    skyBottom: '#263d2d',
    sideBg: '#253328',
    sideAccent: '#465e4b',
    roadColor: '#3b423d',
    roadStripe: '#8bc34a',
    curbA: '#9ccc65',
    curbB: '#33691e',
    waterEffect: false,
    snowEffect: false,
    emberEffect: false,
    bossKind: 'mechanical_war_machine'
  },
  volcanic_battlefield: {
    id: 'volcanic_battlefield',
    name: 'Volcanic Battlefield',
    skyTop: '#240b09',
    skyBottom: '#691f14',
    sideBg: '#2b1917',
    sideAccent: '#d84315',
    roadColor: '#332928',
    roadStripe: '#ff7043',
    curbA: '#ff5722',
    curbB: '#212121',
    waterEffect: false,
    snowEffect: false,
    emberEffect: true,
    bossKind: 'giant_mutant'
  }
};

export const BIOME_ORDER: BiomeId[] = [
  'ocean_bridge',
  'desert_highway',
  'forest_road',
  'destroyed_city',
  'snow_battlefield',
  'industrial_zone',
  'military_base',
  'volcanic_battlefield'
];

export function getBiomeForCampaignLevel(level: number): BiomeId {
  return BIOME_ORDER[(Math.max(1, level) - 1) % BIOME_ORDER.length];
}
