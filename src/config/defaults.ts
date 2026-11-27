export enum AppMode {
  SCATTER = 'SCATTER', // 星空散开（张开手掌）
  TREE = 'TREE',       // 圣诞树聚合（握拳）
  RING = 'RING',       // 3D 环形相册（比耶 / 剪刀手）
  FOCUS = 'FOCUS',     // 单图聚焦（捏合）
}

export enum GestureType {
  NONE = 'NONE',
  OPEN_PALM = 'OPEN_PALM',
  CLOSED_FIST = 'CLOSED_FIST',
  VICTORY = 'VICTORY',
  PINCH = 'PINCH',
}

export const MODE_LABELS: Record<AppMode, string> = {
  [AppMode.SCATTER]: '星空散开',
  [AppMode.TREE]: '圣诞树',
  [AppMode.RING]: '3D 环形相册',
  [AppMode.FOCUS]: '单图聚焦',
};

export const GESTURE_LABELS: Record<GestureType, string> = {
  [GestureType.NONE]: '未检测到手势',
  [GestureType.OPEN_PALM]: '张开手掌 · 星空散开',
  [GestureType.CLOSED_FIST]: '握拳 · 聚合圣诞树',
  [GestureType.VICTORY]: '比耶 · 环形相册',
  [GestureType.PINCH]: '捏合 · 单图聚焦 / 张开再捏切下张',
};

export interface ParticleColorPreset {
  id: string;
  name: string;
  treePrimaryColor: string;
  treeAccentColor: string;
  treeGoldColor: string;
}

export const PARTICLE_COLOR_PRESETS: ParticleColorPreset[] = [
  {
    id: 'aurora-emerald',
    name: '极光翡翠',
    treePrimaryColor: '#1ad99b',
    treeAccentColor: '#ff4d73',
    treeGoldColor: '#ffd166',
  },
  {
    id: 'classic-crimson',
    name: '经典红金',
    treePrimaryColor: '#16a34a',
    treeAccentColor: '#ef4444',
    treeGoldColor: '#fbbf24',
  },
  {
    id: 'frozen-crystal',
    name: '冰雪幻蓝',
    treePrimaryColor: '#38bdf8',
    treeAccentColor: '#a78bfa',
    treeGoldColor: '#e0f2fe',
  },
  {
    id: 'sakura-champagne',
    name: '樱粉香槟',
    treePrimaryColor: '#f472b6',
    treeAccentColor: '#fb7185',
    treeGoldColor: '#fde68a',
  },
  {
    id: 'gilded-starlight',
    name: '鎏金星夜',
    treePrimaryColor: '#f59e0b',
    treeAccentColor: '#fb923c',
    treeGoldColor: '#fef08a',
  },
];

export type PhotoFramePresetId = 'metal' | 'wood' | 'stainless';

export interface PhotoFramePreset {
  id: PhotoFramePresetId;
  name: string;
  photoFrameColor: string;
  photoFrameGlow: number;
  photoBorderRadius: number;
}

export const PHOTO_FRAME_PRESETS: PhotoFramePreset[] = [
  {
    id: 'metal',
    name: '金属',
    photoFrameColor: '#ffe08a',
    photoFrameGlow: 0.95,
    photoBorderRadius: 0.08,
  },
  {
    id: 'wood',
    name: '木质',
    photoFrameColor: '#b97a45',
    photoFrameGlow: 0.45,
    photoBorderRadius: 0.04,
  },
  {
    id: 'stainless',
    name: '不锈钢',
    photoFrameColor: '#d8dde6',
    photoFrameGlow: 0.72,
    photoBorderRadius: 0.03,
  },
];

export const FPS_LIMIT_OPTIONS = [30, 60, 90, 120, 240] as const;
export type FpsLimitOption = (typeof FPS_LIMIT_OPTIONS)[number];

export interface VisualConfig {
  // 粒子外观
  particleSize: number;
  particleGlow: number;
  particleBrightness: number;
  morphSpeed: number;
  treePrimaryColor: string;
  treeAccentColor: string;
  treeGoldColor: string;

  // 极光与环境
  auroraIntensity: number;
  auroraSpeed: number;
  auroraColor1: string;
  auroraColor2: string;
  fogDensity: number;
  snowFallSpeed: number;
  snowCount: number;
  snowWind: number;
  treeBaseGlow: number;

  // 后处理辉光
  bloomEnabled: boolean;
  bloomStrength: number;
  bloomThreshold: number;

  // 相册与边框
  photoFramePreset: PhotoFramePresetId;
  photoFrameColor: string;
  photoFrameGlow: number;
  photoBorderRadius: number;
  ringAutoRotateSpeed: number;

  // 烟花
  fireworksEnabled: boolean;
  fireworkIntensity: number;

  // 交互
  autoRotateScene: boolean;
  fpsLimit: FpsLimitOption;
}

export const DEFAULT_CONFIG: VisualConfig = {
  particleSize: 0.95,
  particleGlow: 1.8,
  particleBrightness: 1.9,
  morphSpeed: 3.2,
  treePrimaryColor: '#1ad99b',
  treeAccentColor: '#ff4d73',
  treeGoldColor: '#ffd166',

  auroraIntensity: 0.15,
  auroraSpeed: 0.45,
  auroraColor1: '#18f2b2',
  auroraColor2: '#7c5cff',
  fogDensity: 0.0085,
  snowFallSpeed: 1.0,
  snowCount: 3200,
  snowWind: 1.0,
  treeBaseGlow: 1.0,

  bloomEnabled: true,
  bloomStrength: 0.34,
  bloomThreshold: 0.92,

  photoFramePreset: 'metal',
  photoFrameColor: '#ffe08a',
  photoFrameGlow: 0.95,
  photoBorderRadius: 0.08,
  ringAutoRotateSpeed: 0.22,

  fireworksEnabled: true,
  fireworkIntensity: 1.05,

  autoRotateScene: true,
  fpsLimit: 60,
};

export const STORAGE_KEY = 'gesture_christmas_aurora_config_v1';

export function loadConfig(): VisualConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CONFIG };
    const parsed = JSON.parse(raw) as Partial<VisualConfig>;
    const merged: VisualConfig = {
      ...DEFAULT_CONFIG,
      ...parsed,
    };
    if (!FPS_LIMIT_OPTIONS.includes(merged.fpsLimit)) {
      merged.fpsLimit = DEFAULT_CONFIG.fpsLimit;
    }
    return merged;
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function saveConfig(config: VisualConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // 忽略隐私模式或配额异常
  }
}

export function resetConfig(): VisualConfig {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
  return { ...DEFAULT_CONFIG };
}
