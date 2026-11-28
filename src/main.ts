import './styles/main.css';
import { AudioManager } from './audio/AudioManager';
import { GameEngine } from './engine/GameEngine';
import { registerPwa } from './pwa/registerSW';
import { SaveSystem } from './save/SaveSystem';
import { UIManager } from './ui/UIManager';

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const uiRoot = document.getElementById('ui-root');
  if (!canvas || !uiRoot) {
    throw new Error('Missing #game-canvas or #ui-root');
  }

  const save = new SaveSystem();
  await save.init();

  const audio = new AudioManager(save.settings);
  let ui: UIManager | null = null;

  const engine = new GameEngine(canvas, save, audio, {
    onHudUpdate: (hud) => ui?.updateHud(hud),
    onPhaseChange: (phase, summary) => ui?.onPhaseChange(phase, summary)
  });

  ui = new UIManager(uiRoot, engine, save, audio);

  registerPwa({
    onInstallAvailable: (trigger) => ui?.setInstallPrompt(trigger),
    onUpdateAvailable: (apply) => ui?.setUpdateAvailable(apply)
  });
}

void bootstrap();
