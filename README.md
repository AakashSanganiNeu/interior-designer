# Interior Designer

Lay out a whole home in the browser: draw the rooms, hang doors and windows in the walls
between them, furnish each room, and walk around the result in 3D. Everything runs
client-side — no account, no server, no build step beyond Vite.

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

## Using it

- **Bedroom · Recommended** opens every time you start or reload the app. The plan shows the 60″ desk between two
  speaker stands, the piano at the window and the bed along the entry wall. Choose **All
  rooms** to include the bathroom and closet in the view. Exports always include all rooms.
  Your edits are saved for each plan. Use **Open plan** to return to another layout or
  **Duplicate** to try changes in a separate copy.

- **Rooms** — pick a kind from **Add a room** in the palette (living room, bedroom, kitchen,
  bathroom, closet, hallway, office, or a generic room you can rename). The new room appears
  beside the selected one and gets a door in the wall they share. Drag a room by its floor to
  move it: it clicks onto its neighbours a wall's thickness away, so the two then *share* that
  wall rather than standing back to back. Drag the corner handle to resize, or type exact
  numbers in the inspector. A room takes its furniture with it when it moves, and deleting a
  room deletes what is inside it.
- **Doors and windows are ordinary items.** Drag one from the palette onto any wall in the
  plan — an outside wall or one shared between two rooms — and it cuts a real opening through
  it. Doors come as a hinged door, double doors, bifold, sliding, or a plain cased doorway with
  no leaf at all; the inspector sets the width, height, hand and swing direction. Nothing is
  baked into a room, so a doorway can be moved, restyled or deleted like any other object.
- **Furniture** — click a palette card to drop the item into the middle of the room, or drag
  the card onto the plan to place it under the pointer. Cards with a `▾` offer size presets
  (Twin/Queen/King beds, upright vs grand piano, 24″/27″/ultrawide monitors, and so on). The
  colour row at the top of the palette sets the colour used for new items.
- **Arranging** — drag to move, use the round handle above an item to rotate and the square one
  at its corner to resize. With **Snap** on, moves land on the chosen grid step and rotation
  snaps to 15°; items also snap flush to a nearby wall.
- **Standing things on other things** — drop a lamp, monitor, laptop, mug, plant, books or a TV
  onto a table, desk, dresser, nightstand, shelf, piano or the workstation under a bunk bed.
  The surface highlights as you drag over it, and from then on the small item rides along
  whenever you move or turn its host.
- **On the wall** — posters, framed art, mirrors, a wall clock, a guitar on a hook, a floating
  shelf (which can itself hold small things) and a wall-mounted TV or speaker hang on the inner
  face of the nearest wall at a height you set in the inspector.
- **Light and dark** — the ☀ / ☾ / A switch picks light, dark, or follow-the-system. Dark mode
  repaints the plan as well as the chrome, and turns the 3D view into a night scene lit mostly
  by the lamps you have placed.
- **Depth** turns on ambient occlusion and antialiasing in the 3D view — contact shadows in the
  corners and under furniture. Turn it off on a weaker machine; the view keeps its soft sun
  shadows either way.
- **Keyboard** — arrows nudge (⇧ for bigger steps), <kbd>R</kbd>/<kbd>⇧R</kbd> rotate,
  <kbd>⌘D</kbd> duplicates, <kbd>⌫</kbd> deletes (an item, or the selected room),
  <kbd>⌘Z</kbd>/<kbd>⇧⌘Z</kbd> undo and redo, <kbd>Esc</kbd> deselects, and
  <kbd>1</kbd>/<kbd>2</kbd>/<kbd>3</kbd> switch between plan, split and 3D views.
- **Clashes** flags furniture whose footprints overlap, and rooms that overlap each other.
  Items are only compared against others standing on the same thing, so a lamp on a dresser
  clashes with a vase on that dresser but not with the dresser itself.
- **Plan figures** — with nothing selected, the inspector totals the floor area across every
  room, how much is bathroom and closet, how much furniture covers, and how much floor is left
  to move around.
- **Plans** — the toolbar's plan menu lists everything you have saved. **+ New plan** starts an
  empty one, **Duplicate** copies the open one, **Delete plan** removes it. The open plan is
  written to `localStorage` as you work; **Export** downloads it as JSON and **Import** brings a
  file back as a *new* plan.

## How it is put together

Lengths are stored in inches everywhere; only the renderers convert to pixels or world units.

