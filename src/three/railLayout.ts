// 挂架上挂件的角度分配。纯逻辑，不依赖 three，方便单测；单位：厘米、弧度。
//
// 挂件宽度不一样，等角度排会让宽的挤到一起、窄的空出一大截。
// 改成按宽度分：每个挂件占「自身宽度 + 一个空隙」的弧长，挂架半径由总弧长反推。

/** 相邻挂件之间留的空隙（沿挂架量） */
export const PENDANT_GAP = 1.2;

export interface RailLayout {
  /** 挂架半径：总弧长正好绕一圈 */
  radius: number;
  /** 每个挂件中心的角度（0 在正前方，往右为正），顺序和传入的宽度一致 */
  angles: number[];
}

/** 把角度折到 (-π, π]，方便和相机角度比较 */
const wrapAngle = (angle: number): number => {
  const turns = Math.ceil((angle - Math.PI) / (Math.PI * 2));
  return angle - turns * Math.PI * 2;
};

/**
 * 按宽度分配挂架上的角度。
 *
 * 前两个挂件分立在正前方两侧，其余的按顺序往后（往右）绕一圈，
 * 接缝落在最后一个和第一个之间，和别处的空隙一样宽。
 *
 * @param widths  每个挂件的宽度，顺序即商品顺序
 * @param gap     相邻挂件之间的空隙
 */
export function layoutRail(widths: readonly number[], gap = PENDANT_GAP): RailLayout {
  const total = widths.reduce((sum, width) => sum + width + gap, 0);
  const radius = total / (Math.PI * 2);
  if (widths.length < 2) return { radius, angles: widths.map(() => 0) };
  const angles = Array.from({ length: widths.length }, () => 0);
  // 从正前方往右排：第二个挂件的左缘离正前方半个空隙，第一个排在最后
  const order = [...widths.keys()].slice(1).concat(0);
  let cursor = gap / 2;
  for (const index of order) {
    angles[index] = wrapAngle((cursor + widths[index]! / 2) / radius);
    cursor += widths[index]! + gap;
  }
  return { radius, angles };
}
