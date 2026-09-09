import type { ThemeMode } from '../styles/theme';

export type ViewMode = '2d' | 'split' | '3d';

export type EditorSettings = {
  /** Snap moves, rotations and resizes to a step. */
  snap: boolean;
  /** Snap step in inches. */
  step: number;
  showGrid: boolean;
  showCollisions: boolean;
  /** Light, dark, or follow the operating system. */
  theme: ThemeMode;
  /** Ambient occlusion and soft shadows in the 3D view. */
  depthEffects: boolean;
};

export const DEFAULT_SETTINGS: EditorSettings = {
  snap: true,
  step: 3,
  showGrid: true,
  showCollisions: true,
  theme: 'system',
  depthEffects: true,
};

export const SNAP_STEPS = [1, 3, 6, 12];

/** Drag payload type used between the palette and the plan. */
export const DRAG_MIME = 'application/x-room-planner-item';

const SETTINGS_KEY = 'room-planner:settings:v1';

/** Preferences are per-browser, not part of a plan, so they live on their own. */
export function loadSettings(): EditorSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return DEFAULT_SETTINGS;
    const stored = parsed as Partial<EditorSettings>;
    return {
      snap: typeof stored.snap === 'boolean' ? stored.snap : DEFAULT_SETTINGS.snap,
      step: SNAP_STEPS.includes(Number(stored.step)) ? Number(stored.step) : DEFAULT_SETTINGS.step,
      showGrid: typeof stored.showGrid === 'boolean' ? stored.showGrid : DEFAULT_SETTINGS.showGrid,
      showCollisions:
        typeof stored.showCollisions === 'boolean' ? stored.showCollisions : DEFAULT_SETTINGS.showCollisions,
      theme:
        stored.theme === 'light' || stored.theme === 'dark' || stored.theme === 'system'
          ? stored.theme
          : DEFAULT_SETTINGS.theme,
      depthEffects:
        typeof stored.depthEffects === 'boolean' ? stored.depthEffects : DEFAULT_SETTINGS.depthEffects,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: EditorSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Private browsing or a full quota: preferences just will not persist.
  }
}
