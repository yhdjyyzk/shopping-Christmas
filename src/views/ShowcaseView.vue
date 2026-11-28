<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue";
import { products, shop } from "@/data/products";
import { useShowcase, type ShowcaseStats } from "@/three/useShowcase";
import ProductGrid from "@/components/ProductGrid.vue";
import ProductSheet from "@/components/ProductSheet.vue";

const stage = ref<HTMLElement | null>(null);
// 需要画面稳定的场合（截图对比）在网址里加 #fixed，关掉自适应分辨率
const adaptive = !window.location.hash.includes("fixed");
// 网址带 #debug 时显示性能浮层（正式构建也可用），用来在手机上直接看帧率和加载数据
const debug = window.location.hash.includes("debug");
const { supported, progress, error, focused, unfocus, focus, screenPoint, stats } = useShowcase(
  stage,
  { adaptive },
);
const percent = computed(() => Math.round(progress.value * 100));

const debugStats = ref<ShowcaseStats | null>(null);
let debugTimer = 0;
if (debug) {
  debugTimer = window.setInterval(() => {
    debugStats.value = stats();
  }, 500);
  onBeforeUnmount(() => window.clearInterval(debugTimer));
}

// 把钩子暴露给自动化测试和 #debug 模式：按商品 id 聚焦、查询挂件在页面上的位置、读取性能统计
if (import.meta.env.DEV || debug) {
  (window as unknown as { __showcase?: unknown }).__showcase = { focus, screenPoint, stats };
}
</script>

<template>
  <main class="showcase">
    <header class="showcase__header" :class="{ 'showcase__header--hidden': focused }">
      <h1 class="showcase__brand">{{ shop.name }}</h1>
      <p class="showcase__slogan">{{ shop.slogan }}</p>
    </header>

    <div v-if="supported" ref="stage" class="showcase__stage"></div>
    <ProductGrid v-else :products="products" />

    <p v-if="supported && !focused && !error" class="showcase__hint">{{ shop.hint }}</p>

    <div v-if="supported && error" class="showcase__status" role="alert">{{ error }}</div>
    <div v-else-if="supported && progress < 1" class="showcase__status">布展中 {{ percent }}%</div>

    <output v-if="debug && debugStats" class="showcase__debug" aria-label="性能统计">
      <span>{{ debugStats.fps.toFixed(0) }} fps</span>
      <span>掉帧 {{ (debugStats.jank * 100).toFixed(0) }}%</span>
      <span>渲染 {{ debugStats.renderMs.toFixed(1) }} ms</span>
      <span
        >加载
        {{ debugStats.loadMs === null ? "…" : `${(debugStats.loadMs / 1000).toFixed(2)} s` }}</span
      >
      <span
        >初始化 {{ debugStats.setupMs === null ? "…" : `${debugStats.setupMs.toFixed(0)} ms` }} ·
        建模 {{ debugStats.buildMs === null ? "…" : `${debugStats.buildMs.toFixed(1)} ms` }} · 编译
        {{ debugStats.compileMs === null ? "…" : `${debugStats.compileMs.toFixed(0)} ms` }}</span
      >
      <span
        >绘制 {{ debugStats.calls }} · 三角形 {{ (debugStats.triangles / 1000).toFixed(1) }}k</span
      >
      <span
        >{{ debugStats.width }}×{{ debugStats.height }} @{{ debugStats.pixelRatio }}x{{
          debugStats.qualityLocked ? "（已锁定）" : ""
        }}</span
      >
    </output>

    <ProductSheet :product="focused" :open="focused !== null" @close="unfocus" />
  </main>
</template>

<style scoped>
.showcase {
  position: fixed;
  inset: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.showcase__header {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  z-index: 2;
  padding: calc(12px + env(safe-area-inset-top)) 16px 0;
  text-align: center;
  pointer-events: none;
}

.showcase__brand {
  margin: 0;
  color: var(--gold);
  font-size: 18px;
  font-weight: 700;
  letter-spacing: 0.3em;
}

.showcase__slogan {
  margin: 4px 0 0;
  color: var(--muted);
  font-size: 12px;
  letter-spacing: 0.1em;
}

/* 聚焦到某件商品时，挂件会顶到画面上方，标题让位 */
.showcase__header--hidden {
  opacity: 0;
}

.showcase__header {
  transition: opacity 0.3s ease;
}

/* 宽屏时展台在画面正中、星星很高，标题挪到左上角免得挡住 */
@media (min-width: 768px) {
  .showcase__header {
    padding: 20px 24px 0;
    text-align: left;
  }
}

.showcase__stage {
  position: relative;
  flex: 1;
  min-height: 0;
}

.showcase__stage :deep(canvas) {
  display: block;
  width: 100%;
  height: 100%;
}

.showcase__hint,
.showcase__status {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  margin: 0;
  padding: 6px 14px;
  border-radius: 999px;
  background: rgba(255, 253, 248, 0.14);
  color: var(--muted);
  font-size: 12px;
  white-space: nowrap;
  pointer-events: none;
}

.showcase__hint {
  bottom: calc(16px + env(safe-area-inset-bottom));
}

.showcase__status {
  top: 50%;
  background: rgba(255, 253, 248, 0.9);
  color: #1f2430;
  font-size: 14px;
  transition: opacity 0.3s ease;
}

/* #debug 性能浮层：贴在左上角、标题下方，不挡商品 */
.showcase__debug {
  position: absolute;
  top: calc(64px + env(safe-area-inset-top));
  left: 8px;
  z-index: 3;
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 6px 8px;
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.6);
  color: #9fe8a0;
  font:
    11px/1.5 ui-monospace,
    SF Mono,
    Menlo,
    monospace;
  pointer-events: none;
}
</style>
