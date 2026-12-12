/**
 * Camera framing. The layout decides where the machine goes (a box in the
 * scene, in CSS pixels); this works out how far away a perspective camera must
 * stand, and how far to shift its picture, so the machine fills that box.
 *
 * The camera's picture is shifted with Three.js's view offset rather than by
 * moving the camera, so the machine is seen straight on wherever the box is.
 */

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface Box extends Size {
  readonly x: number;
  readonly y: number;
}

export interface Framing {
  /** Distance from the camera to the framed region's centre, in world units. */
  readonly distance: number;
  /** View offset in pixels: pass to camera.setViewOffset(width, height, offsetX, offsetY, width, height). */
  readonly offsetX: number;
  readonly offsetY: number;
  /** World units per CSS pixel at the framed region's depth. */
  readonly unitsPerPixel: number;
}

/**
 * @param viewport the canvas, in CSS pixels
 * @param target where the framed region should appear, in the canvas's pixels
 * @param region the world-space size to fit into `target`
 * @param fovDegrees the camera's vertical field of view
 */
export function frameRegion(
  viewport: Size,
  target: Box,
  region: Size,
  fovDegrees: number,
): Framing {
  const halfTan = Math.tan((fovDegrees * Math.PI) / 360);
  // World units per pixel needed to fit each dimension; the larger one wins.
  const unitsPerPixel = Math.max(region.height / target.height, region.width / target.width);
  // At distance d the viewport shows 2·d·tan(fov/2) world units over its height.
  const distance = (unitsPerPixel * viewport.height) / (2 * halfTan);
  return {
    distance,
    offsetX: viewport.width / 2 - (target.x + target.width / 2),
    offsetY: viewport.height / 2 - (target.y + target.height / 2),
    unitsPerPixel,
  };
}
