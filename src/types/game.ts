export type GameMode = 'campaign' | 'endless' | 'practice';
export type Difficulty = 'easy' | 'medium' | 'hard';
export type QualityLevel = 'low' | 'medium' | 'high';
export type GamePhase = 'menu' | 'playing' | 'paused' | 'gameover' | 'victory';

export type WeaponId =
  | 'pistol'
  | 'dual_pistols'
  | 'shotgun'
  | 'smg'
  | 'assault_rifle'
  | 'burst_rifle'
  | 'machine_gun'
  | 'minigun'
  | 'sniper_rifle'
  | 'barrett_sniper'
  | 'rocket_launcher'
  | 'grenade_launcher'
  | 'flamethrower'
  | 'laser_rifle';

export type SoldierSpriteType = 'rifle' | 'shotgun' | 'mg' | 'sniper' | 'rocket';
export type SoldierSkinId = 'standard' | 'desert' | 'specops' | 'arctic' | 'golden';

export type SpecialEffectType =
  | 'none'
  | 'double_shot'
  | 'buckshot'
  | 'rapid_suppression'
  | 'burst_3'
  | 'armor_pierce'
  | 'high_caliber_pierce'
  | 'explosive_rocket'
  | 'arcing_grenade'
  | 'burn_cone'
  | 'laser_beam';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  tier: number;
  damage: number;
  fireRate: number; // shots per second
  reloadTime: number; // seconds
  magSize: number;
  bulletSpeed: number; // world units / sec
  accuracy: number; // 0..1 (1 = dead accurate)
  range: number; // world Z units
  pellets: number;
  pierce: number;
  splashRadius: number;
  specialEffect: SpecialEffectType;
  specialLabel: string;
  soldierType: SoldierSpriteType;
  color: string;
  unlockCost: number;
  description: string;
}

export type BiomeId =
  | 'ocean_bridge'
  | 'desert_highway'
  | 'destroyed_city'
  | 'snow_battlefield'
  | 'forest_road'
  | 'industrial_zone'
  | 'military_base'
  | 'volcanic_battlefield';

export type GateKind = 'add' | 'mul' | 'sub' | 'bonus';
export type BonusKind = 'double_damage' | 'fire_rate' | 'shield' | 'coin_mult' | 'speed_boost';

export interface GateEntity {
  id: number;
  active: boolean;
  laneSide: 'left' | 'right' | 'center';
  x: number; // -1 .. 1 normalized road coords
  width: number;
  z: number; // forward distance in world meters
  kind: GateKind;
  value: number; // +N, xN, -N
  bonusKind?: BonusKind;
  label: string;
  hitsTaken: number;
  hitFlash: number;
  triggered: boolean;
}

export type ObstacleKind =
  | 'tire_stack'
  | 'wooden_barricade'
  | 'metal_barricade'
  | 'crate'
  | 'sandbag_wall'
  | 'explosive_barrel'
  | 'enemy_bunker'
  | 'military_vehicle'
  | 'numbered_container'
  | 'landmine'
  | 'spikes'
  | 'fire_zone'
  | 'laser_gate'
  | 'electric_barrier'
  | 'falling_rock'
  | 'moving_barrier'
  | 'rotating_obstacle'
  | 'collapsing_bridge';

export interface ObstacleEntity {
  id: number;
  active: boolean;
  kind: ObstacleKind;
  isHazard: boolean;
  destructible: boolean;
  x: number; // -1 .. 1 road space
  z: number;
  width: number; // road units
  depth: number;
  hp: number;
  maxHp: number;
  damage: number; // soldier loss / damage
  explosiveRadius: number;
  hitFlash: number;
  movePhase: number;
  moveSpeed: number;
  moveAmp: number;
  baseX: number;
  angle: number;
  rewardWeapon?: WeaponId; // for weapon crates / numbered containers
  rewardCoins: number;
  collapsed?: boolean;
  triggerTimer?: number;
}

export type EnemyKind =
  | 'infantry'
  | 'heavy'
  | 'sniper'
  | 'shield'
  | 'grenadier'
  | 'armored'
  | 'machine_gunner'
  | 'vehicle';

export interface EnemyEntity {
  id: number;
  active: boolean;
  kind: EnemyKind;
  x: number;
  z: number;
  vx: number;
  vz: number;
  hp: number;
  maxHp: number;
  radius: number;
  damage: number;
  fireCooldown: number;
  fireInterval: number;
  shootRange: number;
  coinDrop: number;
  scoreValue: number;
  hitFlash: number;
  animTime: number;
  state: 'advance' | 'attack' | 'dying';
  deathTimer: number;
  shieldHp: number;
}

export type BossKind =
  | 'giant_cyclops'
  | 'skeleton_warrior'
  | 'armored_giant'
  | 'mechanical_war_machine'
  | 'giant_mutant';

