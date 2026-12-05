<template>
  <div class="testcase-management-view">

    <div class="testcase-content">
      <!-- Statistics Cards -->
      <div class="stats-grid">
        <button type="button" class="stat-card total" :class="{ 'stat-active': statusFilter === '' }" title="Xem tất cả test case" @click="setStatusFilter('')">
          <div class="stat-icon">
            <span class="material-symbols-outlined">format_list_numbered</span>
          </div>
          <div class="stat-info">
            <h3>{{ statistics.total || 0 }}</h3>
            <p>Tổng số test case</p>
            <div v-if="statistics.total" class="stat-progress" :title="`Đã chạy ${statistics.executed}/${statistics.total}`">
              <span class="seg passed" :style="{ width: pct(statistics.passed) }"></span>
              <span class="seg failed" :style="{ width: pct(statistics.failed) }"></span>
              <span class="seg blocked" :style="{ width: pct(statistics.blocked + statistics.in_progress) }"></span>
            </div>
            <small v-if="statistics.total" class="stat-sub">Đã chạy {{ statistics.executed }}/{{ statistics.total }}</small>
          </div>
        </button>
        <button type="button" class="stat-card passed" :class="{ 'stat-active': statusFilter === 'passed' }" title="Lọc test case đạt" @click="setStatusFilter('passed')">
          <div class="stat-icon">
            <span class="material-symbols-outlined">check_circle</span>
          </div>
          <div class="stat-info">
            <h3>{{ statistics.passed || 0 }}</h3>
            <p>Đạt</p>
            <small v-if="statistics.executed" class="stat-sub">Tỉ lệ đạt {{ statistics.passRate }}% số đã chạy</small>
          </div>
        </button>
        <button type="button" class="stat-card failed" :class="{ 'stat-active': statusFilter === 'failed' }" title="Lọc test case thất bại" @click="setStatusFilter('failed')">
          <div class="stat-icon">
            <span class="material-symbols-outlined">cancel</span>
          </div>
          <div class="stat-info">
            <h3>{{ statistics.failed || 0 }}</h3>
            <p>Thất bại</p>
            <small v-if="statistics.blocked" class="stat-sub">{{ statistics.blocked }} bị chặn</small>
          </div>
        </button>
        <button type="button" class="stat-card pending" :class="{ 'stat-active': statusFilter === 'not_executed' }" title="Lọc test case chưa chạy" @click="setStatusFilter('not_executed')">
          <div class="stat-icon">
            <span class="material-symbols-outlined">schedule</span>
          </div>
          <div class="stat-info">
            <h3>{{ statistics.not_executed || 0 }}</h3>
            <p>Chưa chạy</p>
          </div>
        </button>
      </div>

      <!-- Export Modal -->
      <ExportOptionsPanel
        v-if="showExportModal && project._id"
        :project-id="project._id"
        :version-id="selectedVersionId"
        :filters="currentFilters"
        :loading="exportLoading"
        :test-cases="testCases"
        :requirements="requirements"
        :selected-test-cases="selectedTestCases"
        @export="handleExport"
        @close="showExportModal = false"
        @clearFilters="clearFilters"
      />
      <CoveragePanel
        v-if="showCoverage"
        :project-id="String(project._id || route.params.id)"
        :usecases="requirements"
        :testcases="statsBase"
        @generate="openGenerateFor"
        @filter="filterByUsecase"
        @close="showCoverage = false"
      />
      <!-- Thanh hành động + bộ lọc đứng yên khi cuộn danh sách -->
      <div class="tc-sticky">
      <!-- Filters and Search -->
      <div class="filters-section">
        <div class="filter-group">
          <div class="search-input-wrapper">
            <span class="material-symbols-outlined search-icon">search</span>
            <input
              v-model="searchQuery"
              type="text"
              placeholder="Tìm test case..."
              class="search-input"
              @input="handleSearch"
              :disabled="loading"
            />
          </div>
          <div class="filter-icon-wrapper">
            <button 
              class="filter-icon-btn" 
              @click.stop="toggleStatusFilter"
              :title="getStatusFilterLabel()"
              :disabled="loading"
            >
              <span class="material-symbols-outlined">check_circle</span>
            </button>
            <div 
              v-if="showStatusFilter" 
              class="filter-dropdown-menu"
              @click.stop
            >
              <button 
                class="filter-option" 
                :class="{ active: statusFilter === '' }"
                @click="setStatusFilter('')"
              >
                <span class="material-symbols-outlined">filter_alt_off</span>
                Tất cả trạng thái
              </button>
              <button 
                class="filter-option" 
                :class="{ active: statusFilter === 'passed' }"
                @click="setStatusFilter('passed')"
              >
                <span class="material-symbols-outlined">check_circle</span>
                Đạt
              </button>
              <button 
                class="filter-option" 
                :class="{ active: statusFilter === 'failed' }"
                @click="setStatusFilter('failed')"
              >
                <span class="material-symbols-outlined">cancel</span>
                Thất bại
              </button>
              <button 
                class="filter-option" 
                :class="{ active: statusFilter === 'blocked' }"
                @click="setStatusFilter('blocked')"
              >
                <span class="material-symbols-outlined">block</span>
                Bị chặn
              </button>
              <button 
                class="filter-option" 
                :class="{ active: statusFilter === 'not_executed' }"
                @click="setStatusFilter('not_executed')"
              >
                <span class="material-symbols-outlined">schedule</span>
                Chưa chạy
              </button>
              <button 
                class="filter-option" 
                :class="{ active: statusFilter === 'in_progress' }"
                @click="setStatusFilter('in_progress')"
              >
                <span class="material-symbols-outlined">hourglass_empty</span>
                Đang thực hiện
              </button>
            </div>
          </div>
          <div class="filter-icon-wrapper">
            <button 
              class="filter-icon-btn" 
              @click.stop="toggleTypeFilter"
              :title="getTypeFilterLabel()"
              :disabled="loading"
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
                :class="{ active: testTypeFilter === '' }"
                @click="setTypeFilter('')"
              >
                <span class="material-symbols-outlined">filter_alt_off</span>
                Tất cả loại
              </button>
              <button 
                class="filter-option" 
                :class="{ active: testTypeFilter === 'unit' }"
                @click="setTypeFilter('unit')"
              >
                <span class="material-symbols-outlined">science</span>
                Đơn vị
              </button>
              <button 
                class="filter-option" 
                :class="{ active: testTypeFilter === 'integration' }"
                @click="setTypeFilter('integration')"
              >
                <span class="material-symbols-outlined">hub</span>
                Tích hợp
              </button>
              <button 
                class="filter-option" 
                :class="{ active: testTypeFilter === 'api' }"
                @click="setTypeFilter('api')"
              >
                <span class="material-symbols-outlined">api</span>
                API
              </button>
              <button 
                class="filter-option" 
                :class="{ active: testTypeFilter === 'ui' }"
                @click="setTypeFilter('ui')"
              >
                <span class="material-symbols-outlined">web</span>
                UI
              </button>
              <button 
                class="filter-option" 
                :class="{ active: testTypeFilter === 'performance' }"
                @click="setTypeFilter('performance')"
              >
                <span class="material-symbols-outlined">speed</span>
                Hiệu năng
              </button>
              <button 
                class="filter-option" 
                :class="{ active: testTypeFilter === 'security' }"
                @click="setTypeFilter('security')"
              >
                <span class="material-symbols-outlined">security</span>
                Bảo mật
              </button>
            </div>
          </div>
          <div class="filter-icon-wrapper">
            <button 
              class="filter-icon-btn" 
              @click.stop="togglePriorityFilter"
              :title="getPriorityFilterLabel()"
              :disabled="loading"
            >
              <span class="material-symbols-outlined">priority_high</span>
            </button>
            <div 
              v-if="showPriorityFilter" 
              class="filter-dropdown-menu"
              @click.stop
            >
              <button 
                class="filter-option" 
                :class="{ active: priorityFilter === '' }"
                @click="setPriorityFilter('')"
              >
                <span class="material-symbols-outlined">filter_alt_off</span>
                Tất cả mức ưu tiên
              </button>
              <button 
                class="filter-option" 
                :class="{ active: priorityFilter === 'critical' }"
                @click="setPriorityFilter('critical')"
              >
                <span class="material-symbols-outlined">error</span>
                Nghiêm trọng
              </button>
              <button 
                class="filter-option" 
                :class="{ active: priorityFilter === 'high' }"
                @click="setPriorityFilter('high')"
              >
                <span class="material-symbols-outlined">priority_high</span>
                Cao
              </button>
              <button 
                class="filter-option" 
                :class="{ active: priorityFilter === 'medium' }"
                @click="setPriorityFilter('medium')"
              >
                <span class="material-symbols-outlined">remove</span>
                Trung bình
              </button>
              <button 
                class="filter-option" 
                :class="{ active: priorityFilter === 'low' }"
                @click="setPriorityFilter('low')"
              >
                <span class="material-symbols-outlined">arrow_downward</span>
                Thấp
              </button>
            </div>
          </div>
          <button v-if="hasActiveFilters" class="btn-secondary clear-filters" @click="clearFilters" :disabled="loading">
            <span class="material-symbols-outlined">filter_alt_off</span>
            Xoá bộ lọc
          </button>
        </div>
        <div class="view-actions">
          <!-- Column Visibility Toggle -->
          <div class="column-visibility-menu">
            <button class="btn-icon" @click="showColumnMenu = !showColumnMenu" title="Tuỳ chọn cột">
              <span class="material-symbols-outlined">view_column</span>
            </button>
            <div v-if="showColumnMenu" class="column-menu-dropdown" @click.stop>
              <div class="column-menu-header">
                <h4>Hiện/ẩn cột</h4>
                <button class="btn-close-menu" @click="showColumnMenu = false">
                  <span class="material-symbols-outlined">close</span>
                </button>
              </div>
              <div class="column-menu-content">
                <label
                  v-for="column in columnOptions"
                  :key="column.key"
                  class="column-menu-item"
                  :class="{ disabled: column.required }"
                >
                  <input
                    type="checkbox"
                    :checked="visibleColumns[column.key]"
                    :disabled="column.required"
                    @change="toggleColumn(column.key)"
                  />
                  <span class="column-label">{{ column.label }}</span>
                  <span v-if="column.required" class="required-badge">Bắt buộc</span>
                </label>
              </div>
              <div class="column-menu-footer">
                <button class="btn-reset-columns" @click="resetColumns">Đặt lại mặc định</button>
              </div>
            </div>
          </div>
          <button
            class="btn-icon"
            :class="{ active: showCoverage }"
            :aria-pressed="showCoverage"
            title="Độ phủ use case: use case nào đã có test case, kết quả, bảng CSDL, công việc"
            @click="showCoverage = !showCoverage"
          >
            <span class="material-symbols-outlined">fact_check</span>
          </button>
          <button
            v-if="reviewCount || reviewOnly"
            type="button"
            class="btn-review"
            :class="{ active: reviewOnly }"
            :aria-pressed="reviewOnly"
            title="Test case có use case nguồn đã đổi hoặc bị xoá"
            @click="reviewOnly = !reviewOnly"
          >
            <span class="material-symbols-outlined">rate_review</span>
            Cần xem lại {{ reviewCount }}
          </button>
          <button class="btn-icon" @click="loadTestCases" title="Làm mới" :disabled="loading">
            <span class="material-symbols-outlined" :class="{ spinning: loading }">refresh</span>
          </button>
          <span class="tc-actions-sep" aria-hidden="true"></span>
          <button class="btn-secondary" @click="openExportModal" :disabled="loading || !project._id" title="Xuất test case">
            <span class="material-symbols-outlined">download</span>
            Xuất
          </button>
          <button class="btn-secondary" @click="showGenerateModal = true" :disabled="loading">
            <span class="material-symbols-outlined">auto_awesome</span>
            Sinh bằng AI
          </button>
          <button class="btn-primary" @click="showCreateModal = true" :disabled="loading">
            <span class="material-symbols-outlined">add</span>
            Tạo thủ công
          </button>
        </div>
      </div>
      </div>


      <!-- Sorting Options -->
      <div v-if="selectedTestCases.length > 0" class="bulk-actions">
          <div class="bulk-info">
            <span class="material-symbols-outlined">check_circle</span>
            {{ selectedTestCases.length }} test case đã chọn
          </div>
          <div class="bulk-buttons">
            <button class="btn-secondary" @click="bulkExecute('passed')" :disabled="loading">
              <span class="material-symbols-outlined">check_circle</span>
              Đánh dấu đạt
            </button>
            <button class="btn-secondary" @click="bulkExecute('failed')" :disabled="loading">
              <span class="material-symbols-outlined">cancel</span>
              Đánh dấu lỗi
            </button>
            <button class="btn-secondary" @click="bulkExecute('not_executed')" :disabled="loading">
              <span class="material-symbols-outlined">schedule</span>
              Đánh dấu chưa chạy
            </button>
            <button v-if="selectedNeedReview" class="btn-secondary" @click="markReviewed(selectedTestCases)" :disabled="loading">
              <span class="material-symbols-outlined">rate_review</span>
              Đã xem lại ({{ selectedNeedReview }})
            </button>
            <button class="btn-danger" @click="bulkDelete" :disabled="loading">
              <span class="material-symbols-outlined">delete</span>
              Xoá mục đã chọn
            </button>
            <button class="btn-secondary" @click="clearSelection" :disabled="loading">
              <span class="material-symbols-outlined">close</span>
              Huỷ
            </button>
          </div>
        </div>
