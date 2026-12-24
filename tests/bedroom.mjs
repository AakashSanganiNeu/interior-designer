import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { writeFile } from 'node:fs/promises';

const server = await createServer({
  configFile: false, optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, ws: false, watch: null }, appType: 'custom',
});
try {
  const load = path => server.ssrLoadModule('/src/' + path + '.ts');
  const { benchClearance, bedroomLayout, bedroomView, listeningTriangle, rightAisle, studioChairPositions } = await load('models/bedroom');
  const { definitionFor } = await load('models/catalog');
  const { initialState, layoutReducer } = await load('state/layoutStore');
  const { openBedroom, activePlan, loadLibrary, saveLibrary } = await load('state/plans');
  const { serializeLayout, deserializeLayout } = await load('utils/serialization');
  const { boundsOf, footprintOf, fromHostLocal, corners, containsPoint, collidingItemIds, overlappingSpaceIds, footprintsOverlap } =
    await load('utils/geometry');

  const storage = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  } });
  const fresh = loadLibrary();
  assert.deepEqual(activePlan(fresh).layout, bedroomLayout('recommended'));
  activePlan(fresh).layout.items[0].label = 'Saved edit';
  const other = openBedroom(fresh, 'walkthrough');
  activePlan(other).layout.items[0].label = 'Other edit';
  saveLibrary(other);
  const reopened = loadLibrary();
  assert.equal(activePlan(reopened).id, 'bedroom-recommended');
  assert.equal(activePlan(reopened).layout.items[0].label, 'Saved edit');
  assert.equal(reopened.plans.length, other.plans.length);
  assert.equal(activePlan(openBedroom(reopened, 'walkthrough')).layout.items[0].label, 'Other edit');
  // Older libraries may have no recommended plan yet.
  saveLibrary({ activeId: other.activeId, plans: [activePlan(other)] });
  const upgraded = loadLibrary();
  assert.equal(activePlan(upgraded).id, 'bedroom-recommended');
  assert.equal(upgraded.plans.length, 2);
  assert.equal(activePlan(openBedroom(upgraded, 'walkthrough')).layout.items[0].label, 'Other edit');
  delete globalThis.localStorage;

  const original = bedroomLayout('original');
  const library = openBedroom({ activeId: 'existing', plans: [{ id: 'existing', layout: original, name: original.name }] }, 'studio');
  assert.equal(library.plans[0].layout, original);
  assert.equal(openBedroom(library, 'studio').plans.length, 2);
  const changed = activePlan(library).layout;
  changed.items[0].label = 'Kept edit';
  assert.equal(activePlan(openBedroom(openBedroom(library, 'wide'), 'studio')).layout.items[0].label, 'Kept edit');

  const exports = {
    recommended: null, // The approved export is input, never regenerated.
    studio: 'bedroom-default-2.json',
    wide: 'bedroom-wide.json',
    parallel: 'bedroom-default-3.json',
    entrance: 'bedroom-default-4.json',
    swap: 'bedroom-default-5.json',
    recital: 'bedroom-default-6.json',
    headwall: 'bedroom-default-7.json',
    walkthrough: 'bedroom-default-8.json',
    stands: 'bedroom-default-9.json',
    window: 'bedroom-window-side.json',
  };
  for (const variant of Object.keys(exports)) {
    const raw = bedroomLayout(variant);
    const { layout } = initialState(raw);
    const view = bedroomView(layout);
    const triangle = listeningTriangle(view);
    const hits = collidingItemIds(layout);
    assert.deepEqual([...hits], [], layout.items.filter(item => hits.has(item.id)).map(item => item.label).join(', '));
    assert.equal(overlappingSpaceIds(layout).size, 0);
    assert.equal(view.spaces.length, 1);
    assert.equal(layout.spaces.length, 3);
    assert.equal(view.items.filter(i => i.type === 'door').length, 3);
    assert.ok(!view.items.some(i => i.type === 'bathtub'));
    assert.equal(view.items.filter(i => i.type === 'studioMic').length, 2);
    assert.ok(triangle);
    for (const side of [triangle.a, triangle.b]) {
      assert.ok(Math.abs(Math.hypot(side.x - triangle.point.x, side.y - triangle.point.y) - triangle.separation) < 1e-6);
    }
    for (const item of original.items.filter(i => i.id !== 'item-ms5bqem8-r')) {
      assert.ok(layout.items.some(i => i.id === item.id && i.type === item.type));
    }
    for (const i of layout.items) {
      const source = raw.items.find(candidate => i.id === candidate.id);
      assert.ok(Math.hypot(i.position.x - source.position.x, i.position.y - source.position.y) < 1e-6, i.label);
      if (!i.support) continue;
      const host = layout.items.find(h => h.id === i.support.hostId);
      const surface = footprintOf(host);
      surface.width += 1e-6;
      surface.depth += 1e-6;
      for (const corner of corners(footprintOf(i))) assert.ok(containsPoint(surface, corner), i.label);
    }

    const piano = view.items.find(i => i.type === 'piano');
    const separateSeat = view.items.find(i => i.type === 'pianoBench');
    const bench = piano.properties.sharedChair ? null : separateSeat ? footprintOf(separateSeat) : {
      position: fromHostLocal({ x: 0, y: piano.size.depth / 2 + 16 }, piano),
      width: piano.size.width * 0.4, depth: 12, rotation: piano.rotation,
    };
    const chair = view.items.find(i => i.type === 'chair');
    const mix = studioChairPositions(view.items.find(i => i.type === 'desk'), view).Mix;
    assert.ok(mix);
    const listening = { ...footprintOf(chair), position: mix };
    if (bench) assert.ok(!footprintsOverlap(listening, bench));
    for (const i of view.items.filter(i => !i.support && definitionFor(i.type).mount === 'floor')) {
      const fp = footprintOf(i);
      if (bench && i !== separateSeat) assert.ok(!footprintsOverlap(fp, bench), i.label);
      if (i !== chair) assert.ok(!footprintsOverlap(fp, listening), i.label);
      assert.ok(!footprintsOverlap(fp, { position: { x: 147, y: 16 }, width: 32, depth: 32, rotation: 0 }), i.label);
      assert.ok(boundsOf(fp).maxX <= 134 + 1e-6, i.label);
    }
    const withPillar = ['parallel', 'window', 'entrance', 'swap', 'recital', 'headwall', 'walkthrough', 'stands', 'recommended'].includes(variant);
    if (withPillar) {
      const pillar = view.items.find(i => i.type === 'pillar');
      assert.deepEqual(boundsOf(footprintOf(pillar)), { minX: 0, minY: 0, maxX: 12, maxY: 12 });
      assert.equal(pillar.size.height, view.spaces[0].height);
      const desk = view.items.find(i => i.type === 'desk');
      const bed = view.items.find(i => i.type === 'bed');
      const screens = view.items.filter(i => i.type === 'monitor');
      assert.equal(screens.length, 2);
      for (const screen of screens) {
        assert.equal(screen.size.width, 24);
        assert.equal(screen.size.height, 20);
        assert.equal(screen.support.hostId, desk.id);
        assert.equal(screen.rotation, desk.rotation);
      }
      assert.equal(bed.rotation, { parallel: 270, entrance: 90, swap: 90, recital: 90, headwall: 0, walkthrough: 90, stands: 90, recommended: 90, window: 180 }[variant]);
      const bedBox = boundsOf(footprintOf(bed));
      const deskBox = boundsOf(footprintOf(desk));
      if (variant === 'recommended') {
        assert.equal(layout.name, 'Bedroom · Recommended');
        assert.equal(layout.items.length, 40);
        assert.equal(desk.size.width, 60);
        assert.equal(piano.rotation, 270);
        assert.equal(piano.position.y, 48);
        assert.equal(view.items.find(i => i.type === 'window').size.width, 45);
        assert.deepEqual(chair.position, { x: 39, y: 69 });
        assert.equal(bedBox.minX - boundsOf(listening).maxX, 1);
        assert.equal(view.items.filter(i => i.type === 'speakerStand').length, 2);
      }
      if (variant === 'swap' || variant === 'recital') {
        const prior = initialState(bedroomLayout('entrance')).layout;
        for (const type of ['bed', 'nightstand', 'projector', 'tableLamp', 'window', 'pillar']) {
          assert.deepEqual(view.items.find(i => i.type === type), prior.items.find(i => i.type === type));
        }
        assert.equal(desk.rotation, 180);
        assert.equal(piano.rotation, variant === 'swap' ? 270 : 0);
        assert.equal(deskBox.minY - bedBox.maxY, 40);
        const window = view.items.find(i => i.type === 'window');
        const opening = { position: { x: 8, y: window.position.y }, width: 16, depth: window.size.width, rotation: 0 };
        for (const item of view.items.filter(i => definitionFor(i.type).mount === 'floor')) {
          assert.ok(!footprintsOverlap(footprintOf(item), opening), item.label);
        }
        for (const screen of screens) assert.ok(screen.position.y > 100);
      }
      if (variant === 'recital') {
        const previous = initialState(bedroomLayout('swap')).layout;
        for (const item of previous.items) {
          if (['piano', 'plant', 'lamp'].includes(item.type)) continue;
          assert.deepEqual(layout.items.find(i => i.id === item.id), item);
        }
        assert.ok(piano.properties.separateBench && separateSeat);
        const pianoBox = boundsOf(footprintOf(piano));
        assert.equal(pianoBox.minY - boundsOf(footprintOf(pillar)).maxY, 1);
        assert.equal(bedBox.minX - pianoBox.maxX, 2);
        assert.equal(boundsOf(bench).minY - pianoBox.maxY, 11);
        const clearance = benchClearance(view);
        assert.equal(clearance.bottom - clearance.top, 24);
        const repositioned = layoutReducer(initialState(layout), {
          type: 'updateItem', id: separateSeat.id, patch: { position: { y: 47 } },
        });
        const movedGap = benchClearance(repositioned.layout);
        assert.equal(movedGap.bottom - movedGap.top, 22);
        assert.deepEqual(repositioned.layout.items.find(i => i.type === 'piano'), piano);
      }
      if (variant === 'walkthrough' || variant === 'stands') {
        assert.equal(deskBox.minY - bedBox.maxY, 40);
        assert.equal(piano.properties.style, 'keyboard');
        assert.equal(piano.size.width, 51);
        assert.equal(chair.size.width, 26);
        assert.equal(view.items.filter(i => i.type === 'laptop' && i.support.hostId === desk.id).length, 2);
        const speakers = view.items.filter(i => i.type === 'studioMonitor');
        if (variant === 'stands') {
          const previous = initialState(bedroomLayout('walkthrough')).layout;
          for (const item of previous.items) {
            if (['desk', 'dresser', 'studioMonitor'].includes(item.type) || item.support?.hostId === desk.id) continue;
            assert.deepEqual(layout.items.find(i => i.id === item.id), item);
          }
          assert.deepEqual(desk.size, original.items.find(i => i.type === 'desk').size);
          const stands = view.items.filter(i => i.type === 'speakerStand').sort((a, b) => a.position.x - b.position.x);
          assert.equal(stands.length, 2);
          assert.ok(Math.abs(boundsOf(footprintOf(stands[0])).maxX - deskBox.minX) < 1e-6);
          assert.ok(Math.abs(boundsOf(footprintOf(stands[1])).minX - deskBox.maxX) < 1e-6);
          for (const stand of stands) {
            const speaker = speakers.find(i => i.support.hostId === stand.id);
            assert.ok(speaker);
            const forward = fromHostLocal({ x: 0, y: triangle.separation }, speaker);
            assert.ok(Math.hypot(forward.x - triangle.point.x, forward.y - triangle.point.y) < 1e-6);
          }
          const mix = boundsOf(listening);
          assert.ok(bedBox.minX - mix.maxX >= 1);
          assert.ok(mix.minY - boundsOf(footprintOf(piano)).maxY >= 1);
        } else {
          assert.equal(speakers.filter(i => i.support.hostId === desk.id).length, 2);
        }
        assert.ok(view.items.some(i => i.type === 'guitar'));
        assert.ok(!view.items.some(i => i.properties.folded));
        assert.ok(layout.items.some(i => i.properties.folded));
        assert.ok(studioChairPositions(desk, view).Piano);
        assert.equal(boundsOf(footprintOf(piano)).minY, 14);
      }
      if (variant === 'headwall') {
        const previous = initialState(bedroomLayout('recital')).layout;
        for (const item of previous.items) {
          if (['bed', 'nightstand', 'tableLamp', 'projector'].includes(item.type)) continue;
          assert.deepEqual(layout.items.find(i => i.id === item.id), item);
        }
        assert.equal(bedBox.minY, 0);
        assert.equal(bedBox.maxX, 129);
        assert.equal(deskBox.minY - bedBox.maxY, 19);
        assert.equal(deskBox.maxX + 1, bedBox.minX);
        const stand = boundsOf(footprintOf(view.items.find(i => i.type === 'nightstand')));
        assert.equal(stand.minX - boundsOf(footprintOf(piano)).maxX, 3);
        assert.equal(bedBox.minX - stand.maxX, 2);
      }
      if (variant === 'entrance') {
        assert.equal(bedBox.maxX, 129);
        assert.equal(desk.rotation, 270);
        assert.equal(boundsOf(bench).minY - bedBox.maxY, 29);
      }
      if (variant === 'parallel') assert.equal(bedBox.minY - deskBox.maxY, 40);
      for (const [mode, position] of Object.entries(studioChairPositions(desk, view))) {
        const moved = layoutReducer(initialState(layout), { type: 'updateItem', id: chair.id, patch: { position } });
        assert.equal(collidingItemIds(moved.layout).size, 0, mode);
        const movedChair = moved.layout.items.find(item => item.id === chair.id);
        if (bench) assert.ok(!footprintsOverlap(bench, footprintOf(movedChair)), mode);
        if (variant === 'walkthrough' || variant === 'stands') {
          const windowAccess = { position: { x: 9, y: 69 }, width: 18, depth: 36, rotation: 0 };
          for (const i of bedroomView(moved.layout).items.filter(i => !i.support && i.type !== 'chair' && definitionFor(i.type).mount === 'floor')) {
            assert.ok(!footprintsOverlap(footprintOf(i), windowAccess), i.label);
          }
          if (mode === 'Piano') assert.equal(movedChair.position.x, piano.position.x);
        }
        assert.equal(rightAisle(moved.layout).distance, ['entrance', 'swap', 'recital', 'headwall', 'walkthrough', 'stands', 'recommended'].includes(variant) ? 39 : 37);
        if (mode === 'Park') {
          // Sweep a circular footprint through the turn from the right-hand aisle.
          // Default 4 has a narrower section between the bench and bed.
          const route = {
            walkthrough: { start: 62, width: 33, y: x => Math.min(87.5, Math.max(74, 74 + (x - 79) * 0.55)) },
            headwall: { start: 55, width: 18, y: () => 84.5 },
            swap: { start: 55, width: 33, y: x => Math.min(87.5, Math.max(74, 74 + (x - 79) * 0.55)) },
            entrance: { start: 62, width: 28, y: x => Math.min(87.5, Math.max(68.5, 68.5 + (x - 74) * 0.7)) },
            parallel: { start: 48, width: 36, y: x => Math.min(64, Math.max(46, 55.5 + (x - 90) * 1.4)) },
            window: { start: 73, width: 36, y: () => 64 },
          }[variant === 'recital' ? 'swap' : ['stands', 'recommended'].includes(variant) ? 'walkthrough' : variant];
          const obstacles = bedroomView(moved.layout).items
            .filter(i => !i.support && definitionFor(i.type).mount === 'floor')
            .map(footprintOf);
          for (let x = route.start; x <= 149; x += 0.125) {
            const y = route.y(x);
            for (const obstacle of bench ? [...obstacles, bench] : obstacles) {
              const b = boundsOf(obstacle);
              const gap = Math.hypot(Math.max(b.minX - x, x - b.maxX, 0), Math.max(b.minY - y, y - b.maxY, 0));
              assert.ok(gap >= route.width / 2 + 0.2, JSON.stringify({ x, y, gap, b }));
            }
          }
        }
      }
    }
    const data = serializeLayout(layout);
    const restored = deserializeLayout(data);
    assert.deepEqual(restored.warnings, []);
    assert.deepEqual(initialState(restored.layout).layout, layout);
    if (exports[variant] && process.argv.includes('--export') && (process.argv.includes(variant) || process.argv.at(-1) === '--export') && withPillar) await writeFile(exports[variant], data + '\n');
    console.log(layout.name, layout.items.length, 'items, no clashes, checked supports, entry, bench, listening position and JSON round trip');
  }
} finally {
  await server.close();
}
