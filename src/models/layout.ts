/**
 * Core data model. A layout is a set of rooms — `Space`s — laid out side by side
 * in one plan, plus the furniture and fittings standing in them. Every length is
 * in inches; only the renderers convert to pixels (2D) or world units (3D).
 */

export type Vec2 = { x: number; y: number };

export type RoomItemType =
  // Sleeping
  | 'bed'
  | 'bunkBed'
  // Seating
  | 'sofa'
  | 'armchair'
  | 'chair'
  | 'pianoBench'
  // Surfaces
  | 'desk'
  | 'table'
  | 'roundTable'
  // Storage
  | 'bookshelf'
  | 'dresser'
  | 'nightstand'
  | 'wardrobe'
  | 'closet'
  // Decor and electronics that stand on the floor
  | 'tv'
  | 'rug'
  | 'plant'
  | 'lamp'
  | 'floorSpeaker'
  // Music
  | 'speakerStand'
  | 'studioMonitor'
  | 'subwoofer'
  | 'audioInterface'
  | 'studioMic'
  | 'wirelessReceiver'
  | 'handheldMic'
  | 'projector'
  | 'piano'
  | 'drumKit'
  | 'amp'
  // Bathroom
  | 'toilet'
  | 'sink'
  | 'shower'
  | 'bathtub'
  // Things that stand on other things
  | 'tableLamp'
  | 'plantSmall'
  | 'books'
  | 'laptop'
  | 'monitor'
  | 'speaker'
  | 'printer'
  | 'gameConsole'
  | 'mug'
  | 'vase'
  | 'photoFrame'
  | 'deskClock'
  | 'headphones'
  | 'pillar'
  // Fixed to a wall
  | 'door'
  | 'window'
  | 'poster'
  | 'framedArt'
  | 'mirror'
  | 'wallClock'
  | 'guitar'
  | 'floatingShelf'
  | 'wallTv'
  | 'wallSpeaker';

/** Floor items sit on the ground; wall items live in a wall. */
export type Mount = 'floor' | 'wall';

export type ItemSize = {
  /** Extent along the item's local X axis, before rotation. */
  width: number;
  /** Extent along the item's local Y axis (its depth in plan view). */
  depth: number;
  /** Vertical extent, used only by the 3D view. */
  height: number;
};

/**
 * A small item resting on another item's top surface. The offset lives in the
 * host's own frame, so the item rides along when the host is moved or turned;
 * `position` and `rotation` are kept in sync as derived world values.
 */
export type SupportRef = {
  hostId: string;
  /** Offset from the host's centre, in the host's local frame, in inches. */
  offset: Vec2;
  /** Item rotation relative to the host's rotation, in degrees. */
  rotationOffset: number;
};

export type RoomItem = {
  id: string;
  type: RoomItemType;
  /** User-editable name shown in the plan and the inspector. */
  label: string;
  /** Centre of the item's footprint, in plan inches. */
  position: Vec2;
  size: ItemSize;
  /** Clockwise rotation about the footprint centre, in degrees. */
  rotation: number;
  color: string;
  /** Type-specific extras, e.g. `style` for doors. Kept loose on purpose. */
  properties: Record<string, unknown>;
  /** Set when the item sits on another item rather than on the floor. */
  support: SupportRef | null;
};

/** Which side of a rectangle something is on. */
export type WallSide = 'top' | 'right' | 'bottom' | 'left';

export type SpaceKind =
  | 'living'
  | 'bedroom'
  | 'kitchen'
  | 'bathroom'
  | 'closet'
  | 'hallway'
  | 'office'
  | 'other';

export const SPACE_KINDS: SpaceKind[] = [
  'living',
  'bedroom',
  'kitchen',
  'bathroom',
  'closet',
  'hallway',
  'office',
  'other',
];

/**
 * One room: an interior rectangle placed anywhere in the plan. Rooms are peers —
 * none of them owns the others. Two rooms laid a wall's thickness apart share
 * the wall between them, and a door dropped on that wall joins them up.
 */
export type Space = {
  id: string;
  name: string;
  kind: SpaceKind;
  /** Top-left corner of the interior, in plan inches. May be negative. */
  x: number;
  y: number;
  /** Interior extent along x. */
  width: number;
  /** Interior extent along y. */
  depth: number;
  /** Floor-to-ceiling height. */
  height: number;
};

export type Layout = {
  name: string;
  spaces: Space[];
  items: RoomItem[];
  /** Ceiling height given to newly added rooms. */
  defaultHeight: number;
};

export const SPACE_LIMITS = {
  minSide: 24,
  maxSide: 1200,
  minHeight: 60,
  maxHeight: 240,
  /** Rooms may not be dragged further than this from the origin. */
  maxOffset: 4000,
} as const;

export const ITEM_LIMITS = {
  // Low enough for the likes of a 0.5" poster or a 1.5" frame.
  minSide: 0.25,
  maxSide: 600,
  minHeight: 1,
  maxHeight: 200,
} as const;

export const DEFAULT_CEILING = 96;

const SPACE_DEFAULTS: Record<SpaceKind, { width: number; depth: number; name: string }> = {
  living: { width: 180, depth: 156, name: 'Living room' },
  bedroom: { width: 132, depth: 120, name: 'Bedroom' },
  kitchen: { width: 120, depth: 102, name: 'Kitchen' },
  bathroom: { width: 60, depth: 84, name: 'Bathroom' },
  closet: { width: 72, depth: 30, name: 'Closet' },
  hallway: { width: 42, depth: 96, name: 'Hallway' },
  office: { width: 108, depth: 96, name: 'Office' },
  other: { width: 120, depth: 120, name: 'Room' },
};

export function spaceDefaults(kind: SpaceKind) {
  return SPACE_DEFAULTS[kind];
}

let spaceCounter = 0;

export function newSpaceId(): string {
  spaceCounter += 1;
  return `space-${Date.now().toString(36)}-${spaceCounter.toString(36)}`;
}

export function createSpace(kind: SpaceKind, x: number, y: number, height = DEFAULT_CEILING): Space {
  const defaults = SPACE_DEFAULTS[kind];
  return {
    id: newSpaceId(),
    name: defaults.name,
    kind,
    x,
    y,
    width: defaults.width,
    depth: defaults.depth,
    height,
  };
}

export function createLayout(): Layout {
  return {
    name: 'My home',
    defaultHeight: DEFAULT_CEILING,
    spaces: [createSpace('living', 0, 0)],
    items: [],
  };
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Rotation normalised into [0, 360). */
export function normalizeRotation(degrees: number): number {
  const r = degrees % 360;
  return r < 0 ? r + 360 : r;
}