export type BossAttackPattern =
  | 'spread_barrage'
  | 'laser_sweep'
  | 'shockwave_slam'
  | 'minion_summon'
  | 'missile_rain';

export interface BossWeakPoint {
  offsetX: number;
  offsetY: number;
  radius: number;
  active: boolean;
  multiplier: number;
}

export interface BossEntity {
  active: boolean;
  kind: BossKind;
  name: string;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  phase: 1 | 2 | 3;
  maxPhases: number;
  state: 'intro' | 'fighting' | 'warning' | 'attacking' | 'defeated' | 'victory_pose';
  stateTimer: number;
  pattern: BossAttackPattern;
  warningTimer: number;
  warningTargetX: number;
  hitFlash: number;
  animTime: number;
  weakPoints: BossWeakPoint[];
  rewardCoins: number;
}

export interface BulletEntity {
  active: boolean;
  fromPlayer: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  damage: number;
  pierceLeft: number;
  splashRadius: number;
  color: string;
  radius: number;
  life: number;
  maxLife: number;
  weaponEffect: SpecialEffectType;
  hitIds: number[];
}

export interface CoinEntity {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  value: number;
  life: number;
}

export interface ParticleEntity {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  kind: 'spark' | 'smoke' | 'blood' | 'debris' | 'ring' | 'flame';
}

export interface FloatingText {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vy: number;
  text: string;
  color: string;
  scale: number;
  life: number;
  maxLife: number;
}

export interface SoldierVisual {
  id: number;
  offsetX: number;
  offsetZ: number;
  targetOffsetX: number;
  targetOffsetZ: number;
  phaseOffset: number;
  shootAnim: number;
  hitAnim: number;
  deadTimer: number;
  alive: boolean;
}

export interface GameSettings {
  quality: QualityLevel;
  maxSoldiers: number;
  musicEnabled: boolean;
  sfxEnabled: boolean;
  musicVolume: number;
  sfxVolume: number;
  showTouchButtons: boolean;
  showDebug: boolean;
  difficulty: Difficulty;
  selectedSkin: SoldierSkinId;
  selectedWeapon: WeaponId;
  weaponLocked: boolean;
}

export interface UpgradesState {
  soldierHp: number;
  fireRate: number;
  damage: number;
  startingArmy: number;
  coinMultiplier: number;
}

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  rewardCoins: number;
}

export interface ProgressionData {
  coins: number;
  xp: number;
  playerLevel: number;
  unlockedWeapons: WeaponId[];
  weaponUpgrades: Partial<Record<WeaponId, number>>;
  upgrades: UpgradesState;
  unlockedSkins: SoldierSkinId[];
  achievements: string[];
  bestScore: number;
  bestEndlessDistance: number;
  totalEnemiesDefeated: number;
  totalDistance: number;
  bossesDefeated: number;
  campaignLevel: number;
  highestCampaignCleared: number;
  runsCompleted: number;
}

export interface ActiveBuffs {
  doubleDamageTimer: number;
  fireRateTimer: number;
  shieldCharges: number;
  coinMultTimer: number;
  speedBoostTimer: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  mode: GameMode;
  difficulty: Difficulty;
  biome: BiomeId;
  level: number;
  seed: string;
  soldierCount: number;
  maxVisualSoldiers: number;
  weaponId: WeaponId;
  weaponName: string;
  weaponLocked: boolean;
  reloadProgress: number; // 0..1 when reloading, 0 otherwise
  coinsEarned: number;
  totalCoins: number;
  score: number;
  distance: number;
  levelLength: number;
  progress: number; // 0..1
  enemiesDefeated: number;
  specialCharge: number; // 0..1
  specialReady: boolean;
  buffs: ActiveBuffs;
  boss: {
    active: boolean;
    name: string;
    hp: number;
    maxHp: number;
    phase: number;
    maxPhases: number;
    warning: boolean;
  } | null;
  unlockBanner: {
    weaponName: string;
    timer: number;
  } | null;
  achievementBanner: {
    title: string;
    timer: number;
  } | null;
}

export interface DebugStats {
  fps: number;
  frameTimeMs: number;
  activeSoldiers: number;
  activeBullets: number;
  activeEnemies: number;
  activeParticles: number;
  activeObstacles: number;
  drawCallsEstimate: number;
  quality: QualityLevel;
}

export interface RunSummary {
  victory: boolean;
  mode: GameMode;
  level: number;
  difficulty: Difficulty;
  seed: string;
  soldiersRemaining: number;
  enemiesDefeated: number;
  distance: number;
  coinsEarned: number;
  xpEarned: number;
  score: number;
  bossDefeated: boolean;
  newAchievements: AchievementDef[];
}
