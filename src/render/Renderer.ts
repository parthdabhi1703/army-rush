import {
  BiomeId,
  BossEntity,
  BulletEntity,
  CoinEntity,
  DebugStats,
  EnemyEntity,
  FloatingText,
  GateEntity,
  ObstacleEntity,
  ParticleEntity,
  QualityLevel,
  SoldierSkinId,
  SoldierSpriteType,
  SoldierVisual
} from '../types/game';
import { BIOMES, BiomeDef } from '../procedural/Biomes';
import { PerspectiveCamera, ProjectedPoint } from './Perspective';
import { SpriteAtlas } from './SpriteAtlas';
import { drawBoss } from './BossRenderer';

export interface RenderSceneInput {
  time: number;
  cameraZ: number;
  playerX: number;
  biome: BiomeId;
  quality: QualityLevel;
  skin: SoldierSkinId;
  soldierSpriteType: SoldierSpriteType;
  soldiers: SoldierVisual[];
  gates: GateEntity[];
  obstacles: ObstacleEntity[];
  enemies: EnemyEntity[];
  boss: BossEntity;
  bullets: BulletEntity[];
  coins: CoinEntity[];
  particles: ParticleEntity[];
  floatingTexts: FloatingText[];
  shieldActive: boolean;
  screenShake: number;
  specialFlash: number;
}

interface DepthItem {
  kind: 'obstacle' | 'enemy' | 'soldier' | 'coin' | 'boss' | 'gate';
  z: number;
  idx: number;
  sx: number;
  sy: number;
  scale: number;
}

/**
 * High-performance HTML5 Canvas 2D perspective battlefield renderer.
 * Uses offscreen sprite atlases, depth-sorted draw lists, and adaptive DPI/quality scaling.
 */
