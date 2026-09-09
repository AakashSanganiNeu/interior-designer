import { useCallback, useMemo, useReducer } from 'react';
import { createItem, definitionFor } from '../models/catalog';
import {
  DEFAULT_CEILING,
  ITEM_LIMITS,
  SPACE_LIMITS,
  clamp,
  createLayout,
  createSpace,
  normalizeRotation,
} from '../models/layout';
import type { Layout, RoomItem, RoomItemType, Space, SpaceKind, Vec2 } from '../models/layout';
import {
  WALL_THICKNESS,
  canHost,
  clampOffsetToHost,
  clampToSpaces,
  footprintOf,
  fromHostLocal,
  sharedWallWith,
  snapToWall,
  spaceBounds,
  spaceCentre,
  toHostLocal,
} from '../utils/geometry';

const HISTORY_LIMIT = 100;

export type LayoutState = {
  layout: Layout;
  selectedId: string | null;
  /** Rooms are selected separately from items; only one of the two is set. */
  selectedSpaceId: string | null;
  past: Layout[];
  future: Layout[];
  /**
   * Snapshot taken when a gesture starts. It only enters the undo stack once the
   * gesture actually changes something, so a click that moves nothing costs no
   * undo step, and a whole drag costs exactly one.
   */
  pending: Layout | null;
};

export type ItemPatch = {
  position?: Partial<Vec2>;
  size?: Partial<RoomItem['size']>;
  rotation?: number;
  color?: string;
  label?: string;
  properties?: Record<string, unknown>;
};

export type SpacePatch = Partial<Omit<Space, 'id'>>;

export type LayoutAction =
  | { type: 'hydrate'; layout: Layout }
  | { type: 'checkpoint' }
  | { type: 'select'; id: string | null }
  | { type: 'selectSpace'; id: string | null }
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
  | { type: 'addSpace'; kind: SpaceKind }
  | { type: 'updateSpace'; id: string; patch: SpacePatch; merge?: boolean }
  | { type: 'moveSpace'; id: string; position: Vec2; merge?: boolean }
  | { type: 'deleteSpace'; id: string }
  | { type: 'duplicateSpace'; id: string }
  | { type: 'updateLayout'; patch: Partial<Pick<Layout, 'name' | 'defaultHeight'>> }
  | { type: 'clearItems' }
  | { type: 'undo' }
  | { type: 'redo' };

/** Keeps a room a sane size and somewhere near the origin. */
export function normalizeSpace(space: Space): Space {
  return {
    ...space,
    width: clamp(space.width, SPACE_LIMITS.minSide, SPACE_LIMITS.maxSide),
    depth: clamp(space.depth, SPACE_LIMITS.minSide, SPACE_LIMITS.maxSide),
    height: clamp(space.height, SPACE_LIMITS.minHeight, SPACE_LIMITS.maxHeight),
    x: clamp(space.x, -SPACE_LIMITS.maxOffset, SPACE_LIMITS.maxOffset),
    y: clamp(space.y, -SPACE_LIMITS.maxOffset, SPACE_LIMITS.maxOffset),
    name: space.name.trim() ? space.name : 'Room',
  };
}

/**
 * Applies the invariants every item must satisfy: sane sizes, normalised
 * rotation, wall fittings glued to a wall, stacked items sitting on their host,
 * and floor items inside a room.
 */
export function normalizeItem(item: RoomItem, layout: Layout): RoomItem {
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
    const snapped = snapToWall(sized.position, sized, layout);
    if (!snapped) return { ...sized, support: null };
    return { ...sized, position: snapped.position, rotation: snapped.rotation, support: null };
  }

  if (sized.support && def.stackable) {
    const host = layout.items.find((candidate) => candidate.id === sized.support?.hostId);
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
    return { ...dropped, position: clampToSpaces(footprintOf(dropped), layout) };
  }

  const grounded: RoomItem = { ...sized, support: null };
  return { ...grounded, position: clampToSpaces(footprintOf(grounded), layout) };
}

