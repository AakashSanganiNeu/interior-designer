import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ItemInspector, SpaceInspector } from './components/ItemInspector';
import { ItemPalette } from './components/ItemPalette';
import { PlanEditor2D } from './components/PlanEditor2D';
import { ChairControls, StudioGuide } from './components/StudioGuide';
import { Toolbar } from './components/Toolbar';
import { bedroomView, hasBedroomPreset } from './models/bedroom';
import { definitionFor } from './models/catalog';
import type { ItemVariant } from './models/catalog';
import { createLayout } from './models/layout';
import type { RoomItemType, Vec2 } from './models/layout';
import { createSampleLayout } from './models/sample';
import {
  activePlan,
  addPlan,
  duplicatePlan,
  loadLibrary,
  makePlan,
  openBedroom,
  removePlan,
  saveLibrary,
  uniquePlanName,
  withActiveLayout,
} from './state/plans';
import type { PlanLibrary } from './state/plans';
import { loadSettings, saveSettings } from './state/settings';
import type { EditorSettings, ViewMode } from './state/settings';
import { planPalette, resolveTheme } from './styles/theme';
import type { ThemeName } from './styles/theme';
import { useLayoutStore } from './state/layoutStore';
import { collidingItemIds, overlappingSpaceIds } from './utils/geometry';
import { deserializeLayout, downloadLayout } from './utils/serialization';

// three.js is a large dependency, so the 3D view arrives in its own chunk.
const PlanViewer3D = lazy(() =>
  import('./components/PlanViewer3D').then((module) => ({ default: module.PlanViewer3D })),
);

const initialLibrary = loadLibrary();

