<template>
  <div class="modal-overlay" @click.self="$emit('close')">
    <div class="modal-content large">
      <div class="modal-header">
        <h3>Quản lý quan hệ</h3>
        <button class="btn-close" @click="$emit('close')">
          <span class="material-symbols-outlined">close</span>
        </button>
      </div>

      <div class="modal-body">
        <!-- Add Relationship Form -->
        <div class="relationship-form">
          <h4>Thêm quan hệ mới</h4>
          <div class="form-row">
            <div class="form-group">
              <label>Từ bảng <span class="required">*</span></label>
              <select v-model="newRelationship.from_table" required @change="validateRelationship">
                <option value="">Chọn bảng nguồn</option>
                <option v-for="table in tables" :key="table._id || table.name" :value="table.name">
                  {{ table.name }}
                </option>
              </select>
            </div>
            <div class="form-group">
              <label>Đến bảng <span class="required">*</span></label>
              <select v-model="newRelationship.to_table" required @change="validateRelationship">
                <option value="">Chọn bảng đích</option>
                <option
                  v-for="table in availableTargetTables"
                  :key="table._id || table.name"
                  :value="table.name"
                >
                  {{ table.name }}
                </option>
              </select>
            </div>
            <div class="form-group">
              <label>Loại quan hệ <span class="required">*</span></label>
              <select v-model="newRelationship.type" required @change="validateRelationship">
                <option value="one-to-one">Một-Một</option>
                <option value="one-to-many">Một-Nhiều</option>
                <option value="many-to-one">Nhiều-Một</option>
                <option value="many-to-many">Nhiều-Nhiều</option>
              </select>
            </div>
          </div>

          <div v-if="relationshipPreview" class="relationship-preview">
            <div class="preview-header">
              <span class="material-symbols-outlined">info</span>
              <strong>Xem trước quan hệ:</strong>
            </div>
            <div class="preview-content">
              {{ relationshipPreview }}
            </div>
            <div class="preview-hint" v-if="relationshipHint">
              {{ relationshipHint }}
            </div>
          </div>

          <div v-if="relationshipError" class="relationship-error">
            <span class="material-symbols-outlined">error</span>
            {{ relationshipError }}
          </div>

          <button class="btn-primary" @click="addRelationship" :disabled="!canAddRelationship">
            <span class="material-symbols-outlined">add</span>
            Thêm quan hệ
          </button>
        </div>

        <!-- Existing Relationships -->
        <div class="relationships-list">
          <div class="section-header">
            <h4>Quan hệ hiện tại ({{ relationships.length }})</h4>
            <div class="relationship-stats">
              <span class="stat-item">
                <span class="stat-dot one-to-one"></span>
                Một-Một: {{ getRelationshipCount('one-to-one') }}
              </span>
              <span class="stat-item">
                <span class="stat-dot one-to-many"></span>
                Một-Nhiều: {{ getRelationshipCount('one-to-many') }}
              </span>
              <span class="stat-item">
                <span class="stat-dot many-to-one"></span>
                Nhiều-Một: {{ getRelationshipCount('many-to-one') }}
              </span>
              <span class="stat-item">
                <span class="stat-dot many-to-many"></span>
                Nhiều-Nhiều: {{ getRelationshipCount('many-to-many') }}
              </span>
            </div>
          </div>

          <div v-if="relationships.length === 0" class="empty-relationships">
            <span class="material-symbols-outlined">link_off</span>
            <p>Chưa có quan hệ nào</p>
            <p class="hint">Thêm quan hệ để liên kết các bảng với nhau</p>
          </div>

          <div v-else class="relationships-grid">
            <div
              v-for="(relationship, index) in relationships"
              :key="`${relationship.from_table}-${relationship.to_table}-${index}`"
              class="relationship-item"
              :class="relationship.type"
            >
              <div class="relationship-info">
                <div class="relationship-type">
                  <span class="type-badge" :class="relationship.type">
                    {{ formatRelationshipType(relationship.type) }}
                  </span>
                </div>
                <div class="relationship-tables">
                  <span class="from-table">{{ relationship.from_table }}</span>
                  <span class="relationship-arrow">
                    <span class="material-symbols-outlined">arrow_right_alt</span>
                  </span>
                  <span class="to-table">{{ relationship.to_table }}</span>
                </div>
                <div class="relationship-meta">
                  <span class="meta-item">
                    <span class="material-symbols-outlined">schema</span>
                    Cần khoá ngoại trong {{ relationship.from_table }}
                  </span>
                </div>
              </div>
              <div class="relationship-actions">
                <button
                  class="btn-icon danger"
                  @click="removeRelationship(index)"
                  title="Xoá quan hệ"
                >
                  <span class="material-symbols-outlined">delete</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="modal-footer">
        <button class="btn-secondary" @click="$emit('close')">Đóng</button>
      </div>
    </div>
  </div>
