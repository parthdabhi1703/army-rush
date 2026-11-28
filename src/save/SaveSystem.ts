import {
  AchievementDef,
  GameSettings,
  ProgressionData,
  RunSummary,
  SoldierSkinId,
  WeaponId
} from '../types/game';
import { WEAPONS } from '../weapons/weaponCatalog';

const SETTINGS_KEY = 'army_rush_settings_v1';
const PROGRESSION_FALLBACK_KEY = 'army_rush_progression_v1';
const IDB_NAME = 'army_rush_db';
const IDB_STORE = 'progression';
const IDB_KEY = 'player_save';

export const DEFAULT_SETTINGS: GameSettings = {
  quality: 'high',
  maxSoldiers: 90,
  musicEnabled: true,
  sfxEnabled: true,
  musicVolume: 0.45,
  sfxVolume: 0.7,
  showTouchButtons: false,
  showDebug: false,
  difficulty: 'medium',
  selectedSkin: 'standard',
  selectedWeapon: 'pistol',
  weaponLocked: false
};

export const DEFAULT_PROGRESSION: ProgressionData = {
  coins: 120,
  xp: 0,
  playerLevel: 1,
  unlockedWeapons: ['pistol'],
  weaponUpgrades: { pistol: 0 },
  upgrades: {
    soldierHp: 0,
    fireRate: 0,
    damage: 0,
    startingArmy: 0,
    coinMultiplier: 0
  },
  unlockedSkins: ['standard'],
  achievements: [],
  bestScore: 0,
  bestEndlessDistance: 0,
  totalEnemiesDefeated: 0,
  totalDistance: 0,
  bossesDefeated: 0,
  campaignLevel: 1,
  highestCampaignCleared: 0,
  runsCompleted: 0
};

export const SOLDIER_SKINS: { id: SoldierSkinId; name: string; cost: number; primary: string; helmet: string; accent: string }[] = [
  { id: 'standard', name: 'Olive Vanguard', cost: 0, primary: '#4caf50', helmet: '#2e7d32', accent: '#a5d6a7' },
  { id: 'desert', name: 'Desert Storm', cost: 350, primary: '#c2a060', helmet: '#8d6e37', accent: '#ffe082' },
  { id: 'specops', name: 'Night Spec-Ops', cost: 700, primary: '#37474f', helmet: '#263238', accent: '#4fc3f7' },
  { id: 'arctic', name: 'Arctic Wolf', cost: 1100, primary: '#b0bec5', helmet: '#78909c', accent: '#ffffff' },
  { id: 'golden', name: 'Golden Elite', cost: 2200, primary: '#ffb300', helmet: '#e65100', accent: '#fff8e1' }
];

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first_blood', title: 'First Deployment', description: 'Defeat 25 enemies in total.', rewardCoins: 80 },
  { id: 'squad_leader', title: 'Platoon Commander', description: 'Reach 50 soldiers in a single run.', rewardCoins: 120 },
  { id: 'legion', title: 'Unstoppable Legion', description: 'Reach 100 soldiers in a single run.', rewardCoins: 250 },
  { id: 'boss_slayer', title: 'Titan Killer', description: 'Defeat your first Boss.', rewardCoins: 200 },
  { id: 'arsenal_5', title: 'Arms Collector', description: 'Unlock 5 different weapons.', rewardCoins: 180 },
  { id: 'arsenal_all', title: 'Master of War', description: 'Unlock all 14 weapons.', rewardCoins: 600 },
  { id: 'marathon', title: 'Long March', description: 'Travel 2,500m across all runs.', rewardCoins: 150 },
  { id: 'endless_pro', title: 'Endless Survivor', description: 'Reach 1,200m in Endless mode.', rewardCoins: 300 }
];

export class SaveSystem {
  public settings: GameSettings = { ...DEFAULT_SETTINGS };
  public progression: ProgressionData = structuredClone(DEFAULT_PROGRESSION);
  private db: IDBDatabase | null = null;