/**
 * Re-normalises the whole layout: rooms first (they decide where things may
 * stand), then hosts, then whatever is standing on them.
 */
function settle(layout: Layout): Layout {
  const withSpaces: Layout = { ...layout, spaces: layout.spaces.map(normalizeSpace) };
  const hosts = withSpaces.items.map((item) => (item.support ? item : normalizeItem(item, withSpaces)));
  const draft: Layout = { ...withSpaces, items: hosts };
  return { ...draft, items: hosts.map((item) => (item.support ? normalizeItem(item, draft) : item)) };
}

/** Moves an item to a world position, either onto a host's surface or the floor. */
function placeAt(item: RoomItem, position: Vec2, hostId: string | null, layout: Layout): RoomItem {
  const host = hostId ? layout.items.find((candidate) => candidate.id === hostId) : null;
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
function setRotation(item: RoomItem, rotation: number, layout: Layout): RoomItem {
  if (!item.support) return { ...item, rotation };
  const host = layout.items.find((candidate) => candidate.id === item.support?.hostId);
  if (!host) return { ...item, rotation };
  return {
    ...item,
    rotation,
    support: { ...item.support, rotationOffset: normalizeRotation(rotation - host.rotation) },
  };
}

function applyPatch(item: RoomItem, patch: ItemPatch, layout: Layout): RoomItem {
  const rotated = patch.rotation === undefined ? item : setRotation(item, patch.rotation, layout);
  const moved =
    patch.position === undefined
      ? rotated
      : placeAt(rotated, { ...rotated.position, ...patch.position }, rotated.support?.hostId ?? null, layout);
  return {
    ...moved,
    label: patch.label ?? moved.label,
    color: patch.color ?? moved.color,
    size: { ...moved.size, ...patch.size },
    properties: patch.properties ? { ...moved.properties, ...patch.properties } : moved.properties,
  };
}

function withHistory(state: LayoutState, layout: Layout, merge: boolean): LayoutState {
  if (layout === state.layout) return state;
  if (merge) {
    if (!state.pending) return { ...state, layout };
    return {
      ...state,
      layout,
      past: [...state.past, state.pending].slice(-HISTORY_LIMIT),
      future: [],
      pending: null,
    };
  }
  return {
    ...state,
    layout,
    past: [...state.past, state.layout].slice(-HISTORY_LIMIT),
    future: [],
    pending: null,
  };
}

function commit(state: LayoutState, layout: Layout, merge: boolean): LayoutState {
  const settled = settle(layout);
  if (JSON.stringify(settled) === JSON.stringify(state.layout)) return state;
  return withHistory(state, settled, merge);
}

function mapItem(state: LayoutState, id: string, fn: (item: RoomItem) => RoomItem, merge: boolean): LayoutState {
  const index = state.layout.items.findIndex((item) => item.id === id);
  if (index === -1) return state;
  const items = [...state.layout.items];
  items[index] = fn(items[index]);
  return commit(state, { ...state.layout, items }, merge);
}

/** Items belonging to a room: inside it, or fixed to one of its walls. */
function itemsInSpace(layout: Layout, space: Space): RoomItem[] {
  const bounds = spaceBounds(space);
  const slack = WALL_THICKNESS / 2 + 0.5;
  return layout.items.filter(
    (item) =>
      !item.support &&
      item.position.x >= bounds.minX - slack &&
      item.position.x <= bounds.maxX + slack &&
      item.position.y >= bounds.minY - slack &&
      item.position.y <= bounds.maxY + slack,
  );
}

const DOOR_STYLE_FOR: Partial<Record<SpaceKind, string>> = {
  closet: 'bifold',
  hallway: 'open',
  kitchen: 'open',
  living: 'open',
};

/**
 * Hangs a door in the longest wall a new room shares with an existing one, so a
 * room added next to another is connected the moment it appears. It is an
 * ordinary door item: move it, resize it, restyle it or delete it.
 */
function connectingDoor(layout: Layout, space: Space): RoomItem | null {
  const shared = sharedWallWith(layout, space);
  if (!shared) return null;

  const overlap = shared.to - shared.from;
  if (overlap < 26) return null;

  const width = Math.min(32, overlap - 8);
  const centre = (shared.from + shared.to) / 2;
  const { band } = shared;
  const position = band.axis === 'h' ? { x: centre, y: band.line } : { x: band.line, y: centre };
  const inside = spaceCentre(space);
  const facesPositive = band.axis === 'h' ? inside.y > band.line : inside.x > band.line;
  const rotation = band.axis === 'h' ? (facesPositive ? 0 : 180) : facesPositive ? 270 : 90;

  return createItem('door', position, {
    rotation,
    size: { width, depth: WALL_THICKNESS, height: 80 },
    label: `${space.name} door`,
    properties: { style: DOOR_STYLE_FOR[space.kind] ?? 'hinged', swing: 'in-left' },
  });
}

/** Finds a free spot for a new room, preferring alongside the chosen one. */
function placeNewSpace(layout: Layout, kind: SpaceKind, anchorId: string | null): Space {
  const candidate = createSpace(kind, 0, 0, layout.defaultHeight);
  if (layout.spaces.length === 0) return candidate;

  const anchor =
    layout.spaces.find((space) => space.id === anchorId) ?? layout.spaces[layout.spaces.length - 1];
  const a = spaceBounds(anchor);
  const t = WALL_THICKNESS;
  const spots: Vec2[] = [
    { x: a.maxX + t, y: anchor.y },
    { x: anchor.x, y: a.maxY + t },
    { x: a.minX - t - candidate.width, y: anchor.y },
    { x: anchor.x, y: a.minY - t - candidate.depth },
  ];

  const collides = (position: Vec2) =>
    layout.spaces.some((space) => {
      const other = spaceBounds(space);
      return (
        position.x < other.maxX + t - 0.5 &&
        other.minX < position.x + candidate.width + t - 0.5 &&
        position.y < other.maxY + t - 0.5 &&
        other.minY < position.y + candidate.depth + t - 0.5
      );
    });

  const spot = spots.find((position) => !collides(position));
  if (spot) return { ...candidate, x: spot.x, y: spot.y };

  // Everything is crowded: park it to the right of the whole plan.
  const rightEdge = Math.max(...layout.spaces.map((space) => space.x + space.width));
  return { ...candidate, x: rightEdge + t * 4, y: anchor.y };
}

export function layoutReducer(state: LayoutState, action: LayoutAction): LayoutState {
  switch (action.type) {
    case 'hydrate':
      return {
        layout: settle(action.layout),
        selectedId: null,
        selectedSpaceId: null,
        past: [],
        future: [],
        pending: null,
      };

    case 'checkpoint':
      return { ...state, pending: state.layout };

    case 'select':
      return { ...state, selectedId: action.id, selectedSpaceId: action.id ? null : state.selectedSpaceId };

    case 'selectSpace':
      return { ...state, selectedSpaceId: action.id, selectedId: action.id ? null : state.selectedId };

    case 'addItem': {
      const fallback = state.layout.spaces[0];
      const centre = action.position ?? (fallback ? spaceCentre(fallback) : { x: 0, y: 0 });
      const created = createItem(action.itemType, centre, action.overrides);
      const placed = action.hostId ? placeAt(created, centre, action.hostId, state.layout) : created;
      const item = normalizeItem(placed, state.layout);
      const next = withHistory(state, { ...state.layout, items: [...state.layout.items, item] }, false);
      return { ...next, selectedId: item.id, selectedSpaceId: null };
    }

    case 'updateItem':
      return mapItem(state, action.id, (item) => applyPatch(item, action.patch, state.layout), action.merge ?? false);

    case 'placeItem':
      return mapItem(
        state,
        action.id,
        (item) => placeAt(item, action.position, action.hostId, state.layout),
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
            state.layout,
          ),
        action.merge ?? false,
      );

    case 'rotateItem':
      return mapItem(
        state,
        action.id,
        (item) => setRotation(item, item.rotation + action.delta, state.layout),
        action.merge ?? false,
      );

    case 'deleteItem': {
      // Deleting a host also removes whatever was standing on it.
      const items = state.layout.items.filter(
        (item) => item.id !== action.id && item.support?.hostId !== action.id,
      );
      if (items.length === state.layout.items.length) return state;
      const next = withHistory(state, { ...state.layout, items }, false);
      const survives = items.some((item) => item.id === state.selectedId);
      return { ...next, selectedId: survives ? state.selectedId : null };
    }

    case 'duplicateItem': {
      const source = state.layout.items.find((item) => item.id === action.id);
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
        state.layout,
      );
      const next = withHistory(state, { ...state.layout, items: [...state.layout.items, copy] }, false);
      return { ...next, selectedId: copy.id };
    }

    case 'addSpace': {
      const space = normalizeSpace(placeNewSpace(state.layout, action.kind, state.selectedSpaceId));
      const withSpace: Layout = { ...state.layout, spaces: [...state.layout.spaces, space] };
      const door = connectingDoor(withSpace, space);
      const layout: Layout = door ? { ...withSpace, items: [...withSpace.items, door] } : withSpace;
      const next = commit(state, layout, false);
      return { ...next, selectedSpaceId: space.id, selectedId: null };
    }

    case 'updateSpace': {
      const index = state.layout.spaces.findIndex((space) => space.id === action.id);
      if (index === -1) return state;
      const spaces = [...state.layout.spaces];
      spaces[index] = { ...spaces[index], ...action.patch };
      return commit(state, { ...state.layout, spaces }, action.merge ?? false);
    }

    case 'moveSpace': {
      const space = state.layout.spaces.find((candidate) => candidate.id === action.id);
      if (!space) return state;
      const delta = { x: action.position.x - space.x, y: action.position.y - space.y };
      if (delta.x === 0 && delta.y === 0) return state;
      // Whatever stands in the room travels with it.
      const travelling = new Set(itemsInSpace(state.layout, space).map((item) => item.id));
      const layout: Layout = {
        ...state.layout,
        spaces: state.layout.spaces.map((candidate) =>
          candidate.id === space.id ? { ...candidate, x: action.position.x, y: action.position.y } : candidate,
        ),
        items: state.layout.items.map((item) =>
          travelling.has(item.id)
            ? { ...item, position: { x: item.position.x + delta.x, y: item.position.y + delta.y } }
            : item,
        ),
      };
      return commit(state, layout, action.merge ?? false);
    }

    case 'deleteSpace': {
      if (state.layout.spaces.length <= 1) return state;
      const space = state.layout.spaces.find((candidate) => candidate.id === action.id);
      if (!space) return state;
      // The room takes its furniture with it, along with anything stood on it.
      const removed = new Set(itemsInSpace(state.layout, space).map((item) => item.id));
      const items = state.layout.items.filter(
        (item) => !removed.has(item.id) && !(item.support && removed.has(item.support.hostId)),
      );
      const layout: Layout = {
        ...state.layout,
        spaces: state.layout.spaces.filter((candidate) => candidate.id !== action.id),
        items,
      };
      const next = commit(state, layout, false);
      return { ...next, selectedSpaceId: null };
    }

    case 'duplicateSpace': {
      const source = state.layout.spaces.find((candidate) => candidate.id === action.id);
      if (!source) return state;
      const placed = placeNewSpace(state.layout, source.kind, source.id);
      const copy: Space = {
        ...source,
        id: placed.id,
        x: placed.x,
        y: placed.y,
        name: `${source.name} copy`,
      };
      const withSpace: Layout = { ...state.layout, spaces: [...state.layout.spaces, copy] };
      const door = connectingDoor(withSpace, copy);
      const next = commit(state, door ? { ...withSpace, items: [...withSpace.items, door] } : withSpace, false);
      return { ...next, selectedSpaceId: copy.id, selectedId: null };
    }

    case 'updateLayout': {
      const layout: Layout = {
        ...state.layout,
        ...action.patch,
        defaultHeight: clamp(
          action.patch.defaultHeight ?? state.layout.defaultHeight,
          SPACE_LIMITS.minHeight,
          SPACE_LIMITS.maxHeight,
        ),
      };
      return commit(state, layout, false);
    }

    case 'clearItems':
      if (state.layout.items.length === 0) return state;
      return { ...withHistory(state, { ...state.layout, items: [] }, false), selectedId: null };

    case 'undo': {
      const previous = state.past.at(-1);
      if (!previous) return state;
      return {
        ...survivingSelection(state, previous),
        layout: previous,
        past: state.past.slice(0, -1),
        future: [state.layout, ...state.future].slice(0, HISTORY_LIMIT),
        pending: null,
      };
    }

    case 'redo': {
      const next = state.future[0];
      if (!next) return state;
      return {
        ...survivingSelection(state, next),
        layout: next,
        past: [...state.past, state.layout].slice(-HISTORY_LIMIT),
        future: state.future.slice(1),
        pending: null,
      };
    }
  }
}

