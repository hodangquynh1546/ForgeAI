<template>
  <div class="modal-overlay" @click.self="$emit('close')">
    <div class="modal-content large">
      <div class="modal-header">
        <h3>{{ table ? 'Sửa bảng' : 'Tạo bảng mới' }}</h3>
        <button class="btn-close" @click="$emit('close')">
          <span class="material-symbols-outlined">close</span>
        </button>
      </div>

      <div class="modal-body">
        <form @submit.prevent="saveTable">
          <!-- Table Basic Info -->
          <div class="form-row">
            <div class="form-group">
              <label>Tên bảng <span class="required">*</span></label>
              <input
                v-model="tableForm.name"
                type="text"
                required
                placeholder="VD: users, products, orders"
                pattern="[a-zA-Z_][a-zA-Z0-9_]*"
                title="Tên bảng phải bắt đầu bằng chữ cái hoặc dấu gạch dưới và chỉ gồm chữ cái, số, gạch dưới"
                :class="{
                  error: !isValidTableName(tableForm.name) && tableForm.name,
                  warning: tableForm.name.length > 50,
                }"
                maxlength="64"
                @input="checkForChanges"
              />
              <div class="form-hint">
                <span v-if="tableForm.name.length > 50" class="warning-text">
                  ⚠️ Tên bảng nên dưới 50 ký tự để dễ đọc
                </span>
                <span v-else>Dùng định dạng snake_case (VD: user_profiles)</span>
              </div>
            </div>
            <div class="form-group">
              <label>Mô tả</label>
              <textarea
                v-model="tableForm.description"
                rows="2"
                placeholder="Mô tả bảng này lưu gì..."
                @input="checkForChanges"
              ></textarea>
            </div>
          </div>

          <!-- Composite Key Management -->
          <div v-if="primaryKeyCount > 1" class="composite-key-section">
            <div class="composite-key-header">
              <span class="material-symbols-outlined">key</span>
              <span>Cấu hình khoá chính phức hợp</span>
            </div>
            <div class="composite-key-info">
              <p>Bảng này dùng khoá chính phức hợp gồm {{ primaryKeyCount }} cột.</p>
              <div class="composite-key-order">
                <div
                  v-for="pkColumn in sortedPrimaryKeys"
                  :key="pkColumn.name"
                  class="composite-key-item"
                >
                  <span class="order-badge">#{{ pkColumn.primary_key_order }}</span>
                  <span class="column-name">{{ pkColumn.name }}</span>
                  <span class="column-type">({{ pkColumn.type }})</span>
                </div>
              </div>
              <div class="composite-key-hint">
                <span class="material-symbols-outlined">info</span>
                Thứ tự khoá chính quyết định trình tự trong ràng buộc khoá phức hợp
              </div>
            </div>
          </div>

          <!-- Table Statistics -->
          <div class="table-stats" v-if="tableForm.columns.length > 0">
            <div class="stat-item">
              <span class="stat-number">{{ tableForm.columns.length }}</span>
              <span class="stat-label">Cột</span>
            </div>
            <div class="stat-item">
              <span class="stat-number">{{ primaryKeyCount }}</span>
              <span class="stat-label">Khoá chính</span>
              <span v-if="primaryKeyCount > 1" class="stat-badge composite">Phức hợp</span>
            </div>
            <div class="stat-item">
              <span class="stat-number">{{ foreignKeyCount }}</span>
              <span class="stat-label">Khoá ngoại</span>
            </div>
            <div class="stat-item">
              <span class="stat-number">{{ indexedColumnCount }}</span>
              <span class="stat-label">Có chỉ mục</span>
            </div>
          </div>

          <!-- Performance Warnings -->
          <div v-if="hasPerformanceWarnings" class="performance-warnings">
            <div class="warning-header">
              <span class="material-symbols-outlined">warning</span>
              <span>Lưu ý hiệu năng</span>
            </div>
            <ul>
              <li v-if="indexedColumnCount > 10">
                ⚠️ Số cột có chỉ mục lớn ({{ indexedColumnCount }}) có thể ảnh hưởng hiệu năng
              </li>
              <li v-if="largeColumnCount > 3">
                ⚠️ Cân nhắc chuẩn hoá {{ largeColumnCount }} cột đối tượng lớn
              </li>
              <li v-if="primaryKeyCount > 4">
                ⚠️ Khoá phức hợp lớn ({{ primaryKeyCount }} cột) có thể ảnh hưởng hiệu năng
              </li>
              <li v-if="!hasTimestamps">
                💡 Cân nhắc thêm 'created_at' và 'updated_at' để theo dõi thay đổi
              </li>
              <li v-if="!hasSoftDelete">
                💡 Cân nhắc thêm 'deleted_at' để xoá mềm
              </li>
            </ul>
          </div>

          <!-- Columns Section -->
          <div class="form-section">
            <div class="section-header">
              <h4>Cột</h4>
              <button type="button" class="btn-secondary small" @click="addColumn">
                <span class="material-symbols-outlined">add</span>
                Thêm cột
              </button>
            </div>

            <div class="columns-list">
              <div
                v-for="(column, index) in tableForm.columns"
                :key="index"
                class="column-form"
                :class="{
                  'has-errors': hasColumnErrors(column),
                  'primary-key': column.is_primary_key,
                  'foreign-key': column.is_foreign_key,
                  'composite-key': column.is_primary_key && primaryKeyCount > 1,
                }"
              >
                <div class="column-header">
                  <span class="column-badge pk" v-if="column.is_primary_key">
                    PK
                    <span v-if="primaryKeyCount > 1" class="composite-order">
                      #{{ column.primary_key_order }}
                    </span>
                  </span>
                  <span class="column-badge fk" v-if="column.is_foreign_key">FK</span>
                  <span class="column-badge unique" v-if="column.unique && !column.is_primary_key"
                    >UNIQUE</span
                  >
                  <span
                    class="column-badge nullable"
                    v-if="column.nullable && !column.is_primary_key"
                    >NULL</span
                  >
                  <span class="column-index">#{{ index + 1 }}</span>
                </div>

                <div class="column-main">
                  <!-- Column Name -->
                  <div class="input-group">
                    <label>Tên cột</label>
                    <input
                      v-model="column.name"
                      type="text"
                      placeholder="column_name"
                      required
                      pattern="[a-zA-Z_][a-zA-Z0-9_]*"
                      :class="{
                        error: !isValidColumnName(column.name) && column.name,
                        warning: column.name.length > 50,
                      }"
                      maxlength="64"
                      @input="checkForChanges"
                    />
                    <div class="form-hint small" v-if="column.name.length > 50">
                      ⚠️ Tên cột quá dài có thể gây lỗi
                    </div>
                  </div>

                  <!-- Data Type -->
                  <div class="input-group">
                    <label>Kiểu dữ liệu</label>
                    <select
                      v-model="column.type"
                      required
                      :class="{ error: !column.type }"
                      @change="handleTypeChange(column, index)"
                    >
                      <option value="">Chọn kiểu</option>
                      <optgroup label="Số">
                        <option value="INT">INT</option>
                        <option value="BIGINT">BIGINT</option>
                        <option value="SMALLINT">SMALLINT</option>
                        <option value="TINYINT">TINYINT</option>
                        <option value="DECIMAL">DECIMAL</option>
                        <option value="FLOAT">FLOAT</option>
                        <option value="DOUBLE">DOUBLE</option>
                      </optgroup>
                      <optgroup label="Chuỗi">
                        <option value="VARCHAR">VARCHAR</option>
                        <option value="CHAR">CHAR</option>
                        <option value="TEXT">TEXT</option>
                        <option value="LONGTEXT">LONGTEXT</option>
                      </optgroup>
                      <optgroup label="Ngày & giờ">
                        <option value="DATE">DATE</option>
                        <option value="DATETIME">DATETIME</option>
                        <option value="TIMESTAMP">TIMESTAMP</option>
                        <option value="TIME">TIME</option>
                      </optgroup>
                      <optgroup label="Đúng/Sai">
                        <option value="BOOLEAN">BOOLEAN</option>
                        <option value="TINYINT(1)">TINYINT(1)</option>
                      </optgroup>
                      <optgroup label="Nhị phân">
                        <option value="BLOB">BLOB</option>
                        <option value="LONGBLOB">LONGBLOB</option>
                      </optgroup>
                    </select>
                  </div>

                  <!-- Length/Precision -->
                  <div class="input-group">
                    <label v-if="showLengthInput(column.type)">Độ dài/Độ chính xác</label>
                    <div v-if="showLengthInput(column.type)" class="length-input-container">
                      <input
                        v-model="column.length"
                        type="text"
                        :placeholder="getLengthPlaceholder(column.type)"
                        :class="{
                          error: !isValidLength(column.length, column.type) && column.length,
                        }"
                        @input="checkForChanges"
                      />
                      <div v-if="column.type === 'DECIMAL'" class="form-hint small">
                        Định dạng: độ chính xác,số lẻ (VD: 10,2)
                      </div>
                    </div>
                    <div v-else class="empty-space"></div>
                  </div>

                  <!-- Default Value -->
                  <div class="input-group">
                    <label>Giá trị mặc định</label>
                    <div class="default-input-container">
                      <input
                        v-model="column.default"
                        type="text"
                        :placeholder="getDefaultPlaceholder(column.type)"
                        :class="{
                          error: !isValidDefault(column.default, column.type) && column.default,
                        }"
                        @input="checkForChanges"
                      />
                      <div class="form-hint small">
                        {{ getDefaultHint(column.type) }}
                      </div>
                    </div>
                  </div>

                  <!-- Column Options -->
                  <div class="column-options">
                    <div class="options-group">
                      <label
                        class="checkbox-label primary"
                        :title="
                          column.is_primary_key
                            ? 'Khoá chính tự động bắt buộc và duy nhất'
                            : 'Đánh dấu là khoá chính'
                        "
                      >
                        <input
                          v-model="column.is_primary_key"
                          type="checkbox"
                          @change="handlePrimaryKeyChange(index)"
                        />
                        <span class="checkbox-custom"></span>
                        <span class="option-text">Khoá chính</span>
                      </label>

                      <label
                        class="checkbox-label"
                        :title="column.nullable ? 'Cho phép giá trị NULL' : 'Bắt buộc có giá trị'"
                      >
                        <input
                          v-model="column.nullable"
                          type="checkbox"
                          :disabled="column.is_primary_key"
                          @change="checkForChanges"
                        />
                        <span class="checkbox-custom"></span>
                        <span class="option-text">Cho phép rỗng</span>
                      </label>
                    </div>

                    <div class="options-group">
                      <label class="checkbox-label" title="Giá trị phải duy nhất trong bảng">
                        <input
                          v-model="column.unique"
                          type="checkbox"
                          :disabled="column.is_primary_key"
                          @change="checkForChanges"
                        />
                        <span class="checkbox-custom"></span>
                        <span class="option-text">Duy nhất</span>
                      </label>

                      <label class="checkbox-label foreign" title="Tham chiếu tới bảng khác">
                        <input
                          v-model="column.is_foreign_key"
                          type="checkbox"
                          :disabled="column.is_primary_key"
                          @change="handleForeignKeyChange(index)"
                        />
                        <span class="checkbox-custom"></span>
                        <span class="option-text">Khoá ngoại</span>
                      </label>
                    </div>
                  </div>

                  <!-- Remove Button -->
                  <button
                    type="button"
                    class="btn-icon danger"
                    @click="removeColumn(index)"
                    :disabled="tableForm.columns.length <= 1"
                    title="Xoá cột"
                  >
                    <span class="material-symbols-outlined">delete</span>
                  </button>
                </div>

                <!-- Foreign Key Section -->
                <div v-if="column.is_foreign_key" class="foreign-key-section">
                  <div class="foreign-key-header">
                    <span class="material-symbols-outlined">link</span>
                    <span>Tham chiếu khoá ngoại</span>
                  </div>
                  <div class="foreign-key-row">
                    <div class="input-group">
                      <label>Bảng tham chiếu <span class="required">*</span></label>
                      <select
                        v-model="column.references"
                        required
                        class="foreign-key-select"
                        :class="{ error: column.is_foreign_key && !column.references }"
                        @change="handleForeignKeyTableChange(column)"
                      >
                        <option value="">Chọn bảng để tham chiếu</option>
                        <option
                          v-for="availableTable in normalizedAvailableTables"
                          :key="availableTable.name"
                          :value="availableTable.name"
                        >
                          {{ availableTable.name }}
                          <template
                            v-if="
                              availableTable.primaryKeys && availableTable.primaryKeys.length > 0
                            "
                          >
                            ({{
                              availableTable.primaryKeys.length > 1
                                ? 'Composite PK'
                                : availableTable.primaryKeys[0].type
                            }})
                          </template>
                        </option>
                      </select>
                    </div>

                    <!-- Auto-sync foreign key type -->
                    <div v-if="column.references" class="foreign-key-info">
                      <div class="form-hint">
                        <span class="material-symbols-outlined">info</span>
                        Khoá ngoại sẽ tham chiếu tới khoá chính của
                        <strong>{{ column.references }}</strong>
                        <template v-if="getReferencedTablePrimaryKey(column.references)">
                          ({{ getReferencedTablePrimaryKeyType(column.references) }})
                        </template>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Column Errors -->
                <div v-if="hasColumnErrors(column)" class="column-errors">
                  <span class="material-symbols-outlined">error</span>
                  <div class="error-list">
                    <span
                      v-for="error in getColumnErrors(column)"
                      :key="error"
                      class="error-message"
                    >
                      {{ error }}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div v-if="tableForm.columns.length === 0" class="no-columns">
              <span class="material-symbols-outlined">table</span>
              <p>Thêm ít nhất một cột cho bảng</p>
              <button type="button" class="btn-secondary" @click="addColumn">
                <span class="material-symbols-outlined">add</span>
                Thêm cột đầu tiên
              </button>
            </div>
          </div>

          <!-- Validation Summary -->
          <div v-if="hasFormErrors" class="validation-summary error">
            <span class="material-symbols-outlined">error</span>
            <div>
              <strong>Vui lòng sửa các lỗi sau:</strong>
              <ul>
                <li v-for="error in formErrors" :key="error">{{ error }}</li>
              </ul>
            </div>
          </div>

          <!-- SQL Preview -->
          <div class="form-section">
            <div class="section-header">
              <h4>Xem trước SQL</h4>
              <button type="button" class="btn-secondary small" @click="copySQL">
                <span class="material-symbols-outlined">content_copy</span>
                Sao chép SQL
              </button>
            </div>
            <div class="sql-preview">
              <pre><code>{{ generateTableSQL() }}</code></pre>
            </div>
          </div>

          <!-- Modal Actions -->
          <div class="modal-actions">
            <button type="button" class="btn-secondary" @click="$emit('close')">
              <span class="material-symbols-outlined">cancel</span>
              Huỷ
            </button>
            <button type="submit" class="btn-primary" :disabled="!isFormValid || saving">
              <span class="material-symbols-outlined">{{ table ? 'save' : 'add' }}</span>
              {{ saving ? 'Đang lưu...' : table ? 'Update' : 'Create' }} Bảng
            </button>
          </div>
        </form>
      </div>
    </div>
  </div>
