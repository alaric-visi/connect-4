import * as THREE from 'three';
import { RAIL } from '../design/geometry';

/**
 * Textures drawn on a canvas at start-up, so the app ships no image files.
 * Drawing units (100 per column) are used to match the 2D machine exactly.
 */

function canvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const element = document.createElement('canvas');
  element.width = width;
  element.height = height;
  const context = element.getContext('2d');
  if (!context) throw new Error('2D canvas unavailable');
  return [element, context];
}

function disc(context: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  context.beginPath();
  context.arc(x, y, r, 0, Math.PI * 2);
  context.fill();
}

/**
 * The rail's perforations as an alpha map: white is metal, black is a hole.
 * Same pattern as the SVG: a large bore every 60 units with small holes around it.
 */
export function perforationTexture(): THREE.CanvasTexture {
  const scale = 2048 / RAIL.width;
  const [element, context] = canvas(2048, Math.round(RAIL.height * scale));
  context.fillStyle = '#fff';
  context.fillRect(0, 0, element.width, element.height);
  context.fillStyle = '#000';
  const h = RAIL.height;
  for (let x = 2; x < RAIL.width + 60; x += 60) {
    const at = (dx: number, dy: number, r: number) => {
      disc(context, (x + dx) * scale, dy * scale, r * scale);
    };
    at(30, h / 2, 13);
    at(30, 11, 3.4);
    at(30, h - 11, 3.4);
    at(9, h / 2, 3.4);
    at(51, h / 2, 3.4);
    at(0, 20, 2.6);
    at(0, h - 20, 2.6);
  }
  const texture = new THREE.CanvasTexture(element);
  texture.colorSpace = THREE.NoColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** The toothed belt inside the rail, seen through the bores. */
export function beltTexture(): THREE.CanvasTexture {
  const [element, context] = canvas(1024, 32);
  context.fillStyle = '#232321';
  context.fillRect(0, 0, element.width, element.height);
  context.fillStyle = '#3b3b38';
  const period = element.width / 108;
  for (let x = 0; x < element.width; x += period) {
    context.fillRect(x + period * 0.2, 4, period * 0.5, element.height - 8);
  }
  const texture = new THREE.CanvasTexture(element);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Fine horizontal ridges, like a 3D-printed part. Used as a bump map. */
export function layerLinesTexture(): THREE.CanvasTexture {
  const [element, context] = canvas(8, 64);
  context.fillStyle = '#808080';
  context.fillRect(0, 0, element.width, element.height);
  context.fillStyle = '#5a5a5a';
  for (let y = 0; y < element.height; y += 4) context.fillRect(0, y, element.width, 1.5);
  const texture = new THREE.CanvasTexture(element);
  texture.colorSpace = THREE.NoColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

/**
 * A soft dark spot for the shadow where the machine meets the table. It's
 * round; the plane it's drawn on stretches it into an ellipse.
 */
export function contactShadowTexture(): THREE.CanvasTexture {
  const [element, context] = canvas(128, 128);
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(0,0,0,0.6)');
  gradient.addColorStop(0.5, 'rgba(0,0,0,0.28)');
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(element);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
