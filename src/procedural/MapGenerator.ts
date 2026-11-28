import {
  BiomeId,
  BonusKind,
  Difficulty,
  EnemyEntity,
  EnemyKind,
  GameMode,
  GateEntity,
  ObstacleEntity,
  ObstacleKind,
  WeaponId
} from '../types/game';
import { DIFFICULTY_PROFILES } from '../engine/DifficultyConfig';
import { WEAPON_LIST } from '../weapons/weaponCatalog';
import { SeededRNG } from './SeededRNG';

export interface SpawnContext {
  playerZ: number;
  mode: GameMode;
  level: number;
  difficulty: Difficulty;
  biome: BiomeId;
  levelLength: number;
  unlockedWeapons: WeaponId[];
  acquireGate: () => GateEntity;
  acquireObstacle: () => ObstacleEntity;
  acquireEnemy: () => EnemyEntity;
  spawnCoinLine: (x: number, zStart: number, count: number, stepZ: number, value: number) => void;
}

const DESTRUCTIBLE_KINDS: ObstacleKind[] = [
  'tire_stack',
  'wooden_barricade',
  'metal_barricade',
  'crate',
  'sandbag_wall',
  'explosive_barrel',
  'enemy_bunker',
  'military_vehicle'
];

const HAZARD_KINDS: ObstacleKind[] = [
  'landmine',
  'spikes',
  'fire_zone',
  'laser_gate',
  'electric_barrier',
  'falling_rock',
  'moving_barrier',
  'rotating_obstacle',
  'collapsing_bridge'
];

/**
 * Streaming procedural segment generator.
 * Guarantees safe survivable paths, non-overlapping mandatory gates, and balanced pacing.
 */
export class MapGenerator {
  private rng: SeededRNG;
  private nextSegmentZ = 34;
  private segmentIndex = 0;
  private nextEntityId = 1;
  private readonly segmentLength = 34;
  private readonly lookAhead = 155;

  constructor(rng: SeededRNG) {
    this.rng = rng;
  }

  public reset(rng: SeededRNG): void {
    this.rng = rng;
    this.nextSegmentZ = 34;
    this.segmentIndex = 0;
    this.nextEntityId = 1;
  }

  public update(ctx: SpawnContext): void {
    const horizon = ctx.playerZ + this.lookAhead;
    const stopBeforeBoss = ctx.mode === 'campaign' ? ctx.levelLength - 26 : Number.POSITIVE_INFINITY;

    while (this.nextSegmentZ < horizon && this.nextSegmentZ < stopBeforeBoss) {
      this.generateSegment(this.nextSegmentZ, ctx);
      this.nextSegmentZ += this.segmentLength;
      this.segmentIndex++;
    }
  }

