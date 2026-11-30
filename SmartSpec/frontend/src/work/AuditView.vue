<script setup>
import { computed } from 'vue'
import { useWork } from './context'
import AuditLog from './AuditLog.vue'

/** Tab "Nhật ký" của Công việc (chỉ người có UPDATE_PROJECT). */
const { whId, tick } = useWork()
const base = computed(() => (whId.value ? `/api/projects/${whId.value}/audit-log` : null))
</script>

<template>
  <div class="wk-stack">
    <p class="wk-muted wk-small wk-prewrap">
      Bản ghi chỉ thêm, không sửa hay xóa được: đổi quyền, thêm/xóa thành viên, vòng đời sprint, xóa và xuất dữ liệu trong phần Công việc của dự án. Nhật ký thao tác trên đặc tả nằm ở tab "Nhật ký" phía trên.
    </p>
    <AuditLog :base="base" :tick="tick" />
  </div>
</template>
