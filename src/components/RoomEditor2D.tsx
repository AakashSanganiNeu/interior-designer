import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { definitionFor } from '../models/catalog';
import type { Room, RoomExtension, RoomItem, RoomItemType, Vec2, WallSide } from '../models/room';
import { ITEM_LIMITS, clamp } from '../models/room';
import type { Bounds } from '../utils/geometry';
import {
  WALL_THICKNESS,
  collidingItemIds,
  extensionOpening,
  extensionRegion,
  findSurfaceAt,
  footprintOf,
  formatInches,
  planBounds,
  regionsOf,
  rotatedHalfExtents,
  snapFloorToWalls,
  snapToStep,
} from '../utils/geometry';
import { readableInk } from '../utils/color';
import { ItemGlyph } from './ItemGlyph';
import type { EditorSettings } from '../state/settings';
import { DRAG_MIME } from '../state/settings';
import type { PlanPalette } from '../styles/theme';

/** Inches of blank space reserved around the room for rulers and dimensions. */
const MARGIN = 20;
const WALL_SNAP_INCHES = 3;

export type EditorHandlers = {
  onSelect: (id: string | null) => void;
  onSelectExtension: (id: string | null) => void;
  onCheckpoint: () => void;
  /** `hostId` is the surface the item was dropped on, or null for the floor. */
  onMove: (id: string, position: Vec2, hostId: string | null) => void;
  onRotate: (id: string, rotation: number) => void;
  onResize: (id: string, size: { width: number; depth: number }) => void;
  onAdd: (type: RoomItemType, position: Vec2, hostId: string | null) => void;
  /** Slides an extension along its wall. */
  onSlideExtension: (id: string, along: number) => void;
};

type DragState =
  | { mode: 'move'; id: string; grabOffset: Vec2 }
  | { mode: 'rotate'; id: string; center: Vec2 }
  | { mode: 'resize'; id: string; center: Vec2; rotation: number; lockAspect: boolean }
  /** Extensions slide along the wall they are attached to. */
  | { mode: 'extension'; id: string; wall: WallSide; grabAlong: number };

type Props = EditorHandlers & {
  room: Room;
  selectedId: string | null;
  selectedExtensionId: string | null;
  settings: EditorSettings;
  /** Light or dark plan colours; SVG attributes cannot read CSS variables. */
  palette: PlanPalette;
};

/** Distance along a wall, in the direction that wall's `along` is measured. */
function alongOf(wall: WallSide, point: Vec2): number {
  return wall === 'top' || wall === 'bottom' ? point.x : point.y;
}