</template>

<script>
import { appConfirm } from '@/utils/dialog'
export default {
  name: 'RelationshipModal',
  props: {
    relationships: {
      type: Array,
      default: () => [],
    },
    tables: {
      type: Array,
      default: () => [],
    },
  },
  data() {
    return {
      newRelationship: {
        from_table: '',
        to_table: '',
        type: 'one-to-many',
      },
      relationshipError: '',
      relationshipPreview: '',
      relationshipHint: '',
    }
  },
  computed: {
    availableTargetTables() {
      if (!this.newRelationship.from_table) {
        return this.tables
      }
      return this.tables.filter((table) => table.name !== this.newRelationship.from_table)
    },

    canAddRelationship() {
      return (
        this.newRelationship.from_table &&
        this.newRelationship.to_table &&
        this.newRelationship.type &&
        !this.relationshipError
      )
    },
  },
  methods: {
    validateRelationship() {
      this.relationshipError = ''
      this.relationshipPreview = ''
      this.relationshipHint = ''

      if (!this.newRelationship.from_table || !this.newRelationship.to_table) {
        return
      }

      // Check if tables are the same
      if (this.newRelationship.from_table === this.newRelationship.to_table) {
        this.relationshipError = 'Không thể tạo quan hệ giữa một bảng với chính nó'
        return
      }

      // Check if relationship already exists
      const exists = this.relationships.some(
        (rel) =>
          rel.from_table === this.newRelationship.from_table &&
          rel.to_table === this.newRelationship.to_table
      )

      if (exists) {
        this.relationshipError = 'This relationship already exists'
        return
      }

      // Generate preview
      this.generatePreview()
    },

    generatePreview() {
      const { from_table, to_table, type } = this.newRelationship

      const previews = {
        'one-to-one': `Một bản ghi ở ${from_table} ứng với một bản ghi ở ${to_table}`,
        'one-to-many': `Một bản ghi ở ${from_table} ứng với nhiều bản ghi ở ${to_table}`,
        'many-to-one': `Nhiều bản ghi ở ${from_table} ứng với một bản ghi ở ${to_table}`,
        'many-to-many': `Nhiều bản ghi ở ${from_table} ứng với nhiều bản ghi ở ${to_table}`,
      }

      this.relationshipPreview = previews[type]

      // Generate hints
      const hints = {
        'one-to-one': `Thêm khoá ngoại ở ${from_table} trỏ tới ${to_table}.id (kèm ràng buộc UNIQUE)`,
        'one-to-many': `Add a foreign key in ${to_table} referencing ${from_table}.id`,
        'many-to-one': `Add a foreign key in ${from_table} referencing ${to_table}.id`,
        'many-to-many': `Tạo bảng trung gian có khoá ngoại tới cả ${from_table} và ${to_table}`,
      }

      this.relationshipHint = hints[type]
    },

    addRelationship() {
      if (!this.canAddRelationship) return

      this.$emit('save-relationship', { ...this.newRelationship })

      // Reset form
      this.newRelationship = {
        from_table: '',
        to_table: '',
        type: 'one-to-many',
      }
      this.relationshipError = ''
      this.relationshipPreview = ''
      this.relationshipHint = ''
    },

    async removeRelationship(index) {
      if (await appConfirm('Bạn có chắc muốn xoá quan hệ này?')) {
        this.$emit('remove-relationship', index)
      }
    },

    getRelationshipCount(type) {
      return this.relationships.filter((rel) => rel.type === type).length
    },

    formatRelationshipType(type) {
      const types = {
        'one-to-one': '1:1',
        'one-to-many': '1:N',
        'many-to-one': 'N:1',
        'many-to-many': 'N:N',
      }
      return types[type] || type
    },
  },
}
</script>

