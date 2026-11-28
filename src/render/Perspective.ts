export interface ProjectedPoint {
  sx: number;
  sy: number;
  scale: number;
  visible: boolean;
}

export class PerspectiveCamera {
  public width = 800;
  public height = 600;
  public horizonY = 100;
  public baseY = 490;
  public centerX = 400;
  public roadBottomHalfWidth = 220;
  public focal = 44;
  public maxViewZ = 155;
  public minViewZ = -14;

  public resize(cssWidth: number, cssHeight: number): void {
    this.width = cssWidth;
    this.height = cssHeight;
    const isLandscape = cssWidth > cssHeight;
    this.horizonY = cssHeight * (isLandscape ? 0.14 : 0.18);
    this.baseY = cssHeight * (isLandscape ? 0.84 : 0.80);
    this.centerX = cssWidth * 0.5;
    // Keep road comfortably framed on both narrow portrait phones and wide desktops
    this.roadBottomHalfWidth = Math.min(cssWidth * 0.42, cssHeight * 0.48, 340);
    this.focal = isLandscape ? 42 : 46;
  }

  public project(worldX: number, worldZ: number, cameraZ: number, out: ProjectedPoint): ProjectedPoint {
    const dz = worldZ - cameraZ;
    if (dz < this.minViewZ || dz > this.maxViewZ) {
      out.visible = false;
      return out;
    }
    const denom = this.focal + dz;
    if (denom <= 4) {
      out.visible = false;
      return out;
    }
    const scale = this.focal / denom;
    out.scale = scale;
    out.sy = this.horizonY + (this.baseY - this.horizonY) * scale;
    out.sx = this.centerX + worldX * this.roadBottomHalfWidth * scale;
    out.visible = true;
    return out;
  }

  public roadHalfWidthAtZ(dz: number): number {
    const denom = Math.max(4, this.focal + dz);
    return this.roadBottomHalfWidth * (this.focal / denom);
  }
}
