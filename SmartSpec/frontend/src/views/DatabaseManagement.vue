<template>
  <div class="database-management-view">

    <div class="database-content">
      <!-- Loading State -->
      <div v-if="loading" class="loading-state">
        <div class="spinner"></div>
        <p>Đang tải lược đồ cơ sở dữ liệu...</p>
      </div>

      <!-- Error State -->
      <div v-else-if="error" class="error-state">
        <span class="material-symbols-outlined">error</span>
        <h3>Không tải được cơ sở dữ liệu</h3>
        <p>{{ error }}</p>
        <button class="btn-primary" @click="loadDatabaseData">
          <span class="material-symbols-outlined">refresh</span>
          Thử lại
        </button>
      </div>

      <!-- Empty State -->
      <div v-else-if="!database && !loading" class="empty-state">
        <span class="material-symbols-outlined">database</span>
        <h3>Chưa có lược đồ cơ sở dữ liệu</h3>
        <p>Sinh lược đồ cơ sở dữ liệu từ use case để bắt đầu</p>
        <button class="btn-primary" @click="generateDatabaseSchema" :disabled="generatingSchema">
          <span class="material-symbols-outlined">auto_awesome</span>
          {{ generatingSchema ? 'Đang sinh…' : 'Sinh lược đồ cơ sở dữ liệu' }}
        </button>
      </div>

      <!-- Main Content -->
      <div v-else-if="database" class="database-main-content">
        <div class="content-header">
          <div class="header-left">
            <!-- Số bảng/quan hệ/cột đã có ở các thẻ số liệu ngay dưới: đầu trang chỉ ghi tên CSDL -->
            <h2 class="db-title" :title="database.description || ''">{{ database.name || 'Cơ sở dữ liệu' }}</h2>
          </div>
          <div class="header-actions">
            <button class="btn-secondary" @click="showCompositeKeyModal = true">
              <span class="material-symbols-outlined">key</span>
              Khoá phức hợp ({{ databaseStats.compositeKeys }})
            </button>
            <button class="btn-secondary" @click="showRelationshipModal = true">
              <span class="material-symbols-outlined">link</span>
              Quan hệ ({{ databaseStats.relationships }})
            </button>
            <button
              class="btn-secondary"
              @click="generateDatabaseSchema"
              :disabled="generatingSchema"
            >
              <span class="material-symbols-outlined">refresh</span>
              {{ generatingSchema ? 'Đang sinh lại...' : 'Sinh lại' }}
            </button>
            <button class="btn-primary" @click="showCreateTableModal = true">
              <span class="material-symbols-outlined">add</span>
              Tạo bảng
            </button>
          </div>
        </div>

        <!-- Statistics Cards -->
        <DatabaseStats :stats="databaseStats" />

        <!-- Database Schema Visualization -->
        <div class="schema-section">
          <div class="section-header">
            <h3>Lược đồ cơ sở dữ liệu</h3>
            <div class="view-options">
              <button
                class="btn-secondary"
                :class="{ active: viewMode === 'diagram' }"
                @click="viewMode = 'diagram'"
              >
                <span class="material-symbols-outlined">schema</span>
                Dạng sơ đồ
              </button>
              <button
                class="btn-secondary"
                :class="{ active: viewMode === 'list' }"
                @click="viewMode = 'list'"
              >
                <span class="material-symbols-outlined">list</span>
                Dạng danh sách
              </button>
              <button class="btn-secondary" @click="exportSchema">
                <span class="material-symbols-outlined">download</span>
                Xuất lược đồ
              </button>
              <button class="btn-secondary" @click="exportSQL">
                <span class="material-symbols-outlined">code</span>
                Xuất SQL
              </button>
            </div>
          </div>

          <!-- Diagram View -->
          <DatabaseDiagram
            v-if="viewMode === 'diagram'"
            :tables="databaseTables"
            :relationships="relationships"
            :database-id="database?._id"
            :auto-save-enabled="true"
            :history-enabled="true"
            @table-edit="editTable"
            @table-delete="deleteTable"
            @table-view="viewTableDetails"
            @save-positions="handleSavePositions"
            @tables-updated="handleTablesUpdated"
          />

          <!-- List View -->
          <DatabaseList
            v-else
            :tables="databaseTables"
            :relationships="relationships"
            @table-edit="editTable"
            @table-delete="deleteTable"
            @table-view="viewTableDetails"
          />
        </div>

        <!-- SQL Preview với multiple dialects -->
        <div class="sql-preview-section">
          <div class="section-header">
            <h3>Xem trước SQL</h3>
            <div class="sql-actions">
              <!-- SQL Dialect Selector -->
              <div class="sql-dialect-selector">
                <div class="filter-icon-wrapper">
                  <button 
                    class="filter-icon-btn" 
                    @click.stop="toggleDialectFilter"
                    :title="`SQL Dialect: ${getDialectName(selectedSQLDialect)}`"
                  >
                    <span class="material-symbols-outlined">database</span>
                  </button>
                  <div 
                    v-if="showDialectFilter" 
                    class="filter-dropdown-menu"
                    @click.stop
                  >
                    <button 
                      class="filter-option" 
                      :class="{ active: selectedSQLDialect === 'mysql' }"
                      @click="setDialect('mysql')"
                    >
                      <span class="material-symbols-outlined">storage</span>
                      MySQL
                    </button>
                    <button 
                      class="filter-option" 
                      :class="{ active: selectedSQLDialect === 'sqlserver' }"
                      @click="setDialect('sqlserver')"
                    >
                      <span class="material-symbols-outlined">dns</span>
                      SQL Server
                    </button>
                    <button 
                      class="filter-option" 
                      :class="{ active: selectedSQLDialect === 'postgresql' }"
                      @click="setDialect('postgresql')"
                    >
                      <span class="material-symbols-outlined">cloud</span>
                      PostgreSQL
                    </button>
                    <button 
                      class="filter-option" 
                      :class="{ active: selectedSQLDialect === 'oracle' }"
                      @click="setDialect('oracle')"
                    >
                      <span class="material-symbols-outlined">account_tree</span>
                      Oracle
                    </button>
                    <button 
                      class="filter-option" 
                      :class="{ active: selectedSQLDialect === 'sqlite' }"
                      @click="setDialect('sqlite')"
                    >
                      <span class="material-symbols-outlined">folder_data</span>
                      SQLite
                    </button>
                  </div>
                </div>
              </div>

              <button class="btn-secondary" @click="copySQL">
                <span class="material-symbols-outlined">content_copy</span>
                Sao chép SQL
              </button>
              <button class="btn-primary" @click="downloadSQL">
                <span class="material-symbols-outlined">download</span>
                Tải tệp SQL
              </button>
            </div>
          </div>
          <div class="sql-preview">
            <div class="sql-header">
              <span class="dialect-badge">{{ getDialectName(selectedSQLDialect) }}</span>
            </div>
            <pre><code>{{ generatedSQL }}</code></pre>
          </div>
        </div>
      </div>
    </div>

    <!-- Modals (giữ nguyên) -->
    <TableModal
      v-if="showCreateTableModal || editingTable"
      :table="editingTable"
      :available-tables="availableTables"
      :loading="loadingAvailableTables"
      @save="saveTable"
      @close="closeModal"
    />

    <CompositeKeyModal
      v-if="showCompositeKeyModal"
      :tables="databaseTables"
      @create-composite-key="createCompositeKey"
      @convert-to-single="convertToSingleKey"
      @close="showCompositeKeyModal = false"
    />

    <RelationshipModal
      v-if="showRelationshipModal"
      :relationships="relationships"
      :tables="databaseTables"
      @save-relationship="addRelationship"
      @remove-relationship="removeRelationship"
      @close="showRelationshipModal = false"
    />

    <TableDetailsModal
      v-if="selectedTable"
      :table="selectedTable"
      :relationships="getTableRelationships(selectedTable.name)"
      @close="selectedTable = null"
    />

    <CompositeKeyDetailsModal
      v-if="selectedCompositeKeyTable"
      :table="selectedCompositeKeyTable"
      :composite-key-info="selectedCompositeKeyInfo"
      @close="selectedCompositeKeyTable = null"
      @convert-to-single="convertToSingleKey"
    />
  </div>
</template>

