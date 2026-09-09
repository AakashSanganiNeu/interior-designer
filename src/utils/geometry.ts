import { clamp, normalizeRotation } from '../models/room';
import type { ExtensionKind, Room, RoomExtension, RoomItem, Vec2, WallSide } from '../models/room';
import { definitionFor, surfaceHeightFor } from '../models/catalog';

/** Nominal wall thickness in inches. Walls are drawn outside the stated room dimensions. */
export const WALL_THICKNESS = 5;

export type Footprint = {
  position: Vec2;
  width: number;
  depth: number;
  rotation: number;
};

export type Bounds = { minX: number; minY: number; maxX: number; maxY: number };

export type Wall = WallSide;

/**
 * A rectangular piece of floor: the room itself, or one of its extensions.
 * Items live in whichever region contains them, and are clamped to it.
 */
export type Region = Bounds & {
  id: string;
  kind: 'room' | ExtensionKind;
  name: string;
  /** Floor-to-ceiling height of this space. */
  height: number;
  /** The extension this region came from, if it is not the main room. */
  extension: RoomExtension | null;
};

export const MAIN_REGION_ID = 'room';

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

export function mainRegion(room: Room): Region {
  return {
    id: MAIN_REGION_ID,
    kind: 'room',
    name: room.name || 'Room',
    height: room.heightInches,
    extension: null,
    minX: 0,
    minY: 0,
    maxX: room.widthInches,
    maxY: room.depthInches,
  };
}

/** Where an extension sits in plan coordinates; it projects outside the room. */
export function extensionRegion(room: Room, extension: RoomExtension): Region {
  const base = {
    id: extension.id,
    kind: extension.kind,
    name: extension.name,
    height: extension.heightInches ?? room.heightInches,
    extension,
  };
  switch (extension.wall) {
    case 'top':
      return { ...base, minX: extension.along, maxX: extension.along + extension.width, minY: -extension.depth, maxY: 0 };
    case 'bottom':
      return {
        ...base,
        minX: extension.along,
        maxX: extension.along + extension.width,
        minY: room.depthInches,
        maxY: room.depthInches + extension.depth,
      };
    case 'left':
      return { ...base, minX: -extension.depth, maxX: 0, minY: extension.along, maxY: extension.along + extension.width };
    case 'right':
      return {
        ...base,
        minX: room.widthInches,
        maxX: room.widthInches + extension.depth,
        minY: extension.along,
        maxY: extension.along + extension.width,
      };
  }
}

export function regionsOf(room: Room): Region[] {
  return [mainRegion(room), ...room.extensions.map((extension) => extensionRegion(room, extension))];
}

export function regionById(room: Room, id: string): Region {
  return regionsOf(room).find((region) => region.id === id) ?? mainRegion(room);
}

function boundsContain(bounds: Bounds, point: Vec2, slack = 0): boolean {
  return (
    point.x >= bounds.minX - slack &&
    point.x <= bounds.maxX + slack &&
    point.y >= bounds.minY - slack &&
    point.y <= bounds.maxY + slack
  );
}

/** The region a point falls in; extensions win over the room on a shared edge. */
export function regionAt(room: Room, point: Vec2): Region {
  const regions = regionsOf(room);
  for (let i = regions.length - 1; i >= 1; i -= 1) {
    if (boundsContain(regions[i], point)) return regions[i];
  }
  if (boundsContain(regions[0], point)) return regions[0];
  // Outside everything: fall back to the nearest region by centre distance.
  let best = regions[0];
  let bestDistance = Infinity;
  for (const region of regions) {
    const cx = (region.minX + region.maxX) / 2;
    const cy = (region.minY + region.maxY) / 2;
    const distance = Math.hypot(point.x - cx, point.y - cy);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = region;
    }
  }
  return best;
}

/** The whole plan's extent, including extensions, used for framing and drawing. */
export function planBounds(room: Room): Bounds {
  const regions = regionsOf(room);
  return {
    minX: Math.min(...regions.map((region) => region.minX)),
    minY: Math.min(...regions.map((region) => region.minY)),
    maxX: Math.max(...regions.map((region) => region.maxX)),
    maxY: Math.max(...regions.map((region) => region.maxY)),
  };
}

/** Length of the wall an extension is attached to. */
export function wallSpan(room: Room, wall: Wall): number {
  return wall === 'top' || wall === 'bottom' ? room.widthInches : room.depthInches;
}

