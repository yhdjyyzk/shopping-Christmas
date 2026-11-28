// 自适应分辨率：手机 GPU 吃不消时逐步降低渲染分辨率，保证交互流畅。
// 这部分是纯逻辑，方便单测；接入渲染循环的地方在 useShowcase.ts。

export interface QualityState {
  /** 当前像素比 */
  ratio: number;
  /** 最高像素比 */
  max: number;
  /** 最低像素比 */
  min: number;
  /** 连续「慢」的窗口数 */
  slow: number;
  /** 连续「快」的窗口数 */
  fast: number;
  /** 刚升过一档：如果马上又变慢，说明这一档撑不住 */
  raised: boolean;
  /** 升过一次又被打回：以后只降不升，避免来回抖动 */
  locked: boolean;
}

/** 每档 0.25 */
export const QUALITY_STEP = 0.25;
/** 窗口内平均帧间隔超过它就算慢（约 43 fps 以下） */
export const SLOW_FRAME_MS = 23;
/** 连续慢几个窗口才降：躲开偶发的卡顿 */
export const SLOW_WINDOWS_TO_DROP = 2;
/** 连续快几个窗口才升：升档代价大，要确认真的有余量 */
export const FAST_WINDOWS_TO_RAISE = 12;

export function createQualityState(maxRatio: number, minRatio = 1): QualityState {
  return {
    ratio: maxRatio,
    max: maxRatio,
    min: minRatio,
    slow: 0,
    fast: 0,
    raised: false,
    locked: false,
  };
}

/**
 * 根据最近一个窗口的平均帧间隔（毫秒）推进状态，返回新的状态（不改原对象）。
 * 帧间隔为 0 表示这个窗口没有有效样本（比如页面在后台），状态不变。
 */
export function nextQuality(state: QualityState, avgFrameMs: number): QualityState {
  if (avgFrameMs <= 0) return state;
  if (avgFrameMs > SLOW_FRAME_MS) {
    if (state.slow + 1 < SLOW_WINDOWS_TO_DROP) return { ...state, slow: state.slow + 1, fast: 0 };
    // 降档；如果这一档是刚升上来的，就锁住不再升
    return {
      ...state,
      ratio: Math.max(state.min, state.ratio - QUALITY_STEP),
      slow: 0,
      fast: 0,
      raised: false,
      locked: state.locked || state.raised,
    };
  }
  if (state.fast + 1 < FAST_WINDOWS_TO_RAISE) return { ...state, slow: 0, fast: state.fast + 1 };
  if (state.locked || state.ratio >= state.max) return { ...state, slow: 0, fast: 0 };
  return {
    ...state,
    ratio: Math.min(state.max, state.ratio + QUALITY_STEP),
    slow: 0,
    fast: 0,
    raised: true,
  };
}
