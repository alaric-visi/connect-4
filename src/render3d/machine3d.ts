import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COLUMNS, ROWS, cellIndex } from '../engine';
import type { Coord, Player } from '../engine';
import { BOARD_MARGIN, PITCH } from '../design/geometry';
import type { Point, Rect } from '../design/geometry';
import type {
  DropMove,
  MachinePart,
  MachineSound,
  MachineState,
  MachineView,
} from '../design/machineView';
import { colour } from '../design/tokens';
import { prefersReducedMotion } from '../ui/dom';
import { frameRegion } from './framing';
import {
  beltTexture,
  contactShadowTexture,
  layerLinesTexture,
  perforationTexture,
} from './textures';
import { DEPTH, FRAME, SIZE, columnWorldX, rowWorldY } from './world';

/**
 * The machine from Figure 1 in 3D, laid out from the same geometry as the flat
 * drawing so the approved layout and labels carry over.
 *
 * It renders only when something changes or moves. The canvas covers the whole
 * scene with a transparent background, so the wall and table stay CSS, and the
 * camera is framed to put the machine in the layout's machine box.
 */

const FOV = 22;
/** The camera looks down slightly, as in the photo, so tops and recesses show. */
const TILT = THREE.MathUtils.degToRad(6);
/** Gravity for a falling disc, in columns per second squared. */
const GRAVITY = 150;
const BOUNCE = 0.28;
/** Impact speed of a disc falling the full height: the loudest landing. */
const IMPACT = Math.sqrt(2 * GRAVITY * (SIZE.carriage.bottom + 0.1 - rowWorldY(0)));
/** Carriage spring: stiff and critically damped, so it never overshoots a column. */
const SPRING = 190;
const DAMPING = 2 * Math.sqrt(SPRING);

function standard(hex: string, roughness: number, metalness = 0): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: hex, roughness, metalness });
}

interface Fall {
  readonly mesh: THREE.Object3D;
  readonly target: number;
  velocity: number;
  bounces: number;
  readonly done: () => void;
}

export class WebGLMachine implements MachineView {
  readonly kind = 'webgl';
  readonly fillsScene = true;
  readonly element: HTMLCanvasElement;
  onMotion: (() => void) | null = null;
  /** Called if the graphics context is lost, so the scene can fall back to the drawing. */
  onLost: (() => void) | null = null;
  onSound: ((sound: MachineSound) => void) | null = null;
  /** The column the carriage last ticked past, for the stepping sound. */
  #stepColumn = 3;

  readonly #renderer: THREE.WebGLRenderer;
  readonly #scene = new THREE.Scene();
  readonly #camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 400);
  readonly #disposables: { dispose(): void }[] = [];

  readonly #carriage = new THREE.Group();
  readonly #discLayer = new THREE.Group();
  readonly #discGeometry: Record<Player, THREE.BufferGeometry>;
  readonly #discMaterials: Record<Player, THREE.Material[]>;
  readonly #discs = new Map<number, { mesh: THREE.Mesh; player: Player }>();
  readonly #lastDot: THREE.Mesh;
  readonly #dotMaterials: Record<Player, THREE.Material>;
  readonly #windowDiscs: THREE.Mesh[] = [];
  readonly #hopperDisc: THREE.Mesh;
  readonly #nextMaterials: Record<Player, THREE.Material>;

  #carriageX = 0;
  #carriageVelocity = 0;
  #carriageTarget = 0;
  #requestedColumn = 3;
  #dropping = false;
  #arrival: (() => void) | null = null;
  #fall: Fall | null = null;
  #frame = 0;
  #lastTime = 0;
  #size = { width: 1, height: 1 };
  #layoutKey = '';

  constructor() {
    this.#renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.element = this.#renderer.domElement;
    this.element.classList.add('scene__canvas');
    this.element.setAttribute('aria-hidden', 'true');
    this.#renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.#renderer.setClearColor(0x000000, 0);
    this.#renderer.toneMapping = THREE.NeutralToneMapping;
    this.#renderer.toneMappingExposure = 1;
    this.#renderer.shadowMap.enabled = true;
    this.#renderer.shadowMap.type = THREE.PCFShadowMap;

    this.element.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      cancelAnimationFrame(this.#frame);
      this.#frame = 0;
      this.onLost?.();
    });