| Path | Role |
| --- | --- |
| `src/models/layout.ts` | `Layout`, `Space` and `RoomItem` types, limits, room defaults |
| `src/models/catalog.ts` | the item catalogue: sizes, colours, presets, surface/stackable/wall flags |
| `src/models/sample.ts` | the furnished apartment available from Sample |
| `src/state/layoutStore.ts` | reducer, undo/redo, and the invariants every room and item must satisfy |
| `src/state/plans.ts` | the saved-plan library in `localStorage`, and the legacy migrations |
| `src/state/settings.ts` | snap/grid/clash/theme preferences, persisted per browser |
| `src/styles/theme.ts` | the light and dark palettes for the plan and the 3D scene |
| `src/utils/geometry.ts` | rooms, wall bands, rotated footprints, snapping, overlap tests (SAT) |
| `src/utils/serialization.ts` | versioned JSON export/import |
| `src/components/PlanEditor2D.tsx` | the SVG plan: floors, walls, rulers, dragging, handles |
| `src/components/ItemGlyph.tsx` | per-item plan symbols (pillows, door swings, drum kits…) |
| `src/components/PlanViewer3D.tsx` | the three.js dollhouse view |
| `src/components/ItemPalette.tsx`, `ItemInspector.tsx`, `Toolbar.tsx` | the surrounding UI |

### Rooms are peers, and walls are shared

A `Space` is one room: an interior rectangle placed anywhere in the plan. No room owns another
— there is no parent, no attachment side, no offset along someone else's wall. Two rooms laid
`WALL_THICKNESS` apart share the wall between them, which is what dragging snaps to.

`wallBands` turns the rooms into the plan's actual walls. Each room contributes four bands, half
a wall's thickness outside its interior, and collinear overlapping bands are merged. Two rooms
sitting a wall's thickness apart therefore produce *one* wall, not two back-to-back ones, and a
row of rooms produces one continuous wall along their ends. `adjacentSpaces` reports which rooms
a given stretch separates, which is what tells the 3D view whether a stretch is an interior wall
(never hidden) or an outside one (hidden when the camera is on the far side) — so a long merged
wall can vanish at its outside end while its shared middle stays put.

Doors and windows are items with `mount: 'wall'` and `opening: true`. `snapToWall` finds the
nearest wall anywhere in the plan, centres the item on it and turns it to face the room the
pointer came from; the 3D shell then builds each wall as boxes *around* whatever openings sit on
it. A door in a wall shared by two rooms therefore cuts one hole that joins them both, and
because it is just an item it can be dragged to another wall entirely.

Positions are the **centre** of an item's footprint, and `rotation` is clockwise degrees about
that centre. The store normalises every change in one `settle()` pass: rooms first, then hosts,
then whatever is standing on them. Sizes are clamped, round items stay circular, wall fittings
snap back onto a wall, and floor items are kept inside whichever room they are over.

### Depth in the 3D view

Four things stacked: an image-based environment (`RoomEnvironment` through a PMREM pass) for
soft gradient shading, one shadow-casting sun whose orthographic frustum is fitted to the plan —
the default ±5 unit frustum shadows nothing at inch scale — filmic tone mapping, and a
`GTAOPass` for ambient occlusion, clipped to the plan so the open ground stays clean. Its radius
is set in inches (30, about two and a half feet); a hand's width only darkens the seams.
Furniture is built from rounded boxes, which gives that occlusion an edge to catch. Item meshes
are diffed, so dragging one chair rebuilds only that chair. three.js loads in its own chunk the
first time a 3D view is shown; if WebGL is unavailable the viewer says so and the plan keeps
working.

### File format

Exports are `{ version: 2, savedAt, layout }`. A v1 file — one room with closets and bathrooms
attached to its walls — is migrated on read: every attachment becomes a room of its own, pushed
out by a wall's thickness so it shares that wall, with its furniture carried along and its
baked-in doorway rebuilt as a door item.

### Adding a new kind of item

1. Add the name to `RoomItemType` in `src/models/layout.ts`.
2. Add an entry to `CATALOG` in `src/models/catalog.ts`: category, icon, default size and colour,
   optional presets and properties, plus `surface` (things can stand on it), `stackable` (it can
   stand on things), `mount: 'wall'` and `opening` (it cuts through the wall).
3. Optionally draw it: a `case` in `ItemGlyph.tsx` for the plan, and one in `buildFloorItem` or
   `buildHungItem` in `PlanViewer3D.tsx` for 3D. Both fall back to a plain box or cylinder, so a
   new item is usable before it is drawn.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server with fast refresh |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run build` | typecheck, then production build into `dist/` |
| `npm run preview` | serve the production build |
