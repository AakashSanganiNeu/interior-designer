import { useRef } from 'react';
import { bedroomOptions, standardBedroom } from '../models/bedroom';
import type { BedroomOption } from '../models/bedroom';
import { SPACE_LIMITS, clamp } from '../models/layout';
import type { Layout } from '../models/layout';
import { describeEdited } from '../state/plans';
import type { Plan } from '../state/plans';
import { SNAP_STEPS } from '../state/settings';
import type { EditorSettings, ViewMode } from '../state/settings';
import type { ThemeMode } from '../styles/theme';

type Props = {
  layout: Layout;
  settings: EditorSettings;
  viewMode: ViewMode;
  canUndo: boolean;
  canRedo: boolean;
  itemCount: number;
  spaceCount: number;
  collisionCount: number;
  overlapCount: number;
  plans: Plan[];
  activePlanId: string;
  onSelectPlan: (id: string) => void;
  chairControls: React.ReactNode;
  onBedroom: (option: BedroomOption) => void;
  bedroomOnly: boolean;
  onBedroomOnly: (enabled: boolean) => void;
  onNewPlan: () => void;
  onDuplicatePlan: () => void;
  onDeletePlan: () => void;
  onLayoutChange: (patch: Partial<Pick<Layout, 'name' | 'defaultHeight'>>) => void;
  onSettingsChange: (patch: Partial<EditorSettings>) => void;
  onViewModeChange: (mode: ViewMode) => void;
  onUndo: () => void;
  onRedo: () => void;
  onExport: () => void;
  onImport: (file: File) => void;
  onLoadSample: () => void;
  onClearItems: () => void;
};

