import { describe, expect, it } from "vitest";
import { STAR_COUNT, STAR_RADIUS, generateStars } from "../starfield";

const RADIUS = 150;
const stars = generateStars(2000, RADIUS, 42);
/** 第 i 颗星的球面方向（单位向量） */
const direction = (index: number): [number, number, number] => [
  stars.positions[index * 3]! / RADIUS,
  stars.positions[index * 3 + 1]! / RADIUS,
  stars.positions[index * 3 + 2]! / RADIUS,
];

describe("generateStars", () => {
  it("每颗星有位置、大小、亮度、闪烁幅度和相位五组数据", () => {
    expect(stars.positions.length).toBe(2000 * 3);
    expect(stars.size.length).toBe(2000);
    expect(stars.brightness.length).toBe(2000);
    expect(stars.twinkle.length).toBe(2000);
    expect(stars.phase.length).toBe(2000);
  });

  it("都落在同一个球面上：到球心的距离都是半径", () => {
    const lengths = Array.from({ length: 2000 }, (_, index) => {
      const [x, y, z] = direction(index);
      return Math.hypot(x, y, z);
    });
    expect(Math.min(...lengths)).toBeCloseTo(1, 5);
    expect(Math.max(...lengths)).toBeCloseTo(1, 5);
  });

  it("铺满整个球面，不只是头顶：上半球和下半球各占一半左右", () => {
    const up = Array.from({ length: 2000 }, (_, index) => direction(index)[1]! > 0);
    const share = up.filter(Boolean).length / up.length;
    expect(share).toBeGreaterThan(0.42);
    expect(share).toBeLessThan(0.58);
  });

  it("大小、亮度、闪烁幅度都在约定的范围内，大部分星星不闪", () => {
    const inRange = (values: Float32Array, min: number, max: number): boolean =>
      Array.from(values).every((value) => value >= min && value <= max);
    expect(inRange(stars.size, 1, 3.5)).toBe(true);
    expect(inRange(stars.brightness, 0.2, 1)).toBe(true);
    expect(inRange(stars.twinkle, 0, 0.5)).toBe(true);
    expect(inRange(stars.phase, 0, Math.PI * 2)).toBe(true);
    const steady = Array.from(stars.twinkle).filter((value) => value === 0).length;
    expect(steady / 2000).toBeGreaterThan(0.4);
  });

  it("同一组参数结果一致（固定种子的伪随机），换个种子就不同", () => {
    const again = generateStars(2000, RADIUS, 42);
    const other = generateStars(2000, RADIUS, 43);
    expect(Array.from(again.positions)).toEqual(Array.from(stars.positions));
    expect(Array.from(other.positions)).not.toEqual(Array.from(stars.positions));
  });

  it("半径只影响远近，不影响方向", () => {
    const far = generateStars(500, RADIUS * 2, 7);
    const near = generateStars(500, RADIUS, 7);
    const first = [0, 1, 2].map((axis) => far.positions[axis]! / near.positions[axis]!);
    expect(first).toEqual([2, 2, 2]);
  });

  it("星星数量是正整数，半径在相机远裁剪面（200）以内", () => {
    expect(Number.isInteger(STAR_COUNT)).toBe(true);
    expect(STAR_COUNT).toBeGreaterThan(0);
    // 球心每帧跟着相机走，半径就是星星到相机的距离，必须小于 far
    expect(STAR_RADIUS).toBeGreaterThan(0);
    expect(STAR_RADIUS).toBeLessThan(200);
  });
});
