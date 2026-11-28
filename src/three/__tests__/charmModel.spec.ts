import { describe, expect, it } from "vitest";
import type { Product } from "@/data/products";
import { modelJsonUrl, modelTextureUrl, productPhotoUrl, productPhotoUrls } from "../charmModel.ts";

const product = (moreImages: Product["source"]["moreImages"]): Product => ({
  id: "christmas-tree",
  name: "圣诞树圣诞老人挂件",
  source: {
    image: "assets-src/products/christmas/source.png",
    instance: 1,
    widthCm: 6.5,
    hang: [405, 982],
    moreImages,
  },
});

describe("模型资源地址", () => {
  it("模型和贴图放在 models 目录下", () => {
    expect(modelJsonUrl("christmas-tree")).toBe("/models/christmas-tree.json");
    expect(modelTextureUrl("christmas-tree")).toBe("/models/christmas-tree.webp");
  });
});

describe("productPhotoUrl", () => {
  it("第一张是建图时裁出的实物图，之后每个角度依次编号", () => {
    expect(productPhotoUrl("christmas-tree")).toBe("/photos/christmas-tree.webp");
    expect(productPhotoUrl("christmas-tree", 1)).toBe("/photos/christmas-tree-2.webp");
    expect(productPhotoUrl("christmas-tree", 2)).toBe("/photos/christmas-tree-3.webp");
  });
});

describe("productPhotoUrls", () => {
  it("没有其余角度的照片时只有一张", () => {
    expect(productPhotoUrls(product(undefined))).toEqual(["/photos/christmas-tree.webp"]);
  });

  it("按数据里登记的顺序列出全部照片", () => {
    const crop: [number, number, number, number] = [0, 0, 10, 10];
    expect(
      productPhotoUrls(
        product([
          { image: "a.png", crop },
          { image: "b.png", crop },
        ]),
      ),
    ).toEqual([
      "/photos/christmas-tree.webp",
      "/photos/christmas-tree-2.webp",
      "/photos/christmas-tree-3.webp",
    ]);
  });
});
