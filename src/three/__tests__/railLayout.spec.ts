import { describe, expect, it } from "vitest";
import { layoutRail, PENDANT_GAP } from "../railLayout";

/** 挂件在挂架上占的弧长范围（左缘、右缘）；折返成负数的角度换回到圈上 */
const span = (angle: number, width: number, radius: number): [number, number] => {
  const centre = angle > 0 ? angle * radius : angle * radius + radius * Math.PI * 2;
  return [centre - width / 2, centre + width / 2];
};

/** 相邻两个挂件之间的空隙：前一个的右缘到后一个的左缘，跨过接缝时绕回圈上 */
const gapBetween = (
  before: [number, number],
  after: [number, number],
  circumference: number,
): number => {
  const gap = after[0] - before[1];
  return gap < 0 ? gap + circumference : gap;
};

describe("layoutRail", () => {
  const widths = [6.5, 6.5, 7.5, 7, 8.5, 9.5, 7.5];
  const { radius, angles } = layoutRail(widths);
  const circumference = radius * Math.PI * 2;

  it("半径让「宽度 + 空隙」的总弧长正好绕一圈", () => {
    const total = widths.reduce((sum, width) => sum + width + PENDANT_GAP, 0);
    expect(circumference).toBeCloseTo(total, 10);
  });

  it("前两个挂件分立正前方两侧，中间隔一个空隙", () => {
    expect(span(angles[0]!, widths[0]!, radius)[1]).toBeCloseTo(
      circumference - PENDANT_GAP / 2,
      10,
    );
    expect(span(angles[1]!, widths[1]!, radius)[0]).toBeCloseTo(PENDANT_GAP / 2, 10);
    expect(angles[0]).toBeCloseTo(-angles[1]!, 10);
  });

  it("其余挂件按顺序往后排，相邻两个之间都隔一个空隙，接缝也一样宽", () => {
    expect(angles.map((angle) => Math.round((angle * 180) / Math.PI))).toEqual([
      -23, 23, 71, 120, 173, -128, -71,
    ]);
    for (let i = 0; i < widths.length; i++) {
      const next = (i + 1) % widths.length;
      const before = span(angles[i]!, widths[i]!, radius);
      const after = span(angles[next]!, widths[next]!, radius);
      expect(gapBetween(before, after, circumference)).toBeCloseTo(PENDANT_GAP, 10);
    }
  });

  it("角度都落在 (-π, π] 里，和相机角度可以直接比较", () => {
    const { angles } = layoutRail([6.5, 6.5, 7.5, 7, 8.5, 9.5, 7.5]);
    for (const angle of angles) expect(angle).toBeGreaterThan(-Math.PI);
    for (const angle of angles) expect(angle).toBeLessThanOrEqual(Math.PI);
  });

  it("只有一个挂件时挂在正前方", () => {
    expect(layoutRail([9.5]).angles).toEqual([0]);
  });

  it("没有挂件时半径为 0、没有角度", () => {
    expect(layoutRail([])).toEqual({ radius: 0, angles: [] });
  });
});
