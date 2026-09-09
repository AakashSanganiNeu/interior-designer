import { useCallback, useMemo, useReducer } from 'react';
import { createItem, definitionFor } from '../models/catalog';
import {
  EXTENSION_LIMITS,
  ITEM_LIMITS,
  ROOM_LIMITS,
  clamp,
  createRoom,
  newExtensionId,
  normalizeRotation,
} from '../models/room';
import type { ExtensionKind, Room, RoomExtension, RoomItem, RoomItemType, Vec2 } from '../models/room';
import { defaultExtensionName } from '../utils/serialization';
import {
  canHost,
  clampOffsetToHost,
  clampToRoom,
  footprintOf,
  fromHostLocal,
  sharedRange,
  snapToWall,
  toHostLocal,
  wallSpan,
} from '../utils/geometry';

const HISTORY_LIMIT = 100;

export type RoomState = {
  room: Room;
  selectedId: string | null;
  /** Extensions are selected separately from items; only one of the two is set. */
  selectedExtensionId: string | null;
  past: Room[];
  future: Room[];
  /**
   * Snapshot taken when a gesture starts. It only enters the undo stack once the
   * gesture actually changes something, so a click that moves nothing costs no
   * undo step, and a whole drag costs exactly one.
   */
  pending: Room | null;
};

export type RoomAction =
  | { type: 'hydrate'; room: Room; select?: string | null }
  | { type: 'checkpoint' }
  | { type: 'select'; id: string | null }
  | {
      type: 'addItem';
      itemType: RoomItemType;
      position?: Vec2;
      /** Surface to stand the new item on, when it was dropped over one. */
      hostId?: string | null;
      overrides?: Parameters<typeof createItem>[2];
    }
  | { type: 'updateItem'; id: string; patch: ItemPatch; merge?: boolean }
  | { type: 'deleteItem'; id: string }
  | { type: 'duplicateItem'; id: string }
  | { type: 'nudgeItem'; id: string; delta: Vec2; merge?: boolean }
  | { type: 'rotateItem'; id: string; delta: number; merge?: boolean }
  | { type: 'placeItem'; id: string; position: Vec2; hostId: string | null; merge?: boolean }
  | { type: 'updateRoom'; patch: Partial<Pick<Room, 'name' | 'widthInches' | 'depthInches' | 'heightInches'>> }
  | { type: 'selectExtension'; id: string | null }
  | { type: 'addExtension'; kind: ExtensionKind }
  | { type: 'updateExtension'; id: string; patch: Partial<Omit<RoomExtension, 'id'>>; merge?: boolean }
  | { type: 'deleteExtension'; id: string }
  | { type: 'clearItems' }
  | { type: 'undo' }
  | { type: 'redo' };

export type ItemPatch = {
  position?: Partial<Vec2>;
  size?: Partial<RoomItem['size']>;
  rotation?: number;
  color?: string;
  label?: string;
  properties?: Record<string, unknown>;
};

/**
 * Applies the invariants every item must satisfy: sane sizes, normalised
 * rotation, wall fittings glued to a wall, stacked items sitting on their host,
 * and floor items inside the room.
 */
export function normalizeItem(item: RoomItem, room: Room): RoomItem {
  const def = definitionFor(item.type);
  const width = clamp(item.size.width, ITEM_LIMITS.minSide, ITEM_LIMITS.maxSide);
  const depth = def.lockAspect ? width : clamp(item.size.depth, ITEM_LIMITS.minSide, ITEM_LIMITS.maxSide);
  const height = clamp(item.size.height, ITEM_LIMITS.minHeight, ITEM_LIMITS.maxHeight);
  const sized: RoomItem = {
    ...item,
    size: { width, depth, height },
    rotation: normalizeRotation(item.rotation),
  };

  if (def.mount === 'wall') {
    const snapped = snapToWall(sized.position, sized, room);
    return { ...sized, position: snapped.position, rotation: snapped.rotation, support: null };
  }

  if (sized.support && def.stackable) {
    const host = room.items.find((candidate) => candidate.id === sized.support?.hostId);
    if (host && canHost(host)) {
      const offset = clampOffsetToHost(sized.support.offset, sized, host);
      const rotationOffset = normalizeRotation(sized.support.rotationOffset);
      return {
        ...sized,
        support: { hostId: host.id, offset, rotationOffset },
        position: fromHostLocal(offset, host),
        rotation: normalizeRotation(host.rotation + rotationOffset),
      };
    }
    // The host is gone or can no longer hold anything: come back down to earth.
    const dropped: RoomItem = { ...sized, support: null };
    return { ...dropped, position: clampToRoom(footprintOf(dropped), room) };
  }

  const grounded: RoomItem = { ...sized, support: null };
  return { ...grounded, position: clampToRoom(footprintOf(grounded), room) };
}

