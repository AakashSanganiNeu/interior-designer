import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { benchClearance, rightAisle, listeningTriangle } from '../models/bedroom';
import { definitionFor } from '../models/catalog';
import { ITEM_LIMITS, SPACE_LIMITS, clamp } from '../models/layout';
import type { Layout, RoomItem, RoomItemType, Space, Vec2 } from '../models/layout';
import type { Bounds } from '../utils/geometry';
import {
  WALL_THICKNESS,
  boundsOf,
  collidingItemIds,
  findSurfaceAt,
  footprintOf,
  formatInches,
  overlappingSpaceIds,
  planBounds,
  rotatedHalfExtents,
  snapFloorToWalls,
  snapSpacePosition,
  snapToStep,
  spaceBounds,
  wallBands,
} from '../utils/geometry';
import { readableInk } from '../utils/color';
import { ItemGlyph } from './ItemGlyph';
import type { EditorSettings } from '../state/settings';
import { DRAG_MIME } from '../state/settings';
import type { PlanPalette } from '../styles/theme';

/** Inches of blank space reserved around the plan for rulers and dimensions. */
const MARGIN = 22;
const WALL_SNAP_INCHES = 3;
/** How close a dragged room has to be to another before it clicks onto it. */
const SPACE_SNAP_INCHES = 9;

export type EditorHandlers = {
  onSelect: (id: string | null) => void;
  onSelectSpace: (id: string | null) => void;
  onCheckpoint: () => void;
  /** `hostId` is the surface the item was dropped on, or null for the floor. */
  onMove: (id: string, position: Vec2, hostId: string | null) => void;
  onRotate: (id: string, rotation: number) => void;
  onResize: (id: string, size: { width: number; depth: number }) => void;
  onAdd: (type: RoomItemType, position: Vec2, hostId: string | null) => void;
  onMoveSpace: (id: string, position: Vec2) => void;
  onResizeSpace: (id: string, size: { width: number; depth: number }) => void;
};

type DragState =
  | { mode: 'move'; id: string; grabOffset: Vec2 }
  | { mode: 'rotate'; id: string; center: Vec2 }
  | { mode: 'resize'; id: string; center: Vec2; rotation: number; lockAspect: boolean }
  | { mode: 'space'; id: string; grabOffset: Vec2 }
  | { mode: 'spaceResize'; id: string; origin: Vec2 };

type Props = EditorHandlers & {
  layout: Layout;
  selectedId: string | null;
  selectedSpaceId: string | null;
  settings: EditorSettings;
  studioGuides: boolean;
  /** Light or dark plan colours; SVG attributes cannot read CSS variables. */
  palette: PlanPalette;
};

