import { useEffect, useState } from 'react';
import { COLOR_SWATCHES, definitionFor } from '../models/catalog';
import { ITEM_LIMITS, SPACE_KINDS, SPACE_LIMITS } from '../models/layout';
import type { Layout, RoomItem, Space, SpaceKind } from '../models/layout';
import type { ItemPatch, SpacePatch } from '../state/layoutStore';
import { areaSqFt, formatInches } from '../utils/geometry';

type Props = {
  item: RoomItem | null;
  onClose: () => void;
  layout: Layout;
  onUpdate: (id: string, patch: ItemPatch, merge?: boolean) => void;
  onCheckpoint: () => void;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
  /** Takes a stacked item off its host and puts it back on the floor. */
  onPlaceOnFloor: (id: string) => void;
};

export function ItemInspector({
  item,
  layout,
  onUpdate,
  onCheckpoint,
  onDelete,
  onDuplicate,
  onPlaceOnFloor,
  onClose,
}: Props) {
  if (!item) {
    return (
      <section className="panel inspector" aria-label="Item inspector">
        <header className="panel__header">
          <h2>{layout.name || 'Plan'}</h2>
        </header>
        <PlanStats layout={layout} />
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
          <li>Drag a room by its floor; it clicks onto the rooms beside it</li>
        </ul>
      </section>
    );
  }

  const def = definitionFor(item.type);
  const isWallItem = def.mount === 'wall';
  const host = item.support
    ? layout.items.find((candidate) => candidate.id === item.support?.hostId)
    : null;

  return (
    <section className="panel inspector" aria-label="Item inspector">
      <header className="panel__header">
        <h2>{def.label}</h2>
        <span className="inspector__badge">{def.category}</span>
        <button type="button" aria-label="Close item inspector" onClick={onClose}>×</button>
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
          min={-SPACE_LIMITS.maxOffset}
          max={SPACE_LIMITS.maxOffset}
          onCommit={(x) => onUpdate(item.id, { position: { x } })}
        />
        <NumberField
          label="Centre Y"
          value={item.position.y}
          min={-SPACE_LIMITS.maxOffset}
          max={SPACE_LIMITS.maxOffset}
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
          Wall fittings stay glued to the nearest wall, including a wall shared by two rooms. Drag it towards
        another wall to move it there.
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
/** Floor area by room, what the furniture takes up, and what is left. */
function PlanStats({ layout }: { layout: Layout }) {
  let total = 0;
  let storage = 0;
  let bathroom = 0;
  for (const space of layout.spaces) {
    const area = space.width * space.depth;
    total += area;
    if (space.kind === 'closet') storage += area;
    else if (space.kind === 'bathroom') bathroom += area;
  }

  let furniture = 0;
  for (const item of layout.items) {
    const def = definitionFor(item.type);
    if (def.mount === 'wall' || item.support || item.type === 'rug') continue;
    furniture += item.size.width * item.size.depth;
  }

  const free = Math.max(0, total - furniture);
  const percent = (value: number) => (total > 0 ? Math.round((value / total) * 100) : 0);
  const doors = layout.items.filter((item) => item.type === 'door').length;

  return (
    <dl className="stats">
      <div>
        <dt>Total floor</dt>
        <dd>
          {areaSqFt(total)} sq ft
          <em>
            {layout.spaces.length} room{layout.spaces.length === 1 ? '' : 's'} · {doors} door
            {doors === 1 ? '' : 's'}
          </em>
        </dd>
      </div>
      <div>
        <dt>Bathrooms</dt>
        <dd>
          {areaSqFt(bathroom)} sq ft<em>{percent(bathroom)}% of the plan</em>
        </dd>
      </div>
      <div>
        <dt>Closets</dt>
        <dd>
          {areaSqFt(storage)} sq ft<em>{percent(storage)}% of the plan</em>
        </dd>
      </div>
      <div>
        <dt>Furniture</dt>
        <dd>
          {areaSqFt(furniture)} sq ft<em>{percent(furniture)}% of the plan</em>
        </dd>
      </div>
      <div>
        <dt>Free floor</dt>
        <dd>
          {areaSqFt(free)} sq ft<em>{percent(free)}% left to move around</em>
        </dd>
      </div>
    </dl>
  );
}

const KIND_LABELS: Record<SpaceKind, string> = {
  living: 'Living room',
  bedroom: 'Bedroom',
  kitchen: 'Kitchen',
  bathroom: 'Bathroom',
  closet: 'Closet',
  hallway: 'Hallway',
  office: 'Office',
  other: 'Other room',
};

export function SpaceInspector({
  onClose,
  space,
  layout,
  onUpdate,
  onDelete,
  onDuplicate,
}: {
  onClose: () => void;
  space: Space;
  layout: Layout;
  onUpdate: (id: string, patch: SpacePatch) => void;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
}) {
  const inside = layout.items.filter(
    (item) =>
      !item.support &&
      item.position.x >= space.x &&
      item.position.x <= space.x + space.width &&
      item.position.y >= space.y &&
      item.position.y <= space.y + space.depth,
  ).length;

  return (
    <section className="panel inspector" aria-label="Room inspector">
      <header className="panel__header">
        <h2>{space.name}</h2>
        <span className="inspector__badge">Room</span>
        <button type="button" aria-label="Close room inspector" onClick={onClose}>×</button>
      </header>

      <label className="field">
        <span>Name</span>
        <input
          type="text"
          value={space.name}
          onChange={(event) => onUpdate(space.id, { name: event.target.value })}
        />
      </label>

      <label className="field">
        <span>Used as</span>
        <select
          value={space.kind}
          onChange={(event) => onUpdate(space.id, { kind: event.target.value as SpaceKind })}
        >
          {SPACE_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {KIND_LABELS[kind]}
            </option>
          ))}
        </select>
      </label>

      <div className="field field--row">
        <NumberField
          label="Width"
          value={space.width}
          min={SPACE_LIMITS.minSide}
          max={SPACE_LIMITS.maxSide}
          onCommit={(width) => onUpdate(space.id, { width })}
        />
        <NumberField
          label="Depth"
          value={space.depth}
          min={SPACE_LIMITS.minSide}
          max={SPACE_LIMITS.maxSide}
          onCommit={(depth) => onUpdate(space.id, { depth })}
        />
        <NumberField
          label="Ceiling"
          value={space.height}
          min={SPACE_LIMITS.minHeight}
          max={SPACE_LIMITS.maxHeight}
          onCommit={(height) => onUpdate(space.id, { height })}
        />
      </div>

      <div className="field field--row">
        <NumberField
          label="Left edge"
          value={space.x}
          min={-SPACE_LIMITS.maxOffset}
          max={SPACE_LIMITS.maxOffset}
          onCommit={(x) => onUpdate(space.id, { x })}
        />
        <NumberField
          label="Top edge"
          value={space.y}
          min={-SPACE_LIMITS.maxOffset}
          max={SPACE_LIMITS.maxOffset}
          onCommit={(y) => onUpdate(space.id, { y })}
        />
      </div>

      <p className="inspector__note">
        Drag the floor to move the room; it clicks onto its neighbours a wall's thickness away so the two share
        that wall. Drop a door from the palette onto any wall to join two rooms up.
      </p>

      <div className="inspector__footprint">
        {formatInches(space.width)} × {formatInches(space.depth)} · {areaSqFt(space.width * space.depth)} sq ft ·
        ceiling {formatInches(space.height)} · {inside} item{inside === 1 ? '' : 's'} inside
      </div>

      <div className="inspector__actions">
        <button type="button" onClick={() => onDuplicate(space.id)}>
          Duplicate
        </button>
        <button
          type="button"
          className="danger"
          disabled={layout.spaces.length <= 1}
          title={layout.spaces.length <= 1 ? 'A plan needs at least one room' : 'Delete this room and what is in it'}
          onClick={() => onDelete(space.id)}
        >
          Delete room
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
