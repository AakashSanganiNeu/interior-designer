import { createItem } from './catalog';
import { newExtensionId } from './room';
import type { Room } from './room';

/**
 * A furnished 12' × 10' bedroom with a walk-in closet and an en-suite bathroom,
 * used the first time the app opens so the canvas is never empty. Small things
 * start out standing on the furniture, and a few pieces hang on the walls.
 */
export function createSampleRoom(): Room {
  const nightstand = createItem('nightstand', { x: 70, y: 8 });
  const dresser = createItem('dresser', { x: 36, y: 111 });
  const desk = createItem('desk', { x: 132, y: 70 }, { rotation: 90 });
  const shelf = createItem('floatingShelf', { x: 0, y: 30 }, { rotation: 270, properties: { mountHeight: 52 } });

  const onTopOf = (hostId: string, offset = { x: 0, y: 0 }) => ({
    support: { hostId, offset, rotationOffset: 0 },
  });

  return {
    name: 'Bedroom',
    widthInches: 144,
    depthInches: 120,
    heightInches: 96,
    extensions: [
      {
        id: newExtensionId(),
        kind: 'closet',
        name: 'Walk-in closet',
        wall: 'top',
        along: 84,
        width: 60,
        depth: 42,
        openingWidth: 48,
        doorStyle: 'bifold',
        heightInches: null,
      },
      {
        id: newExtensionId(),
        kind: 'bathroom',
        name: 'Bathroom',
        wall: 'right',
        along: 0,
        width: 60,
        depth: 84,
        openingWidth: 32,
        doorStyle: 'hinged',
        heightInches: null,
      },
    ],
    items: [
      createItem('bed', { x: 30, y: 40 }, { label: 'Queen bed' }),
      nightstand,
      createItem('tableLamp', nightstand.position, onTopOf(nightstand.id)),
      dresser,
      createItem('tv', dresser.position, onTopOf(dresser.id)),
      desk,
      createItem('monitor', desk.position, { ...onTopOf(desk.id, { x: -10, y: -4 }), rotation: 90 }),
      createItem('laptop', desk.position, { ...onTopOf(desk.id, { x: 14, y: 1 }), rotation: 90 }),
      createItem('chair', { x: 110, y: 70 }, { rotation: 90 }),
      createItem('rug', { x: 60, y: 66 }, { color: '#d9c3a3' }),
      createItem('plant', { x: 16, y: 91 }),
      createItem('lamp', { x: 60, y: 92 }),
      createItem('piano', { x: 105, y: 107 }, { rotation: 180, properties: { style: 'upright' } }),
      // Walls: a poster over the bed, a guitar by the door, a shelf with books.
      createItem('poster', { x: 30, y: 0 }, { properties: { mountHeight: 62 } }),
      createItem('guitar', { x: 0, y: 60 }, { rotation: 270, properties: { mountHeight: 50 } }),
      shelf,
      createItem('books', shelf.position, onTopOf(shelf.id, { x: -8, y: 0 })),
      createItem('plantSmall', shelf.position, onTopOf(shelf.id, { x: 8, y: 0 })),
      createItem('window', { x: 60, y: 120 }, { rotation: 180 }),
      createItem('door', { x: 20, y: 120 }, { rotation: 180, properties: { style: 'hinged', swing: 'in-right' } }),
      // Bathroom fixtures, inside the extension on the right wall.
      createItem('toilet', { x: 160, y: 14 }, { rotation: 270 }),
      createItem('sink', { x: 160, y: 44 }, { rotation: 270 }),
      createItem('shower', { x: 200, y: 30 }),
      createItem('mirror', { x: 160, y: 0 }, { properties: { mountHeight: 56 } }),
    ],
  };
}