/**
 * The stretch of the shared wall an attached space actually touches. A space
 * wider than that wall overhangs the room's corner, so only this part of it can
 * hold a doorway.
 */
export function sharedRange(room: Room, extension: RoomExtension): { start: number; end: number } {
  const span = wallSpan(room, extension.wall);
  return {
    start: Math.max(0, extension.along),
    end: Math.min(span, extension.along + extension.width),
  };
}

/** The opening an extension makes in the shared wall, measured along that wall. */
export function extensionOpening(room: Room, extension: RoomExtension): { start: number; end: number } {
  const shared = sharedRange(room, extension);
  const available = Math.max(0, shared.end - shared.start);
  const width = clamp(extension.openingWidth, 0, available);
  const centre = clamp(extension.along + extension.width / 2, shared.start + width / 2, shared.end - width / 2);
  return { start: centre - width / 2, end: centre + width / 2 };
}

export function footprintOf(item: RoomItem): Footprint {
  return {
    position: item.position,
    width: item.size.width,
    depth: item.size.depth,
    rotation: item.rotation,
  };
}

/** Corners in clockwise order, starting from the item's local top-left. */
export function corners(fp: Footprint): Vec2[] {
  const angle = toRadians(fp.rotation);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const hw = fp.width / 2;
  const hd = fp.depth / 2;
  return [
    { x: -hw, y: -hd },
    { x: hw, y: -hd },
    { x: hw, y: hd },
    { x: -hw, y: hd },
  ].map((p) => ({
    x: fp.position.x + p.x * cos - p.y * sin,
    y: fp.position.y + p.x * sin + p.y * cos,
  }));
}

export function boundsOf(fp: Footprint): Bounds {
  const pts = corners(fp);
  return {
    minX: Math.min(...pts.map((p) => p.x)),
    minY: Math.min(...pts.map((p) => p.y)),
    maxX: Math.max(...pts.map((p) => p.x)),
    maxY: Math.max(...pts.map((p) => p.y)),
  };
}

/** Half-extents of the axis-aligned box that contains the rotated footprint. */
export function rotatedHalfExtents(fp: Footprint): { hx: number; hy: number } {
  const angle = toRadians(fp.rotation);
  const cos = Math.abs(Math.cos(angle));
  const sin = Math.abs(Math.sin(angle));
  return {
    hx: (fp.width * cos + fp.depth * sin) / 2,
    hy: (fp.width * sin + fp.depth * cos) / 2,
  };
}

/**
 * Keeps a floor item's rotated footprint inside one region. Items larger than
 * the region on an axis are centred on it rather than jammed against a wall.
 */
export function clampToRegion(fp: Footprint, region: Bounds): Vec2 {
  const { hx, hy } = rotatedHalfExtents(fp);
  const width = region.maxX - region.minX;
  const depth = region.maxY - region.minY;
  const x =
    2 * hx >= width ? (region.minX + region.maxX) / 2 : clamp(fp.position.x, region.minX + hx, region.maxX - hx);
  const y =
    2 * hy >= depth ? (region.minY + region.maxY) / 2 : clamp(fp.position.y, region.minY + hy, region.maxY - hy);
  return { x, y };
}

/** Clamps into whichever region the item is currently over. */
export function clampToRoom(fp: Footprint, room: Room): Vec2 {
  return clampToRegion(fp, regionAt(room, fp.position));
}

/** Separating-axis test between two rotated rectangles. Touching edges do not count. */
export function footprintsOverlap(a: Footprint, b: Footprint): boolean {
  const polyA = corners(a);
  const polyB = corners(b);
  const axes = [...edgeNormals(polyA), ...edgeNormals(polyB)];
  const epsilon = 1e-6;
  for (const axis of axes) {
    const projA = project(polyA, axis);
    const projB = project(polyB, axis);
    if (projA.max <= projB.min + epsilon || projB.max <= projA.min + epsilon) return false;
  }
  return true;
}

function edgeNormals(poly: Vec2[]): Vec2[] {
  const normals: Vec2[] = [];
  for (let i = 0; i < poly.length; i += 1) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const edge = { x: q.x - p.x, y: q.y - p.y };
    const length = Math.hypot(edge.x, edge.y) || 1;
    normals.push({ x: -edge.y / length, y: edge.x / length });
  }
  return normals;
}

function project(poly: Vec2[], axis: Vec2): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  for (const p of poly) {
    const d = p.x * axis.x + p.y * axis.y;
    min = Math.min(min, d);
    max = Math.max(max, d);
  }
  return { min, max };
}