  public async init(): Promise<void> {
    this.loadSettings();
    await this.loadProgression();
  }

  public loadSettings(): GameSettings {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<GameSettings>;
        this.settings = { ...DEFAULT_SETTINGS, ...parsed };
      }
    } catch {
      this.settings = { ...DEFAULT_SETTINGS };
    }
    return this.settings;
  }

  public saveSettings(): void {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    } catch {
      // Ignore storage quota errors
    }
  }

  private openDB(): Promise<IDBDatabase | null> {
    return new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      try {
        const req = indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) {
            db.createObjectStore(IDB_STORE);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  public async loadProgression(): Promise<ProgressionData> {
    this.db = await this.openDB();
    let loaded: Partial<ProgressionData> | null = null;

    if (this.db) {
      loaded = await new Promise((resolve) => {
        try {
          const tx = this.db!.transaction(IDB_STORE, 'readonly');
          const store = tx.objectStore(IDB_STORE);
          const req = store.get(IDB_KEY);
          req.onsuccess = () => resolve((req.result as Partial<ProgressionData>) || null);
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
    }

    if (!loaded) {
      try {
        const raw = localStorage.getItem(PROGRESSION_FALLBACK_KEY);
        if (raw) loaded = JSON.parse(raw) as Partial<ProgressionData>;
      } catch {
        loaded = null;
      }
    }

    if (loaded) {
      this.progression = {
        ...structuredClone(DEFAULT_PROGRESSION),
        ...loaded,
        upgrades: {
          ...DEFAULT_PROGRESSION.upgrades,
          ...(loaded.upgrades || {})
        },
        weaponUpgrades: {
          ...DEFAULT_PROGRESSION.weaponUpgrades,
          ...(loaded.weaponUpgrades || {})
        }
      };
      if (!this.progression.unlockedWeapons.includes('pistol')) {
        this.progression.unlockedWeapons.unshift('pistol');
      }
      if (!this.progression.unlockedSkins.includes('standard')) {
        this.progression.unlockedSkins.unshift('standard');
      }
    }
    return this.progression;
  }

  public async saveProgression(): Promise<void> {
    const snapshot = structuredClone(this.progression);
    try {
      localStorage.setItem(PROGRESSION_FALLBACK_KEY, JSON.stringify(snapshot));
    } catch {
      // Ignore quota
    }
    if (!this.db) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = this.db!.transaction(IDB_STORE, 'readwrite');
        const store = tx.objectStore(IDB_STORE);
        store.put(snapshot, IDB_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  public xpForNextLevel(level: number): number {
    return 100 + (level - 1) * 75;
  }

  public addXp(amount: number): void {
    this.progression.xp += Math.max(0, Math.round(amount));
    while (this.progression.xp >= this.xpForNextLevel(this.progression.playerLevel)) {
      this.progression.xp -= this.xpForNextLevel(this.progression.playerLevel);
      this.progression.playerLevel += 1;
    }
  }

  public unlockWeapon(id: WeaponId): boolean {
    if (!this.progression.unlockedWeapons.includes(id)) {
      this.progression.unlockedWeapons.push(id);
      if (this.progression.weaponUpgrades[id] === undefined) {
        this.progression.weaponUpgrades[id] = 0;
      }
      return true;
    }
    return false;
  }

  public purchaseWeapon(id: WeaponId): boolean {
    if (this.progression.unlockedWeapons.includes(id)) return true;
    const cost = WEAPONS[id].unlockCost;
    if (this.progression.coins < cost) return false;
    this.progression.coins -= cost;
    this.unlockWeapon(id);
    this.settings.selectedWeapon = id;
    this.saveSettings();
    void this.saveProgression();
    return true;
  }

  public upgradeWeapon(id: WeaponId): boolean {
    if (!this.progression.unlockedWeapons.includes(id)) return false;
    const lvl = this.progression.weaponUpgrades[id] || 0;
    if (lvl >= 10) return false;
    const cost = this.getWeaponUpgradeCost(id, lvl);
    if (this.progression.coins < cost) return false;
    this.progression.coins -= cost;
    this.progression.weaponUpgrades[id] = lvl + 1;
    void this.saveProgression();
    return true;
  }

  public getWeaponUpgradeCost(id: WeaponId, currentLvl: number): number {
    return Math.round((80 + WEAPONS[id].tier * 35) * Math.pow(1.45, currentLvl));
  }

  public getStatUpgradeCost(key: keyof ProgressionData['upgrades']): number {
    const lvl = this.progression.upgrades[key];
    return Math.round(90 * Math.pow(1.5, lvl));
  }

  public purchaseStatUpgrade(key: keyof ProgressionData['upgrades']): boolean {
    const lvl = this.progression.upgrades[key];
    if (lvl >= 15) return false;
    const cost = this.getStatUpgradeCost(key);
    if (this.progression.coins < cost) return false;
    this.progression.coins -= cost;
    this.progression.upgrades[key] = lvl + 1;
    void this.saveProgression();
    return true;
  }

  public purchaseSkin(id: SoldierSkinId): boolean {
    if (this.progression.unlockedSkins.includes(id)) {
      this.settings.selectedSkin = id;
      this.saveSettings();
      return true;
    }
    const def = SOLDIER_SKINS.find((s) => s.id === id);
    if (!def || this.progression.coins < def.cost) return false;
    this.progression.coins -= def.cost;
    this.progression.unlockedSkins.push(id);
    this.settings.selectedSkin = id;
    this.saveSettings();
    void this.saveProgression();
    return true;
  }

  public checkAchievements(peakSoldiersInRun: number, endlessDistance: number): AchievementDef[] {
    const newlyUnlocked: AchievementDef[] = [];
    const p = this.progression;
    const checks: Record<string, boolean> = {
      first_blood: p.totalEnemiesDefeated >= 25,
      squad_leader: peakSoldiersInRun >= 50,
      legion: peakSoldiersInRun >= 100,
      boss_slayer: p.bossesDefeated >= 1,
      arsenal_5: p.unlockedWeapons.length >= 5,
      arsenal_all: p.unlockedWeapons.length >= 14,
      marathon: p.totalDistance >= 2500,
      endless_pro: Math.max(p.bestEndlessDistance, endlessDistance) >= 1200
    };

    for (const ach of ACHIEVEMENTS) {
      if (!p.achievements.includes(ach.id) && checks[ach.id]) {
        p.achievements.push(ach.id);
        p.coins += ach.rewardCoins;
        newlyUnlocked.push(ach);
      }
    }
    return newlyUnlocked;
  }

  public recordRun(summary: RunSummary, peakSoldiers: number): AchievementDef[] {
    const p = this.progression;
    if (summary.mode !== 'practice') {
      p.coins += summary.coinsEarned;
      this.addXp(summary.xpEarned);
      p.totalEnemiesDefeated += summary.enemiesDefeated;
      p.totalDistance += Math.round(summary.distance);
      p.runsCompleted += 1;
      if (summary.score > p.bestScore) p.bestScore = summary.score;
      if (summary.bossDefeated) p.bossesDefeated += 1;
      if (summary.mode === 'endless' && summary.distance > p.bestEndlessDistance) {
        p.bestEndlessDistance = Math.round(summary.distance);
      }
      if (summary.mode === 'campaign' && summary.victory) {
        if (summary.level > p.highestCampaignCleared) {
          p.highestCampaignCleared = summary.level;
        }
        p.campaignLevel = Math.max(p.campaignLevel, summary.level + 1);
      }
    }
    const unlocked = this.checkAchievements(peakSoldiers, summary.mode === 'endless' ? summary.distance : 0);
    void this.saveProgression();
    return unlocked;
  }

  public resetProgression(): void {
    this.progression = structuredClone(DEFAULT_PROGRESSION);
    this.settings.selectedWeapon = 'pistol';
    this.settings.selectedSkin = 'standard';
    this.saveSettings();
    void this.saveProgression();
  }
}
