<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import AuditLog from '../AuditLog.vue'
import '../work.css'

/** Nhật ký của một workspace (/org/workspaces/:id/audit) hoặc hoạt động của chính mình (/org/activity). */
const route = useRoute()
const workspaceId = computed(() => route.params.workspaceId || null)
const base = computed(() => (workspaceId.value ? `/api/workspaces/${workspaceId.value}/audit-log` : '/api/me/audit-log'))
</script>

<template>
  <div class="wk wk-page">
    <router-link :to="workspaceId ? `/org/workspaces/${workspaceId}` : '/org'" class="wk-muted wk-small">← {{ workspaceId ? 'Về workspace' : 'Tổ chức' }}</router-link>
    <h2 style="font-size: 20px">{{ workspaceId ? 'Nhật ký hoạt động của workspace' : 'Hoạt động của tôi' }}</h2>
    <p class="wk-muted wk-prewrap">
      {{
        workspaceId
          ? 'Bản ghi chỉ thêm, không sửa hay xóa được: ai đã đổi quyền, thêm hoặc xóa thành viên, xóa dữ liệu, xuất dữ liệu trong workspace này.'
          : 'Các hành động quan trọng của chính bạn trong phần Công việc, kể cả đăng nhập thành công và thất bại. Thấy điều lạ thì hãy đổi mật khẩu ngay.'
      }}
    </p>
    <AuditLog :base="base" :mine="!workspaceId" :export-path="workspaceId ? `/api/workspaces/${workspaceId}/audit-log/export` : null" />
  </div>
</template>
