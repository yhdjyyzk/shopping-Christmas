<script setup lang="ts">
import type { Product } from "@/data/products";
import { productPhotoUrl } from "@/three/charmModel";

defineProps<{ products: Product[] }>();
</script>

<template>
  <!-- 浏览器不支持 WebGL2 时的降级展示 -->
  <ul class="grid" aria-label="商品列表">
    <li v-for="product in products" :key="product.id" class="grid__card">
      <img
        class="grid__photo"
        :src="productPhotoUrl(product.id)"
        :alt="product.name"
        loading="lazy"
      />
      <h2 class="grid__name">{{ product.name }}</h2>
      <p class="grid__price">
        <template v-if="product.price != null">¥{{ product.price.toFixed(2) }}</template>
        <template v-else>价格待定</template>
      </p>
      <p v-if="product.size" class="grid__size">{{ product.size }}</p>
      <a v-if="product.link" class="grid__buy" :href="product.link" target="_blank" rel="noopener"
        >去购买</a
      >
    </li>
  </ul>
</template>

<style scoped>
.grid {
  flex: 1;
  margin: 0;
  padding: 8px 12px calc(16px + env(safe-area-inset-bottom));
  list-style: none;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 12px;
  align-content: start;
}

.grid__card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px;
  border-radius: 16px;
  background: rgba(255, 253, 248, 0.94);
  color: #1f2430;
}

.grid__photo {
  width: 100%;
  aspect-ratio: 4 / 5;
  object-fit: contain;
  border-radius: 10px;
  background: #f1ebe2;
}

.grid__name {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
}

.grid__price {
  margin: 0;
  color: #c8322b;
  font-size: 16px;
  font-weight: 700;
}

.grid__size {
  margin: 0;
  color: rgba(31, 36, 48, 0.6);
  font-size: 12px;
}

.grid__buy {
  margin-top: 4px;
  padding: 6px;
  border-radius: 999px;
  background: #c8322b;
  color: #fff;
  font-size: 13px;
  text-align: center;
  text-decoration: none;
}
</style>