<script>
import { appConfirm } from '@/utils/dialog'
import { getProjectDetail } from '@/api/project'
import {
  generateDatabaseSchema,
  getDatabasesByVersion,
  getDatabaseById,
  updateDatabase,
  addTableToDatabase,
  updateTableInDatabase,
  deleteTableFromDatabase,
  getAvailableTablesForReferences,
  updateMultipleTablePositions,
  getCompositeKeyInfo,
  createCompositeKey,
  convertToSingleKey,
  getDatabaseStats,
  exportDatabaseSQL,
} from '@/api/project'
import { useToast } from 'vue-toastification'
import DatabaseStats from '@/components/database/DatabaseStats.vue'
import DatabaseDiagram from '@/components/database/DatabaseDiagram/DatabaseDiagram.vue'
import DatabaseList from '@/components/database/DatabaseList.vue'
import TableModal from '@/components/database/TableModal.vue'
import { createBeacon, editorsOf } from '@/composables/useEditingPresence'
import RelationshipModal from '@/components/database/RelationshipModal.vue'
import TableDetailsModal from '@/components/database/TableDetailsModal.vue'
import CompositeKeyModal from '@/components/database/CompositeKeyModal.vue'
import CompositeKeyDetailsModal from '@/components/database/CompositeKeyDetailsModal.vue'
import { useActiveMembers } from '@/utils/useActiveMembers'
import {
  saveSelectedVersion,
  getSelectedOrDefaultVersion,
  filterApprovedVersions,
  isOwner as checkIsOwner,
} from '@/utils/versionSync'
import eventBus from '@/utils/eventBus'
import { socket } from '@/utils/socket'