export function PlanEditor2D({
  layout,
  selectedId,
  selectedSpaceId,
  settings,
  studioGuides,
  palette,
  ...handlers
}: Props) {
  /** The scrollable area; the plan is scaled to fit exactly this box. */
  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const [viewport, setViewport] = useState({ width: 800, height: 600 });
  const [zoom, setZoom] = useState(1);
  /** Surface currently under a dragged stackable item, highlighted as a target. */
  const [hostCandidate, setHostCandidate] = useState<string | null>(null);

  const aisle = studioGuides ? rightAisle(layout) : null;
  const bed = layout.items.find(item => item.type === 'bed');
  const desk = layout.items.find(item => item.type === 'desk');
  let crossGap = null;
  if (studioGuides && bed && desk && bed.rotation % 90 === 0 && desk.rotation % 180 === 0) {
    const a = boundsOf(footprintOf(bed));
    const b = boundsOf(footprintOf(desk));
    const left = Math.max(a.minX, b.minX);
    const right = Math.min(a.maxX, b.maxX);
    // Show the vertical gap for overlapping edges or nearly aligned corners (Default 7).
    if (left - right <= 1) {
      crossGap = {
        x: (left + right) / 2,
        top: Math.min(a.maxY, b.maxY),
        bottom: Math.max(a.minY, b.minY),
      };
    }
  }
  const verticalGaps = [crossGap, studioGuides ? benchClearance(layout) : null];
  const hosts = useMemo(() => new Set(layout.items.map(item => item.support?.hostId)), [layout.items]);
  const triangle = studioGuides ? listeningTriangle(layout) : null;
  const bounds = useMemo(() => planBounds(layout), [layout]);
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
    () => (settings.showCollisions ? collidingItemIds(layout) : new Set<string>()),
    [layout, settings.showCollisions],
  );
  const spaceClashes = useMemo(
    () => (settings.showCollisions ? overlappingSpaceIds(layout) : new Set<string>()),
    [layout, settings.showCollisions],
  );
  const bands = useMemo(() => wallBands(layout), [layout]);

  const ordered = useMemo(() => {
    const layer = (item: RoomItem) => {
      if (item.support) return 3;
      if (definitionFor(item.type).mount === 'wall') return 2;
      return item.type === 'rug' ? 0 : 1;
    };
    return [...layout.items].sort((a, b) => layer(a) - layer(b));
  }, [layout.items]);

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
    if (state.mode === 'space' || state.mode === 'spaceResize') handlers.onSelectSpace(state.id);
    else handlers.onSelect(state.id);
    handlers.onCheckpoint();
  };

  const onPointerMove = (event: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const pointer = toInches(event.clientX, event.clientY);

    if (drag.mode === 'move') {
      const item = layout.items.find((candidate) => candidate.id === drag.id);
      if (!item) return;
      const def = definitionFor(item.type);
      let next = { x: pointer.x - drag.grabOffset.x, y: pointer.y - drag.grabOffset.y };
      if (settings.snap) {
        next = { x: snapToStep(next.x, settings.step), y: snapToStep(next.y, settings.step) };
      }
      // Small items land on whatever surface they are dropped over.
      const host = def.stackable ? findSurfaceAt(layout, next, item.id) : null;
      setHostCandidate(host?.id ?? null);
      if (!host && def.mount === 'floor') {
        next = snapFloorToWalls({ ...footprintOf(item), position: next }, layout, WALL_SNAP_INCHES);
      }
      handlers.onMove(drag.id, next, host?.id ?? null);
      return;
    }

    if (drag.mode === 'space') {
      const space = layout.spaces.find((candidate) => candidate.id === drag.id);
      if (!space) return;
      const raw = { x: pointer.x - drag.grabOffset.x, y: pointer.y - drag.grabOffset.y };
      // Rooms click onto their neighbours first, and onto the grid otherwise.
      const snapped = snapSpacePosition(layout, space, raw, SPACE_SNAP_INCHES);
      const next = {
        x: snapped.x !== raw.x ? snapped.x : settings.snap ? snapToStep(raw.x, settings.step) : raw.x,
        y: snapped.y !== raw.y ? snapped.y : settings.snap ? snapToStep(raw.y, settings.step) : raw.y,
      };
      handlers.onMoveSpace(drag.id, next);
      return;
    }

    if (drag.mode === 'spaceResize') {
      const step = settings.snap ? settings.step : 1;
      handlers.onResizeSpace(drag.id, {
        width: clamp(snapToStep(pointer.x - drag.origin.x, step), SPACE_LIMITS.minSide, SPACE_LIMITS.maxSide),
        depth: clamp(snapToStep(pointer.y - drag.origin.y, step), SPACE_LIMITS.minSide, SPACE_LIMITS.maxSide),
      });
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
    const step = settings.snap ? settings.step : 1;
    const width = clamp(snapToStep(Math.abs(localX) * 2, step), ITEM_LIMITS.minSide, ITEM_LIMITS.maxSide);
    const depth = clamp(snapToStep(Math.abs(localY) * 2, step), ITEM_LIMITS.minSide, ITEM_LIMITS.maxSide);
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
    const host = definitionFor(type)?.stackable ? findSurfaceAt(layout, position) : null;
    handlers.onAdd(type, position, host?.id ?? null);
  };

  const gridLines = useMemo(() => buildGrid(bounds), [bounds]);
  const selected = layout.items.find((item) => item.id === selectedId) ?? null;
  const selectedSpace = layout.spaces.find((space) => space.id === selectedSpaceId) ?? null;
  const px = (value: number) => value / scale;

  return (
    <div className="editor2d">
      <div className="editor2d__zoom">
        <button type="button" onClick={() => setZoom((z) => clamp(z * 0.85, 0.4, 6))} aria-label="Zoom out">
          −
        </button>
        <button type="button" onClick={() => setZoom(1)} title="Fit the plan to the view">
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
            handlers.onSelectSpace(null);
          }}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onDragOver={(event) => {
            if (event.dataTransfer.types.includes(DRAG_MIME)) event.preventDefault();
          }}
          onDrop={onDrop}
        >
          {/* Floors first, then the grid over them, then the walls on top. */}
          {layout.spaces.map((space) => (
            <rect
              key={space.id}
              x={space.x}
              y={space.y}
              width={space.width}
              height={space.depth}
              fill={palette.floor[space.kind] ?? palette.floor.other}
              className="plan__floor"
              onPointerDown={(event) =>
                beginDrag(event, {
                  mode: 'space',
                  id: space.id,
                  grabOffset: subtract(toInches(event.clientX, event.clientY), { x: space.x, y: space.y }),
                })
              }
            />
          ))}

          {settings.showGrid && (
            <g className="plan__grid" pointerEvents="none">
              {gridLines.minor.map((line, i) => (
                <line key={`n${i}`} {...line} stroke={palette.gridMinor} strokeWidth={px(1)} />
              ))}
              {gridLines.major.map((line, i) => (
                <line key={`m${i}`} {...line} stroke={palette.gridMajor} strokeWidth={px(1)} />
              ))}
            </g>
          )}

          <g className="plan__walls" pointerEvents="none">
            {bands.map((band) => (
              <rect
                key={band.key + band.from}
                x={band.axis === 'h' ? band.from : band.line - WALL_THICKNESS / 2}
                y={band.axis === 'h' ? band.line - WALL_THICKNESS / 2 : band.from}
                width={band.axis === 'h' ? band.to - band.from : WALL_THICKNESS}
                height={band.axis === 'h' ? WALL_THICKNESS : band.to - band.from}
                fill={palette.wall}
              />
            ))}
          </g>

          <Rulers bounds={bounds} px={px} palette={palette} />

          {hostCandidate && <HostHighlight layout={layout} hostId={hostCandidate} px={px} palette={palette} />}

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
                <title>{item.label}</title>
                <ItemGlyph item={item} palette={palette} />
                {!hosts.has(item.id) && (
                  <ItemLabel item={item} px={px} />
                )}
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

          {layout.spaces.filter(space => layout.spaces.length > 1 || selectedSpace?.id === space.id).map((space) => (
            <SpaceLabel
              key={`label-${space.id}`}
              space={space}
              px={px}
              palette={palette}
              selected={space.id === selectedSpaceId}
              clashing={spaceClashes.has(space.id)}
            />
          ))}

          {!selected && !selectedSpace && verticalGaps.map((gap, index) => gap && gap.bottom - gap.top > px(36) && (
            <g key={index} pointerEvents="none" transform={`translate(${gap.x} ${gap.top})`}>
              <path d={`M 0 0 V ${gap.bottom - gap.top} M ${-px(4)} 0 h ${px(8)} M ${-px(4)} ${gap.bottom - gap.top} h ${px(8)}`}
                stroke={palette.dimensionInk} strokeWidth={px(1.25)} />
              <text x={px(5)} y={(gap.bottom - gap.top) / 2} fontSize={px(12)} fill={palette.dimensionInk}>
                {Math.round((gap.bottom - gap.top) * 10) / 10}″
              </text>
            </g>
          ))}

          {aisle && aisle.distance > px(42) && !selected && !selectedSpace && (
            <g pointerEvents="none" transform={`translate(${aisle.start} ${aisle.y})`}>
              <path
                d={`M 0 0 H ${aisle.distance} M 0 ${-px(4)} v ${px(8)} M ${aisle.distance} ${-px(4)} v ${px(8)}`}
                stroke={palette.dimensionInk} strokeWidth={px(1.25)}
              />
              <text x={aisle.distance / 2} y={-px(6)} textAnchor="middle" fontSize={px(12)} fill={palette.dimensionInk}>
                {Math.round(aisle.distance * 10) / 10}″
              </text>
            </g>
          )}

          {triangle && !selected && !selectedSpace && (
            <g pointerEvents="none">
              <path
                d={`M ${triangle.a.x} ${triangle.a.y} L ${triangle.point.x} ${triangle.point.y} L ${triangle.b.x} ${triangle.b.y}`}
                fill="none" stroke={palette.accent} strokeWidth={px(1.6)}
                strokeDasharray={`${px(6)} ${px(4)}`} opacity={0.8}
              />
              <circle cx={triangle.point.x} cy={triangle.point.y} r={px(6)} fill={palette.accent} stroke={palette.handleFill} strokeWidth={px(2)} />
            </g>
          )}

          {selectedSpace && (
            <SpaceOverlay
              space={selectedSpace}
              px={px}
              palette={palette}
              onResizeStart={(event) =>
                beginDrag(event, {
                  mode: 'spaceResize',
                  id: selectedSpace.id,
                  origin: { x: selectedSpace.x, y: selectedSpace.y },
                })
              }
            />
          )}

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
        Drag a room by its floor · drag furniture to move it · ⌘/Ctrl + scroll to zoom
      </p>
    </div>
  );
}

