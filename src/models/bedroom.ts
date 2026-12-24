import recommended from '../../bedroom-recommended.json';
import original from './bedroom-aug.json';
import { createItem, definitionFor } from './catalog';
import type { Layout, RoomItem, RoomItemType } from './layout';
import { boundsOf, footprintOf, footprintsOverlap, fromHostLocal, itemOnBand, spaceContaining, wallBands } from '../utils/geometry';
import { deserializeLayout } from '../utils/serialization';

export const bedroomOptions = {
  recommended: 'Bedroom · Recommended',
  parallel: 'Bedroom · Default 3',
  entrance: 'Bedroom · Default 4',
  swap: 'Bedroom · Default 5',
  recital: 'Bedroom · Default 6',
  headwall: 'Bedroom · Default 7',
  walkthrough: 'Bedroom · Default 8',
  stands: 'Bedroom · Default 9',
  window: 'Bedroom · Window side',
  studio: 'Bedroom · Default 2',
  wide: 'Bedroom · Wide monitors',
  original: 'Bedroom · Original',
};
export type BedroomOption = keyof typeof bedroomOptions;
export const standardBedroom: BedroomOption = 'recommended';

export function bedroomLayout(option: BedroomOption): Layout {
  // The recommended layout is an editable copy of the approved in-app export.
  if (option === 'recommended') return deserializeLayout(JSON.stringify(recommended)).layout;
  const { layout } = deserializeLayout(JSON.stringify(original));
  layout.name = bedroomOptions[option];
  const room = layout.spaces[0];
  room.kind = 'bedroom';
  if (option === 'original') return layout;
  room.name = 'Bedroom';
  // The source contains a second, 30-inch bifold inside the 50-inch closet opening.
  layout.items = layout.items.filter(item => item.id !== 'item-ms5bqem8-r');

  const existing = (id: string) => layout.items.find(item => item.id === 'item-' + id)!;
  const place = (item: RoomItem, x: number, y: number, rotation = 0) => {
    item.position = { x, y };
    item.rotation = rotation;
    return item;
  };
  const add = (type: RoomItemType, id: string, label?: string) => {
    const item = createItem(type, { x: 0, y: 0 }, { label });
    item.id = 'studio-' + id;
    layout.items.push(item);
    return item;
  };
  const on = (host: RoomItem, item: RoomItem, x: number, y: number, rotationOffset = 0) => {
    const offset = { x, y };
    item.support = { hostId: host.id, offset, rotationOffset };
    item.position = fromHostLocal(offset, host);
    item.rotation = (host.rotation + rotationOffset) % 360;
    return item;
  };

  const compact = option === 'studio';
  const headwall = option === 'headwall';
  const stands = option === 'stands';
  const wideDesk = option === 'walkthrough';
  const walkthrough = wideDesk || stands;
  const recital = option === 'recital' || headwall || walkthrough;
  const swap = option === 'swap' || recital;
  const entrance = option === 'entrance' || swap;
  const withPillar = option === 'parallel' || option === 'window' || entrance;
  const desk = existing('ms5b9eb9-4');
  if (walkthrough) {
    // Only Default 8 replaces the existing desktop with a wider one.
    if (wideDesk) desk.size.width = 78;
    desk.label = 'Studio desk';
    desk.color = '#e1ded7';
    place(desk, wideDesk ? 39.5 : 44, 106.5, 180);
  } else if (swap) place(desk, 44, 106.5, 180);
  else if (entrance) place(desk, 13.5, 69, 270);
  else place(desk, compact ? 30.5 : withPillar ? 86 : 44, 13.5);
  const displays = [existing('msflwprq-3'), existing('msflwzyr-4')];
  // The 24 × 14 panels turn on pivot arms. The alternative keeps the original stands.
  for (const [index, screen] of displays.entries()) {
    const side = index === 0 ? -1 : 1;
    if (compact) {
      screen.label = 'Portrait display';
      screen.size = { width: 14, depth: 8, height: 30 };
    }
    on(desk, screen, side * (compact ? 7.5 : 12.5), -5);
    const name = side === -1 ? 'L' : 'R';
    let host = desk;
    if (!compact && !wideDesk) {
      // Stagger the pair to move the listening point away from the bed.
      const offsetY = stands ? -3.5 - side * 2.5 : withPillar ? -5.5 : -4.5;
      const centre = fromHostLocal({ x: side * 37, y: offsetY }, desk);
      host = place(add('speakerStand', 'stand-' + name), centre.x, centre.y, desk.rotation);
    }
    const speaker = add('studioMonitor', 'lp-' + name, 'Kali LP-6 V2 · ' + name);
    if (stands) on(host, speaker, -side * 0.4, 0);
    else if (wideDesk) on(desk, speaker, side * 32.25, -3, -30 * side);
    else on(host, speaker, compact ? side * 23 : 0, compact ? -4 : 0, -30 * side);
  }
  if (stands) {
    const { point } = listeningTriangle(layout)!;
    for (const speaker of layout.items.filter(item => item.type === 'studioMonitor')) {
      const dx = point.x - speaker.position.x;
      const dy = point.y - speaker.position.y;
      speaker.rotation = Math.atan2(dx, -dy) * 180 / Math.PI + 180;
      speaker.support!.rotationOffset = speaker.rotation - desk.rotation;
    }
  }
  on(desk, existing('msflw7sk-2'), 0, 7);
  on(desk, add('audioInterface', 'ssl', 'SSL 12'), 19, 8);
  on(desk, add('headphones', 'phones'), walkthrough ? -26 : -19, 8);
  if (walkthrough) on(desk, add('laptop', 'second-laptop', 'Second laptop'), -14, 7);
  const chair = place(existing('ms5b9eb9-5'), desk.position.x, 40, 180);
  const sub = add('subwoofer', 'sub');
  const shelf = existing('ms5b9eb9-6');
  const table = existing('msfm1g7l-9');
  const piano = existing('my17p6mf-16');
  const bed = existing('mtthw1ep-2');
  const nightstand = existing('ms5b9eb9-2');
  const plant = existing('ms5b9eb9-8');
  const largeLamp = existing('msfm3kkf-a');
  const smallLamp = existing('ms5bphms-n');
  place(existing('ms5b9eb9-9'), 234, 110).label = 'Spare floor lamp';

  const pillar = withPillar ? add('pillar', 'pillar', 'Pillar') : null;
  if (pillar) {
    // The structural column occupies the first foot along both walls.
    place(pillar, pillar.size.width / 2, pillar.size.depth / 2);
    pillar.size.height = room.height;
    place(largeLamp, 234, 78).label = 'Spare floor lamp';
  }

  if (entrance) {
    // Keep the right edge of the bed two inches short of the entry jamb.
    if (headwall) {
      place(bed, 129 - bed.size.width / 2, bed.size.depth / 2);
      place(nightstand, 64, nightstand.size.depth / 2);
    } else {
      place(bed, 91.5, 27, 90);
      place(nightstand, 120, 62);
    }
    if (swap && pillar) {
      if (walkthrough) {
        // The walkthrough shows a digital keyboard on an X-stand. Allow for
        // the feet and use the same swivel chair at the keys and the desk.
        piano.label = 'Digital piano';
        piano.size = { width: piano.size.width, depth: 18, height: 30 };
        piano.color = '#edeae2';
        piano.properties = { style: 'keyboard', sharedChair: true };
        place(piano, 26.5, 23);
        chair.label = 'Rolling chair';
        chair.size = { width: 26, depth: 26, height: 46 };
        chair.color = '#434855';
        chair.properties.swivel = true;
        desk.properties.chairParkInset = stands ? 17.5 : 31;
        place(plant, 6, 39);
        place(smallLamp, 18, 6);
        // Keep the side-firing drivers facing along the wall.
        place(sub, 35, 6.5);
        const guitar = place(add('guitar', 'acoustic', 'Guitar on wall hook'), -2.5, 24, 270);
        guitar.properties.mountHeight = 62;
        guitar.color = '#383c46';
        const drawers = add('dresser', 'drawer-cart', 'Drawer cart');
        if (stands) place(drawers, 215, 77);
        else place(drawers, 84, 112, 180);
        drawers.size = { width: 10.5, depth: 15, height: 24 };
        drawers.color = '#cdcac5';
        // Store the folding chair upright against the back of the closet.
        const folded = place(add('armchair', 'folding-chair', 'Folded lounge chair'), 207, 115, 180);
        folded.size = { width: 32, depth: 7, height: 35 };
        folded.properties.folded = true;
        folded.color = '#393945';
        shelf.color = '#e5e0d6';
        bed.color = '#d8d4c8';
        nightstand.color = '#ad9276';
        table.color = '#866649';
      } else if (recital) {
        // Leave an inch in front of the pillar and face the keys toward the desk.
        place(piano, 26.5, pillar.size.depth + 1 + piano.size.depth / 2);
        piano.properties.separateBench = true;
        // A small left offset keeps the seat clear of the chair at the mix point.
        place(add('pianoBench', 'bench'), 23, 45);
        place(plant, 6, 36);
        place(smallLamp, 19, 6);
      } else {
        // Align the back of the upright with the exposed face of the pillar.
        place(piano, pillar.size.width + piano.size.depth / 2, piano.size.width / 2, 270);
        place(plant, 6, 43);
        place(smallLamp, 5, 19);
      }
      if (!walkthrough) {
        place(sub, 7, 96, 180);
        desk.properties.chairParkInset = 11;
      }
      place(shelf, walkthrough ? 99 : 98, 114, 180);
      place(table, 118.5, 112.5, 180);
      chair.position = studioChairPositions(desk, layout).Park;
      chair.rotation = 0;
    } else {
      place(piano, 58, 112.5, 180);
      place(shelf, 94, 114, 180);
      place(table, 118, 112.5, 180);
      place(plant, 47, 7);
      place(smallLamp, 5, 18);
      place(sub, 28, 10);
      place(chair, 36, 41, 90);
    }
  } else if (withPillar) {
    place(shelf, 21, 6);
    place(plant, 36, 6);
    place(smallLamp, 5, 17);
    place(table, 7.5, 33, 270);
    place(sub, 32, 23);

    // Leave the door swing and the full right-hand route to the closet open.
    place(piano, 105.5, 112.5, 180);
    if (option === 'parallel') {
      place(bed, 37.5, 93, 270);
      bed.properties.lowHeadboard = true;
      place(nightstand, 8, 56, 270);
      // Park at the far end to open the route along the length of the bed.
      place(chair, desk.position.x + 28, 36, 180);
    } else {
      place(bed, 27, 82.5, 180);
      place(nightstand, 65, 112, 180);
    }
  } else {
    place(sub, compact ? 74 : 99, 10);
    place(shelf, 120, 6);
    place(table, 7.5, 65, 270);
    place(piano, 25.5, 112.5, 180);
    if (compact) bed.position.x = 107;
    place(nightstand, bed.position.x - 38, 112, 180);
    if (compact) place(plant, 95, 7);
    else place(plant, 7, 25);
    place(largeLamp, 7.5, 41);
    place(smallLamp, 5, 92);
  }

  on(shelf, add('wirelessReceiver', 'receiver', 'Shure GLX-D+ receiver'), 0, -1.5);
  on(shelf, add('handheldMic', 'sm58', 'Shure GLXD2+ / SM58'), 0, 3.5);

  // The mic footprints include tabletop bases.
  on(table, add('studioMic', 'akg', 'AKG C414 XLII'), 5, 1).color = '#cda45a';
  on(table, add('studioMic', 'neumann', 'Neumann TLM 103'), -5, 1);
  on(nightstand, existing('msfm5x9w-c'), 4.25, -2);
  on(nightstand, add('projector', 'gv50', 'BenQ GV50'), -5, 2);

  if (option === 'wide') {
    // Reflect the movable bedroom furniture only. Retain the original openings.
    for (const item of layout.items) {
      if (definitionFor(item.type).mount === 'wall' || item.position.x > room.width) continue;
      item.position.y = room.depth - item.position.y;
      item.rotation = (540 - item.rotation) % 360;
      if (item.support) {
        item.support.offset.x = 0 - item.support.offset.x;
        item.support.rotationOffset = 0 - item.support.rotationOffset;
      }
    }
    // Left and right are relative to the listener.
    for (const speaker of layout.items.filter(item => item.type === 'studioMonitor')) {
      speaker.label = 'Kali LP-6 V2 · ' + (speaker.position.x > desk.position.x ? 'L' : 'R');
    }
  }
  return layout;
}

