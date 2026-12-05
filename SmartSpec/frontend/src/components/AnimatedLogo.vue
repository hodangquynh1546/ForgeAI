<script setup>
/**
 * Logo ForgeAI dạng vector (nét ở mọi cỡ) có chuyển động:
 * - 6 biểu tượng (yêu cầu, tài liệu, thiết kế, mã nguồn, triển khai, đóng gói) chạy theo quỹ đạo elip quanh chữ "A",
 *   luôn đứng thẳng (animateMotion, không xoay theo đường).
 * - Quầng sáng nền đổi sắc chậm; dải vô cực có vệt sáng chạy dọc.
 * - Cỡ nhỏ (< 56px) thay biểu tượng bằng chấm sáng để vẫn đọc được.
 * - variant="background": không khung bo góc, nền trong suốt, dùng làm hình nền lớn.
 * Người dùng bật "giảm chuyển động" (prefers-reduced-motion) hoặc animated=false → đứng yên.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps({
  size: { type: [Number, String], default: 40 },
  animated: { type: Boolean, default: true },
  variant: { type: String, default: 'mark' }, // 'mark' | 'background'
  title: { type: String, default: 'ForgeAI' },
})

// id gradient/clip riêng cho mỗi logo (một trang có nhiều logo)
globalThis.__forgeLogoSeq = (globalThis.__forgeLogoSeq || 0) + 1
const uid = `fl${globalThis.__forgeLogoSeq}`
const id = (n) => `${uid}-${n}`
const url = (n) => `url(#${id(n)})`

const reduced = ref(false)
let mq
const onMq = () => (reduced.value = !!mq?.matches)
onMounted(() => {
  mq = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  onMq()
  mq?.addEventListener?.('change', onMq)
})
onBeforeUnmount(() => mq?.removeEventListener?.('change', onMq))

const px = computed(() => (typeof props.size === 'number' ? `${props.size}px` : props.size))
const numeric = computed(() => (typeof props.size === 'number' ? props.size : parseFloat(props.size) || 400))
const compact = computed(() => props.variant === 'mark' && numeric.value < 56)
const moving = computed(() => props.animated && !reduced.value)
const isBg = computed(() => props.variant === 'background')

// Quỹ đạo elip tâm (128,128), bán trục 104 × 74
const ORBIT = 'M 24 128 A 104 74 0 1 1 232 128 A 104 74 0 1 1 24 128 Z'
const DUR = 36
const ICONS = ['checklist', 'doc', 'pen', 'box', 'rocket', 'code']
// Vị trí tĩnh (khi không chuyển động) trên elip, cùng thứ tự với animateMotion (bắt đầu ở bên trái, chạy theo chiều kim đồng hồ)
const staticPos = ICONS.map((_, i) => {
  const t = Math.PI + (i / ICONS.length) * 2 * Math.PI
  return { x: 128 + 104 * Math.cos(t), y: 128 + 74 * Math.sin(t) }
})
</script>

<template>
  <svg
    class="forge-logo"
    :class="{ 'forge-logo--bg': isBg, 'forge-logo--still': !moving }"
    :width="px"
    :height="px"
    viewBox="0 0 256 256"
    role="img"
    :aria-label="title"
    :aria-hidden="isBg ? 'true' : undefined"
  >
    <title v-if="!isBg">{{ title }}</title>
    <defs>
      <linearGradient :id="id('bg')" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#0b1230" />
        <stop offset="1" stop-color="#05081a" />
      </linearGradient>
      <radialGradient :id="id('glowA')" cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stop-color="#4f6bff" stop-opacity="0.75" />
        <stop offset="1" stop-color="#4f6bff" stop-opacity="0" />
      </radialGradient>
      <radialGradient :id="id('glowB')" cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stop-color="#a35bff" stop-opacity="0.7" />
        <stop offset="1" stop-color="#a35bff" stop-opacity="0" />
      </radialGradient>
      <linearGradient :id="id('ribbon')" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#2f6bff" />
        <stop offset="0.55" stop-color="#5a5cff" />
        <stop offset="1" stop-color="#b06bff" />
      </linearGradient>
      <linearGradient :id="id('a')" x1="0" y1="1" x2="1" y2="0">
        <stop offset="0" stop-color="#5b8cff" />
        <stop offset="1" stop-color="#e4dcff" />
      </linearGradient>
      <linearGradient :id="id('shine')" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#fff" stop-opacity="0" />
        <stop offset="0.5" stop-color="#fff" stop-opacity="0.85" />
        <stop offset="1" stop-color="#fff" stop-opacity="0" />
      </linearGradient>
      <filter :id="id('soft')" x="-50%" y="-50%" width="200%" height="200%">
        <feGaussianBlur stdDeviation="6" />
      </filter>
      <clipPath :id="id('frame')"><rect width="256" height="256" rx="56" /></clipPath>
      <path :id="id('orbit')" :d="ORBIT" />
    </defs>

    <g :clip-path="isBg ? undefined : url('frame')">
      <!-- Nền + quầng sáng đổi sắc -->
      <rect v-if="!isBg" width="256" height="256" :fill="url('bg')" />
      <g class="fl-glow">
        <circle cx="86" cy="96" r="96" :fill="url('glowA')" class="fl-glow-a" />
        <circle cx="176" cy="164" r="92" :fill="url('glowB')" class="fl-glow-b" />
      </g>

      <!-- Quỹ đạo -->
      <ellipse cx="128" cy="128" rx="104" ry="74" fill="none" stroke="#8fa2ff" stroke-opacity="0.35" stroke-width="1.5" />

      <!-- Dải vô cực + mũi tên -->
      <g fill="none" stroke-linecap="round" stroke-linejoin="round">
        <path
          class="fl-ribbon"
          d="M 128 128 C 154 160 204 168 212 128 C 218 96 172 88 128 128 C 84 168 38 160 44 128 C 50 92 102 96 128 128"
          :stroke="url('ribbon')"
          stroke-width="20"
        />
        <path
          v-if="moving"
          class="fl-ribbon-shine"
          d="M 128 128 C 154 160 204 168 212 128 C 218 96 172 88 128 128 C 84 168 38 160 44 128 C 50 92 102 96 128 128"
          stroke="#ffffff"
          stroke-opacity="0.55"
          stroke-width="5"
          pathLength="100"
          stroke-dasharray="14 86"
        />
        <path d="M 210 94 L 230 111 L 210 128" :stroke="url('ribbon')" stroke-width="12" />
      </g>

      <!-- Chữ A (chevron) -->
      <path d="M 82 178 L 128 76 L 174 178" fill="none" :stroke="url('a')" stroke-width="26" stroke-linejoin="round" stroke-linecap="round" />
      <path d="M 82 178 L 128 76 L 174 178" fill="none" stroke="#ffffff" stroke-opacity="0.18" stroke-width="6" stroke-linejoin="round" stroke-linecap="round" :filter="url('soft')" />

      <!-- Biểu tượng chạy trên quỹ đạo -->
      <g v-for="(name, i) in ICONS" :key="name" :transform="moving ? undefined : `translate(${staticPos[i].x} ${staticPos[i].y})`">
        <animateMotion v-if="moving" :dur="`${DUR}s`" repeatCount="indefinite" :begin="`${-(DUR / ICONS.length) * i}s`" rotate="0">
          <mpath :href="`#${id('orbit')}`" />
        </animateMotion>
        <circle v-if="compact" r="9" fill="#c9d4ff" class="fl-dot" />
        <g v-else>
          <rect x="-17" y="-17" width="34" height="34" rx="9" fill="#0f1733" stroke="#8fa2ff" stroke-opacity="0.55" stroke-width="1.5" />
          <g fill="none" stroke="#e8ecff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <template v-if="name === 'checklist'">
              <path d="M -10 -6 l 2.5 2.5 l 4 -4.5" /><path d="M 0 -5 h 9" />
              <path d="M -10 5 l 2.5 2.5 l 4 -4.5" /><path d="M 0 6 h 9" />
            </template>
            <template v-else-if="name === 'doc'">
              <path d="M -7 -10 h 9 l 5 5 v 15 h -14 z" /><path d="M -3 0 h 6 M -3 5 h 6" />
            </template>
            <template v-else-if="name === 'pen'">
              <path d="M 0 -11 l 8 9 l -4 9 h -8 l -4 -9 z" /><path d="M 0 -2 v 5" /><path d="M -8 11 h 16" />
            </template>
            <template v-else-if="name === 'box'">
              <path d="M 0 -10 l 10 5 v 11 l -10 5 l -10 -5 v -11 z" /><path d="M -10 -5 l 10 5 l 10 -5 M 0 0 v 11" />
            </template>
            <template v-else-if="name === 'rocket'">
              <path d="M 6 -10 c -7 1 -12 7 -13 13 l 5 5 c 6 -1 12 -6 13 -13 z" /><path d="M -7 3 l -4 1 l 3 -6 M 3 8 l -1 4 l 6 -3" />
              <circle cx="2" cy="-2" r="2" />
            </template>
            <template v-else>
              <path d="M -5 -6 l -6 6 l 6 6 M 5 -6 l 6 6 l -6 6 M 2 -9 l -4 18" />
            </template>
          </g>
        </g>
      </g>
    </g>
  </svg>
</template>

<style scoped>
.forge-logo { display: block; flex: none; }
.forge-logo--bg { overflow: visible; }

.fl-glow { animation: fl-hue 18s ease-in-out infinite alternate; transform-origin: 128px 128px; }
.fl-glow-a { animation: fl-drift-a 14s ease-in-out infinite alternate; }
.fl-glow-b { animation: fl-drift-b 16s ease-in-out infinite alternate; }
.fl-ribbon-shine { animation: fl-shine 4.5s linear infinite; }
.fl-dot { animation: fl-pulse 3s ease-in-out infinite; }

@keyframes fl-hue { from { filter: hue-rotate(0deg); } to { filter: hue-rotate(70deg); } }
@keyframes fl-drift-a { from { transform: translate(0, 0); } to { transform: translate(40px, 30px); } }
@keyframes fl-drift-b { from { transform: translate(0, 0); } to { transform: translate(-44px, -34px); } }
@keyframes fl-shine { from { stroke-dashoffset: 100; } to { stroke-dashoffset: 0; } }
@keyframes fl-pulse { 50% { opacity: 0.55; } }

.forge-logo--still .fl-glow,
.forge-logo--still .fl-glow-a,
.forge-logo--still .fl-glow-b,
.forge-logo--still .fl-dot { animation: none; }
@media (prefers-reduced-motion: reduce) {
  .fl-glow, .fl-glow-a, .fl-glow-b, .fl-dot, .fl-ribbon-shine { animation: none; }
}
</style>
