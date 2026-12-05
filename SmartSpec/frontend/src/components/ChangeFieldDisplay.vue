<template>
  <div class="change-field-display">
    <div
      v-for="(value, key) in filteredData"
      :key="key"
      class="field-item"
      :class="getFieldClass(key)"
    >
      <div class="field-label">
        <span class="field-name">{{ formatFieldName(key) }}</span>
        <span v-if="isImportantField(key)" class="important-badge">Quan trọng</span>
      </div>
      <div class="field-value">
        <FieldValueRenderer
          :value="value"
          :field-name="key"
          :entity-type="entityType"
        />
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import FieldValueRenderer from './FieldValueRenderer.vue'
import { fieldLabel } from '@/utils/fieldLabels'
import { isVisibleEntry } from '@/utils/hideTechnical'

const props = defineProps({
  data: { type: Object, required: true },
  entityType: { type: String, default: '' },
})

// Trường quan trọng theo loại đối tượng (luôn hiện, gắn nhãn "Quan trọng")
const FIELD_MAP = {
  requirement: ['name', 'goal', 'priority', 'role', 'tasks'],
  input: ['name', 'type', 'description', 'format'],
  output: ['name', 'type', 'description', 'format'],
  database: ['name', 'description'],
  table: ['name', 'description', 'columns'],
  column: ['name', 'type', 'nullable', 'is_primary_key'],
  relationship: ['from_table', 'to_table', 'type'],
  testcase: ['title', 'description', 'status', 'priority', 'test_type'],
  uml: ['name', 'description', 'type'],
  activity_diagram: ['name', 'description', 'nodes', 'edges'],
  sequence_diagram: ['name', 'description', 'lifelines', 'messages'],
  usecase_diagram: ['name', 'description', 'actors', 'usecases'],
}
// Trường kỹ thuật không hiện
const EXCLUDE = ['_id', '__v', 'created_at', 'updated_at', 'created_by', 'updated_by', 'position', 'metadata', 'internal']

const importantFields = computed(() => FIELD_MAP[props.entityType] || ['name', 'description', 'id'])
const shouldIncludeField = (key) => !EXCLUDE.includes(key) && !key.startsWith('_')
const isImportantField = (key) => importantFields.value.includes(key)
const getFieldClass = (key) => ({ 'field-important': isImportantField(key), 'field-secondary': !isImportantField(key) })
const formatFieldName = (key) => fieldLabel(key)

const filteredData = computed(() => {
  const out = {}
  for (const key in props.data) {
    if ((isImportantField(key) || shouldIncludeField(key)) && isVisibleEntry(key, props.data[key])) out[key] = props.data[key]
  }
  return out
})
</script>

<style scoped>
.change-field-display {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.field-item {
  padding: 12px;
  background: var(--surface);
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
}

.field-item.field-important {
  border-left: 4px solid var(--ink);
  background: var(--bg);
}

.field-label {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}

.field-name {
  font-weight: 600;
  color: var(--text);
  font-size: 0.875rem;
}

.important-badge {
  padding: 2px 6px;
  background: var(--ink);
  color: var(--ink-text);
  border-radius: var(--radius-sm);
  font-size: 0.7rem;
  font-weight: 500;
}

.field-value {
  color: var(--muted);
  font-size: 0.875rem;
  line-height: 1.5;
}
</style>