/**
 * Keeps an attached space touching its wall and within sane proportions. It may
 * be wider than that wall and overhang the corner, so long as `minShared` of
 * wall is still shared for the doorway to sit in.
 */
export function normalizeExtension(extension: RoomExtension, room: Room): RoomExtension {
  const span = wallSpan(room, extension.wall);
  const width = clamp(extension.width, EXTENSION_LIMITS.minWidth, EXTENSION_LIMITS.maxWidth);
  const shared = Math.min(EXTENSION_LIMITS.minShared, width, span);
  const placed: RoomExtension = {
    ...extension,
    width,
    depth: clamp(extension.depth, EXTENSION_LIMITS.minDepth, EXTENSION_LIMITS.maxDepth),
    along: clamp(extension.along, shared - width, span - shared),
    heightInches:
      extension.heightInches === null || extension.heightInches === undefined
        ? null
        : clamp(extension.heightInches, ROOM_LIMITS.minHeight, ROOM_LIMITS.maxHeight),
  };
  const overlap = sharedRange(room, placed);
  return { ...placed, openingWidth: clamp(placed.openingWidth, 0, Math.max(0, overlap.end - overlap.start)) };
}

/**
 * Re-normalises the whole room: extensions first (they define where items may
 * stand), then hosts, then whatever is standing on them.
 */
function settle(room: Room): Room {
  const withExtensions: Room = {
    ...room,
    extensions: room.extensions.map((extension) => normalizeExtension(extension, room)),
  };
  const hosts = withExtensions.items.map((item) => (item.support ? item : normalizeItem(item, withExtensions)));
  const draft: Room = { ...withExtensions, items: hosts };
  return { ...draft, items: hosts.map((item) => (item.support ? normalizeItem(item, draft) : item)) };
}

/** Moves an item to a world position, either onto a host's surface or the floor. */
function placeAt(item: RoomItem, position: Vec2, hostId: string | null, room: Room): RoomItem {
  const host = hostId ? room.items.find((candidate) => candidate.id === hostId) : null;
  if (!host || !canHost(host) || !definitionFor(item.type).stackable || host.id === item.id) {
    return { ...item, position, support: null };
  }
  const rotationOffset =
    item.support?.hostId === host.id
      ? item.support.rotationOffset
      : normalizeRotation(item.rotation - host.rotation);
  return {
    ...item,
    position,
    support: { hostId: host.id, offset: toHostLocal(position, host), rotationOffset },
  };
}

/** Rotation is stored relative to the host for stacked items. */
function setRotation(item: RoomItem, rotation: number, room: Room): RoomItem {
  if (!item.support) return { ...item, rotation };
  const host = room.items.find((candidate) => candidate.id === item.support?.hostId);
  if (!host) return { ...item, rotation };
  return {
    ...item,
    rotation,
    support: { ...item.support, rotationOffset: normalizeRotation(rotation - host.rotation) },
  };
}

function applyPatch(item: RoomItem, patch: ItemPatch, room: Room): RoomItem {
  const rotated = patch.rotation === undefined ? item : setRotation(item, patch.rotation, room);
  const moved =
    patch.position === undefined
      ? rotated
      : placeAt(rotated, { ...rotated.position, ...patch.position }, rotated.support?.hostId ?? null, room);
  return {
    ...moved,
    label: patch.label ?? moved.label,
    color: patch.color ?? moved.color,
    size: { ...moved.size, ...patch.size },
    properties: patch.properties ? { ...moved.properties, ...patch.properties } : moved.properties,
  };
}