  private generateSegment(z: number, ctx: SpawnContext): void {
    const diff = DIFFICULTY_PROFILES[ctx.difficulty];
    const progressFactor = ctx.mode === 'endless'
      ? 1 + Math.min(2.6, ctx.playerZ / 600)
      : 1 + (ctx.level - 1) * 0.18 + (z / Math.max(100, ctx.levelLength)) * 0.45;

    // Practice mode: showcase crates, targets, and friendly gates without harsh penalties
    if (ctx.mode === 'practice') {
      if (this.segmentIndex % 2 === 0) {
        this.spawnGatePair(z, ctx, true);
      } else {
        this.spawnWeaponCrate(z, 0, ctx, progressFactor);
        this.spawnEnemyCluster(z + 12, ctx, progressFactor * 0.65, 3);
      }
      return;
    }

    // Segment rhythm: beginning (gates/warm-up), middle (crates, obstacles, waves), climax
    const slot = this.segmentIndex % 4;

    if (slot === 0) {
      // Gate pair + coins
      this.spawnGatePair(z, ctx, false);
      const safeX = this.rng.pick([-0.48, 0, 0.48]);
      ctx.spawnCoinLine(safeX, z + 11, 4, 3.2, 5);
    } else if (slot === 1) {
      // Destructible cover + enemy squad + weapon crate opportunity
      this.spawnObstacleRowWithSafeLane(z, ctx, progressFactor, diff.hazardChance * 0.7);
      if (this.rng.chance(0.55)) {
        const crateX = this.rng.pick([-0.55, 0, 0.55]);
        this.spawnWeaponCrate(z + 14, crateX, ctx, progressFactor);
      } else {
        this.spawnEnemyCluster(z + 14, ctx, progressFactor, this.rng.int(4, 7));
      }
    } else if (slot === 2) {
      // Enemy wave + bonus or tactical obstacle
      this.spawnEnemyCluster(z + 4, ctx, progressFactor, this.rng.int(5, 9));
      if (this.rng.chance(0.45)) {
        this.spawnSingleBonusGate(z + 18, ctx);
      } else {
        this.spawnObstacleRowWithSafeLane(z + 18, ctx, progressFactor, diff.hazardChance);
      }
    } else {
      // High-action gauntlet: hazards with guaranteed clear lane + enemy defenders + coin bonus
      this.spawnObstacleRowWithSafeLane(z, ctx, progressFactor, diff.hazardChance);
      this.spawnEnemyCluster(z + 13, ctx, progressFactor, this.rng.int(5, 8));
      const bonusX = this.rng.pick([-0.52, 0.52]);
      ctx.spawnCoinLine(bonusX, z + 22, 5, 2.5, 8);
    }
  }

  private spawnGatePair(z: number, ctx: SpawnContext, practiceOnlyPositive: boolean): void {
    const diff = DIFFICULTY_PROFILES[ctx.difficulty];
    const leftFirst = this.rng.chance(0.5);

    const makePositive = (x: number, lane: 'left' | 'right'): void => {
      const g = ctx.acquireGate();
      g.id = this.nextEntityId++;
      g.x = x;
      g.width = 0.78;
      g.z = z;
      g.laneSide = lane;
      g.hitsTaken = 0;
      g.hitFlash = 0;
      g.triggered = false;
      if (this.rng.chance(0.28)) {
        g.kind = 'mul';
        g.value = this.rng.pick([2, 2, 3, 4]);
        g.label = `x${g.value}`;
      } else {
        g.kind = 'add';
        g.value = this.rng.pick([5, 10, 20, 50]);
        g.label = `+${g.value}`;
      }
    };

    const makeSecondary = (x: number, lane: 'left' | 'right'): void => {
      const g = ctx.acquireGate();
      g.id = this.nextEntityId++;
      g.x = x;
      g.width = 0.78;
      g.z = z;
      g.laneSide = lane;
      g.hitsTaken = 0;
      g.hitFlash = 0;
      g.triggered = false;

      if (practiceOnlyPositive || this.rng.chance(diff.positiveGateChance * 0.65)) {
        if (this.rng.chance(0.4)) {
          const bonus = this.rng.pick<BonusKind>(['double_damage', 'fire_rate', 'shield', 'coin_mult', 'speed_boost']);
          g.kind = 'bonus';
          g.bonusKind = bonus;
          g.value = 1;
          g.label = this.formatBonusLabel(bonus);
        } else {
          g.kind = 'add';
          g.value = this.rng.pick([5, 10, 20]);
          g.label = `+${g.value}`;
        }
      } else {
        // Negative gate (can be shot to flip positive!)
        g.kind = 'sub';
        g.value = this.rng.pick([5, 10, 20, 50]);
        g.label = `-${g.value}`;
      }
    };

    // Guarantee at least one positive/survivable gate
    if (leftFirst) {
      makePositive(-0.46, 'left');
      makeSecondary(0.46, 'right');
    } else {
      makeSecondary(-0.46, 'left');
      makePositive(0.46, 'right');
    }
  }