<div v-if="testCases.length > 0" class="sorting-section">
        <span class="sort-label">Sắp xếp theo:</span>
        <div class="sort-options">
          <button
            class="sort-option"
            :class="{ active: sortBy === 'title' }"
            @click="setSort('title')"
          >
            Tiêu đề
            <span
              class="material-symbols-outlined sort-icon"
              :class="{ 'sort-desc': sortOrder === 'desc' }"
            >
              unfold_more
            </span>
          </button>
          <button
            class="sort-option"
            :class="{ active: sortBy === 'priority' }"
            @click="setSort('priority')"
          >
            Độ ưu tiên
            <span
              class="material-symbols-outlined sort-icon"
              :class="{ 'sort-desc': sortOrder === 'desc' }"
            >
              unfold_more
            </span>
          </button>
          <button
            class="sort-option"
            :class="{ active: sortBy === 'status' }"
            @click="setSort('status')"
          >
            Trạng thái
            <span
              class="material-symbols-outlined sort-icon"
              :class="{ 'sort-desc': sortOrder === 'desc' }"
            >
              unfold_more
            </span>
          </button>
          <button
            class="sort-option"
            :class="{ active: sortBy === 'executed_at' }"
            @click="setSort('executed_at')"
          >
            Chạy lần cuối
            <span
              class="material-symbols-outlined sort-icon"
              :class="{ 'sort-desc': sortOrder === 'desc' }"
            >
              unfold_more
            </span>
          </button>
        </div>
      </div>

      <div v-if="usecaseFilter" class="uc-filter-chip" role="status">
        <span class="material-symbols-outlined">filter_alt</span>
        Đang xem test case của use case <b>{{ usecaseFilter.name }}</b>
        <button type="button" @click="usecaseFilter = null">Bỏ lọc</button>
      </div>
      <div v-if="reviewOnly" class="uc-filter-chip review" role="status">
        <span class="material-symbols-outlined">rate_review</span>
        Đang xem {{ reviewCount }} test case cần xem lại (use case nguồn đã đổi hoặc bị xoá)
        <button type="button" @click="reviewOnly = false">Bỏ lọc</button>
      </div>
      <!-- Loading State -->
      <div v-if="loading" class="loading-state">
        <div class="spinner"></div>
        <p>Đang tải test case...</p>
      </div>

      <!-- Test Cases Table -->
      <div v-else class="testcases-table">
        <div class="table-container">
          <table>
            <thead>
              <tr>
                <th class="checkbox-column">
                  <input
                    type="checkbox"
                    v-model="selectAll"
                    @change="toggleSelectAll"
                    :disabled="testCases.length === 0"
                  />
                </th>
                <th class="id-column">ID</th>
                <th class="title-column">Tiêu đề</th>
                <th v-if="visibleColumns.type" class="type-column">Loại</th>
                <th v-if="visibleColumns.priority" class="priority-column">Độ ưu tiên</th>
                <th class="status-column">Trạng thái</th>
                <th v-if="visibleColumns.database_tables" class="tables-column">Bảng dữ liệu</th>
                <th v-if="visibleColumns.requirements" class="requirements-column">Yêu cầu</th>
                <th v-if="visibleColumns.last_executed" class="date-column">Chạy lần cuối</th>
                <th class="actions-column">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="(testcase, index) in paginatedTestCases"
                :key="testcase._id"
                :class="{
                  selected: selectedTestCases.includes(testcase._id),
                  'row-even': index % 2 === 0,
                  'row-odd': index % 2 !== 0,
                }"
                class="testcase-row"
              >
                <td class="checkbox-column">
                  <input
                    type="checkbox"
                    :value="testcase._id"
                    v-model="selectedTestCases"
                    :disabled="testcase.status === 'in_progress'"
                  />
                </td>
                <td class="id-column">
                  <span class="testcase-id">{{ getTestcaseIndex(index) }}</span>
                </td>
                <td class="title-column">
                  <div class="testcase-title">
                    <div class="title-main">{{ formatTestCaseTitle(testcase) }}<WorkhubBugBadge :testcase="testcase" /><button
                        v-if="testcase.review?.needed"
                        type="button"
                        class="review-badge"
                        :title="`${testcase.review.reason}. Bấm để đánh dấu đã xem lại.`"
                        @click.stop="markReviewed([testcase._id])"
                      ><span class="material-symbols-outlined" aria-hidden="true">rate_review</span>Cần xem lại</button></div>
                    <div v-if="testcase.review?.needed" class="review-reason">{{ testcase.review.reason }}</div>
                    <div v-if="testcase.description" class="title-desc">
                      {{ testcase.description }}
                    </div>
                  </div>
                </td>
                <td v-if="visibleColumns.type" class="type-column">
                  <span class="type-badge" :class="testcase.test_type || 'integration'">
                    {{ $testType(testcase.test_type) }}
                  </span>
                </td>
                <td v-if="visibleColumns.priority" class="priority-column">
                  <span class="priority-badge" :class="testcase.priority || 'medium'">
                    {{ $priority(testcase.priority) }}
                  </span>
                </td>
                <td class="status-column">
                  <div class="status-icon-wrapper" :title="{ passed: 'Đạt', failed: 'Thất bại', blocked: 'Bị chặn', in_progress: 'Đang thực hiện' }[testcase.status] || 'Chưa chạy'">
                    <span
                      class="material-symbols-outlined status-icon"
                      :class="testcase.status || 'not_executed'"
                    >
                      {{ getStatusIcon(testcase.status) }}
                    </span>
                  </div>
                </td>
                <td v-if="visibleColumns.database_tables" class="tables-column">
                  <div class="database-tags">
                    <span
                      v-for="table in testcase.database_tables || []"
                      :key="table"
                      class="table-tag"
                    >
                      {{ table }}
                    </span>
                    <span
                      v-if="!testcase.database_tables || testcase.database_tables.length === 0"
                      class="no-tables"
                    >
                      -
                    </span>
                  </div>
                </td>
                <td v-if="visibleColumns.requirements" class="requirements-column">
                  <div class="requirement-tags">
                    <span
                      v-for="reqId in testcase.source_requirement_ids || []"
                      :key="reqId"
                      class="requirement-tag"
                      :title="`Requirement ID: ${reqId}`"
                    >
                      {{ getRequirementName(reqId) || `Req-${String(reqId).substring(0, 8)}...` }}
                    </span>
                    <span
                      v-if="
                        !testcase.source_requirement_ids ||
                        testcase.source_requirement_ids.length === 0
                      "
                      class="no-requirements"
                    >
                      Không có yêu cầu
                    </span>
                  </div>
                </td>
                <td v-if="visibleColumns.last_executed" class="date-column">
                  <span class="last-executed">
                    {{ formatDate(testcase.executed_at) || 'Chưa bao giờ' }}
                  </span>
                </td>
                <td class="actions-column">
                  <div class="action-buttons">
                    <button
                      class="btn-icon success"
                      @click="executeTestcase(testcase._id)"
                      :title="testcase.status === 'in_progress' ? 'Đang thực hiện' : 'Chạy'"
                      :disabled="testcase.status === 'in_progress'"
                    >
                      <span class="material-symbols-outlined">
                        {{ testcase.status === 'in_progress' ? 'hourglass_empty' : 'play_arrow' }}
                      </span>
                    </button>
                    <button class="btn-icon" @click="viewTestcase(testcase)" title="Xem chi tiết">
                      <span class="material-symbols-outlined">visibility</span>
                    </button>
                    <button class="btn-icon" @click="editTestcase(testcase)" title="Sửa">
                      <span class="material-symbols-outlined">edit</span>
                    </button>
                    <button
                      class="btn-icon danger"
                      @click="deleteTestcase(testcase._id)"
                      title="Xoá"
                    >
                      <span class="material-symbols-outlined">delete</span>
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>

          <!-- Empty State -->
          <div v-if="testCases.length === 0" class="empty-state">
            <span class="material-symbols-outlined">playlist_remove</span>
            <h3>{{ hasActiveFilters ? 'Không tìm thấy test case' : 'Chưa có test case' }}</h3>
            <p v-if="hasActiveFilters">Hãy thử đổi bộ lọc hoặc từ khoá tìm kiếm.</p>
            <p v-else>
              Tạo test case đầu tiên hoặc sinh tự động từ yêu cầu.
            </p>
            <div class="empty-state-actions">
              <button class="btn-primary" @click="showGenerateModal = true">
                Sinh bằng AI
              </button>
              <button class="btn-secondary" @click="showCreateModal = true">Tạo thủ công</button>
            </div>
          </div>
        </div>

        <!-- Pagination -->
        <div v-if="testCases.length > 0" class="pagination">
          <div class="pagination-info">
            Hiển thị {{ pagination.startIndex + 1 }}–{{ pagination.endIndex }} /
            {{ testCases.length }} test case
          </div>
          <div class="pagination-controls">
            <button class="btn-icon" @click="previousPage" :disabled="pagination.currentPage === 1">
              <span class="material-symbols-outlined">chevron_left</span>
            </button>
            <div class="page-numbers">
              <button
                v-for="page in visiblePages"
                :key="page"
                class="page-number"
                :class="{ active: page === pagination.currentPage }"
                @click="goToPage(page)"
              >
                {{ page }}
              </button>
            </div>
            <button
              class="btn-icon"
              @click="nextPage"
              :disabled="pagination.currentPage === pagination.totalPages"
            >
              <span class="material-symbols-outlined">chevron_right</span>
            </button>
          </div>
          <div class="page-size-selector">
            <label for="pageSize">Hiển thị:</label>
            <select
              id="pageSize"
              v-model="pagination.pageSize"
              @change="handlePageSizeChange"
              class="page-size-select"
            >
              <option value="10">10</option>
              <option value="25">25</option>
              <option value="50">50</option>
              <option value="100">100</option>
            </select>
          </div>
        </div>

        <!-- Bulk Actions -->
        
      </div>
    </div>

    <!-- Generate Test Cases Modal -->
    <GenerateTestcaseModal
      v-if="showGenerateModal"
      :project-id="project._id"
      :version-id="selectedVersionId"
      :project="project"
      :requirements="requirements"
      :database-schema="databaseSchema"
      :initial-selected="generateInitial"
      @close="showGenerateModal = false; generateInitial = []"
      @generate="handleGenerateTestCases"
    />

    <!-- Create/Edit Test Case Modal -->
    <TestcaseFormModal
      v-if="showCreateModal || editingTestcase"
      :testcase="editingTestcase"
      :project-id="project._id"
      :version-id="selectedVersionId"
      :requirements="requirements"
      @close="closeModal"
      @save="handleSaveTestcase"
    />

    <!-- Test Case Details Modal -->
    <TestcaseDetailModal
      v-if="viewingTestcase"
      :testcase="viewingTestcase"
      :project-id="String(project?._id || '')"
      @close="viewingTestcase = null"
      @execute="executeTestcase(viewingTestcase._id)"
      @edit="editTestcase(viewingTestcase)"
      @history="historyTestcase = viewingTestcase"
    />

    <!-- Lịch sử chỉnh sửa: xem và khôi phục bản cũ -->
    <RevisionHistory
      :show="!!historyTestcase"
      :project-id="String(project?._id || '')"
      entity="testcase"
      :item="historyTestcase"
      @close="historyTestcase = null"
      @restore="restoreTestcaseRevision"
    />

    <!-- Execution Modal -->
    <TestcaseExecutionModal
      v-if="executingTestcase"
      :testcase="executingTestcase"
      @close="executingTestcase = null"
      @execute="handleExecuteTestcase"
    />

    <!-- Export Progress Modal -->
    <ExportProgressModal
      v-if="exportProgress.show"
      :progress="exportProgress"
      @cancel="cancelExport"
    />

    <!-- Sharing Modal -->
    <ProjectSharingModal
      v-if="showSharingModal"
      :project-id="project._id"
      @close="showSharingModal = false"
    />
  </div>