function withHistory(state: RoomState, room: Room, merge: boolean): RoomState {
  if (room === state.room) return state;
  if (merge) {
    if (!state.pending) return { ...state, room };
    return {
      ...state,
      room,
      past: [...state.past, state.pending].slice(-HISTORY_LIMIT),
      future: [],
      pending: null,
    };
  }
  return {
    ...state,
    room,
    past: [...state.past, state.room].slice(-HISTORY_LIMIT),
    future: [],
    pending: null,
  };
}

function mapItem(state: RoomState, id: string, fn: (item: RoomItem) => RoomItem, merge: boolean): RoomState {
  const index = state.room.items.findIndex((item) => item.id === id);
  if (index === -1) return state;
  const items = [...state.room.items];
  items[index] = fn(items[index]);
  const room = settle({ ...state.room, items });
  // A drag that resolves to the same values must not churn state or history.
  if (JSON.stringify(room.items) === JSON.stringify(state.room.items)) return state;
  return withHistory(state, room, merge);
}

type ExtensionDefaults = Pick<RoomExtension, 'width' | 'depth' | 'openingWidth' | 'doorStyle'>;

const EXTENSION_DEFAULTS: Record<ExtensionKind, ExtensionDefaults> = {
  room: { width: 132, depth: 120, openingWidth: 36, doorStyle: 'hinged' },
  closet: { width: 72, depth: 30, openingWidth: 60, doorStyle: 'bifold' },
  bathroom: { width: 60, depth: 84, openingWidth: 32, doorStyle: 'hinged' },
  kitchen: { width: 120, depth: 102, openingWidth: 48, doorStyle: 'open' },
  hallway: { width: 42, depth: 96, openingWidth: 42, doorStyle: 'open' },
  alcove: { width: 60, depth: 30, openingWidth: 60, doorStyle: 'open' },
};

/** Puts a new extension on the first wall with a free stretch wide enough. */
function makeExtension(kind: ExtensionKind, room: Room): RoomExtension {
  const defaults = EXTENSION_DEFAULTS[kind];
  const walls: RoomExtension['wall'][] = ['top', 'right', 'bottom', 'left'];

  for (const wall of walls) {
    const span = wallSpan(room, wall);
    // Prefer a space that fits the wall; a wider one is allowed to overhang.
    const width = Math.max(EXTENSION_LIMITS.minWidth, Math.min(defaults.width, span));
    const taken = room.extensions
      .filter((extension) => extension.wall === wall)
      .map((extension) => ({ start: extension.along, end: extension.along + extension.width }))
      .sort((a, b) => a.start - b.start);

    let cursor = 0;
    for (const slot of [...taken, { start: span, end: span }]) {
      if (slot.start - cursor >= width) {
        return {
          id: newExtensionId(),
          kind,
          name: defaultExtensionName(kind),
          wall,
          along: cursor,
          ...defaults,
          width,
          openingWidth: Math.min(defaults.openingWidth, width),
          heightInches: null,
        };
      }
      cursor = Math.max(cursor, slot.end);
    }
  }

  // Everything is crowded: stack it on the top wall and let the user drag it.
  return {
    id: newExtensionId(),
    kind,
    name: defaultExtensionName(kind),
    wall: 'top',
    along: 0,
    ...defaults,
    width: Math.min(defaults.width, room.widthInches),
    openingWidth: Math.min(defaults.openingWidth, room.widthInches),
    heightInches: null,
  };
}

