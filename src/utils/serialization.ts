import { CATALOG, newItemId } from '../models/catalog';
import {
  EXTENSION_KINDS,
  EXTENSION_LIMITS,
  ITEM_LIMITS,
  ROOM_LIMITS,
  clamp,
  createRoom,
  newExtensionId,
  normalizeRotation,
} from '../models/room';
import type { Room, RoomExtension, RoomItem, RoomItemType, SupportRef } from '../models/room';

export const SCHEMA_VERSION = 1;
/** Key used by the first single-plan version; read once, then migrated away. */
export const LEGACY_ROOM_KEY = 'room-planner:room:v1';

export type RoomFile = {
  version: number;
  savedAt: string;
  room: Room;
};

export function serializeRoom(room: Room): string {
  const file: RoomFile = { version: SCHEMA_VERSION, savedAt: new Date().toISOString(), room };
  return JSON.stringify(file, null, 2);
}

/**
 * Reads a layout back, repairing what it can (clamping sizes, dropping unknown
 * item types) and reporting a message when the payload is unusable.
 */
export function deserializeRoom(text: string): { room: Room; warnings: string[] } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  if (!isRecord(parsed)) throw new Error('That file does not contain a room layout.');

  const version = typeof parsed.version === 'number' ? parsed.version : 0;
  if (version > SCHEMA_VERSION) {
    throw new Error(`That layout was saved by a newer version (v${version}).`);
  }

  const rawRoom = isRecord(parsed.room) ? parsed.room : parsed;
  const warnings: string[] = [];
  const fallback = createRoom();

  const room: Room = {
    name: typeof rawRoom.name === 'string' && rawRoom.name.trim() ? rawRoom.name : fallback.name,
    widthInches: numberIn(rawRoom.widthInches, fallback.widthInches, ROOM_LIMITS.minSide, ROOM_LIMITS.maxSide),
    depthInches: numberIn(rawRoom.depthInches, fallback.depthInches, ROOM_LIMITS.minSide, ROOM_LIMITS.maxSide),
    heightInches: numberIn(rawRoom.heightInches, fallback.heightInches, ROOM_LIMITS.minHeight, ROOM_LIMITS.maxHeight),
    items: [],
    extensions: [],
  };

  const rawExtensions = Array.isArray(rawRoom.extensions) ? rawRoom.extensions : [];
  for (const raw of rawExtensions) {
    const extension = reviveExtension(raw);
    if (extension) room.extensions.push(extension);
    else warnings.push('Skipped an extension that could not be read.');
  }

  const rawItems = Array.isArray(rawRoom.items) ? rawRoom.items : [];
  const seenIds = new Set<string>();
  for (const raw of rawItems) {
    const item = reviveItem(raw, seenIds);
    if (item) room.items.push(item);
    else warnings.push('Skipped an item that could not be read.');
  }

  return { room, warnings };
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
      x: numberIn(position.x, 0, -ROOM_LIMITS.maxSide, ROOM_LIMITS.maxSide * 2),
      y: numberIn(position.y, 0, -ROOM_LIMITS.maxSide, ROOM_LIMITS.maxSide * 2),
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

function reviveExtension(raw: unknown): RoomExtension | null {
  if (!isRecord(raw)) return null;
  const wall = typeof raw.wall === 'string' ? raw.wall : 'top';
  if (!['top', 'right', 'bottom', 'left'].includes(wall)) return null;
  const kind = typeof raw.kind === 'string' && (EXTENSION_KINDS as string[]).includes(raw.kind)
    ? (raw.kind as RoomExtension['kind'])
    : 'closet';
  const width = numberIn(raw.width, 60, EXTENSION_LIMITS.minWidth, EXTENSION_LIMITS.maxWidth);
  const style = typeof raw.doorStyle === 'string' && ['open', 'hinged', 'bifold', 'sliding'].includes(raw.doorStyle)
    ? (raw.doorStyle as RoomExtension['doorStyle'])
    : 'open';
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : newExtensionId(),
    kind,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : defaultExtensionName(kind),
    wall: wall as RoomExtension['wall'],
    width,
    depth: numberIn(raw.depth, 30, EXTENSION_LIMITS.minDepth, EXTENSION_LIMITS.maxDepth),
    // The store re-seats every space on load, so a loose range is safe here.
    along: numberIn(raw.along, 0, -EXTENSION_LIMITS.maxWidth, ROOM_LIMITS.maxSide),
    openingWidth: numberIn(raw.openingWidth, width, 0, width),
    doorStyle: style,
    heightInches:
      raw.heightInches === null || raw.heightInches === undefined
        ? null
        : numberIn(raw.heightInches, ROOM_LIMITS.minHeight, ROOM_LIMITS.minHeight, ROOM_LIMITS.maxHeight),
  };
}

const EXTENSION_NAMES: Record<RoomExtension['kind'], string> = {
  room: 'New room',
  closet: 'Closet',
  bathroom: 'Bathroom',
  kitchen: 'Kitchen',
  hallway: 'Hallway',
  alcove: 'Alcove',
};

export function defaultExtensionName(kind: RoomExtension['kind']): string {
  return EXTENSION_NAMES[kind] ?? 'Space';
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function numberIn(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return clamp(n, min, max);
}

export function downloadRoom(room: Room): void {
  const blob = new Blob([serializeRoom(room)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  const slug = room.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'room';
  anchor.href = url;
  anchor.download = `${slug}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
}

