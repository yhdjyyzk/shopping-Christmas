<script setup lang="ts">
import { computed, defineAsyncComponent } from "vue";
import type { Product } from "@/data/products";
import { productPhotoUrls } from "@/three/charmModel";

// 按需加载：Swiper 只有打开信息卡才用得上，不放进首屏。
// 画面就绪后的空闲时间会提前加载这个块（见 useShowcase.ts 的 prefetchPhotos），点开时通常已经有了
const ProductGallery = defineAsyncComponent(() => import("./ProductGallery.vue"));

const props = defineProps<{
  product: Product | null;
  open: boolean;
}>();

const emit = defineEmits<{ close: [] }>();

const photos = computed(() => (props.product ? productPhotoUrls(props.product) : []));
</script>

<template>
  <Transition name="sheet">
    <section
      v-if="open && product"
      class="sheet"
      role="dialog"
      aria-modal="true"
      :aria-label="product.name"
    >
      <button class="sheet__close" type="button" aria-label="关闭" @click="emit('close')">✕</button>
      <div class="sheet__photo-slot">
        <ProductGallery :key="product.id" :photos="photos" :name="product.name" />
      </div>
      <div class="sheet__info">
        <h2 class="sheet__name">{{ product.name }}</h2>
        <p class="sheet__price">
          <template v-if="product.price != null">¥{{ product.price.toFixed(2) }}</template>
          <template v-else>价格待定</template>
        </p>
        <p v-if="product.size" class="sheet__size">尺寸 {{ product.size }}</p>
        <a
          v-if="product.link"
          class="sheet__buy"
          :href="product.link"
          target="_blank"
          rel="noopener"
          >去购买</a
        >
        <button v-else class="sheet__buy sheet__buy--disabled" type="button" disabled>
          购买链接待添加
        </button>
      </div>
    </section>
  </Transition>
</template>

<style scoped>
.sheet {
  position: absolute;
  left: 12px;
  right: 12px;
  bottom: calc(12px + env(safe-area-inset-bottom));
  display: flex;
  gap: 16px;
  padding: 16px;
  border-radius: 20px;
  background: rgba(255, 253, 248, 0.96);
  color: #1f2430;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.35);
}

.sheet__close {
  position: absolute;
  top: 8px;
  right: 8px;
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: 50%;
  background: rgba(31, 36, 48, 0.08);
  color: #1f2430;
  font-size: 14px;
}

/* 照片区：大小由这个外框固定，轮播代码还在加载时版面也不会跳；一张图时照片等比缩放到框内 */
.sheet__photo-slot {
  flex: none;
  width: 40%;
  height: 172px;
  border-radius: 12px;
  background: #f1ebe2;
}

.sheet__info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-right: 24px;
}

.sheet__name {
  margin: 0;
  font-size: 17px;
  font-weight: 600;
}

.sheet__price {
  margin: 0;
  color: #c8322b;
  font-size: 22px;
  font-weight: 700;
}

.sheet__size {
  margin: 0;
  color: rgba(31, 36, 48, 0.6);
  font-size: 13px;
}

.sheet__buy {
  margin-top: auto;
  padding: 10px 16px;
  border: 0;
  border-radius: 999px;
  background: #c8322b;
  color: #fff;
  font-size: 15px;
  font-weight: 600;
  text-align: center;
  text-decoration: none;
}

.sheet__buy--disabled {
  background: rgba(31, 36, 48, 0.12);
  color: rgba(31, 36, 48, 0.5);
}

.sheet-enter-active,
.sheet-leave-active {
  transition:
    transform 0.3s ease,
    opacity 0.3s ease;
}

.sheet-enter-from,
.sheet-leave-to {
  opacity: 0;
  transform: translateY(24px);
}
</style>
