import { EnemyKind, SoldierSkinId, SoldierSpriteType } from '../types/game';
import { SOLDIER_SKINS } from '../save/SaveSystem';

export type SoldierFrame = 0 | 1 | 2 | 3; // 0: runA, 1: runB, 2: shoot, 3: hit

const SOLDIER_TYPES: SoldierSpriteType[] = ['rifle', 'shotgun', 'mg', 'sniper', 'rocket'];
const ENEMY_TYPES: EnemyKind[] = [
  'infantry',
  'heavy',
  'sniper',
  'shield',
  'grenadier',
  'armored',
  'machine_gunner',
  'vehicle'
];

/**
 * Offscreen sprite atlas generator for batched 2D Canvas drawing.
 * Eliminates thousands of per-frame path/gradient allocations.
 */
export class SpriteAtlas {
  private soldierCanvas: HTMLCanvasElement;
  private enemyCanvas: HTMLCanvasElement;
  private coinCanvas: HTMLCanvasElement;
  public readonly cellSize = 64;
  public readonly enemyCellSize = 72;
  private currentSkin: SoldierSkinId = 'standard';

  constructor() {
    this.soldierCanvas = document.createElement('canvas');
    this.soldierCanvas.width = this.cellSize * 4;
    this.soldierCanvas.height = this.cellSize * SOLDIER_TYPES.length;

    this.enemyCanvas = document.createElement('canvas');
    this.enemyCanvas.width = this.enemyCellSize * 2;
    this.enemyCanvas.height = this.enemyCellSize * ENEMY_TYPES.length;

    this.coinCanvas = document.createElement('canvas');
    this.coinCanvas.width = 32;
    this.coinCanvas.height = 32;

    this.bakeSoldiers('standard');
    this.bakeEnemies();
    this.bakeCoin();
  }

  public setSkin(skin: SoldierSkinId): void {
    if (this.currentSkin === skin) return;
    this.currentSkin = skin;
    this.bakeSoldiers(skin);
  }

  public drawSoldier(
    ctx: CanvasRenderingContext2D,
    type: SoldierSpriteType,
    frame: SoldierFrame,
    sx: number,
    sy: number,
    drawSize: number
  ): void {
    const row = SOLDIER_TYPES.indexOf(type);
    const cs = this.cellSize;
    ctx.drawImage(
      this.soldierCanvas,
      frame * cs,
      row * cs,
      cs,
      cs,
      sx - drawSize * 0.5,
      sy - drawSize * 0.85,
      drawSize,
      drawSize
    );
  }

  public drawEnemy(
    ctx: CanvasRenderingContext2D,
    kind: EnemyKind,
    frame: 0 | 1,
    sx: number,
    sy: number,
    drawSize: number
  ): void {
    const row = ENEMY_TYPES.indexOf(kind);
    const cs = this.enemyCellSize;
    ctx.drawImage(
      this.enemyCanvas,
      frame * cs,
      row * cs,
      cs,
      cs,
      sx - drawSize * 0.5,
      sy - drawSize * 0.85,
      drawSize,
      drawSize
    );
  }

  public drawCoin(ctx: CanvasRenderingContext2D, sx: number, sy: number, size: number): void {
    ctx.drawImage(this.coinCanvas, sx - size * 0.5, sy - size * 0.5, size, size);
  }

