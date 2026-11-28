import { Difficulty } from '../types/game';

export interface DifficultyProfile {
  label: string;
  startingSoldiersBonus: number;
  enemyHpMult: number;
  enemySpeedMult: number;
  enemyFireRateMult: number;
  enemyDamageMult: number;
  obstacleHpMult: number;
  hazardChance: number;
  positiveGateChance: number;
  bossHpMult: number;
  bossSpeedMult: number;
  rewardMult: number;
}

export const DIFFICULTY_PROFILES: Record<Difficulty, DifficultyProfile> = {
  easy: {
    label: 'EASY',
    startingSoldiersBonus: 4,
    enemyHpMult: 0.78,
    enemySpeedMult: 0.82,
    enemyFireRateMult: 0.75,
    enemyDamageMult: 0.75,
    obstacleHpMult: 0.72,
    hazardChance: 0.22,
    positiveGateChance: 0.74,
    bossHpMult: 0.78,
    bossSpeedMult: 0.82,
    rewardMult: 0.9
  },
  medium: {
    label: 'MEDIUM',
    startingSoldiersBonus: 0,
    enemyHpMult: 1.0,
    enemySpeedMult: 1.0,
    enemyFireRateMult: 1.0,
    enemyDamageMult: 1.0,
    obstacleHpMult: 1.0,
    hazardChance: 0.36,
    positiveGateChance: 0.56,
    bossHpMult: 1.0,
    bossSpeedMult: 1.0,
    rewardMult: 1.0
  },
  hard: {
    label: 'HARD',
    startingSoldiersBonus: -2,
    enemyHpMult: 1.38,
    enemySpeedMult: 1.24,
    enemyFireRateMult: 1.3,
    enemyDamageMult: 1.35,
    obstacleHpMult: 1.35,
    hazardChance: 0.52,
    positiveGateChance: 0.4,
    bossHpMult: 1.42,
    bossSpeedMult: 1.25,
    rewardMult: 1.5
  }
};
