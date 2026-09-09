import { CATALOG, newItemId } from '../models/catalog';
import {
  DEFAULT_CEILING,
  ITEM_LIMITS,
  SPACE_KINDS,
  SPACE_LIMITS,
  clamp,
  createLayout,
  newSpaceId,
  normalizeRotation,
} from '../models/layout';
import type { Layout, RoomItem, RoomItemType, Space, SpaceKind, SupportRef } from '../models/layout';
import { WALL_THICKNESS } from './geometry';

/** v1 held a single room with attached extensions; v2 holds peer rooms. */
export const SCHEMA_VERSION = 2;
/** Key used by the first single-plan version; read once, then migrated away. */
export const LEGACY_ROOM_KEY = 'room-planner:room:v1';

export type LayoutFile = {
  version: number;
  savedAt: string;
  layout: Layout;
};

export function serializeLayout(layout: Layout): string {
  const file: LayoutFile = { version: SCHEMA_VERSION, savedAt: new Date().toISOString(), layout };
  return JSON.stringify(file, null, 2);
}

/**
 * Reads a layout back, repairing what it can (clamping sizes, dropping unknown
 * item types) and reporting a message when the payload is unusable. A v1 file —
 * one room with closets and bathrooms hanging off it — is converted into peer
 * rooms, with each attachment's doorway becoming a real door item.
 */
export function deserializeLayout(text: string): { layout: Layout; warnings: string[] } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  if (!isRecord(parsed)) throw new Error('That file does not contain a plan.');

  const version = typeof parsed.version === 'number' ? parsed.version : 0;
  if (version > SCHEMA_VERSION) {
    throw new Error(`That plan was saved by a newer version (v${version}).`);
  }

  if (isRecord(parsed.room)) return migrateFromV1(parsed.room);

  const raw = isRecord(parsed.layout) ? parsed.layout : parsed;
  const warnings: string[] = [];
  const fallback = createLayout();

  const layout: Layout = {
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : fallback.name,
    defaultHeight: numberIn(raw.defaultHeight, DEFAULT_CEILING, SPACE_LIMITS.minHeight, SPACE_LIMITS.maxHeight),
    spaces: [],
    items: [],
  };

  for (const entry of Array.isArray(raw.spaces) ? raw.spaces : []) {
    const space = reviveSpace(entry, layout.defaultHeight);
    if (space) layout.spaces.push(space);
    else warnings.push('Skipped a room that could not be read.');
  }
  if (layout.spaces.length === 0) {
    layout.spaces = createLayout().spaces;
    warnings.push('That plan had no rooms, so an empty one was started.');
  }

  const seenIds = new Set<string>();
  for (const entry of Array.isArray(raw.items) ? raw.items : []) {
    const item = reviveItem(entry, seenIds);
    if (item) layout.items.push(item);
    else warnings.push('Skipped an item that could not be read.');
  }

  return { layout, warnings };
}

function reviveSpace(raw: unknown, defaultHeight: number): Space | null {
  if (!isRecord(raw)) return null;
  const kind: SpaceKind =
    typeof raw.kind === 'string' && (SPACE_KINDS as string[]).includes(raw.kind)
      ? (raw.kind as SpaceKind)
      : 'other';
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : newSpaceId(),
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : 'Room',
    kind,
    x: numberIn(raw.x, 0, -SPACE_LIMITS.maxOffset, SPACE_LIMITS.maxOffset),
    y: numberIn(raw.y, 0, -SPACE_LIMITS.maxOffset, SPACE_LIMITS.maxOffset),
    width: numberIn(raw.width, 120, SPACE_LIMITS.minSide, SPACE_LIMITS.maxSide),
    depth: numberIn(raw.depth, 120, SPACE_LIMITS.minSide, SPACE_LIMITS.maxSide),
    height: numberIn(raw.height, defaultHeight, SPACE_LIMITS.minHeight, SPACE_LIMITS.maxHeight),
  };
}