export default function App() {
  const [library, setLibrary] = useState<PlanLibrary>(initialLibrary);
  const { state, actions, selectedItem, selectedSpace, canUndo, canRedo } = useLayoutStore(
    activePlan(initialLibrary).layout,
  );
  const { layout, selectedId } = state;
  const [settings, setSettings] = useState<EditorSettings>(loadSettings);
  const [viewMode, setViewMode] = useState<ViewMode>(hasBedroomPreset(layout) ? '2d' : 'split');
  const [guides, setGuides] = useState(true);
  const [focusBedroom, setFocusBedroom] = useState(() => hasBedroomPreset(layout));
  const bedroomOnly = focusBedroom && layout.spaces.length > 1 && layout.spaces.some(room => room.kind === 'bedroom');
  const visible = useMemo(() => bedroomOnly ? bedroomView(layout) : layout, [bedroomOnly, layout]);
  const changeFocus = (enabled: boolean) => {
    actions.select(null);
    actions.selectSpace(null);
    setFocusBedroom(enabled);
  };
  const [paintColor, setPaintColor] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'info' | 'error'; text: string } | null>(null);
  const noticeTimer = useRef<number | null>(null);

  const theme = useResolvedTheme(settings.theme);
  const palette = useMemo(() => planPalette(theme), [theme]);

  // Preferences are remembered per browser, separately from the plans.
  useEffect(() => saveSettings(settings), [settings]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const showNotice = useCallback((tone: 'info' | 'error', text: string) => {
    setNotice({ tone, text });
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 4500);
  }, []);

  useEffect(() => () => {
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
  }, []);

  // Autosave the open plan, debounced so dragging does not hammer localStorage.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setLibrary((current) => {
        const next = withActiveLayout(current, layout);
        saveLibrary(next);
        return next;
      });
    }, 400);
    return () => window.clearTimeout(timer);
  }, [layout]);

  /**
   * Every plan switch folds the in-progress room back into the library first,
   * so nothing is lost, then loads whichever plan `mutate` made active.
   */
  const switchPlan = useCallback(
    (mutate: (saved: PlanLibrary) => PlanLibrary, message?: string) => {
      const next = mutate(withActiveLayout(library, layout));
      saveLibrary(next);
      setLibrary(next);
      const target = activePlan(next).layout;
      actions.hydrate(target);
      setFocusBedroom(hasBedroomPreset(target));
      if (hasBedroomPreset(target) && !hasBedroomPreset(layout)) setViewMode('2d');
      if (message) showNotice('info', message);
    },
    [actions, library, layout, showNotice],
  );

  const collisions = useMemo(() => collidingItemIds(visible), [visible]);
  const overlaps = useMemo(() => overlappingSpaceIds(visible), [visible]);

  const addItem = useCallback(
    (type: RoomItemType, variant?: ItemVariant, position?: Vec2, hostId?: string | null) => {
      actions.addItem(
        type,
        position,
        {
          ...(variant
            ? { size: variant.size, label: `${variant.label} ${definitionFor(type).label.toLowerCase()}` }
            : {}),
          ...(paintColor ? { color: paintColor } : {}),
        },
        hostId,
      );
    },
    [actions, paintColor],
  );

  /** Imports land in a new plan so the open one is never overwritten. */
  const handleImport = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const { layout: imported, warnings } = deserializeLayout(text);
        switchPlan(
          (saved) => addPlan(saved, makePlan(uniquePlanName(saved.plans, imported.name), imported)),
          warnings.length
            ? `Imported “${imported.name}” with ${warnings.length} problem${warnings.length === 1 ? '' : 's'}.`
            : `Imported “${imported.name}” as a new plan — ${imported.spaces.length} rooms.`,
        );
      } catch (cause) {
        showNotice('error', cause instanceof Error ? cause.message : 'That file could not be read.');
      }
    },
    [showNotice, switchPlan],
  );

  // Keyboard shortcuts. Typing in a field always wins.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;

      const mod = event.metaKey || event.ctrlKey;
      if (mod && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) actions.redo();
        else actions.undo();
        return;
      }
      if (mod && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        actions.redo();
        return;
      }
      if (mod && event.key.toLowerCase() === 'd') {
        if (!selectedId) return;
        event.preventDefault();
        actions.duplicateItem(selectedId);
        return;
      }
      if (event.key === 'Escape') {
        actions.select(null);
        actions.selectSpace(null);
        return;
      }
      if (state.selectedSpaceId && (event.key === 'Delete' || event.key === 'Backspace')) {
        event.preventDefault();
        actions.deleteSpace(state.selectedSpaceId);
        return;
      }
      if (['1', '2', '3'].includes(event.key)) {
        setViewMode(event.key === '1' ? '2d' : event.key === '2' ? 'split' : '3d');
        return;
      }
      if (!selectedId) return;

      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        actions.deleteItem(selectedId);
        return;
      }
      if (event.key.toLowerCase() === 'r') {
        event.preventDefault();
        actions.rotateItem(selectedId, event.shiftKey ? -15 : 15);
        return;
      }
      const step = (settings.snap ? settings.step : 1) * (event.shiftKey ? 4 : 1);
      const nudges: Record<string, Vec2> = {
        ArrowUp: { x: 0, y: -step },
        ArrowDown: { x: 0, y: step },
        ArrowLeft: { x: -step, y: 0 },
        ArrowRight: { x: step, y: 0 },
      };
      const delta = nudges[event.key];
      if (delta) {
        event.preventDefault();
        actions.nudgeItem(selectedId, delta);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [actions, selectedId, state.selectedSpaceId, settings.snap, settings.step]);

  const studio = hasBedroomPreset(layout) && layout.items.some(item => item.id.startsWith('studio-'));
  const showPlan = viewMode !== '3d';
  const show3d = viewMode !== '2d';

  return (
    <div className="app">
      <Toolbar
        layout={layout}
        settings={settings}
        viewMode={viewMode}
        canUndo={canUndo}
        canRedo={canRedo}
        itemCount={visible.items.length}
        spaceCount={visible.spaces.length}
        bedroomOnly={bedroomOnly}
        chairControls={studio && (
          <ChairControls layout={layout} onMove={(id, position, rotation) => actions.updateItem(id, { position, rotation })} />
        )}
        onBedroomOnly={changeFocus}
        onBedroom={option => switchPlan(saved => openBedroom(saved, option))}
        collisionCount={collisions.size}
        overlapCount={overlaps.size}
        plans={library.plans}
        activePlanId={library.activeId}
        onSelectPlan={(id) =>
          switchPlan(
            (saved) => ({ ...saved, activeId: id }),
            `Opened “${library.plans.find((plan) => plan.id === id)?.name ?? 'plan'}”.`,
          )
        }
        onNewPlan={() =>
          switchPlan(
            (saved) => addPlan(saved, makePlan(uniquePlanName(saved.plans, 'Untitled plan'), createLayout())),
            'Started a new plan.',
          )
        }
        onDuplicatePlan={() =>
          switchPlan((saved) => duplicatePlan(saved, saved.activeId), 'Duplicated this plan.')
        }
        onDeletePlan={() => switchPlan((saved) => removePlan(saved, saved.activeId), 'Plan deleted.')}
        onLayoutChange={actions.updateLayout}
        onSettingsChange={(patch) => setSettings((current) => ({ ...current, ...patch }))}
        onViewModeChange={setViewMode}
        onUndo={actions.undo}
        onRedo={actions.redo}
        onExport={() => downloadLayout(layout)}
        onImport={handleImport}
        onLoadSample={() => {
          switchPlan(
            saved => addPlan(saved, makePlan(uniquePlanName(saved.plans, 'Apartment'), createSampleLayout())),
            'Opened the sample apartment as a new plan.',
          );
        }}
        onClearItems={() => {
          if (!bedroomOnly || window.confirm('Remove all items, including items in hidden rooms?')) actions.clearItems();
        }}
      />

      <main className={`workspace workspace--${viewMode}`}>
        <ItemPalette
          onAdd={(type, variant) => {
            const room = visible.spaces[0];
            addItem(type, variant, { x: room.x + room.width / 2, y: room.y + room.depth / 2 });
          }}
          onAddSpace={kind => {
            setFocusBedroom(false);
            actions.addSpace(kind);
          }}
          paintColor={paintColor}
          onPaintColorChange={setPaintColor}
        />

        <div className="stage" key={library.activeId + String(bedroomOnly)}>
          {showPlan && (
            <PlanEditor2D
              layout={visible}
              selectedId={selectedId}
              selectedSpaceId={state.selectedSpaceId}
              studioGuides={studio && guides}
              settings={settings}
              palette={palette}
              onSelect={actions.select}
              onSelectSpace={actions.selectSpace}
              onCheckpoint={actions.checkpoint}
              onMove={(id, position, hostId) => actions.placeItem(id, position, hostId, true)}
              onRotate={(id, rotation) => actions.updateItem(id, { rotation }, true)}
              onResize={(id, size) => actions.updateItem(id, { size }, true)}
              onAdd={(type, position, hostId) => addItem(type, undefined, position, hostId)}
              onMoveSpace={(id, position) => actions.moveSpace(id, position, true)}
              onResizeSpace={(id, size) => actions.updateSpace(id, size, true)}
            />
          )}
          {show3d && (
            <Suspense fallback={<div className="viewer3d viewer3d--loading">Preparing the 3D view…</div>}>
              <PlanViewer3D
                layout={visible}
                selectedId={selectedId}
                onSelect={actions.select}
                theme={theme}
                depthEffects={settings.depthEffects}
              />
            </Suspense>
          )}
        </div>

        {studio && !selectedItem && !selectedSpace ? (
          <StudioGuide
            layout={layout}
            onSelect={actions.select}
            guides={guides}
            onGuides={setGuides}
          />
        ) : selectedSpace ? (
          <SpaceInspector
            space={selectedSpace}
            onClose={() => actions.selectSpace(null)}
            layout={layout}
            onUpdate={actions.updateSpace}
            onDelete={actions.deleteSpace}
            onDuplicate={id => {
              setFocusBedroom(false);
              actions.duplicateSpace(id);
            }}
          />
        ) : (
          <ItemInspector
            item={selectedItem}
            layout={visible}
            onClose={() => actions.select(null)}
            onUpdate={actions.updateItem}
            onCheckpoint={actions.checkpoint}
            onDelete={actions.deleteItem}
            onDuplicate={actions.duplicateItem}
            onPlaceOnFloor={(id) => {
              const item = layout.items.find((candidate) => candidate.id === id);
              if (item) actions.placeItem(id, item.position, null);
            }}
          />
        )}
      </main>

      {notice && <div className={`notice notice--${notice.tone}`}>{notice.text}</div>}
    </div>
  );
}

/** Resolves the theme preference, following the OS while set to `system`. */
function useResolvedTheme(mode: EditorSettings['theme']): ThemeName {
  const [resolved, setResolved] = useState<ThemeName>(() => resolveTheme(mode));

  useEffect(() => {
    setResolved(resolveTheme(mode));
    if (mode !== 'system') return;
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setResolved(resolveTheme('system'));
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, [mode]);

  return resolved;
}