</template>

<script>
export default {
  name: 'TableModal',
  props: {
    table: {
      type: Object,
      default: null,
    },
    availableTables: {
      type: Array,
      default: () => [],
    },
  },
  data() {
    return {
      tableForm: {
        name: '',
        description: '',
        columns: [
          {
            name: 'id',
            type: 'INT',
            length: null,
            is_primary_key: true,
            is_foreign_key: false,
            nullable: false,
            unique: true,
            references: '',
            default: null,
            primary_key_order: null,
          },
        ],
      },
      originalData: null,
      hasChanges: false,
      saving: false,
    }
  },
  computed: {
    primaryKeyCount() {
      return this.tableForm.columns.filter((col) => col.is_primary_key).length
    },

    sortedPrimaryKeys() {
      return this.tableForm.columns
        .filter((col) => col.is_primary_key)
        .sort((a, b) => (a.primary_key_order || 0) - (b.primary_key_order || 0))
    },

    isFormValid() {
      // Check table name
      if (!this.tableForm.name || !this.isValidTableName(this.tableForm.name)) {
        return false
      }

      // Check table name length
      if (this.tableForm.name.length > 64) {
        return false
      }

      // Check at least one column
      if (this.tableForm.columns.length === 0) {
        return false
      }

      // Check all columns are valid
      const allColumnsValid = this.tableForm.columns.every(
        (column) =>
          this.isValidColumnName(column.name) &&
          column.type &&
          column.name.length <= 64 &&
          (!column.is_foreign_key || column.references) &&
          this.isValidLength(column.length, column.type) &&
          this.isValidDefault(column.default, column.type)
      )

      // Check composite key validation
      const compositeKeyValid = this.validateCompositeKey()

      return allColumnsValid && compositeKeyValid
    },

    hasFormErrors() {
      return this.formErrors.length > 0
    },

    formErrors() {
      const errors = []

      // Table name errors
      if (this.tableForm.name && !this.isValidTableName(this.tableForm.name)) {
        errors.push(
          'Tên bảng phải bắt đầu bằng chữ cái hoặc dấu gạch dưới và chỉ gồm chữ cái, số, gạch dưới'
        )
      }

      if (this.tableForm.name.length > 64) {
        errors.push('Tên bảng tối đa 64 ký tự')
      }

      // Column errors
      this.tableForm.columns.forEach((column, index) => {
        const columnErrors = this.getColumnErrors(column)
        if (columnErrors.length > 0) {
          errors.push(
            `Column ${index + 1} (${column.name || 'unnamed'}): ${columnErrors.join(', ')}`
          )
        }
      })

      // Foreign key type validation
      this.tableForm.columns.forEach((column, index) => {
        if (column.is_foreign_key && column.references && column.type) {
          const pkType = this.getReferencedTablePrimaryKeyType(column.references)
          if (pkType && column.type !== pkType) {
            errors.push(
              `Column ${index + 1} (${column.name}): Foreign key type (${
                column.type
              }) must match referenced table's primary key type (${pkType})`
            )
          }
        }
      })

      // Check for duplicate column names
      const columnNames = this.tableForm.columns.map((col) => col.name.toLowerCase())
      const duplicateColumns = columnNames.filter(
        (name, index) => columnNames.indexOf(name) !== index
      )
      if (duplicateColumns.length > 0) {
        errors.push(
          `Duplicate column names found: ${Array.from(new Set(duplicateColumns)).join(', ')}`
        )
      }

      // Composite key validation
      const compositeErrors = this.validateCompositeKey(true)
      errors.push(...compositeErrors)

      return errors
    },

    foreignKeyCount() {
      return this.tableForm.columns.filter((col) => col.is_foreign_key).length
    },

    indexedColumnCount() {
      return this.tableForm.columns.filter(
        (col) => col.is_primary_key || col.unique || col.is_foreign_key
      ).length
    },

    largeColumnCount() {
      return this.tableForm.columns.filter((col) =>
        ['TEXT', 'LONGTEXT', 'BLOB', 'LONGBLOB'].includes(col.type)
      ).length
    },

    hasTimestamps() {
      return this.tableForm.columns.some((col) =>
        ['created_at', 'updated_at'].includes(col.name.toLowerCase())
      )
    },

    hasSoftDelete() {
      return this.tableForm.columns.some((col) => col.name.toLowerCase() === 'deleted_at')
    },

    hasPerformanceWarnings() {
      return (
        this.indexedColumnCount > 10 ||
        this.largeColumnCount > 3 ||
        this.primaryKeyCount > 4 ||
        !this.hasTimestamps ||
        !this.hasSoftDelete
      )
    },

    normalizedAvailableTables() {
      if (!Array.isArray(this.availableTables)) {
        console.warn('❌ [TableModal] availableTables is not an array:', this.availableTables)
        return []
      }

      return this.availableTables
        .map((table) => {
          if (typeof table === 'string') {
            return { name: table, primaryKeys: [] }
          }
          return {
            name: table.name || table.tableName || table._id || '',
            primaryKeys:
              table.primaryKeys || table.columns?.filter((col) => col.is_primary_key) || [],
            ...table,
          }
        })
        .filter((table) => table.name && table.name !== this.tableForm.name)
    },
  },
  watch: {
    table: {
      immediate: true,
      handler(newTable) {
        if (newTable) {
          console.log('🔍 [TableModal] Editing table:', newTable.name)
          this.originalData = JSON.parse(JSON.stringify(newTable))
          this.tableForm = this.normalizeTableData(newTable)
          this.hasChanges = false
        } else {
          this.resetForm()
        }
      },
    },
  },
  methods: {
    normalizeTableData(tableData) {
      return {
        name: tableData.name,
        description: tableData.description || '',
        columns: (tableData.columns || []).map((col) => {
          let type = col.type || ''
          let length = col.length

          // Extract type and length from type string like "VARCHAR(255)"
          if (type.includes('(') && type.includes(')')) {
            const match = type.match(/^([^(]+)\(([^)]+)\)$/)
            if (match) {
              type = match[1]
              length = match[2]
            }
          }

          return {
            name: col.name || '',
            type: type,
            originalType: col.type || type,
            length: length !== undefined && length !== null ? String(length) : null,
            is_primary_key: col.is_primary_key || false,
            is_foreign_key: col.is_foreign_key || false,
            nullable: col.is_primary_key ? false : col.nullable !== undefined ? col.nullable : true,
            unique: col.is_primary_key ? true : col.unique || false,
            references: col.references || '',
            default: col.default || null,
            related_usecase_ids: col.related_usecase_ids || [],
            primary_key_order: col.primary_key_order || null,
          }
        }),
      }
    },

    resetForm() {
      this.tableForm = {
        name: '',
        description: '',
        columns: [
          {
            name: 'id',
            type: 'INT',
            length: null,
            is_primary_key: true,
            is_foreign_key: false,
            nullable: false,
            unique: true,
            references: '',
            default: null,
            primary_key_order: null,
          },
        ],
      }
      this.originalData = null
      this.hasChanges = true
    },

    addColumn() {
      this.tableForm.columns.push({
        name: '',
        type: 'VARCHAR',
        length: '255',
        is_primary_key: false,
        is_foreign_key: false,
        nullable: true,
        unique: false,
        references: '',
        default: null,
        primary_key_order: null,
      })
      this.checkForChanges()
    },

    removeColumn(index) {
      if (this.tableForm.columns.length > 1) {
        const removedColumn = this.tableForm.columns[index]

        // If removing a primary key, update orders
        if (removedColumn.is_primary_key && this.primaryKeyCount > 1) {
          this.updatePrimaryKeyOrders()
        }

        this.tableForm.columns.splice(index, 1)
        this.checkForChanges()
      }
    },

    handlePrimaryKeyChange(changedIndex) {
      const column = this.tableForm.columns[changedIndex]

      if (column.is_primary_key) {
        // Set primary key properties
        column.nullable = false
        column.unique = true
        column.is_foreign_key = false
        column.references = ''

        // Update primary key orders for composite key
        this.updatePrimaryKeyOrders()

        // Suggest naming convention
        if (!column.name.toLowerCase().endsWith('_id') && column.name.toLowerCase() !== 'id') {
          console.warn(
            `💡 Consider naming primary key as 'id' or ending with '_id': ${column.name}`
          )
        }
      } else {
        // When unchecking PK, reset properties
        column.nullable = true
        column.unique = false
        column.primary_key_order = null

        // Update remaining PK orders
        this.updatePrimaryKeyOrders()
      }

      this.checkForChanges()
    },

    updatePrimaryKeyOrders() {
      const primaryKeys = this.tableForm.columns.filter((col) => col.is_primary_key)

      if (primaryKeys.length === 1) {
        // Single primary key - set order to null
        primaryKeys[0].primary_key_order = null
      } else if (primaryKeys.length > 1) {
        // Composite key - assign sequential orders
        primaryKeys.forEach((pk, index) => {
          pk.primary_key_order = index + 1
        })
      }
    },

    handleForeignKeyChange(index) {
      const column = this.tableForm.columns[index]

      if (column.is_foreign_key) {
        column.is_primary_key = false
        column.primary_key_order = null

        // Suggest naming convention
        if (!column.name.toLowerCase().endsWith('_id')) {
          console.warn(`💡 Foreign key columns should typically end with '_id': ${column.name}`)
        }

        // Auto-sync type with referenced table's PK if available
        if (column.references) {
          this.syncForeignKeyType(column)
        }
      } else {
        column.references = ''
      }

      this.checkForChanges()
    },

    handleForeignKeyTableChange(column) {
      if (column.references) {
        this.syncForeignKeyType(column)
      }
      this.checkForChanges()
    },

    syncForeignKeyType(column) {
      const pkType = this.getReferencedTablePrimaryKeyType(column.references)
      if (pkType && column.type !== pkType) {
        column.type = pkType
        // Reset length for the new type
        this.handleTypeChange(column, this.tableForm.columns.indexOf(column))
      }
    },

    getReferencedTablePrimaryKey(tableName) {
      const table = this.normalizedAvailableTables.find((t) => t.name === tableName)
      return table?.primaryKeys?.[0] || null
    },

    getReferencedTablePrimaryKeyType(tableName) {
      const pk = this.getReferencedTablePrimaryKey(tableName)
      return pk?.type || null
    },

    handleTypeChange(column) {
      const defaultLengths = {
        VARCHAR: '255',
        CHAR: '1',
        DECIMAL: '10,2',
        INT: null,
        BIGINT: null,
        SMALLINT: null,
        TINYINT: null,
      }

      // Set default length if available and column doesn't have one
      if (defaultLengths[column.type] !== undefined && (!column.length || column.length === '')) {
        column.length = defaultLengths[column.type]
      }

      // Clear length if type doesn't support it
      if (!this.showLengthInput(column.type)) {
        column.length = null
      }

      // Reset default value when type changes
      if (column.default) {
        column.default = null
      }

      this.checkForChanges()
    },

    validateCompositeKey(returnErrors = false) {
      const primaryKeys = this.tableForm.columns.filter((col) => col.is_primary_key)

      if (primaryKeys.length <= 1) {
        return returnErrors ? [] : true
      }

      const errors = []

      // Check all PKs have primary_key_order
      const pkWithoutOrder = primaryKeys.filter(
        (pk) => pk.primary_key_order === null || pk.primary_key_order === undefined
      )
      if (pkWithoutOrder.length > 0) {
        errors.push('Mọi cột trong khoá chính phức hợp phải có thứ tự')
      }

      // Check unique orders
      const orders = primaryKeys.map((pk) => pk.primary_key_order).filter((order) => order !== null)
      const uniqueOrders = Array.from(new Set(orders))
      if (uniqueOrders.length !== primaryKeys.length) {
        errors.push('Thứ tự các cột trong khoá chính phức hợp không được trùng nhau')
      }

      // Check consecutive orders starting from 1
      const sortedOrders = [...orders].sort((a, b) => a - b)
      for (let i = 0; i < sortedOrders.length; i++) {
        if (sortedOrders[i] !== i + 1) {
          errors.push('Thứ tự khoá phức hợp phải bắt đầu từ 1 và liên tiếp')
          break
        }
      }

      // Check no nullable PKs
      const nullablePKs = primaryKeys.filter((pk) => pk.nullable)
      if (nullablePKs.length > 0) {
        errors.push(
          `Primary key columns cannot be nullable: ${nullablePKs.map((pk) => pk.name).join(', ')}`
        )
      }

      return returnErrors ? errors : errors.length === 0
    },

    showLengthInput(type) {
      const baseType = type.split('(')[0].toUpperCase()
      const typesWithLength = ['VARCHAR', 'CHAR', 'DECIMAL', 'INT', 'BIGINT', 'SMALLINT', 'TINYINT']
      return typesWithLength.includes(baseType)
    },

    getLengthPlaceholder(type) {
      const baseType = type.split('(')[0].toUpperCase()
      if (baseType === 'DECIMAL') return '10,2'
      if (['INT', 'BIGINT', 'SMALLINT', 'TINYINT'].includes(baseType)) return 'Độ dài (không bắt buộc)'
      return 'Length'
    },

    getDefaultPlaceholder(type) {
      const baseType = type.split('(')[0].toUpperCase()
      const placeholders = {
        BOOLEAN: 'true/false',
        'TINYINT(1)': '1/0',
        DATETIME: 'CURRENT_TIMESTAMP',
        TIMESTAMP: 'CURRENT_TIMESTAMP',
        DATE: 'CURDATE()',
        TIME: 'CURTIME()',
        INT: '0',
        VARCHAR: "'value'",
        TEXT: "'text'",
        DECIMAL: '0.00',
        FLOAT: '0.0',
        DOUBLE: '0.0',
      }
      return placeholders[baseType] || 'Giá trị mặc định'
    },

    getDefaultHint(type) {
      const hints = {
        BOOLEAN: 'true/false',
        'TINYINT(1)': '1/0',
        DATETIME: 'Hàm thời gian MySQL',
        TIMESTAMP: 'Hàm thời gian MySQL',
        DATE: 'Hàm ngày MySQL',
        TIME: 'Hàm thời gian MySQL',
        VARCHAR: 'Dùng dấu nháy cho văn bản',
        TEXT: 'Dùng dấu nháy cho văn bản',
      }
      return hints[type] || 'Giá trị mặc định'
    },

    isValidTableName(name) {
      return /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)
    },

    isValidColumnName(name) {
      return name && /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)
    },

    isValidLength(length, type) {
      if (!this.showLengthInput(type)) return true

      if (type === 'DECIMAL') {
        if (!length || length === '') return false
        const parts = length.split(',')
        if (parts.length !== 2) return false

        const precision = parseInt(parts[0])
        const scale = parseInt(parts[1])
        return (
          !isNaN(precision) &&
          !isNaN(scale) &&
          precision > 0 &&
          scale >= 0 &&
          scale <= precision &&
          precision <= 65
        )
      }

      if (['INT', 'BIGINT', 'SMALLINT', 'TINYINT'].includes(type)) {
        if (!length || length === '') return true
        const numLength = parseInt(length)
        return !isNaN(numLength) && numLength > 0 && numLength <= 255
      }

      if (['VARCHAR', 'CHAR'].includes(type)) {
        if (!length || length === '') return false
        const numLength = parseInt(length)
        return !isNaN(numLength) && numLength > 0 && numLength <= 65535
      }

      return true
    },

    isValidDefault(value, type) {
      if (!value || value === '') return true

      // Check for NULL value
      if (value.toUpperCase() === 'NULL') return true

      // Boolean types
      if (['BOOLEAN', 'TINYINT(1)'].includes(type)) {
        const validBooleans = ['true', 'false', '1', '0', 'TRUE', 'FALSE']
        return validBooleans.includes(value.toUpperCase())
      }

      // Numeric types
      if (['INT', 'BIGINT', 'SMALLINT', 'TINYINT', 'FLOAT', 'DOUBLE', 'DECIMAL'].includes(type)) {
        if (value === 'NULL') return true
        return !isNaN(Number(value)) || value === 'NULL'
      }

      // Date/Time types with MySQL functions
      if (['DATETIME', 'TIMESTAMP', 'DATE', 'TIME'].includes(type)) {
        const validTimeFunctions = ['CURRENT_TIMESTAMP', 'NOW()', 'CURDATE()', 'CURTIME()']
        return validTimeFunctions.includes(value.toUpperCase()) || value === 'NULL'
      }

      // String types - basic quote validation
      if (['VARCHAR', 'CHAR', 'TEXT', 'LONGTEXT'].includes(type)) {
        return true // Relaxed validation for strings
      }

      return true
    },

    hasColumnErrors(column) {
      return this.getColumnErrors(column).length > 0
    },

    getColumnErrors(column) {
      const errors = []

      if (!column.name) {
        errors.push('Cần nhập tên cột')
      } else if (!this.isValidColumnName(column.name)) {
        errors.push('Invalid column name format')
      } else if (column.name.length > 64) {
        errors.push('Tên cột tối đa 64 ký tự')
      }

      if (!column.type) {
        errors.push('Cần chọn kiểu dữ liệu')
      }

      if (column.is_foreign_key && !column.references) {
        errors.push('Foreign key must reference a table')
      }

      if (this.showLengthInput(column.type) && !this.isValidLength(column.length, column.type)) {
        if (column.type === 'DECIMAL') {
          errors.push('DECIMAL requires format like "10,2"')
        } else if (['VARCHAR', 'CHAR'].includes(column.type)) {
          errors.push('Cần nhập độ dài hợp lệ')
        } else if (['INT', 'BIGINT', 'SMALLINT', 'TINYINT'].includes(column.type)) {
          errors.push('Độ dài phải từ 1 đến 255')
        }
      }

      if (column.default && !this.isValidDefault(column.default, column.type)) {
        errors.push('Giá trị mặc định không hợp với kiểu dữ liệu')
      }

      // Check for SQL keywords in column names
      const sqlKeywords = [
        'select',
        'insert',
        'update',
        'delete',
        'where',
        'group',
        'order',
        'table',
      ]
      if (sqlKeywords.includes(column.name.toLowerCase())) {
        errors.push('Tên cột trùng từ khoá SQL, có thể gây lỗi')
      }

      return errors
    },

    generateTableSQL() {
      if (!this.tableForm.name || this.tableForm.columns.length === 0) {
        return '-- Hoàn tất biểu mẫu để xem trước SQL'
      }

      const columns = this.tableForm.columns
        .map((col) => {
          if (!col.name || !col.type) return null

          let columnDef = `  ${col.name} ${col.type}`

          if (
            col.length &&
            this.showLengthInput(col.type) &&
            this.isValidLength(col.length, col.type)
          ) {
            columnDef += `(${col.length})`
          }

          if (!col.nullable) columnDef += ' NOT NULL'
          if (col.unique && !col.is_primary_key) columnDef += ' UNIQUE'

          if (col.default) {
            if (['VARCHAR', 'CHAR', 'TEXT', 'LONGTEXT'].includes(col.type)) {
              const formattedDefault =
                col.default.startsWith("'") && col.default.endsWith("'")
                  ? col.default
                  : `'${col.default}'`
              columnDef += ` DEFAULT ${formattedDefault}`
            } else {
              columnDef += ` DEFAULT ${col.default}`
            }
          }

          return columnDef
        })
        .filter(Boolean)
        .join(',\n')

      // Handle composite primary key with proper ordering
      const primaryKeys = this.tableForm.columns
        .filter((col) => col.is_primary_key)
        .sort((a, b) => (a.primary_key_order || 0) - (b.primary_key_order || 0))
        .map((col) => col.name)

      let primaryKeyConstraint = ''
      if (primaryKeys.length > 0) {
        primaryKeyConstraint = `,\n  PRIMARY KEY (${primaryKeys.join(', ')})`
      }

      const foreignKeys = this.tableForm.columns
        .filter((col) => col.is_foreign_key && col.references)
        .map((col) => `  FOREIGN KEY (${col.name}) REFERENCES ${col.references}(id)`)
        .join(',\n')

      const constraints = [primaryKeyConstraint, foreignKeys].filter(Boolean).join(',\n')

      return `CREATE TABLE ${this.tableForm.name} (\n${columns}${
        constraints ? constraints : ''
      }\n);`
    },

    async copySQL() {
      try {
        await navigator.clipboard.writeText(this.generateTableSQL())
        console.log('SQL copied to clipboard')
      } catch (err) {
        console.error('Failed to copy SQL:', err)
      }
    },

    async saveTable() {
      if (!this.isFormValid || this.saving) return

      this.saving = true

      try {
        const cleanedData = {
          ...this.tableForm,
          columns: this.tableForm.columns.map((col) => {
            const cleanedColumn = {
              ...col,
              nullable: col.is_primary_key ? false : col.nullable,
              unique: col.is_primary_key ? true : col.unique,
            }

            // Clean up length values
            if (!this.showLengthInput(col.type)) {
              cleanedColumn.length = null
            } else if (col.length) {
              if (['INT', 'BIGINT', 'SMALLINT', 'TINYINT', 'VARCHAR', 'CHAR'].includes(col.type)) {
                const numLength = Number(col.length)
                if (!isNaN(numLength)) {
                  cleanedColumn.length = numLength
                }
              }
              // DECIMAL length stays as string "10,2"
            }

            return cleanedColumn
          }),
        }

        console.log('💾 [TableModal] Saving table data:', cleanedData)
        this.$emit('save', cleanedData)
      } catch (error) {
        console.error('❌ [TableModal] Error saving table:', error)
      } finally {
        this.saving = false
      }
    },

    checkForChanges() {
      if (!this.table) {
        this.hasChanges = true
        return
      }

      const currentData = JSON.stringify(this.normalizeFormData(this.tableForm))
      const originalData = JSON.stringify(this.normalizeFormData(this.originalData))

      this.hasChanges = currentData !== originalData
    },

    normalizeFormData(formData) {
      return {
        name: formData.name,
        description: formData.description,
        columns: formData.columns
          .map((col) => ({
            name: col.name,
            type: col.type,
            length: col.length,
            is_primary_key: col.is_primary_key,
            is_foreign_key: col.is_foreign_key,
            nullable: col.nullable,
            unique: col.unique,
            references: col.references,
            default: col.default,
            primary_key_order: col.primary_key_order,
          }))
          .sort((a, b) => a.name.localeCompare(b.name)),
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
  max-width: 1000px;
  max-height: 90vh;
  overflow-y: auto;
  box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04);
}