export default {
  name: 'DatabaseManagement',
  components: {
    DatabaseStats,
    DatabaseDiagram,
    DatabaseList,
    TableModal,
    RelationshipModal,
    TableDetailsModal,
    CompositeKeyModal,
    CompositeKeyDetailsModal,
  },
  setup() {
    const { activeUsers, initSocketConnection, cleanupSocketConnection } = useActiveMembers()
    return {
      activeUsers,
      initSocketConnection,
      cleanupSocketConnection,
    }
  },
  data() {
    return {
      project: {},
      versions: [],
      selectedVersionId: null,
      database: null,
      databaseTables: [],
      relationships: [],

      loading: false,
      error: null,
      generatingSchema: false,

      databaseStats: {
        tables: 0,
        relationships: 0,
        columns: 0,
        compositeKeys: 0,
        relatedUsecases: 0,
      },

      viewMode: 'diagram',
      selectedSQLDialect: 'mysql', // Mặc định là MySQL
      showDialectFilter: false,

      showCreateTableModal: false,
      showRelationshipModal: false,
      showCompositeKeyModal: false,
      editingTable: null,
      selectedTable: null,
      selectedCompositeKeyTable: null,
      selectedCompositeKeyInfo: null,
      availableTables: [],
      loadingAvailableTables: false,
      generatedSQL: '',

      toast: useToast(),
    }
  },
  computed: {
    compositeKeyTables() {
      return this.databaseTables
        .map((table) => {
          const primaryKeys = table.columns?.filter((col) => col.is_primary_key) || []
          if (primaryKeys.length > 1) {
            return {
              ...table,
              compositeKey: {
                columns: primaryKeys.sort(
                  (a, b) => (a.primary_key_order || 0) - (b.primary_key_order || 0)
                ),
                isComposite: true,
              },
            }
          }
          return null
        })
        .filter(Boolean)
    },
  },
  watch: {
    // đang ở trang CSDL mà chọn bảng khác từ bảng lệnh
    '$route.query.table'(v) {
      if (v && !this.loading && this.databaseTables.length) this.openTableFromQuery()
    },
    // "Ai đang sửa" (realtime): mở form sửa bảng = báo đang sửa bảng đó; người khác đang sửa cùng bảng thì cảnh báo
    editingTable(table) {
      if (!this._tableBeacon) this._tableBeacon = createBeacon('table')
      if (table?.name && this.project?._id) {
        this._tableBeacon.start(this.project._id, table.name)
        const others = editorsOf('table', table.name)
        if (others.length) this.toast.warning(`${others.join(', ')} cũng đang sửa bảng '${table.name}'. Ai lưu sau sẽ được báo xung đột.`)
      } else {
        this._tableBeacon.stop()
      }
    },
    selectedSQLDialect() {
      this.generateSQL()
    },
    databaseTables: {
      deep: true,
      handler() {
        this.generateSQL()
      },
    },
    relationships: {
      deep: true,
      handler() {
        this.generateSQL()
      },
    },
  },
  async created() {
    const projectId = this.$route.params.id
    if (projectId) {
      await this.fetchProjectData(projectId)
      await this.loadDatabaseData() // ✅ TÍNH NĂNG HIỆN TẠI - GIỮ NGUYÊN

      // ✅ THÊM: Init socket connection cho active members
      this.initSocketConnection(projectId)
      
      // ✅ THÊM: Init version socket listeners
      this.initVersionSocketListeners(projectId)
    }
    
    // Listen for version-approved event from PreviewModal
    eventBus.on('version-approved', this.handleVersionApproved)
    
    // ✅ THÊM: Listen for database-generation-completed event để tự động refresh data
    eventBus.on('database-generation-completed', this.handleDatabaseGenerationCompleted)
    
    // Add click outside listener for dialect filter
    document.addEventListener('click', this.handleClickOutsideDialectFilter)
  },
  beforeUnmount() {
    this._tableBeacon?.stop()
    // ✅ THÊM: Cleanup socket connection
    if (this.project?._id) {
      this.cleanupSocketConnection(this.project._id)
      this.cleanupVersionSocketListeners()
    }
    
    // Remove event listener
    eventBus.off('version-approved', this.handleVersionApproved)
    
    // ✅ THÊM: Remove database-generation-completed event listener
    eventBus.off('database-generation-completed', this.handleDatabaseGenerationCompleted)
    
    // Remove click outside listener
    document.removeEventListener('click', this.handleClickOutsideDialectFilter)
  },
  methods: {
    // Navigation methods
    navigateToUsecase() {
      this.$router.push({
        name: 'Editor',
        params: { id: this.project._id },
      })
    },

    navigateToLog() {
      this.$router.push({
        name: 'OutputManagement',
        params: { id: this.project._id },
      })
    },

    goBack() {
      this.$router.push('/dashboard')
    },

    handleVersionSelect(versionId) {
      // Chỉ Owner mới được phép select version
      if (!checkIsOwner(this.project)) {
        this.toast.warning('Chỉ chủ dự án mới được chuyển phiên bản')
        return
      }
      
      const oldVersionId = this.selectedVersionId
      this.selectedVersionId = versionId
      // Lưu vào localStorage để đồng bộ
      saveSelectedVersion(this.project._id, versionId)
      
      // Emit socket event để các thành viên khác biết version đã được switch
      if (socket && socket.connected) {
        const userId = localStorage.getItem('userId')
        socket.emit('version_event', {
          type: 'VERSION_SWITCHED',
          projectId: this.project._id,
          userId: userId,
          toVersionId: versionId,
          fromVersionId: oldVersionId,
          timestamp: new Date(),
        })
      }
      
      this.loadDatabaseData()
    },

    /**
     * Xử lý khi database generation hoàn thành từ ProjectLayout
     */
    async handleDatabaseGenerationCompleted(event) {
      // Chỉ xử lý nếu là project hiện tại và version hiện tại
      if (!event || event.projectId !== this.project._id) {
        return
      }

      // Nếu có versionId trong event, chỉ refresh nếu đúng version đang được chọn
      if (event.versionId && event.versionId !== this.selectedVersionId) {
        return
      }

      
      // Đợi một chút để backend cập nhật xong
      await new Promise((resolve) => setTimeout(resolve, 1000))
      
      // Tự động refresh database data
      await this.loadDatabaseData()
      this.toast.success('Đã cập nhật lược đồ cơ sở dữ liệu')
    },

    /**
     * Xử lý khi version được approve thành công từ PreviewModal
     */
    async handleVersionApproved(event) {
      // Chỉ xử lý nếu là project hiện tại
      if (!event || event.projectId !== this.project._id) {
        return
      }


      const { versionId, version, newVersion } = event

      if (!versionId) {
        console.warn('⚠️ Invalid version-approved event: missing versionId', event)
        return
      }

      try {
        // Đợi một chút để backend cập nhật xong
        await new Promise((resolve) => setTimeout(resolve, 500))

        // Refresh project data để lấy version mới
        await this.fetchProjectData(this.project._id)

        // Đảm bảo version mới có trong danh sách (thêm vào nếu chưa có)
        let newVersionObj = this.versions.find((v) => v._id === versionId)
        
        if (!newVersionObj) {
          // Nếu chưa có trong danh sách, thử fetch lại một lần nữa
          await new Promise((resolve) => setTimeout(resolve, 500))
          await this.fetchProjectData(this.project._id)
          newVersionObj = this.versions.find((v) => v._id === versionId)
        }

        // Nếu vẫn chưa có và có version object từ event, thêm vào
        if (!newVersionObj && version) {
          // Chỉ thêm nếu version đã được approve (version_temporary = false)
          if (version.version_temporary === false || version.version_temporary === undefined) {
            this.versions.push(version)
            newVersionObj = version
          }
        }

        // Force set selectedVersionId ngay cả khi chưa có trong danh sách
        // Vì version đã được approve rồi, nên chắc chắn sẽ có
        this.selectedVersionId = versionId

        // Lưu vào localStorage để đồng bộ với các trang khác
        saveSelectedVersion(this.project._id, versionId)

        // Refresh database data với version mới
        await this.loadDatabaseData()

        // Thông báo cho user
        this.toast.success(`Đã chuyển sang phiên bản đã duyệt: ${newVersion || versionId}`)

        this.$forceUpdate()
      } catch (error) {
        console.error('❌ Error handling version-approved event:', error)
        this.toast.error('Không chuyển được sang phiên bản đã duyệt')
      }
    },

    // Data methods
    async fetchProjectData(projectId) {
      try {
        const { data } = await getProjectDetail(projectId)
        const result = data.data || data
        this.project = result.project || result
        // Lọc bỏ version tạm thời, chỉ giữ version đã được approve
        const allVersions = result.versions || []
        this.versions = filterApprovedVersions(allVersions)

        // Sử dụng version sync utility
        const currentVersionId = result.current_version?._id
        this.selectedVersionId = getSelectedOrDefaultVersion(
          projectId,
          this.versions,
          currentVersionId
        )
        
        if (this.selectedVersionId) {
          saveSelectedVersion(projectId, this.selectedVersionId)
        }
      } catch (err) {
        console.error('Error fetching project details:', err)
        this.toast.error('Không tải được dữ liệu dự án')
      }
    },

    async loadDatabaseData() {
      if (!this.selectedVersionId) return

      this.loading = true
      this.error = null

      try {
        const { data: databasesData } = await getDatabasesByVersion(this.selectedVersionId)
        const databases = databasesData.data || databasesData

        if (databases && databases.length > 0) {
          const databaseId = databases[0]._id
          const { data: databaseDetail } = await getDatabaseById(databaseId)
          this.database = databaseDetail.data || databaseDetail
          this.databaseTables = this.database.tables || []
          this.relationships = this.database.relationships || []

          await this.loadDatabaseStats()
          this.updateStats()
          this.generateSQL()
          this.openTableFromQuery()
        } else {
          this.database = null
          this.databaseTables = []
          this.relationships = []
        }
      } catch (err) {
        console.error('Error loading database:', err)
        this.error = err.response?.data?.message || 'Không tải được lược đồ cơ sở dữ liệu'
        this.toast.error(this.error)
      } finally {
        this.loading = false
      }
    },

    async loadDatabaseStats() {
      if (!this.database?._id) return

      try {
        const { data: statsData } = await getDatabaseStats(this.database._id)
        const stats = statsData.data || statsData
        this.databaseStats = { ...this.databaseStats, ...stats }
      } catch (error) {
        console.error('Failed to load database stats:', error)
      }
    },

    updateStats() {
      this.databaseStats.tables = this.databaseTables.length
      this.databaseStats.relationships = this.relationships.length
      this.databaseStats.columns = this.databaseTables.reduce(
        (sum, table) => sum + (table.columns?.length || 0),
        0
      )
      this.databaseStats.compositeKeys = this.compositeKeyTables.length

      this.databaseStats.relatedUsecases = this.databaseTables.reduce((count, table) => {
        const tableUsecases = new Set()
        table.columns?.forEach((column) => {
          column.related_usecase_ids?.forEach((usecaseId) => {
            tableUsecases.add(usecaseId)
          })
        })
        return count + tableUsecases.size
      }, 0)
    },

    async generateDatabaseSchema() {
      if (!this.selectedVersionId) {
        this.toast.error('Vui lòng chọn phiên bản trước')
        return
      }

      // Nếu đã có database, cần xác nhận trước khi regenerate
      if (this.database) {
        const confirmMessage = 
          'Sinh lại lược đồ cơ sở dữ liệu?\n\n' +
          'Lược đồ hiện tại sẽ được thay bằng lược đồ mới sinh từ use case. ' +
          'Toàn bộ bảng và quan hệ đang có sẽ bị thay thế.\n\n' +
          'Không thể hoàn tác.'
        
        if (!await appConfirm(confirmMessage)) {
          return
        }
      }

      this.generatingSchema = true
      try {
        await generateDatabaseSchema(this.selectedVersionId)
        this.toast.success('Tạo database schema thành công!')
        await this.loadDatabaseData()
      } catch (err) {
        console.error('Error generating database schema:', err)
        const { formatErrorForDisplay } = await import('@/utils/errorMessages')
        const errorMessage = formatErrorForDisplay(err, 'Không thể tạo database schema. Vui lòng thử lại.')
        this.toast.error(errorMessage)
      } finally {
        this.generatingSchema = false
      }
    },

    // SQL Generation với multiple dialects
    generateSQL() {
      if (!this.databaseTables || this.databaseTables.length === 0) {
        this.generatedSQL = '-- No tables to generate SQL for'
        return
      }

      switch (this.selectedSQLDialect) {
        case 'mysql':
          this.generatedSQL = this.generateMySQLSQL()
          break
        case 'sqlserver':
          this.generatedSQL = this.generateSQLServerSQL()
          break
        case 'postgresql':
          this.generatedSQL = this.generatePostgreSQLSQL()
          break
        case 'oracle':
          this.generatedSQL = this.generateOracleSQL()
          break
        case 'sqlite':
          this.generatedSQL = this.generateSQLiteSQL()
          break
        default:
          this.generatedSQL = this.generateMySQLSQL()
      }
    },

    generateMySQLSQL() {
      const sqlStatements = this.databaseTables
        .map((table) => {
          const primaryKeys = table.columns?.filter((col) => col.is_primary_key) || []
          const hasPK = primaryKeys.length > 0

          const columns = (table.columns || [])
            .map((col) => {
              let columnDef = `\`${col.name}\` ${col.type}`

              if (col.length) columnDef += `(${col.length})`
              if (!col.nullable) columnDef += ' NOT NULL'
              if (col.unique && !col.is_primary_key) columnDef += ' UNIQUE'

              if (col.is_primary_key && col.type.includes('INT')&&!col.is_foreign_key) {
                columnDef += ' AUTO_INCREMENT'
              }

              if (col.default) {
                columnDef += this.formatDefaultValue(col.default, col.type, 'mysql')
              }

              return `  ${columnDef}`
            })
            .join(',\n')

          let constraints = []

          if (hasPK) {
            const pkColumnNames = primaryKeys
              .sort((a, b) => (a.primary_key_order || 0) - (b.primary_key_order || 0))
              .map((col) => `\`${col.name}\``)
              .join(', ')
            constraints.push(`  PRIMARY KEY (${pkColumnNames})`)
          }

          const foreignKeys = (table.columns || [])
            .filter((col) => col.is_foreign_key && col.references)
            .map((col) => {
              const referencedTable = this.databaseTables.find((t) => t.name === col.references)
              const referencedPKs = referencedTable?.columns?.filter((c) => c.is_primary_key) || []
              const pkColumnName = referencedPKs.length === 1 ? referencedPKs[0].name : 'id'
              return `  FOREIGN KEY (\`${col.name}\`) REFERENCES \`${col.references}\`(\`${pkColumnName}\`)`
            })

          constraints = [...constraints, ...foreignKeys]

          let sql = `CREATE TABLE \`${table.name}\` (\n${columns}`
          if (constraints.length > 0) {
            sql += `,\n${constraints.join(',\n')}`
          }
          sql += '\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;'
          return sql
        })
        .join('\n\n')

      return sqlStatements
    },

    generateSQLServerSQL() {
      const sqlStatements = this.databaseTables
        .map((table) => {
          const primaryKeys = table.columns?.filter((col) => col.is_primary_key) || []
          const hasPK = primaryKeys.length > 0

          const columns = (table.columns || [])
            .map((col) => {
              let columnDef = `[${col.name}] ${this.mapDataType(col.type, 'sqlserver')}`

              if (col.length) columnDef += `(${col.length})`
              if (!col.nullable) columnDef += ' NOT NULL'
              if (col.unique && !col.is_primary_key) columnDef += ' UNIQUE'

              if (col.is_primary_key && col.type.includes('INT')&&!col.is_foreign_key) {
                columnDef += ' IDENTITY(1,1)'
              }

              if (col.default) {
                columnDef += this.formatDefaultValue(col.default, col.type, 'sqlserver')
              }

              return `  ${columnDef}`
            })
            .join(',\n')

          let constraints = []

          if (hasPK) {
            const pkColumnNames = primaryKeys
              .sort((a, b) => (a.primary_key_order || 0) - (b.primary_key_order || 0))
              .map((col) => `[${col.name}]`)
              .join(', ')
            constraints.push(`  CONSTRAINT PK_${table.name} PRIMARY KEY (${pkColumnNames})`)
          }

          const foreignKeys = (table.columns || [])
            .filter((col) => col.is_foreign_key && col.references)
            .map((col) => {
              const referencedTable = this.databaseTables.find((t) => t.name === col.references)
              const referencedPKs = referencedTable?.columns?.filter((c) => c.is_primary_key) || []
              const pkColumnName = referencedPKs.length === 1 ? referencedPKs[0].name : 'id'
              return `  CONSTRAINT FK_${table.name}_${col.name} FOREIGN KEY ([${col.name}]) REFERENCES [${col.references}]([${pkColumnName}])`
            })

          constraints = [...constraints, ...foreignKeys]

          let sql = `CREATE TABLE [${table.name}] (\n${columns}`
          if (constraints.length > 0) {
            sql += `,\n${constraints.join(',\n')}`
          }
          sql += '\n);'
          return sql
        })
        .join('\n\n')

      return sqlStatements
    },

    generatePostgreSQLSQL() {
      const sqlStatements = this.databaseTables
        .map((table) => {
          const primaryKeys = table.columns?.filter((col) => col.is_primary_key) || []
          const hasPK = primaryKeys.length > 0

          const columns = (table.columns || [])
            .map((col) => {
              let columnDef = `"${col.name}" ${this.mapDataType(col.type, 'postgresql')}`

              if (col.length) columnDef += `(${col.length})`
              if (!col.nullable) columnDef += ' NOT NULL'
              if (col.unique && !col.is_primary_key) columnDef += ' UNIQUE'

              if (col.is_primary_key && col.type.includes('SERIAL')) {
                columnDef = `"${col.name}" SERIAL`
              }

              if (col.default) {
                columnDef += this.formatDefaultValue(col.default, col.type, 'postgresql')
              }

              return `  ${columnDef}`
            })
            .join(',\n')

          let constraints = []

          if (hasPK) {
            const pkColumnNames = primaryKeys
              .sort((a, b) => (a.primary_key_order || 0) - (b.primary_key_order || 0))
              .map((col) => `"${col.name}"`)
              .join(', ')
            constraints.push(`  PRIMARY KEY (${pkColumnNames})`)
          }

          const foreignKeys = (table.columns || [])
            .filter((col) => col.is_foreign_key && col.references)
            .map((col) => {
              const referencedTable = this.databaseTables.find((t) => t.name === col.references)
              const referencedPKs = referencedTable?.columns?.filter((c) => c.is_primary_key) || []
              const pkColumnName = referencedPKs.length === 1 ? referencedPKs[0].name : 'id'
              return `  FOREIGN KEY ("${col.name}") REFERENCES "${col.references}"("${pkColumnName}")`
            })

          constraints = [...constraints, ...foreignKeys]

          let sql = `CREATE TABLE "${table.name}" (\n${columns}`
          if (constraints.length > 0) {
            sql += `,\n${constraints.join(',\n')}`
          }
          sql += '\n);'
          return sql
        })
        .join('\n\n')

      return sqlStatements
    },

    generateOracleSQL() {
      const sqlStatements = this.databaseTables
        .map((table) => {
          const primaryKeys = table.columns?.filter((col) => col.is_primary_key) || []
          const hasPK = primaryKeys.length > 0

          const columns = (table.columns || [])
            .map((col) => {
              let columnDef = `"${col.name}" ${this.mapDataType(col.type, 'oracle')}`

              if (col.length) columnDef += `(${col.length})`
              if (!col.nullable) columnDef += ' NOT NULL'
              if (col.unique && !col.is_primary_key) columnDef += ' UNIQUE'

              if (col.default) {
                columnDef += this.formatDefaultValue(col.default, col.type, 'oracle')
              }

              return `  ${columnDef}`
            })
            .join(',\n')

          let constraints = []

          if (hasPK) {
            const pkColumnNames = primaryKeys
              .sort((a, b) => (a.primary_key_order || 0) - (b.primary_key_order || 0))
              .map((col) => `"${col.name}"`)
              .join(', ')
            constraints.push(`  CONSTRAINT PK_${table.name} PRIMARY KEY (${pkColumnNames})`)
          }

          const foreignKeys = (table.columns || [])
            .filter((col) => col.is_foreign_key && col.references)
            .map((col) => {
              const referencedTable = this.databaseTables.find((t) => t.name === col.references)
              const referencedPKs = referencedTable?.columns?.filter((c) => c.is_primary_key) || []
              const pkColumnName = referencedPKs.length === 1 ? referencedPKs[0].name : 'id'
              return `  CONSTRAINT FK_${table.name}_${col.name} FOREIGN KEY ("${col.name}") REFERENCES "${col.references}"("${pkColumnName}")`
            })

          constraints = [...constraints, ...foreignKeys]

          let sql = `CREATE TABLE "${table.name}" (\n${columns}`
          if (constraints.length > 0) {
            sql += `,\n${constraints.join(',\n')}`
          }
          sql += '\n);'
          return sql
        })
        .join('\n\n')

      return sqlStatements
    },

    generateSQLiteSQL() {
      const sqlStatements = this.databaseTables
        .map((table) => {

          const columns = (table.columns || [])
            .map((col) => {
              let columnDef = `"${col.name}" ${this.mapDataType(col.type, 'sqlite')}`

              if (!col.nullable) columnDef += ' NOT NULL'
              if (col.unique && !col.is_primary_key) columnDef += ' UNIQUE'

              if (col.is_primary_key) {
                columnDef += ' PRIMARY KEY'
                if (col.type.includes('INT')) {
                  columnDef += ' AUTOINCREMENT'
                }
              }

              if (col.default) {
                columnDef += this.formatDefaultValue(col.default, col.type, 'sqlite')
              }

              return `  ${columnDef}`
            })
            .join(',\n')

          let sql = `CREATE TABLE "${table.name}" (\n${columns}`

          // SQLite doesn't support named foreign key constraints in column definitions
          const foreignKeys = (table.columns || [])
            .filter((col) => col.is_foreign_key && col.references && !col.is_primary_key)
            .map((col) => {
              const referencedTable = this.databaseTables.find((t) => t.name === col.references)
              const referencedPKs = referencedTable?.columns?.filter((c) => c.is_primary_key) || []
              const pkColumnName = referencedPKs.length === 1 ? referencedPKs[0].name : 'id'
              return `  FOREIGN KEY ("${col.name}") REFERENCES "${col.references}"("${pkColumnName}")`
            })

          if (foreignKeys.length > 0) {
            sql += `,\n${foreignKeys.join(',\n')}`
          }

          sql += '\n);'
          return sql
        })
        .join('\n\n')

      return sqlStatements
    },

    mapDataType(originalType, dialect) {
      const typeMap = {
        mysql: {
          VARCHAR: 'VARCHAR',
          INT: 'INT',
          BIGINT: 'BIGINT',
          TEXT: 'TEXT',
          DATETIME: 'DATETIME',
          TIMESTAMP: 'TIMESTAMP',
          BOOLEAN: 'BIT',
          DECIMAL: 'DECIMAL',
        },
        sqlserver: {
          VARCHAR: 'VARCHAR',
          INT: 'INT',
          BIGINT: 'BIGINT',
          TEXT: 'TEXT',
          DATETIME: 'DATETIME2',
          TIMESTAMP: 'DATETIME2',
          BOOLEAN: 'BIT',
          DECIMAL: 'DECIMAL',
        },
        postgresql: {
          VARCHAR: 'VARCHAR',
          INT: 'INTEGER',
          BIGINT: 'BIGINT',
          TEXT: 'TEXT',
          DATETIME: 'TIMESTAMP',
          TIMESTAMP: 'TIMESTAMP',
          BOOLEAN: 'BOOLEAN',
          DECIMAL: 'DECIMAL',
        },
        oracle: {
          VARCHAR: 'VARCHAR2',
          INT: 'NUMBER',
          BIGINT: 'NUMBER',
          TEXT: 'CLOB',
          DATETIME: 'DATE',
          TIMESTAMP: 'TIMESTAMP',
          BOOLEAN: 'NUMBER(1)',
          DECIMAL: 'NUMBER',
        },
        sqlite: {
          VARCHAR: 'TEXT',
          INT: 'INTEGER',
          BIGINT: 'INTEGER',
          TEXT: 'TEXT',
          DATETIME: 'TEXT',
          TIMESTAMP: 'TEXT',
          BOOLEAN: 'INTEGER',
          DECIMAL: 'REAL',
        },
      }

      return typeMap[dialect]?.[originalType?.toUpperCase()] || originalType
    },

    formatDefaultValue(defaultValue, columnType, dialect) {
      if (!defaultValue) return ''

      const upperType = columnType?.toUpperCase() || ''

      if (['VARCHAR', 'CHAR', 'TEXT', 'LONGTEXT'].some((t) => upperType.includes(t))) {
        if (defaultValue === 'CURRENT_TIMESTAMP') {
          if (dialect === 'mysql') return ' DEFAULT CURRENT_TIMESTAMP'
          if (dialect === 'postgresql') return ' DEFAULT NOW()'
          if (dialect === 'sqlserver') return ' DEFAULT GETDATE()'
          if (dialect === 'oracle') return ' DEFAULT SYSDATE'
          if (dialect === 'sqlite') return ' DEFAULT CURRENT_TIMESTAMP'
        }

        if (defaultValue.startsWith("'") && defaultValue.endsWith("'")) {
          return ` DEFAULT ${defaultValue}`
        }
        return ` DEFAULT '${defaultValue}'`
      }

      if (defaultValue === 'CURRENT_TIMESTAMP') {
        if (dialect === 'mysql') return ' DEFAULT CURRENT_TIMESTAMP'
        if (dialect === 'postgresql') return ' DEFAULT NOW()'
        if (dialect === 'sqlserver') return ' DEFAULT GETDATE()'
        if (dialect === 'oracle') return ' DEFAULT SYSDATE'
        if (dialect === 'sqlite') return ' DEFAULT CURRENT_TIMESTAMP'
      }

      return ` DEFAULT ${defaultValue}`
    },

    async copySQL() {
      try {
        await navigator.clipboard.writeText(this.generatedSQL)
        this.toast.success('Đã sao chép SQL!')
      } catch (err) {
        console.error('Failed to copy SQL:', err)
        this.toast.error('Sao chép SQL thất bại')
      }
    },

    downloadSQL() {
      const blob = new Blob([this.generatedSQL], { type: 'text/sql' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${this.database?.name || 'database'}-schema-${this.selectedSQLDialect}.sql`
      link.click()
      URL.revokeObjectURL(url)
    },

    async exportSQL() {
      try {
        const { data: sqlData } = await exportDatabaseSQL(this.database._id, this.selectedSQLDialect)
        const sql = sqlData.data?.sql || sqlData.sql || sqlData

        const blob = new Blob([sql], { type: 'text/sql' })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = `${this.database?.name || 'database'}-schema-${this.selectedSQLDialect}.sql`
        link.click()
        URL.revokeObjectURL(url)

        this.toast.success(`Đã xuất SQL (${this.getDialectName(this.selectedSQLDialect)})`)
      } catch (error) {
        console.error('Failed to export SQL:', error)
        this.toast.error('Xuất SQL thất bại')
      }
    },

    exportSchema() {
      const schemaData = {
        database: this.database,
        tables: this.databaseTables,
        relationships: this.relationships,
        generatedSQL: this.generatedSQL,
        sqlDialect: this.selectedSQLDialect,
        exportDate: new Date().toISOString(),
      }

      const dataStr = JSON.stringify(schemaData, null, 2)
      const dataBlob = new Blob([dataStr], { type: 'application/json' })
      const url = URL.createObjectURL(dataBlob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${this.database?.name || 'database'}-schema-${new Date().getTime()}.json`
      link.click()
      URL.revokeObjectURL(url)
    },

    // Composite Key methods
    async viewCompositeKeyDetails(table) {
      try {
        this.selectedCompositeKeyTable = table
        const { data: keyInfo } = await getCompositeKeyInfo(this.database._id, table.name)
        this.selectedCompositeKeyInfo = keyInfo.data || keyInfo
      } catch (error) {
        console.error('Failed to load composite key info:', error)
        this.toast.error('Không tải được chi tiết khoá phức hợp')
      }
    },

    async createCompositeKey({ tableName, columnNames }) {
      try {
        await createCompositeKey(this.database._id, tableName, columnNames)
        this.toast.success(`Đã tạo khoá phức hợp cho bảng ${tableName}`)
        await this.loadDatabaseData()
        this.showCompositeKeyModal = false
      } catch (error) {
        console.error('Failed to create composite key:', error)
        this.toast.error(error.response?.data?.message || 'Tạo khoá phức hợp thất bại')
      }
    },

    async convertToSingleKey(table) {
      if (!table.compositeKey?.columns?.length) return

      const firstPKColumn = table.compositeKey.columns[0]
      const suggestedColumn = table.columns.find((col) => col.name === 'id') || firstPKColumn

      if (
        await appConfirm(
          `Convert table "${table.name}" from composite key to single key using "${suggestedColumn.name}"?`
        )
      ) {
        try {
          await convertToSingleKey(this.database._id, table.name, suggestedColumn.name)
          this.toast.success(`Đã chuyển sang khoá đơn bằng ${suggestedColumn.name}`)
          await this.loadDatabaseData()
        } catch (error) {
          console.error('Failed to convert to single key:', error)
          this.toast.error(error.response?.data?.message || 'Chuyển sang khoá đơn thất bại')
        }
      }
    },

    /** Lưu cả danh sách quan hệ kèm mốc của bản đang mở: người khác đã lưu sau đó thì máy chủ trả 409, không đè. */
    async saveRelationships() {
      const response = await updateDatabase(this.database._id, {
        relationships: this.relationships,
        ...(this.database.updatedAt ? { base_updated_at: this.database.updatedAt } : {}),
      })
      this.syncDbMeta(response)
      return response
    },
    /** Sau mỗi lần chính mình lưu: nhận _id (bản nháp nếu vừa tách từ bản chốt) và mốc updatedAt mới. */
    syncDbMeta(response) {
      const saved = response?.data?.data
      if (!saved || typeof saved !== 'object' || !this.database) return
      if (saved._id && saved._id !== this.database._id) this.database._id = saved._id
      if (saved.updatedAt) this.database.updatedAt = saved.updatedAt
    },
    /** 409 (người khác vừa lưu / đã có phiên bản mới hơn): báo rõ và tải lại bản mới nhất. */
    async handleDbConflict(err) {
      if (err?.response?.status !== 409) return false
      this.toast.error(err.response.data?.message || 'Thiết kế CSDL vừa được người khác lưu. Hãy tải lại rồi sửa lại.')
      await this.loadDatabaseData()
      return true
    },

    // Relationship methods
    getTableRelationships(tableName) {
      return this.relationships.filter(
        (rel) => rel.from_table === tableName || rel.to_table === tableName
      )
    },

    async addRelationship(relationship) {
      try {
        this.relationships.push(relationship)

        if (this.database?._id) {
          const response = await this.saveRelationships()
          // ✅ Cập nhật selectedVersionId nếu có version mới được bump
          // Response format: { message, data, version, newVersionId }
          const newVersionId = response.data?.newVersionId
          if (newVersionId) {
            this.selectedVersionId = newVersionId
            saveSelectedVersion(this.project._id, this.selectedVersionId)
            // Reload database data để đồng bộ với version mới
            await this.loadDatabaseData()
          }
        }

        this.updateStats()
        this.generateSQL()
        this.toast.success('Đã thêm quan hệ')
      } catch (err) {
        console.error('Error adding relationship:', err)
        if (await this.handleDbConflict(err)) return
        this.toast.error('Thêm quan hệ thất bại')
      }
    },

    async removeRelationship(index) {
      try {
        this.relationships.splice(index, 1)

        if (this.database?._id) {
          const response = await this.saveRelationships()
          // ✅ Cập nhật selectedVersionId nếu có version mới được bump
          // Response format: { message, data, version, newVersionId }
          const newVersionId = response.data?.newVersionId
          if (newVersionId) {
            this.selectedVersionId = newVersionId
            saveSelectedVersion(this.project._id, this.selectedVersionId)
            // Reload database data để đồng bộ với version mới
            await this.loadDatabaseData()
          }
        }

        this.updateStats()
        this.generateSQL()
        this.toast.success('Đã xoá quan hệ')
      } catch (err) {
        console.error('Error removing relationship:', err)
        if (await this.handleDbConflict(err)) return
        this.toast.error('Xoá quan hệ thất bại')
      }
    },

    // Table actions
    // Bảng lệnh Ctrl+K mở thẳng một bảng: `?table=<tên>` → mở chi tiết bảng rồi bỏ query (tải lại không mở lại).
    openTableFromQuery() {
      const name = this.$route.query.table
      if (!name) return
      const t = this.databaseTables.find((x) => String(x.name).toLowerCase() === String(name).toLowerCase())
      if (t) this.viewTableDetails(t)
      else this.toast.info(`Không có bảng "${name}" trong phiên bản này`)
      this.$router.replace({ query: Object.fromEntries(Object.entries(this.$route.query).filter(([k]) => k !== 'table')) })
    },
    viewTableDetails(table) {
      this.selectedTable = table
    },

    async editTable(table) {
      this.editingTable = { ...table }
      this.loadingAvailableTables = true

      try {
        const response = await getAvailableTablesForReferences(this.database._id, table.name)
        let availableTablesData = response.data

        if (
          availableTablesData &&
          availableTablesData.data &&
          Array.isArray(availableTablesData.data)
        ) {
          availableTablesData = availableTablesData.data
        }

        this.availableTables = Array.isArray(availableTablesData) ? availableTablesData : []
      } catch (error) {
        console.error('Failed to load available tables:', error)
        this.availableTables = []
        this.toast.error('Không tải được danh sách bảng')
      } finally {
        this.loadingAvailableTables = false
      }
    },

    async deleteTable(deleteData) {
      const tableName =
        typeof deleteData === 'string' ? deleteData : deleteData.tableName || deleteData.name

      if (!tableName) {
        console.error('Invalid delete data:', deleteData)
        return
      }

      if (!await appConfirm(`Xóa bảng "${tableName}"?`)) return

      try {
        this.syncDbMeta(await deleteTableFromDatabase(this.database._id, tableName))

        this.databaseTables = this.databaseTables.filter((table) => table.name !== tableName)
        this.relationships = this.relationships.filter(
          (rel) => rel.from_table !== tableName && rel.to_table !== tableName
        )

        this.updateStats()
        this.generateSQL()
        this.toast.success(`Đã xóa bảng "${tableName}"`)
      } catch (err) {
        console.error('❌ Delete error:', err)
        if (await this.handleDbConflict(err)) return
        this.toast.error('Xóa thất bại: ' + (err.response?.data?.message || err.message))
      }
    },

    async saveTable(tableData) {
      if (
        !tableData ||
        typeof tableData !== 'object' ||
        Array.isArray(tableData) ||
        'positions' in tableData
      ) {
        return
      }

      const keys = Object.keys(tableData)
      const isPositionOnly =
        keys.length > 0 &&
        keys.every((k) => ['_id', 'name', 'position'].includes(k)) &&
        !tableData.columns

      if (isPositionOnly) {
        return
      }

      const allowedEditKeys = ['_id', 'name', 'description', 'columns']
      if (!keys.some((k) => allowedEditKeys.includes(k))) {
        return
      }


      try {
        if (!this.database?._id) {
          this.toast.error('Chưa chọn cơ sở dữ liệu')
          return
        }

        let updatedTables = [...this.databaseTables]

        if (this.editingTable) {
          const originalTableName = this.editingTable.name

          // base_rev: khoá lạc quan theo bảng (người khác vừa sửa cùng bảng → 409, tải lại)
          const resp = await updateTableInDatabase(this.database._id, originalTableName, {
            ...tableData,
            base_rev: this.editingTable.rev ?? 0,
          })
          this.syncDbMeta(resp)
          const savedTable = resp?.data?.data?.tables?.find((t) => t.name === tableData.name)

          const index = updatedTables.findIndex((t) => t.name === originalTableName)
          if (index !== -1) {
            const updatedTable = {
              ...tableData,
              rev: savedTable?.rev ?? (this.editingTable.rev ?? 0) + 1,
              position: updatedTables[index].position,
            }
            updatedTables[index] = updatedTable

            const pkChanges = this.detectPKTypeChanges(this.editingTable, tableData)
            if (Object.keys(pkChanges).length > 0) {
              updatedTables = this.syncForeignKeyTypes(updatedTables, pkChanges)
            }
          }

          this.toast.success('Đã cập nhật bảng!')
        } else {

          const newTable = {
            ...tableData,
            position: { x: Math.random() * 500, y: Math.random() * 400 },
          }
          const resp = await addTableToDatabase(this.database._id, newTable)
          this.syncDbMeta(resp)
          // phản hồi là cả CSDL (không phải bảng mới): lấy đúng bảng vừa thêm
          const savedDb = resp.data?.data
          const createdTable = savedDb?.tables?.find((t) => t.name === newTable.name) || newTable
          updatedTables.push(createdTable)

          this.toast.success('Đã tạo bảng!')
        }

        this.databaseTables = updatedTables
        this.updateStats()
        this.generateSQL()

        this.$nextTick(() => {
        })

        this.closeModal()
      } catch (err) {
        console.error('Error saving table:', err)
        if (await this.handleDbConflict(err)) return
        this.toast.error(err.response?.data?.message || 'Lưu bảng thất bại')
      }
    },

    detectPKTypeChanges(oldTable, newTable) {
      const changes = {}

      const oldPK = oldTable.columns?.find((col) => col.is_primary_key)
      const newPK = newTable.columns?.find((col) => col.is_primary_key)

      if (oldPK && newPK && oldPK.type !== newPK.type) {
        changes[newTable.name] = newPK.type
      }

      return changes
    },

    syncForeignKeyTypes(tables, pkChanges) {
      return tables.map((table) => {
        const updatedTable = { ...table }

        if (updatedTable.columns) {
          updatedTable.columns = updatedTable.columns.map((column) => {
            if (column.is_foreign_key && column.references && pkChanges[column.references]) {
              const newType = pkChanges[column.references]

              return {
                ...column,
                type: newType,
                length: this.shouldResetLength(newType) ? null : column.length,
              }
            }
            return column
          })
        }

        return updatedTable
      })
    },

    shouldResetLength(type) {
      const typesWithoutLength = [
        'TEXT',
        'LONGTEXT',
        'BLOB',
        'LONGBLOB',
        'BOOLEAN',
        'DATE',
        'DATETIME',
        'TIMESTAMP',
        'TIME',
      ]
      return typesWithoutLength.includes(type?.toUpperCase())
    },

    // Dialect filter methods
    toggleDialectFilter() {
      this.showDialectFilter = !this.showDialectFilter
    },
    setDialect(value) {
      this.selectedSQLDialect = value
      this.showDialectFilter = false
    },
    getDialectName(dialect) {
      const names = {
        mysql: 'MySQL',
        sqlserver: 'SQL Server',
        postgresql: 'PostgreSQL',
        oracle: 'Oracle',
        sqlite: 'SQLite',
      }
      return names[dialect] || dialect
    },
    handleClickOutsideDialectFilter(event) {
      if (!event.target.closest('.filter-icon-wrapper')) {
        this.showDialectFilter = false
      }
    },
    closeModal() {
      this.showCreateTableModal = false
      this.editingTable = null
      this.availableTables = []
    },

    // Position handling
    async handleSavePositions({ databaseId, positionUpdates }, callback) {
      try {
        const currentTableNames = new Set(this.databaseTables.map((t) => t.name))
        const validPositionUpdates = positionUpdates.filter((update) => {
          if (currentTableNames.has(update.tableName)) {
            return true
          }
          console.warn(
            `[Data Sync Warning] Attempted to save position for a non-existent table: "${update.tableName}". This update will be skipped.`
          )
          return false
        })

        if (validPositionUpdates.length === 0) {
          if (callback) callback(true)
          return
        }

        await updateMultipleTablePositions(databaseId, validPositionUpdates)

        if (callback) callback(true)
      } catch (error) {
        console.error('❌ Failed to save positions:', error)
        if (callback) callback(false)
        const errorMessage = error.response?.data?.message || error.message
        this.toast.error(`Lưu vị trí thất bại: ${errorMessage}`)
      }
    },

    handleTablesUpdated(updatedTables) {
      this.databaseTables = updatedTables
      this.updateStats()
      this.generateSQL()
    },

    // Socket methods for version events
    initVersionSocketListeners(projectId) {
      if (!socket) return

      // Join project room if not already joined
      if (socket.connected) {
        socket.emit('join_project', projectId)
      }

      // Listen for version events
      socket.on('version_event', this.handleVersionEvent)
    },

    cleanupVersionSocketListeners() {
      if (socket) {
        socket.off('version_event', this.handleVersionEvent)
      }
    },

    handleVersionEvent(event) {

      // Bỏ qua events từ chính mình
      const currentUserId = localStorage.getItem('userId')
      if (event.userId === currentUserId) return

      switch (event.type) {
        case 'VERSION_SWITCHED':
          this.handleRemoteVersionSwitched(event)
          break
        case 'VERSION_CREATED':
          this.handleRemoteVersionCreated(event)
          break
        default:
      }
    },

    async handleRemoteVersionSwitched(event) {
      
      if (event.projectId !== this.project._id) return

      const { toVersionId } = event

      // Cập nhật selectedVersionId
      this.selectedVersionId = toVersionId
      saveSelectedVersion(this.project._id, toVersionId)

      // Refresh data với version mới
      await this.loadDatabaseData()

      // Thông báo cho user
      const version = this.versions.find((v) => v._id === toVersionId)
      if (version) {
        this.toast.info(`Đã chuyển sang phiên bản: ${version.version_number || toVersionId}`)
      }
    },

    async handleRemoteVersionCreated(event) {
      
      if (event.projectId !== this.project._id) return

      // Refresh project data để lấy version mới
      await this.fetchProjectData(this.project._id)

      // Nếu có version trong event, thêm vào danh sách
      if (event.version) {
        const exists = this.versions.find((v) => v._id === event.version._id)
        if (!exists && (event.version.version_temporary === false || event.version.version_temporary === undefined)) {
          this.versions.push(event.version)
        }
      }

      // Tự động switch sang version mới nếu được approve
      if (event.version && (event.version.version_temporary === false || event.version.version_temporary === undefined)) {
        this.selectedVersionId = event.version._id
        saveSelectedVersion(this.project._id, event.version._id)
        await this.loadDatabaseData()
        this.toast.info(`Đã tạo phiên bản mới: ${event.version.version_number || event.version._id}`)
      }
    },
  },
}
</script>

<style scoped>
.db-title { margin: 0; font-size: 18px; font-weight: 600; color: var(--text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 360px; }
.database-management-view {
  padding: 24px;
  background: var(--bg);
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.database-content {
  flex: 1;
  max-width: 1400px;
  margin: 0 auto;
  width: 100%;
}

.content-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 24px;
  padding: 24px;
  background: var(--surface);
  border-radius: var(--radius);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
  border: 1px solid rgba(0, 0, 0, 0.06);
  transition: all 0.3s ease;
}

.content-header:hover {
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.08);
}

.header-left h2 {
  font-size: 2rem;
  font-weight: 700;
  color: var(--ink);
  margin-bottom: 8px;
}

.header-left .description {
  color: var(--muted);
  font-size: 1rem;
  margin: 0 0 16px 0;
}

.database-meta {
  display: flex;
  gap: 24px;
  flex-wrap: wrap;
}

.meta-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 16px;
  background: var(--bg);
  border-radius: var(--radius-field);
  font-size: 0.875rem;
  font-weight: 500;
  color: var(--text);
  border: 1px solid rgba(0, 0, 0, 0.05);
  transition: all 0.2s ease;
}

.meta-item:hover {
  background: var(--sunken);
  transform: translateY(-1px);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.06);
}