export function RoomEditor2D({ room, selectedId, selectedExtensionId, settings, palette, ...handlers }: Props) {
  /** The scrollable area; the plan is scaled to fit exactly this box. */
  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const [viewport, setViewport] = useState({ width: 800, height: 600 });
  const [zoom, setZoom] = useState(1);
  /** Surface currently under a dragged stackable item, highlighted as a drop target. */
  const [hostCandidate, setHostCandidate] = useState<string | null>(null);

  // The drawing covers the room plus every extension, with room for the rulers.
  const bounds = useMemo(() => planBounds(room), [room]);
  const contentWidth = bounds.maxX - bounds.minX + MARGIN * 2;
  const contentHeight = bounds.maxY - bounds.minY + MARGIN * 2;

  useLayoutEffect(() => {
    const node = containerRef.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => {
      const box = entry.contentRect;
      // Only guard against a degenerate zero box; short panes are respected.
      setViewport({ width: Math.max(80, box.width), height: Math.max(80, box.height) });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const fitScale = Math.min(viewport.width / contentWidth, viewport.height / contentHeight);
  const scale = fitScale * zoom;
  const svgWidth = contentWidth * scale;
  const svgHeight = contentHeight * scale;

  // Ctrl/⌘ + wheel zooms; a plain wheel scrolls the pane as usual.
  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      setZoom((current) => clamp(current * (event.deltaY > 0 ? 0.92 : 1.08), 0.4, 6));
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, []);

  const toInches = useCallback((clientX: number, clientY: number): Vec2 => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const point = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    return { x: point.x, y: point.y };
  }, []);

  const collisions = useMemo(
    () => (settings.showCollisions ? collidingItemIds(room) : new Set<string>()),
    [room, settings.showCollisions],
  );

  const ordered = useMemo(() => {
    const layer = (item: RoomItem) => {
      if (item.support) return 3;
      if (definitionFor(item.type).mount === 'wall') return 2;
      return item.type === 'rug' ? 0 : 1;
    };
    return [...room.items].sort((a, b) => layer(a) - layer(b));
  }, [room.items]);

  const beginDrag = (event: React.PointerEvent, state: DragState) => {
    event.stopPropagation();
    event.preventDefault();
    try {
      (event.currentTarget as Element).setPointerCapture(event.pointerId);
    } catch {
      // Capture is an optimisation: without it the drag still tracks while the
      // pointer stays over the plan.
    }
    dragRef.current = state;
    if (state.mode === 'extension') handlers.onSelectExtension(state.id);
    else handlers.onSelect(state.id);
    handlers.onCheckpoint();
  };

  const onPointerMove = (event: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const pointer = toInches(event.clientX, event.clientY);

    if (drag.mode === 'move') {
      const item = room.items.find((candidate) => candidate.id === drag.id);
      if (!item) return;
      const def = definitionFor(item.type);
      let next = { x: pointer.x - drag.grabOffset.x, y: pointer.y - drag.grabOffset.y };
      if (settings.snap) {
        next = { x: snapToStep(next.x, settings.step), y: snapToStep(next.y, settings.step) };
      }
      // Small items land on whatever surface they are dropped over.
      const host = def.stackable ? findSurfaceAt(room, next, item.id) : null;
      setHostCandidate(host?.id ?? null);
      if (!host && def.mount === 'floor') {
        next = snapFloorToWalls({ ...footprintOf(item), position: next }, room, WALL_SNAP_INCHES);
      }
      handlers.onMove(drag.id, next, host?.id ?? null);
      return;
    }

    if (drag.mode === 'extension') {
      const raw = alongOf(drag.wall, pointer) - drag.grabAlong;
      handlers.onSlideExtension(drag.id, settings.snap ? snapToStep(raw, settings.step) : raw);
      return;
    }

    if (drag.mode === 'rotate') {
      const raw = (Math.atan2(pointer.y - drag.center.y, pointer.x - drag.center.x) * 180) / Math.PI + 90;
      const step = settings.snap ? 15 : 1;
      handlers.onRotate(drag.id, snapToStep(raw, step));
      return;
    }

    // Resize keeps the centre fixed and mirrors the drag across both axes.
    const angle = (-drag.rotation * Math.PI) / 180;
    const dx = pointer.x - drag.center.x;
    const dy = pointer.y - drag.center.y;
    const localX = dx * Math.cos(angle) - dy * Math.sin(angle);
    const localY = dx * Math.sin(angle) + dy * Math.cos(angle);
    const rawWidth = Math.abs(localX) * 2;
    const rawDepth = Math.abs(localY) * 2;
    const step = settings.snap ? settings.step : 1;
    const width = clamp(snapToStep(rawWidth, step), ITEM_LIMITS.minSide, ITEM_LIMITS.maxSide);
    const depth = clamp(snapToStep(rawDepth, step), ITEM_LIMITS.minSide, ITEM_LIMITS.maxSide);
    handlers.onResize(drag.id, drag.lockAspect ? { width, depth: width } : { width, depth });
  };

  // Capture is released implicitly on pointerup/pointercancel.
  const endDrag = () => {
    dragRef.current = null;
    setHostCandidate(null);
  };

  const onDrop = (event: React.DragEvent) => {
    const type = event.dataTransfer.getData(DRAG_MIME) as RoomItemType;
    if (!type) return;
    event.preventDefault();
    const position = toInches(event.clientX, event.clientY);
    const host = definitionFor(type)?.stackable ? findSurfaceAt(room, position) : null;
    handlers.onAdd(type, position, host?.id ?? null);
  };

  const gridLines = useMemo(() => buildGrid(room), [room.widthInches, room.depthInches]);
  const selected = room.items.find((item) => item.id === selectedId) ?? null;
  const px = (value: number) => value / scale;

  return (
    <div className="editor2d">
      <div className="editor2d__zoom">
        <button type="button" onClick={() => setZoom((z) => clamp(z * 0.85, 0.4, 6))} aria-label="Zoom out">
          −
        </button>
        <button type="button" onClick={() => setZoom(1)} title="Fit room to view">
          {Math.round(zoom * 100)}%
        </button>
        <button type="button" onClick={() => setZoom((z) => clamp(z * 1.15, 0.4, 6))} aria-label="Zoom in">
          +
        </button>
      </div>

      <div className="editor2d__scroll" ref={containerRef}>
        <svg
          ref={svgRef}
          className="plan"
          width={svgWidth}
          height={svgHeight}
          viewBox={`${bounds.minX - MARGIN} ${bounds.minY - MARGIN} ${contentWidth} ${contentHeight}`}
          onPointerDown={() => {
            handlers.onSelect(null);
            handlers.onSelectExtension(null);
          }}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onDragOver={(event) => {
            if (event.dataTransfer.types.includes(DRAG_MIME)) event.preventDefault();
          }}
          onDrop={onDrop}
        >
          <Shell
            room={room}
            px={px}
            palette={palette}
            selectedExtensionId={selectedExtensionId}
            onExtensionPointerDown={(event, extension) =>
              beginDrag(event, {
                mode: 'extension',
                id: extension.id,
                wall: extension.wall,
                grabAlong:
                  alongOf(extension.wall, toInches(event.clientX, event.clientY)) - extension.along,
              })
            }
          />

          {settings.showGrid && (
            <g className="plan__grid">
              {gridLines.minor.map((line, i) => (
                <line key={`n${i}`} {...line} stroke={palette.gridMinor} strokeWidth={px(1)} />
              ))}
              {gridLines.major.map((line, i) => (
                <line key={`m${i}`} {...line} stroke={palette.gridMajor} strokeWidth={px(1)} />
              ))}
            </g>
          )}

          <Rulers room={room} bounds={bounds} px={px} palette={palette} />

          {hostCandidate && <HostHighlight room={room} hostId={hostCandidate} px={px} palette={palette} />}

          {ordered.map((item) => {
            const isSelected = item.id === selectedId;
            const colliding = collisions.has(item.id);
            return (
              <g
                key={item.id}
                transform={`translate(${item.position.x} ${item.position.y}) rotate(${item.rotation})`}
                className={`plan-item${isSelected ? ' plan-item--selected' : ''}${item.support ? ' plan-item--stacked' : ''}`}
                onPointerDown={(event) =>
                  beginDrag(event, {
                    mode: 'move',
                    id: item.id,
                    grabOffset: subtract(toInches(event.clientX, event.clientY), item.position),
                  })
                }
              >
                <ItemGlyph item={item} palette={palette} />
                <ItemLabel item={item} px={px} />
                {colliding && (
                  <rect
                    x={-item.size.width / 2}
                    y={-item.size.depth / 2}
                    width={item.size.width}
                    height={item.size.depth}
                    fill="none"
                    stroke={palette.danger}
                    strokeWidth={px(2)}
                    strokeDasharray={`${px(6)} ${px(4)}`}
                    pointerEvents="none"
                  />
                )}
              </g>
            );
          })}

          {selected && (
            <SelectionOverlay
              item={selected}
              px={px}
              palette={palette}
              onRotateStart={(event) =>
                beginDrag(event, { mode: 'rotate', id: selected.id, center: selected.position })
              }
              onResizeStart={(event) =>
                beginDrag(event, {
                  mode: 'resize',
                  id: selected.id,
                  center: selected.position,
                  rotation: selected.rotation,
                  lockAspect: Boolean(definitionFor(selected.type).lockAspect),
                })
              }
            />
          )}
        </svg>
      </div>

      <p className="editor2d__hint">
        Drag to move · handles to rotate and resize · ⌘/Ctrl + scroll to zoom · arrow keys to nudge
      </p>
    </div>
  );
}

function subtract(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x - b.x, y: a.y - b.y };
}