export function Toolbar({
  layout,
  settings,
  viewMode,
  canUndo,
  canRedo,
  itemCount,
  spaceCount,
  collisionCount,
  overlapCount,
  plans,
  activePlanId,
  onSelectPlan,
  chairControls,
  onBedroom,
  bedroomOnly,
  onBedroomOnly,
  onNewPlan,
  onDuplicatePlan,
  onDeletePlan,
  onLayoutChange,
  onSettingsChange,
  onViewModeChange,
  onUndo,
  onRedo,
  onExport,
  onImport,
  onLoadSample,
  onClearItems,
}: Props) {
  const options = Object.keys(bedroomOptions) as BedroomOption[];
  const bedroomOption = (key: BedroomOption) => {
    const id = 'bedroom-' + key;
    return <option key={id} value={id}>{plans.find(plan => plan.id === id)?.name ?? bedroomOptions[key]}</option>;
  };
  const otherPlans = plans.filter(plan => !options.some(key => plan.id === 'bedroom-' + key));
  const fileRef = useRef<HTMLInputElement | null>(null);

  return (
    <header className="toolbar">
      <div className="toolbar__row">
        <div className="toolbar__brand">
          <span className="toolbar__mark" aria-hidden="true">
            ▦
          </span>
          <input
            className="toolbar__name"
            type="text"
            value={layout.name}
            aria-label="Plan name"
            onChange={(event) => onLayoutChange({ name: event.target.value })}
          />
        </div>

        <div className="toolbar__group" role="group" aria-label="Plans">
          <select
            className="toolbar__plans"
            aria-label="Open plan"
            value={activePlanId}
            onChange={(event) => {
              const id = event.target.value;
              const option = options.find(key => id === 'bedroom-' + key);
              if (option) onBedroom(option);
              else onSelectPlan(id);
            }}
          >
            <optgroup label="Recommended layout">
              {bedroomOption(standardBedroom)}
            </optgroup>
            <optgroup label="Other bedroom layouts">
              {options.filter(key => key !== standardBedroom).map(bedroomOption)}
            </optgroup>
            {otherPlans.length > 0 && (
              <optgroup label="Saved plans">
                {otherPlans.map(plan => (
                  <option key={plan.id} value={plan.id}>
                    {plan.name} · {plan.layout.spaces.length} rooms · {describeEdited(plan.updatedAt)}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          <button type="button" onClick={onNewPlan} title="Start a new, empty plan">
            + New plan
          </button>
          <button type="button" onClick={onDuplicatePlan} title="Copy this plan">
            Duplicate
          </button>
          <button
            type="button"
            className="danger"
            onClick={onDeletePlan}
            disabled={plans.length <= 1}
            title={plans.length <= 1 ? 'The last plan cannot be deleted' : 'Delete this plan'}
          >
            Delete plan
          </button>
        </div>

        <div className="toolbar__group" role="group" aria-label="View">
          {layout.spaces.length > 1 && layout.spaces.some(room => room.kind === 'bedroom') && (
            <select aria-label="Rooms in view" value={bedroomOnly ? 'bedroom' : 'all'}
              onChange={event => onBedroomOnly(event.target.value === 'bedroom')}>
              <option value="bedroom">Bedroom only</option>
              <option value="all">All rooms</option>
            </select>
          )}
          <div className="segmented">
            {(['2d', 'split', '3d'] as ViewMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                className={viewMode === mode ? 'is-active' : undefined}
                onClick={() => onViewModeChange(mode)}
              >
                {mode === '2d' ? 'Plan' : mode === '3d' ? '3D' : 'Both'}
              </button>
            ))}
          </div>
        </div>

        <div className="toolbar__group" role="group" aria-label="Appearance">
          <div className="segmented segmented--icons">
            {(
              [
                { mode: 'light', glyph: '☀', label: 'Light theme', title: 'Light theme' },
                { mode: 'dark', glyph: '☾', label: 'Dark theme', title: 'Dark theme' },
                { mode: 'system', glyph: 'A', label: 'System theme', title: 'Follow the system theme' },
              ] as { mode: ThemeMode; glyph: string; label: string; title: string }[]
            ).map((entry) => (
              <button
                key={entry.mode}
                type="button"
                className={settings.theme === entry.mode ? 'is-active' : undefined}
                onClick={() => onSettingsChange({ theme: entry.mode })}
                title={entry.title}
                aria-label={entry.label}
                aria-pressed={settings.theme === entry.mode}
              >
                {entry.glyph}
              </button>
            ))}
          </div>
        </div>

        {chairControls}
        <div className="toolbar__status">
          {spaceCount} room{spaceCount === 1 ? '' : 's'} · {itemCount} item{itemCount === 1 ? '' : 's'}
          {overlapCount > 0 && <span className="toolbar__warn">· {overlapCount} rooms overlap</span>}
          {collisionCount > 0 && <span className="toolbar__warn">· {collisionCount} clashing</span>}
        </div>
      </div>

      <div className="toolbar__row">
        <div className="toolbar__group" role="group" aria-label="New rooms">
          <FeetInches
            label="New room ceiling"
            value={layout.defaultHeight}
            min={SPACE_LIMITS.minHeight}
            max={SPACE_LIMITS.maxHeight}
            onChange={(defaultHeight) => onLayoutChange({ defaultHeight })}
          />
        </div>

        <div className="toolbar__group" role="group" aria-label="Editing aids">
          <label className="toggle">
            <input
              type="checkbox"
              checked={settings.snap}
              onChange={(event) => onSettingsChange({ snap: event.target.checked })}
            />
            Snap
          </label>
          <select
            aria-label="Snap step"
            value={settings.step}
            disabled={!settings.snap}
            onChange={(event) => onSettingsChange({ step: Number(event.target.value) })}
          >
            {SNAP_STEPS.map((step) => (
              <option key={step} value={step}>
                {step}″
              </option>
            ))}
          </select>
          <label className="toggle">
            <input
              type="checkbox"
              checked={settings.showGrid}
              onChange={(event) => onSettingsChange({ showGrid: event.target.checked })}
            />
            Grid
          </label>
          <label className="toggle">
            <input
              type="checkbox"
              checked={settings.showCollisions}
              onChange={(event) => onSettingsChange({ showCollisions: event.target.checked })}
            />
            Clashes
          </label>
          <label className="toggle" title="Ambient occlusion and soft shadows in the 3D view">
            <input
              type="checkbox"
              checked={settings.depthEffects}
              onChange={(event) => onSettingsChange({ depthEffects: event.target.checked })}
            />
            Depth
          </label>
        </div>

        <div className="toolbar__group toolbar__group--actions">
          <button type="button" onClick={onUndo} disabled={!canUndo} title="Undo (⌘Z)">
            ↶
          </button>
          <button type="button" onClick={onRedo} disabled={!canRedo} title="Redo (⇧⌘Z)">
            ↷
          </button>
          <button type="button" onClick={onExport}>
            Export
          </button>
          <button type="button" onClick={() => fileRef.current?.click()}>
            Import
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) onImport(file);
              event.target.value = '';
            }}
          />
          <button type="button" onClick={onLoadSample}>
            Sample
          </button>
          <button type="button" className="danger" disabled={itemCount === 0} onClick={() => onClearItems()}>
            {bedroomOnly ? 'Clear all rooms' : 'Clear'}
          </button>
        </div>
      </div>
    </header>
  );
}

function FeetInches({
  label,
  value,
  min = SPACE_LIMITS.minSide,
  max = SPACE_LIMITS.maxSide,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  onChange: (inches: number) => void;
}) {
  const feet = Math.floor(value / 12);
  const inches = Math.round((value - feet * 12) * 10) / 10;

  const commit = (nextFeet: number, nextInches: number) => {
    const total = clamp(nextFeet * 12 + nextInches, min, max);
    onChange(total);
  };

  return (
    <label className="dimfield">
      <span>{label}</span>
      <span className="dimfield__inputs">
        <input
          type="number"
          value={feet}
          min={0}
          max={Math.floor(max / 12)}
          onChange={(event) => commit(Number(event.target.value) || 0, inches)}
          aria-label={`${label} feet`}
        />
        <em>ft</em>
        <input
          type="number"
          value={inches}
          min={0}
          max={11.5}
          step={0.5}
          onChange={(event) => commit(feet, Number(event.target.value) || 0)}
          aria-label={`${label} inches`}
        />
        <em>in</em>
      </span>
    </label>
  );
}
