import { Color } from "three";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_LIGHTING_ID,
  flickerScale,
  initialLightingId,
  LIGHTING_PRESETS,
  lerpPreset,
  MAX_FLICKER,
  parseLightingHash,
  saveLighting,
  STORAGE_KEY,
  type LightingPreset,
  type LightingValues,
} from "../lighting";

const byId = (id: LightingPreset["id"]): LightingPreset => {
  const preset = LIGHTING_PRESETS.find((item) => item.id === id);
  if (!preset) throw new Error(`没有这档灯光：${id}`);
  return preset;
};

/** 预设里会被插值、并且不带跳动的部分（去掉 id、名字、色块和跳动参数） */
const light = ({ color, intensity, position }: LightingPreset["key"]) => ({
  color,
  intensity,
  position,
});
const values = ({
  key,
  hemi,
  rim,
  points: [first, second, third],
  environment,
  environmentIntensity,
  shadowOpacity,
  exposure,
  stars,
}: LightingPreset): LightingValues => ({
  key: light(key),
  hemi: { ...hemi },
  rim: light(rim),
  points: [light(first), light(second), light(third)],
  environment,
  environmentIntensity,
  shadowOpacity,
  exposure,
  stars: { ...stars },
});

const memoryStorage = (data: Record<string, string> = {}): Storage => {
  const store = new Map(Object.entries(data));
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key) => store.get(key) ?? null,
    key: (index) => [...store.keys()][index] ?? null,
    removeItem: (key) => void store.delete(key),
    setItem: (key, value) => void store.set(key, value),
  };
};

describe("LIGHTING_PRESETS", () => {
  it("四档，id 唯一，默认的壁炉暖光排在最前", () => {
    expect(LIGHTING_PRESETS.map((preset) => preset.id)).toEqual([
      "fireplace",
      "lights",
      "moonlit",
      "morning-snow",
    ]);
    expect(new Set(LIGHTING_PRESETS.map((preset) => preset.id)).size).toBe(LIGHTING_PRESETS.length);
    expect(DEFAULT_LIGHTING_ID).toBe("fireplace");
    expect(LIGHTING_PRESETS[0]?.id).toBe(DEFAULT_LIGHTING_ID);
  });

  it("每档都有名字和色块，恰好三盏点光（和场景里建的点光数量一致）", () => {
    const summary = LIGHTING_PRESETS.map((preset) => ({
      name: preset.name.length > 0,
      swatch: /^#[0-9a-f]{6}$/.test(preset.swatch),
      points: preset.points.length,
    }));
    expect(summary).toEqual([
      { name: true, swatch: true, points: 3 },
      { name: true, swatch: true, points: 3 },
      { name: true, swatch: true, points: 3 },
      { name: true, swatch: true, points: 3 },
    ]);
  });

  it("跳动幅度都不超过上限，强度都不是负数", () => {
    const lights = LIGHTING_PRESETS.flatMap((preset) => [preset.key, preset.rim, ...preset.points]);
    expect(lights.filter((light) => (light.flicker?.amplitude ?? 0) > MAX_FLICKER)).toEqual([]);
    expect(lights.filter((light) => light.intensity < 0)).toEqual([]);
  });

  it("星空：夜晚三档可见且色调是合法颜色，浅色天空的晨雪档看不见", () => {
    const summary = LIGHTING_PRESETS.map((preset) => ({
      id: preset.id,
      inRange: preset.stars.opacity >= 0 && preset.stars.opacity <= 1,
      tint: /^#[0-9a-f]{6}$/.test(preset.stars.tint),
      visible: preset.stars.opacity > 0,
    }));
    expect(summary).toEqual([
      { id: "fireplace", inRange: true, tint: true, visible: true },
      { id: "lights", inRange: true, tint: true, visible: true },
      { id: "moonlit", inRange: true, tint: true, visible: true },
      { id: "morning-snow", inRange: true, tint: true, visible: false },
    ]);
  });
});