  private spawnSingleBonusGate(z: number, ctx: SpawnContext): void {
    const g = ctx.acquireGate();
    g.id = this.nextEntityId++;
    const side = this.rng.pick(['left', 'right', 'center'] as const);
    g.laneSide = side;
    g.x = side === 'left' ? -0.45 : side === 'right' ? 0.45 : 0;
    g.width = 0.72;
    g.z = z;
    g.hitsTaken = 0;
    g.hitFlash = 0;
    g.triggered = false;
    const bonus = this.rng.pick<BonusKind>(['double_damage', 'fire_rate', 'shield', 'coin_mult', 'speed_boost']);
    g.kind = 'bonus';
    g.bonusKind = bonus;
    g.value = 1;
    g.label = this.formatBonusLabel(bonus);
  }

  private formatBonusLabel(b: BonusKind): string {
    switch (b) {
      case 'double_damage': return '2X DMG';
      case 'fire_rate': return 'RAPID FIRE';
      case 'shield': return 'SHIELD';
      case 'coin_mult': return '2X COINS';
      case 'speed_boost': return 'TURBO';
    }
  }

  private spawnObstacleRowWithSafeLane(
    z: number,
    ctx: SpawnContext,
    scale: number,
    hazardProb: number
  ): void {
    // 3 lanes: -0.58, 0, +0.58. Always keep at least 1 lane clear or low-HP destructible!
    const lanes = [-0.58, 0, 0.58];
    const safeIndex = this.rng.int(0, 2);
    const diff = DIFFICULTY_PROFILES[ctx.difficulty];

    for (let i = 0; i < 3; i++) {
      if (i === safeIndex) continue; // Guaranteed safe path!
      if (this.rng.chance(0.28)) continue; // Breathe room

      const isHazard = this.rng.chance(hazardProb);
      const kind = isHazard ? this.rng.pick(HAZARD_KINDS) : this.rng.pick(DESTRUCTIBLE_KINDS);
      const obs = ctx.acquireObstacle();
      this.configureObstacle(obs, kind, lanes[i], z + this.rng.range(-1.5, 1.5), scale * diff.obstacleHpMult);
    }
  }

  private spawnWeaponCrate(z: number, x: number, ctx: SpawnContext, scale: number): void {
    const obs = ctx.acquireObstacle();
    // Pick an exciting weapon near player's tier
    const lockedPool = WEAPON_LIST.filter((w) => !ctx.unlockedWeapons.includes(w.id));
    const candidate = lockedPool.length > 0
      ? lockedPool[Math.min(lockedPool.length - 1, this.rng.int(0, Math.min(3, lockedPool.length - 1)))]
      : this.rng.pick(WEAPON_LIST.slice(1));

    this.configureObstacle(obs, 'numbered_container', x, z, scale);
    obs.rewardWeapon = candidate.id;
    obs.hp = Math.round((45 + candidate.tier * 18) * Math.min(2.2, scale));
    obs.maxHp = obs.hp;
  }