export function roomReducer(state: RoomState, action: RoomAction): RoomState {
  switch (action.type) {
    case 'hydrate':
      return {
        room: settle(action.room),
        selectedId: action.select ?? null,
        selectedExtensionId: null,
        past: [],
        future: [],
        pending: null,
      };

    case 'checkpoint':
      return { ...state, pending: state.room };

    case 'select':
      return { ...state, selectedId: action.id, selectedExtensionId: action.id ? null : state.selectedExtensionId };

    case 'selectExtension':
      return { ...state, selectedExtensionId: action.id, selectedId: action.id ? null : state.selectedId };

    case 'addItem': {
      const center = action.position ?? { x: state.room.widthInches / 2, y: state.room.depthInches / 2 };
      const created = createItem(action.itemType, center, action.overrides);
      const placed = action.hostId ? placeAt(created, center, action.hostId, state.room) : created;
      const item = normalizeItem(placed, state.room);
      const next = withHistory(state, { ...state.room, items: [...state.room.items, item] }, false);
      return { ...next, selectedId: item.id, selectedExtensionId: null };
    }

    case 'addExtension': {
      const extension = normalizeExtension(makeExtension(action.kind, state.room), state.room);
      const next = withHistory(
        state,
        { ...state.room, extensions: [...state.room.extensions, extension] },
        false,
      );
      return { ...next, selectedExtensionId: extension.id, selectedId: null };
    }

    case 'updateExtension': {
      const index = state.room.extensions.findIndex((extension) => extension.id === action.id);
      if (index === -1) return state;
      const extensions = [...state.room.extensions];
      extensions[index] = { ...extensions[index], ...action.patch };
      const room = settle({ ...state.room, extensions });
      if (JSON.stringify(room) === JSON.stringify(state.room)) return state;
      return withHistory(state, room, action.merge ?? false);
    }

    case 'deleteExtension': {
      const extensions = state.room.extensions.filter((extension) => extension.id !== action.id);
      if (extensions.length === state.room.extensions.length) return state;
      // Items left standing in the removed space come back into the room.
      const room = settle({ ...state.room, extensions });
      const next = withHistory(state, room, false);
      return {
        ...next,
        selectedExtensionId: state.selectedExtensionId === action.id ? null : state.selectedExtensionId,
      };
    }

    case 'updateItem':
      return mapItem(state, action.id, (item) => applyPatch(item, action.patch, state.room), action.merge ?? false);

    case 'placeItem':
      return mapItem(
        state,
        action.id,
        (item) => placeAt(item, action.position, action.hostId, state.room),
        action.merge ?? false,
      );

    case 'nudgeItem':
      return mapItem(
        state,
        action.id,
        (item) =>
          placeAt(
            item,
            { x: item.position.x + action.delta.x, y: item.position.y + action.delta.y },
            item.support?.hostId ?? null,
            state.room,
          ),
        action.merge ?? false,
      );

    case 'rotateItem':
      return mapItem(
        state,
        action.id,
        (item) => setRotation(item, item.rotation + action.delta, state.room),
        action.merge ?? false,
      );

    case 'deleteItem': {
      // Deleting a host also removes whatever was standing on it.
      const items = state.room.items.filter(
        (item) => item.id !== action.id && item.support?.hostId !== action.id,
      );
      if (items.length === state.room.items.length) return state;
      const next = withHistory(state, { ...state.room, items }, false);
      const survives = items.some((item) => item.id === state.selectedId);
      return { ...next, selectedId: survives ? state.selectedId : null };
    }

    case 'duplicateItem': {
      const source = state.room.items.find((item) => item.id === action.id);
      if (!source) return state;
      const offset = definitionFor(source.type).mount === 'wall' ? { x: 0, y: 0 } : { x: 6, y: 6 };
      const copy = normalizeItem(
        createItem(source.type, { x: source.position.x + offset.x, y: source.position.y + offset.y }, {
          size: source.size,
          rotation: source.rotation,
          color: source.color,
          label: source.label,
          properties: source.properties,
          support: source.support
            ? {
                ...source.support,
                offset: { x: source.support.offset.x + offset.x, y: source.support.offset.y + offset.y },
              }
            : null,
        }),
        state.room,
      );
      const next = withHistory(state, { ...state.room, items: [...state.room.items, copy] }, false);
      return { ...next, selectedId: copy.id };
    }

    case 'updateRoom': {
      const merged: Room = {
        ...state.room,
        ...action.patch,
        widthInches: clamp(
          action.patch.widthInches ?? state.room.widthInches,
          ROOM_LIMITS.minSide,
          ROOM_LIMITS.maxSide,
        ),
        depthInches: clamp(
          action.patch.depthInches ?? state.room.depthInches,
          ROOM_LIMITS.minSide,
          ROOM_LIMITS.maxSide,
        ),
        heightInches: clamp(
          action.patch.heightInches ?? state.room.heightInches,
          ROOM_LIMITS.minHeight,
          ROOM_LIMITS.maxHeight,
        ),
      };
      // Shrinking the room can leave items outside it, so re-seat everything.
      return withHistory(state, settle(merged), false);
    }

    case 'clearItems':
      if (state.room.items.length === 0) return state;
      return { ...withHistory(state, { ...state.room, items: [] }, false), selectedId: null };

    case 'undo': {
      const previous = state.past.at(-1);
      if (!previous) return state;
      return {
        ...survivingSelection(state, previous),
        room: previous,
        past: state.past.slice(0, -1),
        future: [state.room, ...state.future].slice(0, HISTORY_LIMIT),
        pending: null,
      };
    }

    case 'redo': {
      const next = state.future[0];
      if (!next) return state;
      return {
        ...survivingSelection(state, next),
        room: next,
        past: [...state.past, state.room].slice(-HISTORY_LIMIT),
        future: state.future.slice(1),
        pending: null,
      };
    }
  }
}

