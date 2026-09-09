import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { definitionFor } from '../models/catalog';
import type { Room, RoomExtension, RoomItem } from '../models/room';
import {
  MAIN_REGION_ID,
  WALL_THICKNESS,
  elevationOf,
  extensionOpening,
  inwardNormal,
  planBounds,
  regionsOf,
  rotationForWall,
  sharedRange,
  wallPlacementOf,
} from '../utils/geometry';
import type { Region, Wall } from '../utils/geometry';
import { darken, lighten } from '../utils/color';
import { scenePalette } from '../styles/theme';
import type { ScenePalette, ThemeName } from '../styles/theme';

type Props = {
  room: Room;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  theme: ThemeName;
  /** Ambient occlusion and antialiasing passes; off for weaker machines. */
  depthEffects: boolean;
};

type Lights = {
  sun: THREE.DirectionalLight;
  fill: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  ambient: THREE.AmbientLight;
};

export function RoomViewer3D({ room, selectedId, onSelect, theme, depthEffects }: Props) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    controls: OrbitControls;
    shell: THREE.Group;
    itemsRoot: THREE.Group;
    lights: Lights;
  } | null>(null);
  /** Post-processing chain, present only while depth effects are on. */
  const postRef = useRef<{ composer: EffectComposer; gtao: GTAOPass } | null>(null);
  const meshesRef = useRef(new Map<string, { group: THREE.Group; signature: string }>());
  const wallsRef = useRef<Map<string, THREE.Group> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;
  const roomRef = useRef(room);
  roomRef.current = room;
  const paletteRef = useRef(scenePalette(theme));
  paletteRef.current = scenePalette(theme);
  const frameRef = useRef<(() => void) | null>(null);
  const resizeRef = useRef<(() => void) | null>(null);

  // One-time renderer/scene setup.
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setError('This browser or device cannot render WebGL, so the 3D preview is unavailable.');
      return;
    }
    if (!renderer.getContext()) {
      setError('WebGL is unavailable, so the 3D preview cannot be shown.');
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    // Filmic tone mapping keeps the bright wall tones off the clipping point.
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    // An image-based environment gives every surface a soft gradient instead of
    // the flat shading a bare directional light produces.
    const pmrem = new THREE.PMREMGenerator(renderer);
    const environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = environment;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(50, 1, 1, 6000);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2.05;
    controls.minDistance = 24;
    controls.maxDistance = 3000;

    const hemi = new THREE.HemisphereLight('#ffffff', '#b9b2a5', 1.1);
    const sun = new THREE.DirectionalLight('#fff6e8', 2.6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 4000;
    // Inch-scale scenes need a hand-set bias, or contact shadows crawl.
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.6;
    // A shadowless counter-light keeps the sun's shadow side from going flat.
    const fill = new THREE.DirectionalLight('#ffffff', 0.5);
    const ambient = new THREE.AmbientLight('#ffffff', 0.18);
    scene.add(hemi, sun, sun.target, fill, ambient);

    const shell = new THREE.Group();
    const itemsRoot = new THREE.Group();
    scene.add(shell, itemsRoot);

    const lights: Lights = { sun, fill, hemi, ambient };
    sceneRef.current = { scene, camera, renderer, controls, shell, itemsRoot, lights };
    applyScene(scene, renderer, lights, paletteRef.current, roomRef.current);

    // Re-frame on resize until the viewer has been orbited by hand.
    let userMoved = false;
    const onControlStart = () => {
      userMoved = true;
    };
    controls.addEventListener('start', onControlStart);

    frameRef.current = () => {
      frameCamera(camera, controls, roomRef.current);
      userMoved = false;
    };

    const resize = () => {
      const width = Math.max(1, mount.clientWidth);
      const height = Math.max(1, mount.clientHeight);
      renderer.setSize(width, height);
      postRef.current?.composer.setSize(width, height);
      postRef.current?.gtao.setSize(width, height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      if (!userMoved) frameCamera(camera, controls, roomRef.current);
    };
    resizeRef.current = resize;
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(mount);

    let frame = 0;
    const tick = () => {
      frame = requestAnimationFrame(tick);
      controls.update();
      hideWallsInFront(wallsRef.current, meshesRef.current, camera.position, roomRef.current);
      const post = postRef.current;
      if (post) post.composer.render();
      else renderer.render(scene, camera);
    };
    tick();

    const raycaster = new THREE.Raycaster();
    const pointerDown = new THREE.Vector2();
    const onPointerDown = (event: PointerEvent) => {
      pointerDown.set(event.clientX, event.clientY);
    };
    const onPointerUp = (event: PointerEvent) => {
      // Ignore orbit drags; only treat near-stationary clicks as selection.
      if (pointerDown.distanceTo(new THREE.Vector2(event.clientX, event.clientY)) > 4) return;
      const rect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects(itemsRoot.children, true);
      for (const hit of hits) {
        let node: THREE.Object3D | null = hit.object;
        while (node && !node.userData.itemId) node = node.parent;
        if (node?.userData.itemId) {
          selectRef.current(String(node.userData.itemId));
          return;
        }
      }
      selectRef.current(null);
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.removeEventListener('start', onControlStart);
      frameRef.current = null;
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      resizeRef.current = null;
      disposeTree(scene);
      environment.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      meshesRef.current.clear();
      sceneRef.current = null;
    };
  }, []);

  // Re-frame whenever the plan's outline changes.
  useEffect(() => {
    frameRef.current?.();
  }, [room.widthInches, room.depthInches, room.heightInches, room.extensions.length]);

  /**
   * Light, fog and exposure follow the theme; dark mode is a night scene lit
   * mostly by the lamps in the room. The sun is also re-aimed here, since its
   * shadow frustum has to cover the whole plan.
   */
  useEffect(() => {
    const context = sceneRef.current;
    if (!context) return;
    applyScene(context.scene, context.renderer, context.lights, scenePalette(theme), room);
  }, [theme, room]);

  // The post-processing chain, rebuilt when the depth-effects toggle changes.
  useEffect(() => {
    const context = sceneRef.current;
    if (!context || !depthEffects) return;
    const { renderer, scene, camera } = context;
    const size = renderer.getSize(new THREE.Vector2());

    let post: { composer: EffectComposer; gtao: GTAOPass };
    try {
      const composer = new EffectComposer(renderer);
      composer.setSize(size.x, size.y);
      composer.addPass(new RenderPass(scene, camera));
      const gtao = new GTAOPass(scene, camera, size.x, size.y);
      // Radii are in inches. Two and a half feet of gather is what reads as
      // depth at room scale; a hand's width only darkens the seams.
      gtao.updateGtaoMaterial({
        radius: 30,
        distanceExponent: 1,
        thickness: 24,
        scale: 1,
        samples: 16,
        screenSpaceRadius: false,
      });
      gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 3, samples: 16 });
      gtao.output = GTAOPass.OUTPUT.Default;
      // Above 1 the occlusion reads as depth rather than a faint smudge.
      gtao.blendIntensity = 1.25;
      composer.addPass(gtao);
      composer.addPass(new OutputPass());
      composer.addPass(new SMAAPass());
      post = { composer, gtao };
    } catch (cause) {
      console.warn('Depth effects are unavailable on this device.', cause);
      return;
    }

    postRef.current = post;
    fitAmbientOcclusion(post.gtao, roomRef.current);
    resizeRef.current?.();
    return () => {
      postRef.current = null;
      for (const pass of post.composer.passes) pass.dispose?.();
      post.composer.dispose();
    };
  }, [depthEffects]);

  // Ambient occlusion is clipped to the plan, so the ground stays clean.
  useEffect(() => {
    const gtao = postRef.current?.gtao;
    if (gtao) fitAmbientOcclusion(gtao, room);
  }, [room.widthInches, room.depthInches, room.heightInches, room.extensions]);

  // Floor and walls: rebuilt only when the shell or one of its openings changes.
  const shellKey = useMemo(
    () =>
      JSON.stringify([
        theme,
        room.widthInches,
        room.depthInches,
        room.heightInches,
        room.extensions,
        room.items
          .filter((item) => definitionFor(item.type).mount === 'wall')
          .map((item) => [item.type, item.position.x, item.position.y, item.size.width, item.size.height, item.properties.sillHeight]),
      ]),
    [room, theme],
  );

  useEffect(() => {
    const context = sceneRef.current;
    if (!context) return;
    const { group, wallGroups } = buildShell(roomRef.current, paletteRef.current);
    context.shell.add(group);
    wallsRef.current = wallGroups;
    return () => {
      context.shell.remove(group);
      wallsRef.current = null;
      disposeTree(group);
    };
  }, [shellKey]);

  // Item meshes, diffed so that dragging one item rebuilds only that item.
  useEffect(() => {
    const context = sceneRef.current;
    if (!context) return;
    const meshes = meshesRef.current;
    const seen = new Set<string>();

    for (const item of room.items) {
      seen.add(item.id);
      const signature = itemSignature(item, room, theme);
      const existing = meshes.get(item.id);
      if (existing && existing.signature === signature) continue;
      if (existing) {
        context.itemsRoot.remove(existing.group);
        disposeTree(existing.group);
        meshes.delete(item.id);
      }
      const palette = scenePalette(theme);
      const group =
        definitionFor(item.type).mount === 'wall'
          ? buildWallFitting(item, room, palette)
          : buildFloorItem(item, elevationOf(item, room), palette);
      if (!group) continue;
      context.itemsRoot.add(group);
      meshes.set(item.id, { group, signature });
    }

    for (const [id, entry] of meshes) {
      if (seen.has(id)) continue;
      context.itemsRoot.remove(entry.group);
      disposeTree(entry.group);
      meshes.delete(id);
    }
  }, [room, theme]);

  // Selection outline.
  useEffect(() => {
    if (!sceneRef.current || !selectedId) return;
    const group = meshesRef.current.get(selectedId)?.group;
    if (!group) return;
    const item = room.items.find((candidate) => candidate.id === selectedId);
    if (!item) return;
    const box = new THREE.BoxGeometry(item.size.width + 1, item.size.height + 1, item.size.depth + 1);
    const outline = new THREE.LineSegments(
      new THREE.EdgesGeometry(box),
      new THREE.LineBasicMaterial({ color: scenePalette(theme).outline }),
    );
    outline.position.y = item.size.height / 2;
    outline.renderOrder = 2;
    group.add(outline);
    return () => {
      group.remove(outline);
      box.dispose();
      disposeTree(outline);
    };
  }, [room, selectedId, theme]);

  if (error) {
    return (
      <div className="viewer3d viewer3d--error">
        <p>{error}</p>
        <p className="viewer3d__hint">Everything still works in the plan view.</p>
      </div>
    );
  }

  return (
    <div className="viewer3d">
      <div className="viewer3d__canvas" ref={mountRef} />
      <button type="button" className="viewer3d__reset" onClick={() => frameRef.current?.()}>
        Reset view
      </button>
      <p className="viewer3d__hint">Drag to orbit · scroll to zoom · click an item to select it</p>
    </div>
  );
}

