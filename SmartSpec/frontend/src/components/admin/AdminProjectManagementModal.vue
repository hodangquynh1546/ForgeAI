<template>
  <div class="modal-overlay" @click.self="$emit('close')">
    <div class="modal-content extra-large">
      <div class="modal-header">
        <h3><span class="material-symbols-outlined">folder</span> Quản lý dự án</h3>
        <div class="header-actions">
          <div class="search-box">
            <span class="material-symbols-outlined">search</span>
            <input
              type="text"
              v-model="searchQuery"
              placeholder="Tìm kiếm dự án..."
              class="search-input"
            />
          </div>
          <button class="btn btn-primary" @click="showCreateProjectModal = true">
            <span class="material-symbols-outlined">add</span>
            Tạo dự án
          </button>
          <button class="close-btn" @click="$emit('close')">
            <span class="material-symbols-outlined">close</span>
          </button>
        </div>
      </div>

      <div class="modal-body">
        <!-- Filters -->
        <div class="filters-section">
          <div class="filter-group">
            <label>Trạng thái:</label>
            <select v-model="filters.status" class="filter-select">
              <option value="all">Tất cả</option>
              <option value="active">Đang hoạt động</option>
              <option value="archived">Đã lưu trữ</option>
              <option value="deleted">Đã xóa</option>
            </select>
          </div>
          <div class="filter-group">
            <label>Ngôn ngữ:</label>
            <select v-model="filters.language" class="filter-select">
              <option value="all">Tất cả</option>
              <option value="vi-VN">Tiếng Việt</option>
              <option value="en-US">Tiếng Anh</option>
            </select>
          </div>
          <div class="filter-group">
            <label>Sắp xếp:</label>
            <select v-model="filters.sortBy" class="filter-select">
              <option value="created_at">Ngày tạo</option>
              <option value="name">Tên</option>
              <option value="last_accessed">Truy cập cuối</option>
              <option value="member_count">Số thành viên</option>
            </select>
          </div>
          <button class="btn btn-secondary" @click="resetFilters">
            <span class="material-symbols-outlined">refresh</span>
            Đặt lại
          </button>
        </div>

        <!-- Projects Table -->
        <div class="table-container">
          <table class="projects-table">
            <thead>
              <tr>
                <th>Tên dự án</th>
                <th>Chủ sở hữu</th>
                <th>Thành viên</th>
                <th>Ngôn ngữ</th>
                <th>Phiên bản</th>
                <th>Truy cập cuối</th>
                <th>Trạng thái</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="project in paginatedProjects" :key="project.id">
                <td>
                  <div class="project-info">
                    <span class="material-symbols-outlined">folder</span>
                    <div class="project-details">
                      <div class="project-name">{{ project.name }}</div>
                      <div class="project-description">{{ project.description }}</div>
                    </div>
                  </div>
                </td>

                <td>{{ getOwner(project) }}</td>

                <td>{{ project.memberCount }} thành viên</td>

                <td><span class="language-badge">{{ getLanguageDisplay(project.language) }}</span></td>

                <td>
                  <div class="version-info">
                    <span class="version-number">v1.0</span>
                    <span class="version-date">{{ formatDate(project.createdAt) }}</span>
                  </div>
                </td>

                <td>{{ formatLastAccessed(project.lastAccessedAt) }}</td>

                <td>
                  <span class="status-badge" :class="getProjectStatus(project)">
                    {{ getStatusDisplay(project) }}
                  </span>
                </td>

                <td>
                  <div class="action-buttons">
                    <button class="btn-icon" @click="viewProject(project)" title="Xem chi tiết">
                      <span class="material-symbols-outlined">visibility</span>
                    </button>
                    <button class="btn-icon" @click="editProject(project)" title="Chỉnh sửa">
                      <span class="material-symbols-outlined">edit</span>
                    </button>
                    <button
                      class="btn-icon"
                      :class="{ danger: !project.isTrashed }"
                      @click="toggleProjectStatus(project)"
                      :title="project.isTrashed ? 'Khôi phục' : 'Lưu trữ'"
                    >
                      <span class="material-symbols-outlined">
                        {{ project.isTrashed ? 'restore_from_trash' : 'archive' }}
                      </span>
                    </button>
                    <button
                      class="btn-icon danger"
                      @click="deleteProject(project)"
                      title="Xóa vĩnh viễn"
                    >
                      <span class="material-symbols-outlined">delete</span>
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>

          <!-- Empty State -->
          <div v-if="filteredProjects.length === 0" class="empty-state">
            <span class="material-symbols-outlined">folder_off</span>
            <h4>Không tìm thấy dự án</h4>
            <p>Không có dự án nào phù hợp với tiêu chí tìm kiếm của bạn.</p>
            <button class="btn btn-primary" @click="resetFilters">
              <span class="material-symbols-outlined">refresh</span>
              Đặt lại bộ lọc
            </button>
          </div>
        </div>

        <!-- Pagination -->
        <div v-if="filteredProjects.length > 0" class="pagination-section">
          <div class="pagination-info">
            Hiển thị {{ pagination.start }}-{{ pagination.end }} của
            {{ filteredProjects.length }} dự án
          </div>
          <div class="pagination-controls">
            <button
              class="btn-pagination"
              :disabled="pagination.currentPage === 1"
              @click="changePage(pagination.currentPage - 1)"
            >
              <span class="material-symbols-outlined">chevron_left</span>
            </button>

            <button
              v-for="page in pagination.pages"
              :key="page"
              class="btn-pagination"
              :class="{ active: page === pagination.currentPage }"
              @click="changePage(page)"
            >
              {{ page }}
            </button>

            <button
              class="btn-pagination"
              :disabled="pagination.currentPage === pagination.totalPages"
              @click="changePage(pagination.currentPage + 1)"
            >
              <span class="material-symbols-outlined">chevron_right</span>
            </button>
          </div>
          <div class="page-size">
            <label>Hiển thị:</label>
            <select v-model="pagination.pageSize" class="page-size-select">
              <option value="10">10</option>
              <option value="25">25</option>
              <option value="50">50</option>
            </select>
          </div>
        </div>
      </div>
    </div>

    <!-- Create Project Modal -->
    <AdminCreateProjectModal
      v-if="showCreateProjectModal"
      @create="handleCreateProject"
      @close="showCreateProjectModal = false"
    />

    <!-- Edit Project Modal -->
    <AdminEditProjectModal
      v-if="showEditProjectModal"
      :project="editingProject"
      @save="handleUpdateProject"
      @close="showEditProjectModal = false"
    />

    <!-- Project Details Modal -->
    <AdminProjectDetailsModal
      v-if="showProjectDetailsModal"
      :project="selectedProject"
      @close="showProjectDetailsModal = false"
    />

    <!-- Manage Members Modal -->
    <AdminManageMembersModal
      v-if="showManageMembersModal"
      :project="selectedProject"
      @close="showManageMembersModal = false"
    />

    <!-- Delete Confirmation Modal -->
    <AdminConfirmModal
      v-if="showDeleteModal"
      title="Xóa dự án"
      :message="`Bạn có chắc chắn muốn xóa vĩnh viễn dự án ${deletingProject?.name}? Tất cả dữ liệu sẽ bị mất và không thể khôi phục.`"
      confirm-text="Xóa vĩnh viễn"
      cancel-text="Hủy"
      type="danger"
      :requires-confirmation="true"
      confirmation-text="DELETE"
      @confirm="confirmDeleteProject"
      @cancel="showDeleteModal = false"
    />
  </div>
