import { clamp, normalizeRotation } from '../models/layout';
import type { Layout, RoomItem, Space, SpaceKind, Vec2, WallSide } from '../models/layout';
import { definitionFor, surfaceHeightFor } from '../models/catalog';

/** Nominal wall thickness in inches. Rooms sit this far apart to share a wall. */
export const WALL_THICKNESS = 5;

export type Footprint = {
  position: Vec2;
  width: number;
  depth: number;
  rotation: number;
};

export type Bounds = { minX: number; minY: number; maxX: number; maxY: number };

export type Wall = WallSide;

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

// ---------------------------------------------------------------- rooms

export function spaceBounds(space: Space): Bounds {
  return { minX: space.x, minY: space.y, maxX: space.x + space.width, maxY: space.y + space.depth };
}

export function spaceCentre(space: Space): Vec2 {
  return { x: space.x + space.width / 2, y: space.y + space.depth / 2 };
}

function boundsContain(bounds: Bounds, point: Vec2, slack = 0): boolean {
  return (
    point.x >= bounds.minX - slack &&
    point.x <= bounds.maxX + slack &&
    point.y >= bounds.minY - slack &&
    point.y <= bounds.maxY + slack
  );
}

/** The topmost room a point is inside, if any. Later rooms win. */
export function spaceContaining(layout: Layout, point: Vec2, slack = 0): Space | null {
  for (let i = layout.spaces.length - 1; i >= 0; i -= 1) {
    if (boundsContain(spaceBounds(layout.spaces[i]), point, slack)) return layout.spaces[i];
  }
  return null;
}

/** The room a point belongs to: the one it is inside, else the nearest one. */
export function spaceAt(layout: Layout, point: Vec2): Space | null {
  const inside = spaceContaining(layout, point);
  if (inside) return inside;
  let best: Space | null = null;
  let bestDistance = Infinity;
  for (const space of layout.spaces) {
    const centre = spaceCentre(space);
    const distance = Math.hypot(point.x - centre.x, point.y - centre.y);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = space;
    }
  }
  return best;
}

export function spaceById(layout: Layout, id: string): Space | null {
  return layout.spaces.find((space) => space.id === id) ?? null;
}

/** The whole plan's extent, walls included, used for framing and drawing. */
export function planBounds(layout: Layout): Bounds {
  if (layout.spaces.length === 0) return { minX: 0, minY: 0, maxX: 120, maxY: 120 };
  const t = WALL_THICKNESS;
  return {
    minX: Math.min(...layout.spaces.map((space) => space.x - t)),
    minY: Math.min(...layout.spaces.map((space) => space.y - t)),
    maxX: Math.max(...layout.spaces.map((space) => space.x + space.width + t)),
    maxY: Math.max(...layout.spaces.map((space) => space.y + space.depth + t)),
  };
}

/** Rooms that overlap another room, which is always a mistake worth flagging. */
export function overlappingSpaceIds(layout: Layout): Set<string> {
  const hits = new Set<string>();
  const epsilon = 0.5;
  for (let i = 0; i < layout.spaces.length; i += 1) {
    for (let j = i + 1; j < layout.spaces.length; j += 1) {
      const a = spaceBounds(layout.spaces[i]);
      const b = spaceBounds(layout.spaces[j]);
      const overlaps =
        a.minX < b.maxX - epsilon &&
        b.minX < a.maxX - epsilon &&
        a.minY < b.maxY - epsilon &&
        b.minY < a.maxY - epsilon;
      if (overlaps) {
        hits.add(layout.spaces[i].id);
        hits.add(layout.spaces[j].id);
      }
    }
  }
  return hits;
}

// ---------------------------------------------------------------- walls

/**
 * One stretch of wall. `axis` is the direction it runs: `h` walls run along x at
 * a fixed y, `v` walls run along y at a fixed x. `line` is that fixed coordinate
 * — the wall's centre line — and `from`/`to` bound it along its length.
 *
 * Walls are built per room and then merged, so two rooms a wall's thickness
 * apart end up sharing one wall rather than standing back to back.
 */
export type WallBand = {
  key: string;
  axis: 'h' | 'v';
  line: number;
  from: number;
  to: number;
  height: number;
  /** Rooms this wall encloses: one for an outside wall, two for a shared one. */
  spaceIds: string[];
};

const bandKey = (axis: 'h' | 'v', line: number) => `${axis}:${Math.round(line * 100) / 100}`;

