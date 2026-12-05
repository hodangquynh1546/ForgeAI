<script setup>
/**
 * Nền logo chuyển động giống trang đăng nhập (AuthShell), dùng cho các trang chính ngoài dự án: trang chủ người dùng và
 * trang quản trị. Cố định giữa vùng nội dung (`offset` = bề rộng thanh bên), nằm dưới nội dung, không nhận chuột.
 */
import AnimatedLogo from '@/components/AnimatedLogo.vue'
defineProps({ offset: { type: Number, default: 0 } })
// Phủ cả màn hình (thanh bên, thanh đầu trang bán trong suốt để thấy nền). Bản nền trang chính nhẹ hơn trang đăng nhập:
// không quầng sáng, ô biểu tượng chỉ còn nét (quầng sáng phóng to cả màn hình thành lớp sương xám ở chế độ tối).
</script>

<template>
  <div class="page-backdrop" aria-hidden="true" :style="{ '--pb-offset': `${offset}px` }">
    <AnimatedLogo variant="background" size="100%" />
  </div>
</template>

<style scoped>
.page-backdrop {
  position: fixed;
  z-index: 0;
  top: 50%;
  left: calc(50% + var(--pb-offset) / 2);
  width: max(100vw, 100vh);
  aspect-ratio: 1;
  transform: translate(-50%, -50%);
  opacity: 0.14;
  pointer-events: none;
}
.page-backdrop :deep(.fl-glow) { display: none; }
.page-backdrop :deep(rect[fill='#0f1733']) { fill: transparent; }
:global([data-theme='dark'] .page-backdrop) { opacity: 0.16; }
@media print { .page-backdrop { display: none; } }
</style>