function reviveItem(raw: unknown, seenIds: Set<string>): RoomItem | null {
  if (!isRecord(raw)) return null;
  const type = raw.type;
  if (typeof type !== 'string' || !(type in CATALOG)) return null;
  const def = CATALOG[type as RoomItemType];

  const position = isRecord(raw.position) ? raw.position : {};
  const size = isRecord(raw.size) ? raw.size : {};

  let id = typeof raw.id === 'string' && raw.id ? raw.id : newItemId();
  if (seenIds.has(id)) id = newItemId();
  seenIds.add(id);

  return {
    id,
    type: type as RoomItemType,
    label: typeof raw.label === 'string' && raw.label.trim() ? raw.label : def.label,
    support: reviveSupport(raw.support),
    position: {
      x: numberIn(position.x, 0, -SPACE_LIMITS.maxOffset, SPACE_LIMITS.maxOffset),
      y: numberIn(position.y, 0, -SPACE_LIMITS.maxOffset, SPACE_LIMITS.maxOffset),
    },
    size: {
      width: numberIn(size.width, def.defaultSize.width, ITEM_LIMITS.minSide, ITEM_LIMITS.maxSide),
      depth: numberIn(size.depth, def.defaultSize.depth, ITEM_LIMITS.minSide, ITEM_LIMITS.maxSide),
      height: numberIn(size.height, def.defaultSize.height, ITEM_LIMITS.minHeight, ITEM_LIMITS.maxHeight),
    },
    rotation: normalizeRotation(numberIn(raw.rotation, 0, -3600, 3600)),
    color: typeof raw.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(raw.color) ? raw.color : def.defaultColor,
    properties: { ...(def.defaultProperties ?? {}), ...(isRecord(raw.properties) ? raw.properties : {}) },
  };
}

/**
 * Support references survive a round trip; a dangling host is dropped later by
 * the store, which puts the item back on the floor.
 */
function reviveSupport(raw: unknown): SupportRef | null {
  if (!isRecord(raw) || typeof raw.hostId !== 'string' || !raw.hostId) return null;
  const offset = isRecord(raw.offset) ? raw.offset : {};
  return {
    hostId: raw.hostId,
    offset: {
      x: numberIn(offset.x, 0, -ITEM_LIMITS.maxSide, ITEM_LIMITS.maxSide),
      y: numberIn(offset.y, 0, -ITEM_LIMITS.maxSide, ITEM_LIMITS.maxSide),
    },
    rotationOffset: normalizeRotation(numberIn(raw.rotationOffset, 0, -3600, 3600)),
  };
}

// ---------------------------------------------------------------- v1 migration

const V1_KIND_MAP: Record<string, SpaceKind> = {
  room: 'other',
  closet: 'closet',
  bathroom: 'bathroom',
  kitchen: 'kitchen',
  hallway: 'hallway',
  alcove: 'other',
};

/**
 * Turns a v1 room-plus-extensions plan into peer rooms. Each attachment becomes
 * a room of its own, pushed out by a wall's thickness so it shares that wall,
 * with its furniture carried along and its doorway rebuilt as a door item.
 */
