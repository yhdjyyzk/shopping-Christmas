// 把建图脚本生成的轮廓数据变成 three.js 几何体。
// 单位统一用厘米：贴图像素 × model.scale。
import {
  BufferAttribute,
  BufferGeometry,
  ExtrudeGeometry,
  Path,
  Shape,
  Vector2,
  type UVGenerator,
} from "three";
import type { CharmModel, ModelPoint } from "./charmModel";

/** 材质组序号 */
export const FACE_FRONT = 0;
export const FACE_BACK = 1;
export const FACE_SIDE = 2;

/** 贴图像素坐标 → 厘米坐标（以贴图中心为原点，y 轴向上） */
export function pixelToCm([x, y]: ModelPoint, model: CharmModel): Vector2 {
  return new Vector2((x - model.width / 2) * model.scale, (model.height / 2 - y) * model.scale);
}

/** 顶点的厘米坐标 → 贴图 UV（贴图中心为 0.5, 0.5） */
export function cmToUV(x: number, y: number, model: CharmModel): [number, number] {
  return [0.5 + x / (model.scale * model.width), 0.5 + y / (model.scale * model.height)];
}

/** 每个多边形（外轮廓 + 洞）变成一个 Shape */
export function buildCharmShapes(model: CharmModel): Shape[] {
  const toPoints = (ring: ModelPoint[]) => ring.map((point) => pixelToCm(point, model));
  return model.polygons.map((polygon) => {
    const [outer, ...holes] = polygon;
    if (!outer) throw new Error("多边形缺少外轮廓");
    const shape = new Shape(toPoints(outer));
    for (const hole of holes) shape.holes.push(new Path(toPoints(hole)));
    return shape;
  });
}

/** 正反面贴原图：UV 直接由顶点位置换算，和贴图逐像素对齐（r187 正反两面都调用 generateTopUV） */
export function createCharmUVGenerator(model: CharmModel): UVGenerator {
  const capUV = (vertices: number[], index: number): Vector2 => {
    const [u, v] = cmToUV(vertices[index * 3]!, vertices[index * 3 + 1]!, model);
    return new Vector2(u, v);
  };
  return {
    generateTopUV: (_geometry, vertices, a, b, c) => [
      capUV(vertices, a),
      capUV(vertices, b),
      capUV(vertices, c),
    ],
    // 侧面用纯色皮革材质，UV 只需要不产生拉伸条纹
    generateSideWallUV: (_geometry, vertices, a, b, c, d) => {
      const sideUV = (index: number): Vector2 =>
        new Vector2(vertices[index * 3]! + vertices[index * 3 + 1]!, vertices[index * 3 + 2]!);
      return [sideUV(a), sideUV(b), sideUV(c), sideUV(d)];
    },
  };
}

export interface CharmGeometryOptions {
  /** 倒角厚度（厘米），让边缘像真皮一样圆润；0 为不倒角 */
  bevel?: number;
}

export interface CharmGeometry {
  geometry: BufferGeometry;
  /** 悬挂点（厘米，相对贴图中心） */
  hang: Vector2;
  /** 外形尺寸（厘米） */
  size: Vector2;
  /** 三角形数量 */
  triangles: number;
}

/**
 * 挤出挂件主体。几何体带三个材质组：
 * 0 = 正面（贴原图）、1 = 背面（皮革色）、2 = 侧面（皮革色）
 */
export function buildCharmGeometry(
  model: CharmModel,
  options: CharmGeometryOptions = {},
): CharmGeometry {
  const bevel = Math.min(options.bevel ?? 0.06, model.thicknessCm / 3);
  const extruded = new ExtrudeGeometry(buildCharmShapes(model), {
    depth: Math.max(model.thicknessCm - bevel * 2, 0.05),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 4,
    UVGenerator: createCharmUVGenerator(model),
  });
  const geometry = splitByFacing(extruded);
  extruded.dispose();
  return {
    geometry,
    hang: pixelToCm(model.hang, model),
    size: new Vector2(model.width * model.scale, model.height * model.scale),
    triangles: geometry.getAttribute("position").count / 3,
  };
}

/**
 * ExtrudeGeometry 默认只有两组材质：0 = 正反两面，1 = 侧面。
 * 这里按三角形的朝向把两面拆开，重新排列成 正面 / 背面 / 侧面 三组。
 */
export function splitByFacing(source: ExtrudeGeometry): BufferGeometry {
  const position = source.getAttribute("position");
  const normal = source.getAttribute("normal");
  const uv = source.getAttribute("uv");
  const caps = source.groups.find((group) => group.materialIndex === 0);
  const sides = source.groups.find((group) => group.materialIndex === 1);
  if (!caps || !sides) throw new Error("ExtrudeGeometry 的材质组不符合预期");

  const front: number[] = [];
  const back: number[] = [];
  const push = (out: number[], vertex: number) => {
    out.push(position.getX(vertex), position.getY(vertex), position.getZ(vertex));
    out.push(normal.getX(vertex), normal.getY(vertex), normal.getZ(vertex));
    out.push(uv.getX(vertex), uv.getY(vertex));
  };

  // 两个面是平的，每个三角形的法线要么朝 +z（正面）要么朝 −z（背面）
  for (let vertex = caps.start; vertex < caps.start + caps.count; vertex += 3) {
    push(normal.getZ(vertex) >= 0 ? front : back, vertex);
    push(normal.getZ(vertex) >= 0 ? front : back, vertex + 1);
    push(normal.getZ(vertex) >= 0 ? front : back, vertex + 2);
  }

  // 侧面原样搬过去
  const side: number[] = [];
  for (let vertex = sides.start; vertex < sides.start + sides.count; vertex++) push(side, vertex);

  const frontArray = new Float32Array(front);
  const backArray = new Float32Array(back);
  const sideArray = new Float32Array(side);
  const frontCount = frontArray.length / 8;
  const backCount = backArray.length / 8;
  const sideVertexCount = sideArray.length / 8;
  const total = frontCount + backCount + sideVertexCount;
  const positions = new Float32Array(total * 3);
  const normals = new Float32Array(total * 3);
  const uvs = new Float32Array(total * 2);

  // 每个顶点 8 个数：位置 3 + 法线 3 + UV 2，拆成三个属性
  const write = (offset: number, source8: Float32Array<ArrayBufferLike>): void => {
    for (let vertex = 0; vertex < source8.length / 8; vertex++) {
      positions.set(source8.subarray(vertex * 8, vertex * 8 + 3), (offset + vertex) * 3);
      normals.set(source8.subarray(vertex * 8 + 3, vertex * 8 + 6), (offset + vertex) * 3);
      uvs.set(source8.subarray(vertex * 8 + 6, vertex * 8 + 8), (offset + vertex) * 2);
    }
  };
  write(0, frontArray);
  write(frontCount, backArray);
  write(frontCount + backCount, sideArray);

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new BufferAttribute(uvs, 2));
  geometry.addGroup(0, frontCount, FACE_FRONT);
  geometry.addGroup(frontCount, backCount, FACE_BACK);
  geometry.addGroup(frontCount + backCount, sideVertexCount, FACE_SIDE);
  geometry.computeBoundingSphere();
  return geometry;
}
