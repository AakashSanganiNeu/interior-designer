import { benchClearance, bedroomView, listeningTriangle, rightAisle, studioChairPositions } from '../models/bedroom';
import { definitionFor } from '../models/catalog';
import type { Layout, Vec2 } from '../models/layout';
import { boundsOf, footprintOf, formatInches } from '../utils/geometry';

type Props = {
  layout: Layout;
  onSelect: (id: string) => void;
  guides: boolean;
  onGuides: (show: boolean) => void;
};

export function StudioGuide({ layout, onSelect, guides, onGuides }: Props) {
  const view = bedroomView(layout);
  const room = view.spaces[0];
  const triangle = listeningTriangle(view);
  const compact = view.items.some(item => item.type === 'studioMonitor' &&
    view.items.some(host => host.id === item.support?.hostId && host.type === 'desk'));
  const bed = view.items.find(item => item.type === 'bed');
  const aisle = rightAisle(view)?.distance;
  const pillar = view.items.find(item => item.type === 'pillar');
  const shared = view.items.find(item => item.type === 'piano' && item.properties.sharedChair);
  const pianoByWindow = shared?.rotation === 270;
  const bench = view.items.find(item => item.type === 'pianoBench');
  const clearance = benchClearance(view);
  const chair = view.items.find(item => item.type === 'chair');
  const desk = view.items.find(item => item.type === 'desk');
  const bedBox = bed && boundsOf(footprintOf(bed));
  const deskBox = desk && boundsOf(footprintOf(desk));
  const distanceToBed = (box: typeof deskBox) => bedBox && box && Math.hypot(
    Math.max(0, bedBox.minX - box.maxX, box.minX - bedBox.maxX),
    Math.max(0, bedBox.minY - box.maxY, box.minY - bedBox.maxY),
  );
  const gap = distanceToBed(deskBox);
  const chairGap = chair && distanceToBed(boundsOf(footprintOf(chair)));
  const gear = view.items.filter(item =>
    definitionFor(item.type).category === 'Studio' || item.type === 'headphones' || item === bench,
  );
  return (
    <section className="panel studio" aria-label="Bedroom setup">
      <header className="panel__header">
        <h2>Bedroom studio</h2>
        <span className="inspector__badge">{Math.round(room.width * room.depth / 144)} ft²</span>
      </header>
      <dl className="stats">
        <div><dt>Inside walls</dt><dd>{formatInches(room.width)} × {formatInches(room.depth)}</dd></div>
        {aisle !== undefined && <div><dt>Right aisle</dt><dd>{formatInches(aisle)}</dd></div>}
        {pillar && <div><dt>Corner pillar</dt><dd>{formatInches(pillar.size.width)} × {formatInches(pillar.size.depth)}</dd></div>}
        {gap !== undefined && <div><dt>Desk to bed · approx.</dt><dd>{formatInches(gap)}</dd></div>}
        {clearance && <div><dt>Behind piano bench</dt><dd>{formatInches(clearance.bottom - clearance.top)}</dd></div>}
        {triangle && <div><dt>Speaker centres</dt><dd>{formatInches(triangle.separation)}</dd></div>}
      </dl>
      {triangle && (
        <div className="studio__listen">
          <label className="toggle">
            <input type="checkbox" checked={guides} onChange={event => onGuides(event.target.checked)} />
            Show plan guides
          </label>
          {pillar && chair ? (
            <>
              {chairGap !== undefined && <p>Chair to bed · <strong>{Math.round(chairGap * 10) / 10}″</strong></p>}
              <p>{pianoByWindow
                ? 'Piano turns the chair toward the window. Mix keeps the chair just left of the blue listening point to clear the bed.'
                : shared
                ? 'Park clears the path around the bed. Choose Piano to turn the chair toward the keys, Work for the laptops or Mix for the blue listening point.'
                : 'Park the chair to walk through. Mix moves it to the blue dot between the bed and piano bench.'}</p>
            </>
          ) : <p>Work at the desk, then roll back to the dot to mix. Match tweeter height to your seated ears and aim both speakers at the dot.</p>}
        </div>
      )}
      {pillar ? (
        <p>{shared
          ? 'The bed runs along the entry wall. Both displays stay off the window wall. Keep the folding chair in the closet and roll the desk chair over to play.'
          : bed?.rotation === 0 && desk?.rotation === 180 && bench
          ? 'The headboard sits against the entry wall. The turn between the foot of the bed and the desk corner is tight. Mark it out on the floor before moving the bed.'
          : view.items.some(item => item.type === 'piano' && item.properties.separateBench)
          ? 'The keys face the open floor. The bench moves independently. Park the desk chair before playing, then slide the bench to suit your reach.'
          : bed?.rotation === 90 && desk?.rotation === 180
          ? 'Both displays face away from the bottom wall. The piano ends exactly at the window opening. Check the trim, window swing and bench space before moving it.'
          : bed?.rotation === 90
          ? 'The pillows sit beside the entry and the foot faces the window. Both screens are horizontal in front of the window. Check that you can open it and reach the latch.'
          : bed?.rotation === 270
          ? 'Both displays stay horizontal. The bed runs parallel to the entry wall. Keep the headboard below the 32″ window sill and check window access.'
          : 'Both displays stay horizontal. The bed runs beside the window with the headboard on the solid wall. Approach it from the open centre.'}</p>
      ) : (
        <p>This earlier version predates the corner pillar. Choose Defaults 3–9 or Window side to include it.</p>
      )}
      {!pillar && <p>{compact
        ? 'Use pivot arms for two portrait displays. Verify the panels are about 14″ wide when turned. If they cannot rotate, choose Wide monitors.'
        : 'Both screens stay horizontal. The speaker stands narrow the gap beside the desk.'}</p>}
      <div>
        <h3>Equipment · select to edit</h3>
        {gear.map(item => {
          const host = view.items.find(candidate => candidate.id === item.support?.hostId);
          return (
            <button type="button" key={item.id} className="studio__row" onClick={() => onSelect(item.id)}>
              <span><i style={{ background: item.color }} />{item.label}</span>
              <small>{host?.type === 'speakerStand' ? 'Stand' : host?.label ?? 'Floor'}</small>
            </button>
          );
        })}
      </div>
      <div className="studio__notes">
        <h3>Setup notes</h3>
        {shared && (
          <details open>
            <summary>Walkthrough measurements</summary>
            {pianoByWindow
              ? <p>The keyboard sits below the window. Check that the music rest clears the blinds and you can reach the latch. Keep the 60″ desk between the two speaker stands.</p>
              : compact
              ? <p>The 78″ × 25″ desktop is a proposed upgrade from 60″. Check the base, load capacity and space for cables before buying.</p>
              : <p>Keep your 60″ desk and move the drawer cart to the closet. Pull the stand beside the bookshelf 5″ closer to you than the window-side stand. Aim both speakers at the blue dot. In Mix, the chair clears the bed and piano by about 1″ each, so check the caster base first.</p>}
            <p>The room and openings follow the JSON. Check the blinds, door trim, chair base (26″ assumed), X-stand (18″ deep) and drawer cart (10½″ wide) with a tape measure. The guitar needs a suitable wall hook.</p>
          </details>
        )}
        <details>
          <summary>Recording &amp; wireless</summary>
          <p>The 8″ circles include tabletop bases. Bring one mic to the desk on a boom for vocals. Use headphones while tracking. Both condensers have space if you keep both.</p>
          <p>Run the Shure receiver cable along the wall. Test wireless reception with the computer on. The Xvive U3C is an alternative for a condenser.</p>
        </details>
        <details>
          <summary>Speaker stands &amp; bass</summary>
          <p>{compact
            ? 'Use low isolation pads angled toward your ears. Check the desk load rating and leave room for cables behind the monitors.'
            : 'Allow a 14″ square for each adjustable stand. The desk and stands span 88″ together. Check baseboards and leg clearance before ordering.'}</p>
          <p>{pianoByWindow
            ? 'The sub sits between the piano and the plant. Check cable clearance and leave space on both sides for the drivers.'
            : shared
            ? 'The sub sits behind the keyboard between the pillar and bed. Check rear cable clearance and leave both side drivers open. Test for rattles at the keyboard and listen from Mix.'
            : 'Start with the sub near the desk. Test bass at the listening position and move it along that wall if needed. Keep both side drivers clear.'}</p>
        </details>
        <details>
          <summary>Ceiling cinema</summary>
          <p>Turn off the bedside lamp and tilt the portable GV50 toward a clear ceiling above the bed. Check for a fan or light fixture. Test the image size and focus from the nightstand.</p>
        </details>
        <details>
          <summary>Doors &amp; storage</summary>
          <p>The plan uses the 50″ closet opening. The file also shows an overlapping 30″ closet door and a 21″ bathroom opening. Verify their sizes. Check both door swings, especially the bathroom door near the vanity.</p>
          <p>{pillar ? 'Two floor lamps are stored in the closet.' : 'One floor lamp is stored in the closet.'} The SSL and new mics replace the Scarlett and AT2020. Export includes all three rooms.</p>
        </details>
      </div>
    </section>
  );
}


export function ChairControls({ layout, onMove }: {
  layout: Layout;
  onMove: (id: string, position: Vec2, rotation: number) => void;
}) {
  const view = bedroomView(layout);
  const desk = view.items.find(item => item.type === 'desk');
  const chair = view.items.find(item => item.type === 'chair');
  if (!desk || !chair || !view.items.some(item => item.type === 'pillar')) return null;
  const positions = studioChairPositions(desk, view);
  return (
    <div className="segmented studio__positions" role="group" aria-label="Chair position">
      <span>Chair</span>
      {Object.entries(positions).map(([name, target]) => {
        if (!target) return null;
        const keyboard = view.items.find(item => item.type === 'piano' && item.properties.sharedChair);
        const facing = name === 'Piano' && keyboard ? keyboard : desk;
        const rotation = keyboard ? (facing.rotation + 180) % 360 : chair.rotation;
        const active = rotation === chair.rotation && Math.hypot(target.x - chair.position.x, target.y - chair.position.y) < 0.1;
        return (
          <button key={name} type="button" aria-pressed={active}
            className={active ? 'is-active' : undefined}
            onClick={() => onMove(chair.id, target, rotation)}>
            {name}
          </button>
        );
      })}
    </div>
  );
}