  private configureObstacle(obs: ObstacleEntity, kind: ObstacleKind, x: number, z: number, scale: number): void {
    obs.id = this.nextEntityId++;
    obs.kind = kind;
    obs.x = x;
    obs.baseX = x;
    obs.z = z;
    obs.hitFlash = 0;
    obs.movePhase = this.rng.range(0, Math.PI * 2);
    obs.moveSpeed = 1.8;
    obs.moveAmp = 0;
    obs.angle = 0;
    obs.rewardWeapon = undefined;
    obs.collapsed = false;
    obs.triggerTimer = 0;
    obs.explosiveRadius = 0;

    switch (kind) {
      case 'tire_stack':
        obs.isHazard = false; obs.destructible = true;
        obs.width = 0.38; obs.depth = 3.2; obs.hp = 45 * scale; obs.damage = 2; obs.rewardCoins = 8;
        break;
      case 'wooden_barricade':
        obs.isHazard = false; obs.destructible = true;
        obs.width = 0.48; obs.depth = 2.6; obs.hp = 40 * scale; obs.damage = 2; obs.rewardCoins = 7;
        break;
      case 'metal_barricade':
        obs.isHazard = false; obs.destructible = true;
        obs.width = 0.5; obs.depth = 2.8; obs.hp = 90 * scale; obs.damage = 4; obs.rewardCoins = 14;
        break;
      case 'crate':
        obs.isHazard = false; obs.destructible = true;
        obs.width = 0.36; obs.depth = 3.0; obs.hp = 36 * scale; obs.damage = 1; obs.rewardCoins = 15;
        break;
      case 'sandbag_wall':
        obs.isHazard = false; obs.destructible = true;
        obs.width = 0.52; obs.depth = 3.0; obs.hp = 72 * scale; obs.damage = 3; obs.rewardCoins = 10;
        break;
      case 'explosive_barrel':
        obs.isHazard = false; obs.destructible = true;
        obs.width = 0.3; obs.depth = 2.6; obs.hp = 26 * scale; obs.damage = 5; obs.explosiveRadius = 0.58; obs.rewardCoins = 12;
        break;
      case 'enemy_bunker':
        obs.isHazard = false; obs.destructible = true;
        obs.width = 0.54; obs.depth = 4.2; obs.hp = 145 * scale; obs.damage = 6; obs.rewardCoins = 28;
        break;
      case 'military_vehicle':
        obs.isHazard = false; obs.destructible = true;
        obs.width = 0.48; obs.depth = 5.0; obs.hp = 165 * scale; obs.damage = 7; obs.explosiveRadius = 0.5; obs.rewardCoins = 34;
        break;
      case 'numbered_container':
        obs.isHazard = false; obs.destructible = true;
        obs.width = 0.46; obs.depth = 3.8; obs.hp = 85 * scale; obs.damage = 0; obs.rewardCoins = 22;
        break;
      // Environmental Hazards
      case 'landmine':
        obs.isHazard = true; obs.destructible = true;
        obs.width = 0.28; obs.depth = 2.2; obs.hp = 18 * scale; obs.damage = 4; obs.explosiveRadius = 0.36; obs.rewardCoins = 6;
        break;
      case 'spikes':
        obs.isHazard = true; obs.destructible = false;
        obs.width = 0.44; obs.depth = 2.6; obs.hp = 9999; obs.damage = 4; obs.rewardCoins = 0;
        break;
      case 'fire_zone':
        obs.isHazard = true; obs.destructible = false;
        obs.width = 0.48; obs.depth = 4.4; obs.hp = 9999; obs.damage = 3; obs.rewardCoins = 0;
        break;
      case 'laser_gate':
        obs.isHazard = true; obs.destructible = true;
        obs.width = 0.54; obs.depth = 2.4; obs.hp = 75 * scale; obs.damage = 5; obs.rewardCoins = 16;
        break;
      case 'electric_barrier':
        obs.isHazard = true; obs.destructible = true;
        obs.width = 0.52; obs.depth = 2.4; obs.hp = 80 * scale; obs.damage = 5; obs.rewardCoins = 16;
        break;
      case 'falling_rock':
        obs.isHazard = true; obs.destructible = true;
        obs.width = 0.38; obs.depth = 3.0; obs.hp = 60 * scale; obs.damage = 4; obs.rewardCoins = 10;
        break;
      case 'moving_barrier':
        obs.isHazard = true; obs.destructible = false;
        obs.width = 0.42; obs.depth = 2.5; obs.hp = 9999; obs.damage = 4; obs.moveAmp = 0.34; obs.moveSpeed = 2.1; obs.rewardCoins = 0;
        break;
      case 'rotating_obstacle':
        obs.isHazard = true; obs.destructible = false;
        obs.width = 0.46; obs.depth = 3.2; obs.hp = 9999; obs.damage = 4; obs.moveSpeed = 3.4; obs.rewardCoins = 0;
        break;
      case 'collapsing_bridge':
        obs.isHazard = true; obs.destructible = false;
        obs.width = 0.48; obs.depth = 4.5; obs.hp = 9999; obs.damage = 5; obs.rewardCoins = 0;
        break;
    }
    obs.hp = Math.max(10, Math.round(obs.hp));
    obs.maxHp = obs.hp;
  }

