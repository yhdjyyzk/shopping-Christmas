import { describe, expect, it } from "vitest";
import {
  createQualityState,
  FAST_WINDOWS_TO_RAISE,
  nextQuality,
  QUALITY_STEP,
  SLOW_FRAME_MS,
  SLOW_WINDOWS_TO_DROP,
} from "../adaptive";

/** 连续喂 n 个平均帧间隔为 frameMs 的窗口 */
function feed(
  state: ReturnType<typeof createQualityState>,
  frameMs: number,
  windows: number,
): ReturnType<typeof createQualityState> {
  let current = state;
  for (let i = 0; i < windows; i++) current = nextQuality(current, frameMs);
  return current;
}

describe("nextQuality", () => {
  it("起始分辨率取设备像素比", () => {
    expect(createQualityState(2).ratio).toBe(2);
  });

  it("只慢一个窗口不降，躲开偶发卡顿", () => {
    expect(feed(createQualityState(2), 40, SLOW_WINDOWS_TO_DROP - 1).ratio).toBe(2);
  });

  it("连续慢就降一档，再慢继续降，最低到 1", () => {
    const once = feed(createQualityState(2), 40, SLOW_WINDOWS_TO_DROP);
    expect(once.ratio).toBeCloseTo(2 - QUALITY_STEP);
    const floor = feed(createQualityState(2), 40, SLOW_WINDOWS_TO_DROP * 10);
    expect(floor.ratio).toBe(1);
  });

  it("降过档以后，持续流畅可以升回去，但不超过上限", () => {
    const dropped = feed(createQualityState(2), 40, SLOW_WINDOWS_TO_DROP * 4);
    expect(dropped.ratio).toBe(1);
    const raised = feed(dropped, 16.7, FAST_WINDOWS_TO_RAISE * 10);
    expect(raised.ratio).toBe(2);
  });

  it("升上去又变慢：退回并锁住，之后不再升", () => {
    const dropped = feed(createQualityState(2), 40, SLOW_WINDOWS_TO_DROP);
    const raised = feed(dropped, 16.7, FAST_WINDOWS_TO_RAISE);
    expect(raised.ratio).toBeCloseTo(2);
    const back = feed(raised, 40, SLOW_WINDOWS_TO_DROP);
    expect(back.ratio).toBeCloseTo(2 - QUALITY_STEP);
    expect(back.locked).toBe(true);
    expect(feed(back, 16.7, FAST_WINDOWS_TO_RAISE * 10).ratio).toBeCloseTo(2 - QUALITY_STEP);
  });

  it("稳定流畅时不升不降，也不会被锁住", () => {
    const next = feed(createQualityState(1.5), SLOW_FRAME_MS - 1, 50);
    expect(next.ratio).toBe(1.5);
    expect(next.locked).toBe(false);
  });

  it("没有有效样本的窗口不改变状态", () => {
    const state = createQualityState(2);
    expect(feed(state, 0, 5)).toBe(state);
  });
});