/** A view into the same plan. Edits and exports always use the complete layout. */
export function bedroomView(layout: Layout): Layout {
  const bedroom = layout.spaces.find(space => space.kind === 'bedroom');
  if (!bedroom) return layout;
  const view = { ...layout, spaces: [bedroom] };
  const walls = wallBands(view);
  view.items = layout.items.filter(item =>
    definitionFor(item.type).mount === 'wall'
      ? walls.some(wall => itemOnBand(item, wall))
      : spaceContaining(view, item.position) === bedroom,
  );
  return view;
}

export function hasBedroomPreset(layout: Layout) {
  return layout.spaces.some(space => space.id === original.layout.spaces[0].id && space.kind === 'bedroom');
}

/** Equilateral listening point on the front side of the monitor pair. */
export function listeningTriangle(layout: Layout) {
  const speakers = layout.items.filter(item => item.type === 'studioMonitor');
  if (speakers.length !== 2) return null;
  const [a, b] = speakers.map(item => item.position);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const angle = speakers[0].rotation * Math.PI / 180;
  const direction = Math.sign(dx * Math.cos(angle) + dy * Math.sin(angle));
  const factor = direction * Math.sqrt(3) / 2;
  const point = { x: (a.x + b.x) / 2 - dy * factor, y: (a.y + b.y) / 2 + dx * factor };
  if (!direction || !spaceContaining(layout, point)) return null;
  return { a, b, point, separation: Math.hypot(dx, dy) };
}