/**
 * Ids of items whose footprints intersect a sibling's footprint. Items are only
 * compared against others standing on the same thing, so a lamp on a dresser
 * clashes with a vase on that dresser but not with the dresser itself.
 */
export function collidingItemIds(room: Room): Set<string> {
  const hits = new Set<string>();
  const groups = new Map<string, RoomItem[]>();
  for (const item of room.items) {
    if (definitionFor(item.type).mount === 'wall') continue;
    if (!item.support && !occupiesFloor(item)) continue;
    const key = item.support?.hostId ?? '#floor';
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  for (const group of groups.values()) {
    for (let i = 0; i < group.length; i += 1) {
      for (let j = i + 1; j < group.length; j += 1) {
        if (footprintsOverlap(footprintOf(group[i]), footprintOf(group[j]))) {
          hits.add(group[i].id);
          hits.add(group[j].id);
        }
      }
    }
  }
  return hits;
}

/** Rugs, wall fittings and other pass-over items are excluded from collision checks. */
function occupiesFloor(item: RoomItem): boolean {
  if (definitionFor(item.type).mount === 'wall') return false;
  return item.type !== 'rug';
}

/** Rotates a point about the origin by clockwise degrees. */
export function rotatePoint(point: Vec2, degrees: number): Vec2 {
  const angle = toRadians(degrees);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return { x: point.x * cos - point.y * sin, y: point.x * sin + point.y * cos };
}

/** World point expressed in a host item's local frame. */
export function toHostLocal(world: Vec2, host: RoomItem): Vec2 {
  return rotatePoint({ x: world.x - host.position.x, y: world.y - host.position.y }, -host.rotation);
}

/** Host-local offset expressed as a world point. */
export function fromHostLocal(offset: Vec2, host: RoomItem): Vec2 {
  const rotated = rotatePoint(offset, host.rotation);
  return { x: host.position.x + rotated.x, y: host.position.y + rotated.y };
}

/** Keeps a stacked item's footprint on its host's top rather than overhanging it. */
export function clampOffsetToHost(offset: Vec2, item: RoomItem, host: RoomItem): Vec2 {
  const relative = item.support?.rotationOffset ?? item.rotation - host.rotation;
  const { hx, hy } = rotatedHalfExtents({
    position: { x: 0, y: 0 },
    width: item.size.width,
    depth: item.size.depth,
    rotation: relative,
  });
  const limitX = Math.max(0, host.size.width / 2 - hx);
  const limitY = Math.max(0, host.size.depth / 2 - hy);
  return { x: clamp(offset.x, -limitX, limitX), y: clamp(offset.y, -limitY, limitY) };
}

/** True when other items may be stood on this one. */
export function canHost(item: RoomItem): boolean {
  return Boolean(definitionFor(item.type).surface) && !item.support;
}

/**
 * The topmost surface under a point, used to decide what a dragged item lands
 * on. Later items win, matching the plan's paint order.
 */
export function findSurfaceAt(room: Room, point: Vec2, excludeId?: string): RoomItem | null {
  let found: RoomItem | null = null;
  for (const item of room.items) {
    if (item.id === excludeId || !canHost(item)) continue;
    if (containsPoint(footprintOf(item), point)) found = item;
  }
  return found;
}

export function containsPoint(fp: Footprint, point: Vec2): boolean {
  const local = rotatePoint({ x: point.x - fp.position.x, y: point.y - fp.position.y }, -fp.rotation);
  return Math.abs(local.x) <= fp.width / 2 && Math.abs(local.y) <= fp.depth / 2;
}

/** Height of the surface an item stands on: its host's top, or the floor. */
export function elevationOf(item: RoomItem, room: Room): number {
  if (!item.support) return 0;
  const host = room.items.find((candidate) => candidate.id === item.support?.hostId);
  return host ? surfaceHeightFor(host) : 0;
}

export function snapToStep(value: number, step: number): number {
  if (step <= 0) return value;
  return Math.round(value / step) * step;
}

/** Nudges a floor item flush against any wall of its region it is already close to. */
export function snapFloorToWalls(fp: Footprint, room: Room, threshold: number): Vec2 {
  const region = regionAt(room, fp.position);
  const { hx, hy } = rotatedHalfExtents(fp);
  let { x, y } = fp.position;
  if (Math.abs(x - (region.minX + hx)) <= threshold) x = region.minX + hx;
  if (Math.abs(region.maxX - hx - x) <= threshold) x = region.maxX - hx;
  if (Math.abs(y - (region.minY + hy)) <= threshold) y = region.minY + hy;
  if (Math.abs(region.maxY - hy - y) <= threshold) y = region.maxY - hy;
  return { x, y };
}

/** Nearest side of a region to a point. */
export function nearestWallOf(region: Bounds, position: Vec2): Wall {
  const distances: { wall: Wall; d: number }[] = [
    { wall: 'top', d: Math.abs(position.y - region.minY) },
    { wall: 'bottom', d: Math.abs(region.maxY - position.y) },
    { wall: 'left', d: Math.abs(position.x - region.minX) },
    { wall: 'right', d: Math.abs(region.maxX - position.x) },
  ];
  distances.sort((a, b) => a.d - b.d);
  return distances[0].wall;
}

export function nearestWall(position: Vec2, room: Room): Wall {
  return nearestWallOf(mainRegion(room), position);
}

export function rotationForWall(wall: Wall): number {
  switch (wall) {
    case 'top':
      return 0;
    case 'right':
      return 90;
    case 'bottom':
      return 180;
    case 'left':
      return 270;
  }
}

export type WallPlacement = { position: Vec2; rotation: number; wall: Wall; regionId: string };

/**
 * Where a wall-mounted item is fixed: the region it belongs to and which of that
 * region's sides. Position is authoritative, since wall items are always snapped
 * onto a wall line; rotation only breaks ties between two coincident walls.
 */
export function wallPlacementOf(item: RoomItem, room: Room): { wall: Wall; regionId: string } {
  const region = regionAt(room, item.position);
  const byPosition = nearestWallOf(region, item.position);
  const byRotation = normalizeRotation(item.rotation);
  const wall =
    Math.abs(byRotation - rotationForWall(byPosition)) < 45 ? byPosition : wallForRotation(byRotation);
  return { wall, regionId: region.id };
}

/** Kept for callers that only care about the main room's walls. */
export function wallOfItem(item: RoomItem, room: Room): Wall {
  return wallPlacementOf(item, room).wall;
}

function wallForRotation(rotation: number): Wall {
  if (rotation >= 45 && rotation < 135) return 'right';
  if (rotation >= 135 && rotation < 225) return 'bottom';
  if (rotation >= 225 && rotation < 315) return 'left';
  return 'top';
}

/**
 * Places a wall item on the nearest wall of whichever region the pointer is in:
 * centred on that wall's line, rotated to match, and kept within its span. This
 * is what lets a poster hang inside a bathroom extension as well as the room.
 */
export function snapToWall(position: Vec2, item: RoomItem, room: Room): WallPlacement {
  const region = regionAt(room, position);
  const wall = nearestWallOf(region, position);
  const half = item.size.width / 2;
  if (wall === 'top' || wall === 'bottom') {
    const span = region.maxX - region.minX;
    return {
      position: {
        x:
          span <= item.size.width
            ? (region.minX + region.maxX) / 2
            : clamp(position.x, region.minX + half, region.maxX - half),
        y: wall === 'top' ? region.minY : region.maxY,
      },
      rotation: rotationForWall(wall),
      wall,
      regionId: region.id,
    };
  }
  const span = region.maxY - region.minY;
  return {
    position: {
      x: wall === 'left' ? region.minX : region.maxX,
      y:
        span <= item.size.width
          ? (region.minY + region.maxY) / 2
          : clamp(position.y, region.minY + half, region.maxY - half),
    },
    rotation: rotationForWall(wall),
    wall,
    regionId: region.id,
  };
}

/** Inward normal of a wall, used to offset wall items into the wall band in 3D. */
export function inwardNormal(wall: Wall): Vec2 {
  switch (wall) {
    case 'top':
      return { x: 0, y: 1 };
    case 'bottom':
      return { x: 0, y: -1 };
    case 'left':
      return { x: 1, y: 0 };
    case 'right':
      return { x: -1, y: 0 };
  }
}

export function formatInches(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  const feet = Math.floor(Math.abs(rounded) / 12);
  const inches = Math.round((Math.abs(rounded) - feet * 12) * 10) / 10;
  const sign = rounded < 0 ? '-' : '';
  if (feet === 0) return `${sign}${inches}"`;
  return `${sign}${feet}' ${inches}"`;
}