/** Drops a selection that does not exist in the room being restored. */
function survivingSelection(state: RoomState, room: Room): Pick<RoomState, 'selectedId' | 'selectedExtensionId'> {
  return {
    selectedId: room.items.some((item) => item.id === state.selectedId) ? state.selectedId : null,
    selectedExtensionId: room.extensions.some((extension) => extension.id === state.selectedExtensionId)
      ? state.selectedExtensionId
      : null,
  };
}

export function initialState(room: Room = createRoom()): RoomState {
  // Settle up front, so a stored or sample room starts out consistent: stacked
  // items sit on their hosts and everything is inside a region.
  return { room: settle(room), selectedId: null, selectedExtensionId: null, past: [], future: [], pending: null };
}

export function useRoomStore(initial: Room) {
  const [state, dispatch] = useReducer(roomReducer, initial, initialState);

  const selectedItem = useMemo(
    () => state.room.items.find((item) => item.id === state.selectedId) ?? null,
    [state.room.items, state.selectedId],
  );

  const selectedExtension = useMemo(
    () => state.room.extensions.find((extension) => extension.id === state.selectedExtensionId) ?? null,
    [state.room.extensions, state.selectedExtensionId],
  );

  const actions = useMemo(
    () => ({
      hydrate: (room: Room) => dispatch({ type: 'hydrate', room }),
      checkpoint: () => dispatch({ type: 'checkpoint' }),
      select: (id: string | null) => dispatch({ type: 'select', id }),
      addItem: (
        itemType: RoomItemType,
        position?: Vec2,
        overrides?: Parameters<typeof createItem>[2],
        hostId?: string | null,
      ) => dispatch({ type: 'addItem', itemType, position, overrides, hostId }),
      updateItem: (id: string, patch: ItemPatch, merge = false) => dispatch({ type: 'updateItem', id, patch, merge }),
      placeItem: (id: string, position: Vec2, hostId: string | null, merge = false) =>
        dispatch({ type: 'placeItem', id, position, hostId, merge }),
      nudgeItem: (id: string, delta: Vec2, merge = false) => dispatch({ type: 'nudgeItem', id, delta, merge }),
      rotateItem: (id: string, delta: number, merge = false) => dispatch({ type: 'rotateItem', id, delta, merge }),
      deleteItem: (id: string) => dispatch({ type: 'deleteItem', id }),
      duplicateItem: (id: string) => dispatch({ type: 'duplicateItem', id }),
      updateRoom: (patch: Extract<RoomAction, { type: 'updateRoom' }>['patch']) =>
        dispatch({ type: 'updateRoom', patch }),
      selectExtension: (id: string | null) => dispatch({ type: 'selectExtension', id }),
      addExtension: (kind: ExtensionKind) => dispatch({ type: 'addExtension', kind }),
      updateExtension: (id: string, patch: Partial<Omit<RoomExtension, 'id'>>, merge = false) =>
        dispatch({ type: 'updateExtension', id, patch, merge }),
      deleteExtension: (id: string) => dispatch({ type: 'deleteExtension', id }),
      clearItems: () => dispatch({ type: 'clearItems' }),
      undo: () => dispatch({ type: 'undo' }),
      redo: () => dispatch({ type: 'redo' }),
    }),
    [dispatch],
  );

  const canUndo = state.past.length > 0;
  const canRedo = state.future.length > 0;

  const replaceRoom = useCallback((room: Room) => dispatch({ type: 'hydrate', room }), [dispatch]);

  return { state, actions, selectedItem, selectedExtension, canUndo, canRedo, replaceRoom };
}