/** The four walls of one room, each extended to cover its corners. */
function bandsOfSpace(space: Space): WallBand[] {
  const t = WALL_THICKNESS;
  const from = { h: space.x - t / 2, v: space.y - t / 2 };
  const to = { h: space.x + space.width + t / 2, v: space.y + space.depth + t / 2 };
  const make = (axis: 'h' | 'v', line: number): WallBand => ({
    key: bandKey(axis, line),
    axis,
    line,
    from: from[axis],
    to: to[axis],
    height: space.height,
    spaceIds: [space.id],
  });
  return [
    make('h', space.y - t / 2),
    make('h', space.y + space.depth + t / 2),
    make('v', space.x - t / 2),
    make('v', space.x + space.width + t / 2),
  ];
}

/** Every wall in the plan, with collinear overlapping stretches merged. */
export function wallBands(layout: Layout): WallBand[] {
  const groups = new Map<string, WallBand[]>();
  for (const space of layout.spaces) {
    for (const band of bandsOfSpace(space)) {
      const group = groups.get(band.key);
      if (group) group.push(band);
      else groups.set(band.key, [band]);
    }
  }

  const merged: WallBand[] = [];
  for (const group of groups.values()) {
    group.sort((a, b) => a.from - b.from);
    let current = { ...group[0], spaceIds: [...group[0].spaceIds] };
    for (const band of group.slice(1)) {
      if (band.from <= current.to + 0.01) {
        current.to = Math.max(current.to, band.to);
        current.height = Math.max(current.height, band.height);
        for (const id of band.spaceIds) if (!current.spaceIds.includes(id)) current.spaceIds.push(id);
      } else {
        merged.push(current);
        current = { ...band, spaceIds: [...band.spaceIds] };
      }
    }
    merged.push(current);
  }
  return merged;
}

/** Distance from a point to a wall, and where along that wall it lands. */
function bandDistance(band: WallBand, point: Vec2): { distance: number; along: number } {
  const across = band.axis === 'h' ? point.y - band.line : point.x - band.line;
  const rawAlong = band.axis === 'h' ? point.x : point.y;
  const along = clamp(rawAlong, band.from, band.to);
  const overshoot = rawAlong - along;
  return { distance: Math.hypot(across, overshoot), along };
}

export function nearestBand(layout: Layout, point: Vec2): WallBand | null {
  let best: WallBand | null = null;
  let bestDistance = Infinity;
  for (const band of wallBands(layout)) {
    const { distance } = bandDistance(band, point);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = band;
    }
  }
  return best;
}

/** The wall a fitting is mounted on: the one its centre sits on. */
export function bandOfItem(layout: Layout, item: RoomItem): WallBand | null {
  return nearestBand(layout, item.position);
}

/**
 * Which way a fitting on this wall should face. `rotation` 0 means the item's
 * front points at +y, so it belongs on a wall along the top of a room; the four
 * quarter turns cover the four sides.
 */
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

/** The wall side an item's rotation corresponds to. */
export function wallForRotation(rotation: number): Wall {
  const r = normalizeRotation(rotation);
  if (r >= 45 && r < 135) return 'right';
  if (r >= 135 && r < 225) return 'bottom';
  if (r >= 225 && r < 315) return 'left';
  return 'top';
}

export type WallPlacement = { position: Vec2; rotation: number; band: WallBand; wall: Wall };

/**
 * Puts a wall fitting on the wall nearest the pointer, anywhere in the plan —
 * an outside wall or one shared between two rooms. It is centred on that wall's
 * line, kept within its length, and turned to face the room the pointer is in.
 */
export function snapToWall(position: Vec2, item: RoomItem, layout: Layout): WallPlacement | null {
  const band = nearestBand(layout, position);
  if (!band) return null;

  const half = item.size.width / 2;
  const room = band.to - band.from <= item.size.width;
  const along = room
    ? (band.from + band.to) / 2
    : clamp(band.axis === 'h' ? position.x : position.y, band.from + half, band.to - half);

  // Face whichever room the pointer came from; ties fall to the first room.
  const inside = spaceContaining(layout, position, WALL_THICKNESS) ?? spaceById(layout, band.spaceIds[0]);
  const centre = inside ? spaceCentre(inside) : { x: band.line, y: band.line };
  const wall: Wall =
    band.axis === 'h' ? (centre.y > band.line ? 'top' : 'bottom') : centre.x > band.line ? 'left' : 'right';

  return {
    position: band.axis === 'h' ? { x: along, y: band.line } : { x: band.line, y: along },
    rotation: rotationForWall(wall),
    band,
    wall,
  };
}

