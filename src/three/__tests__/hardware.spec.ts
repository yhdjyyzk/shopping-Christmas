import { describe, expect, it } from "vitest";
import { Group, type InstancedMesh, Matrix4, MeshStandardMaterial, Vector2, Vector3 } from "three";
import { createHardwareSet, createSwing, RING_RADIUS, STRAP_LENGTH } from "../hardware";

const materials = {
  metal: new MeshStandardMaterial(),
  strap: new MeshStandardMaterial(),
  tab: [new MeshStandardMaterial(), new MeshStandardMaterial(), new MeshStandardMaterial()] as [
    MeshStandardMaterial,
    MeshStandardMaterial,
    MeshStandardMaterial,
  ],
};

/** 直接读出第 index 个实例的矩阵 */
const poseOf = (mesh: InstancedMesh, index: number): Matrix4 => {
  const matrix = new Matrix4();
  mesh.getMatrixAt(index, matrix);
  return matrix;
};

/** 矩阵的前三个元素：缩成 0 的实例这里是 0 */
const firstRow = (matrix: Matrix4): number[] => Array.from(matrix.elements.slice(0, 3));

describe("createHardwareSet", () => {
  it("挂绳、钥匙圈、皮带扣各一个实例化网格，容量等于挂件数", () => {
    const set = createHardwareSet(6, materials);
    expect(set.meshes).toHaveLength(3);
    expect(set.meshes.map((mesh) => mesh.count)).toEqual([6, 6, 6]);
  });

  it("还没摆姿态的实例缩成 0，不会出现在画面里", () => {
    const set = createHardwareSet(2, materials);
    for (const mesh of set.meshes) expect(firstRow(poseOf(mesh, 0))).toEqual([0, 0, 0]);
  });

  it("setPose 把同一个姿态写给三个网格，没动过的序号保持隐藏", () => {
    const set = createHardwareSet(2, materials);
    const pose = new Matrix4().makeTranslation(3, 14.5, -2);
    set.setPose(1, pose);
    for (const mesh of set.meshes) {
      expect(new Vector3().setFromMatrixPosition(poseOf(mesh, 1)).toArray()).toEqual([3, 14.5, -2]);
      expect(firstRow(poseOf(mesh, 0))).toEqual([0, 0, 0]);
    }
  });
});

describe("createSwing", () => {
  it("主体的悬挂点落在钥匙圈底部", () => {
    const charm = new Group();
    createSwing(charm, new Vector2(0.4, 3.1));
    expect(charm.position.x).toBeCloseTo(-0.4);
    expect(charm.position.y).toBeCloseTo(-STRAP_LENGTH - RING_RADIUS - 3.1);
  });
});
