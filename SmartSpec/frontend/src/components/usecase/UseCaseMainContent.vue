<template>
  <div class="main-content">
    <div class="usecase-area">
      <!-- Statistics Cards (ẩn khi dự án chưa có use case: phần hướng dẫn bắt đầu thay chỗ) -->
      <div v-if="loading || useCases.length > 0" class="stats-grid">
        <div class="stat-card total">
          <div class="stat-icon">
            <span class="material-symbols-outlined">list_alt</span>
          </div>
          <div class="stat-info">
            <h3>{{ useCases.length }}</h3>
            <p>Tổng số use case</p>
          </div>
        </div>
        <div class="stat-card roles">
          <div class="stat-icon">
            <span class="material-symbols-outlined">groups</span>
          </div>
          <div class="stat-info">
            <h3>{{ Object.keys(groupedUseCases).length }}</h3>
            <p>Vai trò</p>
          </div>
        </div>
        <div class="stat-card high-priority">
          <div class="stat-icon">
            <span class="material-symbols-outlined">priority_high</span>
          </div>
          <div class="stat-info">
            <h3>{{ highPriorityCount }}</h3>
            <p>Ưu tiên cao</p>
          </div>
        </div>
        <!-- <div class="stat-card completed">
          <div class="stat-icon">
            <span class="material-symbols-outlined">check_circle</span>
          </div>
          <div class="stat-info">
            <h3>{{ completedCount }}</h3>
            <p>Hoàn thành</p>
          </div>
        </div> -->
      </div>

      <!-- Action Buttons -->
      <div v-if="loading || useCases.length > 0" class="header-actions">
        <button class="btn-primary" @click="showAddUsecaseModal">
          <span class="material-symbols-outlined">add</span>
          Thêm use case
        </button>
        <button
          class="btn-secondary"
          @click="$emit('find-conflicts')"
          :disabled="isFindingConflicts"
        >
          <span v-if="isFindingConflicts" class="button-spinner-small"></span>
          <span v-else class="material-symbols-outlined">rule</span>
          {{ isFindingConflicts ? 'Đang quét…' : 'Quét trùng lặp' }}
        </button>
        <button class="btn-secondary" @click="showQuality = true" :disabled="!versionId">
          <span class="material-symbols-outlined">fact_check</span>
          Kiểm tra đặc tả
        </button>
        <button class="btn-secondary" @click="showExportModal">
          <span class="material-symbols-outlined">download</span>
          Xuất
        </button>
      </div>

      <!-- Loading State -->
      <div v-if="loading" class="loading-state">
        <div class="spinner"></div>
        <p>Đang tải use case...</p>
      </div>

      <!-- Empty State -->
      <div v-else-if="useCases.length === 0" class="empty-state getting-started">
        <div class="empty-icon">
          <span class="material-symbols-outlined">rocket_launch</span>
        </div>
        <h3>Bắt đầu đặc tả dự án</h3>
        <p>Đưa tài liệu yêu cầu vào, AI sẽ phân tích và viết use case cho bạn. Từ use case, bạn sinh tiếp test case, cơ sở dữ liệu và sơ đồ UML.</p>
        <ol class="gs-steps">
          <li><span class="gs-num">1</span><div><b>Thêm đầu vào</b><small>Tệp PDF, DOCX, ảnh, ghi âm hoặc đoạn văn mô tả yêu cầu</small></div></li>
          <li><span class="gs-num">2</span><div><b>Phân tích bằng AI</b><small>AI đọc đầu vào và tạo danh sách use case, bạn duyệt và chỉnh lại</small></div></li>
          <li><span class="gs-num">3</span><div><b>Sinh tài liệu tiếp theo</b><small>Test case, cơ sở dữ liệu, UML ở các tab phía trên</small></div></li>
        </ol>
        <div class="gs-actions">
          <button class="btn-primary" @click="$emit('add-input')">
            <span class="material-symbols-outlined">upload_file</span>
            Thêm đầu vào
          </button>
          <button class="btn-secondary" @click="showAddUsecaseModal">
            <span class="material-symbols-outlined">edit</span>
            Tự viết use case
          </button>
        </div>
      </div>

      <!-- Use Cases Content -->
      <div v-else class="usecase-content">
        <!-- Search and Filter Bar -->
        <div class="toolbar">
          <div class="search-box">
            <span class="material-symbols-outlined">search</span>
            <input
              v-model="searchQuery"
              type="text"
              placeholder="Tìm use case theo tên, mục tiêu hoặc ID..."
              class="search-input"
            />
          </div>
          <div class="toolbar-right">
            <div class="filter-options">
              <div class="filter-icon-wrapper">
                <button 
                  class="filter-icon-btn" 
                  @click.stop="toggleRoleFilter"
                  :title="getRoleFilterLabel()"
                >
                  <span class="material-symbols-outlined">groups</span>
                </button>
                <div 
                  v-if="showRoleFilter" 
                  class="filter-dropdown-menu"
                  @click.stop
                >
                  <button 
                    class="filter-option" 
                    :class="{ active: roleFilter === '' }"
                    @click="setRoleFilter('')"
                  >
                    <span class="material-symbols-outlined">filter_alt_off</span>
                    Tất cả vai trò
                  </button>
                  <button 
                    v-for="role in availableRoles" 
                    :key="role"
                    class="filter-option" 
                    :class="{ active: roleFilter === role }"
                    @click="setRoleFilter(role)"
                  >
                    <span class="material-symbols-outlined">person</span>
                    {{ role }}
                  </button>
                </div>
              </div>
              <div class="filter-icon-wrapper">
                <button 
                  class="filter-icon-btn" 
                  @click.stop="togglePriorityFilter"
                  :title="getPriorityFilterLabel()"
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
                    :class="{ active: priorityFilter === 'high' }"
                    @click="setPriorityFilter('high')"
                  >
                    <span class="material-symbols-outlined">error</span>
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
            </div>
            <!-- View Mode Selector -->
            <div class="view-mode-selector">
              <button
                class="view-mode-btn"
                :class="{ active: viewMode === 'table' }"
                @click="viewMode = 'table'"
                title="Dạng bảng"
              >
                <span class="material-symbols-outlined">table_rows</span>
              </button>
              <button
                class="view-mode-btn"
                :class="{ active: viewMode === 'grouped' }"
                @click="viewMode = 'grouped'"
                title="Nhóm theo vai trò"
              >
                <span class="material-symbols-outlined">view_list</span>
              </button>
              <button
                class="view-mode-btn"
                :class="{ active: viewMode === 'grid' }"
                @click="viewMode = 'grid'"
                title="Dạng lưới"
              >
                <span class="material-symbols-outlined">grid_view</span>
              </button>
              <button
                class="view-mode-btn"
                :class="{ active: viewMode === 'list' }"
                @click="viewMode = 'list'"
                title="Dạng danh sách"
              >
                <span class="material-symbols-outlined">view_agenda</span>
              </button>
              <button
                class="view-mode-btn"
                :class="{ active: viewMode === 'compact' }"
                @click="viewMode = 'compact'"
                title="Dạng gọn"
              >
                <span class="material-symbols-outlined">view_compact</span>
              </button>
            </div>
            <!-- Column Visibility Menu (for table view) -->
            <div v-if="viewMode === 'table'" class="column-visibility-menu">
              <button
                class="btn-icon"
                @click="showColumnMenu = !showColumnMenu"
                title="Tuỳ chọn cột"
              >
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
          </div>
        </div>

        <div v-if="selectedUseCases.length > 0" class="bulk-actions">
            <div class="bulk-info">
              <span class="material-symbols-outlined">check_circle</span>
              {{ selectedUseCases.length }} use case đã chọn
              <button class="btn-link" type="button" @click="selectAllFiltered">Chọn tất cả ({{ filteredUseCases.length }})</button>
              <button class="btn-link" type="button" @click="selectedUseCases = []">Bỏ chọn</button>
            </div>
            <div class="bulk-buttons">
              <button class="btn-secondary" @click="showBulkRoleModal = true" :disabled="loading || bulkLoading">
                <span class="material-symbols-outlined">group</span>
                Đổi vai trò
              </button>
              <button
                class="btn-secondary"
                @click="showBulkPriorityModal = true"
                :disabled="loading || bulkLoading"
              >
                <span class="material-symbols-outlined">priority_high</span>
                Đổi độ ưu tiên
              </button>
              <button class="btn-secondary danger" @click="bulkDelete" :disabled="loading || bulkLoading">
                <span class="material-symbols-outlined">delete</span>
                Xoá mục đã chọn
              </button>
            </div>
          </div>

        <!-- Table View -->
        <div v-if="viewMode === 'table'" class="usecase-table-view">
          <!-- Sorting Options -->

