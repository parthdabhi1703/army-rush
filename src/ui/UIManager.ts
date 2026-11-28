import { AudioManager } from '../audio/AudioManager';
import { GameEngine } from '../engine/GameEngine';
import { BIOMES, getBiomeForCampaignLevel } from '../procedural/Biomes';
import { SeededRNG } from '../procedural/SeededRNG';
import { ACHIEVEMENTS, SaveSystem, SOLDIER_SKINS } from '../save/SaveSystem';
import {
  Difficulty,
  GameMode,
  GamePhase,
  HudSnapshot,
  ProgressionData,
  QualityLevel,
  RunSummary,
  WeaponId
} from '../types/game';
import { getWeaponDamageWithUpgrade, WEAPON_LIST, WEAPONS } from '../weapons/weaponCatalog';

type MenuTab = 'home' | 'campaign' | 'weapons' | 'upgrades' | 'settings' | 'stats';

export class UIManager {
  private root: HTMLElement;
  private engine: GameEngine;
  private save: SaveSystem;
  private audio: AudioManager;

  private activeTab: MenuTab = 'home';
  private customSeed = SeededRNG.generateRandomSeed();
  private lastSummary: RunSummary | null = null;
  private currentPhase: GamePhase = 'menu';

  private installHandler: (() => Promise<void>) | null = null;
  private updateHandler: (() => void) | null = null;

  // Persistent HUD DOM references for fast zero-thrash updates
  private hudEl: HTMLElement | null = null;
  private menuEl: HTMLElement | null = null;
  private modalEl: HTMLElement | null = null;
  private pwaEl: HTMLElement | null = null;

  constructor(root: HTMLElement, engine: GameEngine, save: SaveSystem, audio: AudioManager) {
    this.root = root;
    this.engine = engine;
    this.save = save;
    this.audio = audio;
    this.renderShell();
    this.renderMenu();
  }

  public setInstallPrompt(fn: () => Promise<void>): void {
    this.installHandler = fn;
    this.renderPwaBanner();
  }

  public setUpdateAvailable(fn: () => void): void {
    this.updateHandler = fn;
    this.renderPwaBanner();
  }

  private renderShell(): void {
    this.root.innerHTML = `
      <div id="hud-container" class="hud-layer hidden"></div>
      <div id="menu-container" class="screen-backdrop"></div>
      <div id="modal-container" class="screen-backdrop hidden"></div>
      <div id="pwa-container"></div>
    `;
    this.hudEl = document.getElementById('hud-container');
    this.menuEl = document.getElementById('menu-container');
    this.modalEl = document.getElementById('modal-container');
    this.pwaEl = document.getElementById('pwa-container');
    this.buildHudDom();
  }

  public onPhaseChange(phase: GamePhase, summary?: RunSummary): void {
    this.currentPhase = phase;
    if (summary) this.lastSummary = summary;

    if (phase === 'menu') {
      this.hudEl?.classList.add('hidden');
      this.modalEl?.classList.add('hidden');
      this.menuEl?.classList.remove('hidden');
      this.renderMenu();
    } else if (phase === 'playing') {
      this.menuEl?.classList.add('hidden');
      this.modalEl?.classList.add('hidden');
      this.hudEl?.classList.remove('hidden');
      this.syncTouchButtonsVisibility();
    } else if (phase === 'paused') {
      this.hudEl?.classList.remove('hidden');
      this.modalEl?.classList.remove('hidden');
      this.renderPauseModal();
    } else if (phase === 'gameover' || phase === 'victory') {
      this.hudEl?.classList.add('hidden');
      this.modalEl?.classList.remove('hidden');
      this.renderResultModal(phase === 'victory');
    }
  }

