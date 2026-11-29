// 灯光氛围预设：四档圣诞氛围的数值，以及切换时的插值、火光跳动、网址和存储的读取。
// 这里只有数据和纯函数，不碰 three 的场景对象；应用数值的代码在 useShowcase.ts。
// 单位：厘米。three 默认是物理光照，点光按距离平方衰减，而展台只有几十厘米大，
// 所以点光的强度数值很大（它其实是坎德拉）。
import { Color } from "three";

export type LightingId = "fireplace" | "lights" | "moonlit" | "morning-snow";

/** 明暗跳动：幅度（相对强度的比例）、快慢（弧度 / 秒）、相位 */
export interface Flicker {
  amplitude: number;
  speed: number;
  phase: number;
}

export interface LightValues {
  color: string;
  intensity: number;
  /** 灯的位置；方向光始终照向展台中心 */
  position: readonly [number, number, number];
  /** 不填就是不跳动 */
  flicker?: Flicker;
}

export interface LightingValues {
  /** 主光：唯一带阴影的灯 */
  key: LightValues;
  hemi: { sky: string; ground: string; intensity: number };
  /** 轮廓光：从背后勾边的方向光，不投影 */
  rim: LightValues;
  /** 三盏彩色点光，不投影；用不到的强度为 0（灯始终在场景里，见 useShowcase.ts） */
  points: readonly [LightValues, LightValues, LightValues];
  /** 环境反射用哪张贴图（初始化时两张都生成好） */
  environment: "warm" | "cool";
  environmentIntensity: number;
  /** 地面阴影的浓度 */
  shadowOpacity: number;
  /** 色调映射的曝光 */
  exposure: number;
  /** 背景星空（见 starfield.ts）：不透明度 0–1，浅色天空的档位为 0；tint 是星星的颜色 */
  stars: { opacity: number; tint: string };
}

export interface LightingPreset extends LightingValues {
  id: LightingId;
  /** 按钮上的名字，两个字 */
  name: string;
  /** 按钮上的色块 */
  swatch: string;
}

/** 跳动幅度上限：再大就会让人眼晕 */
export const MAX_FLICKER = 0.3;

const OFF: LightValues = { color: "#ffffff", intensity: 0, position: [0, 0, 0] };

const point = (
  color: string,
  intensity: number,
  position: [number, number, number],
  phase: number,
): LightValues => ({ color, intensity, position, flicker: { amplitude: 0.18, speed: 1.6, phase } });

export const LIGHTING_PRESETS: readonly LightingPreset[] = [
  {
    // 树下拆礼物：壁炉在左前方偏低处，橘红火光拉出长影子，冷蓝轮廓光把挂件从暗背景里勾出来
    id: "fireplace",
    name: "壁炉",
    swatch: "#ff9a5c",
    key: {
      color: "#ff9a5c",
      intensity: 2.6,
      position: [-14, 7, 18],
      flicker: { amplitude: 0.06, speed: 3.3, phase: 0 },
    },
    hemi: { sky: "#5a4a6a", ground: "#2a1a14", intensity: 0.35 },
    rim: { color: "#6f8fd8", intensity: 0.9, position: [10, 16, -20] },
    points: [
      {
        color: "#ff7a3d",
        intensity: 150,
        position: [-10, 2, 14],
        flicker: { amplitude: 0.12, speed: 5, phase: 1.1 },
      },
      OFF,
      OFF,
    ],
    environment: "warm",
    environmentIntensity: 0.35,
    shadowOpacity: 0.3,
    exposure: 1,
    stars: { opacity: 0.55, tint: "#ffe9c8" },
  },
  {
    // 客厅里的圣诞树：金黄的主光稳稳照着，红绿金三盏彩灯围绕展台交替微闪
    id: "lights",
    name: "彩灯",
    swatch: "#ffd27a",
    key: { color: "#ffd27a", intensity: 2.2, position: [9, 20, 12] },
    hemi: { sky: "#fff4e0", ground: "#a9b4c8", intensity: 0.4 },
    rim: { ...OFF, position: [0, 16, -20] },
    points: [
      point("#ff4d4d", 200, [17, 8, 8], 0),
      point("#3ddc84", 200, [-16, 11, -7], 2.1),
      point("#ffcc4d", 200, [4, 6, -19], 4.2),
    ],
    environment: "warm",
    environmentIntensity: 0.5,
    shadowOpacity: 0.22,
    exposure: 1,
    stars: { opacity: 0.7, tint: "#ffffff" },
  },
  {
    // 平安夜的月光：冷银蓝从高处洒下，雪面发亮，安静
    id: "moonlit",
    name: "月光",
    swatch: "#b9cdf5",
    key: { color: "#b9cdf5", intensity: 1.7, position: [-12, 28, 10] },
    hemi: { sky: "#3a4f86", ground: "#101828", intensity: 0.5 },
    rim: { color: "#8fa8e6", intensity: 0.5, position: [8, 14, -22] },
    points: [OFF, OFF, OFF],
    environment: "cool",
    environmentIntensity: 0.3,
    shadowOpacity: 0.28,
    exposure: 0.95,
    // 月光下星星最亮
    stars: { opacity: 1, tint: "#d6e4ff" },
  },
  {
    // 雪后清晨：淡金白的柔光，最亮最清楚的一档
    id: "morning-snow",
    name: "晨雪",
    swatch: "#fff3dc",
    key: { color: "#fff3dc", intensity: 2.8, position: [6, 26, 14] },
    hemi: { sky: "#dfe9ff", ground: "#c9d3e0", intensity: 0.9 },
    rim: { ...OFF, position: [0, 16, -20] },
    points: [OFF, OFF, OFF],
    environment: "cool",
    environmentIntensity: 0.7,
    shadowOpacity: 0.16,
    exposure: 1.05,
    // 白天的天空没有星星
    stars: { opacity: 0, tint: "#ffffff" },
  },
];

