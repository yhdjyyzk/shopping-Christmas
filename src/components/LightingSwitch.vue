<script setup lang="ts">
import { LIGHTING_PRESETS, type LightingId } from "@/three/lighting";

// 四档灯光氛围的切换按钮。只有几个按钮，不像轮播那样带着第三方库，所以直接 import
defineProps<{
  modelValue: LightingId;
  /** 信息卡打开时淡出，给信息卡让位 */
  hidden?: boolean;
}>();

const emit = defineEmits<{ select: [id: LightingId] }>();
</script>

<template>
  <div
    class="lighting"
    :class="{ 'lighting--hidden': hidden }"
    role="radiogroup"
    aria-label="灯光氛围"
  >
    <button
      v-for="preset in LIGHTING_PRESETS"
      :key="preset.id"
      class="lighting__option"
      :class="{ 'lighting__option--active': preset.id === modelValue }"
      type="button"
      role="radio"
      :aria-checked="preset.id === modelValue"
      @click="emit('select', preset.id)"
    >
      <span class="lighting__dot" :style="{ background: preset.swatch }" />
      <span class="lighting__name">{{ preset.name }}</span>
    </button>
  </div>
</template>

<style scoped>
.lighting {
  position: absolute;
  bottom: calc(56px + env(safe-area-inset-bottom));
  /* 左右贴零再自动居中：不能用 left: 50% + translateX，那样可用宽度只剩半屏，文字会折行 */
  left: 0;
  right: 0;
  margin: 0 auto;
  width: max-content;
  z-index: 2;
  display: flex;
  gap: 2px;
  padding: 4px;
  border-radius: 999px;
  background: var(--pill);
  transition:
    opacity 0.3s ease,
    background 0.6s ease;
}

.lighting--hidden {
  opacity: 0;
  pointer-events: none;
}

.lighting__option {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 5px;
  padding: 7px 11px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--muted);
  font-size: 12px;
  font-family: inherit;
  white-space: nowrap;
  transition:
    background 0.3s ease,
    color 0.3s ease;
}

.lighting__option--active {
  background: var(--pill-active);
  color: var(--fg);
}

.lighting__dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  /* 色块本身在按钮里也跟着过渡 */
  transition: background 0.6s ease;
}

.lighting__name {
  letter-spacing: 0.1em;
}
</style>