  private buildHudDom(): void {
    if (!this.hudEl) return;
    this.hudEl.innerHTML = `
      <div class="hud-top">
        <div class="hud-bar">
          <div class="hud-group">
            <div class="hud-pill pill-green" id="hud-soldiers">SQUAD: 5</div>
            <div class="hud-pill" id="hud-weapon">PISTOL</div>
            <button class="btn btn-sm btn-ghost interactive" id="hud-lock-btn" title="Lock equipped weapon">UNLOCKED</button>
          </div>
          <div class="hud-group">
            <div class="hud-pill pill-coin" id="hud-coins">0</div>
            <div class="hud-pill" id="hud-biome">STAGE 1</div>
            <button class="btn btn-sm btn-ghost interactive" id="hud-pause-btn">PAUSE</button>
          </div>
        </div>
        <div class="progress-wrap">
          <span class="pill" id="hud-dist" style="font-size:11px;padding:3px 8px;">0m</span>
          <div class="progress-track"><div class="progress-fill" id="hud-progress" style="width:0%"></div></div>
          <span class="pill" id="hud-seed" style="font-size:11px;padding:3px 8px;">AR-0000</span>
        </div>
        <div id="hud-boss-wrap" class="boss-bar-wrap hidden">
          <div class="boss-bar-head">
            <span id="hud-boss-name">BOSS</span>
            <span id="hud-boss-hp">1000 / 1000</span>
          </div>
          <div class="boss-bar-track"><div class="boss-bar-fill" id="hud-boss-fill" style="width:100%"></div></div>
        </div>
        <div id="hud-buffs" class="hud-group" style="justify-content:center;"></div>
        <div id="hud-banner" class="banner-toast hidden"></div>
      </div>
      <div class="hud-bottom">
        <div id="hud-touch-pad" class="touch-steer-pad hidden">
          <button class="touch-btn" id="touch-left" aria-label="Move Left">&#9664;</button>
          <button class="touch-btn" id="touch-right" aria-label="Move Right">&#9654;</button>
        </div>
        <div style="flex:1"></div>
        <button id="hud-special-btn" class="special-btn">AIRSTRIKE (50%)</button>
      </div>
    `;

    document.getElementById('hud-pause-btn')?.addEventListener('click', () => {
      this.audio.playClick();
      this.engine.pauseGame();
    });
    document.getElementById('hud-lock-btn')?.addEventListener('click', () => {
      this.audio.playClick();
      this.engine.toggleWeaponLock();
    });
    document.getElementById('hud-special-btn')?.addEventListener('click', () => {
      this.engine.triggerSpecialAbility();
    });

    const bindTouch = (id: string, dir: 'left' | 'right') => {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.engine.setTouchButton(dir, true);
      });
      const release = () => this.engine.setTouchButton(dir, false);
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('pointerleave', release);
    };
    bindTouch('touch-left', 'left');
    bindTouch('touch-right', 'right');
  }

  private syncTouchButtonsVisibility(): void {
    const pad = document.getElementById('hud-touch-pad');
    if (!pad) return;
    if (this.save.settings.showTouchButtons) pad.classList.remove('hidden');
    else pad.classList.add('hidden');
  }

  public updateHud(hud: HudSnapshot): void {
    if (this.currentPhase !== 'playing') return;
    const setText = (id: string, text: string) => {
      const el = document.getElementById(id);
      if (el && el.textContent !== text) el.textContent = text;
    };

    setText('hud-soldiers', `SQUAD: ${hud.soldierCount}`);
    setText(
      'hud-weapon',
      hud.reloadProgress > 0 ? `${hud.weaponName} (RELOAD)` : hud.weaponName.toUpperCase()
    );
    const lockBtn = document.getElementById('hud-lock-btn');
    if (lockBtn) {
      lockBtn.textContent = hud.weaponLocked ? 'LOCKED' : 'AUTO-SWAP';
      lockBtn.className = `btn btn-sm interactive ${hud.weaponLocked ? 'btn-orange' : 'btn-ghost'}`;
    }

    setText('hud-coins', `${hud.coinsEarned} COINS`);
    setText(
      'hud-biome',
      hud.mode === 'endless'
        ? `ENDLESS · ${BIOMES[hud.biome].name.toUpperCase()}`
        : hud.mode === 'practice'
        ? 'PRACTICE RANGE'
        : `LVL ${hud.level} · ${BIOMES[hud.biome].name.toUpperCase()}`
    );
    setText('hud-dist', `${hud.distance}m`);
    setText('hud-seed', hud.seed);

    const progEl = document.getElementById('hud-progress');
    if (progEl) progEl.style.width = `${Math.round(hud.progress * 100)}%`;

    const bossWrap = document.getElementById('hud-boss-wrap');
    if (bossWrap) {
      if (hud.boss && hud.boss.active) {
        bossWrap.classList.remove('hidden');
        setText('hud-boss-name', `${hud.boss.name} (P${hud.boss.phase}/${hud.boss.maxPhases})`);
        setText('hud-boss-hp', `${hud.boss.hp} / ${hud.boss.maxHp}`);
        const fill = document.getElementById('hud-boss-fill');
        if (fill) fill.style.width = `${Math.max(0, (hud.boss.hp / hud.boss.maxHp) * 100)}%`;
      } else {
        bossWrap.classList.add('hidden');
      }
    }

    const buffsEl = document.getElementById('hud-buffs');
    if (buffsEl) {
      const tags: string[] = [];
      if (hud.buffs.doubleDamageTimer > 0) tags.push(`<span class="pill" style="border-color:#ff9800;color:#ffe082">2X DMG ${Math.ceil(hud.buffs.doubleDamageTimer)}s</span>`);
      if (hud.buffs.fireRateTimer > 0) tags.push(`<span class="pill" style="border-color:#4fc3f7;color:#b3e5fc">RAPID ${Math.ceil(hud.buffs.fireRateTimer)}s</span>`);
      if (hud.buffs.shieldCharges > 0) tags.push(`<span class="pill" style="border-color:#4fc3f7;color:#4fc3f7">SHIELD x${hud.buffs.shieldCharges}</span>`);
      if (hud.buffs.coinMultTimer > 0) tags.push(`<span class="pill pill-coin">2X COINS ${Math.ceil(hud.buffs.coinMultTimer)}s</span>`);
      if (hud.buffs.speedBoostTimer > 0) tags.push(`<span class="pill pill-green">TURBO ${Math.ceil(hud.buffs.speedBoostTimer)}s</span>`);
      buffsEl.innerHTML = tags.join('');
    }

    const bannerEl = document.getElementById('hud-banner');
    if (bannerEl) {
      if (hud.unlockBanner) {
        bannerEl.classList.remove('hidden');
        bannerEl.textContent = `WEAPON UNLOCKED: ${hud.unlockBanner.weaponName.toUpperCase()}`;
      } else if (hud.achievementBanner) {
        bannerEl.classList.remove('hidden');
        bannerEl.textContent = `ACHIEVEMENT: ${hud.achievementBanner.title.toUpperCase()}`;
      } else {
        bannerEl.classList.add('hidden');
      }
    }

    const specBtn = document.getElementById('hud-special-btn');
    if (specBtn) {
      if (hud.specialReady) {
        specBtn.classList.add('ready');
        specBtn.textContent = 'AIRSTRIKE READY! [SPACE]';
      } else {
        specBtn.classList.remove('ready');
        specBtn.textContent = `AIRSTRIKE (${Math.floor(hud.specialCharge * 100)}%)`;
      }
    }
  }

  private renderMenu(): void {
    if (!this.menuEl) return;
    const p = this.save.progression;
    const s = this.save.settings;
    const xpTarget = this.save.xpForNextLevel(p.playerLevel);

    this.menuEl.innerHTML = `
      <div class="panel-card">
        <div class="menu-header">
          <div>
            <h1 class="game-title">ARMY RUSH</h1>
            <div class="subtitle">2D Tactical Army Runner Shooter · LVL ${p.playerLevel} (${p.xp}/${xpTarget} XP)</div>
          </div>
          <div class="resource-row">
            <span class="pill pill-coin">${p.coins} COINS</span>
            <span class="pill pill-green">${p.unlockedWeapons.length}/14 WEAPONS</span>
          </div>
        </div>

        <div class="grid-nav">
          <button class="btn btn-sm ${this.activeTab === 'home' ? 'btn-primary' : 'btn-ghost'}" data-tab="home">Command</button>
          <button class="btn btn-sm ${this.activeTab === 'campaign' ? 'btn-primary' : 'btn-ghost'}" data-tab="campaign">Campaign</button>
          <button class="btn btn-sm ${this.activeTab === 'weapons' ? 'btn-primary' : 'btn-ghost'}" data-tab="weapons">Armory</button>
          <button class="btn btn-sm ${this.activeTab === 'upgrades' ? 'btn-primary' : 'btn-ghost'}" data-tab="upgrades">Upgrades</button>
          <button class="btn btn-sm ${this.activeTab === 'settings' ? 'btn-primary' : 'btn-ghost'}" data-tab="settings">Settings</button>
          <button class="btn btn-sm ${this.activeTab === 'stats' ? 'btn-primary' : 'btn-ghost'}" data-tab="stats">Stats</button>
        </div>

        <div id="menu-tab-body"></div>
      </div>
    `;

    this.menuEl.querySelectorAll('[data-tab]').forEach((el) => {
      el.addEventListener('click', () => {
        this.audio.unlock();
        this.audio.playClick();
        this.activeTab = el.getAttribute('data-tab') as MenuTab;
        this.renderMenu();
      });
    });

    const body = document.getElementById('menu-tab-body');
    if (!body) return;

    if (this.activeTab === 'home') this.renderHomeTab(body, s.difficulty);
    else if (this.activeTab === 'campaign') this.renderCampaignTab(body, p);
    else if (this.activeTab === 'weapons') this.renderWeaponsTab(body, p);
    else if (this.activeTab === 'upgrades') this.renderUpgradesTab(body, p);
    else if (this.activeTab === 'settings') this.renderSettingsTab(body);
    else if (this.activeTab === 'stats') this.renderStatsTab(body, p);
  }

  private renderHomeTab(container: HTMLElement, difficulty: Difficulty): void {
    const p = this.save.progression;
    const equipped = WEAPONS[this.save.settings.selectedWeapon];
    container.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:12px;">
        <div class="grid-modes">
          <button class="btn btn-primary" id="btn-play-campaign" style="min-height:56px;font-size:15px;">
            PLAY CAMPAIGN (LVL ${p.campaignLevel})
          </button>
          <button class="btn btn-orange" id="btn-play-endless" style="min-height:56px;font-size:15px;">
            ENDLESS SURVIVAL
          </button>
          <button class="btn btn-ghost" id="btn-play-practice" style="min-height:56px;font-size:15px;">
            PRACTICE RANGE
          </button>
        </div>

        <div class="diff-row">
          <div>
            <div style="font-weight:800;font-size:13px;">DIFFICULTY MODE</div>
            <div class="subtitle">Affects enemy speed, hazards, gates &amp; rewards</div>
          </div>
          <div class="segmented">
            ${(['easy', 'medium', 'hard'] as Difficulty[])
              .map(
                (d) =>
                  `<button class="seg-btn ${difficulty === d ? `active ${d}` : ''}" data-diff="${d}">${d.toUpperCase()}</button>`
              )
              .join('')}
          </div>
        </div>

        <div class="seed-row">
          <span style="font-weight:800;font-size:12px;color:var(--text-muted);">MAP SEED:</span>
          <input id="seed-input" class="seed-input" value="${this.customSeed}" maxlength="16" aria-label="Map Seed" />
          <button class="btn btn-sm btn-ghost" id="btn-random-seed">New Random Map</button>
        </div>

        <div class="diff-row">
          <div style="font-size:12px;color:var(--text-muted);">
            <strong style="color:#fff;">Equipped:</strong> ${equipped.name} ·
            <strong style="color:#fff;">Controls:</strong> A/D, Arrows, Drag, Space (Airstrike), Esc (Pause)
          </div>
          <span class="pill" style="font-size:11px;">Best Endless: ${p.bestEndlessDistance}m</span>
        </div>
      </div>
    `;

    document.getElementById('btn-play-campaign')?.addEventListener('click', () => {
      this.startRun('campaign', p.campaignLevel);
    });
    document.getElementById('btn-play-endless')?.addEventListener('click', () => {
      this.startRun('endless', 1);
    });
    document.getElementById('btn-play-practice')?.addEventListener('click', () => {
      this.startRun('practice', 1);
    });

    container.querySelectorAll('[data-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.playClick();
        this.save.settings.difficulty = btn.getAttribute('data-diff') as Difficulty;
        this.save.saveSettings();
        this.renderMenu();
      });
    });

    const seedInput = document.getElementById('seed-input') as HTMLInputElement | null;
    seedInput?.addEventListener('input', () => {
      this.customSeed = seedInput.value.toUpperCase();
    });
    document.getElementById('btn-random-seed')?.addEventListener('click', () => {
      this.audio.playClick();
      this.customSeed = SeededRNG.generateRandomSeed();
      if (seedInput) seedInput.value = this.customSeed;
    });
  }

  private renderCampaignTab(container: HTMLElement, p: ProgressionData): void {
    const levels = Array.from({ length: 8 }, (_, i) => i + 1);
    container.innerHTML = `
      <div class="list-grid">
        ${levels
          .map((lvl) => {
            const biome = BIOMES[getBiomeForCampaignLevel(lvl)];
            const unlocked = lvl <= Math.max(1, p.highestCampaignCleared + 1);
            const cleared = lvl <= p.highestCampaignCleared;
            return `
              <div class="item-card ${lvl === p.campaignLevel ? 'selected' : ''}">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <strong>LEVEL ${lvl}</strong>
                  <span class="pill" style="font-size:11px;">${cleared ? 'CLEARED' : unlocked ? 'READY' : 'LOCKED'}</span>
                </div>
                <div style="font-size:13px;color:var(--green-bright);font-weight:700;">${biome.name}</div>
                <div style="font-size:11px;color:var(--text-muted);">Boss: ${biome.bossKind.replace(/_/g, ' ').toUpperCase()}</div>
                <button class="btn btn-sm ${unlocked ? 'btn-primary' : 'btn-ghost'}" data-launch-lvl="${lvl}" ${unlocked ? '' : 'disabled'}>
                  ${unlocked ? 'Deploy' : 'Clear Previous'}
                </button>
              </div>
            `;
          })
          .join('')}
      </div>
    `;

    container.querySelectorAll('[data-launch-lvl]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lvl = Number(btn.getAttribute('data-launch-lvl'));
        this.startRun('campaign', lvl);
      });
    });
  }

  private renderWeaponsTab(container: HTMLElement, p: ProgressionData): void {
    const selected = this.save.settings.selectedWeapon;
    const locked = this.save.settings.weaponLocked;
    container.innerHTML = `
      <div class="diff-row" style="margin-bottom:10px;">
        <div>
          <strong>Weapon Lock</strong>
          <div class="subtitle">Keep your selected weapon even when opening crates mid-run</div>
        </div>
        <button class="btn btn-sm ${locked ? 'btn-orange' : 'btn-ghost'}" id="toggle-lock-armory">
          ${locked ? 'LOCKED (ON)' : 'AUTO-SWAP (OFF)'}
        </button>
      </div>
      <div class="list-grid">
        ${WEAPON_LIST.map((w) => {
          const isUnlocked = p.unlockedWeapons.includes(w.id);
          const isSelected = selected === w.id;
          const upgLvl = p.weaponUpgrades[w.id] || 0;
          const dmg = Math.round(getWeaponDamageWithUpgrade(w.id, upgLvl, p.upgrades.damage));
          const upgCost = this.save.getWeaponUpgradeCost(w.id, upgLvl);
          return `
            <div class="item-card ${isSelected ? 'selected' : ''}">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <strong style="color:${w.color}">${w.name}</strong>
                <span class="pill" style="font-size:10px;">T${w.tier}${isUnlocked ? ` · LV${upgLvl}` : ''}</span>
              </div>
              <div style="font-size:11px;color:var(--text-muted);">${w.description}</div>
              <div class="stat-bars">
                <span>DMG: <b>${dmg}${w.pellets > 1 ? `x${w.pellets}` : ''}</b></span>
                <span>ROF: <b>${w.fireRate}/s</b></span>
                <span>RANGE: <b>${w.range}m</b></span>
                <span>RELOAD: <b>${w.reloadTime}s</b></span>
                <span>ACC: <b>${Math.round(w.accuracy * 100)}%</b></span>
                <span>SPD: <b>${w.bulletSpeed}</b></span>
              </div>
              <div style="font-size:11px;color:#ffe082;">Special: ${w.specialLabel}</div>
              <div style="display:flex;gap:6px;margin-top:auto;">
                ${
                  isUnlocked
                    ? `
                      <button class="btn btn-sm ${isSelected ? 'btn-orange' : 'btn-primary'}" style="flex:1" data-equip="${w.id}">
                        ${isSelected ? 'Equipped' : 'Equip'}
                      </button>
                      <button class="btn btn-sm btn-ghost" data-upg-weapon="${w.id}" ${upgLvl >= 10 || p.coins < upgCost ? 'disabled' : ''}>
                        ${upgLvl >= 10 ? 'MAX' : `UPG ${upgCost}c`}
                      </button>
                    `
                    : `
                      <button class="btn btn-sm btn-orange" style="flex:1" data-buy-weapon="${w.id}" ${p.coins < w.unlockCost ? 'disabled' : ''}>
                        Unlock (${w.unlockCost}c)
                      </button>
                    `
                }
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;

    document.getElementById('toggle-lock-armory')?.addEventListener('click', () => {
      this.audio.playClick();
      this.engine.toggleWeaponLock();
      this.renderMenu();
    });

    container.querySelectorAll('[data-equip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.playClick();
        this.save.settings.selectedWeapon = btn.getAttribute('data-equip') as WeaponId;
        this.save.saveSettings();
        this.renderMenu();
      });
    });

    container.querySelectorAll('[data-buy-weapon]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-buy-weapon') as WeaponId;
        if (this.save.purchaseWeapon(id)) {
          this.audio.playWeaponUnlock();
          this.renderMenu();
        }
      });
    });

    container.querySelectorAll('[data-upg-weapon]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-upg-weapon') as WeaponId;
        if (this.save.upgradeWeapon(id)) {
          this.audio.playGate('positive');
          this.renderMenu();
        }
      });
    });
  }

  private renderUpgradesTab(container: HTMLElement, p: ProgressionData): void {
    const statDefs: { key: keyof ProgressionData['upgrades']; title: string; desc: string }[] = [
      { key: 'startingArmy', title: 'Starting Squad', desc: '+1 Soldier at the start of every run' },
      { key: 'damage', title: 'Squad Firepower', desc: '+8% Base Damage for all weapons' },
      { key: 'fireRate', title: 'Rapid Training', desc: '+7% Fire Rate across all squads' },
      { key: 'soldierHp', title: 'Kevlar Armor', desc: '+20% Soldier durability against hits' },
      { key: 'coinMultiplier', title: 'War Spoils', desc: '+15% Coins earned from all sources' }
    ];

    container.innerHTML = `
      <div class="list-grid">
        ${statDefs
          .map((st) => {
            const lvl = p.upgrades[st.key];
            const cost = this.save.getStatUpgradeCost(st.key);
            return `
              <div class="item-card">
                <div style="display:flex;justify-content:space-between;">
                  <strong>${st.title}</strong>
                  <span class="pill" style="font-size:11px;">LV ${lvl}/15</span>
                </div>
                <div style="font-size:12px;color:var(--text-muted);">${st.desc}</div>
                <button class="btn btn-sm btn-primary" data-upg-stat="${st.key}" ${lvl >= 15 || p.coins < cost ? 'disabled' : ''}>
                  ${lvl >= 15 ? 'MAXED OUT' : `Upgrade (${cost} COINS)`}
                </button>
              </div>
            `;
          })
          .join('')}
      </div>
      <div style="margin-top:12px;font-weight:800;font-size:13px;">SOLDIER SKINS</div>
      <div class="list-grid" style="margin-top:8px;">
        ${SOLDIER_SKINS.map((sk) => {
          const owned = p.unlockedSkins.includes(sk.id);
          const equipped = this.save.settings.selectedSkin === sk.id;
          return `
            <div class="item-card ${equipped ? 'selected' : ''}">
              <div style="display:flex;align-items:center;gap:8px;">
                <span style="width:16px;height:16px;border-radius:50%;background:${sk.primary};border:2px solid ${sk.accent};display:inline-block;"></span>
                <strong>${sk.name}</strong>
              </div>
              <button class="btn btn-sm ${equipped ? 'btn-orange' : 'btn-ghost'}" data-skin="${sk.id}" ${!owned && p.coins < sk.cost ? 'disabled' : ''}>
                ${equipped ? 'Equipped' : owned ? 'Equip' : `Unlock (${sk.cost}c)`}
              </button>
            </div>
          `;
        }).join('')}
      </div>
    `;

    container.querySelectorAll('[data-upg-stat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-upg-stat') as keyof ProgressionData['upgrades'];
        if (this.save.purchaseStatUpgrade(key)) {
          this.audio.playGate('positive');
          this.renderMenu();
        }
      });
    });

    container.querySelectorAll('[data-skin]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-skin') as typeof SOLDIER_SKINS[number]['id'];
        if (this.save.purchaseSkin(id)) {
          this.audio.playClick();
          this.renderMenu();
        }
      });
    });
  }

  private renderSettingsTab(container: HTMLElement): void {
    const s = this.save.settings;
    container.innerHTML = `
      <div class="setting-row">
        <div>
          <strong>Graphics Quality</strong>
          <div class="subtitle">Controls particle density, road markings &amp; DPI scaling</div>
        </div>
        <div class="segmented">
          ${(['low', 'medium', 'high'] as QualityLevel[])
            .map((q) => `<button class="seg-btn ${s.quality === q ? 'active' : ''}" data-qual="${q}">${q.toUpperCase()}</button>`)
            .join('')}
        </div>
      </div>

      <div class="setting-row">
        <div>
          <strong>Max Visual Soldiers (${s.maxSoldiers})</strong>
          <div class="subtitle">Limits rendered sprites while keeping full squad damage</div>
        </div>
        <input type="range" id="set-max-soldiers" min="24" max="150" step="6" value="${s.maxSoldiers}" />
      </div>

      <div class="setting-row">
        <div><strong>Music</strong> (${Math.round(s.musicVolume * 100)}%)</div>
        <div style="display:flex;align-items:center;gap:8px;">
          <input type="range" id="set-music-vol" min="0" max="1" step="0.05" value="${s.musicVolume}" />
          <button class="btn btn-sm ${s.musicEnabled ? 'btn-primary' : 'btn-ghost'}" id="set-music-toggle">${s.musicEnabled ? 'ON' : 'OFF'}</button>
        </div>
      </div>

      <div class="setting-row">
        <div><strong>Sound Effects</strong> (${Math.round(s.sfxVolume * 100)}%)</div>
        <div style="display:flex;align-items:center;gap:8px;">
          <input type="range" id="set-sfx-vol" min="0" max="1" step="0.05" value="${s.sfxVolume}" />
          <button class="btn btn-sm ${s.sfxEnabled ? 'btn-primary' : 'btn-ghost'}" id="set-sfx-toggle">${s.sfxEnabled ? 'ON' : 'OFF'}</button>
        </div>
      </div>

      <div class="setting-row">
        <div>
          <strong>On-Screen Left/Right Touch Buttons</strong>
          <div class="subtitle">Optional arcade steering buttons in addition to drag</div>
        </div>
        <button class="btn btn-sm ${s.showTouchButtons ? 'btn-primary' : 'btn-ghost'}" id="set-touch-toggle">${s.showTouchButtons ? 'SHOWN' : 'HIDDEN'}</button>
      </div>

      <div class="setting-row">
        <div>
          <strong>Performance Debug Overlay</strong>
          <div class="subtitle">Shows FPS, frame time, active pooled entities &amp; draws</div>
        </div>
        <button class="btn btn-sm ${s.showDebug ? 'btn-primary' : 'btn-ghost'}" id="set-debug-toggle">${s.showDebug ? 'ON' : 'OFF'}</button>
      </div>

      <div style="display:flex;justify-content:flex-end;margin-top:10px;">
        <button class="btn btn-sm btn-danger" id="set-reset-save">Reset All Progress</button>
      </div>
    `;

    container.querySelectorAll('[data-qual]').forEach((btn) => {
      btn.addEventListener('click', () => {
        s.quality = btn.getAttribute('data-qual') as QualityLevel;
        this.save.saveSettings();
        this.engine.applySettings();
        this.renderMenu();
      });
    });

    document.getElementById('set-max-soldiers')?.addEventListener('input', (e) => {
      s.maxSoldiers = Number((e.target as HTMLInputElement).value);
      this.save.saveSettings();
      this.engine.applySettings();
    });

    document.getElementById('set-music-vol')?.addEventListener('input', (e) => {
      s.musicVolume = Number((e.target as HTMLInputElement).value);
      this.save.saveSettings();
      this.engine.applySettings();
    });

    document.getElementById('set-sfx-vol')?.addEventListener('input', (e) => {
      s.sfxVolume = Number((e.target as HTMLInputElement).value);
      this.save.saveSettings();
      this.engine.applySettings();
    });

    document.getElementById('set-music-toggle')?.addEventListener('click', () => {
      s.musicEnabled = !s.musicEnabled;
      this.save.saveSettings();
      this.engine.applySettings();
      this.renderMenu();
    });

    document.getElementById('set-sfx-toggle')?.addEventListener('click', () => {
      s.sfxEnabled = !s.sfxEnabled;
      this.save.saveSettings();
      this.engine.applySettings();
      this.renderMenu();
    });

    document.getElementById('set-touch-toggle')?.addEventListener('click', () => {
      s.showTouchButtons = !s.showTouchButtons;
      this.save.saveSettings();
      this.renderMenu();
    });

    document.getElementById('set-debug-toggle')?.addEventListener('click', () => {
      s.showDebug = !s.showDebug;
      this.save.saveSettings();
      this.renderMenu();
    });

    document.getElementById('set-reset-save')?.addEventListener('click', () => {
      if (window.confirm('Reset all coins, unlocked weapons, upgrades, and records?')) {
        this.save.resetProgression();
        this.renderMenu();
      }
    });
  }

  private renderStatsTab(container: HTMLElement, p: ProgressionData): void {
    container.innerHTML = `
      <div class="list-grid">
        <div class="item-card"><span class="subtitle">Best Score</span><strong style="font-size:20px;">${p.bestScore}</strong></div>
        <div class="item-card"><span class="subtitle">Best Endless Distance</span><strong style="font-size:20px;">${p.bestEndlessDistance}m</strong></div>
        <div class="item-card"><span class="subtitle">Total Enemies Defeated</span><strong style="font-size:20px;">${p.totalEnemiesDefeated}</strong></div>
        <div class="item-card"><span class="subtitle">Total Distance</span><strong style="font-size:20px;">${p.totalDistance}m</strong></div>
        <div class="item-card"><span class="subtitle">Bosses Defeated</span><strong style="font-size:20px;">${p.bossesDefeated}</strong></div>
        <div class="item-card"><span class="subtitle">Campaign Cleared</span><strong style="font-size:20px;">Level ${p.highestCampaignCleared}</strong></div>
      </div>
      <div style="margin-top:12px;font-weight:800;font-size:13px;">ACHIEVEMENTS (${p.achievements.length}/${ACHIEVEMENTS.length})</div>
      <div class="list-grid" style="margin-top:8px;">
        ${ACHIEVEMENTS.map((a) => {
          const done = p.achievements.includes(a.id);
          return `
            <div class="item-card ${done ? 'unlocked-ach' : ''}">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <strong>${a.title}</strong>
                <span class="pill" style="font-size:10px;">${done ? 'UNLOCKED' : `+${a.rewardCoins}c`}</span>
              </div>
              <div style="font-size:12px;color:var(--text-muted);">${a.description}</div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  private renderPauseModal(): void {
    if (!this.modalEl) return;
    const seed = this.engine.getCurrentSeed();
    this.modalEl.innerHTML = `
      <div class="panel-card" style="max-width:420px;text-align:center;">
        <h2 style="margin:0;">MISSION PAUSED</h2>
        <div class="subtitle">Map Seed: ${seed}</div>
        <button class="btn btn-primary" id="pause-resume">Resume Battle</button>
        <button class="btn btn-ghost" id="pause-replay-seed">Restart Same Seed</button>
        <button class="btn btn-orange" id="pause-new-map">New Random Map</button>
        <button class="btn btn-ghost" id="pause-menu">Main Menu</button>
      </div>
    `;

    document.getElementById('pause-resume')?.addEventListener('click', () => {
      this.audio.playClick();
      this.engine.resumeGame();
    });
    document.getElementById('pause-replay-seed')?.addEventListener('click', () => {
      this.audio.playClick();
      this.customSeed = seed;
      this.startRun(this.lastSummary?.mode ?? 'campaign', this.save.progression.campaignLevel, seed);
    });
    document.getElementById('pause-new-map')?.addEventListener('click', () => {
      this.audio.playClick();
      this.customSeed = SeededRNG.generateRandomSeed();
      this.startRun(this.lastSummary?.mode ?? 'campaign', this.save.progression.campaignLevel, this.customSeed);
    });
    document.getElementById('pause-menu')?.addEventListener('click', () => {
      this.audio.playClick();
      this.engine.returnToMenu();
    });
  }

  private renderResultModal(victory: boolean): void {
    if (!this.modalEl || !this.lastSummary) return;
    const r = this.lastSummary;
    this.modalEl.innerHTML = `
      <div class="panel-card" style="max-width:480px;text-align:center;">
        <h2 style="margin:0;color:${victory ? '#66bb6a' : '#ef5350'};font-size:28px;">
          ${victory ? 'VICTORY! LEVEL COMPLETE' : 'SQUAD WIPED OUT'}
        </h2>
        <div class="subtitle">
          ${r.mode.toUpperCase()} · ${r.difficulty.toUpperCase()} · SEED ${r.seed}
        </div>
        <div class="list-grid" style="grid-template-columns:1fr 1fr;">
          <div class="item-card"><span class="subtitle">Soldiers Left</span><strong>${r.soldiersRemaining}</strong></div>
          <div class="item-card"><span class="subtitle">Enemies Defeated</span><strong>${r.enemiesDefeated}</strong></div>
          <div class="item-card"><span class="subtitle">Distance</span><strong>${r.distance}m</strong></div>
          <div class="item-card"><span class="subtitle">Coins Earned</span><strong style="color:#ffd54f;">+${r.coinsEarned}</strong></div>
        </div>
        ${
          r.newAchievements.length > 0
            ? `<div class="pill pill-green" style="justify-content:center;">Achievement Unlocked: ${r.newAchievements.map((a) => a.title).join(', ')}</div>`
            : ''
        }
        <div style="display:flex;flex-direction:column;gap:8px;margin-top:6px;">
          ${
            victory && r.mode === 'campaign'
              ? `<button class="btn btn-primary" id="res-next">Next Level (Level ${r.level + 1})</button>`
              : ''
          }
          <button class="btn ${victory ? 'btn-ghost' : 'btn-primary'}" id="res-retry-new">New Random Map</button>
          <button class="btn btn-orange" id="res-replay-seed">Replay Seed (${r.seed})</button>
          <button class="btn btn-ghost" id="res-menu">Main Menu</button>
        </div>
      </div>
    `;

    document.getElementById('res-next')?.addEventListener('click', () => {
      this.customSeed = SeededRNG.generateRandomSeed();
      this.startRun('campaign', r.level + 1, this.customSeed);
    });
    document.getElementById('res-retry-new')?.addEventListener('click', () => {
      this.customSeed = SeededRNG.generateRandomSeed();
      this.startRun(r.mode, r.level, this.customSeed);
    });
    document.getElementById('res-replay-seed')?.addEventListener('click', () => {
      this.customSeed = r.seed;
      this.startRun(r.mode, r.level, r.seed);
    });
    document.getElementById('res-menu')?.addEventListener('click', () => {
      this.engine.returnToMenu();
    });
  }

  private renderPwaBanner(): void {
    if (!this.pwaEl) return;
    if (this.updateHandler) {
      this.pwaEl.innerHTML = `
        <div class="pwa-banner">
          <span style="font-size:13px;font-weight:700;">New update ready!</span>
          <button class="btn btn-sm btn-primary" id="pwa-update-btn">Reload</button>
        </div>
      `;
      document.getElementById('pwa-update-btn')?.addEventListener('click', () => this.updateHandler?.());
      return;
    }

    if (this.installHandler) {
      this.pwaEl.innerHTML = `
        <div class="pwa-banner">
          <span style="font-size:13px;font-weight:700;">Install Army Rush for offline play</span>
          <button class="btn btn-sm btn-orange" id="pwa-install-btn">Install</button>
          <button class="btn btn-sm btn-ghost" id="pwa-dismiss-btn">Later</button>
        </div>
      `;
      document.getElementById('pwa-install-btn')?.addEventListener('click', async () => {
        await this.installHandler?.();
        this.installHandler = null;
        this.pwaEl!.innerHTML = '';
      });
      document.getElementById('pwa-dismiss-btn')?.addEventListener('click', () => {
        this.installHandler = null;
        this.pwaEl!.innerHTML = '';
      });
    }
  }

  private startRun(mode: GameMode, level: number, seed?: string): void {
    this.audio.unlock();
    this.audio.playClick();
    const chosenSeed = seed ?? (this.customSeed.trim() || SeededRNG.generateRandomSeed());
    this.customSeed = chosenSeed;
    this.engine.startNewRun({
      mode,
      level,
      difficulty: this.save.settings.difficulty,
      seed: chosenSeed
    });
  }
}