.modal-content.large {
  max-width: 1100px;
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

.form-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 20px;
  margin-bottom: 24px;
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

.form-group input,
.form-group select,
.form-group textarea {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  font-size: 0.875rem;
  transition: all 0.2s ease;
  font-family: inherit;
}

.form-group input:focus,
.form-group select:focus,
.form-group textarea:focus {
  outline: none;
  border-color: var(--ink);
  box-shadow: 0 0 0 3px rgba(10, 10, 10, 0.1);
}

.form-group input.error,
.form-group select.error {
  border-color: var(--danger);
  box-shadow: 0 0 0 3px rgba(239, 68, 68, 0.1);
}

.form-group input.warning,
.form-group select.warning {
  border-color: var(--warning);
  box-shadow: 0 0 0 3px rgba(245, 158, 11, 0.1);
}

.form-hint {
  font-size: 0.75rem;
  color: var(--muted);
  margin-top: 4px;
}

.form-hint.small {
  font-size: 0.7rem;
  margin-top: 2px;
}

.warning-text {
  color: var(--warning);
  font-weight: 500;
}

/* Table Statistics */
.table-stats {
  display: flex;
  gap: 20px;
  margin-bottom: 20px;
  padding: 16px;
  background: var(--bg);
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
}

.stat-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}