    this.#lights();
    this.#buildBoard();
    this.#buildFrame();
    this.#buildRail();
    this.#buildCarriage();
    this.#buildFloor();

    // Discs: shared geometry and materials per player.
    this.#discGeometry = { 1: this.#discGeometryFor(1), 2: this.#discGeometryFor(2) };
    this.#discMaterials = {
      1: [
        standard(colour.discLight, 0.42),
        standard(colour.discLightRim, 0.45),
        standard('#dddcd6', 0.5),
      ],
      2: [
        standard(colour.discDark, 0.45),
        standard(colour.discDarkRim, 0.4),
        standard(colour.discDarkRidge, 0.45),
      ],
    };
    this.#scene.add(this.#discLayer);

    this.#dotMaterials = { 1: standard(colour.ink, 0.6), 2: standard(colour.discLight, 0.5) };
    const dot = new THREE.CylinderGeometry(0.055, 0.055, 0.01, 24).rotateX(Math.PI / 2);
    this.#lastDot = new THREE.Mesh(dot, this.#dotMaterials[1]);
    this.#lastDot.visible = false;
    this.#scene.add(this.#lastDot);

    this.#nextMaterials = {
      1: standard(colour.discLight, 0.45),
      2: standard(colour.discDark, 0.45),
    };
    // A disc lying flat in the top of the dispenser: whose turn it is.
    const hopper = new THREE.CylinderGeometry(
      SIZE.tube.radius - 0.05,
      SIZE.tube.radius - 0.05,
      0.08,
      40,
    );
    this.#hopperDisc = new THREE.Mesh(hopper, this.#nextMaterials[1]);
    this.#hopperDisc.position.set(0, SIZE.tube.top - 0.12, DEPTH.disc.centre);
    this.#carriage.add(this.#hopperDisc);

    this.#track(dot, hopper, this.#discGeometry[1], this.#discGeometry[2]);
    this.#track(...this.#discMaterials[1], ...this.#discMaterials[2]);
    this.#track(
      this.#dotMaterials[1],
      this.#dotMaterials[2],
      this.#nextMaterials[1],
      this.#nextMaterials[2],
    );

    this.#carriageX = columnWorldX(3);
    this.#carriageTarget = this.#carriageX;
    this.#placeCarriage();
  }

  // ------------------------------------------------------------ Building

  #track(...items: { dispose(): void }[]): void {
    this.#disposables.push(...items);
  }

  #mesh(
    geometry: THREE.BufferGeometry,
    material: THREE.Material | THREE.Material[],
    parent: THREE.Object3D = this.#scene,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    this.#track(geometry);
    return mesh;
  }

  #lights(): void {
    const pmrem = new THREE.PMREMGenerator(this.#renderer);
    const room = new RoomEnvironment();
    const environment = pmrem.fromScene(room, 0.04).texture;
    this.#scene.environment = environment;
    this.#scene.environmentIntensity = 0.32;
    room.dispose();
    pmrem.dispose();
    this.#track(environment);

    this.#scene.add(new THREE.HemisphereLight(0xffffff, 0x3a3a38, 0.55));

    // Key light from the upper left, as in the photo.
    const key = new THREE.DirectionalLight(0xffffff, 2.3);
    key.position.set(-6, 15, 11);
    key.target.position.set(0, 4.5, -0.2);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -7.5;
    key.shadow.camera.right = 7.5;
    key.shadow.camera.top = 7.5;
    key.shadow.camera.bottom = -7.5;
    key.shadow.camera.near = 2;
    key.shadow.camera.far = 40;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 3;
    this.#scene.add(key, key.target);

    const fill = new THREE.DirectionalLight(0xffffff, 0.55);
    fill.position.set(7, 4, 8);
    this.#scene.add(fill);
  }

  #buildBoard(): void {
    const { left, right, top, bottom } = SIZE.board;
    const width = right - left;
    const height = top - bottom;
    const boardMat = standard(colour.board, 0.55);
    const backMat = standard('#0a0a09', 0.9);
    this.#track(boardMat, backMat);

    // Front plate: a rounded rectangle with 42 holes, extruded.
    const shape = new THREE.Shape();
    const r = 0.05;
    shape.moveTo(left + r, bottom);
    shape.lineTo(right - r, bottom);
    shape.quadraticCurveTo(right, bottom, right, bottom + r);
    shape.lineTo(right, top - r);
    shape.quadraticCurveTo(right, top, right - r, top);
    shape.lineTo(left + r, top);
    shape.quadraticCurveTo(left, top, left, top - r);
    shape.lineTo(left, bottom + r);
    shape.quadraticCurveTo(left, bottom, left + r, bottom);
    for (let col = 0; col < COLUMNS; col++) {
      for (let row = 0; row < ROWS; row++) {
        const hole = new THREE.Path();
        hole.absarc(columnWorldX(col), rowWorldY(row), SIZE.holeR, 0, Math.PI * 2, true);
        shape.holes.push(hole);
      }
    }
    const bevel = 0.008;
    const thickness = DEPTH.front.front - DEPTH.front.back;
    const front = new THREE.ExtrudeGeometry(shape, {
      depth: thickness - 2 * bevel,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 2,
      curveSegments: 40,
    });
    const frontMesh = this.#mesh(front, boardMat);
    frontMesh.position.z = DEPTH.front.front - (thickness - bevel);

    // The dark back the holes look onto.
    const back = new THREE.BoxGeometry(width, height, DEPTH.back.front - DEPTH.back.back);
    const backMesh = this.#mesh(back, backMat);
    backMesh.position.set(0, (top + bottom) / 2, (DEPTH.back.front + DEPTH.back.back) / 2);

    // Side strips closing the gap between the plates.
    const gap = DEPTH.front.back - DEPTH.back.front;
    const side = new THREE.BoxGeometry(0.06, height, gap);
    for (const x of [left + 0.03, right - 0.03]) {
      const mesh = this.#mesh(side.clone(), boardMat);
      mesh.position.set(x, (top + bottom) / 2, (DEPTH.front.back + DEPTH.back.front) / 2);
    }
    side.dispose();
  }

  #buildFrame(): void {
    const black = standard(colour.carriage, 0.5);
    const tray = standard('#181817', 0.6);
    const screw = standard('#8d8d88', 0.35, 0.8);
    this.#track(black, tray, screw);

    // Uprights holding the rail and board.
    const postTop = SIZE.rail.bottom + 0.06;
    const postBottom = SIZE.board.bottom - 0.08;
    const post = new THREE.BoxGeometry(
      0.26,
      postTop - postBottom,
      DEPTH.post.front - DEPTH.post.back,
    );
    const screwGeometry = new THREE.CylinderGeometry(0.04, 0.04, 0.02, 16).rotateX(Math.PI / 2);
    this.#track(screwGeometry);
    for (const side of [-1, 1]) {
      const x = side * (SIZE.board.right + 0.23);
      const mesh = this.#mesh(post.clone(), black);
      mesh.position.set(x, (postTop + postBottom) / 2, (DEPTH.post.front + DEPTH.post.back) / 2);
      for (const y of [6.3, 5.8, 2.3, 1.8]) {
        const s = new THREE.Mesh(screwGeometry, screw);
        s.position.set(x, y, DEPTH.post.front + 0.01);
        this.#scene.add(s);
      }
    }
    post.dispose();

    // The tray under the board.
    const { left, right, top, bottom } = SIZE.base;
    const base = new RoundedBoxGeometry(
      right - left,
      top - bottom,
      DEPTH.base.front - DEPTH.base.back,
      2,
      0.04,
    );
    const baseMesh = this.#mesh(base, tray);
    baseMesh.position.set(0, (top + bottom) / 2, (DEPTH.base.front + DEPTH.base.back) / 2);

    // Feet: splayed uprights with a skid along the table, as in the photo.
    for (const side of [-1, 1]) {
      const footTop = bottom + 0.04;
      const shape = new THREE.Shape();
      shape.moveTo(0, footTop);
      shape.lineTo(0.2, footTop);
      shape.lineTo(0.5, 0.08);
      shape.lineTo(0.64, 0.08);
      shape.lineTo(0.64, 0);
      shape.lineTo(-0.28, 0);
      shape.lineTo(-0.28, 0.08);
      shape.lineTo(-0.14, 0.08);
      shape.lineTo(0, footTop);
      const foot = new THREE.ExtrudeGeometry(shape, { depth: 0.14, bevelEnabled: false });
      const mesh = this.#mesh(foot, black);
      mesh.scale.x = -side;
      mesh.position.set(side * (SIZE.base.right - 0.1), 0, -0.25);
      const skid = new THREE.BoxGeometry(0.16, 0.07, 1.7);
      const skidMesh = this.#mesh(skid, black);
      skidMesh.position.set(side * (SIZE.base.right - 0.05), 0.035, -0.16);
    }
  }

  #buildRail(): void {
    const { left, right, top, bottom } = SIZE.rail;
    const depth = DEPTH.rail.front - DEPTH.rail.back;
    const perforation = perforationTexture();
    const aluminium = new THREE.MeshStandardMaterial({
      color: colour.rail,
      roughness: 0.38,
      metalness: 0.75,
    });
    const face = new THREE.MeshStandardMaterial({
      color: colour.rail,
      roughness: 0.36,
      metalness: 0.75,
      alphaMap: perforation,
      alphaTest: 0.5,
      side: THREE.DoubleSide,
    });
    const inside = new THREE.MeshStandardMaterial({
      color: '#2d2d2b',
      roughness: 0.8,
      side: THREE.DoubleSide,
    });
    this.#track(perforation, aluminium, face, inside);

    // Box faces: +x, -x, +y, -y, +z (front, perforated), -z (back, seen from inside).
    const rail = new THREE.BoxGeometry(right - left, top - bottom, depth);
    const mesh = this.#mesh(rail, [aluminium, aluminium, aluminium, aluminium, face, inside]);
    mesh.position.set(
      (left + right) / 2,
      (top + bottom) / 2,
      (DEPTH.rail.front + DEPTH.rail.back) / 2,
    );

    // The belt runs inside the channel.
    const teeth = beltTexture();
    teeth.wrapS = THREE.RepeatWrapping;
    const belt = new THREE.MeshStandardMaterial({ map: teeth, roughness: 0.85 });
    this.#track(teeth, belt);
    const beltGeometry = new THREE.BoxGeometry(
      SIZE.belt.width,
      SIZE.belt.top - SIZE.belt.bottom,
      0.05,
    );
    const beltMesh = this.#mesh(beltGeometry, belt);
    beltMesh.position.set(0, (SIZE.belt.top + SIZE.belt.bottom) / 2, DEPTH.disc.centre);
  }

  #buildCarriage(): void {
    const black = standard(colour.carriage, 0.48);
    const plateMat = standard('#6a6a67', 0.4, 0.6);
    const bolt = standard('#8d8d88', 0.3, 0.85);
    const layers = layerLinesTexture();
    layers.repeat.set(1, 26);
    const tube = new THREE.MeshStandardMaterial({
      color: colour.tube,
      roughness: 0.72,
      bumpMap: layers,
      bumpScale: 1.2,
      side: THREE.DoubleSide,
    });
    const slot = standard('#0d0d0c', 0.9);
    this.#track(black, plateMat, bolt, layers, tube, slot);

    const z = DEPTH.disc.centre;
    const block = new RoundedBoxGeometry(
      SIZE.carriage.width,
      SIZE.carriage.top - SIZE.carriage.bottom,
      DEPTH.carriage.front - DEPTH.carriage.back,
      2,
      0.03,
    );
    const blockMesh = this.#mesh(block, black, this.#carriage);
    blockMesh.position.set(
      0,
      (SIZE.carriage.top + SIZE.carriage.bottom) / 2,
      (DEPTH.carriage.front + DEPTH.carriage.back) / 2,
    );

    const plate = new RoundedBoxGeometry(
      SIZE.plate.width,
      SIZE.plate.top - SIZE.plate.bottom,
      DEPTH.plate.front - DEPTH.plate.back,
      2,
      0.02,
    );
    const plateMesh = this.#mesh(plate, plateMat, this.#carriage);
    plateMesh.position.set(
      0,
      (SIZE.plate.top + SIZE.plate.bottom) / 2,
      (DEPTH.plate.front + DEPTH.plate.back) / 2,
    );
    const boltGeometry = new THREE.CylinderGeometry(0.045, 0.045, 0.03, 16);
    for (const x of [-0.65, 0.65]) {
      const mesh = this.#mesh(boltGeometry.clone(), bolt, this.#carriage);
      mesh.position.set(x, SIZE.plate.top + 0.015, DEPTH.plate.front - 0.12);
    }
    boltGeometry.dispose();

    // The dispenser: an open-topped tube with a slot near the bottom.
    const height = SIZE.tube.top - SIZE.tube.bottom;
    const tubeGeometry = new THREE.CylinderGeometry(
      SIZE.tube.radius,
      SIZE.tube.radius,
      height,
      48,
      1,
      true,
    );
    const tubeMesh = this.#mesh(tubeGeometry, tube, this.#carriage);
    tubeMesh.position.set(0, (SIZE.tube.top + SIZE.tube.bottom) / 2, z);
    const rim = new THREE.TorusGeometry(SIZE.tube.radius - 0.02, 0.025, 8, 48).rotateX(Math.PI / 2);
    const rimMesh = this.#mesh(rim, tube, this.#carriage);
    rimMesh.position.set(0, SIZE.tube.top, z);

    // The window, with the next disc showing edge-on.
    const windowHeight = 0.3;
    const windowY = SIZE.tube.bottom + 0.16 + windowHeight / 2;
    const frame = new RoundedBoxGeometry(0.48, windowHeight, 0.05, 2, 0.02);
    const frameMesh = this.#mesh(frame, slot, this.#carriage);
    frameMesh.position.set(0, windowY, z + SIZE.tube.radius - 0.005);
    const edge = new RoundedBoxGeometry(0.4, 0.085, 0.03, 2, 0.04);
    this.#track(edge);
    for (const dy of [-0.06, 0.06]) {
      const mesh = new THREE.Mesh(edge, slot);
      mesh.position.set(0, windowY + dy, z + SIZE.tube.radius + 0.018);
      this.#carriage.add(mesh);
      this.#windowDiscs.push(mesh);
    }

    this.#scene.add(this.#carriage);
  }

  #buildFloor(): void {
    // Soft contact shadow under the machine.
    const blob = contactShadowTexture();
    const blobMaterial = new THREE.MeshBasicMaterial({
      map: blob,
      transparent: true,
      depthWrite: false,
    });
    const blobGeometry = new THREE.PlaneGeometry(10.5, 2.4).rotateX(-Math.PI / 2);
    this.#track(blob, blobMaterial, blobGeometry);
    const blobMesh = new THREE.Mesh(blobGeometry, blobMaterial);
    blobMesh.position.set(0, 0.002, -0.15);
    blobMesh.renderOrder = -1;
    this.#scene.add(blobMesh);

    // Catches the key light's shadow on the table, just around the machine.
    const catcher = new THREE.ShadowMaterial({ opacity: 0.22 });
    const catcherGeometry = new THREE.PlaneGeometry(14, 2.6).rotateX(-Math.PI / 2);
    this.#track(catcher, catcherGeometry);
    const catcherMesh = new THREE.Mesh(catcherGeometry, catcher);
    catcherMesh.position.set(0, 0.001, 0.4);
    catcherMesh.receiveShadow = true;
    this.#scene.add(catcherMesh);
  }

  #discGeometryFor(player: Player): THREE.BufferGeometry {
    const t = DEPTH.disc.thickness;
    const body = new THREE.CylinderGeometry(SIZE.discR, SIZE.discR, t, 56).rotateX(Math.PI / 2);
    const ring = (radius: number, tube: number) =>
      new THREE.TorusGeometry(radius, tube, 10, 56).translate(0, 0, t / 2);
    // Light: smooth with one fine ring. Dark: a pale rim and two raised ridges.
    const parts =
      player === 1
        ? [body, ring(SIZE.holeR - 0.035, 0.02), ring(SIZE.holeR * 0.6, 0.007)]
        : [
            body,
            ring(SIZE.holeR - 0.035, 0.024),
            ring(SIZE.holeR * 0.7, 0.016),
            ring(SIZE.holeR * 0.42, 0.016),
          ];
    // One group per part: 0 body, 1 rim, 2+ rings (all drawn with material 2).
    const merged = mergeGeometries(parts, true);
    for (const group of merged.groups) group.materialIndex = Math.min(group.materialIndex ?? 0, 2);
    for (const part of parts) part.dispose();
    return merged;
  }

  // ------------------------------------------------------------ State

  render(state: MachineState): void {
    // Discs: add new ones, replace changed ones, remove the rest.
    const seen = new Set<number>();
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLUMNS; col++) {
        const index = cellIndex(col, row);
        const cell = state.cells[index] ?? 0;
        if (cell === 0) continue;
        seen.add(index);
        const existing = this.#discs.get(index);
        if (existing?.player === cell) continue;
        if (existing) this.#discLayer.remove(existing.mesh);
        const mesh = new THREE.Mesh(this.#discGeometry[cell], this.#discMaterials[cell]);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.position.set(columnWorldX(col), rowWorldY(row), DEPTH.disc.centre);
        this.#discLayer.add(mesh);
        this.#discs.set(index, { mesh, player: cell });
      }
    }
    for (const [index, disc] of this.#discs) {
      if (seen.has(index)) continue;
      this.#discLayer.remove(disc.mesh);
      this.#discs.delete(index);
      if (this.#fall?.mesh === disc.mesh) this.#finishFall();
    }

    // The last move's centre dot.
    const last = state.lastMove;
    const lastDisc = last ? this.#discs.get(cellIndex(last.col, last.row)) : undefined;
    this.#lastDot.visible = Boolean(lastDisc);
    if (last && lastDisc) {
      this.#lastDot.material = this.#dotMaterials[lastDisc.player];
      this.#lastDot.position.set(
        columnWorldX(last.col),
        rowWorldY(last.row),
        DEPTH.disc.centre + DEPTH.disc.thickness / 2 + 0.006,
      );
      this.#lastDot.visible = lastDisc.mesh.visible && this.#fall?.mesh !== lastDisc.mesh;
    }

    // Whose disc is next, in the window and the top of the tube.
    const next = state.nextPlayer;
    for (const mesh of this.#windowDiscs) {
      mesh.visible = next !== null;
      if (next !== null) mesh.material = this.#nextMaterials[next];
    }
    this.#hopperDisc.visible = next !== null;
    if (next !== null) this.#hopperDisc.material = this.#nextMaterials[next];

    this.#requestedColumn = state.carriageColumn;
    if (!this.#dropping) this.#moveCarriageTo(state.carriageColumn);
    this.#invalidate();
  }

  drop(move: DropMove): Promise<void> {
    const disc = this.#discs.get(cellIndex(move.col, move.row));
    if (!disc || prefersReducedMotion()) {
      this.#snapCarriage(move.col);
      this.#invalidate();
      this.onSound?.({ kind: 'land', strength: 0.8 });
      return Promise.resolve();
    }
    this.#finishFall();
    this.#dropping = true;
    disc.mesh.visible = false;
    this.#lastDot.visible = false;

    return new Promise<void>((resolve) => {
      const release = () => {
        this.onSound?.({ kind: 'release' });
        disc.mesh.visible = true;
        disc.mesh.position.y = SIZE.carriage.bottom + 0.1;
        this.#fall = {
          mesh: disc.mesh,
          target: rowWorldY(move.row),
          velocity: 0,
          bounces: 0,
          done: () => {
            this.#dropping = false;
            this.#lastDot.visible = true;
            this.#moveCarriageTo(this.#requestedColumn);
            resolve();
          },
        };
        this.#invalidate();
      };
      this.#moveCarriageTo(move.col);
      if (Math.abs(this.#carriageX - this.#carriageTarget) < 0.01) release();
      else this.#arrival = release;
      this.#invalidate();
    });
  }

  #moveCarriageTo(col: number): void {
    const target = columnWorldX(Math.min(COLUMNS - 1, Math.max(0, col)));
    if (target === this.#carriageTarget) return;
    this.#carriageTarget = target;
    if (prefersReducedMotion()) this.#snapCarriage(col);
    this.#invalidate();
  }

  #snapCarriage(col: number): void {
    this.#carriageTarget = columnWorldX(col);
    this.#carriageX = this.#carriageTarget;
    this.#carriageVelocity = 0;
    this.#placeCarriage();
    this.onMotion?.();
  }

  #placeCarriage(): void {
    this.#carriage.position.x = this.#carriageX;
    // A tick each time the carriage passes a column.
    const column = Math.round(this.#carriageX - columnWorldX(0));
    if (column !== this.#stepColumn) {
      this.#stepColumn = column;
      this.onSound?.({ kind: 'step' });
    }
  }

  #finishFall(): void {
    const fall = this.#fall;
    if (!fall) return;
    this.#fall = null;
    fall.mesh.position.y = fall.target;
    fall.done();
  }

  // ------------------------------------------------------------ Frames

  #invalidate(): void {
    if (this.#frame) return;
    this.#lastTime = performance.now();
    this.#frame = requestAnimationFrame(this.#tick);
  }

  readonly #tick = (time: number): void => {
    const dt = Math.min(0.05, Math.max(0, (time - this.#lastTime) / 1000));
    this.#lastTime = time;
    const busy = this.#step(dt);
    this.#renderer.render(this.#scene, this.#camera);
    this.#frame = busy ? requestAnimationFrame(this.#tick) : 0;
  };

  /** Advances motion by `dt` seconds. Returns whether anything is still moving. */
  #step(dt: number): boolean {
    let busy = false;

    const distance = this.#carriageTarget - this.#carriageX;
    if (Math.abs(distance) > 0.0005 || Math.abs(this.#carriageVelocity) > 0.001) {
      // Integrate in small steps so the spring stays stable at low frame rates.
      const steps = Math.ceil(dt / 0.008);
      const h = dt / steps;
      for (let i = 0; i < steps; i++) {
        const acceleration =
          SPRING * (this.#carriageTarget - this.#carriageX) - DAMPING * this.#carriageVelocity;
        this.#carriageVelocity += acceleration * h;
        this.#carriageX += this.#carriageVelocity * h;
      }
      if (
        Math.abs(this.#carriageTarget - this.#carriageX) < 0.0005 &&
        Math.abs(this.#carriageVelocity) < 0.001
      ) {
        this.#carriageX = this.#carriageTarget;
        this.#carriageVelocity = 0;
      }
      this.#placeCarriage();
      this.onMotion?.();
      busy = true;
    }
    if (this.#arrival && Math.abs(this.#carriageTarget - this.#carriageX) < 0.01) {
      const arrival = this.#arrival;
      this.#arrival = null;
      arrival();
    }

    const fall = this.#fall;
    if (fall) {
      busy = true;
      fall.velocity -= GRAVITY * dt;
      fall.mesh.position.y += fall.velocity * dt;
      if (fall.mesh.position.y <= fall.target) {
        fall.mesh.position.y = fall.target;
        if (-fall.velocity > 1) {
          this.onSound?.({ kind: 'land', strength: Math.min(1, -fall.velocity / IMPACT) });
        }
        if (fall.bounces < 2 && Math.abs(fall.velocity) > 2) {
          fall.velocity = -fall.velocity * BOUNCE;
          fall.bounces += 1;
        } else {
          this.#finishFall();
        }
      }
    }
    return busy || this.#arrival !== null;
  }

  // ------------------------------------------------------------ Layout

  layout(scene: { readonly width: number; readonly height: number }, box: Rect): void {
    const width = Math.max(1, Math.round(scene.width));
    const height = Math.max(1, Math.round(scene.height));
    // The scene lays out on every render. Setting a canvas's size, even to the
    // same value, throws away and reallocates its drawing buffer, so only do the
    // work when the size or the framing has actually changed.
    const key = [width, height, box.x, box.y, box.width, box.height]
      .map((n) => Math.round(n * 4))
      .join(',');
    if (key === this.#layoutKey) return;
    this.#layoutKey = key;
    this.#size = { width, height };
    this.#renderer.setSize(width, height, false);
    const framing = frameRegion({ width, height }, box, FRAME, FOV);
    const target = new THREE.Vector3(FRAME.centre.x, FRAME.centre.y, FRAME.centre.z);
    this.#camera.aspect = width / height;
    this.#camera.position.set(
      target.x,
      target.y + Math.sin(TILT) * framing.distance,
      target.z + Math.cos(TILT) * framing.distance,
    );
    this.#camera.lookAt(target);
    this.#camera.near = Math.max(0.5, framing.distance - 40);
    this.#camera.far = framing.distance + 40;
    this.#camera.setViewOffset(width, height, framing.offsetX, framing.offsetY, width, height);
    this.#camera.updateProjectionMatrix();
    // Projections (labels, column buttons) are worked out straight after this,
    // before the next frame would update the camera's world matrix.
    this.#camera.updateMatrixWorld();
    this.#invalidate();
  }

  #project(x: number, y: number, z: number): Point {
    const v = new THREE.Vector3(x, y, z).project(this.#camera);
    const rect = this.element.getBoundingClientRect();
    return {
      x: rect.left + ((v.x + 1) / 2) * rect.width,
      y: rect.top + ((1 - v.y) / 2) * rect.height,
    };
  }

  #boxRect(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Rect {
    const points: Point[] = [];
    for (const x of [x0, x1])
      for (const y of [y0, y1]) for (const z of [z0, z1]) points.push(this.#project(x, y, z));
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const left = Math.min(...xs);
    const top = Math.min(...ys);
    return { x: left, y: top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
  }

  partRect(part: MachinePart): Rect {
    const x = this.#carriageX;
    switch (part) {
      case 'rail': {
        const { left, right, top, bottom } = SIZE.rail;
        return this.#boxRect(left, right, bottom, top, DEPTH.rail.front, DEPTH.rail.front);
      }
      case 'board': {
        const { left, right, top, bottom } = SIZE.board;
        return this.#boxRect(left, right, bottom, top, 0, 0);
      }
      case 'carriage':
        return this.#boxRect(
          x - SIZE.carriage.width / 2,
          x + SIZE.carriage.width / 2,
          SIZE.carriage.bottom,
          SIZE.carriage.top,
          DEPTH.carriage.front,
          DEPTH.carriage.front,
        );
      case 'dispenser':
        return this.#boxRect(
          x - SIZE.plate.width / 2,
          x + SIZE.plate.width / 2,
          SIZE.plate.bottom,
          SIZE.tube.top,
          DEPTH.disc.centre + SIZE.tube.radius,
          DEPTH.disc.centre + SIZE.tube.radius,
        );
    }
  }

  columnRect(col: number): Rect {
    const x = columnWorldX(col);
    const inset = 0.03;
    const margin = (BOARD_MARGIN - 9) / PITCH;
    return this.#boxRect(
      x - 0.5 + inset,
      x + 0.5 - inset,
      SIZE.board.bottom + margin,
      SIZE.board.top - margin,
      0,
      0,
    );
  }

  cellPoint(cell: Coord): Point {
    return this.#project(
      columnWorldX(cell.col),
      rowWorldY(cell.row),
      DEPTH.disc.centre + DEPTH.disc.thickness / 2,
    );
  }

  unitsToClient(length: number): number {
    const a = this.#project(0, 4.5, 0);
    const b = this.#project(length / PITCH, 4.5, 0);
    return Math.hypot(b.x - a.x, b.y - a.y);
  }

  /** For tests and debugging: the canvas size in CSS pixels. */
  get size(): { width: number; height: number } {
    return this.#size;
  }

  dispose(): void {
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
    for (const item of this.#disposables) item.dispose();
    this.#renderer.dispose();
    this.element.remove();
  }
}

/** Creates the 3D machine, or returns null if WebGL isn't available. */
export function createWebGLMachine(): WebGLMachine | null {
  try {
    const probe = document.createElement('canvas');
    if (!probe.getContext('webgl2') && !probe.getContext('webgl')) return null;
    return new WebGLMachine();
  } catch {
    return null;
  }
}
