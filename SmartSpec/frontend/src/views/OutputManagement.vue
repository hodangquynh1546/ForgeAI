<template>
  <div class="log-management-view">

    <!-- Log Management Content -->
    <div class="log-content">
      <!-- Main Content -->
      <div class="main-content">
        <!-- Log Cards Grid -->
        

        <!-- Enhanced Activity Logs Section -->
        <div class="activity-logs-section">
          <div class="section-header">
            <h3>Nhật ký hoạt động</h3>
            <div class="controls-header">
              <!-- Compact Filter Controls -->
              <div class="compact-filter-controls">
                <div class="filter-select-group">
                  <div class="filter-icon-wrapper">
                    <button 
                      class="filter-icon-btn-compact" 
                      @click.stop="toggleTypeFilter"
                      :title="getTypeFilterLabel()"
                    >
                      <span class="material-symbols-outlined">category</span>
                    </button>
                    <div 
                      v-if="showTypeFilter" 
                      class="filter-dropdown-menu"
                      @click.stop
                    >
                      <button 
                        class="filter-option" 
                        :class="{ active: filters.type === 'all' }"
                        @click="setTypeFilter('all')"
                      >
                        <span class="material-symbols-outlined">filter_alt_off</span>
                        Tất cả loại
                      </button>
                      <button 
                        class="filter-option" 
                        :class="{ active: filters.type === 'testcase' }"
                        @click="setTypeFilter('testcase')"
                      >
                        <span class="material-symbols-outlined">play_arrow</span>
                        Test case
                      </button>
                      <button 
                        class="filter-option" 
                        :class="{ active: filters.type === 'database' }"
                        @click="setTypeFilter('database')"
                      >
                        <span class="material-symbols-outlined">storage</span>
                        Cơ sở dữ liệu
                      </button>
                      <button 
                        class="filter-option" 
                        :class="{ active: filters.type === 'uml' }"
                        @click="setTypeFilter('uml')"
                      >
                        <span class="material-symbols-outlined">schema</span>
                        Sơ đồ UML
                      </button>
                      <button 
                        class="filter-option" 
                        :class="{ active: filters.type === 'version' }"
                        @click="setTypeFilter('version')"
                      >
                        <span class="material-symbols-outlined">history</span>
                        Phiên bản
                      </button>
                      <button 
                        class="filter-option" 
                        :class="{ active: filters.type === 'project' }"
                        @click="setTypeFilter('project')"
                      >
                        <span class="material-symbols-outlined">folder</span>
                        Dự án
                      </button>
                      <button 
                        class="filter-option" 
                        :class="{ active: filters.type === 'work' }"
                        @click="setTypeFilter('work')"
                      >
                        <span class="material-symbols-outlined">view_kanban</span>
                        Công việc
                      </button>
                    </div>
                  </div>
                  <div class="filter-icon-wrapper">
                    <button 
                      class="filter-icon-btn-compact" 
                      @click.stop="toggleActionFilter"
                      :title="getActionFilterLabel()"
                    >
                      <span class="material-symbols-outlined">tune</span>
                    </button>
                    <div 
                      v-if="showActionFilter" 
                      class="filter-dropdown-menu"
                      @click.stop
                    >
                      <button 
                        class="filter-option" 
                        :class="{ active: filters.action === 'all' }"
                        @click="setActionFilter('all')"
                      >
                        <span class="material-symbols-outlined">filter_alt_off</span>
                        Tất cả hành động
                      </button>
                      <button 
                        class="filter-option" 
                        :class="{ active: filters.action === 'create' }"
                        @click="setActionFilter('create')"
                      >
                        <span class="material-symbols-outlined">add</span>
                        Tạo
                      </button>
                      <button 
                        class="filter-option" 
                        :class="{ active: filters.action === 'update' }"
                        @click="setActionFilter('update')"
                      >
                        <span class="material-symbols-outlined">edit</span>
                        Cập nhật
                      </button>
                      <button 
                        class="filter-option" 
                        :class="{ active: filters.action === 'delete' }"
                        @click="setActionFilter('delete')"
                      >
                        <span class="material-symbols-outlined">delete</span>
                        Xoá
                      </button>
                      <button 
                        class="filter-option" 
                        :class="{ active: filters.action === 'execute' }"
                        @click="setActionFilter('execute')"
                      >
                        <span class="material-symbols-outlined">play_arrow</span>
                        Chạy
                      </button>
                      <button 
                        class="filter-option" 
                        :class="{ active: filters.action === 'export' }"
                        @click="setActionFilter('export')"
                      >
                        <span class="material-symbols-outlined">download</span>
                        Xuất
                      </button>
                    </div>
                  </div>
                  <div class="filter-icon-wrapper">
                    <button 
                      class="filter-icon-btn-compact" 
                      @click.stop="toggleUserFilter"
                      :title="getUserFilterLabel()"
                    >
                      <span class="material-symbols-outlined">person</span>
                    </button>
                    <div 
                      v-if="showUserFilter" 
                      class="filter-dropdown-menu"
                      @click.stop
                    >
                      <button 
                        class="filter-option" 
                        :class="{ active: filters.user === 'all' }"
                        @click="setUserFilter('all')"
                      >
                        <span class="material-symbols-outlined">filter_alt_off</span>
                        Tất cả người dùng
                      </button>
                      <button 
                        v-for="user in uniqueUsers" 
                        :key="user"
                        class="filter-option" 
                        :class="{ active: filters.user === user }"
                        @click="setUserFilter(user)"
                      >
                        <span class="material-symbols-outlined">account_circle</span>
                        {{ user }}
                      </button>
                    </div>
                  </div>
                  <button
                    @click="clearFilters"
                    class="clear-filters-button"
                    v-if="hasActiveFilters"
                  >
                    <span class="material-symbols-outlined">clear_all</span>
                  </button>
                </div>

                <!-- Combined Search and Refresh -->
                <div class="search-refresh-group">
                  <div class="search-input compact">
                    <span class="material-symbols-outlined">search</span>
                    <input
                      v-model="searchQuery"
                      @input="debouncedSearch"
                      placeholder="Tìm nhật ký..."
                      type="text"
                    />
                  </div>

                  <button
                    @click="refreshActivities"
                    class="refresh-button compact"
                    :disabled="refreshing"
                  >
                    <span class="material-symbols-outlined" :class="{ spinning: refreshing }"
                      >refresh</span
                    >
                  </button>
                </div>
              </div>
            </div>
          </div>

          <p v-if="workAuditNote" class="work-audit-note">{{ workAuditNote }}</p>
          <!-- Logs Container with Loading State -->
          <div class="logs-container-wrapper">
            <!-- Loading State for Logs Only -->
            <div v-if="logsLoading" class="logs-loading-container">
              <div class="loading-spinner small"></div>
              <p>Đang tải nhật ký hoạt động...</p>
            </div>

            <!-- Error State for Logs Only -->
            <div v-else-if="logsError" class="logs-error-container">
              <span class="material-symbols-outlined">error</span>
              <p>{{ logsError }}</p>
              <button @click="loadRecentActivities" class="retry-button">Thử lại</button>
            </div>

            <!-- Logs Content -->
            <div v-else class="logs-container">
              <!-- Empty State -->
              <div v-if="filteredActivities.length === 0" class="empty-logs">
                <div class="empty-icon">
                  <span class="material-symbols-outlined">inbox</span>
                </div>
                <h3>Không có log nào</h3>
                <p v-if="hasActiveFilters">
                  Không tìm thấy log phù hợp với bộ lọc hiện tại
                </p>
                <p v-else>
                  Chưa có hoạt động nào được ghi lại
                </p>
                <div class="empty-actions">
                  <button @click="clearFilters" class="retry-button" v-if="hasActiveFilters">
                    <span class="material-symbols-outlined">clear_all</span>
                    Xóa bộ lọc
                  </button>
                  <button @click="refreshActivities" class="retry-button" v-else>
                    <span class="material-symbols-outlined">refresh</span>
                    Làm mới
                  </button>
                </div>
              </div>

              <!-- Logs List -->
              <div v-else class="logs-list">
                <template v-for="row in paginatedActivities" :key="row.key">
                  <div
                    v-if="row.items.length > 1"
                    class="log-line log-group"
                    role="button"
                    tabindex="0"
                    :aria-expanded="!!openGroups[row.key]"
                    :title="openGroups[row.key] ? 'Thu gọn' : 'Xem từng mục'"
                    @click="toggleGroup(row.key)"
                    @keydown.enter.prevent="toggleGroup(row.key)"
                  >
                    <span class="log-line-time" :title="formatFullTime(row.items[0].created_at)">{{ formatTime(row.items[0].created_at) }}</span>
                    <span class="log-line-text">
                      <span class="material-symbols-outlined log-group-caret" :class="{ open: openGroups[row.key] }">chevron_right</span>
                      <span v-html="highlightKeywords(row.summary)"></span>
                    </span>
                    <span class="log-line-tag log-group-count">{{ row.items.length }} mục</span>
                    <span v-if="row.items[0].version_number" class="log-line-tag" :title="`Phiên bản ${row.items[0].version_number}`">v{{ row.items[0].version_number }}</span>
                  </div>
                  <template v-if="row.items.length === 1 || openGroups[row.key]">
                    <div
                      v-for="activity in row.items"
                      :key="activity._id"
                      class="log-line"
                      :class="{ highlighted: isHighlighted(activity), 'log-child': row.items.length > 1 }"
                    >
                      <span class="log-line-time" :title="formatFullTime(activity.created_at)">{{ formatTime(activity.created_at) }}</span>
                      <span class="log-line-text" v-html="highlightKeywords(formatActivityText(activity))"></span>
                      <span v-if="activity.performed_by_ai" class="log-line-tag" title="Thực hiện bởi AI">AI</span>
                      <span v-if="activity.version_number" class="log-line-tag" :title="`Phiên bản ${activity.version_number}`">v{{ activity.version_number }}</span>
                    </div>
                  </template>
                </template>
              </div>
            </div>

            <!-- Pagination -->
            <div v-if="filteredActivities.length > 0 && !logsLoading" class="pagination-controls">
              <div class="pagination-info">
                Hiển thị {{ pagination.startIndex + 1 }}-{{ pagination.endIndex }} /
                {{ activityRows.length }} dòng<template v-if="activityRows.length !== filteredActivities.length"> ({{ filteredActivities.length }} mục)</template>
              </div>

              <div class="pagination-buttons">
                <button
                  @click="prevPage"
                  :disabled="pagination.currentPage === 1"
                  class="pagination-btn"
                >
                  <span class="material-symbols-outlined">chevron_left</span>
                </button>

                <div class="page-numbers">
                  <button
                    v-for="page in visiblePages"
                    :key="page"
                    @click="goToPage(page)"
                    :class="{ active: page === pagination.currentPage }"
                    class="page-btn"
                  >
                    {{ page }}
                  </button>
                </div>

                <button
                  @click="nextPage"
                  :disabled="pagination.currentPage === pagination.totalPages"
                  class="pagination-btn"
                >
                  <span class="material-symbols-outlined">chevron_right</span>
                </button>
              </div>

              <div class="page-size-selector">
                <label>Hiển thị:</label>
                <select v-model="pagination.pageSize" @change="updatePagination">
                  <option value="10">10</option>
                  <option value="20">20</option>
                  <option value="50">50</option>
                  <option value="100">100</option>
                </select>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { getProjectDetail } from '@/api/project'
