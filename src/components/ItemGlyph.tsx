import { definitionFor } from '../models/catalog';
import type { RoomItem } from '../models/layout';
import { darken, lighten } from '../utils/color';
import { PLAN_PALETTES } from '../styles/theme';
import type { PlanPalette } from '../styles/theme';

/**
 * Draws one item in plan view, in inches, centred on the origin. The caller
 * supplies the translate/rotate transform, so `-y` is always the item's back.
 */
export function ItemGlyph({ item, palette = PLAN_PALETTES.light }: { item: RoomItem; palette?: PlanPalette }) {
  const def = definitionFor(item.type);
  const w = item.size.width;
  const d = item.size.depth;
  const fill = item.color;
  const edge = darken(fill, 0.4);
  const line = { stroke: edge, strokeWidth: 0.5, fill: 'none' } as const;

  switch (item.type) {
    case 'pillar':
      return (
        <g>
          <Base w={w} d={d} fill={fill} edge={edge} radius={0} />
          {[-0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75].map(step => (
            <line key={step} stroke={edge} strokeWidth={0.5}
              x1={w * (-0.5 + Math.max(0, step))} y1={d * (0.5 + Math.min(0, step))}
              x2={w * (0.5 + Math.min(0, step))} y2={d * (-0.5 + Math.max(0, step))} />
          ))}
        </g>
      );

    case 'bed': {
      const pillowWidth = w > 50 ? (w - 9) / 2 : w - 6;
      const pillows = w > 50 ? [-1, 1] : [0];
      return (
        <>
          <Base w={w} d={d} fill={fill} edge={edge} radius={2} />
          <rect
            x={-w / 2 + 1.5}
            y={-d / 2 + 17}
            width={w - 3}
            height={Math.max(4, d - 19)}
            rx={2}
            fill={lighten(fill, 0.22)}
            stroke={edge}
            strokeWidth={0.4}
          />
          <line x1={-w / 2 + 1.5} y1={-d / 2 + 30} x2={w / 2 - 1.5} y2={-d / 2 + 30} {...line} />
          {pillows.map((side) => (
            <rect
              key={side}
              x={side === 0 ? -pillowWidth / 2 : side < 0 ? -w / 2 + 3 : 1.5}
              y={-d / 2 + 3}
              width={pillowWidth}
              height={12}
              rx={2.5}
              fill={lighten(fill, 0.6)}
              stroke={edge}
              strokeWidth={0.4}
            />
          ))}
        </>
      );
    }

    case 'sofa':
    case 'armchair': {
      if (item.properties.folded) return <Base w={w} d={d} fill={fill} edge={edge} radius={1} />;
      const armWidth = item.type === 'sofa' ? 6 : 5;
      const backDepth = item.type === 'sofa' ? 8 : 7;
      const seats = item.type === 'sofa' ? Math.max(2, Math.round((w - armWidth * 2) / 28)) : 1;
      const seatSpan = w - armWidth * 2;
      return (
        <>
          <Base w={w} d={d} fill={fill} edge={edge} radius={3} />
          <rect x={-w / 2} y={-d / 2} width={w} height={backDepth} fill={darken(fill, 0.15)} stroke={edge} strokeWidth={0.4} />
          <rect x={-w / 2} y={-d / 2} width={armWidth} height={d} fill={darken(fill, 0.1)} stroke={edge} strokeWidth={0.4} />
          <rect x={w / 2 - armWidth} y={-d / 2} width={armWidth} height={d} fill={darken(fill, 0.1)} stroke={edge} strokeWidth={0.4} />
          {Array.from({ length: seats }, (_, i) => (
            <rect
              key={i}
              x={-w / 2 + armWidth + (seatSpan / seats) * i + 0.8}
              y={-d / 2 + backDepth + 0.8}
              width={seatSpan / seats - 1.6}
              height={d - backDepth - 2.4}
              rx={1.5}
              fill={lighten(fill, 0.25)}
              stroke={edge}
              strokeWidth={0.35}
            />
          ))}
        </>
      );
    }

    case 'pianoBench':
      return (
        <>
          <Base w={w} d={d} fill={fill} edge={edge} radius={1.5} />
          <rect x={-w * 0.44} y={-d * 0.4} width={w * 0.88} height={d * 0.8} rx={1}
            fill="none" stroke={lighten(fill, 0.3)} strokeWidth={0.4} />
        </>
      );

    case 'chair':
      if (item.properties.swivel) {
        return (
          <>
            <circle r={Math.min(w, d) / 2} fill={fill} opacity={0.25} />
            {[0, 72, 144, 216, 288].map(angle => (
              <g key={angle} transform={`rotate(${angle})`}>
                <path d={`M0 0 V${d * 0.44}`} stroke={edge} strokeWidth={1.5} />
                <circle cy={d * 0.44} r={1.25} fill={edge} />
              </g>
            ))}
            <Base w={w * 0.76} d={d * 0.76} fill={fill} edge={edge} radius={4} />
            <rect x={-w * 0.36} y={-d * 0.46} width={w * 0.72} height={4} rx={2} fill={edge} />
            {[-1, 1].map(side => (
              <rect key={side} x={side * w * 0.4 - 1.5} y={-d / 4} width={3} height={d / 2} rx={1.5} fill={edge} />
            ))}
          </>
        );
      }
      return (
        <>
          <Base w={w} d={d} fill={fill} edge={edge} radius={2} />
          <rect x={-w / 2} y={-d / 2} width={w} height={Math.min(4, d / 4)} fill={darken(fill, 0.2)} stroke={edge} strokeWidth={0.4} />
          <rect
            x={-w / 2 + 2}
            y={-d / 2 + 5}
            width={w - 4}
            height={d - 7}
            rx={1.5}
            fill={lighten(fill, 0.2)}
            stroke={edge}
            strokeWidth={0.35}
          />
        </>
      );

    case 'desk':
      return (
        <>
          <Base w={w} d={d} fill={fill} edge={edge} radius={1.5} />
          <line x1={-w / 2} y1={-d / 2 + 2} x2={w / 2} y2={-d / 2 + 2} {...line} />
          <rect x={w / 2 - 15} y={-d / 2 + 4} width={12} height={d - 8} rx={1} {...line} />
          <line x1={w / 2 - 12} y1={0} x2={w / 2 - 6} y2={0} {...line} />
        </>
      );

    case 'table':
      return (
        <>
          <Base w={w} d={d} fill={fill} edge={edge} radius={1.5} />
          <rect x={-w / 2 + 3} y={-d / 2 + 3} width={w - 6} height={d - 6} rx={1} {...line} />
        </>
      );

    case 'roundTable':
      return (
        <>
          <ellipse rx={w / 2} ry={d / 2} fill={fill} stroke={edge} strokeWidth={0.6} />
          <ellipse rx={Math.max(1, w / 2 - 3)} ry={Math.max(1, d / 2 - 3)} {...line} />
        </>
      );

    case 'bookshelf': {
      const count = Math.max(3, Math.floor(w / 4));
      const slot = w / count;
      return (
        <>
          <Base w={w} d={d} fill={fill} edge={edge} radius={1} />
          {Array.from({ length: count }, (_, i) => (
            <rect
              key={i}
              x={-w / 2 + slot * i + 0.5}
              y={-d / 2 + 1.5}
              width={slot - 1}
              height={d - 3}
              fill={i % 3 === 0 ? lighten(fill, 0.45) : i % 3 === 1 ? lighten(fill, 0.2) : darken(fill, 0.12)}
              stroke={edge}
              strokeWidth={0.25}
            />
          ))}
        </>
      );
    }

    case 'dresser':
    case 'nightstand': {
      const drawers = Math.max(1, Number(item.properties.drawers) || 1);
      const slot = w / drawers;
      return (
        <>
          <Base w={w} d={d} fill={fill} edge={edge} radius={1} />
          {Array.from({ length: drawers }, (_, i) => (
            <g key={i}>
              <rect
                x={-w / 2 + slot * i + 0.8}
                y={d / 2 - Math.min(5, d / 2.5)}
                width={slot - 1.6}
                height={Math.min(4.2, d / 3)}
                rx={0.8}
                fill={lighten(fill, 0.3)}
                stroke={edge}
                strokeWidth={0.3}
              />
              <circle cx={-w / 2 + slot * (i + 0.5)} cy={d / 2 - Math.min(2.8, d / 4)} r={0.9} fill={edge} />
            </g>
          ))}
        </>
      );
    }

    case 'wardrobe':
      return (
        <>
          <Base w={w} d={d} fill={fill} edge={edge} radius={1} />
          <line x1={0} y1={-d / 2} x2={0} y2={d / 2} {...line} />
          <line x1={-w / 2 + 2} y1={d / 2 - 2} x2={w / 2 - 2} y2={d / 2 - 2} {...line} />
          <circle cx={-2.5} cy={d / 2 - 4} r={1} fill={edge} />
          <circle cx={2.5} cy={d / 2 - 4} r={1} fill={edge} />
        </>
      );

    case 'closet': {
      const doorStyle = String(item.properties.doorStyle ?? 'bifold');
      const rodInset = Math.min(6, d / 3);
      const hangers = Math.max(2, Math.floor(w / 8));
      const hangerStep = (w - 8) / Math.max(1, hangers - 1);
      return (
        <>
          <rect x={-w / 2} y={-d / 2} width={w} height={d} fill={lighten(fill, 0.25)} stroke={edge} strokeWidth={0.7} />
          {/* Hanging rod, drawn parallel to the back wall, with hangers on it. */}
          <line x1={-w / 2 + 2} y1={-d / 2 + rodInset} x2={w / 2 - 2} y2={-d / 2 + rodInset} stroke={edge} strokeWidth={0.9} />
          {Array.from({ length: hangers }, (_, i) => {
            const x = -w / 2 + 4 + i * hangerStep;
            return (
              <line
                key={i}
                x1={x}
                y1={-d / 2 + rodInset}
                x2={x}
                y2={-d / 2 + rodInset + Math.min(7, d / 3)}
                stroke={edge}
                strokeWidth={0.4}
              />
            );
          })}
          {doorStyle === 'sliding' && (
            <>
              <rect x={-w / 2} y={d / 2 - 2.4} width={w / 2} height={2.4} fill={fill} stroke={edge} strokeWidth={0.4} />
              <rect x={0} y={d / 2 - 4.8} width={w / 2} height={2.4} fill={darken(fill, 0.1)} stroke={edge} strokeWidth={0.4} />
            </>
          )}
          {doorStyle === 'bifold' &&
            [-1, 1].map((side) => (
              <path
                key={side}
                d={`M ${side * (w / 2)} ${d / 2} l ${-side * (w / 4)} ${-d / 3} l ${-side * (w / 4)} ${d / 3}`}
                fill="none"
                stroke={edge}
                strokeWidth={0.6}
              />
            ))}
          {doorStyle === 'open' && (
            <line x1={-w / 2} y1={d / 2} x2={w / 2} y2={d / 2} stroke={edge} strokeWidth={0.5} strokeDasharray="3 2.5" />
          )}
          {doorStyle === 'hinged' && (
            <>
              <rect x={-w / 2} y={d / 2 - 1.6} width={w} height={1.6} fill={fill} stroke={edge} strokeWidth={0.4} />
              <path d={`M ${-w / 2} ${d / 2 + w * 0.6} A ${w * 0.6} ${w * 0.6} 0 0 0 ${w / 2 - w} ${d / 2}`} fill="none" stroke={edge} strokeWidth={0.4} strokeDasharray="2.5 2" />
            </>
          )}
        </>
      );
    }

    case 'tableLamp':
      return (
        <>
          <circle r={w / 2} fill={lighten(fill, 0.35)} stroke={edge} strokeWidth={0.5} />
          <circle r={Math.max(1, w / 2 - 2)} fill={lighten(fill, 0.55)} stroke="none" />
          <circle r={Math.max(0.8, w / 7)} fill={darken(fill, 0.25)} />
        </>
      );

    case 'plantSmall':
      return (
        <>
          <circle r={w / 2} fill={darken(fill, 0.3)} stroke={edge} strokeWidth={0.4} />
          {[30, 150, 270].map((angle) => {
            const rad = (angle * Math.PI) / 180;
            return (
              <circle
                key={angle}
                cx={Math.cos(rad) * (w / 6)}
                cy={Math.sin(rad) * (w / 6)}
                r={w / 4}
                fill={lighten(fill, 0.25)}
                stroke={edge}
                strokeWidth={0.25}
              />
            );
          })}
        </>
      );

    case 'books': {
      const spines = Math.max(2, Math.round(w / 3.5));
      return (
        <>
          <Base w={w} d={d} fill={fill} edge={edge} radius={0.6} />
          {Array.from({ length: spines }, (_, i) => (
            <line
              key={i}
              x1={-w / 2 + ((i + 1) * w) / (spines + 1)}
              y1={-d / 2 + 0.8}
              x2={-w / 2 + ((i + 1) * w) / (spines + 1)}
              y2={d / 2 - 0.8}
              stroke={i % 2 === 0 ? lighten(fill, 0.45) : darken(fill, 0.2)}
              strokeWidth={0.9}
            />
          ))}
        </>
      );
    }

    case 'tv':
      return (
        <>
          <Base w={w} d={d} fill={fill} edge={edge} radius={0.8} />
          <rect x={-w / 2 + 1} y={-d / 2 + 0.8} width={w - 2} height={Math.max(1, d / 3)} fill={lighten(fill, 0.45)} stroke="none" />
          <rect x={-w / 8} y={d / 2 - 1.2} width={w / 4} height={1.2} fill={darken(fill, 0.25)} />
        </>
      );

    case 'rug': {
      const fringes = Math.max(2, Math.round(d / 8));
      return (
        <>
          <rect x={-w / 2} y={-d / 2} width={w} height={d} rx={2} fill={fill} fillOpacity={0.85} stroke={edge} strokeWidth={0.5} />
          <rect x={-w / 2 + 3} y={-d / 2 + 3} width={w - 6} height={d - 6} rx={1.5} stroke={edge} strokeWidth={0.4} strokeDasharray="3 2.5" fill="none" />
          {Array.from({ length: fringes }, (_, i) => {
            const y = -d / 2 + 3 + (i * (d - 6)) / (fringes - 1);
            return (
              <g key={i}>
                <line x1={-w / 2 - 1.5} y1={y} x2={-w / 2} y2={y} stroke={edge} strokeWidth={0.4} />
                <line x1={w / 2} y1={y} x2={w / 2 + 1.5} y2={y} stroke={edge} strokeWidth={0.4} />
              </g>
            );
          })}
        </>
      );
    }

    case 'plant':
      return (
        <>
          <circle r={w / 2} fill={darken(fill, 0.25)} stroke={edge} strokeWidth={0.5} />
          <circle r={w / 2 - 1.5} fill={fill} stroke="none" />
          {[0, 120, 240].map((angle) => {
            const rad = (angle * Math.PI) / 180;
            return (
              <circle
                key={angle}
                cx={Math.cos(rad) * (w / 5)}
                cy={Math.sin(rad) * (w / 5)}
                r={w / 5}
                fill={lighten(fill, 0.3)}
                stroke={edge}
                strokeWidth={0.3}
              />
            );
          })}
        </>
      );

    case 'lamp':
      return (
        <>
          <circle r={w / 2} fill={lighten(fill, 0.3)} stroke={edge} strokeWidth={0.5} />
          <line x1={-w / 2} y1={0} x2={w / 2} y2={0} {...line} />
          <line x1={0} y1={-d / 2} x2={0} y2={d / 2} {...line} />
          <circle r={Math.max(1, w / 6)} fill={darken(fill, 0.2)} />
        </>
      );

    case 'door': {
      const style = String(item.properties.style ?? 'hinged');
      const swing = String(item.properties.swing ?? 'in-left');
      const hingeLeft = swing.endsWith('left');
      const inward = swing.startsWith('in');
      const s = inward ? 1 : -1;
      // The doorway itself reads as a gap in the wall, so it takes the floor colour.
      const gap = (
        <rect x={-w / 2} y={-d / 2} width={w} height={d} fill={palette.gap} stroke={edge} strokeWidth={0.4} />
      );

      // An open doorway is just a gap with its jambs.
      if (style === 'open') {
        return (
          <>
            {gap}
            <line x1={-w / 2} y1={-d / 2} x2={-w / 2} y2={d / 2} stroke={edge} strokeWidth={0.7} />
            <line x1={w / 2} y1={-d / 2} x2={w / 2} y2={d / 2} stroke={edge} strokeWidth={0.7} />
          </>
        );
      }

      if (style === 'sliding') {
        return (
          <>
            {gap}
            <rect x={-w / 2} y={-d / 2 + 0.4} width={w / 2} height={1.6} fill={fill} stroke={edge} strokeWidth={0.4} />
            <rect x={0} y={d / 2 - 2} width={w / 2} height={1.6} fill={darken(fill, 0.12)} stroke={edge} strokeWidth={0.4} />
            <line x1={-w / 2} y1={-d / 2 - 0.6} x2={w / 2} y2={-d / 2 - 0.6} stroke={edge} strokeWidth={0.4} />
          </>
        );
      }

      if (style === 'bifold') {
        // Each half folds into two panels drawn as a shallow V into the room.
        return (
          <>
            {gap}
            {[-1, 1].map((side) => (
              <path
                key={side}
                d={`M ${side * (w / 2)} 0 l ${-side * (w / 5)} ${s * (w / 3.2)} l ${-side * (w / 5)} ${-s * (w / 3.2)}`}
                fill="none"
                stroke={edge}
                strokeWidth={0.9}
              />
            ))}
          </>
        );
      }

      if (style === 'double') {
        return (
          <>
            {gap}
            {[-1, 1].map((side) => {
              const half = w / 2;
              const hingeX = side * (w / 2);
              const sweep = side < 0 === inward ? 0 : 1;
              return (
                <g key={side}>
                  <path
                    d={`M ${hingeX} ${s * half} A ${half} ${half} 0 0 ${sweep} ${hingeX - side * half} 0`}
                    fill="none"
                    stroke={edge}
                    strokeWidth={0.4}
                    strokeDasharray="2.5 2"
                  />
                  <rect
                    x={side < 0 ? hingeX : hingeX - 1.6}
                    y={s > 0 ? 0 : s * half}
                    width={1.6}
                    height={half}
                    fill={fill}
                    stroke={edge}
                    strokeWidth={0.4}
                  />
                </g>
              );
            })}
          </>
        );
      }

      const hingeX = hingeLeft ? -w / 2 : w / 2;
      const tipY = s * w;
      const sweep = hingeLeft === inward ? 0 : 1;
      return (
        <>
          {gap}
          <path d={`M ${hingeX} ${tipY} A ${w} ${w} 0 0 ${sweep} ${-hingeX} 0`} fill="none" stroke={edge} strokeWidth={0.4} strokeDasharray="2.5 2" />
          <rect
            x={hingeLeft ? hingeX : hingeX - 1.6}
            y={s > 0 ? 0 : tipY}
            width={1.6}
            height={w}
            fill={fill}
            stroke={edge}
            strokeWidth={0.4}
          />
        </>
      );
    }

    case 'poster':
    case 'framedArt':
    case 'mirror':
    case 'wallTv':
    case 'wallSpeaker':
    case 'floatingShelf': {
      // Hung items read as a bar against the wall, with the mount height noted.
      const inner = item.type === 'mirror' ? '#eaf3f8' : lighten(fill, 0.3);
      return (
        <>
          <rect x={-w / 2} y={-d / 2} width={w} height={Math.max(1.6, d)} fill={fill} stroke={edge} strokeWidth={0.5} />
          <rect
            x={-w / 2 + 1}
            y={-d / 2 + 0.4}
            width={w - 2}
            height={Math.max(0.8, d - 0.8)}
            fill={inner}
            stroke="none"
          />
          {item.type === 'floatingShelf' &&
            [-1, 1].map((side) => (
              <line
                key={side}
                x1={side * (w / 2 - 4)}
                y1={-d / 2}
                x2={side * (w / 2 - 4)}
                y2={d / 2}
                stroke={edge}
                strokeWidth={0.4}
              />
            ))}
        </>
      );
    }

    case 'wallClock':
      return (
        <>
          <ellipse rx={w / 2} ry={Math.max(1, d / 2)} fill={fill} stroke={edge} strokeWidth={0.5} />
          <line x1={0} y1={0} x2={0} y2={-Math.max(1, d / 2) + 0.4} stroke={edge} strokeWidth={0.4} />
        </>
      );

    case 'guitar':
      return (
        <>
          <rect x={-w / 2} y={-d / 2} width={w} height={d} rx={1.5} fill={fill} stroke={edge} strokeWidth={0.5} />
          <circle cx={0} cy={0} r={Math.min(w, d) / 2.6} fill={darken(fill, 0.35)} />
          <line x1={0} y1={-d / 2} x2={0} y2={d / 2} stroke={darken(fill, 0.5)} strokeWidth={0.6} />
        </>
      );

    case 'bunkBed': {
      const lower = String(item.properties.lower ?? 'desk');
      const ladderSide = item.properties.ladder === 'left' ? -1 : 1;
      return (
        <>
          <Base w={w} d={d} fill={fill} edge={edge} radius={2} />
          {/* Top bunk outline with pillow, and what sits underneath. */}
          <rect
            x={-w / 2 + 1.5}
            y={-d / 2 + 1.5}
            width={w - 3}
            height={d - 3}
            rx={2}
            fill={lighten(fill, 0.25)}
            stroke={edge}
            strokeWidth={0.4}
          />
          <rect x={-w / 2 + 4} y={-d / 2 + 3} width={w - 8} height={12} rx={2.5} fill={lighten(fill, 0.6)} stroke={edge} strokeWidth={0.4} />
          {lower === 'desk' && (
            <>
              <rect
                x={-w / 2 + 3}
                y={d / 2 - 22}
                width={w - 6}
                height={18}
                fill="none"
                stroke={darken(fill, 0.35)}
                strokeWidth={0.5}
                strokeDasharray="3 2"
              />
              <rect x={-w / 2 + 6} y={d / 2 - 20} width={w - 12} height={9} fill={lighten('#c3a375', 0.1)} stroke={edge} strokeWidth={0.4} />
              <circle cx={-2} cy={d / 2 - 8} r={4} fill="none" stroke={edge} strokeWidth={0.4} />
            </>
          )}
          {lower === 'bed' && (
            <line x1={-w / 2 + 2} y1={d / 2 - 8} x2={w / 2 - 2} y2={d / 2 - 8} stroke={edge} strokeWidth={0.5} strokeDasharray="3 2" />
          )}
          {Array.from({ length: 4 }, (_, i) => (
            <line
              key={i}
              x1={ladderSide * (w / 2 - 1)}
              y1={d / 2 - 14 + i * 3.4}
              x2={ladderSide * (w / 2 - 9)}
              y2={d / 2 - 14 + i * 3.4}
              stroke={darken(fill, 0.4)}
              strokeWidth={0.6}
            />
          ))}
        </>
      );
    }

    case 'piano': {
      const style = String(item.properties.style ?? 'upright');
      if (style === 'keyboard' && item.properties.sharedChair) {
        return (
          <>
            {[-1, 1].map(side => <rect key={side} x={side * w * 0.27 - 0.8} y={-d / 2} width={1.6} height={d} fill="#393945" />)}
            <Base w={w} d={d * 0.78} fill={fill} edge={edge} radius={1} />
            <rect x={-w * 0.46} y={-d * 0.05} width={w * 0.92} height={d * 0.4} fill="#fff" stroke={edge} strokeWidth={0.4} />
            {Array.from({length: 51}, (_, i) => [2, 5].includes((i + 1) % 7) ? null : (
              <rect key={i} x={((i + 1) / 52 - 0.5) * w * 0.92 - 0.25} y={-d * 0.05} width={0.5} height={d * 0.24} fill="#242937" />
            ))}
          </>
        );
      }
      const keys = Math.max(6, Math.floor(w / 5));
      if (style === 'grand') {
        return (
          <>
            <path
              d={`M ${-w / 2} ${-d / 2} L ${w / 2} ${-d / 2} L ${w / 2} ${d / 6} Q ${w / 2} ${d / 2} ${0} ${d / 2} Q ${-w / 2} ${d / 2} ${-w / 2} ${d / 6} Z`}
              fill={fill}
              stroke={edge}
              strokeWidth={0.6}
            />
            <rect x={-w / 2 + 3} y={-d / 2 + 1} width={w - 6} height={7} fill="#f6f5f1" stroke={edge} strokeWidth={0.4} />
          </>
        );
      }
      return (
        <>
          <Base w={w} d={d} fill={fill} edge={edge} radius={1} />
          {style === 'upright' && !item.properties.separateBench && (
            <rect x={-w * 0.2} y={d / 2 + 10} width={w * 0.4} height={12} rx={1.5} fill={lighten(fill, 0.15)} stroke={edge} strokeWidth={0.45} />
          )}
          <rect x={-w / 2 + 2} y={d / 2 - 8} width={w - 4} height={7} fill="#f6f5f1" stroke={edge} strokeWidth={0.4} />
          {Array.from({ length: keys }, (_, i) => {
            const x = -w / 2 + 2 + ((i + 1) * (w - 4)) / (keys + 1);
            return <line key={i} x1={x} y1={d / 2 - 8} x2={x} y2={d / 2 - 1} stroke={edge} strokeWidth={0.3} />;
          })}
        </>
      );
    }

    case 'drumKit':
      return (
        <>
          <circle r={Math.min(w, d) / 3.2} cx={0} cy={d / 6} fill={fill} stroke={edge} strokeWidth={0.6} />
          <circle r={Math.min(w, d) / 8} cx={-w / 4} cy={-d / 12} fill={lighten(fill, 0.3)} stroke={edge} strokeWidth={0.4} />
          {[
            [-0.5, -0.3],
            [0.15, -0.34],
            [0.55, -0.26],
          ].map(([sx, sy], i) => (
            <circle key={i} r={Math.min(w, d) / 9} cx={sx * (w / 2)} cy={sy * d} fill={darken(fill, 0.12)} stroke={edge} strokeWidth={0.4} />
          ))}
          {[-0.85, 0.85].map((sx) => (
            <circle key={sx} r={Math.min(w, d) / 7.5} cx={sx * (w / 2)} cy={-d / 2.6} fill="none" stroke="#a58b34" strokeWidth={0.6} />
          ))}
        </>
      );

    case 'toilet':
      return (
        <>
          <rect x={-w / 2} y={-d / 2} width={w} height={7} rx={1} fill={darken(fill, 0.08)} stroke={edge} strokeWidth={0.5} />
          <ellipse cx={0} cy={d / 2 - w / 2.2} rx={w / 2.3} ry={w / 2.1} fill={fill} stroke={edge} strokeWidth={0.5} />
          <ellipse cx={0} cy={d / 2 - w / 2.2} rx={w / 3.4} ry={w / 3.1} fill="none" stroke={edge} strokeWidth={0.4} />
        </>
      );

    case 'sink': {
      const basins = w > 45 ? [-1, 1] : [0];
      return (
        <>
          <Base w={w} d={d} fill={fill} edge={edge} radius={1} />
          {basins.map((side) => (
            <g key={side}>
              <ellipse cx={side * (w / 4)} cy={0} rx={Math.min(9, w / (basins.length * 2.6))} ry={d / 3} fill={lighten(fill, 0.4)} stroke={edge} strokeWidth={0.4} />
              <line x1={side * (w / 4)} y1={-d / 2 + 1.5} x2={side * (w / 4)} y2={-d / 4} stroke={edge} strokeWidth={0.6} />
            </g>
          ))}
        </>
      );
    }

    case 'shower':
      return (
        <>
          <rect x={-w / 2} y={-d / 2} width={w} height={d} fill={lighten(fill, 0.35)} stroke={edge} strokeWidth={0.6} />
          <line x1={-w / 2} y1={-d / 2} x2={w / 2} y2={d / 2} stroke={edge} strokeWidth={0.35} />
          <line x1={-w / 2} y1={d / 2} x2={w / 2} y2={-d / 2} stroke={edge} strokeWidth={0.35} />
          <circle cx={-w / 4} cy={-d / 4} r={2.6} fill={darken(fill, 0.2)} stroke={edge} strokeWidth={0.4} />
        </>
      );

    case 'bathtub':
      return (
        <>
          <Base w={w} d={d} fill={fill} edge={edge} radius={3} />
          <rect x={-w / 2 + 3} y={-d / 2 + 3} width={w - 6} height={d - 6} rx={4} fill={lighten(fill, 0.3)} stroke={edge} strokeWidth={0.4} />
          <circle cx={-w / 2 + 7} cy={0} r={1.6} fill={darken(fill, 0.3)} />
        </>
      );

    case 'speakerStand':
      return <Base w={w} d={d} fill={lighten(fill, 0.58)} edge={edge} radius={1.2} />;

    case 'studioMonitor':
    case 'subwoofer':
      return (
        <>
          <Base w={w} d={d} fill={fill} edge={edge} radius={0.7} />
          <rect x={-w * 0.42} y={d * 0.3} width={w * 0.84} height={d * 0.12} rx={0.4} fill="#11161d" />
          <circle cx={w * 0.3} cy={d * 0.36} r={0.35} fill="#5ee1ce" />
        </>
      );

    case 'studioMic':
      return (
        <>
          <circle r={w / 2} fill="#444852" stroke={edge} strokeWidth={0.4} />
          <circle r={w * 0.34} {...line} stroke={lighten(fill, 0.5)} />
          <rect x={-w * 0.2} y={-d * 0.14} width={w * 0.4} height={d * 0.28} rx={0.6} fill={fill} />
        </>
      );

    case 'handheldMic':
      return (
        <>
          <rect x={-w / 2} y={-d * 0.29} width={w * 0.9} height={d * 0.58} rx={0.4} fill={fill} />
          <circle cx={w / 2 - d / 2} r={d / 2} fill="#b0b7bf" stroke={edge} strokeWidth={0.3} />
        </>
      );

    case 'wirelessReceiver':
    case 'audioInterface':
      return (
        <>
          <Base w={w} d={d} fill={fill} edge={edge} radius={0.6} />
          {item.type === 'audioInterface' ? (
            <>
              {[-0.37, -0.23, -0.09, 0.05].map(x => (
                <circle key={x} cx={w * x} cy={-d * 0.12} r={w * 0.05} fill="#c6d4e6" />
              ))}
              <circle cx={w * 0.28} r={w * 0.13} fill="#bec8cf" stroke={edge} strokeWidth={0.2} />
            </>
          ) : <rect x={-w * 0.32} y={-d * 0.16} width={w * 0.64} height={d * 0.32} fill="#8fdfc4" />}
        </>
      );

    case 'projector':
      return (
        <>
          <Base w={w} d={d} fill={fill} edge={edge} radius={1.5} />
          <circle r={w * 0.33} fill="#242935" />
          <circle r={w * 0.19} fill="#82b6d4" />
        </>
      );

    case 'headphones':
      return (
        <g stroke={fill} strokeWidth={w * 0.12} fill="none">
          <path d={`M ${-w * 0.4} 0 A ${w * 0.4} ${d * 0.4} 0 1 1 ${w * 0.4} 0`} />
          {[-1, 1].map(side => <ellipse key={side} cx={side * w * 0.32} cy={d * 0.1} rx={w * 0.1} ry={d * 0.24} />)}
        </g>
      );

    case 'monitor':
      return (
        <>
          <rect x={-w / 2} y={-d / 2} width={w} height={Math.max(2, d / 1.6)} fill={fill} stroke={edge} strokeWidth={0.5} />
          <rect x={-w / 2 + 1} y={-d / 2 + 0.6} width={w - 2} height={Math.max(1, d / 3)} fill={lighten(fill, 0.5)} stroke="none" />
          <rect x={-w / 6} y={d / 2 - 2} width={w / 3} height={2} fill={darken(fill, 0.2)} stroke={edge} strokeWidth={0.3} />
        </>
      );

    case 'laptop':
      return (
        <>
          <rect x={-w / 2} y={-d / 2 + d * 0.45} width={w} height={d * 0.55} rx={1} fill={fill} stroke={edge} strokeWidth={0.5} />
          <rect x={-w / 2 + 1.5} y={-d / 2 + d * 0.5} width={w - 3} height={d * 0.42} fill={lighten(fill, 0.3)} stroke="none" />
          <rect x={-w / 2} y={-d / 2} width={w} height={d * 0.4} rx={1} fill={darken(fill, 0.2)} stroke={edge} strokeWidth={0.5} />
        </>
      );

    case 'window':
      return (
        <>
          <rect x={-w / 2} y={-d / 2} width={w} height={d} fill={lighten(fill, 0.35)} stroke={edge} strokeWidth={0.4} />
          <line x1={-w / 2} y1={-d / 2 + 1.2} x2={w / 2} y2={-d / 2 + 1.2} stroke={edge} strokeWidth={0.4} />
          <line x1={-w / 2} y1={d / 2 - 1.2} x2={w / 2} y2={d / 2 - 1.2} stroke={edge} strokeWidth={0.4} />
          <line x1={0} y1={-d / 2} x2={0} y2={d / 2} stroke={edge} strokeWidth={0.4} />
        </>
      );

    default:
      return <Base w={w} d={d} fill={fill} edge={edge} radius={def.shape === 'round' ? Math.min(w, d) / 2 : 1} />;
  }
}

function Base({
  w,
  d,
  fill,
  edge,
  radius,
}: {
  w: number;
  d: number;
  fill: string;
  edge: string;
  radius: number;
}) {
  return <rect x={-w / 2} y={-d / 2} width={w} height={d} rx={radius} fill={fill} stroke={edge} strokeWidth={0.6} />;
}
