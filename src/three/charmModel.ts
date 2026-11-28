// 3D 挂件模型数据：由 scripts/build-models.ts 生成，运行时据此挤出几何体。
// 单位：像素（贴图坐标），scale 用于换算成厘米。
import type { Product } from "@/data/products";

export type ModelPoint = [number, number];

export interface CharmModel {
  /** 贴图宽度（像素） */
  width: number;
  /** 贴图高度（像素） */
  height: number;
  /** 厘米 / 像素 */
  scale: number;
  /** 厚度（厘米） */
  thicknessCm: number;
  /** 主体主色（#rrggbb），用于背面材质 */
  color: string;
  /** 悬挂点（贴图像素坐标）：钥匙圈穿过主体的位置 */
  hang: ModelPoint;
  /** 轮廓：每个元素是一个多边形，[外轮廓, ...洞] */
  polygons: ModelPoint[][][];
}

const modelsBase = (): string => `${import.meta.env.BASE_URL}models`;
// 读取 import.meta.env 要放在函数里：建图脚本在 Node 下也会引用这个文件

export function modelJsonUrl(id: string): string {
  return `${modelsBase()}/${id}.json`;
}

export function modelTextureUrl(id: string): string {
  return `${modelsBase()}/${id}.webp`;
}

/** 照片文件名：第一张是建图时裁出的实物图，之后每个角度依次编号（<id>-2、<id>-3 …） */
export function photoFileName(id: string, index = 0): string {
  return index === 0 ? `${id}.webp` : `${id}-${index + 1}.webp`;
}

/** 商品照片（建图时从原图裁出），给底部信息卡用 */
export function productPhotoUrl(id: string, index = 0): string {
  return `${import.meta.env.BASE_URL}photos/${photoFileName(id, index)}`;
}

/** 信息卡里轮播的全部照片，顺序和 `source.moreImages` 一致 */
export function productPhotoUrls(product: Pick<Product, "id" | "source">): string[] {
  return Array.from({ length: 1 + (product.source.moreImages?.length ?? 0) }, (_, index) =>
    productPhotoUrl(product.id, index),
  );
}