/**
 * The rooms a stretch of wall separates, split by which side of it they are on:
 * `positive` rooms lie beyond the line (larger x or y), `negative` before it.
 * A stretch with rooms on both sides is an interior wall; one with rooms on a
 * single side is an outside wall.
 */
export function adjacentSpaces(
  layout: Layout,
  axis: 'h' | 'v',
  line: number,
  from: number,
  to: number,
): { negative: string[]; positive: string[] } {
  const t = WALL_THICKNESS;
  const negative: string[] = [];
  const positive: string[] = [];

  for (const space of layout.spaces) {
    const bounds = spaceBounds(space);
    const spanFrom = axis === 'h' ? bounds.minX - t / 2 : bounds.minY - t / 2;
    const spanTo = axis === 'h' ? bounds.maxX + t / 2 : bounds.maxY + t / 2;
    if (Math.min(spanTo, to) - Math.max(spanFrom, from) <= 0.5) continue;

    const near = axis === 'h' ? bounds.minY - t / 2 : bounds.minX - t / 2;
    const far = axis === 'h' ? bounds.maxY + t / 2 : bounds.maxX + t / 2;
    if (Math.abs(near - line) < 0.6) positive.push(space.id);
    else if (Math.abs(far - line) < 0.6) negative.push(space.id);
  }
  return { negative, positive };
}

/**
 * Whether a wall stands between the camera and every room it serves, in which
 * case hiding it lets the view into those rooms. An interior wall — rooms on
 * both sides — never blocks, since one of them is always being looked into.
 */
export function wallBlocksView(
  cameraAcross: number,
  line: number,
  negative: number,
  positive: number,
): boolean {
  if (negative > 0 && positive > 0) return false;
  if (negative > 0) return cameraAcross > line;
  if (positive > 0) return cameraAcross < line;
  return false;
}

/**
 * The longest stretch of wall a room shares with any other room, which is where
 * a door between the two belongs. Rooms only count when they sit on opposite
 * sides of the wall and actually run alongside each other.
 */
export function sharedWallWith(
  layout: Layout,
  space: Space,
): { band: WallBand; from: number; to: number; other: Space } | null {
  const own = spaceBounds(space);
  const ownCentre = spaceCentre(space);
  let best: { band: WallBand; from: number; to: number; other: Space } | null = null;

  for (const band of wallBands(layout)) {
    if (!band.spaceIds.includes(space.id)) continue;
    for (const id of band.spaceIds) {
      if (id === space.id) continue;
      const other = layout.spaces.find((candidate) => candidate.id === id);
      if (!other) continue;
      const otherBounds = spaceBounds(other);
      const otherCentre = spaceCentre(other);
      const ownSide = Math.sign((band.axis === 'h' ? ownCentre.y : ownCentre.x) - band.line);
      const otherSide = Math.sign((band.axis === 'h' ? otherCentre.y : otherCentre.x) - band.line);
      if (ownSide === otherSide) continue;

      const from = band.axis === 'h' ? Math.max(own.minX, otherBounds.minX) : Math.max(own.minY, otherBounds.minY);
      const to = band.axis === 'h' ? Math.min(own.maxX, otherBounds.maxX) : Math.min(own.maxY, otherBounds.maxY);
      if (to - from <= 0) continue;
      if (!best || to - from > best.to - best.from) best = { band, from, to, other };
    }
  }
  return best;
}

/** Openings a fitting makes in a wall, measured along that wall. */
export function itemSpanOnBand(item: RoomItem, band: WallBand): { start: number; end: number } {
  const along = band.axis === 'h' ? item.position.x : item.position.y;
  return { start: along - item.size.width / 2, end: along + item.size.width / 2 };
}

/** True when a fitting belongs to this wall: on its line and within its length. */
export function itemOnBand(item: RoomItem, band: WallBand): boolean {
  const across = band.axis === 'h' ? item.position.y : item.position.x;
  if (Math.abs(across - band.line) > WALL_THICKNESS / 2 + 0.5) return false;
  const { start, end } = itemSpanOnBand(item, band);
  return end > band.from - 0.5 && start < band.to + 0.5;
}

// ---------------------------------------------------------------- footprints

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
 * Keeps a floor item's rotated footprint inside one room. Items larger than the
 * room on an axis are centred on it rather than jammed against a wall.
 */