<style scoped>
.modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  padding: 20px;
}

.modal-content {
  background: var(--surface);
  border-radius: var(--radius-field);
  width: 90%;
  max-width: 800px;
  max-height: 90vh;
  overflow-y: auto;
  box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04);
}

.modal-content.large {
  max-width: 900px;
}

.modal-header {
  padding: 20px 24px;
  border-bottom: 1px solid var(--border);
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: var(--bg);
  border-radius: var(--radius-field) var(--radius-field) 0 0;
}

.modal-header h3 {
  font-size: 1.25rem;
  font-weight: 600;
  color: var(--text);
  margin: 0;
}

.btn-close {
  padding: 6px;
  border: none;
  background: transparent;
  border-radius: var(--radius-sm);
  cursor: pointer;
  color: var(--muted);
  transition: all 0.2s ease;
  display: flex;
  align-items: center;
  justify-content: center;
}

.btn-close:hover {
  background: var(--sunken);
  color: var(--text);
}

.modal-body {
  padding: 24px;
}

.relationship-form {
  margin-bottom: 32px;
  padding-bottom: 24px;
  border-bottom: 1px solid var(--border);
}

.relationship-form h4 {
  font-size: 1rem;
  font-weight: 600;
  color: var(--text);
  margin-bottom: 16px;
}

.form-row {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 16px;
  margin-bottom: 16px;
}

.form-group {
  display: flex;
  flex-direction: column;
}

.form-group label {
  display: block;
  margin-bottom: 6px;
  font-weight: 500;
  color: var(--text);
  font-size: 0.875rem;
}

.required {
  color: var(--danger);
}

.form-group select {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  font-size: 0.875rem;
  transition: all 0.2s ease;
  background: var(--surface);
}

.form-group select:focus {
  outline: none;
  border-color: var(--ink);
  box-shadow: 0 0 0 3px rgba(10, 10, 10, 0.1);
}

.relationship-preview {
  background: var(--bg);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  padding: 12px 16px;
  margin-bottom: 16px;
}

.preview-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}

.preview-header .material-symbols-outlined {
  font-size: 16px;
  color: var(--ink);
}

.preview-header strong {
  font-size: 0.875rem;
  color: var(--ink);
}

.preview-content {
  font-size: 0.875rem;
  color: var(--ink);
  margin-bottom: 4px;
}

.preview-hint {
  font-size: 0.75rem;
  color: var(--ink);
  font-style: italic;
}

.relationship-error {
  display: flex;
  align-items: center;
  gap: 8px;
  background: var(--sunken);
  border: 1px solid #fecaca;
  border-radius: var(--radius-sm);
  padding: 12px 16px;
  margin-bottom: 16px;
  color: var(--danger);
  font-size: 0.875rem;
}

.relationship-error .material-symbols-outlined {
  font-size: 16px;
  flex-shrink: 0;
}

.btn-primary {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 20px;
  background: var(--ink);
  color: var(--ink-text);
  border: none;
  border-radius: 999px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.3s ease;
  font-size: 0.875rem;
}

.btn-primary:hover:not(:disabled) {
  background: var(--ink);
}

.btn-primary:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.relationships-list {
  margin-top: 24px;
}

.section-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
  flex-wrap: wrap;
  gap: 12px;
}

.section-header h4 {
  font-size: 1rem;
  font-weight: 600;
  color: var(--text);
  margin: 0;
}

.relationship-stats {
  display: flex;
  gap: 16px;
  flex-wrap: wrap;
}