/**
 * The floor and walls of the room and each extension. The shared wall is drawn
 * with a gap where the extension opens into the room, so the two read as one
 * connected space.
 */
function Shell({
  room,
  px,
  palette,
  selectedExtensionId,
  onExtensionPointerDown,
}: {
  room: Room;
  px: (value: number) => number;
  palette: PlanPalette;
  selectedExtensionId: string | null;
  onExtensionPointerDown: (event: React.PointerEvent, extension: RoomExtension) => void;
}) {
  const regions = regionsOf(room);
  const t = WALL_THICKNESS;

  return (
    <g className="plan__shell">
      {regions.map((region) => (
        <g key={region.id}>
          <rect
            x={region.minX - t / 2}
            y={region.minY - t / 2}
            width={region.maxX - region.minX + t}
            height={region.maxY - region.minY + t}
            fill="none"
            stroke={palette.wall}
            strokeWidth={t}
          />
          <rect
            x={region.minX}
            y={region.minY}
            width={region.maxX - region.minX}
            height={region.maxY - region.minY}
            fill={palette.floor[region.kind] ?? palette.floor.room}
            className={region.extension ? 'plan__extensionFloor' : undefined}
            onPointerDown={
              region.extension ? (event) => onExtensionPointerDown(event, region.extension!) : undefined
            }
          />
        </g>
      ))}

      {room.extensions.map((extension) => (
        <Doorway key={extension.id} room={room} extension={extension} px={px} palette={palette} />
      ))}

      {room.extensions.map((extension) => {
        const region = extensionRegion(room, extension);
        const selected = extension.id === selectedExtensionId;
        return (
          <g key={`label-${extension.id}`} pointerEvents="none">
            {selected && (
              <rect
                x={region.minX}
                y={region.minY}
                width={region.maxX - region.minX}
                height={region.maxY - region.minY}
                fill="none"
                stroke={palette.accent}
                strokeWidth={px(2)}
              />
            )}
            {/* A caption on a pill, so it stays readable over the fixtures. */}
            <g transform={`translate(${(region.minX + region.maxX) / 2} ${region.minY + px(15)})`}>
              <rect
                x={-px(52)}
                y={-px(10)}
                width={px(104)}
                height={px(21)}
                rx={px(10)}
                fill={palette.labelFill}
                fillOpacity={0.86}
                stroke={selected ? palette.accent : palette.labelStroke}
                strokeWidth={px(1)}
              />
              <text
                fontSize={px(10)}
                textAnchor="middle"
                dominantBaseline="middle"
                fill={selected ? palette.labelInk : palette.labelInkMuted}
                style={{ userSelect: 'none' }}
              >
                {extension.name} · {formatInches(extension.width)} × {formatInches(extension.depth)}
              </text>
            </g>
          </g>
        );
      })}
    </g>
  );
}