function migrateFromV1(rawRoom: Record<string, unknown>): { layout: Layout; warnings: string[] } {
  const warnings: string[] = [];
  const t = WALL_THICKNESS;
  const width = numberIn(rawRoom.widthInches, 144, SPACE_LIMITS.minSide, SPACE_LIMITS.maxSide);
  const depth = numberIn(rawRoom.depthInches, 120, SPACE_LIMITS.minSide, SPACE_LIMITS.maxSide);
  const height = numberIn(rawRoom.heightInches, DEFAULT_CEILING, SPACE_LIMITS.minHeight, SPACE_LIMITS.maxHeight);
  const name = typeof rawRoom.name === 'string' && rawRoom.name.trim() ? rawRoom.name : 'My home';

  const main: Space = {
    id: newSpaceId(),
    name,
    kind: 'other',
    x: 0,
    y: 0,
    width,
    depth,
    height,
  };
  const layout: Layout = { name, defaultHeight: height, spaces: [main], items: [] };

  /** Old rectangle of each attachment, and how far it has to move to share a wall. */
  const moves: { bounds: { minX: number; minY: number; maxX: number; maxY: number }; dx: number; dy: number }[] = [];

  for (const entry of Array.isArray(rawRoom.extensions) ? rawRoom.extensions : []) {
    if (!isRecord(entry)) continue;
    const wall = String(entry.wall ?? 'top');
    const extWidth = numberIn(entry.width, 60, SPACE_LIMITS.minSide, SPACE_LIMITS.maxSide);
    const extDepth = numberIn(entry.depth, 30, SPACE_LIMITS.minSide, SPACE_LIMITS.maxSide);
    const along = numberIn(entry.along, 0, -SPACE_LIMITS.maxOffset, SPACE_LIMITS.maxOffset);
    const kind = V1_KIND_MAP[String(entry.kind ?? 'closet')] ?? 'other';
    const openingWidth = numberIn(entry.openingWidth, 32, 0, extWidth);
    const style = String(entry.doorStyle ?? 'open');

    const old =
      wall === 'top'
        ? { minX: along, minY: -extDepth, maxX: along + extWidth, maxY: 0 }
        : wall === 'bottom'
          ? { minX: along, minY: depth, maxX: along + extWidth, maxY: depth + extDepth }
          : wall === 'left'
            ? { minX: -extDepth, minY: along, maxX: 0, maxY: along + extWidth }
            : { minX: width, minY: along, maxX: width + extDepth, maxY: along + extWidth };

    const shift =
      wall === 'top' ? { dx: 0, dy: -t } : wall === 'bottom' ? { dx: 0, dy: t } : wall === 'left' ? { dx: -t, dy: 0 } : { dx: t, dy: 0 };

    layout.spaces.push({
      id: newSpaceId(),
      name: typeof entry.name === 'string' && entry.name.trim() ? entry.name : 'Room',
      kind,
      x: old.minX + shift.dx,
      y: old.minY + shift.dy,
      width: wall === 'top' || wall === 'bottom' ? extWidth : extDepth,
      depth: wall === 'top' || wall === 'bottom' ? extDepth : extWidth,
      height:
        entry.heightInches === null || entry.heightInches === undefined
          ? height
          : numberIn(entry.heightInches, height, SPACE_LIMITS.minHeight, SPACE_LIMITS.maxHeight),
    });
    moves.push({ bounds: old, ...shift });

    // The old baked-in doorway becomes a door standing in the shared wall.
    if (openingWidth > 1) {
      const overlapStart = Math.max(0, along);
      const overlapEnd = Math.min(wall === 'top' || wall === 'bottom' ? width : depth, along + extWidth);
      const centre = clamp(along + extWidth / 2, overlapStart, overlapEnd);
      const line =
        wall === 'top' ? -t / 2 : wall === 'bottom' ? depth + t / 2 : wall === 'left' ? -t / 2 : width + t / 2;
      const position =
        wall === 'top' || wall === 'bottom' ? { x: centre, y: line } : { x: line, y: centre };
      const rotation = wall === 'top' ? 0 : wall === 'bottom' ? 180 : wall === 'left' ? 270 : 90;
      layout.items.push({
        id: newItemId(),
        type: 'door',
        label: 'Doorway',
        position,
        size: { width: Math.min(openingWidth, overlapEnd - overlapStart), depth: t, height: 80 },
        rotation,
        color: CATALOG.door.defaultColor,
        properties: { style: style === 'open' ? 'open' : style, swing: 'in-left' },
        support: null,
      });
    }
  }

  const seenIds = new Set<string>();
  for (const entry of Array.isArray(rawRoom.items) ? rawRoom.items : []) {
    const item = reviveItem(entry, seenIds);
    if (!item) {
      warnings.push('Skipped an item that could not be read.');
      continue;
    }
    // Furniture that stood in an attachment moves out with it.
    const move = moves.find(
      ({ bounds }) =>
        item.position.x >= bounds.minX - 1 &&
        item.position.x <= bounds.maxX + 1 &&
        item.position.y >= bounds.minY - 1 &&
        item.position.y <= bounds.maxY + 1,
    );
    layout.items.push(
      move
        ? { ...item, position: { x: item.position.x + move.dx, y: item.position.y + move.dy } }
        : item,
    );
  }

  return { layout, warnings };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function numberIn(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return clamp(n, min, max);
}

export function downloadLayout(layout: Layout): void {
  const blob = new Blob([serializeLayout(layout)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  const slug = layout.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'plan';
  anchor.href = url;
  anchor.download = `${slug}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
}