export class Renderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  public readonly camera = new PerspectiveCamera();
  public readonly atlas = new SpriteAtlas();

  private dpr = 1;
  private cssWidth = 800;
  private cssHeight = 600;
  private projTmp: ProjectedPoint = { sx: 0, sy: 0, scale: 1, visible: false };
  private depthQueue: DepthItem[] = [];
  private lastDrawCount = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) {
      throw new Error('Could not initialize 2D Canvas context');
    }
    this.ctx = context;
  }

  public resize(quality: QualityLevel): void {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    this.cssWidth = Math.max(300, Math.floor(rect ? rect.width : window.innerWidth));
    this.cssHeight = Math.max(300, Math.floor(rect ? rect.height : window.innerHeight));

    const maxDpr = quality === 'low' ? 1.0 : quality === 'medium' ? 1.5 : 2.0;
    this.dpr = Math.min(window.devicePixelRatio || 1, maxDpr);

    this.canvas.width = Math.floor(this.cssWidth * this.dpr);
    this.canvas.height = Math.floor(this.cssHeight * this.dpr);
    this.canvas.style.width = `${this.cssWidth}px`;
    this.canvas.style.height = `${this.cssHeight}px`;

    this.camera.resize(this.cssWidth, this.cssHeight);
  }

  public getDrawCallsEstimate(): number {
    return this.lastDrawCount;
  }

  public render(scene: RenderSceneInput, debug?: DebugStats | null): void {
    const ctx = this.ctx;
    const w = this.cssWidth;
    const h = this.cssHeight;
    const biome = BIOMES[scene.biome];
    this.atlas.setSkin(scene.skin);
    let draws = 0;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Screen shake offset
    if (scene.screenShake > 0.01) {
      const mag = scene.screenShake * 10;
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    // 1. Sky & Horizon Backdrop
    this.drawSkyAndTerrain(ctx, w, h, biome, scene.cameraZ, scene.time, scene.quality);
    draws += 4;

    // 2. Perspective Road / Bridge Surface
    this.drawPerspectiveRoad(ctx, w, h, biome, scene.cameraZ, scene.quality);
    draws += 8;

    // 3. Boss Warning Telegraph on the road surface
    if (scene.boss.active && scene.boss.state === 'warning') {
      this.drawBossWarningLane(ctx, scene.boss, scene.cameraZ);
      draws += 2;
    }

    // 4. Collect visible depth-sorted world entities
    const q = this.depthQueue;
    q.length = 0;

    for (let i = 0; i < scene.gates.length; i++) {
      const g = scene.gates[i];
      if (!g.active) continue;
      const p = this.camera.project(g.x, g.z, scene.cameraZ, this.projTmp);
      if (p.visible) {
        q.push({ kind: 'gate', z: g.z, idx: i, sx: p.sx, sy: p.sy, scale: p.scale });
      }
    }

    for (let i = 0; i < scene.obstacles.length; i++) {
      const o = scene.obstacles[i];
      if (!o.active) continue;
      const p = this.camera.project(o.x, o.z, scene.cameraZ, this.projTmp);
      if (p.visible) {
        q.push({ kind: 'obstacle', z: o.z, idx: i, sx: p.sx, sy: p.sy, scale: p.scale });
      }
    }

    for (let i = 0; i < scene.enemies.length; i++) {
      const e = scene.enemies[i];
      if (!e.active) continue;
      const p = this.camera.project(e.x, e.z, scene.cameraZ, this.projTmp);
      if (p.visible) {
        q.push({ kind: 'enemy', z: e.z, idx: i, sx: p.sx, sy: p.sy, scale: p.scale });
      }
    }

    if (scene.boss.active) {
      const p = this.camera.project(scene.boss.x, scene.boss.z, scene.cameraZ, this.projTmp);
      if (p.visible) {
        q.push({ kind: 'boss', z: scene.boss.z, idx: 0, sx: p.sx, sy: p.sy, scale: p.scale });
      }
    }

    for (let i = 0; i < scene.coins.length; i++) {
      const c = scene.coins[i];
      if (!c.active) continue;
      const p = this.camera.project(c.x, c.z, scene.cameraZ, this.projTmp);
      if (p.visible) {
        q.push({ kind: 'coin', z: c.z, idx: i, sx: p.sx, sy: p.sy, scale: p.scale });
      }
    }

    for (let i = 0; i < scene.soldiers.length; i++) {
      const s = scene.soldiers[i];
      const worldX = scene.playerX + s.offsetX;
      const worldZ = scene.cameraZ + s.offsetZ;
      const p = this.camera.project(worldX, worldZ, scene.cameraZ, this.projTmp);
      if (p.visible) {
        q.push({ kind: 'soldier', z: worldZ, idx: i, sx: p.sx, sy: p.sy, scale: p.scale });
      }
    }

    // Painter's algorithm: far (larger z) to near (smaller z)
    q.sort((a, b) => b.z - a.z);

    // 5. Render sorted entities
    const lowDetail = scene.quality === 'low';
    for (let i = 0; i < q.length; i++) {
      const item = q[i];
      draws++;
      switch (item.kind) {
        case 'gate':
          this.drawGate(ctx, scene.gates[item.idx], item.sx, item.sy, item.scale);
          break;
        case 'obstacle':
          this.drawObstacle(ctx, scene.obstacles[item.idx], item.sx, item.sy, item.scale, scene.time);
          break;
        case 'enemy': {
          const e = scene.enemies[item.idx];
          const frame: 0 | 1 = lowDetail ? 0 : Math.floor(e.animTime * 6) % 2 === 0 ? 0 : 1;
          const sz = (e.kind === 'vehicle' ? 76 : 48) * item.scale;
          if (e.state === 'dying') {
            ctx.save();
            ctx.globalAlpha = Math.max(0, e.deathTimer * 2.5);
            this.atlas.drawEnemy(ctx, e.kind, frame, item.sx, item.sy, sz * 0.9);
            ctx.restore();
          } else {
            if (e.hitFlash > 0) {
              ctx.save();
              ctx.globalAlpha = 0.72;
              this.atlas.drawEnemy(ctx, e.kind, frame, item.sx, item.sy, sz);
              ctx.restore();
            } else {
              this.atlas.drawEnemy(ctx, e.kind, frame, item.sx, item.sy, sz);
            }
            if (e.hp < e.maxHp && item.scale > 0.3) {
              this.drawMiniHpBar(ctx, item.sx, item.sy - sz * 0.92, 26 * item.scale, e.hp / e.maxHp, '#ff5252');
            }
          }
          break;
        }
        case 'boss':
          drawBoss(ctx, scene.boss, item.sx, item.sy, item.scale);
          break;
        case 'coin': {
          const c = scene.coins[item.idx];
          const sz = Math.max(10, 24 * item.scale);
          const hop = Math.abs(Math.sin(scene.time * 6 + c.x * 3)) * 5 * item.scale;
          this.atlas.drawCoin(ctx, item.sx, item.sy - sz * 0.5 - hop - c.y * 18 * item.scale, sz);
          break;
        }
        case 'soldier': {
          const s = scene.soldiers[item.idx];
          let frame: 0 | 1 | 2 | 3 = 0;
          if (!s.alive) frame = 3;
          else if (s.hitAnim > 0) frame = 3;
          else if (s.shootAnim > 0) frame = 2;
          else if (!lowDetail) frame = Math.floor(scene.time * 10 + s.phaseOffset) % 2 === 0 ? 0 : 1;

          const sz = 44 * item.scale;
          if (!s.alive) {
            ctx.save();
            ctx.globalAlpha = Math.max(0, s.deadTimer * 2.2);
            this.atlas.drawSoldier(ctx, scene.soldierSpriteType, 3, item.sx, item.sy, sz * 0.85);
            ctx.restore();
          } else {
            const bob = lowDetail ? 0 : Math.sin(scene.time * 11 + s.phaseOffset) * 1.8 * item.scale;
            this.atlas.drawSoldier(ctx, scene.soldierSpriteType, frame, item.sx, item.sy + bob, sz);
          }
          break;
        }
      }
    }

    // Squad shield bubble indicator
    if (scene.shieldActive) {
      const p = this.camera.project(scene.playerX, scene.cameraZ + 1.5, scene.cameraZ, this.projTmp);
      if (p.visible) {
        ctx.strokeStyle = 'rgba(79, 195, 247, 0.85)';
        ctx.fillStyle = 'rgba(79, 195, 247, 0.14)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(p.sx, p.sy - 8, 72, 26, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        draws++;
      }
    }

    // 6. Bullets & Tracers
    for (let i = 0; i < scene.bullets.length; i++) {
      const b = scene.bullets[i];
      if (!b.active) continue;
      const p = this.camera.project(b.x, b.z, scene.cameraZ, this.projTmp);
      if (!p.visible) continue;
      const r = Math.max(2, b.radius * 18 * p.scale);
      const liftY = b.y * 22 * p.scale;

      if (b.weaponEffect === 'laser_beam') {
        ctx.strokeStyle = '#00e676';
        ctx.lineWidth = Math.max(2, 4 * p.scale);
        ctx.beginPath();
        ctx.moveTo(p.sx, p.sy - liftY);
        ctx.lineTo(p.sx, p.sy - liftY + 26 * p.scale);
        ctx.stroke();
      } else if (b.weaponEffect === 'explosive_rocket') {
        ctx.fillStyle = '#ff5722';
        ctx.beginPath();
        ctx.ellipse(p.sx, p.sy - liftY, r * 1.1, r * 2.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffeb3b';
        ctx.beginPath();
        ctx.arc(p.sx, p.sy - liftY + r * 1.8, r * 0.9, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.arc(p.sx, p.sy - liftY, r, 0, Math.PI * 2);
        ctx.fill();
      }
      draws++;
    }

    // 7. Particles (explosions, sparks, smoke, shockwave rings)
    for (let i = 0; i < scene.particles.length; i++) {
      const pt = scene.particles[i];
      if (!pt.active) continue;
      const p = this.camera.project(pt.x, pt.z, scene.cameraZ, this.projTmp);
      if (!p.visible) continue;
      const alpha = Math.max(0, (pt.life / pt.maxLife) * pt.alpha);
      const py = p.sy - pt.y * 24 * p.scale;
      const sz = Math.max(1.5, pt.size * p.scale);

      ctx.globalAlpha = alpha;
      if (pt.kind === 'ring') {
        const progress = 1 - pt.life / pt.maxLife;
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = Math.max(1.5, 4 * p.scale * (1 - progress));
        ctx.beginPath();
        ctx.ellipse(p.sx, py, sz * (0.4 + progress * 2.4), sz * (0.18 + progress * 1.0), 0, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(p.sx, py, sz, 0, Math.PI * 2);
        ctx.fill();
      }
      draws++;
    }
    ctx.globalAlpha = 1;

    // 8. Floating Damage Numbers & Gate Popups
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < scene.floatingTexts.length; i++) {
      const ft = scene.floatingTexts[i];
      if (!ft.active) continue;
      const p = this.camera.project(ft.x, ft.z, scene.cameraZ, this.projTmp);
      if (!p.visible) continue;
      const alpha = Math.min(1, (ft.life / ft.maxLife) * 1.4);
      const fy = p.sy - ft.y * 28 * p.scale;
      const fontSize = Math.round(Math.max(11, 16 * ft.scale * Math.min(1.15, p.scale + 0.35)));
      ctx.globalAlpha = alpha;
      ctx.font = `800 ${fontSize}px system-ui, sans-serif`;
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.lineWidth = 3;
      ctx.strokeText(ft.text, p.sx, fy);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, p.sx, fy);
      draws++;
    }
    ctx.globalAlpha = 1;

    // 9. Special Ability Airstrike Flash
    if (scene.specialFlash > 0) {
      ctx.fillStyle = `rgba(255, 193, 7, ${scene.specialFlash * 0.35})`;
      ctx.fillRect(0, 0, w, h);
    }

    // 10. Optional Debug Overlay
    if (debug) {
      this.drawDebugOverlay(ctx, debug);
    }

    this.lastDrawCount = draws;
    ctx.restore();
  }

  private drawSkyAndTerrain(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    biome: BiomeDef,
    cameraZ: number,
    time: number,
    quality: QualityLevel
  ): void {
    const hy = this.camera.horizonY;

    // Sky gradient
    const skyGrad = ctx.createLinearGradient(0, 0, 0, hy + 10);
    skyGrad.addColorStop(0, biome.skyTop);
    skyGrad.addColorStop(1, biome.skyBottom);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, hy + 4);

    // Side terrain ground
    ctx.fillStyle = biome.sideBg;
    ctx.fillRect(0, hy, w, h - hy);

    // Distant horizon silhouette strip (city/mountains/towers)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    const blockCount = 12;
    const bw = w / blockCount;
    for (let i = 0; i < blockCount; i++) {
      const bh = 10 + ((i * 37) % 24);
      ctx.fillRect(i * bw, hy - bh, bw + 1, bh);
    }

    if (quality === 'low') return;

    // Animated water ripples or lava bands along side terrain
    if (biome.waterEffect || biome.emberEffect) {
      const bandColor = biome.waterEffect ? 'rgba(129, 212, 250, 0.22)' : 'rgba(255, 87, 34, 0.25)';
      ctx.fillStyle = bandColor;
      const offset = (cameraZ * 6) % 40;
      for (let y = hy + 16; y < h; y += 36) {
        const shift = Math.sin(time * 2 + y * 0.05) * 12;
        ctx.fillRect(shift, y + (offset % 36), w * 0.22, 4);
        ctx.fillRect(w * 0.78 - shift, y + (offset % 36), w * 0.22, 4);
      }
    }

    // Scrolling roadside props (trees, rocks, girders, streetlights)
    const step = 22;
    const firstZ = Math.floor(cameraZ / step) * step;
    for (let z = firstZ; z < cameraZ + 145; z += step) {
      if (z < cameraZ - 8) continue;
      for (const side of [-1.42, 1.42]) {
        const p = this.camera.project(side, z, cameraZ, this.projTmp);
        if (!p.visible) continue;
        const propSize = 28 * p.scale;
        ctx.fillStyle = biome.sideAccent;
        if (biome.id === 'forest_road' || biome.id === 'snow_battlefield') {
          ctx.beginPath();
          ctx.moveTo(p.sx, p.sy - propSize * 1.4);
          ctx.lineTo(p.sx - propSize * 0.65, p.sy);
          ctx.lineTo(p.sx + propSize * 0.65, p.sy);
          ctx.closePath();
          ctx.fill();
        } else if (biome.id === 'ocean_bridge') {
          ctx.fillRect(p.sx - propSize * 0.14, p.sy - propSize * 1.2, propSize * 0.28, propSize * 1.2);
        } else {
          ctx.fillRect(p.sx - propSize * 0.4, p.sy - propSize, propSize * 0.8, propSize);
        }
      }
    }
  }

  private drawPerspectiveRoad(
    ctx: CanvasRenderingContext2D,
    _w: number,
    h: number,
    biome: BiomeDef,
    cameraZ: number,
    quality: QualityLevel
  ): void {
    const cam = this.camera;
    const topHalf = cam.roadHalfWidthAtZ(cam.maxViewZ);
    const botDz = cam.minViewZ;
    const botHalf = cam.roadHalfWidthAtZ(botDz);
    const topY = cam.horizonY;
    const botY = h + 10;
    // Extrapolate bottom width cleanly down to canvas bottom
    const tBot = (botY - cam.horizonY) / (cam.baseY - cam.horizonY);
    const edgeBottomHalf = Math.max(botHalf, cam.roadBottomHalfWidth * tBot);

    // Road asphalt trapezoid
    ctx.fillStyle = biome.roadColor;
    ctx.beginPath();
    ctx.moveTo(cam.centerX - topHalf, topY);
    ctx.lineTo(cam.centerX + topHalf, topY);
    ctx.lineTo(cam.centerX + edgeBottomHalf, botY);
    ctx.lineTo(cam.centerX - edgeBottomHalf, botY);
    ctx.closePath();
    ctx.fill();

    // Perspective alternating curb strips & lane dashes
    const stripeLen = 8;
    const startStripe = Math.floor((cameraZ + cam.minViewZ) / stripeLen) * stripeLen;
    const endStripe = cameraZ + cam.maxViewZ;
    const pA: ProjectedPoint = { sx: 0, sy: 0, scale: 1, visible: false };
    const pB: ProjectedPoint = { sx: 0, sy: 0, scale: 1, visible: false };

    for (let z = startStripe; z < endStripe; z += stripeLen) {
      const idx = Math.floor(z / stripeLen);
      const z0 = Math.max(cameraZ + cam.minViewZ, z);
      const z1 = Math.min(endStripe, z + stripeLen);
      if (z1 <= z0) continue;

      cam.project(-1, z0, cameraZ, pA);
      cam.project(-1, z1, cameraZ, pB);
      if (!pA.visible || !pB.visible) continue;

      const curbW0 = 12 * pA.scale;
      const curbW1 = 12 * pB.scale;
      ctx.fillStyle = idx % 2 === 0 ? biome.curbA : biome.curbB;

      // Left curb
      ctx.beginPath();
      ctx.moveTo(pA.sx - curbW0, pA.sy);
      ctx.lineTo(pA.sx, pA.sy);
      ctx.lineTo(pB.sx, pB.sy);
      ctx.lineTo(pB.sx - curbW1, pB.sy);
      ctx.closePath();
      ctx.fill();

      // Right curb
      const rx0 = cam.centerX + (cam.centerX - pA.sx);
      const rx1 = cam.centerX + (cam.centerX - pB.sx);
      ctx.beginPath();
      ctx.moveTo(rx0, pA.sy);
      ctx.lineTo(rx0 + curbW0, pA.sy);
      ctx.lineTo(rx1 + curbW1, pB.sy);
      ctx.lineTo(rx1, pB.sy);
      ctx.closePath();
      ctx.fill();

      // Center & 3-lane divider dashes
      if (idx % 2 === 0) {
        ctx.fillStyle = biome.roadStripe;
        const lanes = quality === 'low' ? [0] : [-0.33, 0.33];
        for (const lx of lanes) {
          const lx0 = cam.centerX + lx * cam.roadBottomHalfWidth * pA.scale;
          const lx1 = cam.centerX + lx * cam.roadBottomHalfWidth * pB.scale;
          const lw0 = 2.6 * pA.scale;
          const lw1 = 2.6 * pB.scale;
          ctx.beginPath();
          ctx.moveTo(lx0 - lw0, pA.sy);
          ctx.lineTo(lx0 + lw0, pA.sy);
          ctx.lineTo(lx1 + lw1, pB.sy);
          ctx.lineTo(lx1 - lw1, pB.sy);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
  }

  private drawBossWarningLane(ctx: CanvasRenderingContext2D, boss: BossEntity, cameraZ: number): void {
    const pTop = this.camera.project(boss.warningTargetX, boss.z, cameraZ, { sx: 0, sy: 0, scale: 1, visible: false });
    const pBot = this.camera.project(boss.warningTargetX, cameraZ + 2, cameraZ, { sx: 0, sy: 0, scale: 1, visible: false });
    if (!pTop.visible || !pBot.visible) return;
    const pulse = 0.25 + Math.abs(Math.sin(boss.animTime * 14)) * 0.35;
    ctx.fillStyle = `rgba(255, 23, 68, ${pulse})`;
    const wTop = 44 * pTop.scale;
    const wBot = 60 * pBot.scale;
    ctx.beginPath();
    ctx.moveTo(pTop.sx - wTop, pTop.sy);
    ctx.lineTo(pTop.sx + wTop, pTop.sy);
    ctx.lineTo(pBot.sx + wBot, pBot.sy);
    ctx.lineTo(pBot.sx - wBot, pBot.sy);
    ctx.closePath();
    ctx.fill();
  }

  private drawGate(
    ctx: CanvasRenderingContext2D,
    gate: GateEntity,
    sx: number,
    sy: number,
    scale: number
  ): void {
    const gw = gate.width * this.camera.roadBottomHalfWidth * scale;
    const gh = 84 * scale;

    let mainColor = '#2e7d32';
    let glowColor = 'rgba(76, 175, 80, 0.42)';
    let borderColor = '#a5d6a7';

    if (gate.kind === 'sub') {
      mainColor = '#c62828';
      glowColor = 'rgba(244, 67, 54, 0.42)';
      borderColor = '#ef9a9a';
    } else if (gate.kind === 'mul') {
      mainColor = '#1565c0';
      glowColor = 'rgba(33, 150, 243, 0.44)';
      borderColor = '#90caf9';
    } else if (gate.kind === 'bonus') {
      mainColor = '#ef6c00';
      glowColor = 'rgba(255, 152, 0, 0.46)';
      borderColor = '#ffe082';
    }

    if (gate.hitFlash > 0) {
      glowColor = 'rgba(255, 255, 255, 0.65)';
    }

    // Translucent gate energy field
    ctx.fillStyle = glowColor;
    ctx.fillRect(sx - gw * 0.5, sy - gh, gw, gh);

    // Side pillars & top header bar
    const pillarW = Math.max(4, 9 * scale);
    ctx.fillStyle = mainColor;
    ctx.fillRect(sx - gw * 0.5, sy - gh, pillarW, gh);
    ctx.fillRect(sx + gw * 0.5 - pillarW, sy - gh, pillarW, gh);
    ctx.fillRect(sx - gw * 0.5, sy - gh, gw, Math.max(5, 14 * scale));

    ctx.strokeStyle = borderColor;
    ctx.lineWidth = Math.max(1, 2 * scale);
    ctx.strokeRect(sx - gw * 0.5, sy - gh, gw, gh);

    // Gate Label
    const fontSize = Math.round(Math.max(11, 26 * scale));
    ctx.font = `900 ${fontSize}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = 'rgba(0,0,0,0.85)';
    ctx.lineWidth = Math.max(2, 4 * scale);
    ctx.strokeText(gate.label, sx, sy - gh * 0.46);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(gate.label, sx, sy - gh * 0.46);
  }

  private drawObstacle(
    ctx: CanvasRenderingContext2D,
    obs: ObstacleEntity,
    sx: number,
    sy: number,
    scale: number,
    time: number
  ): void {
    const ow = obs.width * this.camera.roadBottomHalfWidth * scale;
    const oh = 48 * scale;
    const flash = obs.hitFlash > 0;

    ctx.save();
    ctx.translate(sx, sy);

    switch (obs.kind) {
      case 'tire_stack':
        ctx.fillStyle = flash ? '#fff' : '#212121';
        for (let t = 0; t < 3; t++) {
          ctx.beginPath();
          ctx.ellipse(0, -oh * (0.2 + t * 0.28), ow * 0.45, oh * 0.18, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#616161';
          ctx.lineWidth = Math.max(1, 2 * scale);
          ctx.stroke();
        }
        break;
      case 'wooden_barricade':
        ctx.fillStyle = flash ? '#fff' : '#795548';
        ctx.fillRect(-ow * 0.5, -oh * 0.72, ow, oh * 0.72);
        ctx.fillStyle = '#4e342e';
        ctx.fillRect(-ow * 0.45, -oh * 0.48, ow * 0.9, oh * 0.14);
        break;
      case 'metal_barricade':
        ctx.fillStyle = flash ? '#fff' : '#607d8b';
        ctx.fillRect(-ow * 0.5, -oh * 0.8, ow, oh * 0.8);
        ctx.fillStyle = '#ffb300';
        ctx.fillRect(-ow * 0.45, -oh * 0.7, ow * 0.9, oh * 0.14);
        break;
      case 'crate':
      case 'numbered_container': {
        const isWeaponCrate = Boolean(obs.rewardWeapon);
        ctx.fillStyle = flash ? '#fff' : isWeaponCrate ? '#ef6c00' : '#a1887f';
        ctx.fillRect(-ow * 0.48, -oh * 0.95, ow * 0.96, oh * 0.95);
        ctx.strokeStyle = isWeaponCrate ? '#ffe082' : '#4e342e';
        ctx.lineWidth = Math.max(1.5, 3 * scale);
        ctx.strokeRect(-ow * 0.48, -oh * 0.95, ow * 0.96, oh * 0.95);
        if (isWeaponCrate && scale > 0.25) {
          ctx.fillStyle = '#ffffff';
          ctx.font = `900 ${Math.round(Math.max(10, 18 * scale))}px system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`${Math.ceil(obs.hp)}`, 0, -oh * 0.48);
        }
        break;
      }
      case 'sandbag_wall':
        ctx.fillStyle = flash ? '#fff' : '#bcaaa4';
        for (let r = 0; r < 2; r++) {
          for (let c = -1; c <= 1; c++) {
            ctx.beginPath();
            ctx.ellipse(c * ow * 0.3, -oh * (0.18 + r * 0.26), ow * 0.22, oh * 0.16, 0, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        break;
      case 'explosive_barrel':
        ctx.fillStyle = flash ? '#fff' : '#d32f2f';
        ctx.beginPath();
        ctx.roundRect(-ow * 0.38, -oh * 0.9, ow * 0.76, oh * 0.9, 4 * scale);
        ctx.fill();
        ctx.fillStyle = '#ffeb3b';
        ctx.fillRect(-ow * 0.36, -oh * 0.55, ow * 0.72, oh * 0.18);
        break;
      case 'enemy_bunker':
        ctx.fillStyle = flash ? '#fff' : '#455a64';
        ctx.beginPath();
        ctx.moveTo(-ow * 0.52, 0);
        ctx.lineTo(-ow * 0.38, -oh);
        ctx.lineTo(ow * 0.38, -oh);
        ctx.lineTo(ow * 0.52, 0);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#111';
        ctx.fillRect(-ow * 0.26, -oh * 0.62, ow * 0.52, oh * 0.2);
        break;
      case 'military_vehicle':
        ctx.fillStyle = flash ? '#fff' : '#33691e';
        ctx.beginPath();
        ctx.roundRect(-ow * 0.48, -oh * 0.95, ow * 0.96, oh * 0.95, 6 * scale);
        ctx.fill();
        ctx.fillStyle = '#1b2b12';
        ctx.fillRect(-ow * 0.36, -oh * 0.78, ow * 0.72, oh * 0.35);
        break;
      // Hazards
      case 'landmine':
        ctx.fillStyle = flash ? '#fff' : '#37474f';
        ctx.beginPath();
        ctx.ellipse(0, -4 * scale, ow * 0.42, oh * 0.18, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = Math.sin(time * 12) > 0 ? '#ff1744' : '#7f0000';
        ctx.beginPath();
        ctx.arc(0, -6 * scale, Math.max(2, 5 * scale), 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'spikes':
        ctx.fillStyle = '#cfd8dc';
        for (let i = -2; i <= 2; i++) {
          ctx.beginPath();
          ctx.moveTo(i * ow * 0.18 - ow * 0.08, 0);
          ctx.lineTo(i * ow * 0.18, -oh * 0.58);
          ctx.lineTo(i * ow * 0.18 + ow * 0.08, 0);
          ctx.closePath();
          ctx.fill();
        }
        break;
      case 'fire_zone':
        ctx.fillStyle = 'rgba(255, 87, 34, 0.55)';
        ctx.beginPath();
        ctx.ellipse(0, -4 * scale, ow * 0.52, oh * 0.35, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffeb3b';
        ctx.beginPath();
        ctx.ellipse(Math.sin(time * 15) * 4 * scale, -10 * scale, ow * 0.3, oh * 0.25, 0, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'laser_gate':
      case 'electric_barrier': {
        const beamCol = obs.kind === 'laser_gate' ? '#ff1744' : '#00e5ff';
        ctx.fillStyle = '#263238';
        ctx.fillRect(-ow * 0.5, -oh, 8 * scale, oh);
        ctx.fillRect(ow * 0.5 - 8 * scale, -oh, 8 * scale, oh);
        ctx.strokeStyle = flash ? '#fff' : beamCol;
        ctx.lineWidth = Math.max(2, 4 * scale);
        for (let b = 0.3; b <= 0.85; b += 0.25) {
          ctx.beginPath();
          ctx.moveTo(-ow * 0.45, -oh * b);
          ctx.lineTo(ow * 0.45, -oh * b);
          ctx.stroke();
        }
        break;
      }
      case 'falling_rock':
        ctx.fillStyle = flash ? '#fff' : '#6d4c41';
        ctx.beginPath();
        ctx.arc(0, -oh * 0.45, ow * 0.42, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'moving_barrier':
        ctx.fillStyle = '#ff9800';
        ctx.fillRect(-ow * 0.5, -oh * 0.78, ow, oh * 0.78);
        ctx.fillStyle = '#212121';
        ctx.fillRect(-ow * 0.4, -oh * 0.55, ow * 0.8, oh * 0.2);
        break;
      case 'rotating_obstacle':
        ctx.translate(0, -oh * 0.45);
        ctx.rotate(obs.angle);
        ctx.fillStyle = '#b71c1c';
        ctx.fillRect(-ow * 0.5, -6 * scale, ow, 12 * scale);
        ctx.fillStyle = '#cfd8dc';
        ctx.beginPath();
        ctx.arc(0, 0, 9 * scale, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'collapsing_bridge':
        ctx.fillStyle = obs.collapsed ? 'rgba(10,15,20,0.85)' : '#4e342e';
        ctx.fillRect(-ow * 0.5, -8 * scale, ow, 18 * scale);
        ctx.strokeStyle = '#ff7043';
        ctx.lineWidth = Math.max(1, 2 * scale);
        ctx.beginPath();
        ctx.moveTo(-ow * 0.3, -4 * scale);
        ctx.lineTo(0, 4 * scale);
        ctx.lineTo(ow * 0.3, -4 * scale);
        ctx.stroke();
        break;
    }

    // Health bar for destructible obstacles that took damage
    if (obs.destructible && obs.hp < obs.maxHp && !obs.rewardWeapon && scale > 0.26) {
      this.drawMiniHpBar(ctx, 0, -oh * 1.08, Math.max(20, ow * 0.7), obs.hp / obs.maxHp, '#ff9800');
    }

    ctx.restore();
  }

  private drawMiniHpBar(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    w: number,
    ratio: number,
    color: string
  ): void {
    const h = 4;
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(cx - w * 0.5, cy, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(cx - w * 0.5, cy, w * Math.max(0, Math.min(1, ratio)), h);
  }

  private drawDebugOverlay(ctx: CanvasRenderingContext2D, debug: DebugStats): void {
    ctx.save();
    ctx.fillStyle = 'rgba(8, 12, 10, 0.82)';
    ctx.strokeStyle = '#4caf50';
    ctx.lineWidth = 1;
    ctx.fillRect(10, 82, 196, 138);
    ctx.strokeRect(10, 82, 196, 138);
    ctx.fillStyle = '#a5d6a7';
    ctx.font = '600 11px monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const lines = [
      `FPS:       ${debug.fps.toFixed(0)}`,
      `FRAME:     ${debug.frameTimeMs.toFixed(1)} ms`,
      `QUALITY:   ${debug.quality.toUpperCase()}`,
      `SOLDIERS:  ${debug.activeSoldiers}`,
      `ENEMIES:   ${debug.activeEnemies}`,
      `BULLETS:   ${debug.activeBullets}`,
      `OBSTACLES: ${debug.activeObstacles}`,
      `PARTICLES: ${debug.activeParticles}`,
      `DRAWS:     ${debug.drawCallsEstimate}`
    ];
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], 18, 90 + i * 14);
    }
    ctx.restore();
  }
}