</template>

<script setup>
 import { ref, reactive, computed, onMounted, watch, watchEffect } from 'vue'
 import axiosClient from '@/utils/axiosClient.js'
// import AdminCreateProjectModal from './AdminCreateProjectModal.vue'
 import AdminEditProjectModal from './AdminEditProjectModal.vue'
 import AdminProjectDetailsModal from './AdminProjectDetailsModal.vue'
 import AdminManageMembersModal from './AdminManageMembersModal.vue'
 import AdminConfirmModal from './AdminConfirmModal.vue'

defineEmits(['close'])

// Modal states
const showCreateProjectModal = ref(false)
const showEditProjectModal = ref(false)
const showProjectDetailsModal = ref(false)
const showManageMembersModal = ref(false)
const showDeleteModal = ref(false)

// Data
const projects = ref([])
const editingProject = ref(null)
const selectedProject = ref(null)
const deletingProject = ref(null)

const searchQuery = ref('')
const filters = reactive({
  status: 'all',
  language: 'all',
  sortBy: 'created_at',
})

const pagination = reactive({
  currentPage: 1,
  pageSize: 10,
  totalPages: 1,
  start: 0,
  end: 0,
  pages: [],
})

// Computed
const filteredProjects = computed(() => {
  let filtered = projects.value.filter((project) => {
    const matchesSearch =
      project.name.toLowerCase().includes(searchQuery.value.toLowerCase()) ||
      project.description.toLowerCase().includes(searchQuery.value.toLowerCase())
    const matchesLanguage = filters.language === 'all' || project.language === filters.language
    const matchesStatus =
      filters.status === 'all' ||
      (filters.status === 'active' && !project.status?.is_trashed) ||
      (filters.status === 'archived' && project.status?.is_trashed) ||
      (filters.status === 'deleted' && project.status?.is_trashed)

    return matchesSearch && matchesLanguage && matchesStatus
  })

  // Sort
  filtered.sort((a, b) => {
    switch (filters.sortBy) {
      case 'name':
        return a.name.localeCompare(b.name)
      case 'last_accessed':
        return new Date(b.last_accessed_at) - new Date(a.last_accessed_at)
      case 'member_count':
        return b.members.length - a.members.length
      default:
        return new Date(b.created_at) - new Date(a.created_at)
    }
  })

  return filtered
})