  private bakeCoin(): void {
    const ctx = this.coinCanvas.getContext('2d')!;
    ctx.clearRect(0, 0, 32, 32);
    ctx.fillStyle = '#f57f17';
    ctx.beginPath();
    ctx.arc(16, 16, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd54f';
    ctx.beginPath();
    ctx.arc(16, 15, 10.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff8e1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(16, 15, 7.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#e65100';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('$', 16, 15.5);
  }

  private bakeSoldiers(skinId: SoldierSkinId): void {
    const skin = SOLDIER_SKINS.find((s) => s.id === skinId) || SOLDIER_SKINS[0];
    const ctx = this.soldierCanvas.getContext('2d')!;
    ctx.clearRect(0, 0, this.soldierCanvas.width, this.soldierCanvas.height);

    SOLDIER_TYPES.forEach((type, row) => {
      for (let frame = 0; frame < 4; frame++) {
        const ox = frame * this.cellSize + this.cellSize * 0.5;
        const oy = row * this.cellSize + this.cellSize * 0.54;
        ctx.save();
        ctx.translate(ox, oy);

        const isHit = frame === 3;
        const isShoot = frame === 2;
        const stride = frame === 0 ? 3.5 : frame === 1 ? -3.5 : 0;

        // Ground shadow
        ctx.fillStyle = 'rgba(0,0,0,0.34)';
        ctx.beginPath();
        ctx.ellipse(0, 18, 12, 5, 0, 0, Math.PI * 2);
        ctx.fill();

        // Boots / legs (animated run stride)
        ctx.fillStyle = '#1b1e1c';
        ctx.beginPath();
        ctx.roundRect(-8, 8 + stride * 0.5, 6, 10, 2);
        ctx.roundRect(2, 8 - stride * 0.5, 6, 10, 2);
        ctx.fill();

        // Backpack
        ctx.fillStyle = isHit ? '#ff5252' : '#263228';
        ctx.beginPath();
        ctx.roundRect(-10, -8, 20, 18, 5);
        ctx.fill();

        // Armored torso (rear/top-down perspective)
        ctx.fillStyle = isHit ? '#ff8a80' : skin.primary;
        ctx.beginPath();
        ctx.roundRect(-11, -10, 22, 20, 6);
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.4)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Tactical vest straps
        ctx.fillStyle = skin.accent;
        ctx.fillRect(-7, -8, 3, 14);
        ctx.fillRect(4, -8, 3, 14);

        // Arms & weapon pointing forward (upward)
        ctx.fillStyle = isHit ? '#ff8a80' : skin.primary;
        ctx.beginPath();
        ctx.roundRect(7, -14, 6, 12, 3);
        ctx.roundRect(-13, -12, 5, 11, 3);
        ctx.fill();

        this.drawSoldierWeapon(ctx, type, isShoot);

        // Helmet & tactical brim
        ctx.fillStyle = isHit ? '#ffcdd2' : skin.helmet;
        ctx.beginPath();
        ctx.arc(0, -14, 9.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = skin.accent;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, -14, 9.5, Math.PI * 1.05, Math.PI * 1.95);
        ctx.stroke();

        // Helmet goggle band
        ctx.fillStyle = '#1c2620';
        ctx.fillRect(-8, -16, 16, 3);

        ctx.restore();
      }
    });
  }

  private drawSoldierWeapon(ctx: CanvasRenderingContext2D, type: SoldierSpriteType, isShoot: boolean): void {
    ctx.save();
    if (type === 'rifle') {
      ctx.fillStyle = '#263238';
      ctx.fillRect(7, -26, 4, 18);
      ctx.fillStyle = '#546e7a';
      ctx.fillRect(8, -30, 2, 6);
    } else if (type === 'shotgun') {
      ctx.fillStyle = '#5d4037';
      ctx.fillRect(6, -23, 5, 15);
      ctx.fillStyle = '#37474f';
      ctx.fillRect(7, -27, 4, 9);
    } else if (type === 'mg') {
      ctx.fillStyle = '#212121';
      ctx.fillRect(6, -28, 6, 20);
      ctx.fillStyle = '#ffb300';
      ctx.fillRect(2, -16, 5, 6); // ammo box
    } else if (type === 'sniper') {
      ctx.fillStyle = '#1c313a';
      ctx.fillRect(7, -34, 3.5, 25);
      ctx.fillStyle = '#4fc3f7';
      ctx.fillRect(6, -24, 5, 4); // scope
    } else if (type === 'rocket') {
      ctx.fillStyle = '#33691e';
      ctx.beginPath();
      ctx.roundRect(5, -28, 8, 24, 2);
      ctx.fill();
      ctx.fillStyle = '#ff5722';
      ctx.fillRect(6, -31, 6, 4);
    }

    if (isShoot) {
      ctx.fillStyle = '#ffeb3b';
      ctx.beginPath();
      ctx.arc(9, -31, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ff9800';
      ctx.beginPath();
      ctx.arc(9, -31, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private bakeEnemies(): void {
    const ctx = this.enemyCanvas.getContext('2d')!;
    ctx.clearRect(0, 0, this.enemyCanvas.width, this.enemyCanvas.height);

    ENEMY_TYPES.forEach((kind, row) => {
      for (let frame = 0; frame < 2; frame++) {
        const ox = frame * this.enemyCellSize + this.enemyCellSize * 0.5;
        const oy = row * this.enemyCellSize + this.enemyCellSize * 0.52;
        ctx.save();
        ctx.translate(ox, oy);

        const stride = frame === 0 ? 3 : -3;

        if (kind === 'vehicle') {
          this.drawEnemyVehicle(ctx, frame);
          ctx.restore();
          continue;
        }

        // Shadow
        ctx.fillStyle = 'rgba(0,0,0,0.36)';
        ctx.beginPath();
        ctx.ellipse(0, 20, 14, 6, 0, 0, Math.PI * 2);
        ctx.fill();

        const scale = kind === 'heavy' || kind === 'armored' ? 1.18 : 1.0;
        ctx.scale(scale, scale);

        // Legs
        ctx.fillStyle = '#211b1b';
        ctx.beginPath();
        ctx.roundRect(-8, 8 + stride * 0.5, 6, 10, 2);
        ctx.roundRect(2, 8 - stride * 0.5, 6, 10, 2);
        ctx.fill();

        // Body color by enemy archetype
        const bodyColors: Record<Exclude<EnemyKind, 'vehicle'>, string> = {
          infantry: '#c62828',
          heavy: '#8e24aa',
          sniper: '#455a64',
          shield: '#ad1457',
          grenadier: '#ef6c00',
          armored: '#546e7a',
          machine_gunner: '#b71c1c'
        };
        ctx.fillStyle = bodyColors[kind];
        ctx.beginPath();
        ctx.roundRect(-11, -10, 22, 20, 6);
        ctx.fill();
        ctx.strokeStyle = '#1a0e0e';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Weapon pointing down towards player
        ctx.fillStyle = '#212121';
        ctx.fillRect(-11, 2, 4, 16);

        // Shield for shield soldier
        if (kind === 'shield') {
          ctx.fillStyle = '#37474f';
          ctx.strokeStyle = '#90a4ae';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(-14, -4, 14, 22, 3);
          ctx.fill();
          ctx.stroke();
        }

        // Head & glowing crimson visor facing player
        ctx.fillStyle = kind === 'armored' ? '#37474f' : '#7f1d1d';
        ctx.beginPath();
        ctx.arc(0, -14, 9.5, 0, Math.PI * 2);
        ctx.fill();

        // Visor / eyes
        ctx.fillStyle = kind === 'sniper' ? '#00e5ff' : '#ff5252';
        ctx.fillRect(-6, -13, 12, 3.5);

        ctx.restore();
      }
    });
  }

  private drawEnemyVehicle(ctx: CanvasRenderingContext2D, frame: number): void {
    // Ground shadow
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.ellipse(0, 18, 28, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    // Treads
    ctx.fillStyle = '#1c1c1c';
    ctx.fillRect(-26, -18, 9, 40);
    ctx.fillRect(17, -18, 9, 40);
    ctx.fillStyle = frame === 0 ? '#424242' : '#616161';
    for (let y = -15; y < 20; y += 7) {
      ctx.fillRect(-25, y, 7, 3);
      ctx.fillRect(18, y, 7, 3);
    }

    // Armored hull
    ctx.fillStyle = '#6d1b1b';
    ctx.beginPath();
    ctx.roundRect(-20, -20, 40, 42, 6);
    ctx.fill();
    ctx.strokeStyle = '#ef9a9a';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Turret & forward barrel
    ctx.fillStyle = '#424242';
    ctx.fillRect(-3.5, 4, 7, 24);
    ctx.fillStyle = '#8e2424';
    ctx.beginPath();
    ctx.arc(0, -2, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff5252';
    ctx.beginPath();
    ctx.arc(0, -2, 4, 0, Math.PI * 2);
    ctx.fill();
  }
}
