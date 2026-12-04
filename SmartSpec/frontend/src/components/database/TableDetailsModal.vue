<template>
  <div class="modal-overlay" @click.self="$emit('close')">
    <div class="modal-content large">
      <div class="modal-header">
        <h3>Chi tiết bảng: {{ table.name }}</h3>
        <button class="btn-close" @click="$emit('close')">
          <span class="material-symbols-outlined">close</span>
        </button>
      </div>

      <div class="modal-body">
        <!-- Table Information -->
        <div class="info-section">
          <h4>Thông tin bảng</h4>
          <div class="info-grid">
            <div class="info-item">
              <label>Tên bảng</label>
              <span class="info-value">{{ table.name }}</span>
            </div>
            <div class="info-item">
              <label>Mô tả</label>
              <span class="info-value">{{ table.description || 'Chưa có mô tả' }}</span>
            </div>
            <div class="info-item">
              <label>Tổng số cột</label>
              <span class="info-value">{{ table.columns?.length || 0 }}</span>
            </div>
            <div class="info-item">
              <label>Quan hệ</label>
              <span class="info-value">{{ relationships.length }}</span>
            </div>
          </div>
        </div>

        <!-- Columns Section -->
        <div class="columns-section">
          <div class="section-header">
            <h4>Cột ({{ table.columns?.length || 0 }})</h4>
            <div class="column-stats">
              <span class="stat">
                <span class="stat-dot primary"></span>
                Khoá chính: {{ primaryKeyCount }}
              </span>
              <span class="stat">
                <span class="stat-dot foreign"></span>
                Khoá ngoại: {{ foreignKeyCount }}
              </span>
            </div>
          </div>

          <div class="columns-table">
            <div class="table-header">
              <div class="col-name">Tên cột</div>
              <div class="col-type">Kiểu dữ liệu</div>
              <div class="col-attributes">Thuộc tính</div>
              <div class="col-relations">Quan hệ</div>
            </div>

            <div class="table-body">
              <div
                v-for="column in table.columns || []"
                :key="column.name"
                class="table-row"
                :class="{
                  'primary-key': column.is_primary_key,
                  'foreign-key': column.is_foreign_key,
                }"
              >
                <div class="col-name">
                  <span class="column-name">{{ column.name }}</span>
                  <div v-if="column.is_primary_key" class="column-badge primary">PK</div>
                  <div v-if="column.is_foreign_key" class="column-badge foreign">FK</div>
                </div>

                <div class="col-type">
                  <span class="data-type">{{ column.type }}</span>
                  <span v-if="column.length" class="type-length">({{ column.length }})</span>
                </div>

                <div class="col-attributes">
                  <div class="attribute-list">
                    <span v-if="!column.nullable" class="attribute not-null" title="Bắt buộc"
                      >NN</span
                    >
                    <span v-if="column.unique" class="attribute unique" title="Duy nhất">UQ</span>
                    <span v-if="column.default" class="attribute default" title="Giá trị mặc định">
                      MẶC ĐỊNH: {{ column.default }}
                    </span>
                  </div>
                </div>

                <div class="col-relations">
                  <div v-if="column.is_foreign_key && column.references" class="relation-info">
                    <span class="material-symbols-outlined">arrow_right_alt</span>
                    Tham chiếu {{ column.references }}.id
                  </div>
                  <span v-else class="no-relation">—</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Relationships Section -->
        <div v-if="relationships.length > 0" class="relationships-section">
          <h4>Quan hệ ({{ relationships.length }})</h4>
          <div class="relationships-list">
            <div
              v-for="relationship in relationships"
              :key="`${relationship.from_table}-${relationship.to_table}`"
              class="relationship-card"
              :class="relationship.type"
            >
              <div class="relationship-header">
                <span class="relationship-type">{{
                  formatRelationshipType(relationship.type)
                }}</span>
                <span class="relationship-direction">
                  {{ relationship.from_table === table.name ? 'Outgoing' : 'Đến' }}
                </span>
              </div>

              <div class="relationship-tables">
                <span
                  class="table-name"
                  :class="{ 'current-table': relationship.from_table === table.name }"
                >
                  {{ relationship.from_table }}
                </span>
                <span class="relationship-arrow">
                  <span class="material-symbols-outlined">arrow_right_alt</span>
                </span>
                <span
                  class="table-name"
                  :class="{ 'current-table': relationship.to_table === table.name }"
                >
                  {{ relationship.to_table }}
                </span>
              </div>

              <div class="relationship-description">
                {{ getRelationshipDescription(relationship) }}
              </div>
            </div>
          </div>
        </div>

        <!-- SQL Preview -->
        <div class="sql-section">
          <h4>Định nghĩa SQL</h4>
          <div class="sql-preview">
            <pre><code>{{ generateTableSQL() }}</code></pre>
          </div>
          <div class="sql-actions">
            <button class="btn-secondary" @click="copySQL">
              <span class="material-symbols-outlined">content_copy</span>
              Sao chép SQL
            </button>
          </div>
        </div>
      </div>

      <div class="modal-footer">
        <button class="btn-primary" @click="$emit('close')">Đóng</button>
      </div>
    </div>
  </div>
