<template>
  <div v-if="loading || hasImpact || error" class="uc-impact" :class="{ 'uc-impact--delete': mode === 'delete' }">
    <div v-if="loading" class="uc-impact__muted">Đang kiểm tra tác động…</div>
    <div v-else-if="error" class="uc-impact__muted">Không kiểm tra được tác động của thay đổi này.</div>
    <template v-else>
      <div class="uc-impact__title">
        <span class="material-symbols-outlined">account_tree</span>
        {{ mode === 'delete' ? 'Xoá use case này sẽ ảnh hưởng tới' : 'Sửa use case này có thể ảnh hưởng tới' }}
      </div>
      <ul class="uc-impact__list">
        <li v-if="impact.testcases.length">
          <strong>{{ impact.testcases.length }} test case</strong>
          <span class="uc-impact__muted">
            — {{ mode === 'delete' ? 'sẽ được đánh dấu "cần xem lại"' : 'sẽ được đánh dấu "cần xem lại" nếu đổi luồng, điều kiện hay quy tắc' }}
          </span>
          <div class="uc-impact__items">{{ preview(impact.testcases.map((t) => t.title)) }}</div>
        </li>
        <li v-if="impact.tables.length">
          <strong>{{ impact.tables.length }} bảng CSDL</strong>
          <span class="uc-impact__muted"> được các test case đó dùng</span>
          <div class="uc-impact__items">{{ preview(impact.tables) }}</div>
        </li>
        <li v-if="impact.diagrams.length">
          <strong>{{ impact.diagrams.length }} sơ đồ</strong>
          <span class="uc-impact__muted"> có nhắc tới use case này (cần cập nhật tay)</span>
          <div class="uc-impact__items">{{ preview(impact.diagrams.map((d) => `${KIND[d.kind]}: ${d.name}`)) }}</div>
        </li>
        <li v-if="impact.task">
          <strong>Task {{ impact.task.key }}</strong>
          <span class="uc-impact__muted">
            bên Công việc{{ impact.task.status ? ` (${impact.task.status})` : '' }}
            — {{ mode === 'delete' ? 'sẽ bị xoá theo' : 'sẽ nhận nội dung mới' }}
          </span>
        </li>
      </ul>
    </template>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { usecaseApi } from '@/api/project'

const props = defineProps({
  versionId: { type: String, default: '' },
  usecaseId: { type: String, default: '' },
  mode: { type: String, default: 'edit' }, // edit | delete
})

const KIND = { usecase: 'Sơ đồ use case', sequence: 'Sơ đồ tuần tự', activity: 'Sơ đồ hoạt động' }
const impact = ref(null)
const loading = ref(false)
const error = ref(false)

const hasImpact = computed(
  () => !!impact.value && (impact.value.testcases.length || impact.value.tables.length || impact.value.diagrams.length || impact.value.task),
)
const preview = (names, n = 4) => names.slice(0, n).join(', ') + (names.length > n ? ` và ${names.length - n} mục khác` : '')

watch(
  () => [props.versionId, props.usecaseId],
  async ([vid, uid]) => {
    impact.value = null
    error.value = false
    if (!vid || !uid) return
    loading.value = true
    try {
      const r = await usecaseApi.getUsecaseImpact(vid, uid)
      impact.value = r.data?.data ?? null
    } catch {
      error.value = true
    } finally {
      loading.value = false
    }
  },
  { immediate: true },
)
</script>

<style scoped>
.uc-impact {
  border: 1px solid var(--border);
  border-radius: var(--radius-sm, 6px);
  background: var(--sunken);
  padding: 10px 12px;
  margin: 10px 0;
  font-size: 13px;
  color: var(--text);
}
.uc-impact--delete {
  border-color: color-mix(in srgb, var(--danger) 40%, var(--border));
}
.uc-impact__title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
  margin-bottom: 6px;
}
.uc-impact__title .material-symbols-outlined {
  font-size: 18px;
}
.uc-impact__list {
  margin: 0;
  padding-left: 18px;
  display: grid;
  gap: 6px;
}
.uc-impact__muted {
  color: var(--muted);
}
.uc-impact__items {
  color: var(--muted);
  font-size: 12px;
  margin-top: 2px;
  overflow-wrap: anywhere;
}
</style>