const paginatedProjects = computed(() => {
  const start = (pagination.currentPage - 1) * pagination.pageSize
  return filteredProjects.value.slice(start, start + pagination.pageSize)
})
// Số thứ tự "từ … đến …" của trang hiện tại (tách khỏi computed để computed không ghi trạng thái).
watchEffect(() => {
  const start = (pagination.currentPage - 1) * pagination.pageSize
  pagination.start = start + 1
  pagination.end = Math.min(start + pagination.pageSize, filteredProjects.value.length)
})

// Methods
const loadProjects = async () => {
  try {
    const res = await axiosClient.get('/api/projects/admin/all')
    console.log('🔥 Response dự án:', res.data)

    if (res.data && res.data.status === 'Success') {
      const items = res.data.data || []

      projects.value = items.map((p) => ({
        id: p.id,
        name: p.name || 'Không có tên',
        description: p.description || '',
        language: p.language || 'vi-VN',
        owner: p.owner || null,
        memberCount: p.memberCount || 0,
        acceptedMembers: p.acceptedMembers || 0,
        pendingMembers: p.pendingMembers || 0,
        isTrashed: p.isTrashed || false,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
        lastAccessedAt: p.lastAccessedAt,
      }))

      updatePagination()
      console.log('✅ Projects loaded:', projects.value)
    } else {
      console.warn('⚠️ API trả về lỗi:', res.data)
      projects.value = []
    }
  } catch (error) {
    console.error('❌ Lỗi khi tải danh sách dự án:', error)
    projects.value = []
  }
}


const updatePagination = () => {
  pagination.totalPages = Math.ceil(filteredProjects.value.length / pagination.pageSize)
  pagination.pages = Array.from({ length: Math.min(5, pagination.totalPages) }, (_, i) => {
    let start = Math.max(1, pagination.currentPage - 2)
    return start + i
  }).filter((page) => page <= pagination.totalPages)
}

const changePage = (page) => {
  if (page >= 1 && page <= pagination.totalPages) {
    pagination.currentPage = page
  }
}

const getOwner = (project) => {
  return project.owner?.email || 'Không xác định'
}

const getLanguageDisplay = (language) => {
  const languages = {
    'vi-VN': 'VI',
    'en-US': 'EN',
  }
  return languages[language] || language
}

const getProjectStatus = (project) => {
  return project.isTrashed ? 'archived' : 'active'
}

const getStatusDisplay = (project) => {
  return project.isTrashed ? 'Đã lưu trữ' : 'Đang hoạt động'
}


const formatDate = (date) => {
  if (!date) return 'N/A'
  return new Date(date).toLocaleDateString('vi-VN')
}

const formatLastAccessed = (date) => {
  if (!date) return 'Chưa truy cập'
  const now = new Date()
  const diff = now.getTime() - new Date(date).getTime()
  const days = Math.floor(diff / (1000 * 60 * 60 * 24))

  if (days === 0) return 'Hôm nay'
  if (days === 1) return '1 ngày trước'
  if (days < 7) return `${days} ngày trước`
  if (days < 30) return `${Math.floor(days / 7)} tuần trước`
  return `${Math.floor(days / 30)} tháng trước`
}

const viewProject = (project) => {
  selectedProject.value = project
  showProjectDetailsModal.value = true
}

const editProject = (project) => {
  editingProject.value = { ...project }
  showEditProjectModal.value = true
}

const toggleProjectStatus = (project) => {
  project.status.is_trashed = !project.status.is_trashed
  project.status.trashed_at = project.status.is_trashed ? new Date() : null
  // In real app, call API to update status
}

const deleteProject = (project) => {
  deletingProject.value = project
  showDeleteModal.value = true
}

