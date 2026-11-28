export interface InputCallbacks {
  onSpecialAbility: () => void;
  onPauseToggle: () => void;
  onUserGesture: () => void;
}

/**
 * Unified keyboard, mouse-drag, touch-drag, and optional on-screen button input handler.
 * Produces normalized horizontal velocity/target deltas without polluting the game engine with DOM specifics.
 */
export class InputManager {
  private canvas: HTMLCanvasElement;
  private callbacks: InputCallbacks;
  private keyLeft = false;
  private keyRight = false;
  private btnLeft = false;
  private btnRight = false;

  private pointerActive = false;
  private pointerId: number | null = null;
  private lastPointerX = 0;
  private pendingDragDelta = 0; // Normalized [-1..1] screen width delta
  private gameplayActive = false;

  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundPointerDown: (e: PointerEvent) => void;
  private boundPointerMove: (e: PointerEvent) => void;
  private boundPointerUp: (e: PointerEvent) => void;
  private boundTouchMove: (e: TouchEvent) => void;

  constructor(canvas: HTMLCanvasElement, callbacks: InputCallbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    this.boundKeyDown = this.onKeyDown.bind(this);
    this.boundKeyUp = this.onKeyUp.bind(this);
    this.boundPointerDown = this.onPointerDown.bind(this);
    this.boundPointerMove = this.onPointerMove.bind(this);
    this.boundPointerUp = this.onPointerUp.bind(this);
    this.boundTouchMove = this.onTouchMove.bind(this);

    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    this.canvas.addEventListener('pointerdown', this.boundPointerDown);
    window.addEventListener('pointermove', this.boundPointerMove);
    window.addEventListener('pointerup', this.boundPointerUp);
    window.addEventListener('pointercancel', this.boundPointerUp);
    this.canvas.addEventListener('touchmove', this.boundTouchMove, { passive: false });
  }

  public setGameplayActive(active: boolean): void {
    this.gameplayActive = active;
    if (!active) {
      this.pointerActive = false;
      this.pointerId = null;
      this.pendingDragDelta = 0;
      this.keyLeft = false;
      this.keyRight = false;
      this.btnLeft = false;
      this.btnRight = false;
    }
  }

  public setTouchButton(dir: 'left' | 'right', pressed: boolean): void {
    this.callbacks.onUserGesture();
    if (dir === 'left') this.btnLeft = pressed;
    else this.btnRight = pressed;
  }

  public consumeSteering(): { axis: number; dragDelta: number } {
    let axis = 0;
    if (this.keyLeft || this.btnLeft) axis -= 1;
    if (this.keyRight || this.btnRight) axis += 1;
    const dragDelta = this.pendingDragDelta;
    this.pendingDragDelta = 0;
    return { axis, dragDelta };
  }

  private onKeyDown(e: KeyboardEvent): void {
    this.callbacks.onUserGesture();
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
      this.keyLeft = true;
    } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
      this.keyRight = true;
    } else if (e.code === 'Space' && this.gameplayActive) {
      e.preventDefault();
      this.callbacks.onSpecialAbility();
    } else if (e.code === 'Escape') {
      this.callbacks.onPauseToggle();
    }
  }

  private onKeyUp(e: KeyboardEvent): void {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
      this.keyLeft = false;
    } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
      this.keyRight = false;
    }
  }

  private onPointerDown(e: PointerEvent): void {
    this.callbacks.onUserGesture();
    if (!this.gameplayActive) return;
    this.pointerActive = true;
    this.pointerId = e.pointerId;
    this.lastPointerX = e.clientX;
  }

  private onPointerMove(e: PointerEvent): void {
    if (!this.gameplayActive || !this.pointerActive) return;
    if (this.pointerId !== null && e.pointerId !== this.pointerId) return;
    const dx = e.clientX - this.lastPointerX;
    this.lastPointerX = e.clientX;
    const rect = this.canvas.getBoundingClientRect();
    const basis = Math.max(240, Math.min(rect.width, 620));
    this.pendingDragDelta += (dx / basis) * 2.55;
  }

  private onPointerUp(e: PointerEvent): void {
    if (this.pointerId === null || e.pointerId === this.pointerId) {
      this.pointerActive = false;
      this.pointerId = null;
    }
  }

  private onTouchMove(e: TouchEvent): void {
    if (this.gameplayActive) {
      e.preventDefault();
    }
  }

  public destroy(): void {
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    this.canvas.removeEventListener('pointerdown', this.boundPointerDown);
    window.removeEventListener('pointermove', this.boundPointerMove);
    window.removeEventListener('pointerup', this.boundPointerUp);
    window.removeEventListener('pointercancel', this.boundPointerUp);
    this.canvas.removeEventListener('touchmove', this.boundTouchMove);
  }
}
