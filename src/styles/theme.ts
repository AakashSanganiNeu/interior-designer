/**
 * Colours that cannot live in CSS. SVG presentation attributes do not accept
 * `var()`, and three.js needs plain values, so the plan and the 3D scene read
 * their palettes from here while the surrounding chrome is styled in CSS.
 */

export type ThemeName = 'light' | 'dark';
export type ThemeMode = ThemeName | 'system';

/** Floors are tinted by what the room is for. */
export type FloorKind =
  | 'living'
  | 'bedroom'
  | 'kitchen'
  | 'bathroom'
  | 'closet'
  | 'hallway'
  | 'office'
  | 'other';

export type PlanPalette = {
  floor: Record<FloorKind, string>;
  /** Fill of the wall band drawn around every region. */
  wall: string;
  gridMinor: string;
  gridMajor: string;
  ruler: string;
  rulerInk: string;
  dimensionInk: string;
  /** Selection and handle colour. */
  accent: string;
  danger: string;
  handleFill: string;
  labelFill: string;
  labelStroke: string;
  labelInk: string;
  labelInkMuted: string;
  doorLeaf: string;
  doorLine: string;
  gap: string;
  /** Backdrop behind the sheet, matching the pane's own background. */
  paper: string;
};

export type ScenePalette = {
  background: string;
  ground: string;
  wall: string;
  ceiling: string;
  floor: Record<FloorKind, string>;
  /** Fog as a multiple of the plan's radius, so big plans stay legible. */
  fogNear: number;
  fogFar: number;
  sunColor: string;
  sunIntensity: number;
  skyColor: string;
  groundLightColor: string;
  hemiIntensity: number;
  ambient: number;
  envIntensity: number;
  exposure: number;
  /** Multiplier for lamp shades and their point lights. */
  lampGain: number;
  frame: string;
  outline: string;
};

const LIGHT_PLAN: PlanPalette = {
  floor: {
    living: '#fbfaf7',
    bedroom: '#faf7f2',
    kitchen: '#f2f4f1',
    bathroom: '#eef4f6',
    closet: '#f4f1ea',
    hallway: '#f8f7f4',
    office: '#f7f8fa',
    other: '#f9f8f5',
  },
  wall: '#b9bfd0',
  gridMinor: '#e6e3dc',
  gridMajor: '#d6d2c8',
  ruler: '#9aa1b4',
  rulerInk: '#7c8397',
  dimensionInk: '#5c6376',
  accent: '#2f6df6',
  danger: '#d94f4f',
  handleFill: '#ffffff',
  labelFill: '#ffffff',
  labelStroke: '#dfe2e9',
  labelInk: '#2f6df6',
  labelInkMuted: '#6b7386',
  doorLeaf: '#d7dbe4',
  doorLine: '#9aa1b4',
  /** Fill for the gap a doorway leaves in a wall. */
  gap: '#fbfaf7',
  paper: '#eceef4',
};

const DARK_PLAN: PlanPalette = {
  floor: {
    living: '#262b35',
    bedroom: '#2a2a33',
    kitchen: '#262f30',
    bathroom: '#243038',
    closet: '#2b3038',
    hallway: '#2a2e37',
    office: '#252b36',
    other: '#2a2f38',
  },
  wall: '#5a6274',
  gridMinor: '#2f3540',
  gridMajor: '#3a4150',
  ruler: '#6f7789',
  rulerInk: '#8b93a7',
  dimensionInk: '#a3abbe',
  accent: '#6b9bff',
  danger: '#ff7a7a',
  handleFill: '#1b1f27',
  labelFill: '#1b1f27',
  labelStroke: '#3a4150',
  labelInk: '#8fb4ff',
  labelInkMuted: '#98a1b5',
  doorLeaf: '#3d4453',
  doorLine: '#6f7789',
  gap: '#262b35',
  paper: '#171a20',
};

const LIGHT_SCENE: ScenePalette = {
  background: '#dfe5ee',
  ground: '#d3d8e1',
  wall: '#e3e0d7',
  ceiling: '#ebe9e3',
  floor: {
    living: '#c3ae92',
    bedroom: '#c6b096',
    kitchen: '#c2c6bd',
    bathroom: '#b9c6cc',
    closet: '#bcab93',
    hallway: '#c6b79f',
    office: '#bfb49d',
    other: '#c5b49b',
  },
  fogNear: 4.5,
  fogFar: 16,
  sunColor: '#fff4e2',
  sunIntensity: 1.85,
  skyColor: '#dfe8ff',
  groundLightColor: '#b9b2a5',
  hemiIntensity: 0.5,
  ambient: 0.06,
  envIntensity: 0.45,
  exposure: 0.95,
  lampGain: 1,
  frame: '#f4f4f2',
  outline: '#2f6df6',
};

const DARK_SCENE: ScenePalette = {
  background: '#0f1217',
  ground: '#14181f',
  wall: '#3a3f4a',
  ceiling: '#2c313a',
  floor: {
    living: '#4a3f33',
    bedroom: '#4b3e30',
    kitchen: '#3a3f3c',
    bathroom: '#333d44',
    closet: '#463d33',
    hallway: '#443a30',
    office: '#3f3a33',
    other: '#443b31',
  },
  fogNear: 2.8,
  fogFar: 9,
  // A cool, low moonlight, so the warm lamps inside do the real lighting.
  sunColor: '#b9caff',
  sunIntensity: 0.5,
  skyColor: '#2e3950',
  groundLightColor: '#14161a',
  hemiIntensity: 0.65,
  ambient: 0.16,
  envIntensity: 0.32,
  exposure: 1.15,
  lampGain: 3.4,
  frame: '#4b5160',
  outline: '#7aa7ff',
};

export const PLAN_PALETTES: Record<ThemeName, PlanPalette> = { light: LIGHT_PLAN, dark: DARK_PLAN };
export const SCENE_PALETTES: Record<ThemeName, ScenePalette> = { light: LIGHT_SCENE, dark: DARK_SCENE };

export function planPalette(theme: ThemeName): PlanPalette {
  return PLAN_PALETTES[theme];
}

export function scenePalette(theme: ThemeName): ScenePalette {
  return SCENE_PALETTES[theme];
}

/** Resolves `system` against the OS preference at call time. */
export function resolveTheme(mode: ThemeMode): ThemeName {
  if (mode !== 'system') return mode;
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}
