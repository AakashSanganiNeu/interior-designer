import { createItem } from './catalog';
import { DEFAULT_CEILING, newSpaceId } from './layout';
import type { Layout, RoomItem, Space, SpaceKind } from './layout';
import { WALL_THICKNESS } from '../utils/geometry';

/**
 * A furnished one-bedroom apartment, shown the first time the app opens. Rooms
 * sit a wall's thickness apart so they share those walls, and every doorway
 * between them is an ordinary door item that can be moved or restyled.
 */
export function createSampleLayout(): Layout {
  const t = WALL_THICKNESS;
  const room = (kind: SpaceKind, name: string, x: number, y: number, width: number, depth: number): Space => ({
    id: newSpaceId(),
    kind,
    name,
    x,
    y,
    width,
    depth,
    height: DEFAULT_CEILING,
  });

  const living = room('living', 'Living room', 0, 0, 168, 156);
  const kitchen = room('kitchen', 'Kitchen', 0, living.depth + t, 168, 102);
  const hallway = room('hallway', 'Hallway', living.width + t, 30, 44, 170);
  const bedroom = room('bedroom', 'Bedroom', hallway.x + hallway.width + t, 0, 156, 144);
  const bathroom = room('bathroom', 'Bathroom', bedroom.x, bedroom.depth + t, 96, 84);
  const closet = room('closet', 'Closet', bathroom.x + bathroom.width + t, bathroom.y, 55, 84);

  /** Wall centre lines, which is where doors and windows live. */
  const livingRight = living.width + t / 2;
  const bedroomLeft = bedroom.x - t / 2;
  const bedroomBottom = bedroom.depth + t / 2;
  const outsideLeft = -t / 2;
  const outsideTop = -t / 2;
  const bedroomRight = bedroom.x + bedroom.width + t / 2;
  const kitchenBottom = kitchen.y + kitchen.depth + t / 2;

  const onTopOf = (hostId: string, offset = { x: 0, y: 0 }) => ({
    support: { hostId, offset, rotationOffset: 0 },
  });

  const nightstand = createItem('nightstand', { x: 300, y: 12 });
  const dresser = createItem('dresser', { x: 330, y: 135 }, { rotation: 180 });
  const desk = createItem('desk', { x: 366, y: 60 }, { rotation: 90 });
  const coffeeTable = createItem('table', { x: 84, y: 66 }, { label: 'Coffee table', size: { width: 48, depth: 24, height: 18 } });

  const items: RoomItem[] = [
    // Front door and the doors between rooms — all ordinary items.
    createItem('door', { x: outsideLeft, y: 60 }, {
      label: 'Front door',
      rotation: 270,
      size: { width: 36, depth: t, height: 82 },
      properties: { style: 'hinged', swing: 'in-left' },
    }),
    createItem('door', { x: livingRight, y: 100 }, {
      label: 'Living opening',
      rotation: 90,
      size: { width: 40, depth: t, height: 84 },
      properties: { style: 'open' },
    }),
    createItem('door', { x: livingRight, y: 180 }, {
      label: 'Kitchen opening',
      rotation: 90,
      size: { width: 32, depth: t, height: 84 },
      properties: { style: 'open' },
    }),
    createItem('door', { x: bedroomLeft, y: 90 }, {
      label: 'Bedroom door',
      rotation: 90,
      size: { width: 32, depth: t, height: 80 },
      properties: { style: 'hinged', swing: 'in-right' },
    }),
    createItem('door', { x: 270, y: bedroomBottom }, {
      label: 'Bathroom door',
      rotation: 0,
      size: { width: 30, depth: t, height: 80 },
      properties: { style: 'hinged', swing: 'in-left' },
    }),
    createItem('door', { x: 350, y: bedroomBottom }, {
      label: 'Closet doors',
      rotation: 0,
      size: { width: 48, depth: t, height: 80 },
      properties: { style: 'bifold' },
    }),

    // Windows.
    createItem('window', { x: 45, y: outsideTop }, { size: { width: 42, depth: t, height: 48 } }),
    createItem('window', { x: 120, y: outsideTop }, { size: { width: 42, depth: t, height: 48 } }),
    createItem('window', { x: bedroomRight, y: 45 }, { rotation: 90, size: { width: 36, depth: t, height: 48 } }),
    createItem('window', { x: bedroomRight, y: 105 }, { rotation: 90, size: { width: 36, depth: t, height: 48 } }),
    createItem('window', { x: 60, y: kitchenBottom }, { rotation: 180, size: { width: 36, depth: t, height: 42 } }),

    // Living room.
    createItem('sofa', { x: 84, y: 20 }),
    coffeeTable,
    createItem('rug', { x: 84, y: 62 }, { color: '#d9c3a3', size: { width: 96, depth: 60, height: 1 } }),
    createItem('armchair', { x: 30, y: 100 }, { rotation: 90 }),
    createItem('plant', { x: 150, y: 140 }),
    createItem('lamp', { x: 140, y: 20 }),
    createItem('wallTv', { x: 84, y: living.depth + t / 2 }, {
      rotation: 180,
      properties: { mountHeight: 46 },
    }),
    createItem('vase', coffeeTable.position, onTopOf(coffeeTable.id)),

    // Kitchen.
    createItem('table', { x: 60, y: 215 }, { label: 'Dining table' }),
    createItem('chair', { x: 16, y: 215 }, { rotation: 90 }),
    createItem('chair', { x: 104, y: 215 }, { rotation: 270 }),
    createItem('sink', { x: 20, y: 172 }),
    createItem('dresser', { x: 110, y: 254 }, { label: 'Counter', rotation: 180 }),

    // Bedroom.
    createItem('bed', { x: 260, y: 44 }, { label: 'Queen bed' }),
    nightstand,
    createItem('tableLamp', nightstand.position, onTopOf(nightstand.id)),
    dresser,
    createItem('tv', dresser.position, onTopOf(dresser.id)),
    desk,
    createItem('chair', { x: 338, y: 60 }, { rotation: 90 }),
    createItem('monitor', desk.position, { ...onTopOf(desk.id, { x: -8, y: -3 }), rotation: 90 }),
    createItem('laptop', desk.position, { ...onTopOf(desk.id, { x: 12, y: 1 }), rotation: 90 }),
    createItem('framedArt', { x: 260, y: outsideTop }, { properties: { mountHeight: 60 } }),

    // Bathroom.
    createItem('toilet', { x: 240, y: 216 }),
    createItem('sink', { x: 235, y: 165 }),
    createItem('shower', { x: 295, y: 200 }),
    createItem('mirror', { x: 235, y: bedroomBottom }, { rotation: 0, properties: { mountHeight: 58 } }),

    // Closet.
    createItem('closet', { x: 350, y: 190 }, { rotation: 90, properties: { doorStyle: 'open' } }),
  ];

  return {
    name: 'Apartment',
    defaultHeight: DEFAULT_CEILING,
    spaces: [living, kitchen, hallway, bedroom, bathroom, closet],
    items,
  };
}