/** Erases the shared wall across the opening and marks the door style. */
function Doorway({
  room,
  extension,
  px,
  palette,
}: {
  room: Room;
  extension: RoomExtension;
  px: (value: number) => number;
  palette: PlanPalette;
}) {
  const { start, end } = extensionOpening(room, extension);
  if (end - start <= 0.5) return null;
  const t = WALL_THICKNESS;
  const horizontal = extension.wall === 'top' || extension.wall === 'bottom';
  const line = extension.wall === 'top' ? 0 : extension.wall === 'bottom' ? room.depthInches : null;
  const column = extension.wall === 'left' ? 0 : extension.wall === 'right' ? room.widthInches : null;

  const gap = horizontal
    ? { x: start, y: (line as number) - t / 2, width: end - start, height: t }
    : { x: (column as number) - t / 2, y: start, width: t, height: end - start };

  const jambs = horizontal
    ? [
        { x1: start, y1: gap.y, x2: start, y2: gap.y + t },
        { x1: end, y1: gap.y, x2: end, y2: gap.y + t },
      ]
    : [
        { x1: gap.x, y1: start, x2: gap.x + t, y2: start },
        { x1: gap.x, y1: end, x2: gap.x + t, y2: end },
      ];

  // A closed doorway shows leaves; an open one is just a gap.
  const leafDepth = 1.8;
  const leaves: { x: number; y: number; width: number; height: number }[] = [];
  if (extension.doorStyle === 'sliding' || extension.doorStyle === 'bifold') {
    const halves = extension.doorStyle === 'bifold' ? 2 : 2;
    for (let i = 0; i < halves; i += 1) {
      const from = start + ((end - start) / halves) * i;
      const span = (end - start) / halves - 0.6;
      leaves.push(
        horizontal
          ? { x: from, y: gap.y + (i === 0 ? 0 : t - leafDepth), width: span, height: leafDepth }
          : { x: gap.x + (i === 0 ? 0 : t - leafDepth), y: from, width: leafDepth, height: span },
      );
    }
  }

  return (
    <g pointerEvents="none">
      <rect {...gap} fill={palette.floor.room} />
      {jambs.map((jamb, index) => (
        <line key={index} {...jamb} stroke={palette.wall} strokeWidth={px(1.5)} />
      ))}
      {leaves.map((leaf, index) => (
        <rect key={index} {...leaf} fill={palette.doorLeaf} stroke={palette.doorLine} strokeWidth={px(0.8)} />
      ))}
      {extension.doorStyle === 'hinged' && (
        <path
          d={
            horizontal
              ? `M ${start} ${gap.y + t / 2} A ${end - start} ${end - start} 0 0 ${
                  extension.wall === 'top' ? 0 : 1
                } ${start} ${gap.y + t / 2 + (extension.wall === 'top' ? end - start : -(end - start))}`
              : `M ${gap.x + t / 2} ${start} A ${end - start} ${end - start} 0 0 ${
                  extension.wall === 'left' ? 1 : 0
                } ${gap.x + t / 2 + (extension.wall === 'left' ? end - start : -(end - start))} ${start}`
          }
          fill="none"
          stroke={palette.doorLine}
          strokeWidth={px(1)}
          strokeDasharray={`${px(4)} ${px(3)}`}
        />
      )}
    </g>
  );
}