.meta-item .material-symbols-outlined {
  font-size: 18px;
  color: var(--ink);
}

.header-actions {
  display: flex;
  gap: 12px;
  align-items: center;
}

.btn-primary {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 24px;
  background: var(--ink);
  color: var(--ink-text);
  border: none;
  border-radius: 999px;
  font-weight: 600;
  font-size: 0.875rem;
  cursor: pointer;
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  box-shadow: 0 2px 8px rgba(10, 10, 10, 0.2);
  position: relative;
  overflow: hidden;
}

.btn-primary::before {
  content: '';
  position: absolute;
  top: 0;
  left: -100%;
  width: 100%;
  height: 100%;
  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.2), transparent);
  transition: left 0.5s;
}

.btn-primary:hover:not(:disabled)::before {
  left: 100%;
}

.btn-primary:hover:not(:disabled) {
  background: var(--ink);
  transform: translateY(-2px);
  box-shadow: var(--shadow);
}

.btn-primary:active:not(:disabled) {
  transform: translateY(0);
  box-shadow: 0 2px 8px rgba(10, 10, 10, 0.2);
}

.btn-primary:disabled {
  opacity: 0.6;
  cursor: not-allowed;
  transform: none;
}

.btn-secondary {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 20px;
  background: var(--surface);
  color: var(--text);
  border: 1.5px solid var(--border);
  border-radius: 999px;
  font-weight: 500;
  font-size: 0.875rem;
  cursor: pointer;
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
}

