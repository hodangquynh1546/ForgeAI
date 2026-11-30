<script setup>
import { computed } from 'vue'

const props = defineProps({ user: { type: Object, default: null } })
// Ảnh đại diện WorkHub là đường dẫn /api/public/... phía backend Công việc, đi qua proxy /wh.
const src = computed(() => (props.user?.avatarUrl ? (props.user.avatarUrl.startsWith('/') ? `/wh${props.user.avatarUrl}` : props.user.avatarUrl) : null))
const initial = computed(() => (props.user?.fullName || '?').trim().split(/\s+/).pop()[0]?.toUpperCase() || '?')
</script>

<template>
  <span v-if="!user" class="wk-avatar wk-avatar-empty" title="Chưa giao" />
  <span v-else class="wk-avatar" :title="user.fullName">
    <img v-if="src" :src="src" :alt="user.fullName" />
    <template v-else>{{ initial }}</template>
  </span>
</template>