function subtract(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x - b.x, y: a.y - b.y };
}

/** A foot grid across the whole plan, so rooms can be lined up by eye. */
function buildGrid(bounds: Bounds) {
  const minor: { x1: number; y1: number; x2: number; y2: number }[] = [];
  const major: { x1: number; y1: number; x2: number; y2: number }[] = [];
  const from = (value: number) => Math.ceil(value / 6) * 6;
  for (let x = from(bounds.minX); x < bounds.maxX; x += 6) {
    const line = { x1: x, y1: bounds.minY, x2: x, y2: bounds.maxY };
    (x % 12 === 0 ? major : minor).push(line);
  }
  for (let y = from(bounds.minY); y < bounds.maxY; y += 6) {
    const line = { x1: bounds.minX, y1: y, x2: bounds.maxX, y2: y };
    (y % 12 === 0 ? major : minor).push(line);
  }
  return { minor, major };
}

/** Foot ticks and the plan's overall dimensions, kept clear of the rooms. */
function Rulers({
  bounds,
  px,
  palette,
}: {
  bounds: Bounds;
  px: (value: number) => number;
  palette: PlanPalette;
}) {
  const font = px(11);
  const rulerY = bounds.minY - px(4);
  const rulerX = bounds.minX - px(4);
  const ticks = (from: number, to: number) => {
    const marks: number[] = [];
    for (let value = Math.ceil(from / 12) * 12; value <= to; value += 12) marks.push(value);
    return marks;
  };

  return (
    <g className="plan__rulers" pointerEvents="none">
      {ticks(bounds.minX, bounds.maxX).map((inches) => (
        <g key={`x${inches}`}>
          <line x1={inches} y1={rulerY} x2={inches} y2={rulerY - px(5)} stroke={palette.ruler} strokeWidth={px(1)} />
          {inches % 24 === 0 && (
            <text x={inches} y={rulerY - px(9)} fontSize={font} textAnchor="middle" fill={palette.rulerInk}>
              {inches / 12}'
            </text>
          )}
        </g>
      ))}
      {ticks(bounds.minY, bounds.maxY).map((inches) => (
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
      <text
        x={(bounds.minX + bounds.maxX) / 2}
        y={bounds.maxY + px(14)}
        fontSize={px(12)}
        textAnchor="middle"
        fill={palette.dimensionInk}
      >
        {formatInches(bounds.maxX - bounds.minX)} × {formatInches(bounds.maxY - bounds.minY)} overall
      </text>
    </g>
  );
}

/**
 * The room's name on a pill, sized to the text and dropped altogether when the
 * room is too small to hold it — the inspector carries the details anyway.
 */
function SpaceLabel({
  space,
  px,
  palette,
  selected,
  clashing,
}: {
  space: Space;
  px: (value: number) => number;
  palette: PlanPalette;
  selected: boolean;
  clashing: boolean;
}) {
  const font = px(10);
  const text = selected
    ? `${space.name} · ${formatInches(space.width)} × ${formatInches(space.depth)}`
    : space.name;
  const width = text.length * font * 0.58 + px(14);
  const fits = width <= space.width - px(4) && space.depth > px(30);

  return (
    <g pointerEvents="none">
      {clashing && (
        <rect
          x={space.x}
          y={space.y}
          width={space.width}
          height={space.depth}
          fill={palette.danger}
          fillOpacity={0.12}
          stroke={palette.danger}
          strokeWidth={px(2)}
          strokeDasharray={`${px(7)} ${px(5)}`}
        />
      )}
      {fits && (
        <g transform={`translate(${space.x + space.width / 2} ${space.y + px(13)})`}>
          <rect
            x={-width / 2}
            y={-px(9)}
            width={width}
            height={px(19)}
            rx={px(9)}
            fill={palette.labelFill}
            fillOpacity={0.88}
            stroke={selected ? palette.accent : palette.labelStroke}
            strokeWidth={px(1)}
          />
          <text
            fontSize={font}
            textAnchor="middle"
            dominantBaseline="middle"
            fill={selected ? palette.labelInk : palette.labelInkMuted}
            style={{ userSelect: 'none' }}
          >
            {text}
          </text>
        </g>
      )}
    </g>
  );
}

/** Outline and resize handle for the selected room. */
function SpaceOverlay({
  space,
  px,
  palette,
  onResizeStart,
}: {
  space: Space;
  px: (value: number) => number;
  palette: PlanPalette;
  onResizeStart: (event: React.PointerEvent) => void;
}) {
  const handle = px(7);
  const bounds = spaceBounds(space);
  return (
    <g>
      <rect
        x={bounds.minX}
        y={bounds.minY}
        width={space.width}
        height={space.depth}
        fill="none"
        stroke={palette.accent}
        strokeWidth={px(2)}
        pointerEvents="none"
      />
      <rect
        x={bounds.maxX - handle}
        y={bounds.maxY - handle}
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
  );
}

/** Outlines the surface a dragged item is about to be placed on. */
function HostHighlight({
  layout,
  hostId,
  px,
  palette,
}: {
  layout: Layout;
  hostId: string;
  px: (value: number) => number;
  palette: PlanPalette;
}) {
  const host = layout.items.find((item) => item.id === hostId);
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

function ItemLabel({ item, px }: { item: RoomItem; px: (value: number) => number }) {
  const font = px(10);
  if (item.type === 'pillar' || item.type === 'monitor' || item.type === 'piano' || item.type === 'plant') return null;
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
