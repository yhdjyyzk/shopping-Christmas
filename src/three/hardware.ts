// 五金件：编织挂绳、钥匙圈、皮带扣。所有挂件共用，程序化建模，单位厘米。
//
// 挂件可能有几十个，但五金件长得一模一样，所以用实例化网格（InstancedMesh）：
// 不管多少个挂件，挂绳、钥匙圈、皮带扣加起来只画 5 次，而不是每个挂件画 5 次。
import {
  CatmullRomCurve3,
  DynamicDrawUsage,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  type BufferGeometry,
  type Material,
  type Object3D,
  Shape,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from "three";
import { splitByFacing } from "./charmGeometry";

export interface HardwareMaterials {
  /** 钥匙圈：镀铬金属 */
  metal: Material;
  /** 编织挂绳 */
  strap: Material;
  /** 皮带扣：[正面（印字）, 背面, 侧面] */
  tab: [Material, Material, Material];
}

/** 钥匙圈半径 */
export const RING_RADIUS = 1;
/** 挂绳长度（挂架到钥匙圈中心） */
export const STRAP_LENGTH = 2.4;

/** 圆角矩形轮廓 */
function roundedRect(width: number, height: number, radius: number): Shape {
  const x = -width / 2;
  const y = -height / 2;
  const shape = new Shape();
  shape.moveTo(x + radius, y);
  shape.lineTo(x + width - radius, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + radius);
  shape.lineTo(x + width, y + height - radius);
  shape.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  shape.lineTo(x + radius, y + height);
  shape.quadraticCurveTo(x, y + height, x, y + height - radius);
  shape.lineTo(x, y + radius);
  shape.quadraticCurveTo(x, y, x + radius, y);
  return shape;
}

/**
 * 皮带扣：一小片墨绿色圆角皮标，长边沿 y 轴，正面朝 +z，印品牌名。
 * 它是个皮环：上端接挂绳，下端套在钥匙圈上，所以盖在钥匙圈顶部的前面，稍微歪一点。
 */
function createTabGeometry(width: number, height: number, thickness: number): BufferGeometry {
  const geometry = new ExtrudeGeometry(roundedRect(width, height, width * 0.3), {
    depth: thickness,
    bevelEnabled: false,
    curveSegments: 6,
  });
  geometry.translate(0, 0, -thickness / 2);
  // 正面的 UV 覆盖整张贴图
  const position = geometry.getAttribute("position");
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < position.count; i++) {
    uv.setXY(i, position.getX(i) / width + 0.5, position.getY(i) / height + 0.5);
  }
  const split = splitByFacing(geometry);
  geometry.dispose();
  // 摆到它在挂件里的位置，这样每个实例只需要一个「悬挂点」姿态
  return split.applyMatrix4(new Matrix4().makeRotationY(-0.22)).translate(0, -1.2, 0.32);
}

/** 编织挂绳：从悬挂点垂下到钥匙圈，略带弧度 */
function createStrapGeometry(length: number, radius: number): BufferGeometry {
  const curve = new CatmullRomCurve3([
    new Vector3(0, 0, 0),
    new Vector3(radius * 0.5, -length * 0.35, radius * 0.2),
    new Vector3(-radius * 0.3, -length * 0.7, -radius * 0.3),
    new Vector3(0, -length, 0),
  ]);
  return new TubeGeometry(curve, 12, radius, 8, false);
}

export interface HardwareSet {
  /** 加到场景里的网格：挂绳、钥匙圈、皮带扣 */
  readonly meshes: InstancedMesh[];
  /**
   * 摆好一个挂件的五金件。
   *
   * @param index  挂件序号（0 到 count - 1）
   * @param matrix 悬挂点的姿态，相对挂架
   */
  setPose(index: number, matrix: Matrix4): void;
  /** 所有姿态都设好后调用一次，把结果传给显卡 */
  commit(): void;
}

/** 什么都没摆的实例缩成 0，免得堆在原点被画出来 */
const HIDDEN = new Matrix4().makeScale(0, 0, 0);

/**
 * 建一套所有挂件共用的五金件。
 *
 * @param count    最多同时摆几个挂件
 */
export function createHardwareSet(count: number, materials: HardwareMaterials): HardwareSet {
  const geometries: [BufferGeometry, Material | Material[]][] = [
    [createStrapGeometry(STRAP_LENGTH + RING_RADIUS * 0.6, 0.16), materials.strap],
    [
      new TorusGeometry(RING_RADIUS, RING_RADIUS * 0.1, 10, 48).translate(0, -STRAP_LENGTH, 0),
      materials.metal,
    ],
    [createTabGeometry(1.3, 2, 0.15), materials.tab],
  ];
  const meshes = geometries.map(([geometry, material]) => {
    const mesh = new InstancedMesh(geometry, material, Math.max(count, 1));
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.castShadow = true;
    for (let i = 0; i < mesh.count; i++) mesh.setMatrixAt(i, HIDDEN);
    return mesh;
  });
  return {
    meshes,
    setPose(index, matrix) {
      for (const mesh of meshes) mesh.setMatrixAt(index, matrix);
    },
    commit() {
      for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

/**
 * 挂件主体的摆动组：原点在挂架上的悬挂处（摆动的支点），主体挂在钥匙圈底部，正面朝 +z。
 * 挂绳、钥匙圈、皮带扣由 HardwareSet 画，跟着这个组的姿态走。
 *
 * @param charm 挂件主体（几何体以贴图中心为原点）
 * @param hang  主体的悬挂点（厘米，相对主体中心）
 */
export function createSwing(charm: Object3D, hang: Vector2): Group {
  const swing = new Group();
  // 主体的悬挂点落在钥匙圈底部，钥匙圈的下弧没进皮革里
  charm.position.set(-hang.x, -STRAP_LENGTH - RING_RADIUS - hang.y, 0);
  swing.add(charm);
  return swing;
}
