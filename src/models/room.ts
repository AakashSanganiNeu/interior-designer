/**
 * Core data model. Every length in this app is stored in inches; only the
 * renderers convert to pixels (2D) or feet-scaled world units (3D).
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

/** Floor items sit on the ground; wall items live in the wall plane. */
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
  /** Centre of the item's footprint, in inches from the room's top-left corner. */
  position: Vec2;
  size: ItemSize;
  /** Clockwise rotation about the footprint centre, in degrees. */
  rotation: number;
  color: string;
  /** Type-specific extras, e.g. `swing` for doors. Kept loose on purpose. */
  properties: Record<string, unknown>;
  /** Set when the item sits on another item rather than on the floor. */
  support: SupportRef | null;
};

/** Which side of a rectangle something is attached to. */
export type WallSide = 'top' | 'right' | 'bottom' | 'left';

/**
 * What an attached space is for. `room` is the generic one — a second bedroom,
 * a study, a living room — named freely by the user.
 */
export type ExtensionKind = 'room' | 'closet' | 'bathroom' | 'kitchen' | 'hallway' | 'alcove';

export const EXTENSION_KINDS: ExtensionKind[] = ['room', 'closet', 'bathroom', 'kitchen', 'hallway', 'alcove'];

/**
 * A space attached to the outside of one of the room's walls: another room, a
 * walk-in closet, an en-suite bathroom, a kitchen, a hallway or an open alcove.
 * It has its own floor, walls and ceiling height, and connects to the room
 * through an opening in the shared wall.
 */
export type RoomExtension = {
  id: string;
  kind: ExtensionKind;
  name: string;
  wall: WallSide;
  /** Distance from the wall's start corner to the extension's near edge, in inches. */
  along: number;
  /** Extent along the shared wall. */
  width: number;
  /** How far it projects away from the room. */
  depth: number;
  /** Width of the connecting opening; the full width reads as a wide-open alcove. */
  openingWidth: number;
  doorStyle: 'open' | 'hinged' | 'bifold' | 'sliding';
  /** Its own floor-to-ceiling height, or null to follow the room's. */
  heightInches: number | null;
};

export type Room = {
  widthInches: number;
  /** Room extent along the vertical axis of the plan. */
  depthInches: number;
  /** Floor-to-ceiling height, used by the 3D view. */
  heightInches: number;
  name: string;
  items: RoomItem[];
  /** Closets, bathrooms and alcoves attached outside the main rectangle. */
  extensions: RoomExtension[];
};

export const EXTENSION_LIMITS = {
  minWidth: 18,
  maxWidth: 900,
  minDepth: 18,
  maxDepth: 600,
  /**
   * How much wall an attached space must share with the room. An attached room
   * may be wider than the wall it hangs off and overhang the corner, as long as
   * this much is still shared — there has to be somewhere to put the doorway.
   */
  minShared: 24,
} as const;

export const ROOM_LIMITS = {
  minSide: 24,
  maxSide: 1200,
  minHeight: 60,
  maxHeight: 240,
} as const;

export const ITEM_LIMITS = {
  // Low enough for the likes of a 0.5" poster or a 1.5" frame.
  minSide: 0.25,
  maxSide: 600,
  minHeight: 1,
  maxHeight: 200,
} as const;

export function createRoom(): Room {
  return {
    name: 'My room',
    widthInches: 144,
    depthInches: 120,
    heightInches: 96,
    items: [],
    extensions: [],
  };
}

let extensionCounter = 0;

export function newExtensionId(): string {
  extensionCounter += 1;
  return `ext-${Date.now().toString(36)}-${extensionCounter.toString(36)}`;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Rotation normalised into [0, 360). */
export function normalizeRotation(degrees: number): number {
  const r = degrees % 360;
  return r < 0 ? r + 360 : r;
}