const confirmDeleteProject = async () => {
  if (deletingProject.value) {
    // In real app, call API to delete project
    projects.value = projects.value.filter((p) => p.id !== deletingProject.value.id)
    showDeleteModal.value = false
    deletingProject.value = null
  }
}

const handleCreateProject = (projectData) => {
  const newProject = {
    id: Date.now().toString(),
    ...projectData,
    members: [
      {
        user_id: '1', // current user
        name: 'Quản trị viên',
        avatar_url: null,
        role: 'owner',
      },
    ],
    current_version: {
      version_number: 1,
      created_at: new Date(),
    },
    last_accessed_at: new Date(),
    created_at: new Date(),
    status: {
      is_trashed: false,
      trashed_at: null,
    },
  }
  projects.value.unshift(newProject)
  showCreateProjectModal.value = false
  updatePagination()
}

const handleUpdateProject = (projectData) => {
  const index = projects.value.findIndex((p) => p.id === projectData.id)
  if (index > -1) {
    projects.value[index] = { ...projects.value[index], ...projectData }
  }
  showEditProjectModal.value = false
}

const resetFilters = () => {
  searchQuery.value = ''
  filters.status = 'all'
  filters.language = 'all'
  filters.sortBy = 'created_at'
  pagination.currentPage = 1
}

// Watchers
watch([() => filters.status, () => filters.language, () => filters.sortBy, searchQuery], () => {
  pagination.currentPage = 1
  updatePagination()
})

watch(
  () => pagination.pageSize,
  () => {
    pagination.currentPage = 1
    updatePagination()
  }
)

watch(filteredProjects, updatePagination)

onMounted(() => {
  loadProjects()
})
</script>

<style scoped>
.modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 1000;
  padding: 20px;
}

.modal-content.extra-large {
  max-width: 1200px;
  width: 100%;
  background: white;
  max-height: 90vh;
}

.modal-header {
  padding: 24px;
  border-bottom: 1px solid var(--border);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 20px;
}

.modal-header h3 {
  margin: 0;
  color: var(--ink);
  font-size: 20px;
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 8px;
  white-space: nowrap;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 16px;
  flex: 1;
  justify-content: flex-end;
}

.search-box {
  position: relative;
  display: flex;
  align-items: center;
  flex: 1;
  max-width: 300px;
}

.search-box .material-symbols-outlined {
  position: absolute;
  left: 12px;
  color: var(--muted);
  font-size: 20px;
}

.search-input {
  width: 100%;
  padding: 10px 12px 10px 40px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  font-size: 14px;
  transition: all 0.2s;
}

.search-input:focus {
  outline: none;
  border-color: var(--ink);
  box-shadow: 0 0 0 3px rgba(10, 10, 10, 0.1);
}

.close-btn {
  background: none;
  border: none;
  color: var(--muted);
  cursor: pointer;
  padding: 8px;
  border-radius: 999px;
  transition: all 0.2s;
  display: flex;
  align-items: center;
  justify-content: center;
}

.close-btn:hover {
  background: var(--bg);
  color: var(--ink);
}

.modal-body {
  padding: 0;
  display: flex;
  flex-direction: column;
  height: calc(90vh - 80px);
}

.filters-section {
  padding: 20px 24px;
  border-bottom: 1px solid var(--border);
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
  background: var(--bg);
}

.filter-group {
  display: flex;
  align-items: center;
  gap: 8px;
}

.filter-group label {
  font-size: 14px;
  color: var(--text);
  font-weight: 500;
  white-space: nowrap;
}

.filter-select {
  padding: 8px 12px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  font-size: 14px;
  background: white;
  min-width: 120px;
}

.table-container {
  flex: 1;
  overflow: auto;
  padding: 0;
}

.projects-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 14px;
}

.projects-table th {
  background: var(--bg);
  padding: 12px 16px;
  text-align: left;
  font-weight: 600;
  color: var(--text);
  border-bottom: 1px solid var(--border);
  position: sticky;
  top: 0;
  z-index: 10;
}

.projects-table td {
  padding: 16px;
  border-bottom: 1px solid var(--border);
  vertical-align: middle;
}

.projects-table tr:hover {
  background: var(--bg);
}