.btn-secondary:hover {
  background: var(--bg);
  border-color: var(--border-strong);
  transform: translateY(-1px);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08);
}

.btn-secondary:active {
  transform: translateY(0);
}

/* SQL Dialect Selector */
.sql-dialect-selector {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-right: 16px;
}

.sql-dialect-selector label {
  font-size: 0.9rem;
  color: var(--text);
  font-weight: 500;
}
.database-main-content {
  margin-top: 0;
  animation: fadeIn 0.5s ease;
}

@keyframes fadeIn {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
.dialect-select {
  padding: 8px 12px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text);
  font-size: 0.9rem;
  cursor: pointer;
}

.dialect-select:focus {
  outline: none;
  border-color: var(--ink);
  box-shadow: 0 0 0 3px rgba(10, 10, 10, 0.1);
}

/* Filter Icon Buttons */
.filter-icon-wrapper {
  position: relative;
  display: inline-block;
}

.filter-icon-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 8px;
  border: 1.5px solid var(--border);
  border-radius: 999px;
  background: var(--surface);
  color: var(--muted);
  cursor: pointer;
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  width: 44px;
  height: 44px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
}

.filter-icon-btn:hover {
  background: var(--bg);
  border-color: var(--ink);
  color: var(--ink);
  transform: translateY(-2px);
  box-shadow: 0 4px 12px rgba(10, 10, 10, 0.15);
}