</template>

<script>
import { appConfirm } from '@/utils/dialog'
import { formatErrorForDisplay } from '@/utils/errorMessages'
import WorkhubBugBadge from '@/components/workhub/WorkhubBugBadge.vue'
import CoveragePanel from '@/components/testcase/CoveragePanel.vue'
import { ref, computed, onMounted, onUnmounted, watch, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useToast } from 'vue-toastification'
import GenerateTestcaseModal from '@/components/testcase/GenerateTestcaseModal.vue'
import TestcaseFormModal from '@/components/testcase/TestcaseFormModal.vue'
import TestcaseDetailModal from '@/components/testcase/TestcaseDetailModal.vue'
import RevisionHistory from '@/components/history/RevisionHistory.vue'
import TestcaseExecutionModal from '@/components/testcase/TestcaseExecutionModal.vue'
import ExportOptionsPanel from '@/components/testcase/ExportOptionsPanel.vue'
import ExportProgressModal from '@/components/testcase/ExportProgressModal.vue'
import ProjectSharingModal from '@/components/ProjectSharingModal.vue'
import { useActiveMembers } from '@/utils/useActiveMembers'
import { getProjectDetail, usecaseApi, getDatabasesByVersion } from '@/api/project'
import { testcaseApi } from '@/api/testcase'
import axiosClient from '@/utils/axiosClient'
import {
  saveSelectedVersion,
  getSelectedOrDefaultVersion,
  filterApprovedVersions,
  isOwner as checkIsOwner,
} from '@/utils/versionSync'
import eventBus from '@/utils/eventBus'
import { socket } from '@/utils/socket'