export function clampToBounds(fp: Footprint, bounds: Bounds): Vec2 {
  const { hx, hy } = rotatedHalfExtents(fp);
  const width = bounds.maxX - bounds.minX;
  const depth = bounds.maxY - bounds.minY;
  const x =
    2 * hx >= width ? (bounds.minX + bounds.maxX) / 2 : clamp(fp.position.x, bounds.minX + hx, bounds.maxX - hx);
  const y =
    2 * hy >= depth ? (bounds.minY + bounds.maxY) / 2 : clamp(fp.position.y, bounds.minY + hy, bounds.maxY - hy);
  return { x, y };
}

/** Clamps into whichever room the item is currently over. */
export function clampToSpaces(fp: Footprint, layout: Layout): Vec2 {
  const space = spaceAt(layout, fp.position);
  return space ? clampToBounds(fp, spaceBounds(space)) : fp.position;
}

/** Separating-axis test between two rotated rectangles. Touching does not count. */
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
export function collidingItemIds(layout: Layout): Set<string> {
  const hits = new Set<string>();
  const groups = new Map<string, RoomItem[]>();
  for (const item of layout.items) {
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

/** Rugs and wall fittings are excluded from collision checks. */
function occupiesFloor(item: RoomItem): boolean {
  if (definitionFor(item.type).mount === 'wall') return false;
  return item.type !== 'rug';
}

// ---------------------------------------------------------------- stacking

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
export function findSurfaceAt(layout: Layout, point: Vec2, excludeId?: string): RoomItem | null {
  let found: RoomItem | null = null;
  for (const item of layout.items) {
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
export function elevationOf(item: RoomItem, layout: Layout): number {
  if (!item.support) return 0;
  const host = layout.items.find((candidate) => candidate.id === item.support?.hostId);
  return host ? surfaceHeightFor(host) : 0;
}

// ---------------------------------------------------------------- snapping

export function snapToStep(value: number, step: number): number {
  if (step <= 0) return value;
  return Math.round(value / step) * step;
}

/** Nudges a floor item flush against a wall of its room when it is already close. */
export function snapFloorToWalls(fp: Footprint, layout: Layout, threshold: number): Vec2 {
  const space = spaceAt(layout, fp.position);
  if (!space) return fp.position;
  const bounds = spaceBounds(space);
  const { hx, hy } = rotatedHalfExtents(fp);
  let { x, y } = fp.position;
  if (Math.abs(x - (bounds.minX + hx)) <= threshold) x = bounds.minX + hx;
  if (Math.abs(bounds.maxX - hx - x) <= threshold) x = bounds.maxX - hx;
  if (Math.abs(y - (bounds.minY + hy)) <= threshold) y = bounds.minY + hy;
  if (Math.abs(bounds.maxY - hy - y) <= threshold) y = bounds.maxY - hy;
  return { x, y };
}

/**
 * Snaps a room being dragged to the rooms around it: edges line up, and a room
 * brought alongside another stops a wall's thickness away so the two share that
 * wall. Each axis is snapped to whichever candidate is closest.
 */
export function snapSpacePosition(
  layout: Layout,
  moving: Space,
  position: Vec2,
  threshold: number,
): Vec2 {
  const t = WALL_THICKNESS;
  const candidatesX: number[] = [];
  const candidatesY: number[] = [];

  for (const other of layout.spaces) {
    if (other.id === moving.id) continue;
    const o = spaceBounds(other);
    // Sit alongside, sharing a wall.
    candidatesX.push(o.maxX + t, o.minX - t - moving.width);
    candidatesY.push(o.maxY + t, o.minY - t - moving.depth);
    // Or line up with its edges.
    candidatesX.push(o.minX, o.maxX - moving.width);
    candidatesY.push(o.minY, o.maxY - moving.depth);
  }

  const pick = (value: number, candidates: number[]) => {
    let best = value;
    let bestDelta = threshold;
    for (const candidate of candidates) {
      const delta = Math.abs(candidate - value);
      if (delta < bestDelta) {
        bestDelta = delta;
        best = candidate;
      }
    }
    return best;
  };

  return { x: pick(position.x, candidatesX), y: pick(position.y, candidatesY) };
}

export function formatInches(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  const feet = Math.floor(Math.abs(rounded) / 12);
  const inches = Math.round((Math.abs(rounded) - feet * 12) * 10) / 10;
  const sign = rounded < 0 ? '-' : '';
  if (feet === 0) return `${sign}${inches}"`;
  return `${sign}${feet}' ${inches}"`;
}

export function areaSqFt(squareInches: number): number {
  return Math.round((squareInches / 144) * 10) / 10;
}

/** Kinds that count as storage rather than living space, for the figures. */
export const STORAGE_KINDS: SpaceKind[] = ['closet'];
