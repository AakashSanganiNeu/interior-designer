import { useMemo, useState } from 'react';
import { CATALOG, CATEGORY_ORDER, COLOR_SWATCHES } from '../models/catalog';
import type { ItemDefinition, ItemVariant } from '../models/catalog';
import type { RoomItemType, SpaceKind } from '../models/layout';
import { DRAG_MIME } from '../state/settings';
import { formatInches } from '../utils/geometry';

type Props = {
  /** Adds an item at the centre of the room. Dragging a card places it under the pointer instead. */
  onAdd: (type: RoomItemType, variant?: ItemVariant) => void;
  /** Adds another room to the plan, beside the selected one. */
  onAddSpace: (kind: SpaceKind) => void;
  paintColor: string | null;
  onPaintColorChange: (color: string | null) => void;
};

const ROOM_KINDS: { kind: SpaceKind; label: string; icon: string; hint: string; size: string }[] = [
  { kind: 'living', label: 'Living room', icon: '🛋️', hint: 'A living room', size: "14' × 13'" },
  { kind: 'bedroom', label: 'Bedroom', icon: '🛏️', hint: 'A bedroom', size: "11' × 10'" },
  { kind: 'kitchen', label: 'Kitchen', icon: '🍳', hint: 'A kitchen', size: "10' × 8' 6\"" },
  { kind: 'bathroom', label: 'Bathroom', icon: '🛁', hint: 'A bathroom', size: "5' × 7'" },
  { kind: 'closet', label: 'Closet', icon: '🧺', hint: 'A closet', size: "6' × 2' 6\"" },
  { kind: 'hallway', label: 'Hallway', icon: '🚶', hint: 'A corridor between rooms', size: "3' 6\" × 8'" },
  { kind: 'office', label: 'Office', icon: '💼', hint: 'A study or home office', size: "9' × 8'" },
  { kind: 'other', label: 'Other room', icon: '⬜', hint: 'Any other room — rename it to anything', size: "10' × 10'" },
];

export function ItemPalette({ onAdd, onAddSpace, paintColor, onPaintColorChange }: Props) {
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<RoomItemType | null>(null);

  const grouped = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const definitions = Object.values(CATALOG).filter((def) =>
      needle ? def.label.toLowerCase().includes(needle) || def.category.toLowerCase().includes(needle) : true,
    );
    return CATEGORY_ORDER.map((category) => ({
      category,
      items: definitions.filter((def) => def.category === category),
    })).filter((group) => group.items.length > 0);
  }, [query]);

  return (
    <section className="panel palette" aria-label="Item palette">
      <header className="panel__header">
        <h2>Add furniture</h2>
      </header>

      <input
        className="palette__search"
        type="search"
        value={query}
        placeholder="Search items…"
        onChange={(event) => setQuery(event.target.value)}
      />

      <div className="palette__paint">
        <span className="palette__paintLabel">Colour for new items</span>
        <div className="swatches">
          <button
            type="button"
            className={`swatch swatch--auto${paintColor === null ? ' swatch--active' : ''}`}
            onClick={() => onPaintColorChange(null)}
            title="Use each item's own colour"
          >
            auto
          </button>
          {COLOR_SWATCHES.map((color) => (
            <button
              key={color}
              type="button"
              className={`swatch${paintColor === color ? ' swatch--active' : ''}`}
              style={{ background: color }}
              onClick={() => onPaintColorChange(color)}
              aria-label={`Use ${color}`}
            />
          ))}
        </div>
      </div>

      {!query.trim() && (
        <div className="palette__group">
          <h3>Add a room</h3>
          <div className="palette__grid">
            {ROOM_KINDS.map((entry) => (
              <div key={entry.kind} className="palette-card">
                <button
                  type="button"
                  className="palette-card__main"
                  draggable={false}
                  onClick={() => onAddSpace(entry.kind)}
                  title={entry.hint}
                >
                  <span className="palette-card__icon" aria-hidden="true">
                    {entry.icon}
                  </span>
                  <span className="palette-card__text">
                    <span className="palette-card__label">{entry.label}</span>
                    <span className="palette-card__dims">{entry.size}</span>
                  </span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {grouped.map((group) => (
        <div key={group.category} className="palette__group">
          <h3>{group.category}</h3>
          <div className="palette__grid">
            {group.items.map((def) => (
              <PaletteCard
                key={def.type}
                def={def}
                expanded={expanded === def.type}
                onToggle={() => setExpanded((current) => (current === def.type ? null : def.type))}
                onAdd={onAdd}
              />
            ))}
          </div>
        </div>
      ))}

      {grouped.length === 0 && <p className="palette__empty">Nothing matches “{query}”.</p>}
    </section>
  );
}

function PaletteCard({
  def,
  expanded,
  onToggle,
  onAdd,
}: {
  def: ItemDefinition;
  expanded: boolean;
  onToggle: () => void;
  onAdd: (type: RoomItemType, variant?: ItemVariant) => void;
}) {
  return (
    <div className={`palette-card${expanded ? ' palette-card--expanded' : ''}`}>
      <button
        type="button"
        className="palette-card__main"
        draggable
        onDragStart={(event) => {
          event.dataTransfer.setData(DRAG_MIME, def.type);
          event.dataTransfer.effectAllowed = 'copy';
        }}
        onClick={() => onAdd(def.type)}
        title={`Add ${def.label} — click, or drag onto the plan`}
      >
        <span className="palette-card__icon" aria-hidden="true">
          {def.icon}
        </span>
        <span className="palette-card__text">
          <span className="palette-card__label">{def.label}</span>
          <span className="palette-card__dims">
            {formatInches(def.defaultSize.width)} × {formatInches(def.defaultSize.depth)}
          </span>
        </span>
      </button>

      {def.variants && (
        <button type="button" className="palette-card__more" onClick={onToggle} aria-expanded={expanded}>
          {expanded ? '▴' : '▾'}
        </button>
      )}

      {expanded && def.variants && (
        <div className="palette-card__variants">
          {def.variants.map((variant) => (
            <button key={variant.label} type="button" onClick={() => onAdd(def.type, variant)}>
              {variant.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