.project-info {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.project-icon {
  width: 40px;
  height: 40px;
  border-radius: var(--radius-sm);
  background: var(--ink);
  display: flex;
  align-items: center;
  justify-content: center;
  color: white;
  flex-shrink: 0;
}

.project-details {
  display: flex;
  flex-direction: column;
}

.project-name {
  font-weight: 600;
  color: var(--ink);
  margin-bottom: 4px;
}

.project-description {
  font-size: 12px;
  color: var(--muted);
  line-height: 1.3;
}

.owner-info {
  display: flex;
  align-items: center;
  gap: 8px;
}

.user-avatar.small {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  overflow: hidden;
  border: 2px solid var(--border);
}

.user-avatar.small img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.owner-name {
  font-size: 14px;
  color: var(--text);
}

.members-info {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.member-avatars {
  display: flex;
  gap: -8px;
}

.member-avatar {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  overflow: hidden;
  border: 2px solid white;
  background: var(--sunken);
}

.member-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.more-members {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: var(--sunken);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  color: var(--muted);
  font-weight: 600;
  border: 2px solid white;
}

.member-count {
  font-size: 12px;
  color: var(--muted);
}

.language-badge {
  padding: 4px 8px;
  background: var(--sunken);
  color: var(--ink);
  border-radius: var(--radius-field);
  font-size: 12px;
  font-weight: 600;
}

.version-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.version-number {
  font-weight: 600;
  color: var(--ink);
  font-size: 14px;
}

.version-date {
  font-size: 12px;
  color: var(--muted);
}

.last-accessed {
  font-size: 13px;
  color: var(--muted);
}

.status-badge {
  padding: 6px 12px;
  border-radius: var(--radius-field);
  font-size: 12px;
  font-weight: 600;
  text-transform: capitalize;
}

.status-badge.active {
  background: var(--bg);
  color: var(--success);
}

.status-badge.archived {
  background: var(--bg);
  color: var(--warning);
}

.action-buttons {
  display: flex;
  gap: 4px;
}

.btn-icon {
  background: none;
  border: none;
  color: var(--muted);
  cursor: pointer;
  padding: 6px;
  border-radius: var(--radius-sm);
  transition: all 0.2s;
  display: flex;
  align-items: center;
  justify-content: center;
}

.btn-icon:hover {
  background: var(--sunken);
  color: var(--ink);
}

.btn-icon.danger:hover {
  background: var(--border);
  color: var(--danger);
}

.empty-state {
  padding: 60px 20px;
  text-align: center;
  color: var(--muted);
}

.empty-state .material-symbols-outlined {
  font-size: 64px;
  color: var(--muted);
  margin-bottom: 16px;
}

.empty-state h4 {
  font-size: 18px;
  font-weight: 600;
  color: var(--text);
  margin: 0 0 8px 0;
}

.empty-state p {
  margin: 0 0 20px 0;
}

.pagination-section {
  padding: 20px 24px;
  border-top: 1px solid var(--border);
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: var(--bg);
}

.pagination-info {
  font-size: 14px;
  color: var(--muted);
}

.pagination-controls {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
  justify-content: center;
}

.btn-pagination {
  padding: 8px 12px;
  border: 1px solid var(--border-strong);
  background: white;
  color: var(--text);
  cursor: pointer;
  border-radius: 999px;
  font-size: 14px;
  transition: all 0.2s;
  min-width: 40px;
}

.btn-pagination:hover:not(:disabled) {
  background: var(--sunken);
  border-color: var(--border-strong);
}

.btn-pagination.active {
  background: var(--ink);
  color: white;
  border-color: var(--ink);
}

.btn-pagination:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.page-size {
  display: flex;
  align-items: center;
  gap: 8px;
}

.page-size label {
  font-size: 14px;
  color: var(--text);
}

.page-size-select {
  padding: 6px 8px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  font-size: 14px;
  background: white;
}

.btn {
  padding: 8px 16px;
  border: none;
  border-radius: 999px;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s;
  display: flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
}

.btn-primary {
  background: var(--ink);
  color: white;
}

.btn-primary:hover {
  background: var(--ink);
}

.btn-secondary {
  background: var(--bg);
  color: var(--text);
  border: 1px solid var(--border);
}

.btn-secondary:hover {
  background: var(--sunken);
}

@media (max-width: 768px) {
  .modal-header {
    flex-direction: column;
    align-items: stretch;
    gap: 12px;
  }

  .header-actions {
    justify-content: space-between;
  }

  .filters-section {
    flex-direction: column;
    align-items: stretch;
  }

  .filter-group {
    justify-content: space-between;
  }

  .projects-table {
    font-size: 12px;
  }

  .projects-table th,
  .projects-table td {
    padding: 8px 12px;
  }

  .action-buttons {
    flex-direction: column;
  }

  .pagination-section {
    flex-direction: column;
    gap: 12px;
    align-items: stretch;
  }

  .pagination-controls {
    justify-content: center;
  }
}
</style>