  private spawnEnemyCluster(z: number, ctx: SpawnContext, scale: number, count: number): void {
    const diff = DIFFICULTY_PROFILES[ctx.difficulty];
    const pool: EnemyKind[] = ['infantry', 'infantry', 'heavy', 'sniper', 'shield', 'grenadier', 'armored', 'machine_gunner'];
    if (scale > 1.25) pool.push('vehicle');

    for (let i = 0; i < count; i++) {
      const e = ctx.acquireEnemy();
      const kind = this.rng.pick(pool);
      const row = Math.floor(i / 3);
      const col = (i % 3) - 1;
      e.id = this.nextEntityId++;
      e.kind = kind;
      e.x = Math.max(-0.82, Math.min(0.82, col * 0.44 + this.rng.range(-0.15, 0.15)));
      e.z = z + row * 4.8 + this.rng.range(0, 2.2);
      e.vx = 0;
      e.hitFlash = 0;
      e.animTime = this.rng.range(0, 10);
      e.state = 'advance';
      e.deathTimer = 0;
      e.shieldHp = 0;

      const hpScale = scale * diff.enemyHpMult;
      const dmgScale = diff.enemyDamageMult;

      switch (kind) {
        case 'infantry':
          e.hp = 26 * hpScale; e.vz = -6.5 * diff.enemySpeedMult; e.radius = 0.08;
          e.damage = 1 * dmgScale; e.fireInterval = 1.8 / diff.enemyFireRateMult; e.shootRange = 54;
          e.coinDrop = 5; e.scoreValue = 25;
          break;
        case 'heavy':
          e.hp = 68 * hpScale; e.vz = -4.6 * diff.enemySpeedMult; e.radius = 0.11;
          e.damage = 2 * dmgScale; e.fireInterval = 1.6 / diff.enemyFireRateMult; e.shootRange = 52;
          e.coinDrop = 11; e.scoreValue = 60;
          break;
        case 'sniper':
          e.hp = 24 * hpScale; e.vz = -3.2 * diff.enemySpeedMult; e.radius = 0.08;
          e.damage = 2 * dmgScale; e.fireInterval = 2.5 / diff.enemyFireRateMult; e.shootRange = 85;
          e.coinDrop = 9; e.scoreValue = 50;
          break;
        case 'shield':
          e.hp = 48 * hpScale; e.shieldHp = 45 * hpScale; e.vz = -5.0 * diff.enemySpeedMult; e.radius = 0.1;
          e.damage = 1 * dmgScale; e.fireInterval = 2.0 / diff.enemyFireRateMult; e.shootRange = 46;
          e.coinDrop = 12; e.scoreValue = 65;
          break;
        case 'grenadier':
          e.hp = 40 * hpScale; e.vz = -5.0 * diff.enemySpeedMult; e.radius = 0.09;
          e.damage = 2.5 * dmgScale; e.fireInterval = 2.4 / diff.enemyFireRateMult; e.shootRange = 62;
          e.coinDrop = 10; e.scoreValue = 55;
          break;
        case 'armored':
          e.hp = 96 * hpScale; e.vz = -4.2 * diff.enemySpeedMult; e.radius = 0.11;
          e.damage = 2 * dmgScale; e.fireInterval = 1.5 / diff.enemyFireRateMult; e.shootRange = 56;
          e.coinDrop = 15; e.scoreValue = 85;
          break;
        case 'machine_gunner':
          e.hp = 56 * hpScale; e.vz = -4.5 * diff.enemySpeedMult; e.radius = 0.1;
          e.damage = 1 * dmgScale; e.fireInterval = 0.72 / diff.enemyFireRateMult; e.shootRange = 60;
          e.coinDrop = 13; e.scoreValue = 75;
          break;
        case 'vehicle':
          e.hp = 175 * hpScale; e.vz = -5.8 * diff.enemySpeedMult; e.radius = 0.18;
          e.damage = 3 * dmgScale; e.fireInterval = 1.35 / diff.enemyFireRateMult; e.shootRange = 70;
          e.coinDrop = 30; e.scoreValue = 160;
          break;
      }
      e.hp = Math.max(8, Math.round(e.hp));
      e.maxHp = e.hp;
      e.fireCooldown = this.rng.range(0.3, e.fireInterval);
    }
  }
}