.stat-item {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.75rem;
  color: var(--muted);
}

.stat-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.stat-dot.one-to-one {
  background: var(--ink);
}

.stat-dot.one-to-many {
  background: var(--success);
}

.stat-dot.many-to-one {
  background: var(--warning);
}

.stat-dot.many-to-many {
  background: var(--ink);
}

.empty-relationships {
  text-align: center;
  padding: 40px 20px;
  color: var(--muted);
  background: var(--bg);
  border-radius: var(--radius-sm);
  border: 2px dashed var(--border);
}

.empty-relationships .material-symbols-outlined {
  font-size: 48px;
  margin-bottom: 12px;
  opacity: 0.5;
}

.empty-relationships p {
  margin: 0 0 8px 0;
  font-size: 0.875rem;
}

.empty-relationships .hint {
  font-size: 0.75rem;
  opacity: 0.7;
}

.relationships-grid {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.relationship-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px;
  background: var(--surface);
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  transition: all 0.2s ease;
}

.relationship-item:hover {
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
}

.relationship-item.one-to-one {
  border-left: 4px solid var(--ink);
}

.relationship-item.one-to-many {
  border-left: 4px solid var(--success);
}

.relationship-item.many-to-one {
  border-left: 4px solid var(--warning);
}

.relationship-item.many-to-many {
  border-left: 4px solid var(--ink);
}

.relationship-info {
  flex: 1;
}

.relationship-type {
  margin-bottom: 8px;
}

.type-badge {
  padding: 4px 8px;
  border-radius: var(--radius-field);
  font-size: 0.7rem;
  font-weight: 600;
  color: white;
}

.type-badge.one-to-one {
  background: var(--ink);
}

.type-badge.one-to-many {
  background: var(--success);
}

.type-badge.many-to-one {
  background: var(--warning);
}

.type-badge.many-to-many {
  background: var(--ink);
}

.relationship-tables {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}

.from-table,
.to-table {
  font-weight: 600;
  color: var(--text);
  font-size: 0.875rem;
}

.relationship-arrow {
  color: var(--muted);
}

.relationship-arrow .material-symbols-outlined {
  font-size: 16px;
}

.relationship-meta {
  display: flex;
  gap: 12px;
}

.meta-item {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 0.75rem;
  color: var(--muted);
}

.meta-item .material-symbols-outlined {
  font-size: 14px;
}

.relationship-actions {
  display: flex;
  gap: 4px;
}

.btn-icon {
  padding: 6px;
  border: none;
  background: transparent;
  border-radius: var(--radius-sm);
  cursor: pointer;
  color: var(--muted);
  transition: all 0.2s ease;
  display: flex;
  align-items: center;
  justify-content: center;
}

.btn-icon:hover {
  background: var(--sunken);
  color: var(--text);
}

.btn-icon.danger:hover {
  background: var(--sunken);
  color: var(--danger);
}

.modal-footer {
  padding: 20px 24px;
  border-top: 1px solid var(--border);
  display: flex;
  justify-content: flex-end;
  background: var(--bg);
  border-radius: 0 0 var(--radius-field) var(--radius-field);
}

.btn-secondary {
  padding: 10px 20px;
  background: var(--sunken);
  color: var(--text);
  border: 1px solid var(--border-strong);
  border-radius: 999px;
  cursor: pointer;
  transition: all 0.3s ease;
  font-size: 0.875rem;
}

.btn-secondary:hover {
  background: var(--sunken);
}

/* Responsive design */
@media (max-width: 768px) {
  .modal-content {
    width: 95%;
    margin: 10px;
  }

  .form-row {
    grid-template-columns: 1fr;
    gap: 12px;
  }

  .section-header {
    flex-direction: column;
    align-items: flex-start;
  }

  .relationship-stats {
    width: 100%;
    justify-content: space-between;
  }

  .relationship-item {
    flex-direction: column;
    align-items: flex-start;
    gap: 12px;
  }

  .relationship-actions {
    align-self: flex-end;
  }
}
</style>