/**
 * Positions the camera so the whole plan fits — the room together with any
 * extensions — whatever the pane's shape, looking down from one corner.
 */
function frameCamera(camera: THREE.PerspectiveCamera, controls: OrbitControls, room: Room): void {
  const bounds = planBounds(room);
  const radius = Math.hypot(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY) / 2 + 12;
  const verticalHalf = (camera.fov * Math.PI) / 360;
  const horizontalHalf = Math.atan(Math.tan(verticalHalf) * camera.aspect);
  const distance = Math.max(radius / Math.sin(verticalHalf), radius / Math.sin(horizontalHalf)) * 1.02;
  const direction = new THREE.Vector3(-0.4, 1.05, 0.9).normalize();
  controls.target.set(
    (bounds.minX + bounds.maxX) / 2,
    room.heightInches * 0.2,
    (bounds.minY + bounds.maxY) / 2,
  );
  camera.position.copy(controls.target).addScaledVector(direction, distance);
  camera.lookAt(controls.target);
  controls.update();
}

/** Anything that changes an item's geometry or palette invalidates its mesh. */
function itemSignature(item: RoomItem, room: Room, theme: ThemeName): string {
  const wallContext = definitionFor(item.type).mount === 'wall' ? [room.widthInches, room.depthInches] : null;
  return JSON.stringify([item, wallContext, elevationOf(item, room), theme]);
}

/**
 * Applies a theme to the scene: sky, fog, exposure and the light rig. The sun
 * is aimed across the plan and its shadow frustum sized to cover it, which is
 * what makes furniture actually cast shadows at this scale.
 */
function applyScene(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  lights: Lights,
  palette: ScenePalette,
  room: Room,
): void {
  const bounds = planBounds(room);
  const centre = new THREE.Vector3((bounds.minX + bounds.maxX) / 2, 0, (bounds.minY + bounds.maxY) / 2);
  const radius = Math.hypot(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY) / 2 + 24;

  scene.background = new THREE.Color(palette.background);
  scene.fog = new THREE.Fog(palette.background, radius * palette.fogNear, radius * palette.fogFar);
  scene.environmentIntensity = palette.envIntensity;
  renderer.toneMappingExposure = palette.exposure;

  lights.hemi.color.set(palette.skyColor);
  lights.hemi.groundColor.set(palette.groundLightColor);
  lights.hemi.intensity = palette.hemiIntensity;
  lights.ambient.intensity = palette.ambient;

  lights.sun.color.set(palette.sunColor);
  lights.sun.intensity = palette.sunIntensity;
  lights.sun.position.copy(centre).add(new THREE.Vector3(radius * 1.1, radius * 1.7 + 120, -radius * 0.9));
  lights.sun.target.position.copy(centre);
  lights.sun.target.updateMatrixWorld();

  const half = radius * 1.6;
  const shadowCamera = lights.sun.shadow.camera;
  shadowCamera.left = -half;
  shadowCamera.right = half;
  shadowCamera.top = half;
  shadowCamera.bottom = -half;
  shadowCamera.far = radius * 6 + 600;
  shadowCamera.updateProjectionMatrix();

  lights.fill.color.set(palette.skyColor);
  lights.fill.intensity = palette.sunIntensity * 0.22;
  lights.fill.position.copy(centre).add(new THREE.Vector3(-radius, radius, radius * 1.2));
}

/** Limits ambient occlusion to the plan, so the open ground stays untouched. */
function fitAmbientOcclusion(gtao: GTAOPass, room: Room): void {
  const bounds = planBounds(room);
  gtao.setSceneClipBox(
    new THREE.Box3(
      new THREE.Vector3(bounds.minX - 24, -12, bounds.minY - 24),
      new THREE.Vector3(bounds.maxX + 24, room.heightInches + 24, bounds.maxY + 24),
    ),
  );
}

function material(color: string, options: THREE.MeshStandardMaterialParameters = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0.02, ...options });
}

/**
 * Furniture reads better with a slightly rounded edge: it catches the light and
 * gives ambient occlusion something to bite on. Panels too thin to round off
 * (a poster, a pane of glass) stay as plain boxes.
 */
function boxGeometry(width: number, height: number, depth: number): THREE.BufferGeometry {
  const smallest = Math.min(width, height, depth);
  if (smallest < 1.5) return new THREE.BoxGeometry(width, height, depth);
  return new RoundedBoxGeometry(width, height, depth, 2, Math.min(0.7, smallest / 6));
}

function box(width: number, height: number, depth: number, color: string, options?: THREE.MeshStandardMaterialParameters) {
  const mesh = new THREE.Mesh(boxGeometry(width, height, depth), material(color, options));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function cylinder(radius: number, height: number, color: string) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 28), material(color));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** A rectangle on a wall, measured along the wall (start/end) and vertically (bottom/top). */
type Span = { start: number; end: number; bottom: number; top: number };
/** Where a door or window interrupts the wall. */
type Opening = Span;

/** Key for one side of one region, e.g. `room:top`. */
type WallKey = string;

const wallKey = (regionId: string, wall: Wall): WallKey => `${regionId}:${wall}`;

