import {
  ActiveBuffs,
  BiomeId,
  BossAttackPattern,
  BossEntity,
  BossKind,
  BulletEntity,
  CoinEntity,
  DebugStats,
  Difficulty,
  EnemyEntity,
  FloatingText,
  GameMode,
  GamePhase,
  GateEntity,
  HudSnapshot,
  ObstacleEntity,
  ParticleEntity,
  RunSummary,
  WeaponId
} from '../types/game';
import { AudioManager } from '../audio/AudioManager';
import { FormationManager } from '../entities/FormationManager';
import { InputManager } from '../input/InputManager';
import { BIOMES, getBiomeForCampaignLevel } from '../procedural/Biomes';
import { MapGenerator } from '../procedural/MapGenerator';
import { SeededRNG } from '../procedural/SeededRNG';
import { Renderer } from '../render/Renderer';
import { SaveSystem } from '../save/SaveSystem';
import { getWeaponDamageWithUpgrade, WEAPONS } from '../weapons/weaponCatalog';
import { DIFFICULTY_PROFILES } from './DifficultyConfig';
import { ObjectPool } from './ObjectPool';

export interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onPhaseChange: (phase: GamePhase, summary?: RunSummary) => void;
}

export class GameEngine {
  private renderer: Renderer;
  private input: InputManager;
  private audio: AudioManager;
  private save: SaveSystem;
  private callbacks: EngineCallbacks;

  private formation: FormationManager;
  private mapGen: MapGenerator;
  private rng: SeededRNG;

  private gatePool: ObjectPool<GateEntity>;
  private obstaclePool: ObjectPool<ObstacleEntity>;
  private enemyPool: ObjectPool<EnemyEntity>;
  private bulletPool: ObjectPool<BulletEntity>;
  private coinPool: ObjectPool<CoinEntity>;
  private particlePool: ObjectPool<ParticleEntity>;
  private textPool: ObjectPool<FloatingText>;

  private boss: BossEntity;
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private elapsedTime = 0;

  // Run state
  private phase: GamePhase = 'menu';
  private mode: GameMode = 'campaign';
  private difficulty: Difficulty = 'medium';
  private biome: BiomeId = 'ocean_bridge';
  private level = 1;
  private levelLength = 420;
  private nextEndlessBossZ = 460;

  private playerX = 0;
  private playerZ = 0;
  private forwardSpeed = 14.5;
  private soldierCount = 6;
  private soldierPoolHp = 0; // fractional damage buffer per soldier
  private peakSoldiers = 6;
  private activeWeapon: WeaponId = 'pistol';

  private fireTimer = 0;
  private ammoInMag = 12;
  private reloadTimer = 0;

  private coinsEarned = 0;
  private score = 0;
  private enemiesDefeated = 0;
  private bossDefeated = false;
  private specialCharge = 0.5;
  private specialFlash = 0;
  private screenShake = 0;

  private buffs: ActiveBuffs = {
    doubleDamageTimer: 0,
    fireRateTimer: 0,
    shieldCharges: 0,
    coinMultTimer: 0,
    speedBoostTimer: 0
  };

  private unlockBanner: { weaponName: string; timer: number } | null = null;
  private achievementBanner: { title: string; timer: number } | null = null;

  // FPS & telemetry
  private fps = 60;
  private frameTimeMs = 16.6;
  private hudEmitTimer = 0;

