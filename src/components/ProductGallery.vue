<script setup lang="ts">
import { Pagination } from "swiper/modules";
import { Swiper, SwiperSlide } from "swiper/vue";
import "swiper/css";
import "swiper/css/pagination";

// 这个组件按需加载（见 ProductSheet.vue）：Swiper 只在打开信息卡时才需要，不进首屏
defineProps<{
  photos: string[];
  /** 商品名，用在图片的替代文字里 */
  name: string;
}>();

const modules = [Pagination];
const photoAlt = (name: string, index: number): string =>
  index === 0 ? `${name} 实物图` : `${name} 实拍图 ${index + 1}`;
</script>

<template>
  <Swiper
    v-if="photos.length > 1"
    class="gallery"
    :modules="modules"
    :pagination="{ clickable: true }"
    :speed="250"
  >
    <SwiperSlide v-for="(photo, index) in photos" :key="photo" class="gallery__slide">
      <img class="gallery__photo" :src="photo" :alt="photoAlt(name, index)" />
    </SwiperSlide>
  </Swiper>
  <img v-else class="gallery__photo" :src="photos[0] ?? ''" :alt="photoAlt(name, 0)" />
</template>

<style scoped>
/* 多张照片：横向轮播，高度固定，每张照片等比缩放到框内 */
.gallery {
  --swiper-pagination-color: #c8322b;
  --swiper-pagination-bullet-inactive-color: #1f2430;
  --swiper-pagination-bullet-inactive-opacity: 0.4;
  --swiper-pagination-bullet-width: 7px;
  --swiper-pagination-bullet-height: 7px;
  --swiper-pagination-bottom: 6px;

  width: 100%;
  height: 100%;
  border-radius: 12px;
  background: #f1ebe2;
}

.gallery__slide {
  display: flex;
  align-items: center;
  justify-content: center;
  background: #f1ebe2;
}

.gallery__photo {
  width: 100%;
  height: 100%;
  object-fit: contain;
}
</style>