.stat-number {
  font-size: 1.5rem;
  font-weight: 700;
  color: var(--ink);
}

.stat-label {
  font-size: 0.75rem;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

/* Performance Warnings */
.performance-warnings {
  margin-bottom: 24px;
  padding: 16px;
  background: var(--bg);
  border: 1px solid #fef3c7;
  border-radius: var(--radius-sm);
}

.warning-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  font-weight: 600;
  color: var(--danger);
}

.warning-header .material-symbols-outlined {
  color: var(--warning);
  font-size: 18px;
}

.performance-warnings ul {
  margin: 0;
  padding-left: 20px;
  color: var(--danger);
}

.performance-warnings li {
  margin-bottom: 4px;
  font-size: 0.875rem;
}

.form-section {
  margin-bottom: 24px;
}

.section-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
}

.section-header h4 {
  font-size: 1rem;
  font-weight: 600;
  color: var(--text);
  margin: 0;
}

.btn-secondary.small {
  padding: 8px 12px;
  font-size: 0.875rem;
}

.columns-list {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.column-form {
  padding: 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg);
  transition: all 0.2s ease;
  position: relative;
}

.column-form.has-errors {
  border-color: #fecaca;
  background: var(--sunken);
}

.column-form.primary-key {
  border-left: 4px solid var(--success);
  background: var(--bg);
}