.filter-icon-btn .material-symbols-outlined {
  font-size: 20px;
}

.filter-dropdown-menu {
  position: absolute;
  top: calc(100% + 12px);
  right: 0;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-field);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12);
  min-width: 200px;
  z-index: 100;
  overflow: hidden;
  animation: slideDown 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

@keyframes slideDown {
  from {
    opacity: 0;
    transform: translateY(-10px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.filter-option {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 12px 20px;
  border: none;
  background: var(--surface);
  color: var(--text);
  font-size: 0.875rem;
  font-weight: 500;
  text-align: left;
  cursor: pointer;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  position: relative;
}

.filter-option::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 3px;
  background: var(--ink);
  transform: scaleY(0);
  transition: transform 0.2s ease;
}

.filter-option:hover {
  background: var(--bg);
  padding-left: 24px;
}

.filter-option:hover::before {
  transform: scaleY(1);
}

.filter-option.active {
  background: var(--sunken);
  color: var(--ink);
  font-weight: 600;
  padding-left: 24px;
}

.filter-option.active::before {
  transform: scaleY(1);
}

.filter-option .material-symbols-outlined {
  font-size: 18px;
  color: var(--muted);
}

.filter-option.active .material-symbols-outlined {
  color: var(--ink);
}

/* SQL Preview Header */
.sql-header {
  padding: 16px 24px;
  background: var(--ink);
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.dialect-badge {
  background: var(--ink);
  color: var(--ink-text);
  padding: 6px 16px;
  border-radius: var(--radius);
  font-size: 0.75rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 1px;
  box-shadow: 0 2px 8px rgba(10, 10, 10, 0.3);
  animation: pulse 2s ease-in-out infinite;
}

@keyframes pulse {
  0%, 100% {
    opacity: 1;
  }
  50% {
    opacity: 0.8;
  }
}

/* Quick Actions Panel */
.quick-actions-panel {
  background: var(--surface);
  border-radius: var(--radius-field);
  margin-bottom: 24px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
  overflow: hidden;
}

.panel-header {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px 20px;
  background: var(--bg);
  border-bottom: 1px solid var(--border);
}

.panel-header h3 {
  margin: 0;
  color: var(--text);
  font-size: 1.1rem;
  font-weight: 600;
}

.panel-header .material-symbols-outlined {
  color: var(--danger);
}

.badge {
  background: var(--danger);
  color: white;
  padding: 4px 8px;
  border-radius: var(--radius-field);
  font-size: 0.8rem;
  font-weight: 600;
}

.composite-tables-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 16px;
  padding: 20px;
}

.composite-table-card {
  background: var(--bg);
  border: 1px solid #fed7aa;
  border-radius: var(--radius-sm);
  padding: 16px;
  cursor: pointer;
  transition: all 0.2s ease;
  position: relative;
}

.composite-table-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
  border-color: var(--warning-soft);
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}

.table-name {
  font-weight: 600;
  color: var(--danger);
  font-size: 1rem;
}

.key-size {
  background: var(--danger);
  color: white;
  padding: 2px 8px;
  border-radius: var(--radius-field);
  font-size: 0.8rem;
  font-weight: 600;
}

.key-columns-preview {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 12px;
}

.key-column-preview {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  background: rgba(255, 255, 255, 0.7);
  border-radius: var(--radius-sm);
}

.column-order {
  background: var(--danger);
  color: white;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.7rem;
  font-weight: 600;
}

.column-name {
  font-weight: 500;
  font-size: 0.9rem;
  color: var(--text);
}

.column-type {
  font-size: 0.7rem;
  color: var(--muted);
  background: var(--sunken);
  padding: 1px 4px;
  border-radius: var(--radius-sm);
}

.more-columns {
  font-size: 0.8rem;
  color: var(--muted);
  text-align: center;
  padding: 4px;
}

.card-actions {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
}

.btn-icon {
  background: none;
  border: none;
  padding: 6px;
  border-radius: var(--radius-sm);
  cursor: pointer;
  color: var(--muted);
  transition: all 0.2s ease;
}

.btn-icon:hover {
  background: var(--sunken);
  color: var(--text);
}

/* Loading, Error, Empty States */
.loading-state,
.error-state,
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 100px 40px;
  text-align: center;
  background: var(--surface);
  border-radius: var(--radius);
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.08);
  border: 1px solid rgba(0, 0, 0, 0.06);
  animation: fadeInUp 0.5s ease;
}

