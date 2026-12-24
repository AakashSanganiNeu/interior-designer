import type { ItemSize, Mount, RoomItem, RoomItemType } from './layout';

export type ItemShape = 'rect' | 'round';

export type ItemVariant = {
  label: string;
  size: ItemSize;
  /** Extra properties applied with the preset, e.g. a bunk bed's lower level. */
  properties?: Record<string, unknown>;
};

export type ItemCategory =
  | 'Sleeping'
  | 'Seating'
  | 'Surfaces'
  | 'Storage'
  | 'Decor'
  | 'Studio'
  | 'Music'
  | 'Bathroom'
  | 'Tabletop'
  | 'On the wall'
  | 'Architecture';

export type ItemDefinition = {
  type: RoomItemType;
  label: string;
  category: ItemCategory;
  icon: string;
  shape: ItemShape;
  mount: Mount;
  /** Round items stay circular: editing width also sets depth. */
  lockAspect?: boolean;
  /** Offers a top that smaller items can be placed on. */
  surface?: boolean;
  /** May be dropped onto another item's surface instead of the floor. */
  stackable?: boolean;
  /** Wall items that cut a hole through the wall (doors and windows). */
  opening?: boolean;
  defaultSize: ItemSize;
  defaultColor: string;
  /** Optional size presets, offered in the palette and the inspector. */
  variants?: ItemVariant[];
  defaultProperties?: Record<string, unknown>;
};

const size = (width: number, depth: number, height: number): ItemSize => ({ width, depth, height });