/** Outlines the surface a dragged item is about to be placed on. */
function HostHighlight({
  room,
  hostId,
  px,
  palette,
}: {
  room: Room;
  hostId: string;
  px: (value: number) => number;
  palette: PlanPalette;
}) {
  const host = room.items.find((item) => item.id === hostId);
  if (!host) return null;
  return (
    <g transform={`translate(${host.position.x} ${host.position.y}) rotate(${host.rotation})`} pointerEvents="none">
      <rect
        x={-host.size.width / 2}
        y={-host.size.depth / 2}
        width={host.size.width}
        height={host.size.depth}
        rx={2}
        fill={palette.accent}
        fillOpacity={0.14}
        stroke={palette.accent}
        strokeWidth={px(2)}
        strokeDasharray={`${px(5)} ${px(4)}`}
      />
    </g>
  );
}

function buildGrid(room: Room) {
  const minor: { x1: number; y1: number; x2: number; y2: number }[] = [];
  const major: { x1: number; y1: number; x2: number; y2: number }[] = [];
  for (let x = 6; x < room.widthInches; x += 6) {
    const line = { x1: x, y1: 0, x2: x, y2: room.depthInches };
    (x % 12 === 0 ? major : minor).push(line);
  }
  for (let y = 6; y < room.depthInches; y += 6) {
    const line = { x1: 0, y1: y, x2: room.widthInches, y2: y };
    (y % 12 === 0 ? major : minor).push(line);
  }
  return { minor, major };
}

/**
 * Foot ticks and overall dimensions, kept outside everything that is drawn so
 * they never run across an extension.
 */
function Rulers({
  room,
  bounds,
  px,
  palette,
}: {
  room: Room;
  bounds: Bounds;
  px: (value: number) => number;
  palette: PlanPalette;
}) {
  const font = px(11);
  const rulerY = bounds.minY - WALL_THICKNESS;
  const rulerX = bounds.minX - WALL_THICKNESS;
  const dimY = bounds.maxY + WALL_THICKNESS + px(12);
  const dimX = bounds.maxX + WALL_THICKNESS + px(12);
  const ticks = (extent: number) => {
    const feet: number[] = [];
    for (let inches = 0; inches <= extent; inches += 12) feet.push(inches);
    return feet;
  };
  return (
    <g className="plan__rulers" pointerEvents="none">
      {ticks(room.widthInches).map((inches) => (
        <g key={`x${inches}`}>
          <line x1={inches} y1={rulerY} x2={inches} y2={rulerY - px(5)} stroke={palette.ruler} strokeWidth={px(1)} />
          {inches % 24 === 0 && (
            <text x={inches} y={rulerY - px(9)} fontSize={font} textAnchor="middle" fill={palette.rulerInk}>
              {inches / 12}'
            </text>
          )}
        </g>
      ))}
      {ticks(room.depthInches).map((inches) => (
        <g key={`y${inches}`}>
          <line x1={rulerX} y1={inches} x2={rulerX - px(5)} y2={inches} stroke={palette.ruler} strokeWidth={px(1)} />
          {inches % 24 === 0 && (
            <text
              x={rulerX - px(9)}
              y={inches}
              fontSize={font}
              textAnchor="end"
              dominantBaseline="middle"
              fill={palette.rulerInk}
            >
              {inches / 12}'
            </text>
          )}
        </g>
      ))}
      <DimensionLine
        from={{ x: 0, y: dimY }}
        to={{ x: room.widthInches, y: dimY }}
        label={formatInches(room.widthInches)}
        px={px}
        palette={palette}
      />
      <DimensionLine
        from={{ x: dimX, y: 0 }}
        to={{ x: dimX, y: room.depthInches }}
        label={formatInches(room.depthInches)}
        px={px}
        palette={palette}
        vertical
      />
    </g>
  );
}

