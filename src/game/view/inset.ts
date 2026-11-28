import * as THREE from 'three';
import type { CamMode } from './camera';
import type { Rect } from './course';

/**
 * The small top view laid over the handler and dog views (owner 2026-11-27): the whole pasture from straight above,
 * north up, at the top middle of the stage, so the player down among the sheep still sees where everything is.
 * The box is a DOM element (game.css `#top-inset` places and sizes it, and shows it in those two views only); the
 * scene is drawn a second time into the part of the canvas under it. Its shape is the pasture's.
 */
export const insetShown = (mode: CamMode): boolean => mode === 'handler' || mode === 'dog';

const FOV = 30;

/** How high straight over the middle of `b` a camera of `fovDeg` and `aspect` sees all of it, with a little margin. Pure, so it is tested. */
export function insetHeight(b: Rect, fovDeg: number, aspect: number): number {
  const tanH = Math.tan(((fovDeg / 2) * Math.PI) / 180);
  return Math.max((b.y1 - b.y0) / 2 / tanH, (b.x1 - b.x0) / 2 / (tanH * Math.max(aspect, 0.01))) * 1.02;
}

export class TopInset {
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 8, 24000);
  readonly box: HTMLElement;
  private shape = '';

  constructor(stage: HTMLElement, canvas: HTMLElement) {
    this.box = stage.ownerDocument.createElement('div');
    this.box.id = 'top-inset';
    this.box.setAttribute('aria-hidden', 'true');
    canvas.after(this.box);
    this.camera.up.set(0, 0, -1);
  }

  /** Draw it, after the main picture. Leaves the renderer's viewport as it found it: the whole canvas. */
  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, bounds: Rect, canvas: HTMLElement): void {
    const w = bounds.x1 - bounds.x0;
    const h = bounds.y1 - bounds.y0;
    const shape = `${Math.round(w)} / ${Math.round(h)}`;
    if (shape !== this.shape) this.box.style.aspectRatio = this.shape = shape;
    const r = this.box.getBoundingClientRect();
    const c = canvas.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    const cx = (bounds.x0 + bounds.x1) / 2;
    const cz = (bounds.y0 + bounds.y1) / 2;
    this.camera.aspect = r.width / r.height;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(cx, insetHeight(bounds, FOV, this.camera.aspect), cz);
    this.camera.lookAt(cx, 0, cz);
    const x = r.left - c.left;
    const y = c.bottom - r.bottom; // WebGL counts up from the foot
    const shadows = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false; // the sun has not moved since the main picture: its shadow map is not drawn again
    renderer.setViewport(x, y, r.width, r.height);
    renderer.setScissor(x, y, r.width, r.height);
    renderer.setScissorTest(true);
    renderer.render(scene, this.camera);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, c.width, c.height);
    renderer.shadowMap.autoUpdate = shadows;
  }
}
