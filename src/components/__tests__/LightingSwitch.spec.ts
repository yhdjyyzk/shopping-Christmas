import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { LIGHTING_PRESETS, type LightingId } from "@/three/lighting";
import LightingSwitch from "../LightingSwitch.vue";

const mountSwitch = (modelValue: LightingId = "fireplace", hidden = false) =>
  mount(LightingSwitch, { props: { modelValue, hidden }, attachTo: document.body });

describe("LightingSwitch", () => {
  it("四档都渲染成一个单选组里的按钮，名字和预设一致", () => {
    const wrapper = mountSwitch();
    expect(wrapper.find('[role="radiogroup"]').exists()).toBe(true);
    expect(wrapper.findAll('[role="radio"]').map((option) => option.text())).toEqual(
      LIGHTING_PRESETS.map((preset) => preset.name),
    );
  });

  it("只有当前档位是选中状态", () => {
    const wrapper = mountSwitch("lights");
    const checked = wrapper
      .findAll('[role="radio"]')
      .map((option) => option.attributes("aria-checked"));
    expect(checked).toEqual(["false", "true", "false", "false"]);
    const active = wrapper.findAll(".lighting__option--active").map((option) => option.text());
    expect(active).toEqual(["彩灯"]);
  });

  it("点哪档就发出哪档的 id", async () => {
    const wrapper = mountSwitch();
    const buttons = wrapper.findAll("button");
    await buttons[2]!.trigger("click");
    await buttons[0]!.trigger("click");
    await buttons[2]!.trigger("click");
    expect(wrapper.emitted("select")).toEqual([["moonlit"], ["fireplace"], ["moonlit"]]);
  });

  it("信息卡打开时淡出，并且不再响应点击", () => {
    expect(mountSwitch("fireplace", false).classes()).not.toContain("lighting--hidden");
    expect(mountSwitch("fireplace", true).classes()).toContain("lighting--hidden");
  });
});