/** Measure from the rightmost floor furniture, even when the piano extends past the bed. */
export function rightAisle(layout: Layout) {
  const room = layout.spaces.find(space => space.kind === 'bedroom');
  if (!room) return null;
  let start = room.x;
  let y = room.y + room.depth / 2;
  for (const item of bedroomView(layout).items) {
    if (item.support || item.type === 'rug' || definitionFor(item.type).mount === 'wall') continue;
    const edge = boundsOf(footprintOf(item)).maxX;
    if (edge >= start - 1e-6) {
      start = edge;
      y = item.position.y;
    }
  }
  return { start, distance: room.x + room.width - start, y };
}

export function studioChairPositions(desk: RoomItem, layout: Layout) {
  // Leave the end of the desk nearest the window clear of the subwoofer.
  const inset = typeof desk.properties.chairParkInset === 'number' ? desk.properties.chairParkInset : 2;
  const keyboard = layout.items.find(item => item.type === 'piano' && item.properties.sharedChair);
  const chair = layout.items.find(item => item.type === 'chair');
  const radius = (chair?.size.depth ?? 18) / 2;
  const bed = layout.items.find(item => item.type === 'bed');
  let mix = listeningTriangle(layout)?.point;
  // The listening target is for the listener's ears. Keep the caster base
  // clear of the bed when the keys are along the left wall.
  if (mix && chair && bed && keyboard?.rotation === 270 && desk.rotation === 180) {
    const base = { ...footprintOf(chair), position: mix, rotation: 0 };
    const bounds = boundsOf(footprintOf(bed));
    if (mix.x < bounds.minX && footprintsOverlap(base, footprintOf(bed))) {
      const position = { x: bounds.minX - base.width / 2 - 1, y: mix.y };
      if (!footprintsOverlap({ ...base, position }, footprintOf(keyboard))) mix = position;
    }
  }
  return {
    Park: fromHostLocal({ x: desk.size.width / 2 - inset, y: desk.size.depth / 2 + radius + 1 }, desk),
    Work: fromHostLocal({ x: 0, y: desk.size.depth / 2 + radius + 5 }, desk),
    Mix: mix,
    ...(keyboard ? { Piano: fromHostLocal({ x: 0, y: keyboard.size.depth / 2 + radius + 4 }, keyboard) } : {}),
  };
}


/** Free space directly behind the detached seat, measured across its full width. */
export function benchClearance(layout: Layout) {
  const view = bedroomView(layout);
  const bench = view.items.find(item => item.type === 'pianoBench');
  const piano = view.items.find(item => item.type === 'piano' && item.properties.separateBench);
  if (!bench || !piano || piano.rotation !== 0 || bench.rotation % 180 !== 0) return null;
  const seat = boundsOf(footprintOf(bench));
  const room = view.spaces[0];
  let end = room.y + room.depth;
  for (const item of view.items) {
    if (item === bench || item.support || item.type === 'rug' || definitionFor(item.type).mount === 'wall') continue;
    const bounds = boundsOf(footprintOf(item));
    if (bounds.maxX <= seat.minX || bounds.minX >= seat.maxX || bounds.maxY <= seat.maxY) continue;
    end = Math.min(end, bounds.minY);
  }
  return { x: bench.position.x, top: seat.maxY, bottom: Math.max(seat.maxY, end) };
}