@keyframes fadeInUp {
  from {
    opacity: 0;
    transform: translateY(20px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.loading-state .spinner {
  width: 48px;
  height: 48px;
  border: 4px solid var(--border);
  border-top: 4px solid var(--ink);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
  margin-bottom: 24px;
  box-shadow: 0 4px 12px rgba(10, 10, 10, 0.2);
}

@keyframes spin {
  0% {
    transform: rotate(0deg);
  }
  100% {
    transform: rotate(360deg);
  }
}

.error-state .material-symbols-outlined,
.empty-state .material-symbols-outlined {
  font-size: 64px;
  margin-bottom: 24px;
  animation: float 3s ease-in-out infinite;
}

@keyframes float {
  0%, 100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-10px);
  }
}

.error-state .material-symbols-outlined {
  color: var(--danger);
  filter: drop-shadow(0 4px 8px rgba(239, 68, 68, 0.3));
}

.empty-state .material-symbols-outlined {
  color: var(--muted);
  filter: drop-shadow(0 4px 8px rgba(100, 116, 139, 0.2));
}

.error-state h3,
.empty-state h3 {
  font-size: 1.75rem;
  font-weight: 700;
  margin-bottom: 12px;
  color: var(--ink);
  letter-spacing: -0.02em;
}

.error-state p,
.empty-state p {
  color: var(--muted);
  margin-bottom: 32px;
  font-size: 1rem;
  line-height: 1.6;
  max-width: 500px;
}

/* Schema Section */
.schema-section {
  background: var(--surface);
  border-radius: var(--radius);
  margin-bottom: 24px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.06);
  border: 1px solid rgba(0, 0, 0, 0.08);
  overflow: hidden;
  transition: all 0.3s ease;
}