export const DEFAULT_LIGHTING_ID: LightingId = "fireplace";

export const isLightingId = (value: unknown): value is LightingId =>
  LIGHTING_PRESETS.some((preset) => preset.id === value);

export const lightingById = (id: LightingId): LightingPreset => {
  const preset = LIGHTING_PRESETS.find((item) => item.id === id);
  // id 的类型已经限定了范围，找不到只可能是代码写错
  return preset ?? LIGHTING_PRESETS[0]!;
};

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const lerpPosition = (
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number,
): [number, number, number] => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const lerpColor = (a: string, b: string, t: number): string =>
  `#${new Color(a).lerp(new Color(b), t).getHexString()}`;
const lerpLight = (a: LightValues, b: LightValues, t: number): LightValues => ({
  color: lerpColor(a.color, b.color, t),
  intensity: lerp(a.intensity, b.intensity, t),
  position: lerpPosition(a.position, b.position, t),
});

/** 切换过程中某一进度（0–1）的数值。过渡期间不叠加跳动，环境贴图过半后换成目标那档的 */
export const lerpPreset = (
  from: LightingValues,
  to: LightingValues,
  t: number,
): LightingValues => ({
  key: lerpLight(from.key, to.key, t),
  hemi: {
    sky: lerpColor(from.hemi.sky, to.hemi.sky, t),
    ground: lerpColor(from.hemi.ground, to.hemi.ground, t),
    intensity: lerp(from.hemi.intensity, to.hemi.intensity, t),
  },
  rim: lerpLight(from.rim, to.rim, t),
  points: [
    lerpLight(from.points[0], to.points[0], t),
    lerpLight(from.points[1], to.points[1], t),
    lerpLight(from.points[2], to.points[2], t),
  ],
  environment: t < 0.5 ? from.environment : to.environment,
  environmentIntensity: lerp(from.environmentIntensity, to.environmentIntensity, t),
  shadowOpacity: lerp(from.shadowOpacity, to.shadowOpacity, t),
  exposure: lerp(from.exposure, to.exposure, t),
  stars: {
    opacity: lerp(from.stars.opacity, to.stars.opacity, t),
    tint: lerpColor(from.stars.tint, to.stars.tint, t),
  },
});

/** 跳动系数：在 1 ± 幅度 之内起伏（两段不同频率的正弦叠加，看起来不像机械的呼吸） */
export const flickerScale = (flicker: Flicker | undefined, seconds: number): number => {
  if (!flicker) return 1;
  const { amplitude, speed, phase } = flicker;
  const wave =
    Math.sin(seconds * speed + phase) * 0.7 + Math.sin(seconds * speed * 2.3 + phase * 1.7) * 0.3;
  return 1 + amplitude * wave;
};

/** 从网址里读档位：`#lighting=moonlit`，可以和 `#debug`、`#fixed` 任意组合；没有或不合法返回 null */
export const parseLightingHash = (hash: string): LightingId | null => {
  const match = /(?:^|#|&)lighting=([a-z-]+)/.exec(hash);
  const id = match?.[1];
  return isLightingId(id) ? id : null;
};

/** 上次选的档位存在这里 */
export const STORAGE_KEY = "showcase:lighting";

/** 启动时用哪一档：网址优先，其次上次的选择，都没有就用默认档。存储不可用也不影响 */
export const initialLightingId = (
  hash: string,
  storage: Pick<Storage, "getItem"> | null,
): LightingId => {
  const fromHash = parseLightingHash(hash);
  if (fromHash) return fromHash;
  try {
    const stored = storage?.getItem(STORAGE_KEY);
    if (isLightingId(stored)) return stored;
  } catch {
    // 无痕模式下读存储会抛错，当作没有存过
  }
  return DEFAULT_LIGHTING_ID;
};

/** 记住这次选的档位；存不进去（无痕模式、空间满）就忽略 */
export const saveLighting = (id: LightingId, storage: Pick<Storage, "setItem"> | null): void => {
  try {
    storage?.setItem(STORAGE_KEY, id);
  } catch {
    // 存不进去不影响使用
  }
};
