# Room Planner

Plan a room to scale in the browser: type in your room's dimensions, drop in furniture,
drag it around a 2D plan, and look at the result in 3D. Everything runs client-side — no
account, no server, no build step beyond Vite.

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

## Using it

- **Plans** — the toolbar's plan menu lists everything you have saved, with its item count and
  when it was last touched. **+ New plan** starts an empty one, **Duplicate** copies the open
  one, **Delete plan** removes it. Switching always saves the plan you are leaving first, and
  the name field renames the open plan.
- **Room size** — feet and inches for width, depth and ceiling height. Shrinking the room
  re-seats anything that no longer fits.
- **Adding things** — click a palette card to drop the item in the middle of the room, or drag
  the card onto the plan to place it under the pointer. Cards with a `▾` offer size presets
  (Twin/Queen/King beds, upright vs grand piano, 24″/27″/ultrawide monitors, and so on). The
  colour row at the top of the palette sets the colour used for new items.
- **Arranging** — drag an item to move it, use the round handle above it to rotate, and the
  square handle at its corner to resize. With **Snap** on, moves land on the chosen grid step
  and rotation snaps to 15°; items also snap flush to a nearby wall.
- **Standing things on other things** — drop a lamp, monitor, laptop, mug, plant, books or a TV
  onto a table, desk, dresser, nightstand, shelf, piano or the workstation under a bunk bed.
  The surface highlights as you drag over it, and from then on the small item rides along
  whenever you move or turn its host. The inspector shows what it is standing on and can put
  it back on the floor.
- **On the wall** — posters, framed art, mirrors, a wall clock, a guitar on a hook, a floating
  shelf (which can itself hold small things) and a wall-mounted TV or speaker hang on the inner
  face of the nearest wall at a height you set in the inspector.
- **Doors and windows** stay glued to a wall and cut a real opening through it. Doors come as
  hinged, bifold (folds in half), sliding or double.
- **Attached rooms & spaces** — add another room, a kitchen, a bathroom, a walk-in closet, a
  hallway or an alcove and it attaches *outside* the chosen wall, with its own floor, walls,
  ceiling height and a doorway through the shared wall. Drag its floor to slide it along the
  wall; the inspector sets the name, kind, wall, size, position, ceiling, opening width and
  door style. An attached room may be wider than the wall it hangs off and overhang the
  corner — 2 ft of shared wall is kept for the doorway — so L-shaped plans work. Furniture
  dropped inside one stays inside it.
- **Light and dark** — the ☀ / ☾ / A switch in the toolbar picks light, dark, or follow-the-
  system. Dark mode repaints the plan sheet as well as the chrome, and turns the 3D view into
  a night scene lit mostly by the lamps you have placed. The choice is remembered per browser
  along with the snap, grid, clash and depth toggles.
- **Keyboard** — arrows nudge (⇧ for bigger steps), <kbd>R</kbd>/<kbd>⇧R</kbd> rotate,
  <kbd>⌘D</kbd> duplicates, <kbd>⌫</kbd> deletes (an item or the selected extension),
  <kbd>⌘Z</kbd>/<kbd>⇧⌘Z</kbd> undo and redo, <kbd>Esc</kbd> deselects, and
  <kbd>1</kbd>/<kbd>2</kbd>/<kbd>3</kbd> switch between plan, split and 3D views.
- **Depth** turns on ambient occlusion and antialiasing in the 3D view — contact shadows in
  the corners and under furniture. Turn it off on a weaker machine; the view keeps its soft
  sun shadows either way.
- **Clashes** highlights furniture whose footprints overlap. Items are only compared against
  others standing on the same thing, so a lamp on a dresser clashes with a vase on that dresser
  but not with the dresser itself. Rugs and wall fittings are ignored.
- **Room figures** — with nothing selected, the inspector totals the floor area including every
  attached space, how much of it is closet, bathroom and attached-room space, how much
  furniture covers, and how much floor is left to move around.
- **Saving** — the open plan is written to `localStorage` as you work. **Export** downloads it
  as JSON; **Import** brings a file back as a *new* plan, repairing out-of-range values and
  skipping anything it does not recognise.

## How it is put together