const oppositeWall = (wall: Wall): Wall =>
  wall === 'top' ? 'bottom' : wall === 'bottom' ? 'top' : wall === 'left' ? 'right' : 'left';

/**
 * Walls standing between the camera and a space are hidden, so orbiting always
 * looks into the room and its extensions instead of at the back of a wall.
 */
function hideWallsInFront(
  walls: Map<WallKey, THREE.Group> | null,
  fittings: Map<string, { group: THREE.Group }>,
  camera: THREE.Vector3,
  room: Room,
): void {
  if (!walls) return;
  const visible = new Map<WallKey, boolean>();
  for (const region of regionsOf(room)) {
    visible.set(wallKey(region.id, 'top'), camera.z > region.minY);
    visible.set(wallKey(region.id, 'bottom'), camera.z < region.maxY);
    visible.set(wallKey(region.id, 'left'), camera.x > region.minX);
    visible.set(wallKey(region.id, 'right'), camera.x < region.maxX);
  }
  for (const [key, group] of walls) group.visible = visible.get(key) ?? true;
  for (const { group } of fittings.values()) {
    const wall = group.userData.wall as Wall | undefined;
    const regionId = (group.userData.regionId as string | undefined) ?? MAIN_REGION_ID;
    if (wall) group.visible = visible.get(wallKey(regionId, wall)) ?? true;
  }
}

