import { useEffect, useState } from 'react';
import { COLOR_SWATCHES, definitionFor } from '../models/catalog';
import { EXTENSION_LIMITS, ITEM_LIMITS, ROOM_LIMITS } from '../models/room';
import type { Room, RoomExtension, RoomItem } from '../models/room';
import type { ItemPatch } from '../state/roomStore';
import { formatInches, sharedRange } from '../utils/geometry';

type Props = {
  item: RoomItem | null;
  room: Room;
  onUpdate: (id: string, patch: ItemPatch, merge?: boolean) => void;
  onCheckpoint: () => void;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
  /** Takes a stacked item off its host and puts it back on the floor. */
  onPlaceOnFloor: (id: string) => void;
};

export function ItemInspector({
  item,
  room,
  onUpdate,
  onCheckpoint,
  onDelete,
  onDuplicate,
  onPlaceOnFloor,
}: Props) {
  if (!item) {
    return (
      <section className="panel inspector" aria-label="Item inspector">
        <header className="panel__header">
          <h2>Room</h2>
        </header>
        <RoomStats room={room} />
        <p className="inspector__empty">Select something in the plan to edit its size, angle and colour.</p>
        <ul className="inspector__tips">
          <li>Arrow keys nudge, ⇧ + arrows nudge further</li>
          <li>
            <kbd>R</kbd> rotates 15°, <kbd>⇧R</kbd> the other way
          </li>
          <li>
            <kbd>⌘D</kbd> duplicates, <kbd>⌫</kbd> deletes
          </li>
          <li>Drop a lamp, plant or TV on a table to stand it on top</li>
        </ul>
      </section>
    );
  }

  const def = definitionFor(item.type);
  const isWallItem = def.mount === 'wall';
  const host = item.support ? room.items.find((candidate) => candidate.id === item.support?.hostId) : null;

  return (
    <section className="panel inspector" aria-label="Item inspector">
      <header className="panel__header">
        <h2>{def.label}</h2>
        <span className="inspector__badge">{def.category}</span>
      </header>

      <label className="field">
        <span>Name</span>
        <input
          type="text"
          value={item.label}
          onChange={(event) => onUpdate(item.id, { label: event.target.value })}
        />
      </label>

      {host && (
        <div className="inspector__support">
          <span>
            Standing on <strong>{host.label}</strong>, {formatInches(host.size.height)} up
          </span>
          <button type="button" onClick={() => onPlaceOnFloor(item.id)}>
            Move to floor
          </button>
        </div>
      )}
      {!host && def.stackable && (
        <p className="inspector__note">Drag this onto a table, desk, dresser or shelf to stand it on top.</p>
      )}

      {def.variants && (
        <div className="field">
          <span>Presets</span>
          <div className="chiprow">
            {def.variants.map((variant) => {
              const active =
                variant.size.width === item.size.width &&
                variant.size.depth === item.size.depth &&
                variant.size.height === item.size.height;
              return (
                <button
                  key={variant.label}
                  type="button"
                  className={`chip${active ? ' chip--active' : ''}`}
                  onClick={() => onUpdate(item.id, { size: variant.size })}
                >
                  {variant.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="field field--row">
        <NumberField
          label={def.lockAspect ? 'Diameter' : 'Width'}
          value={item.size.width}
          min={ITEM_LIMITS.minSide}
          max={ITEM_LIMITS.maxSide}
          onCommit={(width) =>
            onUpdate(item.id, { size: def.lockAspect ? { width, depth: width } : { width } })
          }
        />
        <NumberField
          label="Depth"
          value={item.size.depth}
          min={ITEM_LIMITS.minSide}
          max={ITEM_LIMITS.maxSide}
          disabled={def.lockAspect}
          onCommit={(depth) => onUpdate(item.id, { size: { depth } })}
        />
        <NumberField
          label="Height"
          value={item.size.height}
          min={ITEM_LIMITS.minHeight}
          max={ITEM_LIMITS.maxHeight}
          onCommit={(height) => onUpdate(item.id, { size: { height } })}
        />
      </div>

      <div className="field">
        <span>
          Rotation <em>{Math.round(item.rotation)}°</em>
        </span>
        <input
          type="range"
          min={0}
          max={359}
          step={1}
          value={Math.round(item.rotation)}
          onPointerDown={onCheckpoint}
          onChange={(event) => onUpdate(item.id, { rotation: Number(event.target.value) }, true)}
        />
        <div className="chiprow">
          {[0, 90, 180, 270].map((angle) => (
            <button
              key={angle}
              type="button"
              className={`chip${Math.round(item.rotation) === angle ? ' chip--active' : ''}`}
              onClick={() => onUpdate(item.id, { rotation: angle })}
            >
              {angle}°
            </button>
          ))}
        </div>
      </div>

      <div className="field field--row">
        <NumberField
          label="Centre X"
          value={item.position.x}
          min={0}
          max={room.widthInches}
          onCommit={(x) => onUpdate(item.id, { position: { x } })}
        />
        <NumberField
          label="Centre Y"
          value={item.position.y}
          min={0}
          max={room.depthInches}
          onCommit={(y) => onUpdate(item.id, { position: { y } })}
        />
      </div>

      <div className="field">
        <span>Colour</span>
        <div className="swatches">
          {[def.defaultColor, ...COLOR_SWATCHES.filter((c) => c !== def.defaultColor)].map((color) => (
            <button
              key={color}
              type="button"
              className={`swatch${item.color.toLowerCase() === color.toLowerCase() ? ' swatch--active' : ''}`}
              style={{ background: color }}
              onClick={() => onUpdate(item.id, { color })}
              aria-label={`Colour ${color}`}
            />
          ))}
          <input
            className="swatch swatch--picker"
            type="color"
            value={item.color.slice(0, 7)}
            onChange={(event) => onUpdate(item.id, { color: event.target.value }, true)}
            onPointerDown={onCheckpoint}
            aria-label="Custom colour"
          />
        </div>
      </div>

      <ItemProperties item={item} onUpdate={onUpdate} />

      {isWallItem && (
        <p className="inspector__note">
          Wall fittings stay glued to the nearest wall — drag towards another wall to move it there.
        </p>
      )}

      <div className="inspector__footprint">
        Footprint {formatInches(item.size.width)} × {formatInches(item.size.depth)} · height{' '}
        {formatInches(item.size.height)}
      </div>

      <div className="inspector__actions">
        <button type="button" onClick={() => onDuplicate(item.id)}>
          Duplicate
        </button>
        <button type="button" className="danger" onClick={() => onDelete(item.id)}>
          Delete
        </button>
      </div>
    </section>
  );
}

/** Floor area, how much of it closets and bathrooms take, and what is left. */
function RoomStats({ room }: { room: Room }) {
  const sqft = (squareInches: number) => Math.round((squareInches / 144) * 10) / 10;
  const main = room.widthInches * room.depthInches;

  let closet = 0;
  let bathroom = 0;
  let attached = 0;
  let extra = 0;
  for (const extension of room.extensions) {
    const area = extension.width * extension.depth;
    extra += area;
    if (extension.kind === 'closet') closet += area;
    else if (extension.kind === 'bathroom') bathroom += area;
    else attached += area;
  }

  let furniture = 0;
  for (const item of room.items) {
    const def = definitionFor(item.type);
    if (def.mount === 'wall' || item.support || item.type === 'rug') continue;
    const area = item.size.width * item.size.depth;
    if (item.type === 'closet' || item.type === 'wardrobe') closet += area;
    else furniture += area;
  }

  const total = main + extra;
  const free = Math.max(0, total - furniture - closet - bathroom);
  const percent = (value: number) => (total > 0 ? Math.round((value / total) * 100) : 0);
  const attachedCount = room.extensions.filter(
    (extension) => extension.kind !== 'closet' && extension.kind !== 'bathroom',
  ).length;

  return (
    <dl className="stats">
      <div>
        <dt>Total floor</dt>
        <dd>
          {sqft(total)} sq ft
          <em>
            room {formatInches(room.widthInches)} × {formatInches(room.depthInches)}
          </em>
        </dd>
      </div>
      <div>
        <dt>Closet space</dt>
        <dd>
          {sqft(closet)} sq ft<em>{percent(closet)}% of the plan</em>
        </dd>
      </div>
      <div>
        <dt>Bathroom</dt>
        <dd>
          {sqft(bathroom)} sq ft<em>{percent(bathroom)}% of the plan</em>
        </dd>
      </div>
      <div>
        <dt>Attached rooms</dt>
        <dd>
          {sqft(attached)} sq ft
          <em>
            {attachedCount} space{attachedCount === 1 ? '' : 's'} · {percent(attached)}% of the plan
          </em>
        </dd>
      </div>
      <div>
        <dt>Furniture</dt>
        <dd>
          {sqft(furniture)} sq ft<em>{percent(furniture)}% of the plan</em>
        </dd>
      </div>
      <div>
        <dt>Free floor</dt>
        <dd>
          {sqft(free)} sq ft<em>{percent(free)}% left to move around</em>
        </dd>
      </div>
    </dl>
  );
}

/** Editor for a selected extension: where it is, how big, and how it opens. */
export function ExtensionInspector({
  extension,
  room,
  onUpdate,
  onDelete,
}: {
  extension: RoomExtension;
  room: Room;
  onUpdate: (id: string, patch: Partial<Omit<RoomExtension, 'id'>>) => void;
  onDelete: (id: string) => void;
}) {
  const span = extension.wall === 'top' || extension.wall === 'bottom' ? room.widthInches : room.depthInches;
  const area = Math.round(((extension.width * extension.depth) / 144) * 10) / 10;
  const overlap = sharedRange(room, extension);
  const shared = Math.max(0, overlap.end - overlap.start);

  return (
    <section className="panel inspector" aria-label="Extension inspector">
      <header className="panel__header">
        <h2>{extension.name}</h2>
        <span className="inspector__badge">Attached space</span>
      </header>

      <label className="field">
        <span>Name</span>
        <input
          type="text"
          value={extension.name}
          onChange={(event) => onUpdate(extension.id, { name: event.target.value })}
        />
      </label>

      <label className="field">
        <span>Kind</span>
        <select
          value={extension.kind}
          onChange={(event) => onUpdate(extension.id, { kind: event.target.value as RoomExtension['kind'] })}
        >
          <option value="room">Room</option>
          <option value="kitchen">Kitchen</option>
          <option value="bathroom">Bathroom</option>
          <option value="closet">Closet</option>
          <option value="hallway">Hallway</option>
          <option value="alcove">Alcove</option>
        </select>
      </label>

      <label className="field">
        <span>Attached to</span>
        <select
          value={extension.wall}
          onChange={(event) => onUpdate(extension.id, { wall: event.target.value as RoomExtension['wall'] })}
        >
          <option value="top">Top wall</option>
          <option value="right">Right wall</option>
          <option value="bottom">Bottom wall</option>
          <option value="left">Left wall</option>
        </select>
      </label>

      <div className="field field--row">
        <NumberField
          label="Width"
          value={extension.width}
          min={EXTENSION_LIMITS.minWidth}
          max={EXTENSION_LIMITS.maxWidth}
          onCommit={(width) => onUpdate(extension.id, { width })}
        />
        <NumberField
          label="Depth"
          value={extension.depth}
          min={EXTENSION_LIMITS.minDepth}
          max={EXTENSION_LIMITS.maxDepth}
          onCommit={(depth) => onUpdate(extension.id, { depth })}
        />
        <NumberField
          label="Along wall"
          value={extension.along}
          min={Math.min(0, EXTENSION_LIMITS.minShared - extension.width)}
          max={Math.max(0, span - Math.min(EXTENSION_LIMITS.minShared, extension.width))}
          onCommit={(along) => onUpdate(extension.id, { along })}
        />
      </div>

      <label className="field">
        <span>Opening</span>
        <select
          value={extension.doorStyle}
          onChange={(event) =>
            onUpdate(extension.id, { doorStyle: event.target.value as RoomExtension['doorStyle'] })
          }
        >
          <option value="open">Open, no door</option>
          <option value="hinged">Hinged door</option>
          <option value="bifold">Bifold doors (fold in half)</option>
          <option value="sliding">Sliding doors</option>
        </select>
      </label>

      <div className="field field--row">
        <NumberField
          label="Opening width"
          value={extension.openingWidth}
          min={0}
          max={Math.max(0, shared)}
          onCommit={(openingWidth) => onUpdate(extension.id, { openingWidth })}
        />
      </div>

      <div className="field field--row">
        <NumberField
          label="Ceiling"
          value={extension.heightInches ?? room.heightInches}
          min={ROOM_LIMITS.minHeight}
          max={ROOM_LIMITS.maxHeight}
          disabled={extension.heightInches === null}
          onCommit={(heightInches) => onUpdate(extension.id, { heightInches })}
        />
        <label className="toggle inspector__toggle">
          <input
            type="checkbox"
            checked={extension.heightInches === null}
            onChange={(event) =>
              onUpdate(extension.id, { heightInches: event.target.checked ? null : room.heightInches })
            }
          />
          Same as room
        </label>
      </div>

      <p className="inspector__note">
        Drag its floor in the plan to slide it along the wall, and drop furniture straight into it. It may be
        wider than the wall it hangs off — {formatInches(shared)} of wall is shared right now, which is where
        the doorway sits.
      </p>

      <div className="inspector__footprint">
        {formatInches(extension.width)} × {formatInches(extension.depth)} · {area} sq ft · ceiling{' '}
        {formatInches(extension.heightInches ?? room.heightInches)}
      </div>

      <div className="inspector__actions">
        <button type="button" className="danger" onClick={() => onDelete(extension.id)}>
          Remove extension
        </button>
      </div>
    </section>
  );
}

function ItemProperties({
  item,
  onUpdate,
}: {
  item: RoomItem;
  onUpdate: (id: string, patch: ItemPatch, merge?: boolean) => void;
}) {
  switch (item.type) {
    case 'door': {
      const style = String(item.properties.style ?? 'hinged');
      return (
        <>
          <label className="field">
            <span>Door type</span>
            <select
              value={style}
              onChange={(event) => onUpdate(item.id, { properties: { style: event.target.value } })}
            >
              <option value="hinged">Hinged</option>
              <option value="bifold">Bifold (folds in half)</option>
              <option value="sliding">Sliding</option>
              <option value="double">Double / french</option>
            </select>
          </label>
          {(style === 'hinged' || style === 'double') && (
            <label className="field">
              <span>Swing</span>
              <select
                value={String(item.properties.swing ?? 'in-left')}
                onChange={(event) => onUpdate(item.id, { properties: { swing: event.target.value } })}
              >
                <option value="in-left">Inwards, hinge left</option>
                <option value="in-right">Inwards, hinge right</option>
                <option value="out-left">Outwards, hinge left</option>
                <option value="out-right">Outwards, hinge right</option>
              </select>
            </label>
          )}
        </>
      );
    }

    case 'closet':
      return (
        <>
          <label className="field">
            <span>Doors</span>
            <select
              value={String(item.properties.doorStyle ?? 'bifold')}
              onChange={(event) => onUpdate(item.id, { properties: { doorStyle: event.target.value } })}
            >
              <option value="bifold">Bifold</option>
              <option value="sliding">Sliding</option>
              <option value="hinged">Hinged</option>
              <option value="open">Open (no doors)</option>
            </select>
          </label>
          <div className="field field--row">
            <NumberField
              label="Rod height"
              value={Number(item.properties.rodHeight ?? 66)}
              min={24}
              max={Math.max(24, item.size.height - 6)}
              onCommit={(rodHeight) => onUpdate(item.id, { properties: { rodHeight } })}
            />
            <label className="toggle inspector__toggle">
              <input
                type="checkbox"
                checked={Boolean(item.properties.shelf)}
                onChange={(event) => onUpdate(item.id, { properties: { shelf: event.target.checked } })}
              />
              Top shelf
            </label>
          </div>
        </>
      );

    case 'poster':
    case 'framedArt':
    case 'mirror':
    case 'wallClock':
    case 'guitar':
    case 'floatingShelf':
    case 'wallTv':
    case 'wallSpeaker':
      return (
        <div className="field field--row">
          <NumberField
            label="Height on wall"
            value={Number(item.properties.mountHeight ?? 54)}
            min={2}
            max={120}
            onCommit={(mountHeight) => onUpdate(item.id, { properties: { mountHeight } })}
          />
        </div>
      );

    case 'bunkBed':
      return (
        <>
          <label className="field">
            <span>Below the top bunk</span>
            <select
              value={String(item.properties.lower ?? 'desk')}
              onChange={(event) => onUpdate(item.id, { properties: { lower: event.target.value } })}
            >
              <option value="desk">Workstation</option>
              <option value="bed">Lower bunk</option>
              <option value="open">Open space</option>
            </select>
          </label>
          <label className="field">
            <span>Ladder</span>
            <select
              value={String(item.properties.ladder ?? 'right')}
              onChange={(event) => onUpdate(item.id, { properties: { ladder: event.target.value } })}
            >
              <option value="right">Right side</option>
              <option value="left">Left side</option>
            </select>
          </label>
        </>
      );

    case 'piano':
      return (
        <label className="field">
          <span>Type</span>
          <select
            value={String(item.properties.style ?? 'upright')}
            onChange={(event) => onUpdate(item.id, { properties: { style: event.target.value } })}
          >
            <option value="upright">Upright</option>
            <option value="keyboard">Keyboard</option>
            <option value="grand">Baby grand</option>
          </select>
        </label>
      );

    case 'window':
      return (
        <div className="field field--row">
          <NumberField
            label="Sill height"
            value={Number(item.properties.sillHeight ?? 32)}
            min={0}
            max={90}
            onCommit={(sillHeight) => onUpdate(item.id, { properties: { sillHeight } })}
          />
        </div>
      );

    case 'bookshelf':
      return (
        <div className="field field--row">
          <NumberField
            label="Shelves"
            value={Number(item.properties.shelves ?? 5)}
            min={1}
            max={10}
            onCommit={(shelves) => onUpdate(item.id, { properties: { shelves: Math.round(shelves) } })}
          />
        </div>
      );

    case 'dresser':
    case 'nightstand':
      return (
        <div className="field field--row">
          <NumberField
            label="Drawers"
            value={Number(item.properties.drawers ?? 1)}
            min={1}
            max={6}
            onCommit={(drawers) => onUpdate(item.id, { properties: { drawers: Math.round(drawers) } })}
          />
        </div>
      );

    default:
      return null;
  }
}

function NumberField({
  label,
  value,
  min,
  max,
  disabled = false,
  onCommit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  disabled?: boolean;
  onCommit: (value: number) => void;
}) {
  const rounded = Math.round(value * 10) / 10;
  const [text, setText] = useState(String(rounded));

  // Keep in step with edits made elsewhere (dragging, undo) without fighting typing.
  useEffect(() => {
    if (Number(text) !== rounded) setText(String(rounded));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rounded]);

  return (
    <label className="numberfield">
      <span>{label}</span>
      <span className="numberfield__input">
        <input
          type="number"
          inputMode="decimal"
          value={text}
          min={min}
          max={max}
          step={1}
          disabled={disabled}
          onChange={(event) => {
            setText(event.target.value);
            const parsed = Number(event.target.value);
            if (event.target.value !== '' && Number.isFinite(parsed)) onCommit(parsed);
          }}
        />
        <em>in</em>
      </span>
    </label>
  );
}