function DimensionLine({
  from,
  to,
  label,
  px,
  palette,
  vertical = false,
}: {
  from: Vec2;
  to: Vec2;
  label: string;
  px: (value: number) => number;
  palette: PlanPalette;
  vertical?: boolean;
}) {
  const midX = (from.x + to.x) / 2;
  const midY = (from.y + to.y) / 2;
  const cap = px(4);
  return (
    <g>
      <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke={palette.ruler} strokeWidth={px(1)} />
      <line
        x1={vertical ? from.x - cap : from.x}
        y1={vertical ? from.y : from.y - cap}
        x2={vertical ? from.x + cap : from.x}
        y2={vertical ? from.y : from.y + cap}
        stroke={palette.ruler}
        strokeWidth={px(1)}
      />
      <line
        x1={vertical ? to.x - cap : to.x}
        y1={vertical ? to.y : to.y - cap}
        x2={vertical ? to.x + cap : to.x}
        y2={vertical ? to.y : to.y + cap}
        stroke={palette.ruler}
        strokeWidth={px(1)}
      />
      <text
        x={midX}
        y={midY}
        fontSize={px(12)}
        textAnchor="middle"
        dominantBaseline="middle"
        fill={palette.dimensionInk}
        transform={vertical ? `rotate(-90 ${midX} ${midY})` : undefined}
      >
        <tspan dy={vertical ? 0 : px(-5)}>{label}</tspan>
      </text>
    </g>
  );
}

function ItemLabel({ item, px }: { item: RoomItem; px: (value: number) => number }) {
  const font = px(10);
  const fits = item.size.width > font * item.label.length * 0.55 && item.size.depth > font * 1.6;
  if (!fits) return null;
  const upright = item.rotation > 90 && item.rotation < 270;
  return (
    <text
      fontSize={font}
      textAnchor="middle"
      dominantBaseline="middle"
      fill={readableInk(item.color)}
      pointerEvents="none"
      transform={upright ? 'rotate(180)' : undefined}
      style={{ userSelect: 'none' }}
    >
      {item.label}
    </text>
  );
}

function SelectionOverlay({
  item,
  px,
  palette,
  onRotateStart,
  onResizeStart,
}: {
  item: RoomItem;
  px: (value: number) => number;
  palette: PlanPalette;
  onRotateStart: (event: React.PointerEvent) => void;
  onResizeStart: (event: React.PointerEvent) => void;
}) {
  const hw = item.size.width / 2;
  const hd = item.size.depth / 2;
  const handle = px(6);
  const rotateOffset = hd + px(22);
  const { hy } = rotatedHalfExtents(footprintOf(item));
  return (
    <g transform={`translate(${item.position.x} ${item.position.y})`}>
      <g transform={`rotate(${item.rotation})`}>
        <rect
          x={-hw}
          y={-hd}
          width={item.size.width}
          height={item.size.depth}
          fill="none"
          stroke={palette.accent}
          strokeWidth={px(1.5)}
          pointerEvents="none"
        />
        <line x1={0} y1={-hd} x2={0} y2={-rotateOffset} stroke={palette.accent} strokeWidth={px(1)} pointerEvents="none" />
        <circle
          cx={0}
          cy={-rotateOffset}
          r={handle}
          fill={palette.handleFill}
          stroke={palette.accent}
          strokeWidth={px(1.5)}
          className="handle handle--rotate"
          onPointerDown={onRotateStart}
        />
        <rect
          x={hw - handle}
          y={hd - handle}
          width={handle * 2}
          height={handle * 2}
          rx={handle / 2}
          fill={palette.handleFill}
          stroke={palette.accent}
          strokeWidth={px(1.5)}
          className="handle handle--resize"
          onPointerDown={onResizeStart}
        />
      </g>
      <text
        y={-hy - px(10)}
        fontSize={px(11)}
        textAnchor="middle"
        fill={palette.accent}
        pointerEvents="none"
        style={{ userSelect: 'none' }}
      >
        {`${formatInches(item.size.width)} × ${formatInches(item.size.depth)}${item.rotation ? ` · ${Math.round(item.rotation)}°` : ''}`}
      </text>
    </g>
  );
}