.schema-section:hover {
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.1);
}

.section-header {
  padding: 20px 24px;
  border-bottom: 1px solid var(--border);
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: var(--bg);
}

.section-header h3 {
  font-size: 1.25rem;
  font-weight: 700;
  color: var(--ink);
  margin: 0;
  letter-spacing: -0.02em;
}

.view-options {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}

.btn-secondary.active {
  background: var(--ink);
  color: var(--ink-text);
  border-color: var(--ink);
  box-shadow: 0 2px 8px rgba(10, 10, 10, 0.2);
}

/* SQL Preview */
.sql-preview-section {
  background: var(--surface);
  border-radius: var(--radius);
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.06);
  border: 1px solid rgba(0, 0, 0, 0.08);
  overflow: hidden;
  transition: all 0.3s ease;
}

.sql-preview-section:hover {
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.1);
}

.sql-preview {
  padding: 0;
  background: var(--ink);
  border-radius: 0 0 var(--radius) var(--radius);
  max-height: 500px;
  overflow-y: auto;
  position: relative;
}

.sql-preview::-webkit-scrollbar {
  width: 8px;
}

.sql-preview::-webkit-scrollbar-track {
  background: var(--ink);
}

.sql-preview::-webkit-scrollbar-thumb {
  background: var(--ink);
  border-radius: var(--radius-sm);
}

.sql-preview::-webkit-scrollbar-thumb:hover {
  background: var(--muted);
}

.sql-preview pre {
  margin: 0;
  color: var(--muted);
  font-family: 'Fira Code', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.875rem;
  line-height: 1.8;
  padding: 24px;
  tab-size: 2;
}

.sql-preview code {
  color: var(--muted);
  font-family: inherit;
}

.sql-actions {
  display: flex;
  gap: 12px;
  align-items: center;
  flex-wrap: wrap;
}

/* Responsive improvements */
@media (max-width: 768px) {
  .database-management-view {
    padding: 16px;
  }

  .content-header {
    flex-direction: column;
    gap: 16px;
    padding: 20px;
  }

  .header-actions {
    width: 100%;
    flex-wrap: wrap;
  }

  .database-meta {
    width: 100%;
    justify-content: flex-start;
  }

  .section-header {
    flex-direction: column;
    gap: 16px;
    align-items: flex-start;
  }

  .view-options,
  .sql-actions {
    width: 100%;
    justify-content: flex-start;
  }

  .sql-preview {
    max-height: 300px;
  }
}

</style>