import { flushPromises, mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import type { Product } from "@/data/products";
import ProductSheet from "../ProductSheet.vue";

const crop: [number, number, number, number] = [0, 0, 10, 10];

const product = (moreImages?: Product["source"]["moreImages"]): Product => ({
  id: "christmas-tree",
  name: "圣诞树圣诞老人挂件",
  price: 14.8,
  size: "8 × 6.5 cm",
  source: {
    image: "assets-src/products/christmas/source.png",
    instance: 1,
    widthCm: 6.5,
    hang: [405, 982],
    moreImages,
  },
});

// 照片区是按需加载的组件，挂载后要等它加载完（见 untilPhotos）
const mountSheet = async (value: Product | null): Promise<ReturnType<typeof mount>> => {
  const wrapper = mount(ProductSheet, {
    props: { product: value, open: true },
    attachTo: document.body,
  });
  await flushPromises();
  return wrapper;
};

const photoSources = (wrapper: ReturnType<typeof mount>): (string | undefined)[] =>
  wrapper.findAll(".sheet__photo-slot img").map((photo) => photo.attributes("src"));

// 照片区是按需加载的组件：等它加载完、指定数量的图片出现
const untilPhotos = async (wrapper: ReturnType<typeof mount>, count: number): Promise<void> => {
  await vi.waitFor(() => expect(wrapper.findAll(".sheet__photo-slot img").length).toBe(count));
};

describe("ProductSheet", () => {
  it("只有一张照片时直接显示图片，不建轮播", async () => {
    const wrapper = await mountSheet(product());
    await untilPhotos(wrapper, 1);
    expect(photoSources(wrapper)).toEqual(["/photos/christmas-tree.webp"]);
    expect(wrapper.find(".swiper").exists()).toBe(false);
    wrapper.unmount();
  });

  it("有其余角度的照片时每张图一个滑动页", async () => {
    const wrapper = await mountSheet(product([{ image: "a.png", crop }]));
    await untilPhotos(wrapper, 2);
    expect(photoSources(wrapper)).toEqual([
      "/photos/christmas-tree.webp",
      "/photos/christmas-tree-2.webp",
    ]);
    expect(wrapper.findAll(".swiper-slide").length).toBe(2);
    wrapper.unmount();
  });

  it("换一个商品时照片跟着换", async () => {
    const wrapper = await mountSheet(product([{ image: "a.png", crop }]));
    await untilPhotos(wrapper, 2);
    await wrapper.setProps({
      product: { ...product(), id: "christmas-reindeer", name: "驯鹿袜子挂件" },
    });
    await untilPhotos(wrapper, 1);
    expect(photoSources(wrapper)).toEqual(["/photos/christmas-reindeer.webp"]);
    expect(wrapper.find(".swiper").exists()).toBe(false);
    wrapper.unmount();
  });

  it("没有聚焦的商品时不显示", async () => {
    const wrapper = await mountSheet(null);
    expect(wrapper.find(".sheet").exists()).toBe(false);
    wrapper.unmount();
  });
});