function buildShell(
  room: Room,
  palette: ScenePalette,
): { group: THREE.Group; wallGroups: Map<WallKey, THREE.Group> } {
  const group = new THREE.Group();
  const regions = regionsOf(room);
  const bounds = planBounds(room);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry((bounds.maxX - bounds.minX) * 3 + 800, (bounds.maxY - bounds.minY) * 3 + 800),
    material(palette.ground, { roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set((bounds.minX + bounds.maxX) / 2, -0.6, (bounds.minY + bounds.maxY) / 2);
  ground.receiveShadow = true;
  group.add(ground);

  const wallGroups = new Map<WallKey, THREE.Group>();
  const walls: Wall[] = ['top', 'right', 'bottom', 'left'];

  for (const region of regions) {
    const H = region.height;
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(region.maxX - region.minX, region.maxY - region.minY),
      material(palette.floor[region.kind] ?? palette.floor.room, { roughness: 0.9 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set((region.minX + region.maxX) / 2, 0, (region.minY + region.maxY) / 2);
    floor.receiveShadow = true;
    group.add(floor);

    for (const wall of walls) {
      const container = new THREE.Group();
      wallGroups.set(wallKey(region.id, wall), container);
      group.add(container);

      const horizontal = wall === 'top' || wall === 'bottom';
      const from = horizontal ? region.minX : region.minY;
      const to = horizontal ? region.maxX : region.maxY;

      for (const piece of wallPieces(openingsForWall(room, region, wall), from, to, H)) {
        const along = piece.end - piece.start;
        const height = piece.top - piece.bottom;
        if (along <= 0.01 || height <= 0.01) continue;
        const mesh = horizontal
          ? box(along, height, WALL_THICKNESS, palette.wall, { roughness: 0.95 })
          : box(WALL_THICKNESS, height, along, palette.wall, { roughness: 0.95 });
        const mid = (piece.start + piece.end) / 2;
        const y = (piece.bottom + piece.top) / 2;
        switch (wall) {
          case 'top':
            mesh.position.set(mid, y, region.minY - WALL_THICKNESS / 2);
            break;
          case 'bottom':
            mesh.position.set(mid, y, region.maxY + WALL_THICKNESS / 2);
            break;
          case 'left':
            mesh.position.set(region.minX - WALL_THICKNESS / 2, y, mid);
            break;
          case 'right':
            mesh.position.set(region.maxX + WALL_THICKNESS / 2, y, mid);
            break;
        }
        container.add(mesh);
      }
    }
  }

  // Doors in the openings that connect the extensions to the room.
  for (const extension of room.extensions) {
    const leaves = buildExtensionDoor(room, extension, palette);
    if (leaves) group.add(leaves);
  }

  return { group, wallGroups };
}

/**
 * Height of the doorway an extension opens in the shared wall. An open space
 * shares its full height with the room; a doorway is door-height.
 */
function extensionOpeningHeight(room: Room, extension: RoomExtension): number {
  const usable = Math.min(room.heightInches, extension.heightInches ?? room.heightInches);
  return extension.doorStyle === 'open' ? usable : Math.min(usable, 82);
}

function openingsForWall(room: Room, region: Region, wall: Wall): Opening[] {
  const openings: Opening[] = [];
  const height = region.height;

  // Where an attached space meets the room, the room's wall already stands, so
  // only the stretches that overhang the room's corner need building here.
  if (region.extension && wall === oppositeWall(region.extension.wall)) {
    const shared = sharedRange(room, region.extension);
    openings.push({ start: shared.start, end: shared.end, bottom: 0, top: height });
  }

  for (const item of room.items) {
    const def = definitionFor(item.type);
    if (def.mount !== 'wall' || !def.opening) continue;
    const placement = wallPlacementOf(item, room);
    if (placement.wall !== wall || placement.regionId !== region.id) continue;
    const along = wall === 'top' || wall === 'bottom' ? item.position.x : item.position.y;
    const bottom = item.type === 'window' ? Number(item.properties.sillHeight ?? 32) : 0;
    openings.push({
      start: along - item.size.width / 2,
      end: along + item.size.width / 2,
      bottom,
      top: Math.min(height, bottom + item.size.height),
    });
  }

  // The room's own wall is opened up where an extension joins it.
  if (!region.extension) {
    for (const extension of room.extensions) {
      if (extension.wall !== wall) continue;
      const { start, end } = extensionOpening(room, extension);
      if (end - start <= 0.5) continue;
      openings.push({ start, end, bottom: 0, top: extensionOpeningHeight(room, extension) });
    }
  }

  return openings.sort((a, b) => a.start - b.start);
}

/** Leaves hung in an extension's doorway, matching its door style. */
function buildExtensionDoor(
  room: Room,
  extension: RoomExtension,
  palette: ScenePalette,
): THREE.Group | null {
  if (extension.doorStyle === 'open') return null;
  const { start, end } = extensionOpening(room, extension);
  const width = end - start;
  if (width <= 1) return null;

  const centre = (start + end) / 2;
  const group = new THREE.Group();
  const along = extension.wall === 'top' || extension.wall === 'bottom' ? { x: centre } : { y: centre };
  const line =
    extension.wall === 'top'
      ? { x: along.x!, z: 0 }
      : extension.wall === 'bottom'
        ? { x: along.x!, z: room.depthInches }
        : extension.wall === 'left'
          ? { x: 0, z: along.y! }
          : { x: room.widthInches, z: along.y! };

  group.position.set(line.x, 0, line.z);
  group.rotation.y = (-rotationForWall(extension.wall) * Math.PI) / 180;
  group.add(
    buildDoorLeaves(extension.doorStyle, width, extensionOpeningHeight(room, extension) - 2, palette.frame, 'in-left'),
  );
  return group;
}

/**
 * Door leaves in a local frame where +x runs along the wall and +z points into
 * the room. Shared by door items and the doorways into extensions.
 */
function buildDoorLeaves(
  style: string,
  width: number,
  height: number,
  color: string,
  swing: string,
): THREE.Group {
  const group = new THREE.Group();
  const hingeLeft = swing.endsWith('left');
  const inward = swing.startsWith('in');

  const panel = (panelWidth: number, thickness = 1.5) => {
    const leaf = box(panelWidth, height, thickness, color);
    leaf.castShadow = true;
    return leaf;
  };

  if (style === 'sliding') {
    for (const side of [-1, 1]) {
      const leaf = panel(width / 2 - 0.5, 1.2);
      leaf.position.set((side * width) / 4, height / 2, side < 0 ? 1.1 : -1.1);
      group.add(leaf);
    }
    return group;
  }

  if (style === 'bifold') {
    // Two pairs of panels folding back against the jambs.
    for (const side of [-1, 1]) {
      const hinge = new THREE.Group();
      hinge.position.set((side * width) / 2, 0, 0);
      hinge.rotation.y = side * -1.0;
      const leaf = panel(width / 4, 1.2);
      leaf.position.set((-side * width) / 8, height / 2, 0);
      hinge.add(leaf);

      const fold = new THREE.Group();
      fold.position.set((-side * width) / 4, 0, 0);
      fold.rotation.y = side * 1.9;
      const second = panel(width / 4, 1.2);
      second.position.set((-side * width) / 8, height / 2, 0);
      fold.add(second);
      hinge.add(fold);

      group.add(hinge);
    }
    return group;
  }

  if (style === 'double') {
    for (const side of [-1, 1]) {
      const hinge = new THREE.Group();
      hinge.position.set((side * width) / 2, 0, 0);
      hinge.rotation.y = (inward ? -1 : 1) * side * -1.2;
      const leaf = panel(width / 2);
      leaf.position.set((-side * width) / 4, height / 2, 0);
      hinge.add(leaf);
      group.add(hinge);
    }
    return group;
  }

  // Hinged: one leaf swinging from the chosen jamb.
  const leafDirection = hingeLeft ? 1 : -1;
  const hinge = new THREE.Group();
  hinge.position.set(hingeLeft ? -width / 2 : width / 2, 0, 0);
  hinge.rotation.y = ((inward ? -1 : 1) * leafDirection * 72 * Math.PI) / 180;
  const leaf = panel(width);
  leaf.position.set((leafDirection * width) / 2, height / 2, 0);
  const knob = cylinder(1, 2.4, darken(color, 0.45));
  knob.rotation.z = Math.PI / 2;
  knob.position.set(leafDirection * (width - 4), height / 2, 1.4);
  hinge.add(leaf, knob);
  group.add(hinge);
  return group;
}

/**
 * Splits a wall into boxes that leave the openings empty: full-height pieces
 * between openings, plus the sill and header pieces above and below each one.
 */
function wallPieces(openings: Opening[], from: number, to: number, height: number): Span[] {
  const pieces: Span[] = [];
  let cursor = from;
  for (const opening of openings) {
    const start = Math.max(from, Math.min(to, opening.start));
    const end = Math.max(from, Math.min(to, opening.end));
    if (end <= cursor) continue;
    if (start > cursor) pieces.push({ start: cursor, end: start, bottom: 0, top: height });
    if (opening.bottom > 0) pieces.push({ start, end, bottom: 0, top: opening.bottom });
    if (opening.top < height) pieces.push({ start, end, bottom: opening.top, top: height });
    cursor = end;
  }
  if (cursor < to) pieces.push({ start: cursor, end: to, bottom: 0, top: height });
  return pieces;
}

/**
 * Anything fixed to a wall. Openings (doors, windows) sit inside the wall band;
 * hung items (posters, shelves, a guitar) sit against the inner face at the
 * height they are mounted.
 */
function buildWallFitting(item: RoomItem, room: Room, palette: ScenePalette): THREE.Group | null {
  const { wall, regionId } = wallPlacementOf(item, room);
  const normal = inwardNormal(wall);
  const def = definitionFor(item.type);
  const group = new THREE.Group();
  group.userData.itemId = item.id;
  group.userData.wall = wall;
  group.userData.regionId = regionId;

  // Openings straddle the wall band; hung items stand just inside the wall face.
  const inset = def.opening ? -WALL_THICKNESS / 2 : item.size.depth / 2;
  group.position.set(item.position.x + normal.x * inset, 0, item.position.y + normal.y * inset);
  group.rotation.y = (-item.rotation * Math.PI) / 180;

  if (!def.opening) {
    group.add(buildHungItem(item));
    return group;
  }

  if (item.type === 'window') {
    const sill = Number(item.properties.sillHeight ?? 32);
    const glass = box(item.size.width - 2, item.size.height - 2, 0.8, item.color, {
      transparent: true,
      opacity: 0.32,
      roughness: 0.15,
      metalness: 0.1,
    });
    glass.castShadow = false;
    glass.position.y = sill + item.size.height / 2;
    const frame = box(item.size.width, item.size.height, WALL_THICKNESS * 0.55, palette.frame);
    frame.position.y = glass.position.y;
    // A back-faced shell lines the reveal so the opening reads as a recess.
    const reveal = new THREE.Mesh(
      new THREE.BoxGeometry(item.size.width - 3, item.size.height - 3, WALL_THICKNESS),
      material(palette.ceiling, { side: THREE.BackSide }),
    );
    reveal.position.y = glass.position.y;
    group.add(frame, reveal, glass);
    return group;
  }

  if (item.type === 'door') {
    const jambDepth = WALL_THICKNESS + 0.5;
    const jambWidth = 2;
    for (const side of [-1, 1]) {
      const jamb = box(jambWidth, item.size.height, jambDepth, palette.frame);
      jamb.position.set(side * (item.size.width / 2 + jambWidth / 2), item.size.height / 2, 0);
      group.add(jamb);
    }
    const header = box(item.size.width + jambWidth * 2, jambWidth, jambDepth, palette.frame);
    header.position.set(0, item.size.height + jambWidth / 2, 0);
    group.add(header);

    group.add(
      buildDoorLeaves(
        String(item.properties.style ?? 'hinged'),
        item.size.width,
        item.size.height - 1,
        item.color,
        String(item.properties.swing ?? 'in-left'),
      ),
    );
    return group;
  }

  return null;
}

/**
 * Items hung on a wall, drawn in a local frame where +x runs along the wall and
 * +z points into the room, at the height they are mounted.
 */
function buildHungItem(item: RoomItem): THREE.Group {
  const group = new THREE.Group();
  const w = item.size.width;
  const d = item.size.depth;
  const h = item.size.height;
  const centre = Number(item.properties.mountHeight ?? 54);
  const color = item.color;

  switch (item.type) {
    case 'poster': {
      const sheet = box(w, h, Math.max(0.4, d), color, { roughness: 0.85 });
      sheet.position.y = centre;
      group.add(sheet);
      const print = box(w - 3, h - 3, 0.2, lighten(color, 0.35));
      print.position.set(0, centre, d / 2 + 0.1);
      group.add(print);
      break;
    }

    case 'framedArt':
    case 'mirror': {
      const frame = box(w, h, d, item.type === 'mirror' ? '#c8ccd6' : darken(color, 0.4));
      frame.position.y = centre;
      group.add(frame);
      const inner =
        item.type === 'mirror'
          ? box(w - 3, h - 3, 0.4, '#e8f2f7', { roughness: 0.05, metalness: 0.6 })
          : box(w - 4, h - 4, 0.4, lighten(color, 0.25));
      inner.position.set(0, centre, d / 2 + 0.2);
      group.add(inner);
      break;
    }

    case 'wallClock': {
      const face = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, Math.max(1, d), 28), material(color));
      face.rotation.x = Math.PI / 2;
      face.position.y = centre;
      group.add(face);
      for (const [length, angle] of [
        [w / 2.6, 0.9],
        [w / 3.6, 2.4],
      ] as const) {
        const hand = box(length, 0.7, 0.4, '#2f333a');
        hand.position.set(Math.cos(angle) * (length / 2), centre + Math.sin(angle) * (length / 2), d / 2 + 0.3);
        hand.rotation.z = angle;
        group.add(hand);
      }
      break;
    }

    case 'guitar': {
      const bodyRadius = w / 2;
      const body = new THREE.Mesh(new THREE.SphereGeometry(bodyRadius, 18, 14), material(color));
      body.scale.set(1, 1.05, 0.42);
      body.position.set(0, centre - h / 2 + bodyRadius, d / 2);
      body.castShadow = true;
      group.add(body);
      const soundhole = new THREE.Mesh(new THREE.CircleGeometry(bodyRadius / 3.4, 20), material('#2b2118'));
      soundhole.position.set(0, body.position.y, d / 2 + bodyRadius * 0.44);
      group.add(soundhole);
      const neck = box(2.6, h * 0.52, 2, darken(color, 0.35));
      neck.position.set(0, centre + h * 0.16, d / 2);
      group.add(neck);
      const head = box(3.4, 6, 1.6, darken(color, 0.5));
      head.position.set(0, centre + h / 2 - 2, d / 2);
      group.add(head);
      const hook = box(3, 1.4, d, '#8b8f99');
      hook.position.set(0, centre + h / 2 - 1, 0);
      group.add(hook);
      break;
    }

    case 'floatingShelf': {
      const board = box(w, Math.max(1.2, h), d, color);
      board.position.set(0, centre, 0);
      board.castShadow = true;
      board.receiveShadow = true;
      group.add(board);
      for (const side of [-1, 1]) {
        const bracket = box(1.6, 4, d * 0.7, darken(color, 0.35));
        bracket.position.set(side * (w / 2 - 4), centre - 2.5, -d * 0.1);
        group.add(bracket);
      }
      break;
    }

    case 'wallTv': {
      const panel = box(w, h, Math.max(1.5, d), color);
      panel.position.y = centre;
      group.add(panel);
      const screen = box(w - 2, h - 2, 0.4, lighten(color, 0.5));
      screen.position.set(0, centre, d / 2 + 0.3);
      group.add(screen);
      const bracket = box(6, 6, d, '#26292e');
      bracket.position.set(0, centre, -d / 2 + 0.5);
      group.add(bracket);
      break;
    }

    default: {
      const generic = box(w, h, Math.max(1, d), color);
      generic.position.y = centre;
      group.add(generic);
      const grille = box(w - 2, h - 2, 0.4, lighten(color, 0.3));
      grille.position.set(0, centre, d / 2 + 0.2);
      group.add(grille);
    }
  }

  return group;
}

/** `elevation` lifts items that stand on another item's top surface. */
function buildFloorItem(item: RoomItem, elevation: number, palette: ScenePalette): THREE.Group {
  const group = new THREE.Group();
  group.userData.itemId = item.id;
  group.position.set(item.position.x, elevation, item.position.y);
  group.rotation.y = (-item.rotation * Math.PI) / 180;

  const w = item.size.width;
  const d = item.size.depth;
  const h = item.size.height;
  const color = item.color;

  const add = (mesh: THREE.Object3D) => group.add(mesh);
  const legs = (topThickness: number, inset = 2, legWidth = 2.2) => {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const leg = box(legWidth, h - topThickness, legWidth, darken(color, 0.3));
        leg.position.set(sx * (w / 2 - inset - legWidth / 2), (h - topThickness) / 2, sz * (d / 2 - inset - legWidth / 2));
        add(leg);
      }
    }
  };

  switch (item.type) {
    case 'bed': {
      const frame = box(w, h * 0.55, d, darken(color, 0.25));
      frame.position.y = (h * 0.55) / 2;
      const mattress = box(w - 2, h * 0.5, d - 2, lighten(color, 0.25));
      mattress.position.y = h * 0.55 + (h * 0.5) / 2 - 1;
      const headboard = box(w, h * 1.5, 2.5, darken(color, 0.35));
      headboard.position.set(0, (h * 1.5) / 2, -d / 2 + 1.25);
      add(frame);
      add(mattress);
      add(headboard);
      const pillowWidth = w > 50 ? (w - 9) / 2 : w - 6;
      const offsets = w > 50 ? [-(pillowWidth / 2 + 1.5), pillowWidth / 2 + 1.5] : [0];
      for (const offset of offsets) {
        const pillow = box(pillowWidth, 4.5, 13, lighten(color, 0.62));
        pillow.position.set(offset, h + 1, -d / 2 + 9);
        add(pillow);
      }
      break;
    }

    case 'sofa':
    case 'armchair': {
      const armWidth = item.type === 'sofa' ? 6 : 5;
      const backDepth = item.type === 'sofa' ? 8 : 7;
      const seatHeight = h * 0.55;
      const base = box(w, seatHeight, d, color);
      base.position.y = seatHeight / 2;
      add(base);
      const back = box(w, h - seatHeight, backDepth, darken(color, 0.15));
      back.position.set(0, seatHeight + (h - seatHeight) / 2, -d / 2 + backDepth / 2);
      add(back);
      for (const side of [-1, 1]) {
        const arm = box(armWidth, h * 0.78 - seatHeight + 4, d, darken(color, 0.08));
        arm.position.set(side * (w / 2 - armWidth / 2), seatHeight + (h * 0.78 - seatHeight + 4) / 2 - 2, 0);
        add(arm);
      }
      const cushions = item.type === 'sofa' ? Math.max(2, Math.round((w - armWidth * 2) / 28)) : 1;
      const span = w - armWidth * 2;
      for (let i = 0; i < cushions; i += 1) {
        const cushion = box(span / cushions - 1.5, 4, d - backDepth - 3, lighten(color, 0.28));
        cushion.position.set(-w / 2 + armWidth + (span / cushions) * (i + 0.5), seatHeight + 2, backDepth / 2 - 1);
        add(cushion);
      }
      break;
    }

    case 'chair': {
      const seatHeight = h * 0.52;
      const seat = box(w, 2.5, d, color);
      seat.position.y = seatHeight;
      add(seat);
      const back = box(w, h - seatHeight, 2, darken(color, 0.15));
      back.position.set(0, seatHeight + (h - seatHeight) / 2, -d / 2 + 1);
      add(back);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const leg = box(1.6, seatHeight, 1.6, darken(color, 0.3));
          leg.position.set(sx * (w / 2 - 1.4), seatHeight / 2, sz * (d / 2 - 1.4));
          add(leg);
        }
      }
      break;
    }

    case 'desk':
    case 'table': {
      const topThickness = 2.5;
      const top = box(w, topThickness, d, color);
      top.position.y = h - topThickness / 2;
      add(top);
      legs(topThickness);
      if (item.type === 'desk') {
        const drawer = box(14, h * 0.35, d - 4, darken(color, 0.12));
        drawer.position.set(w / 2 - 9, h - topThickness - (h * 0.35) / 2, 0);
        add(drawer);
      }
      break;
    }

    case 'roundTable': {
      const top = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, 2.5, 40), material(color));
      top.castShadow = true;
      top.receiveShadow = true;
      top.position.y = h - 1.25;
      add(top);
      const column = cylinder(2.2, h - 2.5, darken(color, 0.3));
      column.position.y = (h - 2.5) / 2;
      add(column);
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(w / 4, w / 4, 1.4, 32), material(darken(color, 0.3)));
      foot.position.y = 0.7;
      foot.receiveShadow = true;
      add(foot);
      break;
    }

    case 'bookshelf': {
      const shelves = Math.max(1, Math.round(Number(item.properties.shelves) || 5));
      const carcass = box(w, h, d, color);
      carcass.position.y = h / 2;
      add(carcass);
      for (let i = 1; i <= shelves; i += 1) {
        const shelf = box(w - 2, 0.9, d - 1.5, lighten(color, 0.35));
        shelf.position.set(0, (h / (shelves + 1)) * i, 0.8);
        add(shelf);
        const bookCount = Math.max(2, Math.floor((w - 6) / 4));
        for (let b = 0; b < bookCount; b += 1) {
          if ((b + i) % 3 === 0) continue;
          const bookHeight = h / (shelves + 1) - 3 - ((b * 7) % 4);
          const book = box(3, bookHeight, d - 4, b % 2 === 0 ? lighten(color, 0.5) : darken(color, 0.25));
          book.position.set(-w / 2 + 3 + b * 3.6, (h / (shelves + 1)) * i + bookHeight / 2 + 0.5, 1);
          add(book);
        }
      }
      break;
    }

    case 'dresser':
    case 'nightstand':
    case 'wardrobe': {
      const carcass = box(w, h, d, color);
      carcass.position.y = h / 2;
      add(carcass);
      if (item.type === 'wardrobe') {
        for (const side of [-1, 1]) {
          const leaf = box(w / 2 - 1, h - 4, 1, lighten(color, 0.18));
          leaf.position.set((side * w) / 4, h / 2, d / 2 + 0.4);
          add(leaf);
          const handle = cylinder(0.6, 8, darken(color, 0.5));
          handle.position.set(side * 2.5, h / 2, d / 2 + 1.4);
          add(handle);
        }
      } else {
        const drawers = Math.max(1, Math.round(Number(item.properties.drawers) || 1));
        for (let i = 0; i < drawers; i += 1) {
          const drawerHeight = (h - 4) / drawers - 1.2;
          const front = box(w - 3, drawerHeight, 1, lighten(color, 0.22));
          front.position.set(0, 3 + ((h - 4) / drawers) * (i + 0.5), d / 2 + 0.4);
          add(front);
          const pull = cylinder(0.5, w / 3, darken(color, 0.45));
          pull.rotation.z = Math.PI / 2;
          pull.position.set(0, front.position.y, d / 2 + 1.2);
          add(pull);
        }
      }
      break;
    }

    case 'tv': {
      const standHeight = Math.max(4, h * 0.18);
      const post = box(6, standHeight, 4, '#2a2d33');
      post.position.y = standHeight / 2;
      add(post);
      const foot = box(w * 0.5, 1.2, Math.min(d + 6, 14), '#2a2d33');
      foot.position.y = 0.6;
      add(foot);
      const panel = box(w, h - standHeight, 1.6, color);
      panel.position.y = standHeight + (h - standHeight) / 2;
      add(panel);
      const screen = box(w - 2, h - standHeight - 2, 0.4, lighten(color, 0.55));
      screen.position.set(0, panel.position.y, 1);
      add(screen);
      break;
    }

    case 'closet': {
      const doorStyle = String(item.properties.doorStyle ?? 'bifold');
      const rodHeight = Math.min(h - 6, Number(item.properties.rodHeight) || 66);
      const panel = 1.5;
      const back = box(w, h, panel, darken(color, 0.12));
      back.position.set(0, h / 2, -d / 2 + panel / 2);
      add(back);
      for (const side of [-1, 1]) {
        const wall = box(panel, h, d, darken(color, 0.06));
        wall.position.set(side * (w / 2 - panel / 2), h / 2, 0);
        add(wall);
      }
      const top = box(w, panel, d, darken(color, 0.06));
      top.position.set(0, h - panel / 2, 0);
      add(top);

      const rod = cylinder(0.6, w - panel * 2, '#9aa1b4');
      rod.rotation.z = Math.PI / 2;
      rod.position.set(0, rodHeight, -d / 2 + Math.min(8, d / 2.4));
      add(rod);
      // A few hanging garments so the rod reads as in use.
      const garments = Math.max(2, Math.floor((w - 8) / 6));
      for (let i = 0; i < garments; i += 1) {
        const garment = box(3.4, 34, Math.min(10, d - 4), i % 2 === 0 ? lighten(color, 0.1) : darken(color, 0.2));
        garment.position.set(-w / 2 + 5 + (i * (w - 10)) / Math.max(1, garments - 1), rodHeight - 18, rod.position.z);
        add(garment);
      }
      if (item.properties.shelf) {
        const shelf = box(w - panel * 2, 1, d - panel, lighten(color, 0.2));
        shelf.position.set(0, Math.min(h - 8, rodHeight + 12), 0);
        add(shelf);
      }

      if (doorStyle === 'sliding') {
        for (const side of [-1, 1]) {
          const leaf = box(w / 2, h - 2, 1, lighten(color, 0.3));
          leaf.position.set((side * w) / 4, (h - 2) / 2, d / 2 - (side < 0 ? 0.6 : 1.8));
          add(leaf);
        }
      } else if (doorStyle === 'bifold') {
        for (const side of [-1, 1]) {
          const hinge = new THREE.Group();
          hinge.position.set(side * (w / 2), 0, d / 2);
          hinge.rotation.y = side * -0.9;
          const leaf = box(w / 2, h - 2, 1, lighten(color, 0.3));
          leaf.position.set((-side * w) / 4, (h - 2) / 2, 0);
          hinge.add(leaf);
          add(hinge);
        }
      } else if (doorStyle === 'hinged') {
        const hinge = new THREE.Group();
        hinge.position.set(-w / 2, 0, d / 2);
        hinge.rotation.y = -1.2;
        const leaf = box(w, h - 2, 1.2, lighten(color, 0.3));
        leaf.position.set(w / 2, (h - 2) / 2, 0);
        hinge.add(leaf);
        add(hinge);
      }
      break;
    }

    case 'tableLamp': {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(w / 3, w / 2.4, 1.2, 20), material(darken(color, 0.45)));
      base.position.y = 0.6;
      add(base);
      const stem = cylinder(0.5, h * 0.55, darken(color, 0.4));
      stem.position.y = (h * 0.55) / 2;
      add(stem);
      const shade = new THREE.Mesh(
        new THREE.CylinderGeometry(w / 2, w / 3.2, h * 0.42, 20, 1, true),
        new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: 0.4 * palette.lampGain,
          side: THREE.DoubleSide,
        }),
      );
      shade.position.y = h * 0.55 + (h * 0.42) / 2;
      add(shade);
      if (palette.lampGain > 1) {
        const glow = new THREE.PointLight(lighten(color, 0.35), 0.22 * palette.lampGain, 120, 2);
        glow.position.y = h * 0.7;
        add(glow);
      }
      break;
    }

    case 'plantSmall': {
      const potHeight = Math.max(3, h * 0.42);
      const pot = new THREE.Mesh(
        new THREE.CylinderGeometry(w / 2, w / 2.8, potHeight, 20),
        material(darken(color, 0.4)),
      );
      pot.castShadow = true;
      pot.position.y = potHeight / 2;
      add(pot);
      const foliage = new THREE.Mesh(new THREE.SphereGeometry(w / 1.9, 16, 12), material(color));
      foliage.castShadow = true;
      foliage.position.y = potHeight + (h - potHeight) * 0.5;
      foliage.scale.set(1, (h - potHeight) / (w * 1.05), 1);
      add(foliage);
      break;
    }

    case 'books': {
      const count = Math.max(2, Math.round(h / 2.4));
      for (let i = 0; i < count; i += 1) {
        const thickness = h / count;
        const jitter = ((i * 7) % 5) - 2;
        const volume = box(w - Math.abs(jitter), thickness * 0.85, d - 1, i % 2 === 0 ? lighten(color, 0.4) : darken(color, 0.15));
        volume.position.set(jitter * 0.4, thickness * (i + 0.5), 0);
        volume.rotation.y = jitter * 0.03;
        add(volume);
      }
      break;
    }

    case 'rug': {
      const rug = box(w, Math.max(0.4, h), d, color, { roughness: 0.98 });
      rug.castShadow = false;
      rug.position.y = Math.max(0.4, h) / 2;
      add(rug);
      break;
    }

    case 'plant': {
      const potHeight = Math.max(6, h * 0.28);
      const pot = new THREE.Mesh(
        new THREE.CylinderGeometry(w / 2, w / 2.6, potHeight, 24),
        material(darken(color, 0.35)),
      );
      pot.castShadow = true;
      pot.receiveShadow = true;
      pot.position.y = potHeight / 2;
      add(pot);
      const foliage = new THREE.Mesh(
        new THREE.SphereGeometry(w / 1.7, 20, 16),
        material(color, { roughness: 0.85 }),
      );
      foliage.castShadow = true;
      foliage.position.y = potHeight + (h - potHeight) * 0.55;
      foliage.scale.set(1, (h - potHeight) / (w * 1.1), 1);
      add(foliage);
      break;
    }

    case 'lamp': {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(w / 2.4, w / 2, 1.6, 24), material(darken(color, 0.5)));
      base.receiveShadow = true;
      base.position.y = 0.8;
      add(base);
      const pole = cylinder(0.7, h * 0.78, darken(color, 0.45));
      pole.position.y = (h * 0.78) / 2;
      add(pole);
      const shade = new THREE.Mesh(
        new THREE.CylinderGeometry(w / 2.1, w / 3, h * 0.22, 24, 1, true),
        new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: 0.45 * palette.lampGain,
          side: THREE.DoubleSide,
        }),
      );
      shade.position.y = h * 0.78 + (h * 0.22) / 2;
      add(shade);
      const glow = new THREE.PointLight(lighten(color, 0.3), 0.5 * palette.lampGain, 200, 2);
      glow.position.y = h * 0.8;
      add(glow);
      break;
    }

    case 'bunkBed': {
      const lower = String(item.properties.lower ?? 'desk');
      const post = 3;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const leg = box(post, h, post, darken(color, 0.3));
          leg.position.set(sx * (w / 2 - post / 2), h / 2, sz * (d / 2 - post / 2));
          add(leg);
        }
      }
      // Top bunk.
      const topFrame = box(w, 5, d, darken(color, 0.15));
      topFrame.position.y = h - 12;
      add(topFrame);
      const topMattress = box(w - 3, 6, d - 3, lighten(color, 0.35));
      topMattress.position.y = h - 6.5;
      add(topMattress);
      const pillow = box(w - 10, 4, 13, lighten(color, 0.6));
      pillow.position.set(0, h - 1.5, -d / 2 + 9);
      add(pillow);
      for (const side of [-1, 1]) {
        const rail = box(w, 8, 1.5, darken(color, 0.2));
        rail.position.set(0, h - 3, side * (d / 2 - 0.75));
        add(rail);
      }

      if (lower === 'bed') {
        const lowerFrame = box(w, 5, d, darken(color, 0.15));
        lowerFrame.position.y = 12;
        add(lowerFrame);
        const lowerMattress = box(w - 3, 6, d - 3, lighten(color, 0.3));
        lowerMattress.position.y = 17.5;
        add(lowerMattress);
      } else if (lower === 'desk') {
        const top = box(w - post * 2, 2, d - 6, '#c3a375');
        top.position.set(0, 30, -1);
        add(top);
        const drawer = box(14, 9, d - 8, darken('#c3a375', 0.15));
        drawer.position.set(w / 2 - 10, 24, -1);
        add(drawer);
        const chair = box(16, 2, 16, '#8f9aa8');
        chair.position.set(-4, 18, d / 2 - 10);
        add(chair);
      }

      // Ladder on the chosen side.
      const ladderSide = item.properties.ladder === 'left' ? -1 : 1;
      for (const rung of Array.from({ length: Math.floor(h / 12) }, (_, i) => (i + 1) * 12)) {
        if (rung > h - 10) continue;
        const bar = box(2, 1.2, 10, lighten(color, 0.1));
        bar.position.set(ladderSide * (w / 2 - 1), rung, d / 2 - 6);
        add(bar);
      }
      for (const offset of [-4, 4]) {
        const rail = box(1.6, h - 8, 1.6, lighten(color, 0.1));
        rail.position.set(ladderSide * (w / 2 - 1), (h - 8) / 2, d / 2 - 6 + offset);
        add(rail);
      }
      break;
    }

    case 'piano': {
      const style = String(item.properties.style ?? 'upright');
      if (style === 'grand') {
        const body = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, h * 0.22, 28, 1, false, 0, Math.PI), material(color));
        body.rotation.y = Math.PI / 2;
        body.position.set(0, h - h * 0.11, d / 4);
        body.castShadow = true;
        add(body);
        const straight = box(w, h * 0.22, d / 2, color);
        straight.position.set(0, h - h * 0.11, -d / 4);
        add(straight);
        const keys = box(w * 0.75, 2.5, 8, '#f6f5f1');
        keys.position.set(0, h - h * 0.22 - 1, -d / 2 + 5);
        add(keys);
        for (const [sx, sz] of [
          [-1, -1],
          [1, -1],
          [0, 1],
        ] as const) {
          const leg = box(3, h - h * 0.22, 3, darken(color, 0.2));
          leg.position.set(sx * (w / 2 - 4), (h - h * 0.22) / 2, sz * (d / 2 - 6));
          add(leg);
        }
      } else if (style === 'keyboard') {
        const board = box(w, 4, d, color);
        board.position.y = h - 2;
        add(board);
        const keys = box(w - 4, 1.6, d - 5, '#f6f5f1');
        keys.position.set(0, h + 0.4, 1);
        add(keys);
        for (const sx of [-1, 1]) {
          const leg = box(2, h - 4, d - 4, darken(color, 0.3));
          leg.position.set(sx * (w / 2 - 4), (h - 4) / 2, 0);
          add(leg);
        }
      } else {
        const body = box(w, h, d, color);
        body.position.y = h / 2;
        add(body);
        const lid = box(w, 2, d + 2, darken(color, 0.2));
        lid.position.set(0, h + 1, 1);
        add(lid);
        const keys = box(w - 6, 3, 9, '#f6f5f1');
        keys.position.set(0, h * 0.6, d / 2 + 3);
        add(keys);
        const fallboard = box(w - 6, 6, 2, darken(color, 0.3));
        fallboard.position.set(0, h * 0.6 + 4, d / 2 + 6);
        add(fallboard);
        const bench = box(w * 0.4, 3, 12, darken(color, 0.1));
        bench.position.set(0, 18, d / 2 + 16);
        add(bench);
      }
      break;
    }

    case 'drumKit': {
      const bass = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.42, h * 0.42, 14, 26), material(color));
      bass.rotation.x = Math.PI / 2;
      bass.position.set(0, h * 0.42, d / 4);
      bass.castShadow = true;
      add(bass);
      const snare = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 6, 22), material(lighten(color, 0.2)));
      snare.position.set(-w / 4, 24, 0);
      snare.castShadow = true;
      add(snare);
      for (const [sx, radius, height] of [
        [-0.5, 6, 32],
        [0.15, 7, 34],
        [0.55, 8, 30],
      ] as const) {
        const tom = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 8, 20), material(color));
        tom.position.set(sx * (w / 2), height, -d / 4);
        tom.castShadow = true;
        add(tom);
      }
      for (const [sx, sz, height] of [
        [-0.85, -0.2, 44],
        [0.85, -0.1, 42],
      ] as const) {
        const cymbal = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 0.5, 24), material('#c8a94a', { metalness: 0.6, roughness: 0.3 }));
        cymbal.position.set(sx * (w / 2), height, sz * (d / 2));
        cymbal.rotation.z = 0.12;
        add(cymbal);
        const stand = cylinder(0.5, height, '#6f747d');
        stand.position.set(sx * (w / 2), height / 2, sz * (d / 2));
        add(stand);
      }
      const stool = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 3, 20), material('#3a3e45'));
      stool.position.set(0, 20, d / 2 - 4);
      add(stool);
      break;
    }

    case 'amp': {
      const cab = box(w, h, d, color);
      cab.position.y = h / 2;
      add(cab);
      const grille = box(w - 3, h - 8, 0.6, lighten(color, 0.25));
      grille.position.set(0, h / 2 - 2, d / 2 + 0.3);
      add(grille);
      const panel = box(w - 4, 3, 1, darken(color, 0.4));
      panel.position.set(0, h - 3, d / 2 + 0.4);
      add(panel);
      break;
    }

    case 'toilet': {
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(w / 2.4, w / 3, h * 0.5, 22), material(color));
      bowl.position.set(0, h * 0.25, d / 6);
      bowl.castShadow = true;
      add(bowl);
      const seat = new THREE.Mesh(new THREE.CylinderGeometry(w / 2.2, w / 2.2, 2, 22), material(lighten(color, 0.2)));
      seat.scale.z = 1.25;
      seat.position.set(0, h * 0.5, d / 6);
      add(seat);
      const cistern = box(w, h * 0.55, 7, color);
      cistern.position.set(0, h * 0.5, -d / 2 + 4);
      add(cistern);
      break;
    }

    case 'sink': {
      const cabinet = box(w, h - 4, d, color);
      cabinet.position.y = (h - 4) / 2;
      add(cabinet);
      const counter = box(w + 1, 2, d + 1, lighten(color, 0.3));
      counter.position.y = h - 3;
      add(counter);
      const basins = w > 45 ? [-1, 1] : [0];
      for (const side of basins) {
        const basin = new THREE.Mesh(
          new THREE.CylinderGeometry(Math.min(7, w / (basins.length * 3)), 5, 3, 22),
          material('#ffffff'),
        );
        basin.position.set(side * (w / 4), h - 1.5, 0);
        add(basin);
        const tap = cylinder(0.5, 7, '#b9bfc9');
        tap.position.set(side * (w / 4), h + 1.5, -d / 2 + 4);
        add(tap);
      }
      break;
    }

    case 'shower': {
      const tray = box(w, 4, d, lighten(color, 0.25));
      tray.position.y = 2;
      add(tray);
      const glass = new THREE.MeshStandardMaterial({
        color: '#cfe3ec',
        transparent: true,
        opacity: 0.22,
        roughness: 0.08,
        metalness: 0.2,
      });
      const front = new THREE.Mesh(new THREE.BoxGeometry(w, h - 4, 0.6), glass);
      front.position.set(0, (h - 4) / 2 + 4, d / 2);
      add(front);
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.6, h - 4, d), glass.clone());
      side.position.set(w / 2, (h - 4) / 2 + 4, 0);
      add(side);
      const head = cylinder(2.4, 1.4, '#b9bfc9');
      head.position.set(-w / 4, h - 8, -d / 2 + 5);
      add(head);
      const riser = cylinder(0.5, 14, '#b9bfc9');
      riser.position.set(-w / 4, h - 15, -d / 2 + 2);
      add(riser);
      break;
    }

    case 'bathtub': {
      const shell = box(w, h, d, color);
      shell.position.y = h / 2;
      add(shell);
      const water = box(w - 6, 2, d - 6, '#d8ecf5');
      water.position.y = h - 2;
      add(water);
      const tap = cylinder(0.6, 8, '#b9bfc9');
      tap.position.set(-w / 2 + 5, h + 2, 0);
      add(tap);
      break;
    }

    case 'floorSpeaker': {
      const cab = box(w, h, d, color);
      cab.position.y = h / 2;
      add(cab);
      for (const [cy, radius] of [
        [h * 0.28, w / 3],
        [h * 0.62, w / 4.5],
        [h * 0.82, w / 7],
      ] as const) {
        const driver = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 1, 20), material(darken(color, 0.5)));
        driver.rotation.x = Math.PI / 2;
        driver.position.set(0, cy, d / 2 + 0.4);
        add(driver);
      }
      break;
    }

    case 'monitor': {
      const standBase = box(w / 3, 1.2, d, darken(color, 0.2));
      standBase.position.y = 0.6;
      add(standBase);
      const neck = box(2.5, h * 0.3, 2, darken(color, 0.2));
      neck.position.y = h * 0.15;
      add(neck);
      const panel = box(w, h * 0.7, 1.4, color);
      panel.position.set(0, h * 0.3 + (h * 0.7) / 2, 0);
      add(panel);
      const screen = box(w - 1.6, h * 0.7 - 1.6, 0.3, lighten(color, 0.55));
      screen.position.set(0, panel.position.y, 0.9);
      add(screen);
      break;
    }

    case 'laptop': {
      const base = box(w, 1, d, color);
      base.position.y = 0.5;
      add(base);
      const keys = box(w - 2, 0.3, d - 3, lighten(color, 0.25));
      keys.position.set(0, 1.2, 1);
      add(keys);
      const lid = new THREE.Group();
      lid.position.set(0, 1, -d / 2 + 0.5);
      lid.rotation.x = -0.28;
      const panel = box(w, h - 1, 0.6, darken(color, 0.15));
      panel.position.y = (h - 1) / 2;
      lid.add(panel);
      const screen = box(w - 1.6, h - 2.6, 0.2, lighten(color, 0.5));
      screen.position.set(0, (h - 1) / 2, 0.45);
      lid.add(screen);
      add(lid);
      break;
    }

    case 'printer': {
      const body = box(w, h, d, color);
      body.position.y = h / 2;
      add(body);
      const tray = box(w - 3, 1, d * 0.6, lighten(color, 0.25));
      tray.position.set(0, h - 2, d / 2 - 1);
      add(tray);
      const panel = box(w / 3, 1.2, 3, darken(color, 0.3));
      panel.position.set(-w / 4, h + 0.4, d / 2 - 4);
      add(panel);
      break;
    }

    case 'gameConsole': {
      const body = box(w, h, d, color);
      body.position.y = h / 2;
      add(body);
      const strip = box(w - 2, 0.4, 1.5, lighten(color, 0.4));
      strip.position.set(0, h + 0.1, d / 2 - 2);
      add(strip);
      break;
    }

    case 'speaker':
    case 'wallSpeaker': {
      const cab = box(w, h, d, color);
      cab.position.y = h / 2;
      add(cab);
      const driver = new THREE.Mesh(new THREE.CylinderGeometry(w / 2.8, w / 2.8, 0.8, 18), material(darken(color, 0.45)));
      driver.rotation.x = Math.PI / 2;
      driver.position.set(0, h * 0.4, d / 2 + 0.3);
      add(driver);
      break;
    }

    case 'mug': {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2.4, h, 20), material(color));
      cup.position.y = h / 2;
      cup.castShadow = true;
      add(cup);
      const handle = new THREE.Mesh(new THREE.TorusGeometry(h / 3.2, 0.4, 8, 16, Math.PI * 1.2), material(color));
      handle.position.set(w / 2, h / 2, 0);
      handle.rotation.y = Math.PI / 2;
      add(handle);
      break;
    }

    case 'vase': {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(w / 2.6, w / 2, h, 22), material(color));
      body.position.y = h / 2;
      body.castShadow = true;
      add(body);
      const stems = new THREE.Mesh(new THREE.SphereGeometry(w / 1.6, 14, 10), material('#7aa86f'));
      stems.scale.y = 0.7;
      stems.position.y = h + w / 3;
      add(stems);
      break;
    }

    case 'photoFrame': {
      const frame = box(w, h, Math.max(0.8, d / 3), color);
      frame.position.set(0, h / 2, -d / 4);
      frame.rotation.x = 0.12;
      add(frame);
      const photo = box(w - 2, h - 2, 0.2, lighten(color, 0.45));
      photo.position.set(0, h / 2, -d / 4 + 0.6);
      photo.rotation.x = 0.12;
      add(photo);
      const prop = box(1.5, h * 0.6, 2, darken(color, 0.3));
      prop.position.set(0, h * 0.3, d / 4);
      prop.rotation.x = -0.35;
      add(prop);
      break;
    }

    case 'deskClock': {
      const body = box(w, h, d, color);
      body.position.y = h / 2;
      add(body);
      const face = new THREE.Mesh(new THREE.CircleGeometry(Math.min(w, h) / 2.6, 18), material('#f6f5f1'));
      face.position.set(0, h / 2, d / 2 + 0.1);
      add(face);
      break;
    }

    case 'headphones': {
      const band = new THREE.Mesh(new THREE.TorusGeometry(w / 2.4, 0.8, 8, 20, Math.PI), material(color));
      band.position.y = h - w / 2.4;
      add(band);
      for (const side of [-1, 1]) {
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(w / 3.4, w / 3.4, 1.6, 18), material(darken(color, 0.15)));
        cup.rotation.z = Math.PI / 2;
        cup.position.set(side * (w / 2.4), h - w / 2.4, 0);
        add(cup);
      }
      const stand = cylinder(1, h - w / 2.4, darken(color, 0.4));
      stand.position.y = (h - w / 2.4) / 2;
      add(stand);
      break;
    }

    default: {
      // Round items read better as a cylinder; everything else as a box.
      const generic =
        definitionFor(item.type).shape === 'round'
          ? (() => {
              const mesh = cylinder(w / 2, h, color);
              mesh.position.y = h / 2;
              return mesh;
            })()
          : (() => {
              const mesh = box(w, h, d, color);
              mesh.position.y = h / 2;
              return mesh;
            })();
      add(generic);
    }
  }

  return group;
}

function disposeTree(root: THREE.Object3D): void {
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const entry of materials) entry.dispose();
  });
}
