import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ExtensionInspector, ItemInspector } from './components/ItemInspector';
import { ItemPalette } from './components/ItemPalette';
import { RoomEditor2D } from './components/RoomEditor2D';
import { Toolbar } from './components/Toolbar';
import { definitionFor } from './models/catalog';
import type { ItemVariant } from './models/catalog';
import { createRoom } from './models/room';
import type { RoomItemType, Vec2 } from './models/room';
import { createSampleRoom } from './models/sample';
import {
  activePlan,
  addPlan,
  duplicatePlan,
  loadLibrary,
  makePlan,
  removePlan,
  saveLibrary,
  uniquePlanName,
  withActiveRoom,
} from './state/plans';
import type { PlanLibrary } from './state/plans';
import { loadSettings, saveSettings } from './state/settings';
import type { EditorSettings, ViewMode } from './state/settings';
import { planPalette, resolveTheme } from './styles/theme';
import type { ThemeName } from './styles/theme';
import { useRoomStore } from './state/roomStore';
import { collidingItemIds } from './utils/geometry';
import { deserializeRoom, downloadRoom } from './utils/serialization';

// three.js is a large dependency, so the 3D view arrives in its own chunk.
const RoomViewer3D = lazy(() =>
  import('./components/RoomViewer3D').then((module) => ({ default: module.RoomViewer3D })),
);

const initialLibrary = loadLibrary();

export default function App() {
  const [library, setLibrary] = useState<PlanLibrary>(initialLibrary);
  const { state, actions, selectedItem, selectedExtension, canUndo, canRedo } = useRoomStore(
    activePlan(initialLibrary).room,
  );
  const { room, selectedId } = state;
  const [settings, setSettings] = useState<EditorSettings>(loadSettings);
  const [viewMode, setViewMode] = useState<ViewMode>('split');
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
        const next = withActiveRoom(current, room);
        saveLibrary(next);
        return next;
      });
    }, 400);
    return () => window.clearTimeout(timer);
  }, [room]);

  /**
   * Every plan switch folds the in-progress room back into the library first,
   * so nothing is lost, then loads whichever plan `mutate` made active.
   */
  const switchPlan = useCallback(
    (mutate: (saved: PlanLibrary) => PlanLibrary, message?: string) => {
      const next = mutate(withActiveRoom(library, room));
      saveLibrary(next);
      setLibrary(next);
      actions.hydrate(activePlan(next).room);
      if (message) showNotice('info', message);
    },
    [actions, library, room, showNotice],
  );

  const collisions = useMemo(() => collidingItemIds(room), [room]);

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
        const { room: imported, warnings } = deserializeRoom(text);
        switchPlan(
          (saved) => addPlan(saved, makePlan(uniquePlanName(saved.plans, imported.name), imported)),
          warnings.length
            ? `Imported “${imported.name}” with ${warnings.length} problem${warnings.length === 1 ? '' : 's'}.`
            : `Imported “${imported.name}” as a new plan — ${imported.items.length} items.`,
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
        actions.selectExtension(null);
        return;
      }
      if (state.selectedExtensionId && (event.key === 'Delete' || event.key === 'Backspace')) {
        event.preventDefault();
        actions.deleteExtension(state.selectedExtensionId);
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
  }, [actions, selectedId, state.selectedExtensionId, settings.snap, settings.step]);

  const showPlan = viewMode !== '3d';
  const show3d = viewMode !== '2d';

  return (
    <div className="app">
      <Toolbar
        room={room}
        settings={settings}
        viewMode={viewMode}
        canUndo={canUndo}
        canRedo={canRedo}
        itemCount={room.items.length}
        collisionCount={collisions.size}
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
            (saved) => addPlan(saved, makePlan(uniquePlanName(saved.plans, 'Untitled plan'), createRoom())),
            'Started a new plan.',
          )
        }
        onDuplicatePlan={() =>
          switchPlan((saved) => duplicatePlan(saved, saved.activeId), 'Duplicated this plan.')
        }
        onDeletePlan={() => switchPlan((saved) => removePlan(saved, saved.activeId), 'Plan deleted.')}
        onRoomChange={actions.updateRoom}
        onSettingsChange={(patch) => setSettings((current) => ({ ...current, ...patch }))}
        onViewModeChange={setViewMode}
        onUndo={actions.undo}
        onRedo={actions.redo}
        onExport={() => downloadRoom(room)}
        onImport={handleImport}
        onLoadSample={() => {
          actions.hydrate(createSampleRoom());
          showNotice('info', 'Loaded the sample bedroom.');
        }}
        onClearItems={() => actions.clearItems()}
      />

      <main className={`workspace workspace--${viewMode}`}>
        <ItemPalette
          onAdd={(type, variant) => addItem(type, variant)}
          onAddExtension={actions.addExtension}
          paintColor={paintColor}
          onPaintColorChange={setPaintColor}
        />

        <div className="stage">
          {showPlan && (
            <RoomEditor2D
              room={room}
              selectedId={selectedId}
              selectedExtensionId={state.selectedExtensionId}
              settings={settings}
              palette={palette}
              onSelect={actions.select}
              onSelectExtension={actions.selectExtension}
              onCheckpoint={actions.checkpoint}
              onMove={(id, position, hostId) => actions.placeItem(id, position, hostId, true)}
              onRotate={(id, rotation) => actions.updateItem(id, { rotation }, true)}
              onResize={(id, size) => actions.updateItem(id, { size }, true)}
              onAdd={(type, position, hostId) => addItem(type, undefined, position, hostId)}
              onSlideExtension={(id, along) => actions.updateExtension(id, { along }, true)}
            />
          )}
          {show3d && (
            <Suspense fallback={<div className="viewer3d viewer3d--loading">Preparing the 3D view…</div>}>
              <RoomViewer3D
                room={room}
                selectedId={selectedId}
                onSelect={actions.select}
                theme={theme}
                depthEffects={settings.depthEffects}
              />
            </Suspense>
          )}
        </div>

        {selectedExtension ? (
          <ExtensionInspector
            extension={selectedExtension}
            room={room}
            onUpdate={actions.updateExtension}
            onDelete={actions.deleteExtension}
          />
        ) : (
          <ItemInspector
            item={selectedItem}
            room={room}
            onUpdate={actions.updateItem}
            onCheckpoint={actions.checkpoint}
            onDelete={actions.deleteItem}
            onDuplicate={actions.duplicateItem}
            onPlaceOnFloor={(id) => {
              const item = room.items.find((candidate) => candidate.id === id);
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