export default {
  name: 'TestcaseManagement',
  components: {
    WorkhubBugBadge,
    CoveragePanel,
    GenerateTestcaseModal,
    TestcaseFormModal,
    TestcaseDetailModal,
    RevisionHistory,
    TestcaseExecutionModal,
    ExportOptionsPanel,
    ExportProgressModal,
    ProjectSharingModal,
  },
  setup() {
    const route = useRoute()
    const router = useRouter()
    const toast = useToast()
    const { activeUsers, initSocketConnection, cleanupSocketConnection } = useActiveMembers()

    // Reactive data
    const project = ref({})
    const versions = ref([])
    const selectedVersionId = ref(null)
    const requirements = ref([])
    const databaseSchema = ref(null)
    const testCases = ref([])
    const loading = ref(false)
    const exportLoading = ref(false)
    const showExportPanel = ref(false)
    const showColumnMenu = ref(false)

    // Column visibility
    const columnOptions = [
      { key: 'type', label: 'Loại', required: false },
      { key: 'priority', label: 'Độ ưu tiên', required: false },
      { key: 'database_tables', label: 'Bảng dữ liệu', required: false },
      { key: 'requirements', label: 'Yêu cầu', required: false },
      { key: 'last_executed', label: 'Chạy lần cuối', required: false },
    ]

    const defaultVisibleColumns = {
      type: true,
      priority: true,
      database_tables: true,
      requirements: true,
      last_executed: true,
    }

    // Load column visibility function (must be defined before use)
    const loadColumnVisibility = () => {
      try {
        const saved = localStorage.getItem('testcaseColumnVisibility')
        if (saved) {
          const parsed = JSON.parse(saved)
          // Merge with defaults to ensure all keys exist
          return { ...defaultVisibleColumns, ...parsed }
        }
      } catch (error) {
        console.error('Error loading column visibility:', error)
      }
      return { ...defaultVisibleColumns }
    }

    const visibleColumns = ref(loadColumnVisibility())

    // UI states
    const showGenerateModal = ref(false)
    // Độ phủ use case (ma trận truy vết) và lọc danh sách theo một use case
    const showCoverage = ref(route.query.coverage === '1')
    const usecaseFilter = ref(null) // { keys: [_id, lineage_id…], name }
    // Test case "cần xem lại": use case nguồn đã đổi phần liên quan kiểm thử hoặc bị xoá (backend testcase/domain/review.ts)
    const reviewOnly = ref(route.query.review === '1')
    const reviewCount = computed(() => statsBase.value.filter((tc) => tc.review?.needed).length)
    const selectedNeedReview = computed(() => {
      const sel = new Set(selectedTestCases.value.map(String))
      return testCases.value.filter((tc) => sel.has(String(tc._id)) && tc.review?.needed).length
    })
    const markReviewed = async (ids) => {
      const list = (ids || []).map(String)
      if (!list.length) return
      try {
        const { data } = await testcaseApi.markTestcasesReviewed(project.value._id, list)
        const set = new Set(list)
        for (const arr of [testCases.value, statsBase.value]) {
          for (const tc of arr) if (set.has(String(tc._id)) && tc.review) tc.review = { ...tc.review, needed: false }
        }
        toast.success(`Đã đánh dấu xem lại ${data?.data?.cleared ?? list.length} test case`)
        if (reviewOnly.value && !reviewCount.value) reviewOnly.value = false
      } catch (err) {
        toast.error(err.response?.data?.message || 'Không đánh dấu được. Hãy thử lại.')
      }
    }
    const generateInitial = ref([])
    const ucKeys = (uc) => [uc._id, uc.id, uc.lineage_id].filter(Boolean).map(String)
    const filterByUsecase = (uc) => {
      usecaseFilter.value = { keys: ucKeys(uc), name: uc.name }
      pagination.value.currentPage = 1
    }
    const openGenerateFor = (ucId) => {
      generateInitial.value = [String(ucId)]
      showGenerateModal.value = true
    }
    const showCreateModal = ref(false)
    const editingTestcase = ref(null)
    const viewingTestcase = ref(null)
    const executingTestcase = ref(null)
    const showSharingModal = ref(false)

    // Filters and sorting
    const searchQuery = ref('')
    const statusFilter = ref('')
    const testTypeFilter = ref('')
    const priorityFilter = ref('')
    const sortBy = ref('title')
    const sortOrder = ref('asc')
    const selectedTestCases = ref([])
    const selectAll = ref(false)
    
    // Filter dropdown states
    const showStatusFilter = ref(false)
    const showTypeFilter = ref(false)
    const showPriorityFilter = ref(false)

    const showExportModal = ref(false)
    // Export progress
    const exportProgress = ref({
      show: false,
      title: '',
      progress: 0,
      status: 'idle',
    })

    // Pagination
    const pagination = ref({
      currentPage: 1,
      pageSize: 25,
      totalPages: 1,
      startIndex: 0,
      endIndex: 0,
    })

    // Computed properties
    const hasActiveFilters = computed(() => {
      return searchQuery.value || statusFilter.value || testTypeFilter.value || priorityFilter.value
    })

    const currentFilters = computed(() => ({
      test_type: testTypeFilter.value,
      status: statusFilter.value,
      priority: priorityFilter.value,
      versionId: selectedVersionId.value,
    }))

    // Ô thống kê luôn tính trên toàn bộ test case của phiên bản (lần tải gần nhất không lọc),
    // nên bấm ô "Đạt" để lọc thì các ô khác vẫn giữ số thật.
    const statsBase = ref([])
    const statistics = computed(() => {
      const list = statsBase.value
      const total = list.length
      const passed = list.filter((tc) => tc.status === 'passed').length
      const failed = list.filter((tc) => tc.status === 'failed').length
      const not_executed = list.filter((tc) => !tc.status || tc.status === 'not_executed').length
      const in_progress = list.filter((tc) => tc.status === 'in_progress').length
      const blocked = list.filter((tc) => tc.status === 'blocked').length
      const executed = passed + failed + blocked
      const passRate = executed ? Math.round((passed / executed) * 100) : 0

      return {
        total,
        passed,
        failed,
        not_executed,
        in_progress,
        blocked,
        executed,
        passRate,
      }
    })
    const pct = (n) => (statistics.value.total ? `${(n / statistics.value.total) * 100}%` : '0%')

    const coveragePercentage = computed(() => {
      if (requirements.value.length === 0) return 0

      const coveredRequirements = new Set()
      testCases.value.forEach((tc) => {
        if (tc.source_requirement_ids) {
          tc.source_requirement_ids.forEach((reqId) => coveredRequirements.add(reqId))
        }
      })

      return Math.round((coveredRequirements.size / requirements.value.length) * 100)
    })

    const sortedTestCases = computed(() => {
      let sorted = [...testCases.value]
      if (usecaseFilter.value) {
        const keys = new Set(usecaseFilter.value.keys)
        sorted = sorted.filter((tc) => (tc.source_requirement_ids ?? []).some((id) => keys.has(String(id))))
      }
      if (reviewOnly.value) sorted = sorted.filter((tc) => tc.review?.needed)

      // Apply sorting
      sorted.sort((a, b) => {
        let aValue = a[sortBy.value]
        let bValue = b[sortBy.value]

        // Handle special cases for priority sorting
        if (sortBy.value === 'priority') {
          const priorityOrder = { critical: 4, high: 3, medium: 2, low: 1 }
          aValue = priorityOrder[aValue] || 0
          bValue = priorityOrder[bValue] || 0
        }

        // Handle date sorting
        if (sortBy.value === 'executed_at') {
          aValue = aValue ? new Date(aValue).getTime() : 0
          bValue = bValue ? new Date(bValue).getTime() : 0
        }

        if (sortOrder.value === 'asc') {
          return aValue < bValue ? -1 : aValue > bValue ? 1 : 0
        } else {
          return aValue > bValue ? -1 : aValue < bValue ? 1 : 0
        }
      })

      return sorted
    })

    const paginatedTestCases = computed(() => {
      const startIndex = (pagination.value.currentPage - 1) * pagination.value.pageSize
      return sortedTestCases.value.slice(startIndex, startIndex + pagination.value.pageSize)
    })
    // Chỉ số trang (từ/đến/tổng trang) đi theo danh sách: tách khỏi computed để computed không ghi trạng thái.
    watchEffect(() => {
      const startIndex = (pagination.value.currentPage - 1) * pagination.value.pageSize
      pagination.value.startIndex = startIndex
      pagination.value.endIndex = Math.min(startIndex + pagination.value.pageSize, sortedTestCases.value.length)
      pagination.value.totalPages = Math.ceil(sortedTestCases.value.length / pagination.value.pageSize)
    })

    const visiblePages = computed(() => {
      const pages = []
      const totalPages = pagination.value.totalPages
      const currentPage = pagination.value.currentPage

      if (totalPages <= 7) {
        for (let i = 1; i <= totalPages; i++) {
          pages.push(i)
        }
      } else {
        if (currentPage <= 4) {
          for (let i = 1; i <= 5; i++) {
            pages.push(i)
          }
          pages.push('...')
          pages.push(totalPages)
        } else if (currentPage >= totalPages - 3) {
          pages.push(1)
          pages.push('...')
          for (let i = totalPages - 4; i <= totalPages; i++) {
            pages.push(i)
          }
        } else {
          pages.push(1)
          pages.push('...')
          for (let i = currentPage - 1; i <= currentPage + 1; i++) {
            pages.push(i)
          }
          pages.push('...')
          pages.push(totalPages)
        }
      }

      return pages
    })

    // Methods
    const getStatusIcon = (status) => {
      const statusIcons = {
        passed: 'check_circle',
        failed: 'cancel',
        blocked: 'block',
        not_executed: 'schedule',
        in_progress: 'hourglass_empty',
      }
      return statusIcons[status] || 'schedule'
    }

    const getTestcaseIndex = (index) => {
      const startIndex = (pagination.value.currentPage - 1) * pagination.value.pageSize
      return startIndex + index + 1
    }

    const fetchProjectData = async () => {
      try {
        const projectId = route.params.id
        if (!projectId) {
          toast.error('Cần mã dự án')
          return
        }

        const { data } = await getProjectDetail(projectId)
        const result = data.data || data
        project.value = result.project || {}
        // Lọc bỏ version tạm thời, chỉ giữ version đã được approve
        const allVersions = result.versions || []
        versions.value = filterApprovedVersions(allVersions)

        // Sử dụng version sync utility
        const currentVersionId = result.current_version?._id
        if (!selectedVersionId.value) {
          selectedVersionId.value = getSelectedOrDefaultVersion(
            projectId,
            versions.value,
            currentVersionId
          )
          
          if (selectedVersionId.value) {
            saveSelectedVersion(projectId, selectedVersionId.value)
          }
        }

        if (project.value._id) {
          initSocketConnection(project.value._id)
        }
      } catch (error) {
        console.error('Error fetching project:', error)
        toast.error('Không tải được dữ liệu dự án')
      }
    }

    const fetchRequirements = async () => {
      if (!selectedVersionId.value) return

      try {
        const { data } = await usecaseApi.getUsecases(selectedVersionId.value)
        requirements.value = data.data || data || []
      } catch (error) {
        console.error('Error fetching requirements:', error)
        requirements.value = []
      }
    }

    const fetchDatabaseSchema = async () => {
      if (!selectedVersionId.value) return

      try {
        const { data } = await getDatabasesByVersion(selectedVersionId.value)
        if (data?.data?.[0]) {
          databaseSchema.value = data.data[0]
        } else if (data?.[0]) {
          databaseSchema.value = data[0]
        } else {
          databaseSchema.value = null
        }
      } catch (error) {
        console.error('Error fetching database schema:', error)
        databaseSchema.value = null
      }
    }

    const loadTestCases = async () => {
      if (!project.value._id) return

      loading.value = true
      try {
        const params = {
          versionId: selectedVersionId.value,
          status: statusFilter.value || undefined,
          test_type: testTypeFilter.value || undefined,
          priority: priorityFilter.value || undefined,
          search: searchQuery.value || undefined, // Thêm search parameter
        }

        // Sử dụng hàm getTestCasesByProject thông thường (vì đã hỗ trợ search)
        const { data } = await testcaseApi.getTestCasesByProject(project.value._id, params)
        testCases.value = data.data || data || []
        if (!hasActiveFilters.value) statsBase.value = testCases.value
        else {
          testcaseApi
            .getTestCasesByProject(project.value._id, { versionId: selectedVersionId.value })
            .then(({ data: all }) => (statsBase.value = all.data || all || []))
            .catch(() => {})
        }
        openFromQuery()

        // Reset selection and pagination
        selectedTestCases.value = []
        selectAll.value = false
        pagination.value.currentPage = 1
      } catch (error) {
        console.error('Error loading test cases:', error)
        toast.error('Không tải được test case')
        testCases.value = []
      } finally {
        loading.value = false
      }
    }

    // Export Methods
    const handleExport = async (exportConfig) => {
      exportLoading.value = true
      exportProgress.value = {
        show: true,
        title: exportConfig.title,
        progress: 0,
        status: 'preparing',
      }

      try {
        exportProgress.value.status = 'exporting'
        exportProgress.value.progress = 30

        // Check if custom sheets and fields are provided
        if (exportConfig.sheets && exportConfig.fields) {
          // Custom export with sheets and fields - use POST request
          const response = await axiosClient.post(
            `/api/testcases/projects/${project.value._id}/export-excel`,
            {
              versionId: exportConfig.options.versionId,
              sheets: exportConfig.sheets,
              fields: exportConfig.fields,
              ...exportConfig.options,
            },
            {
              responseType: 'blob',
            }
          )

          // Download the file
          const url = window.URL.createObjectURL(new Blob([response.data]))
          const link = document.createElement('a')
          link.href = url
          link.setAttribute('download', `testcases-${project.value._id}-${Date.now()}.xlsx`)
          document.body.appendChild(link)
          link.click()
          link.remove()
          window.URL.revokeObjectURL(url)
        } else {
          // Default export - use GET request
          const exportParams = {
            ...exportConfig.options,
          }

          // Handle different selection modes
          if (exportConfig.selectionMode === 'selected' && exportConfig.options.testCaseIds) {
            exportParams.testCaseIds = exportConfig.options.testCaseIds
          } else if (exportConfig.selectionMode === 'usecase' && exportConfig.options.requirementIds) {
            exportParams.requirementIds = exportConfig.options.requirementIds
          }

          await testcaseApi.handleExcelExport(
            testcaseApi.exportTestCasesToExcel,
            project.value._id,
            exportParams,
            `testcases-${project.value._id}-${Date.now()}.xlsx`
          )
        }

        exportProgress.value.progress = 100
        exportProgress.value.status = 'completed'

        toast.success(`Đã xuất ${exportConfig.title}`)
        showExportModal.value = false

        // Auto-close progress modal after 2 seconds
        setTimeout(() => {
          exportProgress.value.show = false
        }, 2000)
      } catch (error) {
        console.error('Export error:', error)
        exportProgress.value.status = 'error'
        toast.error(formatErrorForDisplay(error, 'Không xuất được test case. Vui lòng thử lại.'))
      } finally {
        exportLoading.value = false
      }
    }

    const cancelExport = () => {
      exportProgress.value.show = false
      exportLoading.value = false
      toast.info('Đã huỷ xuất')
    }

    const formatTestCaseTitle = (testcase) => {
      const existingFormatRegex = /^\[.*\] - .* - .*/
      if (existingFormatRegex.test(testcase.title)) {
        return testcase.title
      }

      const requirementIds = testcase.source_requirement_ids || []

      if (requirementIds.length === 0) {
        return testcase.title || 'Test case chưa đặt tên'
      }

      const firstReqId = requirementIds[0]
      const requirementName = getRequirementName(firstReqId)
      const baseTitle = testcase.title || 'Kịch bản kiểm thử'

      // Show requirement name instead of ID
      return requirementName ? `${requirementName} - ${baseTitle}` : baseTitle
    }

    const getRequirementName = (requirementId) => {
      // Support both _id and id for backward compatibility
      const searchId = String(requirementId || '').toLowerCase()
      const requirement = requirements.value.find((req) => ucKeys(req).some((k) => k.toLowerCase() === searchId))
      return requirement?.name || 'Yêu cầu không rõ'
    }

    const handleGenerateTestCases = async () => {
      // ✅ MỚI: Test cases đã được save vào DB từ backend, chỉ cần refresh
      
      // Đóng modal trước khi refresh để UX mượt hơn
      showGenerateModal.value = false
      
      // Refresh test cases list (đã có loading state trong loadTestCases)
      await loadTestCases()
    }

    // const formatGeneratedTestCaseTitle = (testcase) => {
    //   const requirementIds = testcase.source_requirement_ids || []

    //   if (requirementIds.length === 0) {
    //     return testcase.title || 'Generated Test Case'
    //   }

    //   const firstReqId = requirementIds[0]
    //   const requirementName = getRequirementName(firstReqId)
    //   const testScenario = testcase.title || 'Test Scenario'

    //   return `[${firstReqId}] - ${requirementName} - ${testScenario}`
    // }

    const handleSaveTestcase = async (testcaseData) => {
      try {
        if (editingTestcase.value) {
          // mốc của bản đang mở: người khác đã lưu sau đó thì máy chủ trả 409 thay vì ghi đè
          const base = editingTestcase.value.updatedAt
          await testcaseApi.updateTestCase(editingTestcase.value._id, base ? { ...testcaseData, base_updated_at: base } : testcaseData)
          toast.success('Đã cập nhật test case')
        } else {
          await testcaseApi.saveTestCases(project.value._id, selectedVersionId.value, {
            testCases: [testcaseData],
          })
          toast.success('Đã tạo test case')
        }
        await loadTestCases()
        closeModal()
      } catch (error) {
        console.error('Error saving test case:', error)
        if (error.response?.status === 409) {
          toast.error(error.response.data?.message || 'Test case đã được người khác sửa. Hãy tải lại rồi sửa lại.')
          await loadTestCases()
          closeModal()
          return
        }
        const errorMessage = formatErrorForDisplay(error, 'Đã có lỗi xảy ra')
        toast.error(`Lưu test case thất bại: ${errorMessage}`)
      }
    }

    const executeTestcase = (testcaseId) => {
      const testcase = testCases.value.find((tc) => tc._id === testcaseId)
      if (testcase) {
        executingTestcase.value = testcase
      } else {
        toast.error('Không tìm thấy test case')
      }
    }

    const handleExecuteTestcase = async (executionData) => {
      if (!executingTestcase.value) {
        toast.error('Chưa chọn test case để chạy')
        return
      }

      try {
        await testcaseApi.executeTestCase(executingTestcase.value._id, executionData)
        // toast.success('Đã chạy test case')
        await loadTestCases()
        executingTestcase.value = null
      } catch (error) {
        console.error('Error executing test case:', error)
        const errorMessage = formatErrorForDisplay(error, 'Đã có lỗi xảy ra')
        toast.error(`Chạy test case thất bại: ${errorMessage}`)
      }
    }

    const bulkExecute = async (status) => {
      if (selectedTestCases.value.length === 0) {
        toast.warning('Chưa chọn test case')
        return
      }

      try {
        await testcaseApi.bulkExecuteTestCases(project.value._id, {
          testCaseIds: selectedTestCases.value,
          executionData: { status },
        })
        toast.success(`Đã đánh dấu ${selectedTestCases.value.length} test case là ${status}`)
        selectedTestCases.value = []
        selectAll.value = false
        await loadTestCases()
      } catch (error) {
        console.error('Error bulk executing:', error)
        const errorMessage = formatErrorForDisplay(error, 'Đã có lỗi xảy ra')
        toast.error(`Cập nhật test case thất bại: ${errorMessage}`)
      }
    }

    const bulkDelete = async () => {
      if (selectedTestCases.value.length === 0) {
        toast.warning('Chưa chọn test case')
        return
      }

      if (
        !await appConfirm(`Bạn có chắc muốn xoá ${selectedTestCases.value.length} test case?`)
      ) {
        return
      }

      try {
        await testcaseApi.bulkDeleteTestCases(project.value._id, {
          testCaseIds: selectedTestCases.value,
        })
        toast.success(`Đã xoá ${selectedTestCases.value.length} test case`)
        selectedTestCases.value = []
        selectAll.value = false
        await loadTestCases()
      } catch (error) {
        console.error('Error bulk deleting:', error)
        const errorMessage = formatErrorForDisplay(error, 'Đã có lỗi xảy ra')
        toast.error(`Xoá test case thất bại: ${errorMessage}`)
      }
    }

    const clearSelection = () => {
      selectedTestCases.value = []
      selectAll.value = false
    }

    const deleteTestcase = async (testcaseId) => {
      if (!await appConfirm('Bạn có chắc muốn xoá test case này?')) {
        return
      }

      try {
        await testcaseApi.deleteTestCase(testcaseId)
        toast.success('Đã xoá test case')
        await loadTestCases()
      } catch (error) {
        console.error('Error deleting test case:', error)
        const errorMessage = formatErrorForDisplay(error, 'Đã có lỗi xảy ra')
        toast.error(`Xoá test case thất bại: ${errorMessage}`)
      }
    }

    // Mở thẳng chi tiết: /project/:id/testcases?open=<_id> (bảng lệnh Ctrl+K dùng đường này).
    const openFromQuery = async () => {
      const id = route.query.open
      if (!id || !project.value?._id) return
      let tc = testCases.value.find((t) => String(t._id) === String(id))
      // đang lọc nên không có trong danh sách: lấy riêng
      if (!tc) tc = await testcaseApi.getTestCaseById(id).then(({ data }) => data?.data ?? data).catch(() => null)
      if (!tc?._id) return
      viewingTestcase.value = tc
      const { open, ...rest } = route.query // eslint-disable-line no-unused-vars
      router.replace({ query: rest })
    }
    watch(() => route.query.open, openFromQuery)

    const historyTestcase = ref(null)
    // Khôi phục bản cũ: gửi lại nội dung cũ qua đường sửa thường (bản đã chốt → bản nháp, mốc để phát hiện xung đột)
    const restoreTestcaseRevision = async (snapshot) => {
      const tc = historyTestcase.value
      if (!tc?._id) return
      historyTestcase.value = null
      viewingTestcase.value = null
      try {
        await testcaseApi.updateTestCase(tc._id, { ...snapshot, ...(tc.updatedAt ? { base_updated_at: tc.updatedAt } : {}) })
        toast.success('Đã khôi phục test case')
      } catch (error) {
        toast.error(error.response?.data?.message || formatErrorForDisplay(error, 'Không khôi phục được test case'))
      }
      await loadTestCases()
    }

    const viewTestcase = (testcase) => {
      viewingTestcase.value = testcase
    }

    const editTestcase = (testcase) => {
      editingTestcase.value = testcase
    }

    const closeModal = () => {
      showCreateModal.value = false
      editingTestcase.value = null
    }

    const clearFilters = () => {
      searchQuery.value = ''
      statusFilter.value = ''
      testTypeFilter.value = ''
      priorityFilter.value = ''
      showStatusFilter.value = false
      showTypeFilter.value = false
      showPriorityFilter.value = false
    }
    
    // Filter dropdown methods
    const toggleStatusFilter = () => {
      showStatusFilter.value = !showStatusFilter.value
      showTypeFilter.value = false
      showPriorityFilter.value = false
    }
    const toggleTypeFilter = () => {
      showTypeFilter.value = !showTypeFilter.value
      showStatusFilter.value = false
      showPriorityFilter.value = false
    }
    const togglePriorityFilter = () => {
      showPriorityFilter.value = !showPriorityFilter.value
      showStatusFilter.value = false
      showTypeFilter.value = false
    }
    const setStatusFilter = (value) => {
      statusFilter.value = value
      showStatusFilter.value = false
      loadTestCases()
    }
    const setTypeFilter = (value) => {
      testTypeFilter.value = value
      showTypeFilter.value = false
      loadTestCases()
    }
    const setPriorityFilter = (value) => {
      priorityFilter.value = value
      showPriorityFilter.value = false
      loadTestCases()
    }
    const getStatusFilterLabel = () => {
      if (statusFilter.value === '') return 'Tất cả trạng thái'
      const labels = {
        passed: 'Đạt',
        failed: 'Thất bại',
        blocked: 'Bị chặn',
        not_executed: 'Chưa chạy',
        in_progress: 'Đang thực hiện',
      }
      return labels[statusFilter.value] || 'Tất cả trạng thái'
    }
    const getTypeFilterLabel = () => {
      if (testTypeFilter.value === '') return 'Tất cả loại'
      const labels = { unit: 'Đơn vị', integration: 'Tích hợp', api: 'API', ui: 'UI', performance: 'Hiệu năng', security: 'Bảo mật' }
      return labels[testTypeFilter.value] || testTypeFilter.value
    }
    const getPriorityFilterLabel = () => {
      if (priorityFilter.value === '') return 'Tất cả mức ưu tiên'
      return priorityFilter.value.charAt(0).toUpperCase() + priorityFilter.value.slice(1)
    }
    const handleClickOutsideFilters = (event) => {
      if (!event.target.closest('.filter-icon-wrapper')) {
        showStatusFilter.value = false
        showTypeFilter.value = false
        showPriorityFilter.value = false
      }
    }

    const handleSearch = () => {
      clearTimeout(window.searchTimeout)
      window.searchTimeout = setTimeout(() => {
        // Lưu reference đến input trước khi search
        const searchInput = document.querySelector('.search-input')

        pagination.value.currentPage = 1
        loadTestCases().finally(() => {
          // Khôi phục focus sau khi search hoàn thành
          if (searchInput) {
            searchInput.focus()
          }
        })
      }, 500)
    }

    const toggleSelectAll = () => {
      if (selectAll.value) {
        selectedTestCases.value = paginatedTestCases.value.map((tc) => tc._id)
      } else {
        selectedTestCases.value = []
      }
    }

    const setSort = (field) => {
      if (sortBy.value === field) {
        sortOrder.value = sortOrder.value === 'asc' ? 'desc' : 'asc'
      } else {
        sortBy.value = field
        sortOrder.value = 'asc'
      }
    }

    const goToPage = (page) => {
      if (page !== '...') {
        pagination.value.currentPage = page
      }
    }

    const previousPage = () => {
      if (pagination.value.currentPage > 1) {
        pagination.value.currentPage--
      }
    }

    const nextPage = () => {
      if (pagination.value.currentPage < pagination.value.totalPages) {
        pagination.value.currentPage++
      }
    }

    const handlePageSizeChange = () => {
      pagination.value.currentPage = 1
    }

    const handleVersionSelect = (versionId) => {
      // Chỉ Owner mới được phép select version
      if (!checkIsOwner(project.value)) {
        toast.warning('Chỉ chủ dự án mới được chuyển phiên bản')
        return
      }
      
      const oldVersionId = selectedVersionId.value
      selectedVersionId.value = versionId
      // Lưu vào localStorage để đồng bộ
      saveSelectedVersion(project.value._id, versionId)
      
      // Emit socket event để các thành viên khác biết version đã được switch
      if (socket && socket.connected) {
        const userId = localStorage.getItem('userId')
        socket.emit('version_event', {
          type: 'VERSION_SWITCHED',
          projectId: project.value._id,
          userId: userId,
          toVersionId: versionId,
          fromVersionId: oldVersionId,
          timestamp: new Date(),
        })
      }
      
      loadAllData()
    }

    const handleVersionEvent = (event) => {
      const currentUserId = localStorage.getItem('userId')
      if (event.userId === currentUserId) return

      switch (event.type) {
        case 'VERSION_SWITCHED':
          handleRemoteVersionSwitched(event)
          break
        case 'VERSION_CREATED':
          handleRemoteVersionCreated(event)
          break
      }
    }

    const handleRemoteVersionSwitched = async (event) => {
      if (event.projectId !== project.value._id) return
      selectedVersionId.value = event.toVersionId
      saveSelectedVersion(project.value._id, event.toVersionId)
      await loadAllData()
      const version = versions.value.find((v) => v._id === event.toVersionId)
      if (version) {
        toast.info(`Đã chuyển sang phiên bản: ${version.version_number || event.toVersionId}`)
      }
    }

    const handleRemoteVersionCreated = async (event) => {
      if (event.projectId !== project.value._id) return
      await fetchProjectData()
      if (event.version && (event.version.version_temporary === false || event.version.version_temporary === undefined)) {
        const exists = versions.value.find((v) => v._id === event.version._id)
        if (!exists) {
          versions.value.push(event.version)
        }
        selectedVersionId.value = event.version._id
        saveSelectedVersion(project.value._id, event.version._id)
        await loadAllData()
        toast.info(`Đã tạo phiên bản mới: ${event.version.version_number || event.version._id}`)
      }
    }

    /**
     * Xử lý khi version được approve thành công từ PreviewModal
     */
    const handleVersionApproved = async (event) => {
      // Chỉ xử lý nếu là project hiện tại
      if (!event || event.projectId !== project.value._id) {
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
        await fetchProjectData()

        // Đảm bảo version mới có trong danh sách (thêm vào nếu chưa có)
        let newVersionObj = versions.value.find((v) => v._id === versionId)
        
        if (!newVersionObj) {
          // Nếu chưa có trong danh sách, thử fetch lại một lần nữa
          await new Promise((resolve) => setTimeout(resolve, 500))
          await fetchProjectData()
          newVersionObj = versions.value.find((v) => v._id === versionId)
        }

        // Nếu vẫn chưa có và có version object từ event, thêm vào
        if (!newVersionObj && version) {
          // Chỉ thêm nếu version đã được approve (version_temporary = false)
          if (version.version_temporary === false || version.version_temporary === undefined) {
            versions.value.push(version)
            newVersionObj = version
          }
        }

        // Force set selectedVersionId ngay cả khi chưa có trong danh sách
        // Vì version đã được approve rồi, nên chắc chắn sẽ có
        selectedVersionId.value = versionId

        // Lưu vào localStorage để đồng bộ với các trang khác
        saveSelectedVersion(project.value._id, versionId)

        // Refresh all data với version mới
        await loadAllData()

        // Thông báo cho user
        toast.success(`Đã chuyển sang phiên bản đã duyệt: ${newVersion || versionId}`)
      } catch (error) {
        console.error('❌ Error handling version-approved event:', error)
        toast.error('Không chuyển được sang phiên bản đã duyệt')
      }
    }

    const navigateToUsecase = () => {
      if (project.value._id) {
        router.push({ name: 'Editor', params: { id: project.value._id } })
      }
    }

    const navigateToLog = () => {
      if (project.value._id) {
        router.push({ name: 'OutputManagement', params: { id: project.value._id } })
      }
    }

    const goBack = () => {
      router.push('/dashboard')
    }

    const formatDate = (dateString) => {
      if (!dateString) return null
      try {
        return new Date(dateString).toLocaleDateString('vi-VN', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        })
      } catch {
        return 'Ngày không hợp lệ'
      }
    }

    const openExportModal = () => {
      if (!project.value._id) {
        toast.warning('Vui lòng chờ tải xong dữ liệu dự án')
        return
      }
      showExportModal.value = true
    }

    // Column visibility methods
    const saveColumnVisibility = () => {
      try {
        localStorage.setItem('testcaseColumnVisibility', JSON.stringify(visibleColumns.value))
      } catch (error) {
        console.error('Error saving column visibility:', error)
      }
    }

    const toggleColumn = (columnKey) => {
      // Ensure the key exists, default to true if not set
      if (visibleColumns.value[columnKey] === undefined) {
        visibleColumns.value[columnKey] = true
      }
      visibleColumns.value[columnKey] = !visibleColumns.value[columnKey]
      saveColumnVisibility()
    }

    const resetColumns = () => {
      visibleColumns.value = { ...defaultVisibleColumns }
      saveColumnVisibility()
      toast.info('Đã đặt lại hiển thị cột')
    }

    const loadAllData = async () => {
      loading.value = true
      try {
        await fetchProjectData()
        await fetchRequirements()
        await fetchDatabaseSchema()
        await loadTestCases()
      } catch (error) {
        console.error('Error loading data:', error)
        toast.error('Không tải được dữ liệu dự án')
      } finally {
        loading.value = false
      }
    }

    // Close column menu when clicking outside
    const handleClickOutsideColumnMenu = (event) => {
      if (showColumnMenu.value && !event.target.closest('.column-visibility-menu')) {
        showColumnMenu.value = false
      }
    }

    // ✅ Handle testcase socket events để tự refresh khi có testcase mới
    const handleTestcaseEvent = (event) => {
      
      // Chỉ xử lý nếu cùng versionId
      if (event.versionId && event.versionId !== selectedVersionId.value) {
        return
      }
      
      // Nếu testcase generation hoàn thành (completed hoặc DONE), refresh list
      if (event.type === 'TESTCASE_PROGRESS') {
        // ✅ QUAN TRỌNG: Refresh data khi có shouldRefresh flag hoặc khi hoàn thành
        const shouldRefresh = event.shouldRefresh === true;
        const isCompleted = event.stage === 'completed' || 
                           event.agentState === 'DONE' || 
                           (!event.isProcessing && event.progress >= 100) ||
                           (event.message && event.message.includes('Hoàn thành'))
        
        if (shouldRefresh || isCompleted) {
          // Delay một chút để đảm bảo backend đã save xong
          setTimeout(() => {
            loadTestCases()
          }, shouldRefresh ? 500 : 1500) // Nếu có shouldRefresh flag, refresh nhanh hơn
        }
      } else if (event.type === 'ESTIMATE_RECEIVED') {
        // Khi nhận estimate, không cần refresh nhưng có thể log
      }
    }

    // Lifecycle
    onMounted(async () => {
      await loadAllData()
      
      // Listen for version-approved event from PreviewModal
      eventBus.on('version-approved', handleVersionApproved)
      
      // Init version socket listeners
      if (project.value._id && socket) {
        if (socket.connected) {
          socket.emit('join_project', project.value._id)
        }
        socket.on('version_event', handleVersionEvent)
        // ✅ Thêm listener cho testcase events
        socket.on('testcase_event', handleTestcaseEvent)
      }

      // Add click outside listener for column menu
      document.addEventListener('click', handleClickOutsideColumnMenu)
      // Add click outside listener for filter dropdowns
      document.addEventListener('click', handleClickOutsideFilters)
    })

    onUnmounted(() => {
      cleanupSocketConnection()
      
      // Remove event listener
      eventBus.off('version-approved', handleVersionApproved)
      
      // Cleanup version socket listeners
      if (socket) {
        socket.off('version_event', handleVersionEvent)
        // ✅ Cleanup testcase event listener
        socket.off('testcase_event', handleTestcaseEvent)
      }

      // Remove click outside listener
      document.removeEventListener('click', handleClickOutsideColumnMenu)
      document.removeEventListener('click', handleClickOutsideFilters)
    })

    // Watchers
    watch(
      () => route.params.id,
      async (newId) => {
        if (newId) {
          await loadAllData()
        }
      }
    )

    watch(
      () => selectedVersionId.value,
      (newVersionId) => {
        if (newVersionId) {
          fetchRequirements()
          fetchDatabaseSchema()
          loadTestCases()
        }
      }
    )

    watch(requirements, (list) => {
      const { usecase, generateFor, ...rest } = route.query
      if (!list.length || (!usecase && !generateFor)) return
      const uc = list.find((r) => ucKeys(r).includes(String(usecase || generateFor)))
      if (uc && usecase) filterByUsecase(uc)
      if (uc && generateFor) openGenerateFor(String(uc._id))
      router.replace({ query: rest })
    })

    watch(selectedTestCases, (newSelection) => {
      selectAll.value =
        newSelection.length > 0 && newSelection.length === paginatedTestCases.value.length
    })

    return {
      // Độ phủ use case
      showCoverage,
      usecaseFilter,
      reviewOnly,
      reviewCount,
      selectedNeedReview,
      markReviewed,
      generateInitial,
      filterByUsecase,
      openGenerateFor,
      statsBase,
      route,
      // Data
      project,
      versions,
      selectedVersionId,
      requirements,
      databaseSchema,
      testCases,
      loading,
      exportLoading,
      activeUsers,
      showExportPanel,

      // UI states
      showGenerateModal,
      showCreateModal,
      editingTestcase,
      viewingTestcase,
      executingTestcase,
      showSharingModal,

      // Filters and selection
      searchQuery,
      statusFilter,
      testTypeFilter,
      priorityFilter,
      sortBy,
      sortOrder,
      selectedTestCases,
      selectAll,
      showStatusFilter,
      showTypeFilter,
      showPriorityFilter,

      // Export
      exportProgress,
      currentFilters,

      // Pagination
      pagination,
      paginatedTestCases,
      visiblePages,

      // Computed
      statistics,
      pct,
      hasActiveFilters,
      coveragePercentage,

      //Export
      showExportModal,

      // Column visibility
      showColumnMenu,
      visibleColumns,
      columnOptions,

      // Methods
      handleVersionSelect,
      navigateToUsecase,
      navigateToLog,
      goBack,
      handleGenerateTestCases,
      handleSaveTestcase,
      executeTestcase,
      handleExecuteTestcase,
      bulkExecute,
      bulkDelete,
      clearSelection,
      deleteTestcase,
      viewTestcase,
      historyTestcase,
      restoreTestcaseRevision,
      editTestcase,
      closeModal,
      loadTestCases,
      clearFilters,
      handleSearch,
      toggleSelectAll,
      toggleStatusFilter,
      toggleTypeFilter,
      togglePriorityFilter,
      setStatusFilter,
      setTypeFilter,
      setPriorityFilter,
      getStatusFilterLabel,
      getTypeFilterLabel,
      getPriorityFilterLabel,
      handleClickOutsideFilters,
      setSort,
      goToPage,
      previousPage,
      nextPage,
      handlePageSizeChange,
      handleExport,
      cancelExport,
      formatDate,
      formatTestCaseTitle,
      getRequirementName,
      getStatusIcon,
      getTestcaseIndex,
      toggleColumn,
      resetColumns,
      openExportModal,
      handleTestcaseEvent, // ✅ Export handleTestcaseEvent để có thể cleanup
    }
  },
}
</script>

<style scoped src="./TestcaseManagement.css"></style>