</template>

<script>
export default {
  name: 'TableDetailsModal',
  props: {
    table: {
      type: Object,
      required: true,
    },
    relationships: {
      type: Array,
      default: () => [],
    },
  },
  computed: {
    primaryKeyCount() {
      return this.table.columns?.filter((col) => col.is_primary_key).length || 0
    },
    foreignKeyCount() {
      return this.table.columns?.filter((col) => col.is_foreign_key).length || 0
    },
  },
  methods: {
    formatRelationshipType(type) {
      const types = {
        'one-to-one': 'Một-Một',
        'one-to-many': 'Một-Nhiều',
        'many-to-one': 'Nhiều-Một',
        'many-to-many': 'Nhiều-Nhiều',
      }
      return types[type] || type
    },

    getRelationshipDescription(relationship) {
      const { from_table, to_table, type } = relationship
      const isOutgoing = from_table === this.table.name

      const descriptions = {
        'one-to-one': isOutgoing
          ? `Một bản ghi ở bảng này ứng với đúng một bản ghi ở ${to_table}`
          : `Một bản ghi ở ${from_table} ứng với đúng một bản ghi ở bảng này`,
        'one-to-many': isOutgoing
          ? `Một bản ghi ở bảng này có thể ứng với nhiều bản ghi ở ${to_table}`
          : `Nhiều bản ghi ở ${from_table} có thể ứng với một bản ghi ở bảng này`,
        'many-to-one': isOutgoing
          ? `Nhiều bản ghi ở bảng này có thể ứng với một bản ghi ở ${to_table}`
          : `Một bản ghi ở ${from_table} có thể ứng với nhiều bản ghi ở bảng này`,
        'many-to-many': `Nhiều bản ghi ở ${from_table} ứng với nhiều bản ghi ở ${to_table}`,
      }

      return descriptions[type] || 'Quan hệ giữa các bảng'
    },

    generateTableSQL() {
      // Lấy danh sách primary keys
      const primaryKeys = (this.table.columns || []).filter((col) => col.is_primary_key)
      const hasPK = primaryKeys.length > 0

      const columns = (this.table.columns || [])
        .map((col) => {
          let columnDef = `  ${col.name} ${col.type}`
          if (col.length) columnDef += `(${col.length})`
          if (!col.nullable) columnDef += ' NOT NULL'
          if (col.unique && !col.is_primary_key) columnDef += ' UNIQUE' // Bỏ unique nếu là PK

          // THÊM AUTO_INCREMENT cho INT primary keys (nhưng không thêm PRIMARY KEY ở đây)
          if (col.is_primary_key && col.type.includes('INT')) {
            columnDef += ' AUTO_INCREMENT'
          }

          if (col.default) columnDef += ` DEFAULT ${col.default}`
          return columnDef
        })
        .join(',\n')

      // Xử lý constraints
      let constraints = []

      // LUÔN thêm PRIMARY KEY constraint ở cuối (cả single và composite)
      if (hasPK) {
        const pkColumnNames = primaryKeys.map((col) => col.name).join(', ')
        constraints.push(`  PRIMARY KEY (${pkColumnNames})`)
      }

      // Thêm foreign keys
      const foreignKeys = (this.table.columns || [])
        .filter((col) => col.is_foreign_key && col.references)
        .map((col) => `  FOREIGN KEY (${col.name}) REFERENCES ${col.references}(id)`)

      constraints = [...constraints, ...foreignKeys]

      const constraintsSQL = constraints.length > 0 ? `,\n${constraints.join(',\n')}` : ''

      return `CREATE TABLE ${this.table.name} (\n${columns}${constraintsSQL}\n);`
    },

    async copySQL() {
      try {
        await navigator.clipboard.writeText(this.generateTableSQL())
        // You might want to add a toast notification here
        console.log('SQL copied to clipboard')
      } catch (err) {
        console.error('Failed to copy SQL:', err)
      }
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
  max-width: 900px;
  max-height: 90vh;
  overflow-y: auto;
  box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04);
}

.modal-content.large {
  max-width: 1000px;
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

.info-section {
  margin-bottom: 32px;
}

.info-section h4 {
  font-size: 1rem;
  font-weight: 600;
  color: var(--text);
  margin-bottom: 16px;
}

.info-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 16px;
}

.info-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.info-item label {
  font-size: 0.875rem;
  font-weight: 500;
  color: var(--muted);
}

.info-value {
  font-size: 0.875rem;
  color: var(--text);
  font-weight: 500;
}

.columns-section {
  margin-bottom: 32px;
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

.column-stats {
  display: flex;
  gap: 16px;
}

.stat {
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

.stat-dot.primary {
  background: var(--ink);
}

.stat-dot.foreign {
  background: var(--ink);
}

.columns-table {
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  overflow: hidden;
}

.table-header {
  display: grid;
  grid-template-columns: 2fr 1.5fr 2fr 1.5fr;
  gap: 16px;
  padding: 12px 16px;
  background: var(--bg);
  border-bottom: 1px solid var(--border);
  font-weight: 600;
  font-size: 0.875rem;
  color: var(--text);
}

.table-body {
  max-height: 400px;
  overflow-y: auto;
}

.table-row {
  display: grid;
  grid-template-columns: 2fr 1.5fr 2fr 1.5fr;
  gap: 16px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--border);
  transition: background-color 0.2s ease;
}

.table-row:last-child {
  border-bottom: none;
}

.table-row:hover {
  background: var(--bg);
}

.table-row.primary-key {
  background: var(--bg);
}

.table-row.foreign-key {
  background: var(--bg);
}

.col-name {
  display: flex;
  align-items: center;
  gap: 8px;
}

.column-name {
  font-weight: 500;
  color: var(--text);
  font-size: 0.875rem;
}

.column-badge {
  padding: 2px 6px;
  border-radius: var(--radius-sm);
  font-size: 0.7rem;
  font-weight: 600;
  color: white;
}

.column-badge.primary {
  background: var(--ink);
}

.column-badge.foreign {
  background: var(--ink);
}

.col-type {
  display: flex;
  align-items: center;
  gap: 4px;
}

.data-type {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.875rem;
  color: var(--text);
}

.type-length {
  font-size: 0.75rem;
  color: var(--muted);
}

.col-attributes {
  display: flex;
  align-items: center;
}

.attribute-list {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.attribute {
  padding: 2px 6px;
  border-radius: var(--radius-sm);
  font-size: 0.7rem;
  font-weight: 600;
  color: white;
}

.attribute.not-null {
  background: var(--danger);
}

.attribute.unique {
  background: var(--success);
}

.attribute.default {
  background: var(--muted);
  color: var(--ink-text);
}

.col-relations {
  display: flex;
  align-items: center;
}

.relation-info {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 0.75rem;
  color: var(--ink);
}

.relation-info .material-symbols-outlined {
  font-size: 14px;
}

.no-relation {
  color: var(--muted);
  font-size: 0.875rem;
  font-style: italic;
}

.relationships-section {
  margin-bottom: 32px;
}

.relationships-section h4 {
  font-size: 1rem;
  font-weight: 600;
  color: var(--text);
  margin-bottom: 16px;
}

.relationships-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.relationship-card {
  padding: 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  transition: all 0.2s ease;
}

.relationship-card:hover {
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
}

.relationship-card.one-to-one {
  border-left: 4px solid var(--ink);
}

.relationship-card.one-to-many {
  border-left: 4px solid var(--success);
}

.relationship-card.many-to-one {
  border-left: 4px solid var(--warning);
}

.relationship-card.many-to-many {
  border-left: 4px solid var(--ink);
}

.relationship-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}

.relationship-type {
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--text);
}

.relationship-direction {
  font-size: 0.75rem;
  color: var(--muted);
  background: var(--sunken);
  padding: 2px 8px;
  border-radius: var(--radius-field);
}

.relationship-tables {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}

.table-name {
  font-weight: 500;
  color: var(--text);
  font-size: 0.875rem;
}

.table-name.current-table {
  color: var(--ink);
  font-weight: 600;
}

.relationship-arrow {
  color: var(--muted);
}

.relationship-arrow .material-symbols-outlined {
  font-size: 16px;
}

.relationship-description {
  font-size: 0.875rem;
  color: var(--muted);
  line-height: 1.4;
}

.sql-section {
  margin-bottom: 24px;
}

.sql-section h4 {
  font-size: 1rem;
  font-weight: 600;
  color: var(--text);
  margin-bottom: 12px;
}

.sql-preview {
  background: var(--ink);
  border-radius: var(--radius-sm);
  padding: 16px;
  margin-bottom: 12px;
  max-height: 300px;
  overflow-y: auto;
}

.sql-preview pre {
  margin: 0;
  color: var(--muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.875rem;
  line-height: 1.4;
}

.sql-actions {
  display: flex;
  justify-content: flex-end;
}

.btn-secondary {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 16px;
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

.modal-footer {
  padding: 20px 24px;
  border-top: 1px solid var(--border);
  display: flex;
  justify-content: flex-end;
  background: var(--bg);
  border-radius: 0 0 var(--radius-field) var(--radius-field);
}

.btn-primary {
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

.btn-primary:hover {
  background: var(--ink);
}

/* Responsive design */
@media (max-width: 768px) {
  .modal-content {
    width: 95%;
    margin: 10px;
  }

  .info-grid {
    grid-template-columns: 1fr;
  }

  .section-header {
    flex-direction: column;
    align-items: flex-start;
  }

  .table-header,
  .table-row {
    grid-template-columns: 1fr;
    gap: 8px;
  }

  .table-header {
    display: none;
  }

  .table-row {
    padding: 16px;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    margin-bottom: 8px;
  }

  .col-name::before {
    content: 'Column: ';
    font-weight: 600;
    color: var(--text);
  }

  .col-type::before {
    content: 'Type: ';
    font-weight: 600;
    color: var(--text);
  }

  .col-attributes::before {
    content: 'Attributes: ';
    font-weight: 600;
    color: var(--text);
  }

  .col-relations::before {
    content: 'Relations: ';
    font-weight: 600;
    color: var(--text);
  }
}
</style>