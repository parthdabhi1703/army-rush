import { SoldierVisual } from '../types/game';

/**
 * Manages logical squad size and dynamically arranged visual formation slots.
 * Supports small wedges, medium multi-row, large wide phalanx, and massive dense legions.
 */
export class FormationManager {
  public visuals: SoldierVisual[] = [];
  private nextId = 1;
  private maxVisual: number;

  constructor(maxVisual = 90) {
    this.maxVisual = maxVisual;
  }

  public setMaxVisual(maxVisual: number): void {
    this.maxVisual = Math.max(12, Math.min(180, maxVisual));
  }

  public syncCount(logicalCount: number): void {
    const targetVisualCount = Math.min(Math.max(0, Math.floor(logicalCount)), this.maxVisual);

    // Count currently alive visuals
    let aliveCount = 0;
    for (let i = 0; i < this.visuals.length; i++) {
      if (this.visuals[i].alive) aliveCount++;
    }

    // Add missing soldiers
    while (aliveCount < targetVisualCount) {
      this.visuals.push({
        id: this.nextId++,
        offsetX: (Math.random() - 0.5) * 0.25,
        offsetZ: (Math.random() - 0.5) * 2.0,
        targetOffsetX: 0,
        targetOffsetZ: 0,
        phaseOffset: Math.random() * Math.PI * 2,
        shootAnim: 0,
        hitAnim: 0,
        deadTimer: 0,
        alive: true
      });
      aliveCount++;
    }

    // Mark excess soldiers as dying cleanly
    if (aliveCount > targetVisualCount) {
      let toKill = aliveCount - targetVisualCount;
      for (let i = this.visuals.length - 1; i >= 0 && toKill > 0; i--) {
        if (this.visuals[i].alive) {
          this.visuals[i].alive = false;
          this.visuals[i].deadTimer = 0.42;
          toKill--;
        }
      }
    }

    this.recomputeFormationTargets(targetVisualCount);
  }

  private recomputeFormationTargets(count: number): void {
    if (count <= 0) return;

    // 4 formation archetypes by army size
    let cols = 3;
    let spacingX = 0.13;
    let spacingZ = 2.0;

    if (count <= 8) {
      // Small: compact tight wedge
      cols = Math.min(3, count);
      spacingX = 0.14;
      spacingZ = 2.2;
    } else if (count <= 24) {
      // Medium: several ordered rows
      cols = 5;
      spacingX = 0.125;
      spacingZ = 2.0;
    } else if (count <= 55) {
      // Large: wider formation
      cols = 8;
      spacingX = 0.105;
      spacingZ = 1.75;
    } else {
      // Massive: multiple optimized dense rows
      cols = 11;
      spacingX = 0.088;
      spacingZ = 1.5;
    }

    let aliveIdx = 0;
    for (let i = 0; i < this.visuals.length; i++) {
      const s = this.visuals[i];
      if (!s.alive) continue;
      const row = Math.floor(aliveIdx / cols);
      const col = aliveIdx % cols;
      const rowCount = Math.min(cols, count - row * cols);
      const centerOffset = (rowCount - 1) * 0.5;
      const stagger = (row % 2) * (spacingX * 0.35);
      // Slight deterministic organic offset per soldier ID so they don't look cloned
      const jitterX = Math.sin(s.id * 1.93) * 0.02;
      const jitterZ = Math.cos(s.id * 2.71) * 0.35;

      s.targetOffsetX = (col - centerOffset) * spacingX + stagger * 0.3 + jitterX;
      s.targetOffsetZ = -row * spacingZ + jitterZ;
      aliveIdx++;
    }
  }

  public triggerShootPulse(): void {
    for (let i = 0; i < this.visuals.length; i++) {
      const s = this.visuals[i];
      if (s.alive) {
        s.shootAnim = 0.14;
      }
    }
  }

  public triggerHitPulse(hits = 3): void {
    let applied = 0;
    for (let i = this.visuals.length - 1; i >= 0 && applied < hits; i--) {
      if (this.visuals[i].alive) {
        this.visuals[i].hitAnim = 0.22;
        applied++;
      }
    }
  }

  public update(dt: number): void {
    const lerp = Math.min(1, dt * 10);
    for (let i = this.visuals.length - 1; i >= 0; i--) {
      const s = this.visuals[i];
      if (!s.alive) {
        s.deadTimer -= dt;
        if (s.deadTimer <= 0) {
          this.visuals.splice(i, 1);
        }
        continue;
      }
      s.offsetX += (s.targetOffsetX - s.offsetX) * lerp;
      s.offsetZ += (s.targetOffsetZ - s.offsetZ) * lerp;
      if (s.shootAnim > 0) s.shootAnim = Math.max(0, s.shootAnim - dt);
      if (s.hitAnim > 0) s.hitAnim = Math.max(0, s.hitAnim - dt);
    }
  }

  public clear(): void {
    this.visuals.length = 0;
  }
}