.column-form.foreign-key {
  border-left: 4px solid var(--ink);
  background: var(--sunken);
}

.column-form:hover {
  border-color: var(--border-strong);
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.05);
}

.column-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--border);
}

.column-badge {
  padding: 2px 6px;
  border-radius: var(--radius-sm);
  font-size: 0.7rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.column-badge.pk {
  background: var(--success);
  color: white;
}

.column-badge.fk {
  background: var(--ink);
  color: var(--ink-text);
}

.column-badge.unique {
  background: var(--ink);
  color: var(--ink-text);
}

.column-badge.nullable {
  background: var(--muted);
  color: var(--ink-text);
}

.column-index {
  font-size: 0.75rem;
  color: var(--muted);
  margin-left: auto;
}

.column-main {
  display: grid;
  grid-template-columns: 1fr 1fr 120px 140px auto 40px;
  gap: 12px;
  align-items: start;
}

.input-group {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.input-group label {
  font-size: 0.75rem;
  font-weight: 500;
  color: var(--text);
  margin-bottom: 0;
}

.length-input-container,
.default-input-container {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.empty-space {
  height: 42px;
}

.column-options {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.options-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.checkbox-label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.75rem;
  color: var(--text);
  cursor: pointer;
  white-space: nowrap;
  padding: 4px 0;
}

.checkbox-label.primary {
  color: var(--success);
  font-weight: 600;
}

.checkbox-label.foreign {
  color: var(--ink);
  font-weight: 600;
}

.checkbox-label input[type='checkbox'] {
  display: none;
}

.checkbox-custom {
  width: 16px;
  height: 16px;
  border: 2px solid var(--border-strong);
  border-radius: var(--radius-sm);
  background: var(--surface);
  position: relative;
  transition: all 0.2s ease;
  flex-shrink: 0;
}

.checkbox-label input[type='checkbox']:checked + .checkbox-custom {
  background: var(--ink);
  border-color: var(--ink);
}

.checkbox-label.primary input[type='checkbox']:checked + .checkbox-custom {
  background: var(--success);
  border-color: var(--success);
}

.checkbox-label.foreign input[type='checkbox']:checked + .checkbox-custom {
  background: var(--ink);
  border-color: var(--ink);
}

.checkbox-label input[type='checkbox']:checked + .checkbox-custom::after {
  content: '✓';
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  color: var(--ink-text);
  font-size: 10px;
  font-weight: bold;
}

.checkbox-label input[type='checkbox']:disabled + .checkbox-custom {
  background: var(--sunken);
  border-color: var(--border-strong);
  cursor: not-allowed;
}

.option-text {
  font-size: 0.75rem;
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
  margin-top: 24px;
}

.btn-icon:hover:not(:disabled) {
  background: var(--sunken);
  color: var(--text);
}

.btn-icon.danger:hover:not(:disabled) {
  background: var(--sunken);
  color: var(--danger);
}

.btn-icon:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* Foreign Key Section */
.foreign-key-section {
  padding-top: 12px;
  border-top: 1px solid var(--border);
  margin-top: 12px;
}

.foreign-key-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
  font-weight: 600;
  color: var(--ink);
}

.foreign-key-header .material-symbols-outlined {
  font-size: 18px;
}

.foreign-key-row {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.foreign-key-info {
  margin-top: 4px;
  padding: 8px;
  background: var(--sunken);
  border-radius: var(--radius-sm);
  border-left: 3px solid var(--ink);
}

.foreign-key-info .form-hint {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  color: var(--ink);
}

.foreign-key-select {
  width: 100%;
  padding: 8px 12px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  font-size: 0.875rem;
}

.column-errors {
  margin-top: 8px;
  padding: 8px;
  background: var(--sunken);
  border-radius: var(--radius-sm);
  border-left: 3px solid var(--danger);
  display: flex;
  align-items: flex-start;
  gap: 8px;
}

.column-errors .material-symbols-outlined {
  color: var(--danger);
  font-size: 16px;
  flex-shrink: 0;
  margin-top: 1px;
}

.error-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.error-message {
  display: block;
  font-size: 0.75rem;
  color: var(--danger);
  margin-bottom: 2px;
}

.validation-summary {
  display: flex;
  gap: 12px;
  padding: 16px;
  border-radius: var(--radius-sm);
  margin-bottom: 20px;
  align-items: flex-start;
}

.validation-summary.error {
  background: var(--sunken);
  border: 1px solid #fecaca;
  color: var(--danger);
}

.validation-summary ul {
  margin: 8px 0 0 0;
  padding-left: 20px;
}

.validation-summary li {
  margin-bottom: 4px;
}

.no-columns {
  text-align: center;
  padding: 40px 20px;
  color: var(--muted);
  background: var(--bg);
  border-radius: var(--radius-sm);
  border: 2px dashed var(--border);
}

.no-columns .material-symbols-outlined {
  font-size: 48px;
  margin-bottom: 12px;
  opacity: 0.5;
}

.no-columns p {
  margin: 0 0 16px 0;
  font-size: 0.875rem;
}

.sql-preview {
  background: var(--ink);
  border-radius: var(--radius-sm);
  padding: 16px;
  margin-top: 8px;
}

.sql-preview pre {
  margin: 0;
  color: var(--muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.75rem;
  line-height: 1.4;
  overflow-x: auto;
}

.modal-actions {
  display: flex;
  gap: 12px;
  justify-content: flex-end;
  margin-top: 24px;
  padding-top: 20px;
  border-top: 1px solid var(--border);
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
  background: var(--muted);
}

.btn-secondary {
  display: flex;
  align-items: center;
  gap: 8px;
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
@media (max-width: 1024px) {
  .column-main {
    grid-template-columns: 1fr 1fr 100px 120px auto 40px;
    gap: 8px;
  }
}

@media (max-width: 768px) {
  .modal-content {
    width: 95%;
    margin: 10px;
  }

  .form-row {
    grid-template-columns: 1fr;
    gap: 16px;
  }

  .table-stats {
    flex-wrap: wrap;
    justify-content: space-around;
  }

  .column-main {
    grid-template-columns: 1fr;
    gap: 12px;
  }

  .column-options {
    flex-direction: row;
    flex-wrap: wrap;
    gap: 12px;
  }

  .options-group {
    flex-direction: row;
    gap: 12px;
  }

  .btn-icon {
    margin-top: 0;
    align-self: center;
  }

  .modal-actions {
    flex-direction: column-reverse;
  }

  .modal-actions button {
    width: 100%;
  }
}
/* Composite Key Styles */
.composite-key-section {
  margin-bottom: 20px;
  padding: 16px;
  background: var(--bg);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
}

.composite-key-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
  font-weight: 600;
  color: var(--ink);
}

.composite-key-header .material-symbols-outlined {
  color: var(--ink);
}

.composite-key-info p {
  margin: 0 0 12px 0;
  color: var(--ink);
  font-size: 0.875rem;
}

.composite-key-order {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}

.composite-key-item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  background: var(--surface);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  font-size: 0.75rem;
}

.order-badge {
  background: var(--ink);
  color: var(--ink-text);
  padding: 2px 6px;
  border-radius: var(--radius-sm);
  font-weight: 600;
  font-size: 0.7rem;
}

.column-name {
  font-weight: 500;
  color: var(--text);
}

.column-type {
  color: var(--muted);
  font-style: italic;
}

.composite-key-hint {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px;
  background: var(--sunken);
  border-radius: var(--radius-sm);
  font-size: 0.75rem;
  color: var(--ink);
}

.composite-key-hint .material-symbols-outlined {
  font-size: 16px;
}

/* Composite Key Badge in Stats */
.stat-badge.composite {
  background: var(--ink);
  color: var(--ink-text);
  padding: 2px 6px;
  border-radius: var(--radius-field);
  font-size: 0.6rem;
  font-weight: 600;
  margin-top: 2px;
}

/* Composite Key Column Styles */
.column-form.composite-key {
  border-left: 4px solid var(--ink);
  background: var(--bg);
}

.composite-order {
  background: rgba(255, 255, 255, 0.9);
  color: var(--ink);
  padding: 1px 4px;
  border-radius: var(--radius-sm);
  font-size: 0.6rem;
  font-weight: 600;
  margin-left: 4px;
}

/* Responsive adjustments */
@media (max-width: 768px) {
  .composite-key-order {
    flex-direction: column;
    align-items: flex-start;
  }

  .composite-key-item {
    width: 100%;
    justify-content: space-between;
  }
}
</style>