describe("lerpPreset", () => {
  const from = byId("fireplace");
  const to = byId("moonlit");

  it("进度 0 和 1 分别就是两档本身", () => {
    expect(lerpPreset(from, to, 0)).toEqual(values(from));
    expect(lerpPreset(from, to, 1)).toEqual(values(to));
  });

  it("中间进度的数值落在两端之间，颜色是两端的插值", () => {
    const mid = lerpPreset(from, to, 0.5);
    const low = Math.min(from.key.intensity, to.key.intensity);
    const high = Math.max(from.key.intensity, to.key.intensity);
    expect(mid.key.intensity).toBeGreaterThanOrEqual(low);
    expect(mid.key.intensity).toBeLessThanOrEqual(high);
    expect(mid.key.color).toBe(
      `#${new Color(from.key.color).lerp(new Color(to.key.color), 0.5).getHexString()}`,
    );
    expect(mid.environmentIntensity).toBeCloseTo(
      (from.environmentIntensity + to.environmentIntensity) / 2,
    );
  });

  it("星空的亮度和色调也一起插值", () => {
    const snowy = byId("morning-snow");
    const mid = lerpPreset(from, snowy, 0.5);
    expect(mid.stars.opacity).toBeCloseTo(from.stars.opacity / 2);
    expect(mid.stars.tint).toBe(
      `#${new Color(from.stars.tint).lerp(new Color(snowy.stars.tint), 0.5).getHexString()}`,
    );
  });

  it("过渡期间不跳动，环境贴图过半后换成目标那档的", () => {
    const lights = (preset: ReturnType<typeof lerpPreset>) => [
      preset.key,
      preset.rim,
      ...preset.points,
    ];
    expect(lights(lerpPreset(from, to, 0.3)).map((light) => light.flicker)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    expect(lerpPreset(from, to, 0.49).environment).toBe(from.environment);
    expect(lerpPreset(from, to, 0.5).environment).toBe(to.environment);
  });
});

describe("flickerScale", () => {
  it("没有跳动时恒为 1", () => {
    expect(flickerScale(undefined, 0)).toBe(1);
    expect(flickerScale(undefined, 123.4)).toBe(1);
  });

  it("任何时刻都落在 1 ± 幅度之内", () => {
    const flicker = { amplitude: 0.12, speed: 3.3, phase: 0.7 };
    const samples = Array.from({ length: 400 }, (_, index) => flickerScale(flicker, index * 0.013));
    expect(Math.min(...samples)).toBeGreaterThanOrEqual(1 - flicker.amplitude);
    expect(Math.max(...samples)).toBeLessThanOrEqual(1 + flicker.amplitude);
  });

  it("确实在变化，不是常数", () => {
    const flicker = { amplitude: 0.2, speed: 2, phase: 0 };
    const samples = new Set(
      Array.from({ length: 50 }, (_, index) => flickerScale(flicker, index * 0.1)),
    );
    expect(samples.size).toBeGreaterThan(10);
  });
});

describe("parseLightingHash", () => {
  it("只认合法的档位，和 #debug / #fixed 可以随意组合", () => {
    const cases = [
      { hash: "#lighting=moonlit", expected: "moonlit" },
      { hash: "#fixed#lighting=lights", expected: "lights" },
      { hash: "#lighting=morning-snow#debug", expected: "morning-snow" },
      { hash: "", expected: null },
      { hash: "#debug", expected: null },
      { hash: "#lighting=nope", expected: null },
      { hash: "#lighting=", expected: null },
    ];
    const results = cases.map((item) => parseLightingHash(item.hash));
    expect(results).toEqual(cases.map((item) => item.expected));
  });
});

describe("initialLightingId / saveLighting", () => {
  it("网址优先，其次上次的选择，都没有就用默认档", () => {
    const storage = memoryStorage({ [STORAGE_KEY]: "lights" });
    expect(initialLightingId("#lighting=moonlit", storage)).toBe("moonlit");
    expect(initialLightingId("", storage)).toBe("lights");
    expect(initialLightingId("", memoryStorage())).toBe(DEFAULT_LIGHTING_ID);
    expect(initialLightingId("", null)).toBe(DEFAULT_LIGHTING_ID);
  });

  it("上次存的是无效值时回落到默认档", () => {
    expect(initialLightingId("", memoryStorage({ [STORAGE_KEY]: "nope" }))).toBe(
      DEFAULT_LIGHTING_ID,
    );
  });

  it("存储不可用（无痕模式会抛错）也不影响", () => {
    const throwing = (): never => {
      throw new Error("QuotaExceededError");
    };
    expect(initialLightingId("", { getItem: throwing })).toBe(DEFAULT_LIGHTING_ID);
    expect(() => saveLighting("lights", { setItem: throwing })).not.toThrow();
  });

  it("saveLighting 存下档位 id", () => {
    const storage = memoryStorage();
    saveLighting("moonlit", storage);
    expect(storage.getItem(STORAGE_KEY)).toBe("moonlit");
  });
});