export const CATALOG: Record<RoomItemType, ItemDefinition> = {
  // ── Sleeping ──────────────────────────────────────────────────────────────
  bed: {
    type: 'bed',
    label: 'Bed',
    category: 'Sleeping',
    icon: '🛏️',
    shape: 'rect',
    mount: 'floor',
    defaultSize: size(60, 80, 24),
    defaultColor: '#8ea9db',
    variants: [
      { label: 'Twin', size: size(38, 75, 24) },
      { label: 'Twin XL', size: size(38, 80, 24) },
      { label: 'Full', size: size(54, 75, 24) },
      { label: 'Queen', size: size(60, 80, 24) },
      { label: 'King', size: size(76, 80, 24) },
    ],
  },
  bunkBed: {
    type: 'bunkBed',
    label: 'Bunk bed',
    category: 'Sleeping',
    icon: '🪜',
    shape: 'rect',
    mount: 'floor',
    // The workstation underneath is a surface, so a monitor can stand on it.
    surface: true,
    defaultSize: size(42, 80, 68),
    defaultColor: '#7f93c4',
    defaultProperties: { lower: 'desk', ladder: 'right' },
    variants: [
      { label: 'Twin over desk', size: size(42, 80, 68), properties: { lower: 'desk' } },
      { label: 'Twin over twin', size: size(42, 80, 66), properties: { lower: 'bed' } },
      { label: 'Full over desk', size: size(57, 80, 70), properties: { lower: 'desk' } },
      { label: 'Loft (open below)', size: size(42, 80, 72), properties: { lower: 'open' } },
    ],
  },

  // ── Seating ───────────────────────────────────────────────────────────────
  sofa: {
    type: 'sofa',
    label: 'Sofa',
    category: 'Seating',
    icon: '🛋️',
    shape: 'rect',
    mount: 'floor',
    defaultSize: size(84, 36, 32),
    defaultColor: '#7fb3a4',
    variants: [
      { label: 'Loveseat', size: size(58, 34, 32) },
      { label: '3-seat', size: size(84, 36, 32) },
      { label: 'Sectional', size: size(108, 40, 32) },
    ],
  },
  armchair: {
    type: 'armchair',
    label: 'Armchair',
    category: 'Seating',
    icon: '🪑',
    shape: 'rect',
    mount: 'floor',
    defaultSize: size(34, 34, 30),
    defaultColor: '#9c8bbd',
  },
  chair: {
    type: 'chair',
    label: 'Chair',
    category: 'Seating',
    icon: '🪑',
    shape: 'rect',
    mount: 'floor',
    defaultSize: size(18, 18, 34),
    defaultColor: '#c98f6b',
  },

  // ── Surfaces ──────────────────────────────────────────────────────────────
  desk: {
    type: 'desk',
    surface: true,
    label: 'Desk',
    category: 'Surfaces',
    icon: '🖥️',
    shape: 'rect',
    mount: 'floor',
    defaultSize: size(48, 24, 30),
    defaultColor: '#c3a375',
    variants: [
      { label: 'Compact', size: size(40, 20, 30) },
      { label: 'Standard', size: size(48, 24, 30) },
      { label: 'Wide', size: size(60, 30, 30) },
      { label: 'Corner', size: size(60, 60, 30) },
    ],
  },
  table: {
    type: 'table',
    surface: true,
    label: 'Table',
    category: 'Surfaces',
    icon: '🍽️',
    shape: 'rect',
    mount: 'floor',
    defaultSize: size(60, 36, 30),
    defaultColor: '#b98a5a',
    variants: [
      { label: 'Coffee', size: size(48, 24, 18) },
      { label: 'Dining 4', size: size(60, 36, 30) },
      { label: 'Dining 6', size: size(72, 40, 30) },
    ],
  },
  roundTable: {
    type: 'roundTable',
    surface: true,
    label: 'Round table',
    category: 'Surfaces',
    icon: '⭕',
    shape: 'round',
    mount: 'floor',
    lockAspect: true,
    defaultSize: size(42, 42, 30),
    defaultColor: '#b98a5a',
    variants: [
      { label: 'Bistro 30"', size: size(30, 30, 30) },
      { label: 'Dining 42"', size: size(42, 42, 30) },
      { label: 'Dining 54"', size: size(54, 54, 30) },
    ],
  },

  // ── Storage ───────────────────────────────────────────────────────────────
  bookshelf: {
    type: 'bookshelf',
    surface: true,
    label: 'Bookshelf',
    category: 'Storage',
    icon: '📚',
    shape: 'rect',
    mount: 'floor',
    defaultSize: size(32, 12, 72),
    defaultColor: '#a2764f',
    defaultProperties: { shelves: 5 },
    variants: [
      { label: 'Low', size: size(32, 12, 36) },
      { label: 'Tall', size: size(32, 12, 72) },
      { label: 'Wide', size: size(60, 12, 72) },
    ],
  },
  dresser: {
    type: 'dresser',
    surface: true,
    label: 'Dresser',
    category: 'Storage',
    icon: '🗄️',
    shape: 'rect',
    mount: 'floor',
    defaultSize: size(60, 18, 32),
    defaultColor: '#9a7a5c',
    defaultProperties: { drawers: 3 },
  },
  nightstand: {
    type: 'nightstand',
    surface: true,
    label: 'Nightstand',
    category: 'Storage',
    icon: '🛎️',
    shape: 'rect',
    mount: 'floor',
    defaultSize: size(18, 16, 24),
    defaultColor: '#9a7a5c',
    defaultProperties: { drawers: 1 },
  },
  wardrobe: {
    type: 'wardrobe',
    surface: true,
    label: 'Wardrobe',
    category: 'Storage',
    icon: '🚪',
    shape: 'rect',
    mount: 'floor',
    defaultSize: size(48, 24, 78),
    defaultColor: '#8b6f52',
  },
  closet: {
    type: 'closet',
    label: 'Closet unit',
    category: 'Storage',
    icon: '🧥',
    shape: 'rect',
    mount: 'floor',
    defaultSize: size(48, 24, 84),
    defaultColor: '#d8d3c7',
    defaultProperties: { doorStyle: 'bifold', rodHeight: 66, shelf: true },
    variants: [
      { label: 'Reach-in 4′', size: size(48, 24, 84) },
      { label: 'Reach-in 6′', size: size(72, 24, 84) },
      { label: 'Walk-in', size: size(60, 60, 84) },
      { label: 'Nook 3′', size: size(36, 22, 84) },
    ],
  },

  // ── Decor and floor electronics ───────────────────────────────────────────
  tv: {
    type: 'tv',
    stackable: true,
    label: 'TV on a stand',
    category: 'Decor',
    icon: '📺',
    shape: 'rect',
    mount: 'floor',
    defaultSize: size(48, 6, 28),
    defaultColor: '#4a4f5a',
    variants: [
      { label: '43"', size: size(38, 6, 24) },
      { label: '55"', size: size(48, 6, 28) },
      { label: '65"', size: size(57, 7, 33) },
    ],
  },
  rug: {
    type: 'rug',
    label: 'Rug',
    category: 'Decor',
    icon: '🟫',
    shape: 'rect',
    mount: 'floor',
    defaultSize: size(96, 60, 1),
    defaultColor: '#d9a3a3',
    variants: [
      { label: '5×8', size: size(96, 60, 1) },
      { label: '8×10', size: size(120, 96, 1) },
      { label: 'Runner', size: size(96, 30, 1) },
    ],
  },
  plant: {
    type: 'plant',
    label: 'Plant',
    category: 'Decor',
    icon: '🪴',
    shape: 'round',
    mount: 'floor',
    lockAspect: true,
    defaultSize: size(20, 20, 48),
    defaultColor: '#6fa96b',
  },
  lamp: {
    type: 'lamp',
    label: 'Floor lamp',
    category: 'Decor',
    icon: '💡',
    shape: 'round',
    mount: 'floor',
    lockAspect: true,
    defaultSize: size(14, 14, 60),
    defaultColor: '#e2c96b',
  },
  floorSpeaker: {
    type: 'floorSpeaker',
    label: 'Floor speaker',
    category: 'Decor',
    icon: '🔈',
    shape: 'rect',
    mount: 'floor',
    defaultSize: size(12, 14, 40),
    defaultColor: '#3f434c',
  },

  // ── Music ─────────────────────────────────────────────────────────────────
  speakerStand: {
    type: 'speakerStand', label: 'Speaker stand', category: 'Studio', icon: '🔊',
    shape: 'rect', mount: 'floor', surface: true,
    defaultSize: size(14, 14, 36), defaultColor: '#585e67',
  },
  studioMonitor: {
    type: 'studioMonitor', label: 'Kali LP-6 V2', category: 'Studio', icon: '🔊',
    shape: 'rect', mount: 'floor', stackable: true,
    defaultSize: size(8.75, 10.25, 14.125), defaultColor: '#303642',
  },
  subwoofer: {
    type: 'subwoofer', label: 'Kali WS-6.2', category: 'Studio', icon: '🔈',
    shape: 'rect', mount: 'floor',
    defaultSize: size(12.2, 11, 14.5), defaultColor: '#363943',
  },
  audioInterface: {
    type: 'audioInterface', label: 'SSL 12 interface', category: 'Studio', icon: '🎛️',
    shape: 'rect', mount: 'floor', stackable: true,
    defaultSize: size(11.3, 6.1, 2.31), defaultColor: '#424853',
  },
  studioMic: {
    type: 'studioMic', label: 'Mic with stand', category: 'Studio', icon: '🎙️',
    shape: 'round', mount: 'floor', lockAspect: true, stackable: true,
    defaultSize: size(8, 8, 18), defaultColor: '#9c9da3',
  },
  wirelessReceiver: {
    type: 'wirelessReceiver', label: 'Shure GLXD4+', category: 'Studio', icon: '📡',
    shape: 'rect', mount: 'floor', stackable: true,
    defaultSize: size(7.2, 4.8, 7.3), defaultColor: '#384550',
  },
  handheldMic: {
    type: 'handheldMic', label: 'Wireless mic', category: 'Studio', icon: '🎤',
    shape: 'rect', mount: 'floor', stackable: true,
    defaultSize: size(9.7, 2.2, 2.2), defaultColor: '#4a505b',
  },
  projector: {
    type: 'projector', label: 'Portable projector', category: 'Studio', icon: '📽️',
    shape: 'rect', mount: 'floor', stackable: true,
    defaultSize: size(5.12, 7.54, 8.31), defaultColor: '#e3ded3',
  },
  pianoBench: {
    type: 'pianoBench',
    label: 'Piano bench',
    category: 'Music',
    icon: '🎹',
    shape: 'rect',
    mount: 'floor',
    defaultSize: size(20.4, 12, 19.5),
    defaultColor: '#454955',
  },
  piano: {
    type: 'piano',
    surface: true,
    label: 'Piano',
    category: 'Music',
    icon: '🎹',
    shape: 'rect',
    mount: 'floor',
    defaultSize: size(58, 26, 50),
    defaultColor: '#2e3138',
    defaultProperties: { style: 'upright' },
    variants: [
      { label: 'Upright', size: size(58, 26, 50), properties: { style: 'upright' } },
      { label: 'Keyboard', size: size(53, 14, 30), properties: { style: 'keyboard' } },
      { label: 'Baby grand', size: size(60, 74, 40), properties: { style: 'grand' } },
    ],
  },
  drumKit: {
    type: 'drumKit',
    label: 'Drum kit',
    category: 'Music',
    icon: '🥁',
    shape: 'rect',
    mount: 'floor',
    defaultSize: size(60, 54, 48),
    defaultColor: '#b7472a',
    variants: [
      { label: '4-piece', size: size(54, 48, 46) },
      { label: '5-piece', size: size(60, 54, 48) },
      { label: 'Electronic', size: size(48, 40, 44) },
    ],
  },
  amp: {
    type: 'amp',
    surface: true,
    label: 'Amp',
    category: 'Music',
    icon: '🔊',
    shape: 'rect',
    mount: 'floor',
    defaultSize: size(24, 14, 20),
    defaultColor: '#33363c',
  },

  // ── Bathroom ──────────────────────────────────────────────────────────────
  toilet: {
    type: 'toilet',
    label: 'Toilet',
    category: 'Bathroom',
    icon: '🚽',
    shape: 'rect',
    mount: 'floor',
    defaultSize: size(20, 28, 30),
    defaultColor: '#f2f4f7',
  },
  sink: {
    type: 'sink',
    surface: true,
    label: 'Sink / vanity',
    category: 'Bathroom',
    icon: '🚰',
    shape: 'rect',
    mount: 'floor',
    defaultSize: size(30, 20, 34),
    defaultColor: '#e9edf2',
    variants: [
      { label: 'Pedestal', size: size(22, 18, 34) },
      { label: 'Vanity 30"', size: size(30, 20, 34) },
      { label: 'Double 60"', size: size(60, 21, 34) },
    ],
  },
  shower: {
    type: 'shower',
    label: 'Shower',
    category: 'Bathroom',
    icon: '🚿',
    shape: 'rect',
    mount: 'floor',
    defaultSize: size(36, 36, 84),
    defaultColor: '#cfe3ec',
    variants: [
      { label: 'Square 36"', size: size(36, 36, 84) },
      { label: 'Corner 32"', size: size(32, 32, 84) },
      { label: 'Walk-in 60"', size: size(60, 34, 84) },
    ],
  },
  bathtub: {
    type: 'bathtub',
    label: 'Bathtub',
    category: 'Bathroom',
    icon: '🛁',
    shape: 'rect',
    mount: 'floor',
    defaultSize: size(60, 30, 22),
    defaultColor: '#f0f4f8',
  },

  // ── Things that stand on other things ─────────────────────────────────────
  tableLamp: {
    type: 'tableLamp',
    stackable: true,
    label: 'Table lamp',
    category: 'Tabletop',
    icon: '🕯',
    shape: 'round',
    mount: 'floor',
    lockAspect: true,
    defaultSize: size(12, 12, 20),
    defaultColor: '#e2c96b',
  },
  plantSmall: {
    type: 'plantSmall',
    stackable: true,
    label: 'Small plant',
    category: 'Tabletop',
    icon: '🌱',
    shape: 'round',
    mount: 'floor',
    lockAspect: true,
    defaultSize: size(10, 10, 14),
    defaultColor: '#6fa96b',
  },
  books: {
    type: 'books',
    stackable: true,
    label: 'Books',
    category: 'Tabletop',
    icon: '📕',
    shape: 'rect',
    mount: 'floor',
    defaultSize: size(11, 7, 9),
    defaultColor: '#a2764f',
    variants: [
      { label: 'Small stack', size: size(8, 6, 5) },
      { label: 'Tall stack', size: size(11, 7, 9) },
      { label: 'Row', size: size(18, 8, 10) },
    ],
  },
  laptop: {
    type: 'laptop',
    stackable: true,
    label: 'Laptop',
    category: 'Tabletop',
    icon: '💻',
    shape: 'rect',
    mount: 'floor',
    defaultSize: size(13, 10, 8),
    defaultColor: '#5b6068',
  },
  monitor: {
    type: 'monitor',
    stackable: true,
    label: 'Monitor',
    category: 'Tabletop',
    icon: '🖥',
    shape: 'rect',
    mount: 'floor',
    defaultSize: size(24, 8, 20),
    defaultColor: '#3c4048',
    variants: [
      { label: '24"', size: size(21, 8, 18) },
      { label: '27"', size: size(24, 8, 20) },
      { label: 'Ultrawide 34"', size: size(32, 9, 18) },
    ],
  },
  speaker: {
    type: 'speaker',
    stackable: true,
    label: 'Desk speaker',
    category: 'Tabletop',
    icon: '🔉',
    shape: 'rect',
    mount: 'floor',
    defaultSize: size(6, 6, 10),
    defaultColor: '#43474f',
  },
  printer: {
    type: 'printer',
    stackable: true,
    label: 'Printer',
    category: 'Tabletop',
    icon: '🖨',
    shape: 'rect',
    mount: 'floor',
    defaultSize: size(16, 14, 10),
    defaultColor: '#8e939c',
  },
  gameConsole: {
    type: 'gameConsole',
    stackable: true,
    label: 'Game console',
    category: 'Tabletop',
    icon: '🎮',
    shape: 'rect',
    mount: 'floor',
    defaultSize: size(12, 9, 4),
    defaultColor: '#2f333a',
  },
  mug: {
    type: 'mug',
    stackable: true,
    label: 'Mug',
    category: 'Tabletop',
    icon: '☕',
    shape: 'round',
    mount: 'floor',
    lockAspect: true,
    defaultSize: size(4, 4, 4),
    defaultColor: '#e7e2d8',
  },
  vase: {
    type: 'vase',
    stackable: true,
    label: 'Vase',
    category: 'Tabletop',
    icon: '🏺',
    shape: 'round',
    mount: 'floor',
    lockAspect: true,
    defaultSize: size(6, 6, 12),
    defaultColor: '#a9b7c6',
  },
  photoFrame: {
    type: 'photoFrame',
    stackable: true,
    label: 'Photo frame',
    category: 'Tabletop',
    icon: '🖼',
    shape: 'rect',
    mount: 'floor',
    defaultSize: size(7, 3, 9),
    defaultColor: '#c8a06a',
  },
  deskClock: {
    type: 'deskClock',
    stackable: true,
    label: 'Desk clock',
    category: 'Tabletop',
    icon: '⏰',
    shape: 'rect',
    mount: 'floor',
    defaultSize: size(5, 3, 5),
    defaultColor: '#b8452f',
  },
  headphones: {
    type: 'headphones',
    stackable: true,
    label: 'Headphones',
    category: 'Tabletop',
    icon: '🎧',
    shape: 'round',
    mount: 'floor',
    lockAspect: true,
    defaultSize: size(8, 8, 10),
    defaultColor: '#3a3e45',
  },

  pillar: {
    type: 'pillar',
    label: 'Pillar',
    category: 'Architecture',
    icon: '▧',
    shape: 'rect',
    mount: 'floor',
    defaultSize: size(12, 12, 96),
    defaultColor: '#8994a7',
  },

  // ── Fixed to a wall ───────────────────────────────────────────────────────
  door: {
    type: 'door',
    label: 'Door',
    category: 'Architecture',
    icon: '🚪',
    shape: 'rect',
    mount: 'wall',
    opening: true,
    defaultSize: size(32, 5, 80),
    defaultColor: '#c8ccd6',
    defaultProperties: { style: 'hinged', swing: 'in-left' },
    variants: [
      { label: 'Doorway 36"', size: size(36, 5, 84), properties: { style: 'open' } },
      { label: 'Wide opening', size: size(60, 5, 84), properties: { style: 'open' } },
      { label: 'Single 30"', size: size(30, 5, 80), properties: { style: 'hinged' } },
      { label: 'Single 36"', size: size(36, 5, 80), properties: { style: 'hinged' } },
      { label: 'Bifold 48"', size: size(48, 5, 80), properties: { style: 'bifold' } },
      { label: 'Sliding 60"', size: size(60, 5, 80), properties: { style: 'sliding' } },
      { label: 'Double 60"', size: size(60, 5, 80), properties: { style: 'double' } },
    ],
  },
  window: {
    type: 'window',
    label: 'Window',
    category: 'Architecture',
    icon: '🪟',
    shape: 'rect',
    mount: 'wall',
    opening: true,
    defaultSize: size(36, 5, 48),
    defaultColor: '#9ed2e6',
    defaultProperties: { sillHeight: 32 },
    variants: [
      { label: 'Standard', size: size(36, 5, 48) },
      { label: 'Wide', size: size(72, 5, 48) },
      { label: 'Picture', size: size(96, 5, 60) },
    ],
  },
  poster: {
    type: 'poster',
    label: 'Poster',
    category: 'On the wall',
    icon: '📄',
    shape: 'rect',
    mount: 'wall',
    defaultSize: size(24, 0.5, 36),
    defaultColor: '#dc8a5c',
    defaultProperties: { mountHeight: 60 },
    variants: [
      { label: 'Small 18×24', size: size(18, 0.5, 24) },
      { label: 'Standard 24×36', size: size(24, 0.5, 36) },
      { label: 'Large 27×40', size: size(27, 0.5, 40) },
      { label: 'Landscape 36×24', size: size(36, 0.5, 24) },
    ],
  },
  framedArt: {
    type: 'framedArt',
    label: 'Framed art',
    category: 'On the wall',
    icon: '🖼️',
    shape: 'rect',
    mount: 'wall',
    defaultSize: size(30, 1.5, 22),
    defaultColor: '#9c8bbd',
    defaultProperties: { mountHeight: 60 },
    variants: [
      { label: 'Portrait', size: size(20, 1.5, 28) },
      { label: 'Landscape', size: size(30, 1.5, 22) },
      { label: 'Gallery pair', size: size(44, 1.5, 22) },
    ],
  },
  mirror: {
    type: 'mirror',
    label: 'Mirror',
    category: 'On the wall',
    icon: '🪞',
    shape: 'rect',
    mount: 'wall',
    defaultSize: size(24, 1.5, 36),
    defaultColor: '#cfe0ea',
    defaultProperties: { mountHeight: 54 },
  },
  wallClock: {
    type: 'wallClock',
    label: 'Wall clock',
    category: 'On the wall',
    icon: '🕰',
    shape: 'round',
    mount: 'wall',
    lockAspect: true,
    defaultSize: size(12, 2, 12),
    defaultColor: '#e7e2d8',
    defaultProperties: { mountHeight: 66 },
  },
  guitar: {
    type: 'guitar',
    label: 'Guitar on a hook',
    category: 'On the wall',
    icon: '🎸',
    shape: 'rect',
    mount: 'wall',
    defaultSize: size(14, 5, 40),
    defaultColor: '#c2703a',
    defaultProperties: { mountHeight: 48 },
    variants: [
      { label: 'Acoustic', size: size(16, 6, 41) },
      { label: 'Electric', size: size(13, 4, 39) },
      { label: 'Bass', size: size(13, 4, 46) },
    ],
  },
  floatingShelf: {
    type: 'floatingShelf',
    surface: true,
    label: 'Floating shelf',
    category: 'On the wall',
    icon: '🪵',
    shape: 'rect',
    mount: 'wall',
    defaultSize: size(36, 9, 2),
    defaultColor: '#a2764f',
    defaultProperties: { mountHeight: 48 },
    variants: [
      { label: 'Short 24"', size: size(24, 8, 2) },
      { label: 'Standard 36"', size: size(36, 9, 2) },
      { label: 'Long 48"', size: size(48, 10, 2) },
    ],
  },
  wallTv: {
    type: 'wallTv',
    label: 'TV on the wall',
    category: 'On the wall',
    icon: '📺',
    shape: 'rect',
    mount: 'wall',
    defaultSize: size(48, 3, 28),
    defaultColor: '#31353c',
    defaultProperties: { mountHeight: 48 },
    variants: [
      { label: '43"', size: size(38, 3, 22) },
      { label: '55"', size: size(48, 3, 28) },
      { label: '65"', size: size(57, 3, 33) },
      { label: '75"', size: size(66, 3, 38) },
    ],
  },
  wallSpeaker: {
    type: 'wallSpeaker',
    label: 'Wall speaker',
    category: 'On the wall',
    icon: '🔈',
    shape: 'rect',
    mount: 'wall',
    defaultSize: size(8, 5, 10),
    defaultColor: '#3f434c',
    defaultProperties: { mountHeight: 78 },
  },
};

