export type ViewMode = '2d' | 'split' | '3d';

export type EditorSettings = {
  /** Snap moves, rotations and resizes to a step. */
  snap: boolean;
  /** Snap step in inches. */
  step: number;
  showGrid: boolean;
  showCollisions: boolean;
};

export const DEFAULT_SETTINGS: EditorSettings = {
  snap: true,
  step: 3,
  showGrid: true,
  showCollisions: true,
};

export const SNAP_STEPS = [1, 3, 6, 12];

/** Drag payload type used between the palette and the plan. */
export const DRAG_MIME = 'application/x-room-planner-item';