import { escapeHtml, escapeRegExp, sanitizeHtml } from '@/utils/sanitize'
import { actionLabel, humanizeCodes, targetLabel } from '@/utils/logLabels'
import { getTestStatistics } from '@/api/testcase'
import { getDatabasesByVersion } from '@/api/project'
import { getProjectLogs } from '@/api/output'
import { loadWorkAudit } from '@/work/auditFeed'
import { useToast } from 'vue-toastification'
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
  name: 'OutputManagement',
  components: {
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
      openGroups: {},
      workAuditNote: null,
      project: {},
      versions: [],
      selectedVersionId: null,

      // Stats data
      testCaseStats: {
        total: 0,
        passed: 0,
        failed: 0,
        coverage: 0,
      },
      databaseStats: {
        tables: 0,
        relationships: 0,
        columns: 0,
      },
      umlStats: {
        usecase: 0,
        activity: 0,
        sequence: 0,
      },

      // Activity logs
      recentActivities: [],
      logsLoading: false,
      logsError: null,
      refreshing: false,

      // Enhanced logging system
      filters: {
        type: 'all',
        action: 'all',
        user: 'all',
      },
      showTypeFilter: false,
      showActionFilter: false,
      showUserFilter: false,
      searchQuery: '',
      searchTimeout: null,

      pagination: {
        currentPage: 1,
        pageSize: 10,
        totalPages: 0,
        startIndex: 0,
        endIndex: 0,
      },

      toast: useToast(),
      isRetrying: false,
    }
  },
  computed: {
    // Get unique users from activities
    uniqueUsers() {
      const users = new Set()
      this.recentActivities.forEach((activity) => {
        if (activity.user_id?.name) {
          users.add(activity.user_id.name)
        }
      })
      return Array.from(users)
    },

    // Check if any filters are active
    hasActiveFilters() {
      return (
        this.filters.type !== 'all' ||
        this.filters.action !== 'all' ||
        this.filters.user !== 'all' ||
        this.searchQuery !== ''
      )
    },

    // Filter activities based on current filters and search
    filteredActivities() {
      let filtered = this.recentActivities

      // Apply type filter
      if (this.filters.type !== 'all') {
        filtered = filtered.filter(
          (activity) => this.getActivityType(activity) === this.filters.type
        )
      }

      // Apply action filter
      if (this.filters.action !== 'all') {
        filtered = filtered.filter((activity) => activity.action.includes(this.filters.action))
      }

      // Apply user filter
      if (this.filters.user !== 'all') {
        filtered = filtered.filter((activity) => activity.user_id?.name === this.filters.user)
      }

      // Apply search filter
      if (this.searchQuery) {
        const query = this.searchQuery.toLowerCase()
        filtered = filtered.filter((activity) => {
          const text = this.formatActivityText(activity).toLowerCase()
          const user = activity.user_id?.name?.toLowerCase() || ''
          const action = activity.action.toLowerCase()
          const target = activity.target_type?.toLowerCase() || ''
          return (
            text.includes(query) ||
            user.includes(query) ||
            action.includes(query) ||
            target.includes(query)
          )
        })
      }

      return filtered
    },

    // Paginated activities
    // Thao tác hàng loạt (nhập 12 use case, sinh 20 sơ đồ…) gộp thành một dòng: liên tiếp, cùng người, cùng hành động
    // và đối tượng, cách nhau không quá 15 phút, từ 3 mục trở lên. Bấm dòng gộp để xem từng mục.
    activityRows() {
      const rows = []
      const keyOf = (a) => `${a.source || 'spec'}|${a.user_id?._id || a.user_id || ''}|${a.action}|${a.target_type}|${a.version_number || ''}`
      let run = []
      const flush = () => {
        if (run.length >= 3) rows.push({ key: `g-${run[0]._id}`, items: run, summary: this.groupSummary(run) })
        else run.forEach((a) => rows.push({ key: a._id, items: [a] }))
        run = []
      }
      for (const a of this.filteredActivities) {
        const prev = run[run.length - 1]
        const near = prev && Math.abs(new Date(prev.created_at) - new Date(a.created_at)) <= 15 * 60 * 1000
        if (prev && (keyOf(prev) !== keyOf(a) || !near || a.source === 'work')) flush()
        run.push(a)
      }
      flush()
      return rows
    },
    paginatedActivities() {
      const start = (this.pagination.currentPage - 1) * this.pagination.pageSize
      const end = start + parseInt(this.pagination.pageSize)
      return this.activityRows.slice(start, end)
    },

    // Calculate visible pages for pagination
    visiblePages() {
      const pages = []
      const total = this.pagination.totalPages
      const current = this.pagination.currentPage

      if (total <= 7) {
        for (let i = 1; i <= total; i++) pages.push(i)
      } else {
        if (current <= 4) {
          for (let i = 1; i <= 5; i++) pages.push(i)
          pages.push('...')
          pages.push(total)
        } else if (current >= total - 3) {
          pages.push(1)
          pages.push('...')
          for (let i = total - 4; i <= total; i++) pages.push(i)
        } else {
          pages.push(1)
          pages.push('...')
          for (let i = current - 1; i <= current + 1; i++) pages.push(i)
          pages.push('...')
          pages.push(total)
        }
      }

      return pages
    },
  },
  watch: {
    activityRows: {
      handler() {
        this.updatePagination()
      },
      immediate: true,
    },
  },
  async created() {
    await this.initializeData()
    
    // Listen for version-approved event from PreviewModal
    eventBus.on('version-approved', this.handleVersionApproved)
    
    // Init version socket listeners
    if (this.project._id) {
      this.initVersionSocketListeners(this.project._id)
    }
    
    // Add click outside listener for filter dropdowns
    document.addEventListener('click', this.handleClickOutsideFilters)
  },
  beforeUnmount() {
    if (this.project._id) {
      this.cleanupSocketConnection(this.project._id)
      this.cleanupVersionSocketListeners()
    }
    
    // Remove event listener
    eventBus.off('version-approved', this.handleVersionApproved)
    
    // Remove click outside listener
    document.removeEventListener('click', this.handleClickOutsideFilters)
  },
  methods: {
    // Navigation methods
    navigateToUsecase() {
      this.$router.push({
        name: 'Editor',
        params: { id: this.project._id },
      })
    },

    navigateToOutput() {
      // Already on output management page
    },

    navigateToTestcase() {
      this.$router.push({
        name: 'TestcaseManagement',
        params: { id: this.project._id },
      })
    },

    navigateToDatabase() {
      this.$router.push({
        name: 'DatabaseManagement',
        params: { id: this.project._id },
      })
    },

    navigateToUml() {
      this.$router.push({
        name: 'UmlManagement',
        params: { id: this.project._id },
      })
    },
    navigateToActivityDiagrams() {
      this.$router.push({
        name: 'ActivityDiagramManagement',
        params: { id: this.project._id },
      })
    },

    // Data initialization
    async initializeData() {
      try {
        const projectId = this.$route.params.id
        if (!projectId) {
          throw new Error('Cần mã dự án')
        }

        await this.fetchProjectData(projectId)
        await this.loadLogStats()
        await this.loadRecentActivities()

        this.initSocketConnection(projectId)
      } catch (err) {
        console.error('Error initializing data:', err)
        this.toast.error('Không tải được dữ liệu dự án')
      }
    },

    async refreshActivities() {
      try {
        this.refreshing = true
        await this.loadRecentActivities()
        this.toast.success('Đã làm mới hoạt động')
      } catch (err) {
        console.error('Error refreshing activities:', err)
        this.toast.error('Làm mới hoạt động thất bại')
      } finally {
        this.refreshing = false
      }
    },

    // Data fetching
    async fetchProjectData(projectId) {
      try {
        const { data } = await getProjectDetail(projectId)
        const result = data.data || data
        this.project = result.project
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
        throw err
      }
    },

    async loadLogStats() {
      try {
        const projectId = this.$route.params.id
        const versionId = this.selectedVersionId

        // Load test case statistics
        if (projectId) {
          try {
            const testStatsResponse = await getTestStatistics(projectId, versionId)
            const testStats = testStatsResponse.data?.data || testStatsResponse.data

            if (testStats) {
              this.testCaseStats = {
                total: testStats.totalTestCases || 0,
                passed: testStats.passedTestCases || 0,
                failed: testStats.failedTestCases || 0,
                coverage: testStats.requirementCoverage || 0,
              }
            }
          } catch (err) {
            console.warn('Could not load test case stats:', err)
          }

          // Load database statistics
          if (versionId) {
            try {
              const dbResponse = await getDatabasesByVersion(versionId)
              const databases = dbResponse.data?.data || dbResponse.data

              if (databases && databases.length > 0) {
                const database = databases[0]
                this.databaseStats = {
                  tables: database.tables?.length || 0,
                  relationships: database.relationships?.length || 0,
                  columns: this.countTotalColumns(database.tables || []),
                }
              }
            } catch (err) {
              console.warn('Could not load database stats:', err)
            }
          }
        }
      } catch (err) {
        console.error('Error loading log stats:', err)
      }
    },

    async loadRecentActivities() {
      try {
        this.logsLoading = true
        this.logsError = null

        const projectId = this.$route.params.id

        const workAudit = loadWorkAudit(projectId)
        const response = await getProjectLogs(projectId, {
          limit: 200,
          sort: '-created_at',
          populate: {
            path: 'user_id',
            model: 'users',
            select: 'name email avatar_url',
          },
        })

        const logsData = response.data?.data || response.data
        const specLogs = logsData?.items || logsData || []
        // Gộp nhật ký phần Công việc (WorkHub) vào cùng dòng thời gian
        const work = await workAudit
        this.workAuditNote = work.note
        this.recentActivities = [...specLogs, ...work.items].sort(
          (a, b) => new Date(b.created_at) - new Date(a.created_at)
        )

      } catch (err) {
        console.error('Error loading recent activities:', err)
        this.logsError =
          err.response?.data?.message || err.message || 'Không tải được nhật ký hoạt động'
        this.recentActivities = []
      } finally {
        this.logsLoading = false
      }
    },

    countTotalColumns(tables) {
      return tables.reduce((total, table) => total + (table.columns?.length || 0), 0)
    },

    // Enhanced activity methods
    getActivityType(activity) {
      if (activity.source === 'work') return 'work'
      if (activity.target_type === 'testcases' || activity.action.includes('testcase')) {
        return 'testcase'
      } else if (
        activity.target_type === 'databases' ||
        activity.action.includes('table') ||
        activity.action.includes('column') ||
        activity.action.includes('relation')
      ) {
        return 'database'
      } else if (activity.target_type.includes('diagram') || activity.action.includes('diagram')) {
        return 'uml'
      } else if (activity.target_type === 'versions' || activity.action.includes('version')) {
        return 'version'
      } else if (activity.target_type === 'projects' || activity.action.includes('project')) {
        return 'project'
      }
      return 'default'
    },

    getActivityLevel(activity) {
      if (activity.action.includes('delete') || activity.action.includes('error')) {
        return 'error'
      } else if (activity.action.includes('create')) {
        return 'success'
      } else if (activity.action.includes('update')) {
        return 'warning'
      } else if (activity.action.includes('execute') || activity.action.includes('export')) {
        return 'info'
      }
      return 'default'
    },

    getActionType(activity) {
      const action = activity.action?.toLowerCase() || ''
      if (action.includes('create') || action.includes('generate') || action.includes('add')) {
        return 'action-create'
      } else if (action.includes('delete') || action.includes('remove')) {
        return 'action-delete'
      } else if (action.includes('update') || action.includes('edit') || action.includes('modify')) {
        return 'action-update'
      }
      return 'action-default'
    },

    getActivityIcon(activity) {
      const type = this.getActivityType(activity)

      const icons = {
        testcase: {
          create: 'add',
          update: 'edit',
          delete: 'delete',
          execute: 'play_arrow',
          default: 'play_arrow',
        },
        database: {
          create: 'add_box',
          update: 'edit_note',
          delete: 'delete_forever',
          default: 'storage',
        },
        uml: {
          create: 'schema',
          update: 'edit_document',
          delete: 'delete',
          export: 'download',
          default: 'schema',
        },
        version: {
          create: 'add_circle',
          update: 'edit_note',
          delete: 'delete',
          default: 'history',
        },
        project: {
          create: 'create_new_folder',
          update: 'edit_document',
          delete: 'delete',
          default: 'folder',
        },
        default: 'info',
      }

      const action = activity.action.split('_').pop()
      return icons[type]?.[action] || icons[type]?.default || 'info'
    },

    formatActivityText(activity) {
      if (activity.source === 'work') return activity.details.message
      // Use details.message if available (preferred)
      // Câu đã lưu chỉ dùng khi là tiếng Việt và không chứa mã nội bộ; còn lại dựng lại từ hành động/đối tượng
      const stored = humanizeCodes(activity.details?.message)
      if (stored && / (đã|vừa) /.test(stored) && !/[0-9a-f]{24}/.test(stored) && !/\b(created|imported|saved|updated|deleted|generated)\b/i.test(stored)) {
        return stored
      }

      // Fallback to default formatting with better messages
      const userName = activity.user_id?.name || 'Hệ thống'
      const action = activity.action
      const targetType = activity.target_type

      // Enhanced action mapping with more context
      const after = activity.details?.after || {}
      const tgt = targetLabel(targetType).toLowerCase()
      const actionMap = {
        create_input: `${userName} đã thêm đầu vào mới`,
        update_input: `${userName} đã sửa đầu vào`,
        delete_input: `${userName} đã xoá đầu vào`,
        generate_output: activity.target_type === 'testcases'
          ? `${userName} đã sinh ${after.count ? after.count + ' ' : ''}test case`
          : activity.target_type === 'activity_diagrams'
          ? `${userName} đã sinh sơ đồ hoạt động ${after.name ? '"' + after.name + '"' : ''}`
          : activity.target_type === 'sequence_diagrams'
          ? `${userName} đã sinh sơ đồ tuần tự ${after.name ? '"' + after.name + '"' : ''}`
          : activity.target_type === 'usecase_diagrams'
          ? `${userName} đã sinh sơ đồ use case ${after.name ? '"' + after.name + '"' : ''}`
          : `${userName} đã sinh ${tgt}`,
        update_output: `${userName} đã cập nhật ${tgt}`,
        delete_output: `${userName} đã xoá ${tgt}`,
        export_data: `${userName} đã xuất ${tgt}`,
        create_table: `${userName} đã tạo bảng ${after.name ? '"' + after.name + '"' : ''}`,
        update_table: `${userName} đã sửa bảng`,
        delete_table: `${userName} đã xoá bảng`,
        create_column: `${userName} đã thêm cột`,
        update_column: `${userName} đã sửa cột`,
        delete_column: `${userName} đã xoá cột`,
        create_relation: `${userName} đã tạo quan hệ`,
        update_relation: `${userName} đã sửa quan hệ`,
        delete_relation: `${userName} đã xoá quan hệ`,
        create_version: `${userName} đã tạo phiên bản ${activity.version_number || ''}`,
        update_version: `${userName} đã cập nhật phiên bản ${activity.version_number || ''}`,
        delete_version: `${userName} đã xoá phiên bản ${activity.version_number || ''}`,
        rollback: `${userName} đã quay lui về phiên bản ${after.version_number || ''}`,
        create_project: `${userName} đã tạo dự án ${after.name ? '"' + after.name + '"' : ''}`,
        update_project: `${userName} đã cập nhật dự án`,
        delete_project: `${userName} đã xoá dự án`,
        restore_project: `${userName} đã khôi phục dự án`,
        generate_data: `${userName} đã sinh use case${after.length ? ` (${after.length} mục)` : ''}`,
        update_data: `${userName} đã cập nhật use case`,
        delete_data: `${userName} đã xoá use case`,
        resolve_conflict: `${userName} đã xử lý xung đột`,
        invite_member: `${userName} đã mời thành viên`,
        accept_invite: `${userName} đã chấp nhận lời mời`,
        reject_invite: `${userName} đã từ chối lời mời`,
        cancel_invite: `${userName} đã huỷ lời mời`,
        remove_member: `${userName} đã gỡ thành viên`,
        leave_project: `${userName} đã rời dự án`,
        change_member_role: `${userName} đã đổi vai trò thành viên`,
        create_user: `${userName} đã tạo tài khoản`,
        update_user: `${userName} đã cập nhật tài khoản`,
        login: `${userName} đã đăng nhập`,
        logout: `${userName} đã đăng xuất`,
        failed_login: `Đăng nhập thất bại`,
      }

      return actionMap[action] || `${userName}: ${actionLabel(action)} (${targetLabel(targetType)})`
    },

    formatAction(action) {
      return actionLabel(action)
    },

    formatTarget(targetType) {
      if (!targetType) return ''
      return targetLabel(targetType)
    },

    highlightKeywords(text) {
      const safe = escapeHtml(text)
      if (!this.searchQuery) return safe

      const regex = new RegExp(`(${escapeRegExp(escapeHtml(this.searchQuery))})`, 'gi')
      return sanitizeHtml(safe.replace(regex, '<mark class="highlight">$1</mark>'))
    },

    isHighlighted(activity) {
      if (!this.searchQuery) return false

      const text = this.formatActivityText(activity).toLowerCase()
      return text.includes(this.searchQuery.toLowerCase())
    },

    formatTime(timestamp) {
      const now = new Date()
      const activityTime = new Date(timestamp)
      const diffInMinutes = Math.floor((now - activityTime) / (1000 * 60))

      if (diffInMinutes < 1) return 'Vừa xong'
      if (diffInMinutes < 60) return `${diffInMinutes} phút trước`
      if (diffInMinutes < 1440) {
        const hours = Math.floor(diffInMinutes / 60)
        return `${hours} giờ trước`
      }
      const days = Math.floor(diffInMinutes / 1440)
      return `${days} ngày trước`
    },

    formatFullTime(timestamp) {
      const date = new Date(timestamp)
      return date.toLocaleString('vi-VN', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      })
    },

    formatLevel(level) {
      const levelMap = {
        info: 'Thông tin',
        warning: 'Cảnh báo',
        error: 'Lỗi',
        success: 'Thành công',
        default: 'Mặc định'
      }
      return levelMap[level] || level
    },

    getLevelIcon(level) {
      const iconMap = {
        info: 'info',
        warning: 'warning',
        error: 'error',
        success: 'check_circle',
        default: 'circle'
      }
      return iconMap[level] || 'circle'
    },

    // Filter methods
    applyFilters() {
      this.pagination.currentPage = 1
    },

    clearFilters() {
      this.filters = {
        type: 'all',
        action: 'all',
        user: 'all',
      }
      this.searchQuery = ''
      this.pagination.currentPage = 1
      this.showTypeFilter = false
      this.showActionFilter = false
      this.showUserFilter = false
    },
    
    // Filter dropdown methods
    toggleTypeFilter() {
      this.showTypeFilter = !this.showTypeFilter
      this.showActionFilter = false
      this.showUserFilter = false
    },
    toggleActionFilter() {
      this.showActionFilter = !this.showActionFilter
      this.showTypeFilter = false
      this.showUserFilter = false
    },
    toggleUserFilter() {
      this.showUserFilter = !this.showUserFilter
      this.showTypeFilter = false
      this.showActionFilter = false
    },
    setTypeFilter(value) {
      this.filters.type = value
      this.showTypeFilter = false
      this.applyFilters()
    },
    setActionFilter(value) {
      this.filters.action = value
      this.showActionFilter = false
      this.applyFilters()
    },
    setUserFilter(value) {
      this.filters.user = value
      this.showUserFilter = false
      this.applyFilters()
    },
    getTypeFilterLabel() {
      if (this.filters.type === 'all') return 'Tất cả loại'
      const labels = {
        testcase: 'Test case',
        database: 'Cơ sở dữ liệu',
        uml: 'Sơ đồ UML',
        version: 'Phiên bản',
        project: 'Dự án',
        work: 'Công việc',
      }
      return labels[this.filters.type] || this.filters.type
    },
    getActionFilterLabel() {
      if (this.filters.action === 'all') return 'Tất cả hành động'
      return this.filters.action.charAt(0).toUpperCase() + this.filters.action.slice(1)
    },
    getUserFilterLabel() {
      if (this.filters.user === 'all') return 'Tất cả người dùng'
      return this.filters.user
    },
    handleClickOutsideFilters(event) {
      if (!event.target.closest('.filter-icon-wrapper')) {
        this.showTypeFilter = false
        this.showActionFilter = false
        this.showUserFilter = false
      }
    },

    debouncedSearch() {
      clearTimeout(this.searchTimeout)
      this.searchTimeout = setTimeout(() => {
        this.applyFilters()
      }, 300)
    },

    // Pagination methods
    toggleGroup(key) {
      this.openGroups = { ...this.openGroups, [key]: !this.openGroups[key] }
    },
    /** Câu tóm tắt cho dòng gộp: phần chung đầu câu + số mục + vài tên đầu ("… đã tạo use case (12): A, B, C…"). */
    groupSummary(items) {
      const texts = items.map((a) => this.formatActivityText(a) || '')
      let prefix = texts[0]
      for (const t of texts) while (prefix && !t.startsWith(prefix)) prefix = prefix.slice(0, -1)
      prefix = prefix.slice(0, prefix.lastIndexOf(' ') + 1)
      if (!/ (đã|vừa) /.test(prefix)) {
        const who = items[0].user_id?.name || 'Hệ thống'
        return `${who} đã thực hiện ${items.length} thao tác: ${actionLabel(items[0].action).toLowerCase()}`
      }
      let suffix = texts[0].slice(prefix.length)
      for (const t of texts) while (suffix && !t.endsWith(suffix)) suffix = suffix.slice(1)
      // chỉ cắt đuôi chung khi đó là cụm bổ nghĩa (" ở phiên bản 1.0"), tránh cắt mất chữ cuối của tên ("… sách")
      const cut = suffix.search(/ (ở|trong|tại|vào) /)
      suffix = cut >= 0 ? suffix.slice(cut) : ''
      const names = texts.map((t) => t.slice(prefix.length, t.length - suffix.length).trim()).filter(Boolean)
      const shown = names.slice(0, 3).join(', ') + (names.length > 3 ? '…' : '')
      return `${prefix.trim()} (${items.length})${shown ? ': ' + shown : ''}${suffix.trimEnd()}`
    },
    updatePagination() {
      const totalItems = this.activityRows.length
      const pageSize = parseInt(this.pagination.pageSize)

      this.pagination.totalPages = Math.ceil(totalItems / pageSize)
      this.pagination.startIndex = (this.pagination.currentPage - 1) * pageSize
      this.pagination.endIndex = Math.min(this.pagination.startIndex + pageSize, totalItems)

      if (
        this.pagination.currentPage > this.pagination.totalPages &&
        this.pagination.totalPages > 0
      ) {
        this.pagination.currentPage = this.pagination.totalPages
      }
    },

    prevPage() {
      if (this.pagination.currentPage > 1) {
        this.pagination.currentPage--
      }
    },

    nextPage() {
      if (this.pagination.currentPage < this.pagination.totalPages) {
        this.pagination.currentPage++
      }
    },

    goToPage(page) {
      if (page !== '...') {
        this.pagination.currentPage = page
      }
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
      
      this.loadLogStats()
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

        // Refresh log stats với version mới
        this.loadLogStats()

        // Thông báo cho user
        this.toast.success(`Đã chuyển sang phiên bản đã duyệt: ${newVersion || versionId}`)

        this.$forceUpdate()
      } catch (error) {
        console.error('❌ Error handling version-approved event:', error)
        this.toast.error('Không chuyển được sang phiên bản đã duyệt')
      }
    },

    handleRetry() {
      this.isRetrying = true
      // Implementation here
    },

    goBack() {
      this.$router.push('/dashboard')
    },

    // Socket methods for version events
    initVersionSocketListeners(projectId) {
      if (!socket) return
      if (socket.connected) {
        socket.emit('join_project', projectId)
      }
      socket.on('version_event', this.handleVersionEvent)
    },

    cleanupVersionSocketListeners() {
      if (socket) {
        socket.off('version_event', this.handleVersionEvent)
      }
    },

    handleVersionEvent(event) {
      const currentUserId = localStorage.getItem('userId')
      if (event.userId === currentUserId) return

      switch (event.type) {
        case 'VERSION_SWITCHED':
          this.handleRemoteVersionSwitched(event)
          break
        case 'VERSION_CREATED':
          this.handleRemoteVersionCreated(event)
          break
      }
    },

    async handleRemoteVersionSwitched(event) {
      if (event.projectId !== this.project._id) return
      this.selectedVersionId = event.toVersionId
      saveSelectedVersion(this.project._id, event.toVersionId)
      this.loadLogStats()
      const version = this.versions.find((v) => v._id === event.toVersionId)
      if (version) {
        this.toast.info(`Đã chuyển sang phiên bản: ${version.version_number || event.toVersionId}`)
      }
    },

    async handleRemoteVersionCreated(event) {
      if (event.projectId !== this.project._id) return
      await this.fetchProjectData(this.project._id)
      if (event.version && (event.version.version_temporary === false || event.version.version_temporary === undefined)) {
        const exists = this.versions.find((v) => v._id === event.version._id)
        if (!exists) {
          this.versions.push(event.version)
        }
        this.selectedVersionId = event.version._id
        saveSelectedVersion(this.project._id, event.version._id)
        this.loadLogStats()
        this.toast.info(`Đã tạo phiên bản mới: ${event.version.version_number || event.version._id}`)
      }
    },
  },
}
</script>

<style scoped src="./OutputManagement.css"></style>