export const CATEGORY_ORDER: ItemCategory[] = [
  'Sleeping',
  'Seating',
  'Surfaces',
  'Storage',
  'Decor',
  'Studio',
  'Music',
  'Bathroom',
  'Tabletop',
  'On the wall',
  'Architecture',
];

export function definitionFor(type: RoomItemType): ItemDefinition {
  return CATALOG[type];
}

/** Wall items that hang on the inner face instead of cutting through the wall. */
export function isWallDecor(type: RoomItemType): boolean {
  const def = CATALOG[type];
  return def.mount === 'wall' && !def.opening;
}

/**
 * Height of the top an item offers to things standing on it. Bunk beds hand back
 * their workstation height, and wall shelves the height they are hung at.
 */
export function surfaceHeightFor(item: RoomItem): number {
  const def = CATALOG[item.type];
  if (!def.surface) return 0;
  if (item.type === 'bunkBed') {
    return item.properties.lower === 'desk' ? 30 : item.size.height;
  }
  if (def.mount === 'wall') return Number(item.properties.mountHeight ?? 48);
  return item.size.height;
}

/** Palette swatches offered for every item, plus each item's own default. */
export const COLOR_SWATCHES = [
  '#8ea9db',
  '#7fb3a4',
  '#9c8bbd',
  '#c98f6b',
  '#b98a5a',
  '#d9a3a3',
  '#6fa96b',
  '#e2c96b',
  '#4a4f5a',
  '#c8ccd6',
];

let counter = 0;

export function newItemId(): string {
  counter += 1;
  return `item-${Date.now().toString(36)}-${counter.toString(36)}`;
}

export function createItem(
  type: RoomItemType,
  position: { x: number; y: number },
  overrides: Partial<Pick<RoomItem, 'size' | 'rotation' | 'color' | 'label' | 'properties' | 'support'>> = {},
): RoomItem {
  const def = CATALOG[type];
  return {
    id: newItemId(),
    type,
    label: overrides.label ?? def.label,
    position,
    size: { ...(overrides.size ?? def.defaultSize) },
    rotation: overrides.rotation ?? 0,
    color: overrides.color ?? def.defaultColor,
    properties: { ...(def.defaultProperties ?? {}), ...(overrides.properties ?? {}) },
    support: overrides.support ?? null,
  };
}