/** Drops a selection that does not exist in the layout being restored. */
function survivingSelection(
  state: LayoutState,
  layout: Layout,
): Pick<LayoutState, 'selectedId' | 'selectedSpaceId'> {
  return {
    selectedId: layout.items.some((item) => item.id === state.selectedId) ? state.selectedId : null,
    selectedSpaceId: layout.spaces.some((space) => space.id === state.selectedSpaceId)
      ? state.selectedSpaceId
      : null,
  };
}

export function initialState(layout: Layout = createLayout()): LayoutState {
  // Settle up front, so a stored or sample layout starts out consistent.
  return { layout: settle(layout), selectedId: null, selectedSpaceId: null, past: [], future: [], pending: null };
}

export function useLayoutStore(initial: Layout) {
  const [state, dispatch] = useReducer(layoutReducer, initial, initialState);

  const selectedItem = useMemo(
    () => state.layout.items.find((item) => item.id === state.selectedId) ?? null,
    [state.layout.items, state.selectedId],
  );

  const selectedSpace = useMemo(
    () => state.layout.spaces.find((space) => space.id === state.selectedSpaceId) ?? null,
    [state.layout.spaces, state.selectedSpaceId],
  );

  const actions = useMemo(
    () => ({
      hydrate: (layout: Layout) => dispatch({ type: 'hydrate', layout }),
      checkpoint: () => dispatch({ type: 'checkpoint' }),
      select: (id: string | null) => dispatch({ type: 'select', id }),
      selectSpace: (id: string | null) => dispatch({ type: 'selectSpace', id }),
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
      addSpace: (kind: SpaceKind) => dispatch({ type: 'addSpace', kind }),
      updateSpace: (id: string, patch: SpacePatch, merge = false) =>
        dispatch({ type: 'updateSpace', id, patch, merge }),
      moveSpace: (id: string, position: Vec2, merge = false) =>
        dispatch({ type: 'moveSpace', id, position, merge }),
      deleteSpace: (id: string) => dispatch({ type: 'deleteSpace', id }),
      duplicateSpace: (id: string) => dispatch({ type: 'duplicateSpace', id }),
      updateLayout: (patch: Partial<Pick<Layout, 'name' | 'defaultHeight'>>) =>
        dispatch({ type: 'updateLayout', patch }),
      clearItems: () => dispatch({ type: 'clearItems' }),
      undo: () => dispatch({ type: 'undo' }),
      redo: () => dispatch({ type: 'redo' }),
    }),
    [dispatch],
  );

  const canUndo = state.past.length > 0;
  const canRedo = state.future.length > 0;
  const replaceLayout = useCallback((layout: Layout) => dispatch({ type: 'hydrate', layout }), [dispatch]);

  return { state, actions, selectedItem, selectedSpace, canUndo, canRedo, replaceLayout, DEFAULT_CEILING };
}