<div class="sorting-section">
            <span class="sort-label">Sắp xếp theo:</span>
            <div class="sort-options">
              <button
                class="sort-option"
                :class="{ active: sortBy === 'name' }"
                @click="setSort('name')"
              >
                Tên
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
                :class="{ active: sortBy === 'role' }"
                @click="setSort('role')"
              >
                Vai trò
                <span
                  class="material-symbols-outlined sort-icon"
                  :class="{ 'sort-desc': sortOrder === 'desc' }"
                >
                  unfold_more
                </span>
              </button>
              <button
                class="sort-option"
                :class="{ active: sortBy === 'id' }"
                @click="setSort('id')"
              >
                ID
                <span
                  class="material-symbols-outlined sort-icon"
                  :class="{ 'sort-desc': sortOrder === 'desc' }"
                >
                  unfold_more
                </span>
              </button>
            </div>
          </div>

          <!-- Table Container -->
          <div class="table-container">
            <table>
              <thead>
                <tr>
                  <th class="checkbox-column">
                    <input
                      type="checkbox"
                      v-model="selectAll"
                      @change="toggleSelectAll"
                      :disabled="filteredUseCases.length === 0"
                    />
                  </th>
                  <th class="id-column">ID</th>
                  <th class="name-column">Tên</th>
                  <th v-if="visibleColumns.goal" class="goal-column">Mục tiêu</th>
                  <th v-if="visibleColumns.role" class="role-column">Vai trò</th>
                  <th v-if="visibleColumns.priority" class="priority-column">Độ ưu tiên</th>
                  <th v-if="visibleColumns.tasks" class="tasks-column">Số bước</th>
                  <th class="actions-column">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="(uc, index) in paginatedUseCases"
                  :key="getUsecaseId(uc)"
                  :class="{
                    selected: selectedUseCases.includes(getUsecaseId(uc)),
                    'row-even': index % 2 === 0,
                    'row-odd': index % 2 !== 0,
                    'new-usecase': isNewUsecase(uc),
                  }"
                  class="usecase-row"
                  @mouseenter="handleUsecaseHover(uc)"
                >
                  <td class="checkbox-column">
                    <input type="checkbox" :value="getUsecaseId(uc)" v-model="selectedUseCases" />
                  </td>
                  <td class="id-column">
                    <span class="usecase-id">{{ formatUsecaseId(uc, getUseCaseIndex(uc)) }}</span>
                  </td>
                  <td class="name-column">
                    <div class="usecase-name-cell">
                      <div class="name-main">{{ uc.name }}<WorkhubBadge :use-case="uc" /><span
                          class="tc-count"
                          :class="{ none: !tcStatOf(uc).total, bad: tcStatOf(uc).failed }"
                          :title="tcStatOf(uc).total ? `${tcStatOf(uc).total} test case · ${tcStatOf(uc).passed} đạt · ${tcStatOf(uc).failed} lỗi` : 'Chưa có test case'"
                        ><span class="material-symbols-outlined" aria-hidden="true">fact_check</span>{{ tcStatOf(uc).total }}</span><span
                          v-if="editorsOfUc(uc).length"
                          class="editing-chip"
                          :title="`${editorsOfUc(uc).join(', ')} đang sửa`"
                        ><span class="material-symbols-outlined" aria-hidden="true">edit</span>{{ editorsOfUc(uc)[0] }} đang sửa</span></div>
                      <div v-if="uc.goal && !visibleColumns.goal" class="name-goal">
                        {{ uc.goal }}
                      </div>
                    </div>
                  </td>
                  <td v-if="visibleColumns.goal" class="goal-column">
                    <span class="goal-text">{{ uc.goal || 'Chưa có mục tiêu' }}</span>
                  </td>
                  <td v-if="visibleColumns.role" class="role-column">
                    <span class="role-badge">{{ (uc.actor?.name || uc.role?.name) || 'Chưa rõ vai trò' }}</span>
                  </td>
                  <td v-if="visibleColumns.priority" class="priority-column">
                    <span class="priority-badge" :class="`priority-${uc.priority || 'medium'}`">
                      {{ $priority(uc.priority) }}
                    </span>
                  </td>
                  <td v-if="visibleColumns.tasks" class="tasks-column">
                    <span class="tasks-count">{{ (uc.main_flow || uc.tasks || []).length }} bước</span>
                  </td>
                  <td class="actions-column">
                    <div class="action-buttons">
                      <button class="btn-icon" @click="showUsecaseDetail(uc)" title="Xem chi tiết">
                        <span class="material-symbols-outlined">visibility</span>
                      </button>
                      <button class="btn-icon" @click="showEditUsecaseModal(uc)" title="Sửa">
                        <span class="material-symbols-outlined">edit</span>
                      </button>
                      <button class="btn-icon danger" @click="showDeleteConfirm(uc)" title="Xoá">
                        <span class="material-symbols-outlined">delete</span>
                      </button>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>

            <!-- Empty State -->
            <div v-if="filteredUseCases.length === 0" class="empty-state">
              <span class="material-symbols-outlined">list_alt</span>
              <h3>Không tìm thấy use case</h3>
              <p v-if="hasActiveFilters">Hãy thử đổi bộ lọc hoặc từ khoá tìm kiếm.</p>
              <p v-else>Tạo use case đầu tiên để xác định yêu cầu hệ thống.</p>
            </div>
          </div>

          <!-- Pagination -->
          <div v-if="filteredUseCases.length > 0" class="pagination">
            <div class="pagination-info">
              Hiển thị {{ pagination.startIndex + 1 }}–{{ pagination.endIndex }} /
              {{ filteredUseCases.length }} use case
            </div>
            <div class="pagination-controls">
              <button
                class="btn-icon"
                @click="previousPage"
                :disabled="pagination.currentPage === 1"
              >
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

        <!-- Use Cases Groups (Grouped View) -->
        <div v-if="viewMode === 'grouped'" class="usecase-groups">
          <div
            v-for="(group, role) in filteredGroupedUseCases"
            :key="role"
            class="usecase-group-card"
          >
            <div class="group-header" @click="toggleGroup(role)">
              <div class="group-info">
                <h3 class="group-title">{{ role }}</h3>
                <span class="group-count">{{ group.length }} use case</span>
              </div>
              <div class="group-actions">
                <span class="expand-icon">{{ expandedGroups[role] ? '−' : '+' }}</span>
              </div>
            </div>

            <div v-if="expandedGroups[role]" class="group-content">
              <div
                v-for="(uc, ucIndex) in group"
                :key="getUsecaseId(uc)"
                class="usecase-card"
                :class="{
                  expanded: expandedUseCaseId === getUsecaseId(uc),
                  'new-usecase': isNewUsecase(uc),
                }"
                @mouseenter="handleUsecaseHover(uc)"
              >
                <div class="usecase-header" @click="toggleUseCase(getUsecaseId(uc))">
                  <div class="usecase-basic-info">
                    <input type="checkbox" class="uc-select" :value="getUsecaseId(uc)" v-model="selectedUseCases" title="Chọn use case này" @click.stop />
                    <div class="usecase-id-badge">{{ formatUsecaseId(uc, ucIndex) }}</div>
                    <h4 class="usecase-name">{{ uc.name }}<WorkhubBadge :use-case="uc" /></h4>
                    <span class="priority-badge" :class="`priority-${uc.priority}`">
                      {{ $priority(uc.priority) }}
                    </span>
                  </div>
                  <div class="usecase-meta">
                    <!-- <span class="meta-item">
                      <span class="material-symbols-outlined">schedule</span>
                      {{ formatLastModified(uc.updated_at) }}
                    </span> -->
                    <div class="action-buttons">
                      <button class="btn-icon" @click.stop="showEditUsecaseModal(uc)" title="Sửa">
                        <span class="material-symbols-outlined">edit</span>
                      </button>
                      <button
                        class="btn-icon danger"
                        @click.stop="showDeleteConfirm(uc)"
                        title="Xoá"
                      >
                        <span class="material-symbols-outlined">delete</span>
                      </button>
                    </div>
                  </div>
                </div>

                <!-- Expanded Details -->
                <div
                  v-if="expandedUseCaseId === getUsecaseId(uc)"
                  class="usecase-details expanded-full"
                >
                  <div class="details-grid expanded-content">
                    <!-- Row 1: Goal, Description, Context -->
                    <div class="detail-row">
                      <div class="detail-section">
                        <h5>Mục tiêu</h5>
                        <p>{{ uc.goal || 'Chưa có mục tiêu' }}</p>
                      </div>
                      <div class="detail-section">
                        <h5>Mô tả</h5>
                        <p>{{ (uc.description || uc.business_reason || uc.reason) || 'Chưa có mô tả' }}</p>
                      </div>
                      <div class="detail-section">
                        <h5>Lý do nghiệp vụ</h5>
                        <p>{{ (uc.business_reason || uc.reason) || 'Chưa có lý do nghiệp vụ' }}</p>
                      </div>
                      <div class="detail-section">
                        <h5>Ngữ cảnh</h5>
                        <p>{{ (typeof uc.context === 'object' ? (uc.context.module || uc.context.scope || uc.context.system || '') : uc.context) || 'Chưa có ngữ cảnh' }}</p>
                      </div>
                    </div>

                    <!-- Row 2: Main Flow (Full Width) -->
                    <div class="detail-row">
                      <div class="detail-section full-width">
                        <h5>Luồng chính</h5>
                        <ol class="task-list">
                          <template v-if="uc.main_flow && Array.isArray(uc.main_flow) && uc.main_flow.length > 0">
                            <li v-for="(step, i) in uc.main_flow" :key="i">
                              <strong>Bước {{ step.step || (i + 1) }}:</strong> 
                              {{ step.action || step }}
                              <span v-if="step.expected_result" class="step-result"> → {{ step.expected_result }}</span>
                            </li>
                          </template>
                          <template v-else-if="uc.tasks && Array.isArray(uc.tasks) && uc.tasks.length > 0">
                          <li v-for="(task, i) in uc.tasks" :key="i">{{ task }}</li>
                          </template>
                          <li v-else>Chưa có công việc</li>
                        </ol>
                      </div>
                    </div>

                    <!-- Row 3: Preconditions & Postconditions -->
                    <div class="detail-row">
                      <div class="detail-section">
                        <h5>Điều kiện tiên quyết</h5>
                        <ul class="condition-list">
                          <li v-for="(item, i) in uc.preconditions" :key="i">{{ item }}</li>
                          <li v-if="!uc.preconditions || uc.preconditions.length === 0">Không có</li>
                        </ul>
                      </div>
                      <div class="detail-section">
                        <h5>Điều kiện sau</h5>
                        <ul class="condition-list">
                          <li v-for="(item, i) in uc.postconditions" :key="i">{{ item }}</li>
                          <li v-if="!uc.postconditions || uc.postconditions.length === 0">Không có</li>
                        </ul>
                      </div>
                    </div>

                    <!-- Row 4: Inputs & Outputs -->
                    <div class="detail-row">
                      <div class="detail-section">
                        <h5>Đầu vào</h5>
                        <div class="tag-list">
                        <template v-if="uc.inputs && Array.isArray(uc.inputs) && uc.inputs.length > 0">
                          <span 
                            v-for="(item, i) in uc.inputs" 
                            :key="i" 
                            class="tag tag-input"
                          >
                            {{ typeof item === 'object' ? item.name : item }}
                          </span>
                        </template>
                        <span v-else class="tag tag-meta">Không có</span>
                        </div>
                      </div>
                      <div class="detail-section">
                        <h5>Đầu ra</h5>
                        <div class="tag-list">
                        <template v-if="uc.outputs && Array.isArray(uc.outputs) && uc.outputs.length > 0">
                          <span 
                            v-for="(item, i) in uc.outputs" 
                            :key="i" 
                            class="tag tag-output"
                          >
                            {{ typeof item === 'object' ? item.name : item }}
                          </span>
                        </template>
                        <span v-else class="tag tag-meta">Không có</span>
                        </div>
                      </div>
                    </div>

                    <!-- Row 5: Triggers, Business Rules & Constraints -->
                    <div class="detail-row">
                      <div class="detail-section">
                        <h5>Kích hoạt</h5>
                        <ul class="condition-list">
                          <template v-if="uc.trigger && typeof uc.trigger === 'object'">
                            <li><strong>Sự kiện:</strong> {{ uc.trigger.event || 'N/A' }}</li>
                            <li v-if="uc.trigger.source"><strong>Nguồn:</strong> {{ uc.trigger.source }}</li>
                          </template>
                          <template v-else-if="uc.triggers && Array.isArray(uc.triggers) && uc.triggers.length > 0">
                          <li v-for="(item, i) in uc.triggers" :key="i">{{ item }}</li>
                          </template>
                          <li v-else>Không có</li>
                        </ul>
                      </div>
                      <div class="detail-section">
                        <h5>Quy tắc nghiệp vụ</h5>
                        <ul class="condition-list">
                          <template v-if="uc.rules && Array.isArray(uc.rules) && uc.rules.length > 0">
                            <li v-for="(item, i) in uc.rules" :key="i">
                              <span v-if="typeof item === 'object' && item.id" class="rule-id">[{{ item.id }}]</span>
                              {{ typeof item === 'object' ? item.description : item }}
                            </li>
                          </template>
                          <li v-else>Không có</li>
                        </ul>
                      </div>
                      <div class="detail-section">
                        <h5>Ràng buộc phi chức năng</h5>
                        <ul class="condition-list">
                          <template v-if="uc.non_functional_constraints && Array.isArray(uc.non_functional_constraints) && uc.non_functional_constraints.length > 0">
                            <li v-for="(item, i) in uc.non_functional_constraints" :key="i">{{ item }}</li>
                          </template>
                          <template v-else-if="uc.constraints && Array.isArray(uc.constraints) && uc.constraints.length > 0">
                          <li v-for="(item, i) in uc.constraints" :key="i">{{ item }}</li>
                          </template>
                          <li v-else>Không có</li>
                        </ul>
                      </div>
                    </div>

                    <!-- Row 6: Exceptions (Full Width) -->
                    <div class="detail-row">
                      <div class="detail-section full-width">
                        <h5>Ngoại lệ</h5>
                        <ul class="exception-list">
                          <template v-if="uc.exceptions && Array.isArray(uc.exceptions) && uc.exceptions.length > 0">
                          <li v-for="(item, i) in uc.exceptions" :key="i">
                            <span class="material-symbols-outlined">warning</span>
                              <template v-if="typeof item === 'object'">
                                <strong>Bước {{ item.at_step }}:</strong> {{ item.description || item.type || 'Exception' }}
                                <span v-if="item.system_response"> → {{ item.system_response }}</span>
                              </template>
                              <template v-else>{{ item }}</template>
                          </li>
                          </template>
                          <li v-else>Chưa có ngoại lệ</li>
                        </ul>
                      </div>
                    </div>

                    <!-- Row 7: Stakeholders & Related Use Cases -->
                    <div class="detail-row">
                      <div class="detail-section">
                        <h5>Các bên liên quan</h5>
                        <div class="tag-list">
                          <span v-for="item in uc.stakeholders" :key="item" class="tag tag-meta">{{
                            item
                          }}</span>
                          <span
                            v-if="!uc.stakeholders || uc.stakeholders.length === 0"
                            class="tag tag-meta"
                            >Không có</span
                          >
                        </div>
                      </div>
                      <div class="detail-section">
                        <h5>Use case liên quan</h5>
                        <div class="tag-list">
                          <span
                            v-for="relatedId in uc.related_usecases"
                            :key="relatedId"
                            class="tag tag-related"
                          >
                            <template v-if="useCaseMap[relatedId]">
                              {{ getUsecaseName(useCaseMap[relatedId]) }}
                            </template>
                            <template v-else>
                              Use case {{ String(relatedId).substring(0, 8) }}...
                            </template>
                          </span>
                          <span
                            v-if="!uc.related_usecases || uc.related_usecases.length === 0"
                            class="tag tag-meta"
                            >Không có</span
                          >
                        </div>
                      </div>
                    </div>

                  </div>

                  <!-- Action Buttons -->
                  <div class="detail-actions">
                    <button class="btn-secondary" @click="showEditUsecaseModal(uc)">
                      <span class="material-symbols-outlined">edit</span>
                      Sửa use case
                    </button>
                    <button class="btn-danger" @click="showDeleteConfirm(uc)">
                      <span class="material-symbols-outlined">delete</span>
                      Xoá use case
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Grid View -->
        <div v-else-if="viewMode === 'grid'" class="usecase-grid-view">
          <div
            v-for="(uc) in filteredUseCases"
            :key="getUsecaseId(uc)"
            class="usecase-grid-card"
            :class="{
              expanded: expandedUseCaseId === getUsecaseId(uc),
              'new-usecase': isNewUsecase(uc),
            }"
            @click="toggleUseCase(getUsecaseId(uc))"
            @mouseenter="handleUsecaseHover(uc)"
          >
            <div class="grid-card-header">
              <input type="checkbox" class="uc-select" :value="getUsecaseId(uc)" v-model="selectedUseCases" title="Chọn use case này" @click.stop />
              <div class="grid-card-id">{{ formatUsecaseId(uc, getUseCaseIndex(uc)) }}</div>
              <h4 class="grid-card-name">{{ uc.name }}<WorkhubBadge :use-case="uc" /></h4>
              <div class="grid-card-meta">
                <span class="priority-badge" :class="`priority-${uc.priority}`">
                  {{ $priority(uc.priority) }}
                </span>
                <span class="role-badge">{{ (uc.actor?.name || uc.role?.name) || 'Chưa rõ vai trò' }}</span>
                <button
                  type="button"
                  class="tc-count"
                  :class="{ none: !tcStatOf(uc).total, bad: tcStatOf(uc).failed }"
                  :title="tcStatOf(uc).total ? `${tcStatOf(uc).total} test case · ${tcStatOf(uc).passed} đạt · ${tcStatOf(uc).failed} lỗi — bấm để xem` : 'Chưa có test case — bấm để sinh'"
                  @click.stop="goTestcases(uc, tcStatOf(uc).total ? 'view' : 'generate')"
                ><span class="material-symbols-outlined" aria-hidden="true">fact_check</span>{{ tcStatOf(uc).total }} test case</button>
              </div>
            </div>
            <div v-if="expandedUseCaseId === getUsecaseId(uc)" class="grid-card-details">
              <div class="grid-details-content">
                <div class="detail-section">
                  <h5>Mục tiêu</h5>
                  <p>{{ uc.goal || 'Chưa có mục tiêu' }}</p>
                </div>
                <div class="detail-section">
                  <h5>Mô tả</h5>
                  <p>{{ (uc.description || uc.business_reason || uc.reason) || 'Chưa có mô tả' }}</p>
                </div>
                <div class="detail-section">
                  <h5>Luồng chính</h5>
                  <ol class="task-list">
                    <template v-if="uc.main_flow && Array.isArray(uc.main_flow) && uc.main_flow.length > 0">
                      <li v-for="(step, i) in uc.main_flow" :key="i">
                        <strong>Bước {{ step.step || (i + 1) }}:</strong> {{ step.action || step }}
                      </li>
                    </template>
                    <template v-else-if="uc.tasks && Array.isArray(uc.tasks) && uc.tasks.length > 0">
                    <li v-for="(task, i) in uc.tasks" :key="i">{{ task }}</li>
                    </template>
                    <li v-else>Chưa có công việc</li>
                  </ol>
                </div>
              </div>
              <div class="grid-card-actions" @click.stop>
                <button class="btn-secondary" @click="showEditUsecaseModal(uc)">
                  <span class="material-symbols-outlined">edit</span>
                  Sửa
                </button>
                <button class="btn-danger" @click="showDeleteConfirm(uc)">
                  <span class="material-symbols-outlined">delete</span>
                  Xoá
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- List View -->
        <div v-else-if="viewMode === 'list'" class="usecase-list-view">
          <div
            v-for="(uc) in filteredUseCases"
            :key="getUsecaseId(uc)"
            class="usecase-list-item"
            :class="{
              expanded: expandedUseCaseId === getUsecaseId(uc),
              'new-usecase': isNewUsecase(uc),
            }"
            @mouseenter="handleUsecaseHover(uc)"
          >
            <div class="list-item-header" @click="toggleUseCase(getUsecaseId(uc))">
              <div class="list-item-main">
                <input type="checkbox" class="uc-select" :value="getUsecaseId(uc)" v-model="selectedUseCases" title="Chọn use case này" @click.stop />
                <div class="list-item-id">{{ formatUsecaseId(uc, getUseCaseIndex(uc)) }}</div>
                <div class="list-item-info">
                  <h4>{{ uc.name }}</h4>
                  <p class="list-item-goal">{{ uc.goal || 'Chưa có mục tiêu' }}</p>
                </div>
              </div>
              <div class="list-item-meta">
                <span class="priority-badge" :class="`priority-${uc.priority}`">
                  {{ $priority(uc.priority) }}
                </span>
                <span class="role-badge">{{ (uc.actor?.name || uc.role?.name) || 'Chưa rõ vai trò' }}</span>
                <div class="list-item-actions" @click.stop>
                  <button class="btn-icon" @click="showEditUsecaseModal(uc)" title="Sửa">
                    <span class="material-symbols-outlined">edit</span>
                  </button>
                  <button class="btn-icon danger" @click="showDeleteConfirm(uc)" title="Xoá">
                    <span class="material-symbols-outlined">delete</span>
                  </button>
                </div>
              </div>
            </div>
            <div v-if="expandedUseCaseId === getUsecaseId(uc)" class="list-item-details">
              <div class="list-details-grid">
                <div class="detail-section">
                  <h5>Mô tả</h5>
                  <p>{{ (uc.description || uc.business_reason || uc.reason) || 'Chưa có mô tả' }}</p>
                </div>
                <div class="detail-section">
                  <h5>Ngữ cảnh</h5>
                  <p>{{ (typeof uc.context === 'object' ? (uc.context.module || uc.context.scope || uc.context.system || '') : uc.context) || 'Chưa có ngữ cảnh' }}</p>
                </div>
                <div class="detail-section full-width">
                  <h5>Luồng chính</h5>
                  <ol class="task-list">
                    <template v-if="uc.main_flow && Array.isArray(uc.main_flow) && uc.main_flow.length > 0">
                      <li v-for="(step, i) in uc.main_flow" :key="i">
                        <strong>Bước {{ step.step || (i + 1) }}:</strong> {{ step.action || step }}
                      </li>
                    </template>
                    <template v-else-if="uc.tasks && Array.isArray(uc.tasks) && uc.tasks.length > 0">
                    <li v-for="(task, i) in uc.tasks" :key="i">{{ task }}</li>
                    </template>
                    <li v-else>Chưa có công việc</li>
                  </ol>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Compact View -->
        <div v-else-if="viewMode === 'compact'" class="usecase-compact-view">
          <div
            v-for="(uc) in filteredUseCases"
            :key="getUsecaseId(uc)"
            class="usecase-compact-item"
            :class="{
              expanded: expandedUseCaseId === getUsecaseId(uc),
              'new-usecase': isNewUsecase(uc),
            }"
            @click="toggleUseCase(getUsecaseId(uc))"
            @mouseenter="handleUsecaseHover(uc)"
          >
            <div class="compact-item-header">
              <input type="checkbox" class="uc-select" :value="getUsecaseId(uc)" v-model="selectedUseCases" title="Chọn use case này" @click.stop />
              <div class="compact-id">{{ formatUsecaseId(uc, getUseCaseIndex(uc)) }}</div>
              <div class="compact-info">
                <h4>{{ uc.name }}</h4>
                <p>{{ uc.goal || 'Chưa có mục tiêu' }}</p>
              </div>
              <div class="compact-badges">
                <span class="priority-badge" :class="`priority-${uc.priority}`">
                  {{ $priority(uc.priority) }}
                </span>
              </div>
            </div>
            <div v-if="expandedUseCaseId === getUsecaseId(uc)" class="compact-item-details">
              <div class="compact-details-content">
                <p><strong>Mô tả:</strong> {{ (uc.description || uc.business_reason || uc.reason) || 'N/A' }}</p>
                <p><strong>Luồng chính:</strong></p>
                <ol class="task-list">
                  <template v-if="uc.main_flow && Array.isArray(uc.main_flow) && uc.main_flow.length > 0">
                    <li v-for="(step, i) in uc.main_flow" :key="i">
                      <strong>Bước {{ step.step || (i + 1) }}:</strong> {{ step.action || step }}
                    </li>
                  </template>
                  <template v-else-if="uc.tasks && Array.isArray(uc.tasks) && uc.tasks.length > 0">
                  <li v-for="(task, i) in uc.tasks" :key="i">{{ task }}</li>
                  </template>
                  <li v-else>Chưa có công việc</li>
                </ol>
              </div>
              <div class="compact-item-actions" @click.stop>
                <button class="btn-secondary sm" @click="showEditUsecaseModal(uc)">
                  <span class="material-symbols-outlined">edit</span>
                </button>
                <button class="btn-danger sm" @click="showDeleteConfirm(uc)">
                  <span class="material-symbols-outlined">delete</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Add/Edit Use Case Modal Component -->
    <AddEditUseCaseModal
      v-if="showUsecaseModal"
      :show="showUsecaseModal"
      :isEditing="isEditing"
      :usecaseData="usecaseForm"
      :submitting="submitting"
      :available-use-cases="availableUseCases"
      :version-id="versionId"
      @close="closeUsecaseModal"
      @submit="submitUsecaseForm"
    />

    <!-- Delete Confirmation Modal -->
    <div v-if="showDeleteModal" class="modal-overlay" @click="closeDeleteModal">
      <div class="modal-content delete-modal" @click.stop>
        <div class="modal-header">
          <h3>Xoá use case</h3>
          <button class="btn-close" @click="closeDeleteModal">
            <span class="material-symbols-outlined">close</span>
          </button>
        </div>
        <div class="modal-body">
          <p>
            Bạn có chắc muốn xoá use case
            <strong>"{{ usecaseToDelete?.name }}"</strong>?
          </p>
          <UsecaseImpact
            :version-id="versionId"
            :usecase-id="usecaseToDelete ? getUsecaseId(usecaseToDelete) : ''"
            mode="delete"
          />
          <p class="warning-text">
            Hành động này không thể hoàn tác và sẽ xoá mọi dữ liệu liên quan.
          </p>
        </div>
        <div class="modal-actions">
          <button class="btn-secondary" @click="closeDeleteModal">Huỷ</button>
          <button class="btn-danger" @click="confirmDelete" :disabled="deleting">
            <span v-if="deleting" class="button-spinner"></span>
            {{ deleting ? 'Đang xoá…' : 'Xoá use case' }}
          </button>
        </div>
      </div>
    </div>
    <SpecQualityPanel
      v-if="showQuality && versionId"
      :project-id="String(projectId)"
      :version-id="String(versionId)"
      @close="showQuality = false"
      @open-usecase="openUsecaseById"
    />
    <!-- Export Modal -->
    <UsecaseSpecDocExport
      v-if="showExportModalFlag"
      :show-export-modal="showExportModalFlag"
      :use-cases="useCases"
      :selected-use-cases="selectedUseCases"
      :project-info="projectInfo"
      :version-id="versionId ? String(versionId) : ''"
      @close="closeExportModal"
    />

    <!-- Bulk Role Change Modal -->
    <div v-if="showBulkRoleModal" class="modal-overlay" @click="showBulkRoleModal = false">
      <div class="modal-content" @click.stop>
        <div class="modal-header">
          <h3>Đổi vai trò cho {{ selectedUseCases.length }} Use case</h3>
          <button class="btn-close" @click="showBulkRoleModal = false">
            <span class="material-symbols-outlined">close</span>
          </button>
        </div>
        <div class="modal-body">
          <div class="form-group">
            <label for="bulkRole">Chọn vai trò:</label>
            <select id="bulkRole" v-model="bulkRoleValue" class="form-select">
              <option value="">-- Chọn vai trò --</option>
              <option v-for="role in availableRoles" :key="role" :value="role">
                {{ role }}
              </option>
            </select>
          </div>
          <div class="form-group">
            <label>
              <input type="checkbox" v-model="createNewRole" />
              Tạo vai trò mới nếu chưa có
            </label>
          </div>
          <div v-if="createNewRole" class="form-group">
            <label for="newRoleName">Tên vai trò mới:</label>
            <input
              id="newRoleName"
              v-model="newRoleName"
              type="text"
              class="form-input"
              placeholder="Nhập tên vai trò"
            />
          </div>
        </div>
        <div class="modal-actions">
          <button class="btn-secondary" @click="showBulkRoleModal = false">Huỷ</button>
          <button
            class="btn-primary"
            @click="bulkUpdateRole"
            :disabled="
              bulkLoading || (!bulkRoleValue && !createNewRole) || (createNewRole && !newRoleName)
            "
          >
            <span v-if="bulkLoading" class="button-spinner"></span>
            {{ bulkLoading ? 'Đang cập nhật…' : 'Cập nhật vai trò' }}
          </button>
        </div>
      </div>
    </div>

    <!-- Bulk Priority Change Modal -->
    <div v-if="showBulkPriorityModal" class="modal-overlay" @click="showBulkPriorityModal = false">
      <div class="modal-content" @click.stop>
        <div class="modal-header">
          <h3>Đổi độ ưu tiên cho {{ selectedUseCases.length }} Use case</h3>
          <button class="btn-close" @click="showBulkPriorityModal = false">
            <span class="material-symbols-outlined">close</span>
          </button>
        </div>
        <div class="modal-body">
          <div class="form-group">
            <label for="bulkPriority">Chọn độ ưu tiên:</label>
            <select id="bulkPriority" v-model="bulkPriorityValue" class="form-select">
              <option value="high">Cao</option>
              <option value="medium">Trung bình</option>
              <option value="low">Thấp</option>
            </select>
          </div>
        </div>
        <div class="modal-actions">
          <button class="btn-secondary" @click="showBulkPriorityModal = false">Huỷ</button>
          <button class="btn-primary" @click="bulkUpdatePriority" :disabled="bulkLoading">
            <span v-if="bulkLoading" class="button-spinner"></span>
            {{ bulkLoading ? 'Đang cập nhật…' : 'Cập nhật độ ưu tiên' }}
          </button>
        </div>
      </div>
    </div>

    <!-- Use Case Detail Modal -->
    <div v-if="showDetailModal && viewingUsecase" class="modal-overlay" @click="closeDetailModal">
      <div class="modal-content detail-modal" tabindex="-1" @click.stop @keydown.left="stepDetail(-1, $event)" @keydown.right="stepDetail(1, $event)">
        <div class="modal-header">
          <h3>Chi tiết use case</h3>
          <div v-if="detailPos.total > 1" class="detail-nav" data-no-i18n>
            <button class="btn-close" :disabled="detailPos.index <= 0" title="Use case trước (←)" @click="stepDetail(-1)">
              <span class="material-symbols-outlined">chevron_left</span>
            </button>
            <span class="detail-nav-pos">{{ detailPos.index + 1 }}/{{ detailPos.total }}</span>
            <button class="btn-close" :disabled="detailPos.index >= detailPos.total - 1" title="Use case sau (→)" @click="stepDetail(1)">
              <span class="material-symbols-outlined">chevron_right</span>
            </button>
          </div>
          <button class="btn-close" title="Lịch sử chỉnh sửa" aria-label="Lịch sử chỉnh sửa" @click="showHistory = true">
            <span class="material-symbols-outlined">history</span>
          </button>
          <button class="btn-close" @click="closeDetailModal">
            <span class="material-symbols-outlined">close</span>
          </button>
        </div>
        <div class="modal-body detail-modal-body">
          <div class="detail-header">
            <div class="detail-header-main">
              <span class="usecase-id-badge">{{
                formatUsecaseId(viewingUsecase, getUseCaseIndex(viewingUsecase))
              }}</span>
              <h4 class="usecase-name">{{ viewingUsecase.name }}</h4>
            </div>
            <div class="detail-header-meta">
              <!-- Type, Level, Status badges -->
              <span v-if="viewingUsecase.type" class="type-badge">{{ UC_TYPE[viewingUsecase.type] || viewingUsecase.type }}</span>
              <span v-if="viewingUsecase.level" class="level-badge">{{ UC_LEVEL[viewingUsecase.level] || viewingUsecase.level }}</span>
              <span v-if="viewingUsecase.status" class="status-badge" :class="`status-${viewingUsecase.status}`">{{ UC_STATUS[viewingUsecase.status] || viewingUsecase.status }}</span>
              <span
                class="priority-badge"
                :class="`priority-${viewingUsecase.priority || 'medium'}`"
              >
                {{ $priority(viewingUsecase.priority) }}
              </span>
              <span v-if="viewingUsecase.frequency" class="frequency-badge">Tần suất: {{ $priority(viewingUsecase.frequency).toLowerCase() }}</span>
              
            </div>
          </div>
          <div class="detail-tc" :class="{ none: !tcStatOf(viewingUsecase).total }">
            <span class="material-symbols-outlined" aria-hidden="true">fact_check</span>
            <span v-if="tcStatOf(viewingUsecase).total" class="detail-tc-text">
              {{ tcStatOf(viewingUsecase).total }} test case · {{ tcStatOf(viewingUsecase).passed }} đạt<template v-if="tcStatOf(viewingUsecase).failed"> · {{ tcStatOf(viewingUsecase).failed }} lỗi</template>
            </span>
            <span v-else class="detail-tc-text">Use case này chưa có test case</span>
            <button v-if="tcStatOf(viewingUsecase).total" type="button" class="detail-tc-btn" @click="goTestcases(viewingUsecase, 'view')">Xem test case</button>
            <button type="button" class="detail-tc-btn primary" @click="goTestcases(viewingUsecase, 'generate')">
              <span class="material-symbols-outlined" aria-hidden="true">auto_awesome</span> Sinh test case cho use case này
            </button>
          </div>
          
          <!-- Actor Details -->
          <div v-if="viewingUsecase.actor && typeof viewingUsecase.actor === 'object'" class="actor-details">
            <span class="actor-label">Tác nhân:</span>
            <span class="actor-name">{{ viewingUsecase.actor.name }}</span>
            <span v-if="viewingUsecase.actor.description" class="actor-desc">- {{ viewingUsecase.actor.description }}</span>
          </div>

          <div class="details-grid expanded-content">
            <!-- Row 1: Goal, Description, Business Reason, Context -->
            <div class="detail-row">
              <div class="detail-section">
                <h5>Mục tiêu</h5>
                <p>{{ viewingUsecase.goal || 'Chưa có mục tiêu' }}</p>
              </div>
              <div class="detail-section">
                <h5>Mô tả</h5>
                <p>{{ (viewingUsecase.description || viewingUsecase.business_reason || viewingUsecase.reason) || 'Chưa có mô tả' }}</p>
              </div>
              <div class="detail-section">
                <h5>Lý do nghiệp vụ</h5>
                <p>{{ (viewingUsecase.business_reason || viewingUsecase.reason) || 'Chưa có lý do nghiệp vụ' }}</p>
              </div>
              <div class="detail-section">
                <h5>Ngữ cảnh</h5>
                <p>{{ (typeof viewingUsecase.context === 'object' ? (viewingUsecase.context.module || viewingUsecase.context.scope || viewingUsecase.context.system || '') : viewingUsecase.context) || 'Chưa có ngữ cảnh' }}</p>
              </div>
            </div>

            <!-- Row 2: Main Flow (Full Width) - Enhanced -->
            <div class="detail-row">
              <div class="detail-section full-width">
                <h5>Luồng chính</h5>
                <div class="main-flow-container">
                  <template v-if="viewingUsecase.main_flow && Array.isArray(viewingUsecase.main_flow) && viewingUsecase.main_flow.length > 0">
                    <div v-for="(step, i) in viewingUsecase.main_flow" :key="i" class="flow-step" :class="{ 'system-step': step.actor === 'System' }">
                      <div class="step-header">
                        <span class="step-number">{{ step.step || (i + 1) }}</span>
                        <span class="step-actor" :class="step.actor === 'System' ? 'actor-system' : 'actor-user'">
                          {{ step.actor === 'System' ? 'Hệ thống' : (!step.actor || step.actor === 'User' ? (viewingUsecase.actor?.name || 'Người dùng') : step.actor) }}
                        </span>
                      </div>
                      <div class="step-content">
                        <div class="step-action">{{ step.action || step }}</div>
                        <div v-if="step.inputs && step.inputs.length > 0" class="step-inputs">
                          <span class="step-label">Đầu vào:</span>
                          <span v-for="(inp, idx) in step.inputs" :key="idx" class="step-input-tag">{{ inp }}</span>
                        </div>
                        <div v-if="step.rules_applied && step.rules_applied.length > 0" class="step-rules">
                          <span class="step-label">Quy tắc:</span>
                          <span v-for="(rule, idx) in step.rules_applied" :key="idx" class="step-rule-tag">{{ rule }}</span>
                        </div>
                        <div v-if="step.expected_result" class="step-result">
                          <span class="result-arrow">→</span> {{ step.expected_result }}
                        </div>
                      </div>
                    </div>
                  </template>
                  <template v-else-if="viewingUsecase.tasks && Array.isArray(viewingUsecase.tasks) && viewingUsecase.tasks.length > 0">
                    <ol class="task-list">
                      <li v-for="(task, i) in viewingUsecase.tasks" :key="i">{{ task }}</li>
                    </ol>
                  </template>
                  <div v-else class="no-data">Chưa có luồng chính</div>
                </div>
              </div>
            </div>
            
            <!-- Row 2b: Alternative Flows -->
            <div v-if="viewingUsecase.alternative_flows && viewingUsecase.alternative_flows.length > 0" class="detail-row">
              <div class="detail-section full-width">
                <h5>Luồng thay thế</h5>
                <div class="alt-flows-container">
                  <div v-for="(af, i) in viewingUsecase.alternative_flows" :key="i" class="alt-flow-item">
                    <div class="alt-flow-header">
                      <span class="alt-flow-id">{{ af.id || `AF${i + 1}` }}</span>
                      <span class="alt-flow-step">tại bước {{ af.at_step }}</span>
                    </div>
                    <div class="alt-flow-content">
                      <div class="alt-flow-condition"><strong>If:</strong> {{ af.condition }}</div>
                      <div class="alt-flow-response"><strong>Sau đó:</strong> {{ af.system_response }}</div>
                      <div class="alt-flow-end"><strong>Trạng thái kết thúc:</strong> {{ af.end_state }}</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Row 3: Preconditions & Postconditions -->
            <div class="detail-row">
              <div class="detail-section">
                <h5>Điều kiện tiên quyết</h5>
                <ul class="condition-list">
                  <li v-for="(item, i) in viewingUsecase.preconditions" :key="i">{{ item }}</li>
                  <li
                    v-if="
                      !viewingUsecase.preconditions || viewingUsecase.preconditions.length === 0
                    "
                  >
                    Không có
                  </li>
                </ul>
              </div>
              <div class="detail-section">
                <h5>Điều kiện sau</h5>
                <ul class="condition-list">
                  <li v-for="(item, i) in viewingUsecase.postconditions" :key="i">{{ item }}</li>
                  <li
                    v-if="
                      !viewingUsecase.postconditions || viewingUsecase.postconditions.length === 0
                    "
                  >
                    Không có
                  </li>
                </ul>
              </div>
            </div>

            <!-- Row 4: Inputs & Outputs -->
            <div class="detail-row">
              <div class="detail-section">
                <h5>Đầu vào</h5>
                <div class="tag-list">
                  <template v-if="viewingUsecase.inputs && Array.isArray(viewingUsecase.inputs) && viewingUsecase.inputs.length > 0">
                  <span
                      v-for="(item, i) in viewingUsecase.inputs" 
                      :key="i" 
                      class="tag tag-input"
                    >
                      {{ typeof item === 'object' ? item.name : item }}
                    </span>
                  </template>
                  <span v-else class="tag tag-meta">Không có</span>
                </div>
              </div>
              <div class="detail-section">
                <h5>Đầu ra</h5>
                <div class="tag-list">
                  <template v-if="viewingUsecase.outputs && Array.isArray(viewingUsecase.outputs) && viewingUsecase.outputs.length > 0">
                  <span
                      v-for="(item, i) in viewingUsecase.outputs" 
                      :key="i" 
                      class="tag tag-output"
                    >
                      {{ typeof item === 'object' ? item.name : item }}
                    </span>
                  </template>
                  <span v-else class="tag tag-meta">Không có</span>
                </div>
              </div>
            </div>

            <!-- Row 5: Trigger, Business Rules & Non-functional Constraints -->
            <div class="detail-row">
              <div class="detail-section">
                <h5>Kích hoạt</h5>
                <ul class="condition-list">
                  <template v-if="viewingUsecase.trigger && typeof viewingUsecase.trigger === 'object'">
                    <li><strong>Sự kiện:</strong> {{ viewingUsecase.trigger.event || 'N/A' }}</li>
                    <li v-if="viewingUsecase.trigger.source"><strong>Nguồn:</strong> {{ viewingUsecase.trigger.source }}</li>
                  </template>
                  <template v-else-if="viewingUsecase.triggers && Array.isArray(viewingUsecase.triggers) && viewingUsecase.triggers.length > 0">
                  <li v-for="(item, i) in viewingUsecase.triggers" :key="i">{{ item }}</li>
                  </template>
                  <li v-else>Không có</li>
                </ul>
              </div>
              <div class="detail-section">
                <h5>Quy tắc nghiệp vụ</h5>
                <ul class="condition-list">
                  <template v-if="viewingUsecase.rules && Array.isArray(viewingUsecase.rules) && viewingUsecase.rules.length > 0">
                    <li v-for="(item, i) in viewingUsecase.rules" :key="i">
                      <span v-if="typeof item === 'object' && item.id" class="rule-id">[{{ item.id }}]</span>
                      {{ typeof item === 'object' ? item.description : item }}
                    </li>
                  </template>
                  <li v-else>Không có</li>
                </ul>
              </div>
              <div class="detail-section">
                <h5>Ràng buộc phi chức năng</h5>
                <ul class="condition-list">
                  <template v-if="viewingUsecase.non_functional_constraints && Array.isArray(viewingUsecase.non_functional_constraints) && viewingUsecase.non_functional_constraints.length > 0">
                    <li v-for="(item, i) in viewingUsecase.non_functional_constraints" :key="i">{{ item }}</li>
                  </template>
                  <template v-else-if="viewingUsecase.constraints && Array.isArray(viewingUsecase.constraints) && viewingUsecase.constraints.length > 0">
                  <li v-for="(item, i) in viewingUsecase.constraints" :key="i">{{ item }}</li>
                  </template>
                  <li v-else>Không có</li>
                </ul>
              </div>
            </div>

            <!-- Row 6: Exceptions (Full Width) -->
            <div class="detail-row">
              <div class="detail-section full-width">
                <h5>Ngoại lệ</h5>
                <ul class="exception-list">
                  <template v-if="viewingUsecase.exceptions && Array.isArray(viewingUsecase.exceptions) && viewingUsecase.exceptions.length > 0">
                  <li v-for="(item, i) in viewingUsecase.exceptions" :key="i">
                    <span class="material-symbols-outlined">warning</span>
                      <template v-if="typeof item === 'object'">
                        <strong>Bước {{ item.at_step }}:</strong> {{ item.description || item.type || 'Exception' }}
                        <span v-if="item.system_response"> 
                        <!-- → {{ item.system_response }} -->
                        </span>
                      </template>
                      <template v-else>{{ item }}</template>
                  </li>
                  </template>
                  <li v-else>Chưa có ngoại lệ</li>
                </ul>
              </div>
            </div>

            <!-- Row 7: Stakeholders & Related Use Cases -->
            <div class="detail-row">
              <div class="detail-section">
                <h5>Các bên liên quan</h5>
                <div class="tag-list">
                  <span
                    v-for="item in viewingUsecase.stakeholders"
                    :key="item"
                    class="tag tag-meta"
                    >{{ item }}</span
                  >
                  <span
                    v-if="!viewingUsecase.stakeholders || viewingUsecase.stakeholders.length === 0"
                    class="tag tag-meta"
                    >Không có</span
                  >
                </div>
              </div>
            </div>
            
            <!-- Row 8: Context Details (if object) -->
            <div v-if="viewingUsecase.context && typeof viewingUsecase.context === 'object'" class="detail-row">
              <div class="detail-section">
                <h5>Phân hệ</h5>
                <p>{{ viewingUsecase.context.module || 'N/A' }}</p>
              </div>
              <div class="detail-section">
                <h5>Phạm vi</h5>
                <p>{{ viewingUsecase.context.scope || 'N/A' }}</p>
              </div>
              <div class="detail-section">
                <h5>Hệ thống</h5>
                <p>{{ viewingUsecase.context.system || 'N/A' }}</p>
              </div>
            </div>

            <SpecComments :project-id="String(projectId)" entity="usecase" :item="viewingUsecase" />
          </div>
        </div>
        <div class="modal-actions">
          <button class="btn-secondary" @click="closeDetailModal">Đóng</button>
          <button class="btn-primary" @click="editFromDetail">
            <span class="material-symbols-outlined">edit</span>
            Sửa use case
          </button>
        </div>
      </div>
    </div>
    <RevisionHistory
      :show="showHistory && !!viewingUsecase"
      :project-id="String(projectId)"
      entity="usecase"
      :item="viewingUsecase"
      @close="showHistory = false"
      @restore="restoreRevision"
    />
  </div>