Lengths are stored in inches everywhere; only the renderers convert to pixels or world units.

| Path | Role |
| --- | --- |
| `src/models/room.ts` | `Room`, `RoomItem`, `RoomExtension` types, limits, helpers |
| `src/models/catalog.ts` | the item catalogue: sizes, colours, presets, surface/stackable/wall flags |
| `src/models/sample.ts` | the furnished bedroom, closet and bathroom shown on first run |
| `src/state/roomStore.ts` | reducer, undo/redo, and the invariants every item must satisfy |
| `src/state/plans.ts` | the saved-plan library in `localStorage`, and the legacy migration |
| `src/state/settings.ts` | snap/grid/clash/theme preferences, persisted per browser |
| `src/styles/theme.ts` | the light and dark palettes for the plan sheet and the 3D scene |
| `src/utils/geometry.ts` | regions, rotated footprints, wall snapping, overlap tests (SAT) |
| `src/utils/serialization.ts` | versioned JSON export/import |
| `src/components/RoomEditor2D.tsx` | the SVG plan: shell, rulers, grid, dragging, handles |
| `src/components/ItemGlyph.tsx` | per-item plan symbols (pillows, door swings, drum kits…) |
| `src/components/RoomViewer3D.tsx` | the three.js dollhouse view |
| `src/components/ItemPalette.tsx`, `ItemInspector.tsx`, `Toolbar.tsx` | the surrounding UI |

Positions are the **centre** of an item's footprint, and `rotation` is clockwise degrees about
that centre, which keeps rotation and clamping simple. The store normalises every change in one
`settle()` pass: extension geometry first, then hosts, then whatever is standing on them. Sizes
are clamped, round items stay circular, wall fittings snap back onto a wall, and floor items are
kept inside whichever **region** they are over.

A region is one rectangle of floor — the room itself or one of its attached spaces — and carries
its own ceiling height. Regions are what clamping, wall snapping, plan drawing and the 3D shell
all work from, so an attached room behaves like a room rather than a special case. An attached
space that overhangs the room's corner only shares part of its wall, so `sharedRange` decides
where the doorway can go and the 3D shell builds the overhanging stretch as a plain wall. A stacked item stores its offset in its **host's** local
frame plus a rotation offset, so moving or turning the host carries it along; `surfaceHeightFor`
decides the height it sits at, which is how a monitor lands on a bunk bed's desk rather than on
its mattress.

The 3D view builds each wall as boxes *around* its openings rather than cutting geometry, so
doors, windows and the doorways into attached rooms are real holes. Walls standing between the
camera and a space are hidden while you orbit, and item meshes are diffed so dragging one chair
rebuilds only that chair. three.js loads in its own chunk the first time a 3D view is shown; if
WebGL is unavailable the viewer says so and the plan keeps working.

Depth comes from four things stacked up: an image-based environment (`RoomEnvironment` through a
PMREM pass) for soft gradient shading, one shadow-casting sun whose orthographic frustum is fitted
to the plan — the default ±5 unit frustum shadows nothing at inch scale — filmic tone mapping, and
a `GTAOPass` for ambient occlusion, clipped to the plan so the open ground stays clean. Its radius
is set in inches (30, about two and a half feet); a hand's width only darkens the seams. Furniture
is built from rounded boxes, which gives that occlusion an edge to catch. Colours for both the plan
and the scene come from `src/styles/theme.ts`, because SVG presentation attributes cannot read CSS
variables and three.js needs plain values.

### Adding a new kind of item

1. Add the name to `RoomItemType` in `src/models/room.ts`.
2. Add an entry to `CATALOG` in `src/models/catalog.ts`: category, icon, default size and colour,
   optional presets and properties, plus `surface` (things can stand on it), `stackable` (it can
   stand on things), `mount: 'wall'` and `opening` (it cuts through the wall).
3. Optionally draw it: a `case` in `ItemGlyph.tsx` for the plan, and one in `buildFloorItem` or
   `buildHungItem` in `RoomViewer3D.tsx` for 3D. Both fall back to a plain box or cylinder, so a
   new item is usable before it is drawn.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server with fast refresh |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run build` | typecheck, then production build into `dist/` |
| `npm run preview` | serve the production build |
