import { describe, expect, it } from "vitest";
import type { CharmModel } from "../charmModel";
import {
  buildCharmGeometry,
  buildCharmShapes,
  cmToUV,
  FACE_BACK,
  FACE_FRONT,
  FACE_SIDE,
  pixelToCm,
  splitByFacing,
} from "../charmGeometry";
import { ExtrudeGeometry, Shape, Vector2 } from "three";

// 100×50 像素、每像素 0.1 厘米的贴图，中间一个 60×30 像素的方块（带一个 10×10 的洞）
const square = (x: number, y: number, w: number, h: number): [number, number][] => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];
const model: CharmModel = {
  width: 100,
  height: 50,
  scale: 0.1,
  thicknessCm: 1,
  color: "#228844",
  hang: [50, 10],
  polygons: [[square(20, 10, 60, 30), square(45, 20, 10, 10)]],
};

describe("pixelToCm / cmToUV", () => {
  it("像素坐标以贴图中心为原点，y 轴向上", () => {
    expect(pixelToCm([50, 25], model).toArray()).toEqual([0, 0]);
    // 左上角
    expect(pixelToCm([0, 0], model).toArray()).toEqual([-5, 2.5]);
  });

  it("厘米坐标和 UV 互相对应：中心 0.5,0.5，贴图范围内 UV 在 0–1 之间", () => {
    expect(cmToUV(0, 0, model)).toEqual([0.5, 0.5]);
    expect(cmToUV(-5, 2.5, model)).toEqual([0, 1]);
    expect(cmToUV(5, -2.5, model)).toEqual([1, 0]);
  });
});

describe("buildCharmShapes", () => {
  it("外轮廓变成 Shape，洞挂在 shape.holes 上", () => {
    const shape = buildCharmShapes(model)[0]!;
    expect(shape).toBeInstanceOf(Shape);
    expect(shape.getPoints()).toHaveLength(4);
    expect(shape.holes).toHaveLength(1);
  });
});

describe("splitByFacing", () => {
  it("把 ExtrudeGeometry 的两面拆成 正面 / 背面 / 侧面 三个材质组", () => {
    const shape = new Shape([
      new Vector2(-1, -1),
      new Vector2(1, -1),
      new Vector2(1, 1),
      new Vector2(-1, 1),
    ]);
    const extruded = new ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false });
    const geometry = splitByFacing(extruded);
    const groups = geometry.groups.map((group) => group.materialIndex);
    expect(groups).toEqual([FACE_FRONT, FACE_BACK, FACE_SIDE]);
    // 每个材质组里所有顶点的法线朝向
    const normalZ = (materialIndex: number): number[] => {
      const group = geometry.groups.find((item) => item.materialIndex === materialIndex);
      if (!group) return [];
      const normal = geometry.getAttribute("normal");
      return Array.from({ length: group.count }, (_, offset) => normal.getZ(group.start + offset));
    };
    expect(normalZ(FACE_FRONT).every((z) => Math.abs(z - 1) < 1e-6)).toBe(true);
    expect(normalZ(FACE_BACK).every((z) => Math.abs(z + 1) < 1e-6)).toBe(true);
    expect(normalZ(FACE_SIDE).every((z) => Math.abs(z) < 0.01)).toBe(true);
    // 没有丢三角形
    const total = geometry.groups.reduce((sum, group) => sum + group.count, 0);
    expect(total).toBe(extruded.getAttribute("position").count);
  });
});

describe("buildCharmGeometry", () => {
  const charm = buildCharmGeometry(model, { bevel: 0 });

  it("三个材质组，正面法线朝 +z、背面朝 −z", () => {
    expect(charm.geometry.groups.map((group) => group.materialIndex)).toEqual([0, 1, 2]);
    const normal = charm.geometry.getAttribute("normal");
    const front = charm.geometry.groups[0]!;
    expect(normal.getZ(front.start)).toBeCloseTo(1);
    expect(normal.getZ(charm.geometry.groups[1]!.start)).toBeCloseTo(-1);
  });

  it("正面的 UV 和原图对齐：方块左上角的顶点对应 UV (0.2, 0.8)", () => {
    const position = charm.geometry.getAttribute("position");
    const uv = charm.geometry.getAttribute("uv");
    const front = charm.geometry.groups[0]!;
    // 方块左上角 (20, 10) 像素 → (−3, 1.5) 厘米
    const corner = Array.from({ length: front.count }, (_, offset) => front.start + offset).filter(
      (vertex) =>
        Math.abs(position.getX(vertex) + 3) < 1e-6 && Math.abs(position.getY(vertex) - 1.5) < 1e-6,
    );
    expect(corner.length).toBeGreaterThan(0);
    for (const vertex of corner) {
      expect([uv.getX(vertex), uv.getY(vertex)]).toEqual([
        expect.closeTo(0.2, 5),
        expect.closeTo(0.8, 5),
      ]);
    }
  });

  it("悬挂点和外形尺寸以厘米计", () => {
    expect(charm.hang.toArray()).toEqual([0, 1.5]);
    expect(charm.size.toArray()).toEqual([10, 5]);
  });

  it("三角形数量在预算内", () => {
    expect(charm.triangles).toBeLessThan(40);
  });

  it("带倒角时总厚度等于商品厚度", () => {
    const beveled = buildCharmGeometry(model, { bevel: 0.1 });
    beveled.geometry.computeBoundingBox();
    const box = beveled.geometry.boundingBox!;
    expect(box.max.z - box.min.z).toBeCloseTo(1, 5);
    expect(beveled.triangles).toBeGreaterThan(charm.triangles);
  });
});
