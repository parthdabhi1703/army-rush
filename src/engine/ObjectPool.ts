/**
 * Pre-allocated object pool to prevent GC spikes during intense 60 FPS battles.
 */
export class ObjectPool<T extends { active: boolean }> {
  public readonly items: T[];
  private cursor = 0;

  constructor(capacity: number, factory: () => T) {
    this.items = new Array<T>(capacity);
    for (let i = 0; i < capacity; i++) {
      this.items[i] = factory();
    }
  }

  public acquire(): T {
    const len = this.items.length;
    for (let i = 0; i < len; i++) {
      const idx = (this.cursor + i) % len;
      if (!this.items[idx].active) {
        this.cursor = (idx + 1) % len;
        this.items[idx].active = true;
        return this.items[idx];
      }
    }
    // Pool saturated: recycle oldest slot cleanly instead of allocating
    const recycled = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % len;
    recycled.active = true;
    return recycled;
  }

  public clear(): void {
    for (let i = 0; i < this.items.length; i++) {
      this.items[i].active = false;
    }
    this.cursor = 0;
  }

  public countActive(): number {
    let n = 0;
    for (let i = 0; i < this.items.length; i++) {
      if (this.items[i].active) n++;
    }
    return n;
  }
}