  constructor(
    canvas: HTMLCanvasElement,
    save: SaveSystem,
    audio: AudioManager,
    callbacks: EngineCallbacks
  ) {
    this.save = save;
    this.audio = audio;
    this.callbacks = callbacks;
    this.renderer = new Renderer(canvas);
    this.formation = new FormationManager(save.settings.maxSoldiers);
    this.rng = new SeededRNG();
    this.mapGen = new MapGenerator(this.rng);

    this.input = new InputManager(canvas, {
      onSpecialAbility: () => this.triggerSpecialAbility(),
      onPauseToggle: () => this.togglePause(),
      onUserGesture: () => this.audio.unlock()
    });

    this.gatePool = new ObjectPool<GateEntity>(24, () => ({
      id: 0, active: false, laneSide: 'left', x: 0, width: 0.75, z: 0,
      kind: 'add', value: 5, label: '+5', hitsTaken: 0, hitFlash: 0, triggered: false
    }));

    this.obstaclePool = new ObjectPool<ObstacleEntity>(70, () => ({
      id: 0, active: false, kind: 'crate', isHazard: false, destructible: true,
      x: 0, z: 0, width: 0.4, depth: 3, hp: 40, maxHp: 40, damage: 2,
      explosiveRadius: 0, hitFlash: 0, movePhase: 0, moveSpeed: 1, moveAmp: 0,
      baseX: 0, angle: 0, rewardCoins: 5
    }));

    this.enemyPool = new ObjectPool<EnemyEntity>(90, () => ({
      id: 0, active: false, kind: 'infantry', x: 0, z: 0, vx: 0, vz: -5,
      hp: 25, maxHp: 25, radius: 0.08, damage: 1, fireCooldown: 1,
      fireInterval: 1.5, shootRange: 50, coinDrop: 5, scoreValue: 25,
      hitFlash: 0, animTime: 0, state: 'advance', deathTimer: 0, shieldHp: 0
    }));

    this.bulletPool = new ObjectPool<BulletEntity>(420, () => ({
      active: false, fromPlayer: true, x: 0, y: 0.5, z: 0, vx: 0, vy: 0, vz: 80,
      damage: 10, pierceLeft: 1, splashRadius: 0, color: '#ffd54f',
      radius: 0.14, life: 0, maxLife: 2, weaponEffect: 'none', hitIds: []
    }));

    this.coinPool = new ObjectPool<CoinEntity>(140, () => ({
      active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, value: 5, life: 8
    }));

    this.particlePool = new ObjectPool<ParticleEntity>(280, () => ({
      active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
      size: 6, color: '#ff9800', alpha: 1, life: 0, maxLife: 0.5, kind: 'spark'
    }));

    this.textPool = new ObjectPool<FloatingText>(60, () => ({
      active: false, x: 0, y: 0.8, z: 0, vy: 1.2, text: '', color: '#fff',
      scale: 1, life: 0, maxLife: 0.8
    }));

    this.boss = this.createEmptyBoss();
    this.renderer.resize(save.settings.quality);

    window.addEventListener('resize', () => this.handleResize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.phase === 'playing') {
        this.pauseGame();
      }
    });

    this.setupMenuBackdrop();
    this.startLoop();
  }

  private createEmptyBoss(): BossEntity {
    return {
      active: false,
      kind: 'giant_cyclops',
      name: 'Giant Cyclops',
      x: 0,
      z: 0,
      hp: 1000,
      maxHp: 1000,
      phase: 1,
      maxPhases: 3,
      state: 'fighting',
      stateTimer: 2,
      pattern: 'spread_barrage',
      warningTimer: 0,
      warningTargetX: 0,
      hitFlash: 0,
      animTime: 0,
      weakPoints: [],
      rewardCoins: 250
    };
  }

  public handleResize(): void {
    this.renderer.resize(this.save.settings.quality);
  }

  public applySettings(): void {
    this.formation.setMaxVisual(this.save.settings.maxSoldiers);
    this.formation.syncCount(this.soldierCount);
    this.renderer.resize(this.save.settings.quality);
    this.audio.syncVolumes();
  }

  public setTouchButton(dir: 'left' | 'right', pressed: boolean): void {
    this.input.setTouchButton(dir, pressed);
  }

  public toggleWeaponLock(): boolean {
    this.save.settings.weaponLocked = !this.save.settings.weaponLocked;
    this.save.saveSettings();
    this.emitHud();
    return this.save.settings.weaponLocked;
  }

  public getCurrentSeed(): string {
    return this.rng.seedString;
  }

  public startNewRun(opts: {
    mode: GameMode;
    level?: number;
    difficulty?: Difficulty;
    seed?: string;
    biomeOverride?: BiomeId;
  }): void {
    this.audio.unlock();
    this.audio.startMusic();

    this.mode = opts.mode;
    this.difficulty = opts.difficulty ?? this.save.settings.difficulty;
    this.level = opts.level ?? this.save.progression.campaignLevel;
    this.rng = new SeededRNG(opts.seed);

    if (opts.biomeOverride) {
      this.biome = opts.biomeOverride;
    } else if (this.mode === 'campaign') {
      this.biome = getBiomeForCampaignLevel(this.level);
    } else if (this.mode === 'practice') {
      this.biome = 'military_base';
    } else {
      const allBiomes = Object.keys(BIOMES) as BiomeId[];
      this.biome = this.rng.pick(allBiomes);
    }

    this.clearPools();
    this.mapGen.reset(this.rng);

    const diff = DIFFICULTY_PROFILES[this.difficulty];
    const startArmy = Math.max(
      2,
      5 + this.save.progression.upgrades.startingArmy + diff.startingSoldiersBonus
    );

    this.playerX = 0;
    this.playerZ = 0;
    this.soldierCount = startArmy;
    this.peakSoldiers = startArmy;
    this.soldierPoolHp = 0;
    this.levelLength = this.mode === 'campaign' ? 400 + (this.level - 1) * 55 : 480;
    this.nextEndlessBossZ = 450;

    this.activeWeapon = this.save.settings.selectedWeapon;
    if (!this.save.progression.unlockedWeapons.includes(this.activeWeapon)) {
      this.activeWeapon = 'pistol';
    }
    this.ammoInMag = WEAPONS[this.activeWeapon].magSize;
    this.reloadTimer = 0;
    this.fireTimer = 0;

    this.coinsEarned = 0;
    this.score = 0;
    this.enemiesDefeated = 0;
    this.bossDefeated = false;
    this.specialCharge = 0.5;
    this.specialFlash = 0;
    this.screenShake = 0;
    this.unlockBanner = null;
    this.achievementBanner = null;

    this.buffs = {
      doubleDamageTimer: 0,
      fireRateTimer: 0,
      shieldCharges: 0,
      coinMultTimer: 0,
      speedBoostTimer: 0
    };

    this.formation.clear();
    this.formation.setMaxVisual(this.save.settings.maxSoldiers);
    this.formation.syncCount(this.soldierCount);

    this.phase = 'playing';
    this.input.setGameplayActive(true);
    this.callbacks.onPhaseChange('playing');
    this.emitHud();
  }

  private setupMenuBackdrop(): void {
    this.clearPools();
    this.playerX = 0;
    this.playerZ = 0;
    this.soldierCount = 12;
    this.formation.clear();
    this.formation.syncCount(12);
    this.biome = getBiomeForCampaignLevel(this.save.progression.campaignLevel);
    this.phase = 'menu';
    this.input.setGameplayActive(false);
  }

  public returnToMenu(): void {
    this.audio.stopMusic();
    this.setupMenuBackdrop();
    this.callbacks.onPhaseChange('menu');
  }

  public pauseGame(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.input.setGameplayActive(false);
    this.callbacks.onPhaseChange('paused');
  }

  public resumeGame(): void {
    if (this.phase !== 'paused') return;
    this.phase = 'playing';
    this.input.setGameplayActive(true);
    this.lastTimestamp = performance.now();
    this.callbacks.onPhaseChange('playing');
  }

  public togglePause(): void {
    if (this.phase === 'playing') this.pauseGame();
    else if (this.phase === 'paused') this.resumeGame();
  }

  public triggerSpecialAbility(): void {
    if (this.phase !== 'playing' || this.specialCharge < 1) return;
    this.specialCharge = 0;
    this.specialFlash = 1.0;
    this.screenShake = 0.7;
    this.audio.playExplosion(1.3);

    const strikeZ = this.playerZ + 38;
    const baseDmg = 240 + this.save.progression.upgrades.damage * 45;

    // Damage all visible enemies ahead
    for (const e of this.enemyPool.items) {
      if (!e.active || e.state === 'dying') continue;
      if (e.z > this.playerZ && e.z < this.playerZ + 95) {
        this.damageEnemy(e, baseDmg, true);
      }
    }

    // Smash destructible obstacles ahead
    for (const o of this.obstaclePool.items) {
      if (!o.active || !o.destructible) continue;
      if (o.z > this.playerZ + 2 && o.z < this.playerZ + 90) {
        this.damageObstacle(o, baseDmg);
      }
    }

    // Clear incoming enemy bullets
    for (const b of this.bulletPool.items) {
      if (b.active && !b.fromPlayer) {
        b.active = false;
      }
    }

    // Hit Boss if active
    if (this.boss.active && this.boss.state !== 'defeated') {
      this.damageBoss(baseDmg * 1.4, this.boss.x, false);
    }

    // Dramatic bombardment explosion rings
    for (let i = -1; i <= 1; i++) {
      this.spawnExplosion(i * 0.45, strikeZ + i * 8, 1.4, '#ffab00');
    }
    this.spawnFloatingText(0, 1.6, strikeZ - 10, 'AIRSTRIKE!', '#ffab00', 1.45);
    this.emitHud();
  }

  private clearPools(): void {
    this.gatePool.clear();
    this.obstaclePool.clear();
    this.enemyPool.clear();
    this.bulletPool.clear();
    this.coinPool.clear();
    this.particlePool.clear();
    this.textPool.clear();
    this.boss.active = false;
  }

  private startLoop(): void {
    const tick = (now: number) => {
      if (this.lastTimestamp === 0) this.lastTimestamp = now;
      const rawDt = (now - this.lastTimestamp) / 1000;
      this.lastTimestamp = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));

      // Exponential moving average FPS
      const instFps = 1 / Math.max(0.001, rawDt);
      this.fps = this.fps * 0.9 + instFps * 0.1;
      this.frameTimeMs = this.frameTimeMs * 0.9 + rawDt * 1000 * 0.1;

      if (this.phase === 'playing') {
        this.elapsedTime += dt;
        this.updatePlaying(dt);
      } else if (this.phase === 'menu') {
        this.elapsedTime += dt;
        this.playerZ += dt * 7;
        this.formation.update(dt);
      }

      this.renderFrame();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.input.destroy();
    this.audio.stopMusic();
  }

  private updatePlaying(dt: number): void {
    // 1. Steering & forward movement
    const { axis, dragDelta } = this.input.consumeSteering();
    this.playerX += axis * 1.35 * dt + dragDelta;
    this.playerX = Math.max(-0.85, Math.min(0.85, this.playerX));

    const speedMult = this.buffs.speedBoostTimer > 0 ? 1.38 : 1.0;
    const bossSlowdown = this.boss.active && this.boss.state !== 'defeated' ? 0.0 : 1.0;
    const advanceDz = this.forwardSpeed * speedMult * bossSlowdown * dt;
    this.playerZ += advanceDz;
    this.score += advanceDz * 2;

    // Timers & buffs
    if (this.buffs.doubleDamageTimer > 0) this.buffs.doubleDamageTimer = Math.max(0, this.buffs.doubleDamageTimer - dt);
    if (this.buffs.fireRateTimer > 0) this.buffs.fireRateTimer = Math.max(0, this.buffs.fireRateTimer - dt);
    if (this.buffs.coinMultTimer > 0) this.buffs.coinMultTimer = Math.max(0, this.buffs.coinMultTimer - dt);
    if (this.buffs.speedBoostTimer > 0) this.buffs.speedBoostTimer = Math.max(0, this.buffs.speedBoostTimer - dt);
    if (this.screenShake > 0) this.screenShake = Math.max(0, this.screenShake - dt * 2.5);
    if (this.specialFlash > 0) this.specialFlash = Math.max(0, this.specialFlash - dt * 3.0);

    if (this.unlockBanner) {
      this.unlockBanner.timer -= dt;
      if (this.unlockBanner.timer <= 0) this.unlockBanner = null;
    }
    if (this.achievementBanner) {
      this.achievementBanner.timer -= dt;
      if (this.achievementBanner.timer <= 0) this.achievementBanner = null;
    }

    // Passive special charge
    this.specialCharge = Math.min(1, this.specialCharge + dt * 0.045);

    // 2. Streaming procedural map generation + boss trigger
    if (!this.boss.active) {
      this.mapGen.update({
        playerZ: this.playerZ,
        mode: this.mode,
        level: this.level,
        difficulty: this.difficulty,
        biome: this.biome,
        levelLength: this.levelLength,
        unlockedWeapons: this.save.progression.unlockedWeapons,
        acquireGate: () => this.gatePool.acquire(),
        acquireObstacle: () => this.obstaclePool.acquire(),
        acquireEnemy: () => this.enemyPool.acquire(),
        spawnCoinLine: (x, zStart, count, stepZ, val) => this.spawnCoinLine(x, zStart, count, stepZ, val)
      });

      if (this.mode === 'campaign' && this.playerZ >= this.levelLength - 46) {
        this.spawnBoss(this.level);
      } else if (this.mode === 'endless' && this.playerZ >= this.nextEndlessBossZ) {
        const tier = Math.floor(this.nextEndlessBossZ / 450);
        this.spawnBoss(tier);
        this.nextEndlessBossZ += 480;
      }
    }

    // 3. Squad automatic shooting
    this.updatePlayerShooting(dt);

    // 4. Update Gates, Obstacles, Enemies, Boss, Bullets, Coins, Particles, Floating Texts
    this.updateGates(dt);
    this.updateObstacles(dt);
    this.updateEnemies(dt);
    this.updateBoss(dt);
    this.updateBullets(dt);
    this.updateCoins(dt);
    this.updateParticles(dt);
    this.updateFloatingTexts(dt);

    this.formation.update(dt);

    // Check defeat condition
    if (this.soldierCount <= 0 && this.phase === 'playing') {
      this.finishRun(false);
      return;
    }

    // Throttled HUD updates (~15 Hz) so DOM stays lightweight
    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.065) {
      this.hudEmitTimer = 0;
      this.emitHud();
    }
  }

  private updatePlayerShooting(dt: number): void {
    const weapon = WEAPONS[this.activeWeapon];

    if (this.reloadTimer > 0) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.ammoInMag = weapon.magSize;
      }
      return;
    }

    // Check if any shootable target is within range ahead
    let hasTarget = this.boss.active && this.boss.state !== 'defeated';
    if (!hasTarget) {
      for (const e of this.enemyPool.items) {
        if (e.active && e.state !== 'dying' && e.z > this.playerZ && e.z - this.playerZ <= weapon.range) {
          hasTarget = true;
          break;
        }
      }
    }
    if (!hasTarget) {
      for (const o of this.obstaclePool.items) {
        if (o.active && o.destructible && o.z > this.playerZ && o.z - this.playerZ <= weapon.range) {
          hasTarget = true;
          break;
        }
      }
    }
    if (!hasTarget) {
      for (const g of this.gatePool.items) {
        if (g.active && !g.triggered && g.z > this.playerZ + 2 && g.z - this.playerZ <= weapon.range * 0.85) {
          hasTarget = true;
          break;
        }
      }
    }

    if (!hasTarget) return;

    const fireRateUpgrade = 1 + this.save.progression.upgrades.fireRate * 0.07;
    const buffRate = this.buffs.fireRateTimer > 0 ? 1.55 : 1.0;
    const effectiveRate = weapon.fireRate * fireRateUpgrade * buffRate;

    this.fireTimer -= dt;
    if (this.fireTimer > 0) return;
    this.fireTimer = 1 / effectiveRate;

    if (this.ammoInMag <= 0) {
      this.reloadTimer = weapon.reloadTime;
      return;
    }
    this.ammoInMag--;

    // Scale bullet count nicely while maintaining full squad DPS
    const aliveSoldiers = Math.max(1, this.soldierCount);
    const visualSalvo = Math.min(aliveSoldiers, 10);
    const dmgMultiplierPerShot = (aliveSoldiers / visualSalvo) * (this.buffs.doubleDamageTimer > 0 ? 2 : 1);
    const weaponLvl = this.save.progression.weaponUpgrades[this.activeWeapon] || 0;
    const perBulletDmg =
      getWeaponDamageWithUpgrade(this.activeWeapon, weaponLvl, this.save.progression.upgrades.damage) *
      dmgMultiplierPerShot;

    const spreadAngle = (1 - weapon.accuracy) * 0.35;

    for (let s = 0; s < visualSalvo; s++) {
      const frac = visualSalvo === 1 ? 0 : (s / (visualSalvo - 1) - 0.5) * 0.34;
      const sx = Math.max(-0.92, Math.min(0.92, this.playerX + frac));
      const sz = this.playerZ + 1.2 - (s % 2) * 1.1;

      for (let p = 0; p < weapon.pellets; p++) {
        const b = this.bulletPool.acquire();
        const angleOffset = (Math.random() - 0.5) * spreadAngle + (weapon.pellets > 1 ? (p - (weapon.pellets - 1) * 0.5) * 0.05 : 0);
        b.fromPlayer = true;
        b.x = sx;
        b.y = 0.55;
        b.z = sz;
        b.vx = Math.sin(angleOffset) * 1.4;
        b.vy = weapon.specialEffect === 'arcing_grenade' ? 2.2 : 0;
        b.vz = weapon.bulletSpeed;
        b.damage = perBulletDmg / weapon.pellets;
        b.pierceLeft = weapon.pierce;
        b.splashRadius = weapon.splashRadius;
        b.color = weapon.color;
        b.radius = weapon.specialEffect === 'explosive_rocket' ? 0.24 : weapon.specialEffect === 'burn_cone' ? 0.22 : 0.14;
        b.maxLife = weapon.range / weapon.bulletSpeed;
        b.life = b.maxLife;
        b.weaponEffect = weapon.specialEffect;
        b.hitIds.length = 0;
      }
    }

    this.formation.triggerShootPulse();
    this.audio.playShoot(this.activeWeapon);
  }

  private updateGates(dt: number): void {
    for (const g of this.gatePool.items) {
      if (!g.active) continue;
      if (g.hitFlash > 0) g.hitFlash = Math.max(0, g.hitFlash - dt);

      // Recycle passed gates
      if (g.z < this.playerZ - 12) {
        g.active = false;
        continue;
      }

      // Check squad crossing
      if (!g.triggered && Math.abs(g.z - this.playerZ) < 1.7) {
        if (Math.abs(this.playerX - g.x) <= g.width * 0.52 + 0.14) {
          g.triggered = true;
          g.active = false;
          this.applyGateEffect(g);
        }
      }
    }
  }

  private applyGateEffect(g: GateEntity): void {
    let deltaText = g.label;
    let color = '#66bb6a';

    if (g.kind === 'add') {
      this.soldierCount += g.value;
      deltaText = `+${g.value} SOLDIERS`;
      this.audio.playGate('positive');
    } else if (g.kind === 'mul') {
      const gained = this.soldierCount * (g.value - 1);
      this.soldierCount *= g.value;
      deltaText = `x${g.value} (+${gained})`;
      color = '#4fc3f7';
      this.audio.playGate('positive');
    } else if (g.kind === 'sub') {
      if (this.buffs.shieldCharges > 0) {
        this.buffs.shieldCharges--;
        deltaText = 'SHIELD BLOCKED!';
        color = '#4fc3f7';
        this.audio.playGate('bonus');
      } else {
        this.soldierCount = Math.max(0, this.soldierCount - g.value);
        deltaText = `-${g.value}`;
        color = '#ff5252';
        this.formation.triggerHitPulse(4);
        this.audio.playGate('negative');
      }
    } else if (g.kind === 'bonus') {
      color = '#ffb300';
      this.audio.playGate('bonus');
      switch (g.bonusKind) {
        case 'double_damage':
          this.buffs.doubleDamageTimer = 10;
          deltaText = '2X DAMAGE (10s)!';
          break;
        case 'fire_rate':
          this.buffs.fireRateTimer = 10;
          deltaText = 'RAPID FIRE (10s)!';
          break;
        case 'shield':
          this.buffs.shieldCharges = Math.min(3, this.buffs.shieldCharges + 2);
          deltaText = '+2 SHIELD CHARGES!';
          break;
        case 'coin_mult':
          this.buffs.coinMultTimer = 14;
          deltaText = '2X COINS (14s)!';
          break;
        case 'speed_boost':
          this.buffs.speedBoostTimer = 7;
          deltaText = 'TURBO CHARGE!';
          break;
      }
    }

    this.peakSoldiers = Math.max(this.peakSoldiers, this.soldierCount);
    this.formation.syncCount(this.soldierCount);
    this.spawnFloatingText(this.playerX, 1.4, this.playerZ + 3, deltaText, color, 1.3);
    this.emitHud();
  }

  private updateObstacles(dt: number): void {
    const squadRadius = Math.min(0.45, 0.16 + Math.sqrt(this.soldierCount) * 0.032);

    for (const o of this.obstaclePool.items) {
      if (!o.active) continue;
      if (o.hitFlash > 0) o.hitFlash = Math.max(0, o.hitFlash - dt);

      if (o.z < this.playerZ - 14) {
        o.active = false;
        continue;
      }

      if (o.kind === 'moving_barrier') {
        o.movePhase += dt * o.moveSpeed;
        o.x = Math.max(-0.75, Math.min(0.75, o.baseX + Math.sin(o.movePhase) * o.moveAmp));
      } else if (o.kind === 'rotating_obstacle') {
        o.angle += dt * o.moveSpeed;
      } else if (o.kind === 'collapsing_bridge' && !o.collapsed && o.z - this.playerZ < 18) {
        o.triggerTimer = (o.triggerTimer || 0) + dt;
        if (o.triggerTimer > 0.75) {
          o.collapsed = true;
        }
      }

      // Squad collision with obstacle/hazard
      if (Math.abs(o.z - this.playerZ) < o.depth * 0.55) {
        if (Math.abs(this.playerX - o.x) < o.width * 0.45 + squadRadius * 0.65) {
          o.active = false;
          if (o.explosiveRadius > 0) {
            this.triggerAreaExplosion(o.x, o.z, o.explosiveRadius, 80);
          } else {
            this.spawnExplosion(o.x, o.z, 0.9, '#ff7043');
          }
          if (o.damage > 0) {
            this.damageSquad(o.damage);
          }
        }
      }
    }
  }

  private updateEnemies(dt: number): void {
    const squadRadius = Math.min(0.46, 0.16 + Math.sqrt(this.soldierCount) * 0.032);

    for (const e of this.enemyPool.items) {
      if (!e.active) continue;
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);

      if (e.state === 'dying') {
        e.deathTimer -= dt;
        if (e.deathTimer <= 0) e.active = false;
        continue;
      }

      if (e.z < this.playerZ - 12) {
        e.active = false;
        continue;
      }

      e.animTime += dt;
      const distZ = e.z - this.playerZ;

      // Advance toward player & slight flanking
      e.z += e.vz * dt;
      if (distZ < 45) {
        const dirX = Math.sign(this.playerX - e.x);
        e.x += dirX * 0.12 * dt;
      }

      // Enemy shooting
      if (distZ > 5 && distZ <= e.shootRange) {
        e.fireCooldown -= dt;
        if (e.fireCooldown <= 0) {
          e.fireCooldown = e.fireInterval;
          const b = this.bulletPool.acquire();
          b.fromPlayer = false;
          b.x = e.x;
          b.y = 0.55;
          b.z = e.z - 0.8;
          const dx = this.playerX - e.x;
          const travelTime = Math.max(0.3, distZ / 36);
          b.vx = dx / travelTime;
          b.vy = 0;
          b.vz = -36;
          b.damage = e.damage;
          b.pierceLeft = 1;
          b.splashRadius = 0;
          b.color = '#ff1744';
          b.radius = e.kind === 'vehicle' || e.kind === 'grenadier' ? 0.22 : 0.14;
          b.maxLife = 2.6;
          b.life = 2.6;
          b.weaponEffect = 'none';
          b.hitIds.length = 0;
        }
      }

      // Melee / body collision with squad
      if (Math.abs(e.z - this.playerZ) < 1.6 && Math.abs(e.x - this.playerX) < e.radius + squadRadius) {
        this.damageSquad(Math.max(1, Math.ceil(e.damage)));
        this.killEnemy(e);
      }
    }
  }

  private spawnBoss(tier: number): void {
    const biomeBoss = BIOMES[this.biome].bossKind;
    const allBosses: BossKind[] = [
      'giant_cyclops',
      'skeleton_warrior',
      'armored_giant',
      'mechanical_war_machine',
      'giant_mutant'
    ];
    const kind = this.mode === 'campaign' ? biomeBoss : allBosses[(tier - 1) % allBosses.length];
    const names: Record<BossKind, string> = {
      giant_cyclops: 'GIANT CYCLOPS',
      skeleton_warrior: 'DREAD SKELETON WARRIOR',
      armored_giant: 'ARMORED SIEGE TITAN',
      mechanical_war_machine: 'MECH WAR MACHINE',
      giant_mutant: 'APEX GIANT MUTANT'
    };

    const diff = DIFFICULTY_PROFILES[this.difficulty];
    const maxHp = Math.round((1350 + (tier - 1) * 750) * diff.bossHpMult);

    this.boss = {
      active: true,
      kind,
      name: names[kind],
      x: 0,
      z: this.playerZ + 44,
      hp: maxHp,
      maxHp,
      phase: 1,
      maxPhases: 3,
      state: 'intro',
      stateTimer: 1.6,
      pattern: 'spread_barrage',
      warningTimer: 0,
      warningTargetX: 0,
      hitFlash: 0,
      animTime: 0,
      weakPoints: [
        { offsetX: 0, offsetY: -0.25, radius: 0.24, active: true, multiplier: 1.75 },
        { offsetX: -0.24, offsetY: 0.05, radius: 0.18, active: true, multiplier: 1.5 }
      ],
      rewardCoins: Math.round((180 + tier * 70) * diff.rewardMult)
    };

    this.audio.playBossIntro();
    this.spawnFloatingText(0, 1.8, this.boss.z - 6, `WARNING: ${this.boss.name}`, '#ff5252', 1.45);
    this.emitHud();
  }

  private updateBoss(dt: number): void {
    const b = this.boss;
    if (!b.active) return;

    b.animTime += dt;
    if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt);

    if (b.state === 'defeated') {
      b.stateTimer -= dt;
      if (Math.random() < 0.35) {
        this.spawnExplosion(b.x + (Math.random() - 0.5) * 0.7, b.z, 1.0, '#ff9800');
      }
      if (b.stateTimer <= 0) {
        b.active = false;
        if (this.mode === 'campaign') {
          this.finishRun(true);
        } else {
          this.spawnFloatingText(0, 1.5, this.playerZ + 12, 'BOSS DEFEATED! MARCH ON!', '#66bb6a', 1.4);
        }
      }
      return;
    }

    const diff = DIFFICULTY_PROFILES[this.difficulty];
    // Phase scaling
    const hpRatio = b.hp / b.maxHp;
    const newPhase: 1 | 2 | 3 = hpRatio <= 0.33 ? 3 : hpRatio <= 0.66 ? 2 : 1;
    if (newPhase !== b.phase) {
      b.phase = newPhase;
      this.spawnFloatingText(b.x, 1.8, b.z - 4, `PHASE ${b.phase}!`, '#ffab00', 1.35);
      this.screenShake = 0.4;
    }

    // Horizontal patrol
    const patrolSpeed = (0.55 + b.phase * 0.25) * diff.bossSpeedMult;
    b.x = Math.sin(b.animTime * patrolSpeed) * 0.54;

    b.stateTimer -= dt;
    if (b.state === 'intro') {
      if (b.stateTimer <= 0) {
        b.state = 'fighting';
        b.stateTimer = 1.6;
      }
      return;
    }

    if (b.state === 'fighting') {
      if (b.stateTimer <= 0) {
        const patterns: BossAttackPattern[] = [
          'spread_barrage',
          'laser_sweep',
          'shockwave_slam',
          'minion_summon',
          'missile_rain'
        ];
        b.pattern = patterns[Math.floor(Math.random() * patterns.length)];
        b.warningTargetX = this.playerX;
        b.state = 'warning';
        b.stateTimer = Math.max(0.75, 1.35 - b.phase * 0.15);
      }
      return;
    }

    if (b.state === 'warning') {
      if (b.stateTimer <= 0) {
        this.executeBossAttack(b);
        b.state = 'fighting';
        b.stateTimer = Math.max(1.1, 2.2 - b.phase * 0.28) / diff.bossSpeedMult;
      }
    }
  }

  private executeBossAttack(b: BossEntity): void {
    const diff = DIFFICULTY_PROFILES[this.difficulty];
    const dmg = Math.max(1, Math.round((2 + b.phase) * diff.enemyDamageMult));

    switch (b.pattern) {
      case 'spread_barrage': {
        const count = 3 + b.phase;
        for (let i = 0; i < count; i++) {
          const offset = (i - (count - 1) * 0.5) * 0.22;
          this.spawnBossBullet(b.x, b.z - 2, offset * 1.4, -36, dmg, '#ff5252', 0.22);
        }
        break;
      }
      case 'laser_sweep': {
        for (let i = 0; i < 4; i++) {
          this.spawnBossBullet(b.warningTargetX + (Math.random() - 0.5) * 0.14, b.z - 2 - i * 2.5, 0, -48, dmg, '#00e5ff', 0.24);
        }
        break;
      }
      case 'shockwave_slam': {
        this.screenShake = 0.55;
        this.spawnExplosion(b.x, b.z - 3, 1.3, '#ff7043');
        if (Math.abs(this.playerX - b.warningTargetX) < 0.38) {
          this.damageSquad(dmg + 1);
        }
        break;
      }
      case 'minion_summon': {
        for (let i = -1; i <= 1; i += 2) {
          const e = this.enemyPool.acquire();
          e.id = Math.floor(Math.random() * 1000000);
          e.kind = b.phase >= 2 ? 'armored' : 'infantry';
          e.x = Math.max(-0.75, Math.min(0.75, b.x + i * 0.35));
          e.z = b.z - 6;
          e.vx = 0;
          e.vz = -7.5;
          e.hp = 35 * diff.enemyHpMult;
          e.maxHp = e.hp;
          e.radius = 0.09;
          e.damage = 1;
          e.fireInterval = 1.8;
          e.fireCooldown = 1.0;
          e.shootRange = 45;
          e.coinDrop = 6;
          e.scoreValue = 30;
          e.hitFlash = 0;
          e.animTime = 0;
          e.state = 'advance';
          e.deathTimer = 0;
          e.shieldHp = 0;
        }
        break;
      }
      case 'missile_rain': {
        for (let i = 0; i < 4 + b.phase; i++) {
          const tx = (Math.random() - 0.5) * 1.4;
          this.spawnBossBullet(tx, b.z - 2, 0, -34, dmg, '#ff9800', 0.26);
        }
        break;
      }
    }
  }

  private spawnBossBullet(
    x: number,
    z: number,
    vx: number,
    vz: number,
    damage: number,
    color: string,
    radius: number
  ): void {
    const bullet = this.bulletPool.acquire();
    bullet.fromPlayer = false;
    bullet.x = x;
    bullet.y = 0.65;
    bullet.z = z;
    bullet.vx = vx;
    bullet.vy = 0;
    bullet.vz = vz;
    bullet.damage = damage;
    bullet.pierceLeft = 1;
    bullet.splashRadius = 0;
    bullet.color = color;
    bullet.radius = radius;
    bullet.maxLife = 2.8;
    bullet.life = 2.8;
    bullet.weaponEffect = 'none';
    bullet.hitIds.length = 0;
  }

  private updateBullets(dt: number): void {
    const squadRadius = Math.min(0.45, 0.16 + Math.sqrt(this.soldierCount) * 0.032);

    for (const b of this.bulletPool.items) {
      if (!b.active) continue;

      b.life -= dt;
      if (b.life <= 0) {
        if (b.splashRadius > 0 && b.fromPlayer) {
          this.triggerAreaExplosion(b.x, b.z, b.splashRadius, b.damage * 0.8);
        }
        b.active = false;
        continue;
      }

      b.x += b.vx * dt;
      b.z += b.vz * dt;
      if (b.weaponEffect === 'arcing_grenade') {
        b.vy -= 9.5 * dt;
        b.y = Math.max(0.1, b.y + b.vy * dt);
      }

      if (b.fromPlayer) {
        // 1. Hit Enemies
        for (const e of this.enemyPool.items) {
          if (!e.active || e.state === 'dying') continue;
          if (b.hitIds.includes(e.id)) continue;
          if (Math.abs(b.z - e.z) < 2.2 && Math.abs(b.x - e.x) < e.radius + b.radius * 0.45) {
            b.hitIds.push(e.id);
            this.damageEnemy(e, b.damage, false);
            if (b.splashRadius > 0) {
              this.triggerAreaExplosion(b.x, b.z, b.splashRadius, b.damage * 0.75);
              b.active = false;
              break;
            }
            b.pierceLeft--;
            if (b.pierceLeft <= 0) {
              b.active = false;
              break;
            }
          }
        }
        if (!b.active) continue;

        // 2. Hit Boss
        if (this.boss.active && this.boss.state !== 'defeated') {
          if (Math.abs(b.z - this.boss.z) < 4.5 && Math.abs(b.x - this.boss.x) < 0.48) {
            // Check weak point alignment
            let weakHit = false;
            for (const wp of this.boss.weakPoints) {
              if (wp.active && Math.abs(b.x - (this.boss.x + wp.offsetX * 0.6)) < wp.radius * 0.45) {
                weakHit = true;
                this.damageBoss(b.damage * wp.multiplier, b.x, true);
                break;
              }
            }
            if (!weakHit) {
              this.damageBoss(b.damage, b.x, false);
            }
            if (b.splashRadius > 0) {
              this.spawnExplosion(b.x, b.z, 0.85, '#ff5722');
            }
            b.active = false;
            continue;
          }
        }

        // 3. Hit Destructible Obstacles
        for (const o of this.obstaclePool.items) {
          if (!o.active || !o.destructible) continue;
          if (b.hitIds.includes(o.id)) continue;
          if (Math.abs(b.z - o.z) < o.depth * 0.6 && Math.abs(b.x - o.x) < o.width * 0.55) {
            b.hitIds.push(o.id);
            this.damageObstacle(o, b.damage);
            if (b.splashRadius > 0) {
              this.triggerAreaExplosion(b.x, b.z, b.splashRadius, b.damage * 0.75);
              b.active = false;
              break;
            }
            b.pierceLeft--;
            if (b.pierceLeft <= 0) {
              b.active = false;
              break;
            }
          }
        }
        if (!b.active) continue;

        // 4. Shoot Gates to boost their numerical value!
        for (const g of this.gatePool.items) {
          if (!g.active || g.triggered) continue;
          if (Math.abs(b.z - g.z) < 1.8 && Math.abs(b.x - g.x) < g.width * 0.48) {
            this.shootGate(g);
            b.active = false;
            break;
          }
        }
      } else {
        // Enemy projectile hitting player squad
        if (Math.abs(b.z - this.playerZ) < 1.8 && Math.abs(b.x - this.playerX) < squadRadius) {
          this.damageSquad(b.damage);
          this.spawnParticles(b.x, 0.5, b.z, 4, '#ff5252', 'spark');
          b.active = false;
        }
      }
    }
  }

  private shootGate(g: GateEntity): void {
    g.hitFlash = 0.08;
    g.hitsTaken++;
    if (g.kind === 'sub') {
      g.value -= 1;
      if (g.value <= 0) {
        g.kind = 'add';
        g.value = 1;
        g.label = '+1';
      } else {
        g.label = `-${g.value}`;
      }
    } else if (g.kind === 'add') {
      if (g.hitsTaken % 2 === 0) {
        g.value += 1;
        g.label = `+${g.value}`;
      }
    } else if (g.kind === 'mul' && g.hitsTaken % 14 === 0 && g.value < 5) {
      g.value += 1;
      g.label = `x${g.value}`;
    }
  }

  private damageEnemy(e: EnemyEntity, amount: number, fromSpecial: boolean): void {
    e.hitFlash = 0.09;
    let remaining = amount;
    if (e.shieldHp > 0) {
      const absorbed = Math.min(e.shieldHp, remaining);
      e.shieldHp -= absorbed;
      remaining -= absorbed;
    }
    e.hp -= remaining;
    if (Math.random() < 0.35 || fromSpecial) {
      this.spawnFloatingText(e.x, 1.0, e.z, `${Math.round(amount)}`, '#fff59d', 0.88);
    }
    if (e.hp <= 0) {
      this.killEnemy(e);
    }
  }

  private killEnemy(e: EnemyEntity): void {
    if (e.state === 'dying') return;
    e.state = 'dying';
    e.deathTimer = 0.25;
    this.enemiesDefeated++;
    this.score += e.scoreValue;
    this.specialCharge = Math.min(1, this.specialCharge + 0.035);
    this.audio.playEnemyDeath();
    this.spawnParticles(e.x, 0.5, e.z, this.save.settings.quality === 'low' ? 3 : 7, '#ff5252', 'blood');
    this.spawnCoinBurst(e.x, e.z, e.coinDrop);
  }

  private damageObstacle(o: ObstacleEntity, amount: number): void {
    o.hitFlash = 0.08;
    o.hp -= amount;
    if (o.hp <= 0) {
      o.active = false;
      this.score += 30;
      if (o.explosiveRadius > 0) {
        this.triggerAreaExplosion(o.x, o.z, o.explosiveRadius, 110);
      } else {
        this.spawnExplosion(o.x, o.z, 0.75, '#ffb74d');
      }
      if (o.rewardCoins > 0) {
        this.spawnCoinBurst(o.x, o.z, o.rewardCoins);
      }
      if (o.rewardWeapon) {
        this.handleWeaponCrateOpened(o.rewardWeapon, o.x, o.z);
      }
    }
  }

  private handleWeaponCrateOpened(weaponId: WeaponId, x: number, z: number): void {
    const def = WEAPONS[weaponId];
    const unlockedNew = this.save.unlockWeapon(weaponId);
    if (unlockedNew) {
      void this.save.saveProgression();
    }

    this.audio.playWeaponUnlock();

    if (this.save.settings.weaponLocked) {
      this.coinsEarned += 45;
      this.spawnFloatingText(x, 1.4, z, `${def.name} UNLOCKED (+45c)`, '#ffe082', 1.15);
      this.unlockBanner = { weaponName: `${def.name} (Locked Equipped)`, timer: 2.8 };
    } else {
      this.activeWeapon = weaponId;
      this.ammoInMag = def.magSize;
      this.reloadTimer = 0;
      this.spawnFloatingText(x, 1.5, z, `EQUIPPED: ${def.name.toUpperCase()}!`, '#00e676', 1.25);
      this.unlockBanner = { weaponName: def.name, timer: 3.0 };
    }
    this.emitHud();
  }

  private damageBoss(amount: number, hitX: number, crit: boolean): void {
    const b = this.boss;
    if (!b.active || b.state === 'defeated') return;
    b.hitFlash = 0.08;
    b.hp -= amount;
    if (Math.random() < 0.45 || crit) {
      this.spawnFloatingText(
        hitX,
        1.4,
        b.z - 1,
        crit ? `CRIT ${Math.round(amount)}!` : `${Math.round(amount)}`,
        crit ? '#ffeb3b' : '#ffffff',
        crit ? 1.2 : 0.95
      );
    }
    if (b.hp <= 0) {
      b.hp = 0;
      b.state = 'defeated';
      b.stateTimer = 1.6;
      this.bossDefeated = true;
      this.score += 1200;
      this.coinsEarned += b.rewardCoins;
      this.audio.playExplosion(1.4);
      this.spawnExplosion(b.x, b.z, 1.8, '#ffab00');
      this.spawnFloatingText(b.x, 1.8, b.z, `+${b.rewardCoins} COINS!`, '#ffd54f', 1.4);
      this.emitHud();
    }
  }

  private triggerAreaExplosion(x: number, z: number, radius: number, damage: number): void {
    this.audio.playExplosion(1.0);
    this.screenShake = Math.max(this.screenShake, 0.35);
    this.spawnExplosion(x, z, 1.15, '#ff5722');

    for (const e of this.enemyPool.items) {
      if (!e.active || e.state === 'dying') continue;
      if (Math.abs(e.x - x) < radius && Math.abs(e.z - z) < radius * 14) {
        this.damageEnemy(e, damage, true);
      }
    }
    for (const o of this.obstaclePool.items) {
      if (!o.active || !o.destructible) continue;
      if (Math.abs(o.x - x) < radius && Math.abs(o.z - z) < radius * 14) {
        this.damageObstacle(o, damage);
      }
    }
  }

  private damageSquad(soldierDamage: number): void {
    if (this.mode === 'practice') {
      // Practice has no harsh losses; keep at least 3 soldiers
      this.soldierCount = Math.max(3, this.soldierCount - Math.min(1, soldierDamage));
      this.formation.syncCount(this.soldierCount);
      return;
    }

    if (this.buffs.shieldCharges > 0) {
      this.buffs.shieldCharges--;
      this.spawnFloatingText(this.playerX, 1.2, this.playerZ + 1, 'SHIELDED!', '#4fc3f7', 1.0);
      return;
    }

    const hpPerSoldier = 1 + this.save.progression.upgrades.soldierHp * 0.2;
    this.soldierPoolHp += soldierDamage;
    const losses = Math.floor(this.soldierPoolHp / hpPerSoldier);
    if (losses > 0) {
      this.soldierPoolHp -= losses * hpPerSoldier;
      this.soldierCount = Math.max(0, this.soldierCount - losses);
      this.formation.triggerHitPulse(losses);
      this.formation.syncCount(this.soldierCount);
      this.screenShake = Math.max(this.screenShake, 0.25);
      this.spawnFloatingText(this.playerX, 1.1, this.playerZ + 1, `-${losses}`, '#ff5252', 1.05);
    }
  }

  private spawnCoinLine(x: number, zStart: number, count: number, stepZ: number, value: number): void {
    for (let i = 0; i < count; i++) {
      const c = this.coinPool.acquire();
      c.x = x;
      c.y = 0.25;
      c.z = zStart + i * stepZ;
      c.vx = 0;
      c.vy = 0;
      c.vz = 0;
      c.value = value;
      c.life = 20;
    }
  }

  private spawnCoinBurst(x: number, z: number, totalValue: number): void {
    const pieces = Math.min(4, Math.max(1, Math.round(totalValue / 6)));
    const eachVal = Math.max(1, Math.round(totalValue / pieces));
    for (let i = 0; i < pieces; i++) {
      const c = this.coinPool.acquire();
      c.x = x + (Math.random() - 0.5) * 0.22;
      c.y = 0.4;
      c.z = z + (Math.random() - 0.5) * 2.0;
      c.vx = (Math.random() - 0.5) * 0.35;
      c.vy = 2.4 + Math.random() * 1.4;
      c.vz = -4;
      c.value = eachVal;
      c.life = 14;
    }
  }

  private updateCoins(dt: number): void {
    const coinUpgradeMult = 1 + this.save.progression.upgrades.coinMultiplier * 0.15;
    const buffMult = this.buffs.coinMultTimer > 0 ? 2 : 1;
    const diffMult = DIFFICULTY_PROFILES[this.difficulty].rewardMult;

    for (const c of this.coinPool.items) {
      if (!c.active) continue;
      c.life -= dt;
      if (c.life <= 0 || c.z < this.playerZ - 12) {
        c.active = false;
        continue;
      }
      if (c.y > 0.25 || c.vy > 0) {
        c.vy -= 9.8 * dt;
        c.y = Math.max(0.25, c.y + c.vy * dt);
        c.x += c.vx * dt;
        c.z += c.vz * dt;
      }
      // Magnet pull when close to squad
      const dz = c.z - this.playerZ;
      const dx = this.playerX - c.x;
      if (dz > -3 && dz < 14 && Math.abs(dx) < 0.72) {
        c.x += dx * dt * 8;
        c.z -= dt * 16;
      }
      if (Math.abs(c.z - this.playerZ) < 2.2 && Math.abs(c.x - this.playerX) < 0.42) {
        const gained = Math.max(1, Math.round(c.value * coinUpgradeMult * buffMult * diffMult));
        this.coinsEarned += gained;
        this.score += gained * 3;
        this.audio.playCoin();
        c.active = false;
      }
    }
  }

  private spawnExplosion(x: number, z: number, scale: number, color: string): void {
    const q = this.save.settings.quality;
    const count = q === 'low' ? 4 : q === 'medium' ? 9 : 15;
    this.spawnParticles(x, 0.5, z, count, color, 'flame');

    const ring = this.particlePool.acquire();
    ring.x = x;
    ring.y = 0.2;
    ring.z = z;
    ring.vx = 0;
    ring.vy = 0;
    ring.vz = 0;
    ring.size = 26 * scale;
    ring.color = color;
    ring.alpha = 0.9;
    ring.maxLife = 0.36;
    ring.life = 0.36;
    ring.kind = 'ring';
  }

  private spawnParticles(
    x: number,
    y: number,
    z: number,
    count: number,
    color: string,
    kind: ParticleEntity['kind']
  ): void {
    for (let i = 0; i < count; i++) {
      const p = this.particlePool.acquire();
      p.x = x;
      p.y = y;
      p.z = z;
      p.vx = (Math.random() - 0.5) * 1.4;
      p.vy = 1.5 + Math.random() * 3.5;
      p.vz = (Math.random() - 0.5) * 10;
      p.size = 5 + Math.random() * 6;
      p.color = color;
      p.alpha = 1;
      p.maxLife = 0.32 + Math.random() * 0.28;
      p.life = p.maxLife;
      p.kind = kind;
    }
  }

  private updateParticles(dt: number): void {
    for (const p of this.particlePool.items) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      if (p.kind !== 'ring') {
        p.vy -= 9 * dt;
        p.x += p.vx * dt;
        p.y = Math.max(0, p.y + p.vy * dt);
        p.z += p.vz * dt;
      }
    }
  }

  private spawnFloatingText(
    x: number,
    y: number,
    z: number,
    text: string,
    color: string,
    scale = 1
  ): void {
    const ft = this.textPool.acquire();
    ft.x = x;
    ft.y = y;
    ft.z = z;
    ft.vy = 1.4;
    ft.text = text;
    ft.color = color;
    ft.scale = scale;
    ft.maxLife = 0.85;
    ft.life = 0.85;
  }

  private updateFloatingTexts(dt: number): void {
    for (const ft of this.textPool.items) {
      if (!ft.active) continue;
      ft.life -= dt;
      if (ft.life <= 0) {
        ft.active = false;
        continue;
      }
      ft.y += ft.vy * dt;
    }
  }

  private finishRun(victory: boolean): void {
    this.phase = victory ? 'victory' : 'gameover';
    this.input.setGameplayActive(false);
    this.audio.stopMusic();
    if (victory) this.audio.playVictory();
    else this.audio.playDefeat();

    const xpEarned = this.mode === 'practice' ? 0 : Math.round(this.playerZ * 0.25 + this.enemiesDefeated * 4 + (victory ? 120 : 0));
    const summary: RunSummary = {
      victory,
      mode: this.mode,
      level: this.level,
      difficulty: this.difficulty,
      seed: this.rng.seedString,
      soldiersRemaining: this.soldierCount,
      enemiesDefeated: this.enemiesDefeated,
      distance: Math.round(this.playerZ),
      coinsEarned: this.mode === 'practice' ? 0 : this.coinsEarned,
      xpEarned,
      score: Math.round(this.score),
      bossDefeated: this.bossDefeated,
      newAchievements: []
    };

    summary.newAchievements = this.save.recordRun(summary, this.peakSoldiers);
    if (summary.newAchievements.length > 0) {
      this.achievementBanner = { title: summary.newAchievements[0].title, timer: 3.5 };
    }
    this.emitHud();
    this.callbacks.onPhaseChange(this.phase, summary);
  }

  private emitHud(): void {
    const weapon = WEAPONS[this.activeWeapon];
    const progress =
      this.mode === 'campaign'
        ? Math.min(1, Math.max(0, this.playerZ / this.levelLength))
        : (this.playerZ % 480) / 480;

    this.callbacks.onHudUpdate({
      phase: this.phase,
      mode: this.mode,
      difficulty: this.difficulty,
      biome: this.biome,
      level: this.level,
      seed: this.rng.seedString,
      soldierCount: this.soldierCount,
      maxVisualSoldiers: this.save.settings.maxSoldiers,
      weaponId: this.activeWeapon,
      weaponName: weapon.name,
      weaponLocked: this.save.settings.weaponLocked,
      reloadProgress: this.reloadTimer > 0 ? this.reloadTimer / weapon.reloadTime : 0,
      coinsEarned: this.coinsEarned,
      totalCoins: this.save.progression.coins,
      score: Math.round(this.score),
      distance: Math.round(this.playerZ),
      levelLength: this.levelLength,
      progress,
      enemiesDefeated: this.enemiesDefeated,
      specialCharge: this.specialCharge,
      specialReady: this.specialCharge >= 1,
      buffs: { ...this.buffs },
      boss: this.boss.active
        ? {
            active: true,
            name: this.boss.name,
            hp: Math.ceil(this.boss.hp),
            maxHp: this.boss.maxHp,
            phase: this.boss.phase,
            maxPhases: this.boss.maxPhases,
            warning: this.boss.state === 'warning'
          }
        : null,
      unlockBanner: this.unlockBanner ? { ...this.unlockBanner } : null,
      achievementBanner: this.achievementBanner ? { ...this.achievementBanner } : null
    });
  }

  private renderFrame(): void {
    const debug: DebugStats | null = this.save.settings.showDebug
      ? {
          fps: this.fps,
          frameTimeMs: this.frameTimeMs,
          activeSoldiers: this.formation.visuals.length,
          activeBullets: this.bulletPool.countActive(),
          activeEnemies: this.enemyPool.countActive(),
          activeParticles: this.particlePool.countActive(),
          activeObstacles: this.obstaclePool.countActive(),
          drawCallsEstimate: this.renderer.getDrawCallsEstimate(),
          quality: this.save.settings.quality
        }
      : null;

    this.renderer.render(
      {
        time: this.elapsedTime,
        cameraZ: this.playerZ,
        playerX: this.playerX,
        biome: this.biome,
        quality: this.save.settings.quality,
        skin: this.save.settings.selectedSkin,
        soldierSpriteType: WEAPONS[this.activeWeapon].soldierType,
        soldiers: this.formation.visuals,
        gates: this.gatePool.items,
        obstacles: this.obstaclePool.items,
        enemies: this.enemyPool.items,
        boss: this.boss,
        bullets: this.bulletPool.items,
        coins: this.coinPool.items,
        particles: this.particlePool.items,
        floatingTexts: this.textPool.items,
        shieldActive: this.buffs.shieldCharges > 0,
        screenShake: this.screenShake,
        specialFlash: this.specialFlash
      },
      debug
    );
  }
}
