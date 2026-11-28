import { BossEntity } from '../types/game';

/**
 * Renders the 5 distinct, multi-part animated 2D Bosses with weak points,
 * phase auras, warning telegraphs, and defeat/victory animations.
 */
export function drawBoss(
  ctx: CanvasRenderingContext2D,
  boss: BossEntity,
  sx: number,
  sy: number,
  scale: number
): void {
  const size = Math.max(46, 138 * scale);
  ctx.save();
  ctx.translate(sx, sy);

  if (boss.state === 'defeated') {
    const t = Math.max(0, boss.stateTimer);
    ctx.globalAlpha = Math.min(1, t * 0.8);
    ctx.rotate((1.5 - t) * 0.35);
    ctx.scale(0.85, 0.85);
  }

  const bob = Math.sin(boss.animTime * 4) * size * 0.03;
  const flash = boss.hitFlash > 0;

  // Ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(0, size * 0.14, size * 0.56, size * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();

  // Phase 2/3 rage aura
  if (boss.phase >= 2 && boss.state !== 'defeated') {
    ctx.strokeStyle = boss.phase === 3 ? 'rgba(255, 61, 0, 0.75)' : 'rgba(255, 160, 0, 0.55)';
    ctx.lineWidth = Math.max(2, 4 * scale);
    ctx.beginPath();
    ctx.ellipse(0, size * 0.05, size * (0.62 + Math.sin(boss.animTime * 9) * 0.04), size * 0.28, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.translate(0, bob - size * 0.38);

  switch (boss.kind) {
    case 'giant_cyclops':
      drawCyclops(ctx, size, flash, boss.animTime);
      break;
    case 'skeleton_warrior':
      drawSkeletonWarrior(ctx, size, flash, boss.animTime);
      break;
    case 'armored_giant':
      drawArmoredGiant(ctx, size, flash, boss.animTime);
      break;
    case 'mechanical_war_machine':
      drawWarMachine(ctx, size, flash, boss.animTime);
      break;
    case 'giant_mutant':
      drawGiantMutant(ctx, size, flash, boss.animTime);
      break;
  }

  // Render glowing weak-point reticles
  if (boss.state !== 'defeated') {
    const pulse = 1 + Math.sin(boss.animTime * 10) * 0.15;
    for (let i = 0; i < boss.weakPoints.length; i++) {
      const wp = boss.weakPoints[i];
      if (!wp.active) continue;
      const wx = wp.offsetX * size;
      const wy = wp.offsetY * size;
      const wr = wp.radius * size * 0.45 * pulse;
      ctx.strokeStyle = '#ffeb3b';
      ctx.lineWidth = Math.max(1.5, 2.5 * scale);
      ctx.beginPath();
      ctx.arc(wx, wy, wr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 87, 34, 0.45)';
      ctx.beginPath();
      ctx.arc(wx, wy, wr * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

function drawCyclops(ctx: CanvasRenderingContext2D, s: number, flash: boolean, t: number): void {
  // Massive muscular body
  ctx.fillStyle = flash ? '#ffffff' : '#6d4c41';
  ctx.beginPath();
  ctx.roundRect(-s * 0.36, -s * 0.22, s * 0.72, s * 0.62, s * 0.14);
  ctx.fill();

  // Spiked pauldrons
  ctx.fillStyle = flash ? '#ffd54f' : '#37474f';
  ctx.beginPath();
  ctx.arc(-s * 0.38, -s * 0.1, s * 0.16, 0, Math.PI * 2);
  ctx.arc(s * 0.38, -s * 0.1, s * 0.16, 0, Math.PI * 2);
  ctx.fill();

  // War Club swinging
  ctx.save();
  ctx.translate(s * 0.44, s * 0.08);
  ctx.rotate(Math.sin(t * 5) * 0.2);
  ctx.fillStyle = '#4e342e';
  ctx.fillRect(-s * 0.06, -s * 0.05, s * 0.14, s * 0.42);
  ctx.fillStyle = '#78909c';
  ctx.beginPath();
  ctx.arc(0, s * 0.36, s * 0.11, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Head
  ctx.fillStyle = flash ? '#ffffff' : '#795548';
  ctx.beginPath();
  ctx.arc(0, -s * 0.32, s * 0.24, 0, Math.PI * 2);
  ctx.fill();

  // Single glowing cyclops eye
  ctx.fillStyle = '#fff9c4';
  ctx.beginPath();
  ctx.ellipse(0, -s * 0.33, s * 0.11, s * 0.08, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ff3d00';
  ctx.beginPath();
  ctx.arc(Math.sin(t * 2.5) * s * 0.03, -s * 0.33, s * 0.05, 0, Math.PI * 2);
  ctx.fill();
}

function drawSkeletonWarrior(ctx: CanvasRenderingContext2D, s: number, flash: boolean, t: number): void {
  // Ribcage torso
  ctx.fillStyle = flash ? '#ffffff' : '#d7ccc8';
  ctx.beginPath();
  ctx.roundRect(-s * 0.3, -s * 0.2, s * 0.6, s * 0.52, s * 0.1);
  ctx.fill();

  // Dark rib gaps + glowing necromancer core
  ctx.fillStyle = '#263238';
  for (let i = -2; i <= 1; i++) {
    ctx.fillRect(-s * 0.22, i * s * 0.09, s * 0.44, s * 0.045);
  }
  ctx.fillStyle = '#00e676';
  ctx.beginPath();
  ctx.arc(0, -s * 0.02, s * 0.11, 0, Math.PI * 2);
  ctx.fill();

  // Dual bone cleavers
  ctx.fillStyle = '#b0bec5';
  ctx.save();
  ctx.translate(-s * 0.4, s * 0.04);
  ctx.rotate(-0.2 + Math.sin(t * 6) * 0.15);
  ctx.fillRect(-s * 0.05, 0, s * 0.1, s * 0.4);
  ctx.restore();
  ctx.save();
  ctx.translate(s * 0.4, s * 0.04);
  ctx.rotate(0.2 - Math.sin(t * 6) * 0.15);
  ctx.fillRect(-s * 0.05, 0, s * 0.1, s * 0.4);
  ctx.restore();

  // Horned Skull
  ctx.fillStyle = flash ? '#ffffff' : '#eceff1';
  ctx.beginPath();
  ctx.arc(0, -s * 0.33, s * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#455a64';
  ctx.beginPath();
  ctx.moveTo(-s * 0.18, -s * 0.44);
  ctx.lineTo(-s * 0.36, -s * 0.62);
  ctx.lineTo(-s * 0.08, -s * 0.5);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(s * 0.18, -s * 0.44);
  ctx.lineTo(s * 0.36, -s * 0.62);
  ctx.lineTo(s * 0.08, -s * 0.5);
  ctx.fill();

  // Glowing green eye sockets
  ctx.fillStyle = '#00e676';
  ctx.beginPath();
  ctx.arc(-s * 0.08, -s * 0.33, s * 0.05, 0, Math.PI * 2);
  ctx.arc(s * 0.08, -s * 0.33, s * 0.05, 0, Math.PI * 2);
  ctx.fill();
}

function drawArmoredGiant(ctx: CanvasRenderingContext2D, s: number, flash: boolean, _t: number): void {
  // Heavy steel juggernaut armor
  ctx.fillStyle = flash ? '#ffffff' : '#455a64';
  ctx.beginPath();
  ctx.roundRect(-s * 0.42, -s * 0.25, s * 0.84, s * 0.66, s * 0.12);
  ctx.fill();
  ctx.strokeStyle = '#cfd8dc';
  ctx.lineWidth = Math.max(2, s * 0.03);
  ctx.stroke();

  // Shoulder cannons
  ctx.fillStyle = '#263238';
  ctx.fillRect(-s * 0.44, -s * 0.42, s * 0.14, s * 0.25);
  ctx.fillRect(s * 0.3, -s * 0.42, s * 0.14, s * 0.25);

  // Chest reactor
  ctx.fillStyle = '#ff9800';
  ctx.beginPath();
  ctx.arc(0, s * 0.02, s * 0.12, 0, Math.PI * 2);
  ctx.fill();

  // Helmet visor
  ctx.fillStyle = flash ? '#ffffff' : '#37474f';
  ctx.beginPath();
  ctx.roundRect(-s * 0.2, -s * 0.48, s * 0.4, s * 0.28, s * 0.08);
  ctx.fill();
  ctx.fillStyle = '#ff3d00';
  ctx.fillRect(-s * 0.14, -s * 0.36, s * 0.28, s * 0.07);
}

function drawWarMachine(ctx: CanvasRenderingContext2D, s: number, flash: boolean, t: number): void {
  // Quad heavy treads
  ctx.fillStyle = '#1c1c1c';
  ctx.fillRect(-s * 0.52, -s * 0.15, s * 0.16, s * 0.55);
  ctx.fillRect(s * 0.36, -s * 0.15, s * 0.16, s * 0.55);

  // Main dreadnought chassis
  ctx.fillStyle = flash ? '#ffffff' : '#37474f';
  ctx.beginPath();
  ctx.roundRect(-s * 0.38, -s * 0.34, s * 0.76, s * 0.68, s * 0.1);
  ctx.fill();
  ctx.strokeStyle = '#ff9800';
  ctx.lineWidth = Math.max(2, s * 0.03);
  ctx.stroke();

  // Twin rotary cannons
  ctx.fillStyle = '#212121';
  const barrelShift = Math.sin(t * 16) * s * 0.02;
  ctx.fillRect(-s * 0.32, s * 0.15 + barrelShift, s * 0.12, s * 0.32);
  ctx.fillRect(s * 0.2, s * 0.15 - barrelShift, s * 0.12, s * 0.32);

  // Central plasma core
  ctx.fillStyle = '#00e5ff';
  ctx.beginPath();
  ctx.arc(0, -s * 0.04, s * 0.16, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, -s * 0.04, s * 0.07, 0, Math.PI * 2);
  ctx.fill();
}

function drawGiantMutant(ctx: CanvasRenderingContext2D, s: number, flash: boolean, t: number): void {
  // Hulking toxic bio-mass
  ctx.fillStyle = flash ? '#ffffff' : '#33691e';
  ctx.beginPath();
  ctx.roundRect(-s * 0.38, -s * 0.24, s * 0.76, s * 0.62, s * 0.2);
  ctx.fill();

  // Oversized claw arm
  ctx.fillStyle = flash ? '#ffffff' : '#558b2f';
  ctx.beginPath();
  ctx.ellipse(s * 0.44, s * 0.06 + Math.sin(t * 5) * s * 0.04, s * 0.18, s * 0.28, -0.2, 0, Math.PI * 2);
  ctx.fill();

  // Toxic glowing pustules (weak points)
  ctx.fillStyle = '#c6ff00';
  ctx.beginPath();
  ctx.arc(-s * 0.18, -s * 0.05, s * 0.09, 0, Math.PI * 2);
  ctx.arc(s * 0.14, s * 0.08, s * 0.08, 0, Math.PI * 2);
  ctx.fill();

  // Mutant head with 3 eyes
  ctx.fillStyle = flash ? '#ffffff' : '#558b2f';
  ctx.beginPath();
  ctx.arc(0, -s * 0.34, s * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffeb3b';
  ctx.beginPath();
  ctx.arc(-s * 0.09, -s * 0.34, s * 0.04, 0, Math.PI * 2);
  ctx.arc(0, -s * 0.4, s * 0.04, 0, Math.PI * 2);
  ctx.arc(s * 0.09, -s * 0.34, s * 0.04, 0, Math.PI * 2);
  ctx.fill();
}