</template>

<script>
import { appConfirm } from '@/utils/dialog'
import { useToast } from 'vue-toastification'
import AddEditUseCaseModal from './AddEditUseCaseModal.vue'
import UsecaseImpact from './UsecaseImpact.vue'
import RevisionHistory from '@/components/history/RevisionHistory.vue'
import SpecComments from '@/components/comments/SpecComments.vue'
import SpecQualityPanel from './SpecQualityPanel.vue'
import WorkhubBadge from '@/components/workhub/WorkhubBadge.vue'
import { editorsOf } from '@/composables/useEditingPresence'
import UsecaseSpecDocExport from './UsecaseSpecDocExport.vue'
import { usecaseApi } from '@/api/project'
import { getTestCasesByProject } from '@/api/testcase'
import { formatErrorForDisplay } from '@/utils/errorMessages'

export default {
  name: 'UseCaseMainContent',
  components: {
    WorkhubBadge,
    AddEditUseCaseModal,
    UsecaseImpact,
    RevisionHistory,
    SpecComments,
    SpecQualityPanel,
    UsecaseSpecDocExport,
  },
  props: {
    useCases: {
      type: Array,
      default: () => [],
    },
    projectId: {
      type: String,
      required: true,
    },
    versionId: {
      type: String,
      required: true,
    },
    loading: {
      type: Boolean,
      default: false,
    },
    availableUseCases: {
      type: Array,
      default: () => [],
    },
    projectData: {
      type: Object,
      default: () => ({}),
    },
    isFindingConflicts: {
      type: Boolean,
      default: false,
    },
    newUseCaseIds: {
      type: Set,
      default: () => new Set(),
    },
  },
  emits: [
    'add-input',
    'addUsecase',
    'updateUsecase',
    'deleteUsecase',
    'refresh',
    'find-conflicts',
    'remove-highlight',
  ],
  data() {
    return {
      tcStats: {},
      UC_TYPE: { use_case: 'Use case', epic: 'Epic', feature: 'Tính năng' },
      UC_LEVEL: { system: 'Hệ thống', module: 'Phân hệ', component: 'Thành phần' },
      UC_STATUS: { active: 'Đang dùng', inactive: 'Tạm ngưng', deprecated: 'Bỏ dùng' },
      expandedUseCaseId: null,
      expandedGroups: this.loadExpandedGroupsState(),
      searchQuery: '',
      roleFilter: '',
      priorityFilter: '',
      showRoleFilter: false,
      showPriorityFilter: false,
      viewMode: this.loadViewMode(), // 'table', 'grouped', 'grid', 'list', 'compact'

      // Table view states
      showColumnMenu: false,
      sortBy: 'id',
      sortOrder: 'asc',
      selectedUseCases: [],
      selectAll: false,
      pagination: {
        currentPage: 1,
        pageSize: 25,
        totalPages: 1,
        startIndex: 0,
        endIndex: 0,
      },

      // Column visibility
      columnOptions: [
        //{ key: 'goal', label: 'Goal', required: false },
        { key: 'role', label: 'Vai trò', required: false },
        { key: 'priority', label: 'Độ ưu tiên', required: false },
        { key: 'tasks', label: 'Số bước', required: false },
      ],
      defaultVisibleColumns: {
        goal: true,
        role: true,
        priority: true,
        tasks: true,
      },
      visibleColumns: {
        goal: true,
        role: true,
        priority: true,
        tasks: true,
      },

      // Modal states
      showUsecaseModal: false,
      showDeleteModal: false,
      showExportModalFlag: false,
      showQuality: false,
      showDetailModal: false,
      showHistory: false,
      viewingUsecase: null,
      isEditing: false,
      submitting: false,
      deleting: false,
      // Bulk action modals
      showBulkRoleModal: false,
      showBulkPriorityModal: false,
      bulkRoleValue: '',
      bulkPriorityValue: 'medium',
      createNewRole: false,
      newRoleName: '',
      // trạng thái của thao tác hàng loạt (khác prop `loading` = danh sách đang tải)
      bulkLoading: false,

      // Form data
      usecaseForm: this.getEmptyForm(),
      usecaseToDelete: null,

      // Export data
      projectInfo: {},

      toast: useToast(),
    }
  },
  computed: {
    detailPos() {
      const list = this.sortedUseCases || []
      const id = this.getUsecaseId(this.viewingUsecase)
      return { index: list.findIndex((u) => this.getUsecaseId(u) === id), total: list.length }
    },
    openTarget() {
      const id = this.$route?.query?.open
      return id && this.useCases?.length ? String(id) : null
    },
    useCaseMap() {
      if (!this.useCases || this.useCases.length === 0) {
        return {}
      }
      return this.useCases.reduce((map, uc) => {
        const id = String(uc._id || uc.id || '')
        map[id] = uc
        return map
      }, {})
    },
    groupedUseCases() {
      if (!this.useCases || this.useCases.length === 0) {
        return {}
      }

      const groups = this.useCases.reduce((groups, uc) => {
        // Hỗ trợ cả actor (mới) và role (cũ)
        const actorName = (uc.actor?.name || uc.role?.name || 'Chưa rõ vai trò')
        if (!groups[actorName]) {
          groups[actorName] = []
        }
        groups[actorName].push(uc)
        return groups
      }, {})

      Object.keys(groups).forEach((role) => {
        if (this.expandedGroups[role] === undefined) {
          this.expandedGroups[role] = true
        }
      })

      return groups
    },
    filteredGroupedUseCases() {
      let filtered = { ...this.groupedUseCases }

      // Apply role filter
      if (this.roleFilter) {
        if (this.roleFilter in filtered) {
          const temp = {}
          temp[this.roleFilter] = filtered[this.roleFilter]
          filtered = temp
        } else {
          return {}
        }
      }

      // Apply search and priority filters to each group
      Object.keys(filtered).forEach((role) => {
        filtered[role] = filtered[role].filter((uc) => {
          const matchesSearch =
            !this.searchQuery ||
            uc.name.toLowerCase().includes(this.searchQuery.toLowerCase()) ||
            uc.goal?.toLowerCase().includes(this.searchQuery.toLowerCase()) ||
            `UC-${this.getUsecaseId(uc)}`.toLowerCase().includes(this.searchQuery.toLowerCase())

          const matchesPriority = !this.priorityFilter || uc.priority === this.priorityFilter

          return matchesSearch && matchesPriority
        })
      })

      // Remove empty groups
      Object.keys(filtered).forEach((role) => {
        if (filtered[role].length === 0) {
          delete filtered[role]
        }
      })

      return filtered
    },
    availableRoles() {
      return Object.keys(this.groupedUseCases)
    },
    highPriorityCount() {
      return this.useCases.filter((uc) => uc.priority === 'high').length
    },
    completedCount() {
      return this.useCases.filter((uc) => {
        const mainFlow = uc.main_flow || uc.tasks || []
        return uc.name && uc.goal && mainFlow.length > 0
      }).length
    },
    // Filtered use cases for non-grouped views
    filteredUseCases() {
      let filtered = [...this.useCases]

      // Apply role filter (hỗ trợ cả actor và role)
      if (this.roleFilter) {
        filtered = filtered.filter((uc) => {
          const actorName = (uc.actor?.name || uc.role?.name || 'Chưa rõ vai trò')
          return actorName === this.roleFilter
        })
      }

      // Apply search filter
      if (this.searchQuery) {
        const query = this.searchQuery.toLowerCase()
        filtered = filtered.filter(
          (uc) =>
            uc.name.toLowerCase().includes(query) ||
            uc.goal?.toLowerCase().includes(query) ||
            this.formatUsecaseId(uc).toLowerCase().includes(query)
        )
      }

      // Apply priority filter
      if (this.priorityFilter) {
        filtered = filtered.filter((uc) => uc.priority === this.priorityFilter)
      }

      return filtered
    },
    // Has active filters
    hasActiveFilters() {
      return this.searchQuery || this.roleFilter || this.priorityFilter
    },
    // Sorted use cases for table view
    sortedUseCases() {
      let sorted = [...this.filteredUseCases]

      sorted.sort((a, b) => {
        let aValue, bValue

        if (this.sortBy === 'name') {
          aValue = a.name || ''
          bValue = b.name || ''
        } else if (this.sortBy === 'priority') {
          const priorityOrder = { high: 3, medium: 2, low: 1 }
          aValue = priorityOrder[a.priority] || 0
          bValue = priorityOrder[b.priority] || 0
        } else if (this.sortBy === 'role') {
          // Hỗ trợ cả actor (mới) và role (cũ)
          aValue = (a.actor?.name || a.role?.name || 'Undefined')
          bValue = (b.actor?.name || b.role?.name || 'Undefined')
        } else if (this.sortBy === 'id') {
          // Mã UC-xxx hiển thị theo thứ tự trong danh sách → sắp theo đúng số đó
          aValue = this.getUseCaseIndex(a)
          bValue = this.getUseCaseIndex(b)
        } else {
          aValue = a[this.sortBy] || ''
          bValue = b[this.sortBy] || ''
        }

        // So sánh tự nhiên: "UC 2" đứng trước "UC 10", không phân biệt hoa thường/dấu
        const cmp = typeof aValue === 'number' && typeof bValue === 'number'
          ? aValue - bValue
          : String(aValue).localeCompare(String(bValue), 'vi', { numeric: true, sensitivity: 'base' })
        return this.sortOrder === 'asc' ? cmp : -cmp
      })

      return sorted
    },
    // Paginated use cases
    paginatedUseCases() {
      const startIndex = (this.pagination.currentPage - 1) * this.pagination.pageSize
      return this.sortedUseCases.slice(startIndex, startIndex + this.pagination.pageSize)
    },
    // Chỉ số trang đi theo danh sách; `watch.pageBounds` ghi vào `pagination` (computed không ghi trạng thái).
    pageBounds() {
      const startIndex = (this.pagination.currentPage - 1) * this.pagination.pageSize
      return {
        startIndex,
        endIndex: Math.min(startIndex + this.pagination.pageSize, this.sortedUseCases.length),
        totalPages: Math.ceil(this.sortedUseCases.length / this.pagination.pageSize),
      }
    },
    // Visible pages for pagination
    visiblePages() {
      const pages = []
      const totalPages = this.pagination.totalPages
      const currentPage = this.pagination.currentPage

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
    },
  },
  methods: {
    /** Thành viên khác đang mở form sửa use case này (realtime). */
    editorsOfUc(uc) {
      return editorsOf('usecase', String(uc.lineage_id || uc._id || uc.id || ''))
    },
    // Helper: Get usecase ID (support both _id and id for backward compatibility)
    getUsecaseId(uc) {
      if (!uc) return ''
      return String(uc._id || uc.id || '')
    },
    // Helper: Check if usecase is newly added
    isNewUsecase(uc) {
      if (!this.newUseCaseIds || this.newUseCaseIds.size === 0) return false
      const id = this.getUsecaseId(uc)
      return this.newUseCaseIds.has(id)
    },
    // Handle hover to remove highlight
    handleUsecaseHover(uc) {
      if (this.isNewUsecase(uc)) {
        const id = this.getUsecaseId(uc)
        this.newUseCaseIds.delete(id)
        // Emit event to parent to update newUseCaseIds
        this.$emit('remove-highlight', id)
      }
    },
    // Helper: Format usecase ID to short readable format (e.g., UC-001, UC-002)
    formatUsecaseId(uc, index = null) {
      if (!uc) return 'UC-???'
      const id = String(uc._id || uc.id || '')

      // Always try to use index-based format if available
      if (index !== null && index !== undefined) {
        const paddedIndex = String(index + 1).padStart(3, '0')
        return `UC-${paddedIndex}`
      }

      // Fallback: Try to extract number from ID or use hash
      const numericMatch = id.match(/\d+/)
      if (numericMatch) {
        const num = parseInt(numericMatch[0])
        return `UC-${String(num).padStart(3, '0')}`
      }

      // Last resort: use first 8 characters
      const shortId = id.length > 8 ? id.substring(0, 8) : id
      return `UC-${shortId.toUpperCase()}`
    },
    // Helper: Get usecase name for display
    getUsecaseName(uc) {
      if (!uc) return 'Use case không rõ'
      return uc.name || uc.goal || 'Use case chưa đặt tên'
    },
    // Helper: Get usecase index in all usecases for consistent ID formatting
    getUseCaseIndex(uc) {
      if (!uc) return null
      const id = this.getUsecaseId(uc)
      return this.useCases.findIndex((u) => this.getUsecaseId(u) === id)
    },
    // Use Case CRUD Operations
    // Khôi phục bản cũ từ Lịch sử: gửi lại nội dung cũ qua đường sửa thường (bump bản nháp, khoá lạc quan, realtime)
    async restoreRevision(snapshot) {
      const uc = this.viewingUsecase
      if (!uc?._id) return
      this.showHistory = false
      this.closeDetailModal()
      await this.$emit('updateUsecase', {
        usecaseId: String(uc._id),
        data: { ...snapshot, base_updated_at: uc.audit?.updated_at },
      })
    },
    async submitUsecaseForm(formData) {
      if (this.submitting) return
      this.submitting = true
      try {
        if (this.isEditing) {
          const usecaseId = String(formData._id || formData.id || '')
          if (!usecaseId) {
            console.warn('⚠️ No ID in submitted form — skipping update.')
            return
          }
          await this.$emit('updateUsecase', {
            usecaseId: usecaseId,
            data: formData,
          })
        } else {
          await this.$emit('addUsecase', formData)
        }
        this.closeUsecaseModal()
      } catch (error) {
        this.toast.error(formatErrorForDisplay(error, 'Không lưu được use case. Vui lòng thử lại.'))
      } finally {
        this.submitting = false
      }
    },
    async confirmDelete() {
      this.deleting = true
      try {
        const usecaseId = this.getUsecaseId(this.usecaseToDelete)
        await this.$emit('deleteUsecase', usecaseId)
        this.closeDeleteModal()
      } catch (error) {
        console.error('Deletion failed from parent:', error)
        this.toast.error('Xoá use case thất bại')
      } finally {
        this.deleting = false
      }
    },

    // Modal Management
    showAddUsecaseModal() {
      this.usecaseForm = this.getEmptyForm()
      this.isEditing = false
      this.showUsecaseModal = true
    },

    showEditUsecaseModal(usecase) {
      this.usecaseForm = { ...usecase }
      this.isEditing = true
      this.showUsecaseModal = true
    },

    openUsecaseById(id) {
      const uc = (this.useCases || []).find((u) => String(u._id || u.id) === String(id))
      if (uc) this.showUsecaseDetail(uc)
    },

    showDeleteConfirm(usecase) {
      this.usecaseToDelete = usecase
      this.showDeleteModal = true
    },

    showUsecaseDetail(usecase) {
      this.viewingUsecase = { ...usecase }
      this.showDetailModal = true
      this.$nextTick(() => this.$el?.querySelector?.('.detail-modal')?.focus())
    },

    /** Duyệt use case trước/sau trong hộp chi tiết, theo đúng thứ tự đang lọc + sắp xếp của danh sách. */
    // Số test case trỏ tới từng use case (khớp `_id` hoặc `lineage_id`, như bảng độ phủ ở tab Test case).
    async loadTcStats() {
      if (!this.projectId || !this.versionId) return
      try {
        const { data } = await getTestCasesByProject(this.projectId, { versionId: this.versionId })
        const stats = {}
        for (const tc of data?.data || data || []) {
          for (const id of new Set((tc.source_requirement_ids || []).map(String))) {
            const s = (stats[id] ||= { total: 0, passed: 0, failed: 0 })
            s.total++
            if (tc.status === 'passed') s.passed++
            else if (tc.status === 'failed' || tc.status === 'blocked') s.failed++
          }
        }
        this.tcStats = stats
      } catch {
        this.tcStats = {}
      }
    },
    tcStatOf(uc) {
      const out = { total: 0, passed: 0, failed: 0 }
      for (const k of new Set([uc?._id, uc?.id, uc?.lineage_id].filter(Boolean).map(String))) {
        const s = this.tcStats[k]
        if (s) {
          out.total += s.total
          out.passed += s.passed
          out.failed += s.failed
        }
      }
      return out
    },
    goTestcases(uc, mode) {
      const q = mode === 'generate' ? { generateFor: String(uc._id) } : { usecase: String(uc._id) }
      this.$router.push({ path: `/project/${this.projectId}/testcases`, query: q })
    },
    stepDetail(d, event) {
      if (event && /INPUT|TEXTAREA|SELECT/.test(event.target?.tagName)) return
      const list = this.sortedUseCases || []
      const next = list[this.detailPos.index + d]
      if (!next) return
      this.viewingUsecase = { ...next }
      this.$el?.querySelector?.('.detail-modal-body')?.scrollTo?.({ top: 0 })
    },

    closeDetailModal() {
      this.showDetailModal = false
      this.viewingUsecase = null
    },

    editFromDetail() {
      if (this.viewingUsecase) {
        const usecaseToEdit = { ...this.viewingUsecase }
        this.closeDetailModal()
        this.showEditUsecaseModal(usecaseToEdit)
      }
    },

    closeUsecaseModal() {
      this.showUsecaseModal = false
      this.usecaseForm = this.getEmptyForm()
    },

    closeDeleteModal() {
      this.showDeleteModal = false
      this.usecaseToDelete = null
    },

    // Export Methods
    showExportModal() {
      this.projectInfo = {
        id: this.projectId,
        name: this.projectData.name || 'Project',
        version: this.versionId,
        description: this.projectData.description || '',
      }
      this.showExportModalFlag = true
    },

    closeExportModal() {
      this.showExportModalFlag = false
      this.selectedUseCases = []
    },

    // Form Helpers
    getEmptyForm() {
      return {
        name: '',
        description: '',
        actor: { name: '', description: '' },
        goal: '',
        business_reason: '',
        priority: 'medium',
        context: { module: '', scope: '', system: '' },
        trigger: { event: '', source: 'UI' },
        main_flow: [{ step: 1, actor: '', action: '', expected_result: '' }],
        inputs: [],
        outputs: [],
        preconditions: [],
        postconditions: [],
        rules: [],
        non_functional_constraints: [],
        exceptions: [],
        stakeholders: [],
        related_usecases: [],
        // Backward compatibility fields
        role: '',
        reason: '',
        tasks: [''],
        triggers: [],
        constraints: [],
      }
    },

    // UI Methods
    toggleUseCase(useCaseId) {
      this.expandedUseCaseId = this.expandedUseCaseId === useCaseId ? null : useCaseId
    },

    toggleGroup(role) {
      this.expandedGroups = {
        ...this.expandedGroups,
        [role]: !this.expandedGroups[role],
      }
      this.saveExpandedGroupsState()
    },

    formatLastModified(dateString) {
      if (!dateString) return 'Không rõ'
      return new Date(dateString).toLocaleDateString('vi-VN')
    },

    saveExpandedGroupsState() {
      localStorage.setItem('useCaseGroupsState', JSON.stringify(this.expandedGroups))
    },

    loadExpandedGroupsState() {
      try {
        const savedState = localStorage.getItem('useCaseGroupsState')
        return savedState ? JSON.parse(savedState) : {}
      } catch (error) {
        console.error('Error loading expanded groups state:', error)
        return {}
      }
    },
    loadViewMode() {
      try {
        const saved = localStorage.getItem('usecaseViewMode')
        return saved || 'table' // Default to table view
      } catch (error) {
        console.error('Error loading view mode:', error)
        return 'table'
      }
    },
    saveViewMode() {
      try {
        localStorage.setItem('usecaseViewMode', this.viewMode)
      } catch (error) {
        console.error('Error saving view mode:', error)
      }
    },
    // Column visibility methods
    loadColumnVisibility() {
      try {
        const saved = localStorage.getItem('usecaseColumnVisibility')
        if (saved) {
          const parsed = JSON.parse(saved)
          return { ...this.defaultVisibleColumns, ...parsed }
        }
      } catch (error) {
        console.error('Error loading column visibility:', error)
      }
      return { ...this.defaultVisibleColumns }
    },
    saveColumnVisibility() {
      try {
        localStorage.setItem('usecaseColumnVisibility', JSON.stringify(this.visibleColumns))
      } catch (error) {
        console.error('Error saving column visibility:', error)
      }
    },
    toggleColumn(columnKey) {
      // Ensure the key exists, default to true if not set
      if (this.visibleColumns[columnKey] === undefined) {
        this.visibleColumns[columnKey] = true
      }
      this.visibleColumns[columnKey] = !this.visibleColumns[columnKey]
      this.saveColumnVisibility()
    },
    resetColumns() {
      this.visibleColumns = { ...this.defaultVisibleColumns }
      this.saveColumnVisibility()
      this.toast.info('Đã đặt lại hiển thị cột')
    },
    // Sorting methods
    setSort(field) {
      if (this.sortBy === field) {
        this.sortOrder = this.sortOrder === 'asc' ? 'desc' : 'asc'
      } else {
        this.sortBy = field
        this.sortOrder = 'asc'
      }
    },
    // Pagination methods
    goToPage(page) {
      if (page !== '...') {
        this.pagination.currentPage = page
      }
    },
    previousPage() {
      if (this.pagination.currentPage > 1) {
        this.pagination.currentPage--
      }
    },
    nextPage() {
      if (this.pagination.currentPage < this.pagination.totalPages) {
        this.pagination.currentPage++
      }
    },
    handlePageSizeChange() {
      this.pagination.currentPage = 1
    },
    // Selection methods
    selectAllFiltered() {
      this.selectedUseCases = this.filteredUseCases.map((uc) => this.getUsecaseId(uc))
    },
    toggleSelectAll() {
      if (this.selectAll) {
        this.selectedUseCases = this.paginatedUseCases.map((uc) => this.getUsecaseId(uc))
      } else {
        this.selectedUseCases = []
      }
    },
    // Click outside handler for column menu
    handleClickOutsideColumnMenu(event) {
      if (!event || !event.target) return
      if (this.showColumnMenu && !event.target.closest('.column-visibility-menu')) {
        this.showColumnMenu = false
      }
    },
    // Filter dropdown methods
    toggleRoleFilter() {
      this.showRoleFilter = !this.showRoleFilter
      this.showPriorityFilter = false
    },
    togglePriorityFilter() {
      this.showPriorityFilter = !this.showPriorityFilter
      this.showRoleFilter = false
    },
    setRoleFilter(value) {
      this.roleFilter = value
      this.showRoleFilter = false
    },
    setPriorityFilter(value) {
      this.priorityFilter = value
      this.showPriorityFilter = false
    },
    getRoleFilterLabel() {
      if (this.roleFilter === '') return 'Tất cả vai trò'
      return this.roleFilter
    },
    getPriorityFilterLabel() {
      if (this.priorityFilter === '') return 'Tất cả mức ưu tiên'
      return this.priorityFilter.charAt(0).toUpperCase() + this.priorityFilter.slice(1)
    },
    handleClickOutsideFilters(event) {
      if (!event.target.closest('.filter-icon-wrapper')) {
        this.showRoleFilter = false
        this.showPriorityFilter = false
      }
    },
    // Bulk operations
    async bulkUpdateRole() {
      if (this.selectedUseCases.length === 0) {
        this.toast.warning('Chưa chọn use case')
        return
      }

      let roleToUpdate = this.bulkRoleValue

      // If creating new role, use newRoleName
      if (this.createNewRole && this.newRoleName) {
        roleToUpdate = this.newRoleName.trim()
      }

      if (!roleToUpdate) {
        this.toast.warning('Vui lòng chọn hoặc nhập vai trò')
        return
      }

      this.bulkLoading = true
      let successCount = 0
      let failCount = 0
      const total = this.selectedUseCases.length

      try {
        // Update each usecase individually
        for (const usecaseId of this.selectedUseCases) {
          try {
            // Get current usecase data
            const usecase = this.useCases.find((uc) => this.getUsecaseId(uc) === usecaseId)
            if (!usecase) {
              failCount++
              continue
            }

            // Prepare update data with actor (hỗ trợ cả actor và role)
            const updateData = {
              ...usecase,
              actor: {
                name: roleToUpdate,
                description: usecase.actor?.description || usecase.role?.description || ''
              },
            }

            await usecaseApi.updateUsecase(this.versionId, usecaseId, updateData)
            successCount++
          } catch (error) {
            console.error(`Error updating usecase ${usecaseId}:`, error)
            failCount++
          }
        }

        if (successCount > 0) {
          this.toast.success(
            `Đã đổi vai trò cho ${successCount} use case${
              failCount > 0 ? `, ${failCount} thất bại` : ''
            }`
          )
        } else {
          this.toast.error(`Không cập nhật được ${total} use case`)
        }

        this.selectedUseCases = []
        this.selectAll = false
        this.showBulkRoleModal = false
        this.bulkRoleValue = ''
        this.createNewRole = false
        this.newRoleName = ''

        // Emit event to parent to refresh usecases
        this.$emit('refresh')
      } catch (error) {
        console.error('Error bulk updating role:', error)
        const errorMessage = formatErrorForDisplay(error, 'Không cập nhật được use case')
        this.toast.error(errorMessage)
      } finally {
        this.bulkLoading = false
      }
    },
    async bulkUpdatePriority() {
      if (this.selectedUseCases.length === 0) {
        this.toast.warning('Chưa chọn use case')
        return
      }

      if (!this.bulkPriorityValue) {
        this.toast.warning('Vui lòng chọn độ ưu tiên')
        return
      }

      this.bulkLoading = true
      let successCount = 0
      let failCount = 0
      const total = this.selectedUseCases.length

      try {
        // Update each usecase individually
        for (const usecaseId of this.selectedUseCases) {
          try {
            // Get current usecase data
            const usecase = this.useCases.find((uc) => this.getUsecaseId(uc) === usecaseId)
            if (!usecase) {
              failCount++
              continue
            }

            // Prepare update data with priority
            const updateData = {
              ...usecase,
              priority: this.bulkPriorityValue,
            }

            await usecaseApi.updateUsecase(this.versionId, usecaseId, updateData)
            successCount++
          } catch (error) {
            console.error(`Error updating usecase ${usecaseId}:`, error)
            failCount++
          }
        }

        if (successCount > 0) {
          this.toast.success(
            `Đã đổi độ ưu tiên cho ${successCount} use case${
              failCount > 0 ? `, ${failCount} thất bại` : ''
            }`
          )
        } else {
          this.toast.error(`Không cập nhật được ${total} use case`)
        }

        this.selectedUseCases = []
        this.selectAll = false
        this.showBulkPriorityModal = false
        this.bulkPriorityValue = 'medium'

        // Emit event to parent to refresh usecases
        this.$emit('refresh')
      } catch (error) {
        console.error('Error bulk updating priority:', error)
        const errorMessage = formatErrorForDisplay(error, 'Không cập nhật được use case')
        this.toast.error(errorMessage)
      } finally {
        this.bulkLoading = false
      }
    },
    async bulkDelete() {
      if (this.selectedUseCases.length === 0) {
        this.toast.warning('Chưa chọn use case')
        return
      }

      if (
        !await appConfirm(
          `Bạn có chắc muốn xoá ${this.selectedUseCases.length} use case? Hành động này không thể hoàn tác.`
        )
      ) {
        return
      }

      this.bulkLoading = true
      let successCount = 0
      let failCount = 0
      const total = this.selectedUseCases.length

      try {
        // Delete each usecase individually
        for (const usecaseId of this.selectedUseCases) {
          try {
            await usecaseApi.deleteUsecase(this.versionId, usecaseId)
            successCount++
          } catch (error) {
            console.error(`Error deleting usecase ${usecaseId}:`, error)
            failCount++
          }
        }

        if (successCount > 0) {
          this.toast.success(
            `Đã xoá ${successCount} use case${failCount > 0 ? `, ${failCount} thất bại` : ''}`
          )
        } else {
          this.toast.error(`Không xoá được ${total} use case`)
        }

        this.selectedUseCases = []
        this.selectAll = false

        // Emit event to parent to refresh usecases
        this.$emit('refresh')
      } catch (error) {
        console.error('Error bulk deleting:', error)
        const errorMessage = formatErrorForDisplay(error, 'Không xoá được use case')
        this.toast.error(errorMessage)
      } finally {
        this.bulkLoading = false
      }
    },
  },
  created() {
    // Load column visibility from localStorage and merge with defaults
    const loadedColumns = this.loadColumnVisibility()
    // Merge loaded columns into visibleColumns, ensuring all keys exist
    Object.keys(this.defaultVisibleColumns).forEach((key) => {
      if (loadedColumns[key] !== undefined) {
        this.visibleColumns[key] = loadedColumns[key]
      } else {
        this.visibleColumns[key] = this.defaultVisibleColumns[key]
      }
    })
  },
  mounted() {
    // Add click outside listener for column menu
    document.addEventListener('click', this.handleClickOutsideColumnMenu)
    // Add click outside listener for filter dropdowns
    document.addEventListener('click', this.handleClickOutsideFilters)
  },
  beforeUnmount() {
    // Remove click outside listener
    document.removeEventListener('click', this.handleClickOutsideColumnMenu)
    document.removeEventListener('click', this.handleClickOutsideFilters)
  },

  watch: {
    versionId: {
      handler() {
        this.loadTcStats()
      },
      immediate: true,
    },
    // Mở thẳng chi tiết một use case: /project/:id/editor?open=<_id> (bảng lệnh Ctrl+K dùng đường này).
    openTarget: {
      handler(t) {
        if (!t) return
        const uc = (this.useCases || []).find((u) => String(u._id || u.id) === t)
        if (!uc) return
        this.showUsecaseDetail(uc)
        const { open, ...rest } = this.$route.query // eslint-disable-line no-unused-vars
        this.$router.replace({ query: rest })
      },
      immediate: true,
    },
    pageBounds: {
      handler(b) {
        Object.assign(this.pagination, b)
      },
      immediate: true,
    },
    useCases: {
      handler(newUseCases) {
        if (newUseCases && newUseCases.length > 0) {
          const groups = this.groupedUseCases
          let hasNewGroups = false

          Object.keys(groups).forEach((role) => {
            if (this.expandedGroups[role] === undefined) {
              this.expandedGroups[role] = true
              hasNewGroups = true
            }
          })

          if (hasNewGroups) {
            this.saveExpandedGroupsState()
          }
        }
      },
      immediate: true,
    },
    viewMode: {
      handler(newMode) {
        this.saveViewMode()
        // Reset pagination when switching views
        if (newMode === 'table') {
          this.pagination.currentPage = 1
        }
      },
    },
    selectedUseCases: {
      handler(newSelection) {
        this.selectAll =
          newSelection.length > 0 && newSelection.length === this.paginatedUseCases.length
      },
    },
    filteredUseCases: {
      handler() {
        // Reset to first page when filters change
        this.pagination.currentPage = 1
        // Clear selection when filters change
        this.selectedUseCases = []
        this.selectAll = false
      },
    },
  },
}
</script>

<style scoped src="./UseCaseMainContent.css"></style>
