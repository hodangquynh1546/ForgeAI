<template>
  <div class="homepage">
    <PageBackdrop />
    <div class="app-container">
      <Sidebar
        :user="user"
        @new="openNewProjectModal"
        @navigate="navigateTo"
        @logout="logout"
        @open-personal="openPersonalInfo"
      />
      
      <!-- Preview Modal -->
      <PreviewModal
        v-if="isPreviewModalVisible"
        :is-visible="isPreviewModalVisible"
        :project-id="previewData.projectId"
        :version-id="previewData.versionId"
        :version-data="previewData.versionData"
        @close="closePreviewModal"
        @approved="handlePreviewApproved"
        @changes-updated="handleChangesUpdated"
        @modal-closing="handlePreviewModalClosing"
      />

      <div ref="mainEl" class="main-content">
        <header class="page-header">
          <h1>Dự án</h1>

          <!-- Bulk Actions khi có project được chọn -->
          <div v-if="selectedProjects.length > 0" class="bulk-actions">
            <span class="selected-count">{{ selectedProjects.length }} đã chọn</span>
            <button
              v-if="currentView !== 'trash'"
              @click="bulkMoveToTrash"
              class="btn-bulk btn-bulk-delete"
            >
              <span class="material-symbols-outlined">delete</span>
              Chuyển vào thùng rác
            </button>
            <button
              v-if="currentView === 'trash'"
              @click="bulkRestore"
              class="btn-bulk btn-bulk-restore"
            >
              <span class="material-symbols-outlined">restore</span>
              Khôi phục
            </button>
            <button
              v-if="currentView === 'trash'"
              @click="bulkDeletePermanently"
              class="btn-bulk btn-bulk-delete"
            >
              <span class="material-symbols-outlined">delete_forever</span>
              Xoá vĩnh viễn
            </button>
            <button @click="clearSelection" class="btn-bulk btn-bulk-cancel">
              <span class="material-symbols-outlined">close</span>
              Huỷ
            </button>
          </div>

          <div v-else class="header-actions">
            <button
              @click="openInvitationsModal"
              class="btn-icon invitations-btn"
              :title="myInvitations.length ? `Bạn có ${myInvitations.length} lời mời vào dự án đang chờ` : 'Lời mời dự án'"
              :aria-label="myInvitations.length ? `Lời mời dự án: ${myInvitations.length} đang chờ bạn trả lời` : 'Lời mời dự án'"
            >
              <span class="material-symbols-outlined">group</span>
              <span v-if="myInvitations.length > 0" class="invitation-badge">
                {{ myInvitations.length }}
              </span>
            </button>

            <NotificationBell
              :invitations="myInvitations"
              @accept-invite="handleAcceptInvitation"
              @reject-invite="handleRejectInvitation"
            />
            <AccountMenu />
          </div>
        </header>

        <div class="content-area">
          <!-- Filter Section -->
          <div class="filter-section">
            <div class="filter-controls">
              <div class="search-input-container">
                <span class="material-symbols-outlined search-icon">search</span>
                <input
                  v-model="searchQuery"
                  type="text"
                  placeholder="Tìm dự án..."
                  class="search-input"
                />
              </div>
              <div class="filter-icon-wrapper">
                <button 
                  class="filter-icon-btn" 
                  @click.stop="toggleLanguageFilter"
                  :title="getLanguageFilterLabel()"
                >
                  <span class="material-symbols-outlined">language</span>
                </button>
                <div 
                  v-if="showLanguageFilter" 
                  class="filter-dropdown-menu"
                  @click.stop
                >
                  <button 
                    class="filter-option" 
                    :class="{ active: languageFilter === '' }"
                    @click="setLanguageFilter('')"
                  >
                    <span class="material-symbols-outlined">public</span>
                    Tất cả ngôn ngữ
                  </button>
                  <button 
                    class="filter-option" 
                    :class="{ active: languageFilter === 'vi-VN' }"
                    @click="setLanguageFilter('vi-VN')"
                  >
                    <span class="material-symbols-outlined">flag</span>
                    Tiếng Việt
                  </button>
                  <button 
                    class="filter-option" 
                    :class="{ active: languageFilter === 'en-US' }"
                    @click="setLanguageFilter('en-US')"
                  >
                    <span class="material-symbols-outlined">flag</span>
                    Tiếng Anh
                  </button>
                </div>
              </div>
              <div class="filter-icon-wrapper">
                <button 
                  class="filter-icon-btn" 
                  @click.stop="toggleSortFilter"
                  :title="getSortFilterLabel()"
                >
                  <span class="material-symbols-outlined">sort</span>
                </button>
                <div 
                  v-if="showSortFilter" 
                  class="filter-dropdown-menu"
                  @click.stop
                >
                  <button 
                    class="filter-option" 
                    :class="{ active: sortBy === 'updatedAt' }"
                    @click="setSortBy('updatedAt')"
                  >
                    <span class="material-symbols-outlined">schedule</span>
                    Cập nhật gần nhất
                  </button>
                  <button 
                    class="filter-option" 
                    :class="{ active: sortBy === 'createdAt' }"
                    @click="setSortBy('createdAt')"
                  >
                    <span class="material-symbols-outlined">calendar_today</span>
                    Ngày tạo
                  </button>
                  <button 
                    class="filter-option" 
                    :class="{ active: sortBy === 'name' }"
                    @click="setSortBy('name')"
                  >
                    <span class="material-symbols-outlined">text_fields</span>
                    Tên
                  </button>
                </div>
              </div>
            </div>
            <div class="quick-filters" role="group" aria-label="Lọc nhanh">
              <button
                v-for="f in QUICK_FILTERS"
                :key="f.key"
                type="button"
                class="quick-chip"
                :class="{ on: quickFilter === f.key }"
                :aria-pressed="quickFilter === f.key"
                @click="setQuickFilter(f.key)"
              >
                <span v-if="f.icon" class="material-symbols-outlined" aria-hidden="true">{{ f.icon }}</span>
                {{ f.label }}<span v-if="f.key !== 'all'" class="quick-count">{{ quickCount(f.key) }}</span>
              </button>
            </div>
            <div class="filter-stats">
              <span class="stat-text">{{ filteredProjects.length }} dự án</span>
              <span v-if="languageFilter" class="language-badge" :class="languageFilter">
                {{ languageLabel }}
              </span>
            </div>
          </div>

          <!-- Recent Projects -->
          <div v-if="currentView === 'recent-projects'" class="projects-view">
            <div class="section-header">
              <h2>Dự án gần đây</h2>
            </div>
            <div v-if="filteredProjects.length > 0" class="projects-grid">
              <ProjectCard
                v-for="p in filteredProjects"
                :key="p._id"
                :project="p"
                :summary="summaries[p._id] || null"
                :pinned="pinnedIds.includes(p._id)"
                @toggle-pin="togglePin"
                :show-multi-select="isMultiSelectMode"
                :is-selected="selectedProjects.includes(p._id)"
                @open="openProject"
                @edit="handleEditProject"
                @delete="confirmMoveToTrash"
                @share="openShareModal"
                @leave="handleLeaveProject"
                @restore="restoreProject"
                @delete-permanently="confirmDeletePermanently"
                @selection-toggle="handleSelectionToggle"
                @open-preview="openPreviewModal"
              />
            </div>
            <div v-else-if="quickFilter !== 'all' && currentView !== 'trash' && currentProjects.length" class="quick-empty">
              {{ quickFilter === 'pinned' ? 'Chưa ghim dự án nào ở mục này.' : 'Không có dự án nào cần chú ý.' }}
              <button type="button" class="quick-chip" @click="setQuickFilter('all')">Xem tất cả</button>
            </div>
            <div v-else class="empty-state">
              <div class="empty-icon">
                <span class="material-symbols-outlined">folder_open</span>
              </div>
              <h3>Chưa có dự án gần đây</h3>
              <p>Các dự án bạn làm việc gần đây sẽ hiện ở đây</p>
              <div class="empty-actions">
                <button class="btn-primary" @click="openNewProjectModal">
                  <span class="material-symbols-outlined">add</span>
                  Tạo dự án mới
                </button>
                <router-link to="/help" class="btn-guide">
                  <span class="material-symbols-outlined">menu_book</span>
                  Hướng dẫn bắt đầu
                </router-link>
              </div>
            </div>
          </div>

          <!-- My Projects -->
          <div v-if="currentView === 'my-projects'" class="projects-view">
            <div class="section-header">
              <h2>Dự án của tôi</h2>
              <span v-if="quota && quota.limit !== null" class="quota-pill" :class="{ full: quotaFull, near: quotaNear }" :title="'Tính cả dự án tự tạo và dự án được mời vào'">
                Đang dùng {{ quota.used }}/{{ quota.limit }} dự án
              </span>
              <button v-if="quotaFull || quotaNear" type="button" class="quota-ask" @click="askMoreProjects">
                <span class="material-symbols-outlined" aria-hidden="true">support_agent</span>Xin nâng giới hạn
              </button>
            </div>
            <div v-if="filteredProjects.length > 0" class="projects-grid">
              <ProjectCard
                v-for="p in filteredProjects"
                :key="p._id"
                :project="p"
                :summary="summaries[p._id] || null"
                :pinned="pinnedIds.includes(p._id)"
                @toggle-pin="togglePin"
                :show-multi-select="isMultiSelectMode"
                :is-selected="selectedProjects.includes(p._id)"
                @open="openProject"
                @edit="handleEditProject"
                @delete="confirmMoveToTrash"
                @share="openShareModal"
                @leave="handleLeaveProject"
                @restore="restoreProject"
                @delete-permanently="confirmDeletePermanently"
                @selection-toggle="handleSelectionToggle"
                @open-preview="openPreviewModal"
              />
            </div>
            <div v-else-if="quickFilter !== 'all' && currentView !== 'trash' && currentProjects.length" class="quick-empty">
              {{ quickFilter === 'pinned' ? 'Chưa ghim dự án nào ở mục này.' : 'Không có dự án nào cần chú ý.' }}
              <button type="button" class="quick-chip" @click="setQuickFilter('all')">Xem tất cả</button>
            </div>
            <div v-else class="empty-state">
              <div class="empty-icon">
                <span class="material-symbols-outlined">create_new_folder</span>
              </div>
              <h3>Chưa có dự án</h3>
              <p>Tạo dự án đầu tiên để bắt đầu</p>
              <div class="empty-actions">
                <button class="btn-primary" @click="openNewProjectModal">
                  <span class="material-symbols-outlined">add</span>
                  Tạo dự án mới
                </button>
                <router-link to="/help" class="btn-guide">
                  <span class="material-symbols-outlined">menu_book</span>
                  Hướng dẫn bắt đầu
                </router-link>
              </div>
            </div>
          </div>

          <!-- Shared Projects -->
          <div v-if="currentView === 'shared-projects'" class="projects-view">
            <div class="section-header">
              <h2>Dự án được chia sẻ</h2>
            </div>
            <div v-if="filteredProjects.length > 0" class="projects-grid">
              <ProjectCard
                v-for="p in filteredProjects"
                :key="p._id"
                :project="p"
                :summary="summaries[p._id] || null"
                :pinned="pinnedIds.includes(p._id)"
                @toggle-pin="togglePin"
                :show-multi-select="isMultiSelectMode"
                :is-selected="selectedProjects.includes(p._id)"
                @open="openProject"
                @edit="handleEditProject"
                @delete="confirmMoveToTrash"
                @share="openShareModal"
                @leave="handleLeaveProject"
                @restore="restoreProject"
                @delete-permanently="confirmDeletePermanently"
                @selection-toggle="handleSelectionToggle"
                @open-preview="openPreviewModal"
              />
            </div>
            <div v-else-if="quickFilter !== 'all' && currentView !== 'trash' && currentProjects.length" class="quick-empty">
              {{ quickFilter === 'pinned' ? 'Chưa ghim dự án nào ở mục này.' : 'Không có dự án nào cần chú ý.' }}
              <button type="button" class="quick-chip" @click="setQuickFilter('all')">Xem tất cả</button>
            </div>
            <div v-else class="empty-state">
              <div class="empty-icon">
                <span class="material-symbols-outlined">people</span>
              </div>
              <h3>Chưa có dự án được chia sẻ</h3>
              <p>Dự án được chia sẻ với bạn sẽ hiện ở đây</p>
            </div>
          </div>

          <!-- Trash -->
          <div v-if="currentView === 'trash'" class="projects-view">
            <div class="section-header">
              <h2>Dự án trong thùng rác</h2>
              <p>Dự án đã chuyển vào thùng rác</p>
            </div>
            <div v-if="filteredProjects.length > 0" class="projects-grid">
              <ProjectCard
                v-for="p in filteredProjects"
                :key="p._id"
                :project="p"
                :summary="summaries[p._id] || null"
                :pinned="pinnedIds.includes(p._id)"
                @toggle-pin="togglePin"
                :is-trashed="true"
                :show-multi-select="isMultiSelectMode"
                :is-selected="selectedProjects.includes(p._id)"
                @open="openProject"
                @edit="handleEditProject"
                @delete="confirmMoveToTrash"
                @share="openShareModal"
                @leave="handleLeaveProject"
                @restore="restoreProject"
                @delete-permanently="confirmDeletePermanently"
                @selection-toggle="handleSelectionToggle"
              />
            </div>
            <div v-else-if="quickFilter !== 'all' && trashedProjects.length" class="quick-empty">
              {{ quickFilter === 'pinned' ? 'Chưa ghim dự án nào ở mục này.' : 'Không có dự án nào cần chú ý.' }}
              <button type="button" class="quick-chip" @click="setQuickFilter('all')">Xem tất cả</button>
            </div>
            <div v-else-if="trashedProjects.length" class="empty-state">
              <div class="empty-icon">
                <span class="material-symbols-outlined">search_off</span>
              </div>
              <h3>Không có dự án phù hợp</h3>
              <p>Không có dự án nào trong thùng rác khớp bộ lọc hiện tại</p>
            </div>
            <div v-else class="empty-state">
              <div class="empty-icon">
                <span class="material-symbols-outlined">delete_outline</span>
              </div>
              <h3>Thùng rác trống</h3>
              <p>Không có dự án nào trong thùng rác</p>
            </div>
          </div>
        </div>
      </div>
    </div>

    <NewProjectModal
      :show="isNewProjectModalVisible"
      @close="closeNewProjectModal"
      @project-created="handleProjectCreated"
    />
    <PersonalInfor
      v-if="showPersonalInfo"
      :user="user"
      @close="showPersonalInfo = false"
      @avatar-updated="handleAvatarUpdated"
    />
    <ProjectSharingModal
      v-if="isShareModalVisible"
      :project-id="selectedProject._id"
      @close="closeShareModal"
    />

    <AppModal
      v-model="isAppModalVisible"
      :title="modalContent.title"
      :message="modalContent.message"
      :is-confirmation="modalContent.isConfirmation"
      :danger="modalContent.isConfirmation && modalContent.title !== 'Khôi phục dự án'"
      @confirm="modalContent.onConfirm"
    />

    <!-- Modal xem invitations -->
    <InvitationsModal
      v-if="isInvitationsModalVisible"
      :sent-invitations="sentInvitations"
      :received-invitations="myInvitations"
      @close="closeInvitationsModal"
      @cancel-invite="handleCancelInvite"
      @accept-invite="handleAcceptInvitation"
      @reject-invite="handleRejectInvitation"
    />
  </div>
</template>

<script>
import { useToast } from 'vue-toastification'
import Sidebar from '@/components/Sidebar.vue'
import PersonalInfor from '../components/PersonalInfor.vue'
import PageBackdrop from '../components/PageBackdrop.vue'
import AccountMenu from '../components/AccountMenu.vue'
import NotificationBell from '@/components/NotificationBell.vue'

// Một lời mời dự án (GET /api/users/me/invites) theo dạng chuông thông báo và danh sách lời mời dùng.
const toInvitation = (inv) => ({
  ...inv,
  id: inv.invite_id || inv._id,
  projectName: inv.projectName || inv.project_name || 'Dự án chưa đặt tên',
  invitedBy: inv.inviter?.name || inv.inviter?.email || 'Không rõ',
  date: inv.created_at,
})
import ProjectSharingModal from '@/components/ProjectSharingModal.vue'
import NewProjectModal from '@/components/NewProjectForm.vue'
import ProjectCard from '@/components/ProjectCard.vue'
import { attentionReasons } from '@/utils/projectAttention'
import axiosClient from '@/utils/axiosClient'
import AppModal from '@/components/AppModal.vue'
import InvitationsModal from '@/components/InvitationsModal.vue'
import PreviewModal from '@/components/PreviewModal.vue'
import {
  getMyProjects,
  getSharedProjects,
  getRecentProjects,
  deleteProject,
  getCurrentUser,
  getTrashedProjects,
  getProjectSummaries,
  restoreProject as apiRestoreProject,
  updateProject,
} from '@/api/project'
import {
  getMyInvitations,
  getProjectInvites,
  cancelInvite,
  acceptInvite,
  rejectInvite,
  leaveProject,
} from '@/api/share'
import { logout as authLogout } from '@/utils/authGuard'
import { socket } from '@/utils/socket'
import { SPEC_TITLES } from '@/work/inbox'
import eventBus from '@/utils/eventBus'
import { ref } from 'vue'
import { useStickyChain } from '@/utils/stickyStack'
import { openSupport } from '@/composables/useSupport'

export default {
  name: 'Homepage',
  components: {
    PageBackdrop,
    Sidebar,
    NewProjectModal,
    ProjectCard,
    AppModal,
    PersonalInfor,
    AccountMenu,
    NotificationBell,
    ProjectSharingModal,
    InvitationsModal,
    PreviewModal,
  },
  setup() {
    // tiêu đề trang + ô tìm kiếm/lọc đứng yên khi cuộn danh sách dự án
    const mainEl = ref(null)
    useStickyChain(mainEl, ':scope > .page-header, :scope > .content-area > .filter-section', { subtree: true })
    return { mainEl }
  },
  data() {
    return {
      summaries: {}, // số liệu thẻ dự án: GET /api/projects/summary
      pinnedIds: [], // dự án ghim lên đầu (lưu theo tài khoản)
      // Lọc nhanh: tất cả / đã ghim / cần chú ý (test lỗi, cần xem lại, chưa có test) — nhớ trong phiên
      quickFilter: sessionStorage.getItem('homeQuickFilter') || 'all',
      QUICK_FILTERS: [
        { key: 'all', label: 'Tất cả' },
        { key: 'pinned', label: 'Đã ghim', icon: 'push_pin' },
        { key: 'attention', label: 'Cần chú ý', icon: 'priority_high' },
      ],
      quota: null, // { limit, used }: giới hạn số dự án do quản trị viên đặt
      isNewProjectModalVisible: false,
      showPersonalInfo: false,
      isShareModalVisible: false,
      isInvitationsModalVisible: false,
      selectedProject: null,
      creationSuccess: false,
      currentView: 'recent-projects',
      user: null,
      recentProjects: [],
      myProjects: [],
      sharedProjects: [],
      trashedProjects: [],
      isAppModalVisible: false,
      refreshTrigger: 0,
      modalContent: {
        title: '',
        message: '',
        isConfirmation: false,
        onConfirm: () => {},
      },
      isPreviewModalVisible: false,
      previewData: {
        projectId: '',
        versionId: '',
        versionData: null,
      },
      toast: useToast(),

      // Filter states
      searchQuery: '',
      languageFilter: '',
      sortBy: 'updatedAt',
      showLanguageFilter: false,
      showSortFilter: false,
      myInvitations: [],
      sentInvitations: [],
      isMobile: false,

      // Multi-select states
      isMultiSelectMode: false,
      selectedProjects: [],

      // Refresh tracking
      lastPreviewProjectId: null,
      lastPreviewVersionId: null,
    }
  },
  mounted() {
    this.checkMobile()
    this.showInviteLinkResult()
    window.addEventListener('resize', this.checkMobile)
    document.addEventListener('click', this.handleClickOutside)

    this.onSocketNotification = (data) => {
      // văn bản thuần: tên dự án/người dùng nằm trong nội dung, không được hiểu là HTML
      // tin hỗ trợ đã có khung chat + chấm đỏ riêng; sự kiện không có tiêu đề thì không hiện toast "undefined"
      if (data?.title && data.type !== 'SUPPORT') {
        this.toast.info(data.message ? `${SPEC_TITLES[data.title] ?? data.title}: ${data.message}` : (SPEC_TITLES[data.title] ?? data.title))
      }
      if (data.type === 'invitation' || data.title?.includes('Request to join')) {
        this.fetchMyInvitationsRealtime()
      }
      if (
        data.title?.includes('Joined') ||
        data.title?.includes('Declined') ||
        data.title?.includes('Left') ||
        data.title?.includes('Removed') ||
        data.title?.includes('Role')
      ) {
        this.fetchInitialData()
      }
    }
    socket.on('notification', this.onSocketNotification)
    // Claude (MCP) vừa tạo dự án → danh sách tự cập nhật
    this.onProjectsChanged = (e) => {
      this.fetchInitialData()
      this.toast.info(e?.by === 'admin' ? 'Quản trị viên vừa cập nhật dự án bạn tham gia' : 'Claude vừa tạo dự án mới', { timeout: 2500 })
    }
    socket.on('projects_changed', this.onProjectsChanged)
  },
  computed: {
    quotaFull() {
      return !!this.quota && this.quota.limit !== null && this.quota.used >= this.quota.limit
    },
    // đã dùng ≥ 80%: nhắc trước khi chạm trần
    quotaNear() {
      const q = this.quota
      return !!q && q.limit !== null && q.limit > 0 && !this.quotaFull && q.used / q.limit >= 0.8
    },
    currentProjects() {
      switch (this.currentView) {
        case 'recent-projects':
          return this.recentProjects
        case 'my-projects':
          return this.myProjects
        case 'shared-projects':
          return this.sharedProjects
        case 'trash':
          return this.trashedProjects // cùng bộ lọc tìm/ngôn ngữ/sắp xếp/ghim/cần chú ý như các mục khác
        default:
          return []
      }
    },
    languageLabel() {
      const labels = {
        'vi-VN': 'Tiếng Việt',
        'en-US': 'Tiếng Anh',
      }
      return labels[this.languageFilter] || this.languageFilter
    },
    filteredProjects() {
      let filtered = this.currentProjects.filter(
        (project) =>
          project.name?.toLowerCase().includes(this.searchQuery.toLowerCase()) ||
          project.description?.toLowerCase().includes(this.searchQuery.toLowerCase()) ||
          false
      )

      const quick = this.quickFilter
      if (quick === 'pinned') filtered = filtered.filter((p) => this.pinnedIds.includes(p._id))
      else if (quick === 'attention') filtered = filtered.filter((p) => attentionReasons(this.summaries[p._id]).length)

      // Filter by language
      if (this.languageFilter) {
        filtered = filtered.filter((project) => project.language === this.languageFilter)
      }

      // Sort projects (dự án ghim luôn lên đầu, theo thứ tự ghim gần nhất trước)
      const pinRank = (p) => {
        const i = this.pinnedIds.indexOf(p._id)
        return i === -1 ? Infinity : i
      }
      filtered.sort((a, b) => {
        const pa = pinRank(a)
        const pb = pinRank(b)
        if (pa !== pb) return pa === Infinity ? 1 : pb === Infinity ? -1 : pa - pb
        if (this.sortBy === 'name') {
          return a.name?.localeCompare(b.name || '') || 0
        }

        const dateA = new Date(a[this.sortBy] || 0)
        const dateB = new Date(b[this.sortBy] || 0)
        return dateB - dateA
      })

      return filtered
    },
  },
  created() {
    this.fetchInitialData()
  },
  beforeUnmount() {
    window.removeEventListener('resize', this.checkMobile)
    document.removeEventListener('click', this.handleClickOutside)
    if (socket) {
      socket.off('notification', this.onSocketNotification)
    socket.off('projects_changed', this.onProjectsChanged)
    }
  },
  watch: {
    // Bảng lệnh nhanh (Ctrl/⌘+K → "Tạo dự án mới") mở trang này với ?new=1
    '$route.query.new': {
      immediate: true,
      handler(v) {
        if (v !== '1') return
        this.$router.replace({ query: { ...this.$route.query, new: undefined } })
        this.openNewProjectModal()
      },
    },
  },

  methods: {
    setQuickFilter(k) {
      this.quickFilter = k
      sessionStorage.setItem('homeQuickFilter', k)
    },
    quickCount(k) {
      const list = this.currentProjects || []
      if (k === 'pinned') return list.filter((p) => this.pinnedIds.includes(p._id)).length
      if (k === 'attention') return list.filter((p) => attentionReasons(this.summaries[p._id]).length).length
      return list.length
    },
    // Filter dropdown methods
    toggleLanguageFilter() {
      this.showLanguageFilter = !this.showLanguageFilter
      this.showSortFilter = false
    },
    toggleSortFilter() {
      this.showSortFilter = !this.showSortFilter
      this.showLanguageFilter = false
    },
    setLanguageFilter(value) {
      this.languageFilter = value
      this.showLanguageFilter = false
    },
    setSortBy(value) {
      this.sortBy = value
      this.showSortFilter = false
    },
    getLanguageFilterLabel() {
      if (this.languageFilter === '') return 'Tất cả ngôn ngữ'
      return this.languageLabel
    },
    getSortFilterLabel() {
      const labels = {
        updatedAt: 'Cập nhật gần nhất',
        createdAt: 'Ngày tạo',
        name: 'Name',
      }
      return labels[this.sortBy] || 'Sắp xếp'
    },
    handleClickOutside(event) {
      if (!event.target.closest('.filter-icon-wrapper')) {
        this.showLanguageFilter = false
        this.showSortFilter = false
      }
    },
    // Multi-select methods
    toggleMultiSelectMode() {
      this.isMultiSelectMode = !this.isMultiSelectMode
      if (!this.isMultiSelectMode) {
        this.selectedProjects = []
      }
    },

    handleSelectionToggle(projectId) {
      const index = this.selectedProjects.indexOf(projectId)
      if (index > -1) {
        this.selectedProjects.splice(index, 1)
      } else {
        this.selectedProjects.push(projectId)
      }
    },

    clearSelection() {
      this.selectedProjects = []
      this.isMultiSelectMode = false
    },

    async bulkMoveToTrash() {
      if (this.selectedProjects.length === 0) return

      this.showConfirmation(
        'Chuyển vào thùng rác',
        `Chuyển ${this.selectedProjects.length} dự án vào thùng rác? Có thể khôi phục lại từ mục Thùng rác.`,
        async () => {
          try {
            await this.bulkDelete('Đã chuyển {n} dự án vào thùng rác')
          } catch (err) {
            console.error('Bulk move to trash error', err)
            this.toast.error('Chuyển một số dự án vào thùng rác thất bại!')
          }
        }
      )
    },

    async bulkRestore() {
      if (this.selectedProjects.length === 0) return

      this.showConfirmation(
        'Khôi phục dự án',
        `Khôi phục ${this.selectedProjects.length} dự án đã chọn?`,
        async () => {
          try {
            const promises = this.selectedProjects.map((projectId) => apiRestoreProject(projectId))
            await Promise.all(promises)
            this.toast.success(`Đã khôi phục ${this.selectedProjects.length} dự án!`)
            this.clearSelection()
            this.fetchInitialData()
          } catch (err) {
            console.error('Bulk restore error', err)
            this.toast.error('Khôi phục một số dự án thất bại!')
          }
        }
      )
    },

    async bulkDeletePermanently() {
      if (this.selectedProjects.length === 0) return

      this.showConfirmation(
        'Xoá vĩnh viễn',
        `Xoá vĩnh viễn ${this.selectedProjects.length} dự án cùng mọi use case, test case, sơ đồ và CSDL của chúng? Không thể hoàn tác.`,
        async () => {
          try {
            await this.bulkDelete('Đã xoá vĩnh viễn {n} dự án')
          } catch (err) {
            console.error('Bulk permanent delete error', err)
            this.toast.error('Xoá vĩnh viễn một số dự án thất bại!')
          }
        }
      )
    },

    /**
     * Mở Preview Modal khi click vào changes indicator
     */
    openPreviewModal(data) {
      this.previewData = {
        projectId: data.projectId,
        versionId: data.versionId,
        versionData: data.versionData,
      }
      
      // Lưu thông tin preview để refresh sau này
      this.lastPreviewProjectId = data.projectId
      this.lastPreviewVersionId = data.versionId
      
      this.isPreviewModalVisible = true
    },

    /**
     * Xử lý khi modal sắp đóng - refresh data trước khi đóng
     */
    async handlePreviewModalClosing(previewInfo) {
      
      // Refresh data ngay lập tức trước khi modal đóng hoàn toàn
      await this.refreshProjectDataImmediately(previewInfo)
    },

    /**
     * Đóng Preview Modal
     */
    async closePreviewModal() {
      
      // Đóng modal trước
      this.isPreviewModalVisible = false
      
      // Reset preview data
      this.previewData = {
        projectId: '',
        versionId: '',
        versionData: null,
      }
      
    },

    /**
     * Refresh data ngay lập tức với retry mechanism
     */
    async refreshProjectDataImmediately() {
      const maxRetries = 2
      
      for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
          
          // Refresh tất cả data
          await this.fetchInitialData()
          
          // Thêm delay nhỏ để đảm bảo Vue đã update DOM
          await new Promise(resolve => setTimeout(resolve, 100))
          
          break // Thành công, thoát khỏi vòng lặp
          
        } catch (error) {
          console.error(`❌ Attempt ${attempt} failed:`, error)
          
          if (attempt === maxRetries) {
            this.toast.error('Làm mới dữ liệu dự án thất bại')
          } else {
            // Chờ trước khi retry
            await new Promise(resolve => setTimeout(resolve, 300 * attempt))
          }
        }
      }
    },

    /**
     * Xử lý khi có changes được updated trong modal
     */
    async handleChangesUpdated(event) {
      
      // Emit event để ProjectCard có thể refresh
      if (event && event.projectId) {
        eventBus.emit('project-changes-updated', event)
      }
      
      await this.refreshProjectDataImmediately()
    },

    /**
     * Xử lý khi changes được approved
     */
    async handlePreviewApproved(result) {
      this.toast.success(`Đã tạo phiên bản ${result.newVersion}!`)
      
      // Refresh project data để cập nhật version mới và changes count
      await this.refreshProjectDataImmediately()
      
      // Emit event global để các trang khác biết version mới được approve
      if (result.version && result.version._id) {
        eventBus.emit('version-approved', {
          projectId: this.previewData.projectId,
          versionId: result.version._id,
          version: result.version,
          newVersion: result.newVersion,
        })

        // Emit socket event để các thành viên khác biết version mới được tạo
        if (socket && socket.connected) {
          const userId = localStorage.getItem('userId')
          socket.emit('version_event', {
            type: 'VERSION_CREATED',
            projectId: this.previewData.projectId,
            versionId: result.version._id,
            userId: userId,
            version: result.version,
            timestamp: new Date(),
          })
        }
      }
    },

    /** Quay về từ link Chấp nhận/Từ chối trong email lời mời (máy chủ chuyển về đây kèm kết quả). */
    showInviteLinkResult() {
      const { invite, message, ...rest } = this.$route.query
      if (!invite) return
      const text = String(message || '')
      if (invite === 'accepted') this.toast.success(text || 'Bạn đã tham gia dự án')
      else if (invite === 'rejected') this.toast.info(text || 'Đã từ chối lời mời')
      else this.toast.error(text || 'Link mời không còn hiệu lực', { timeout: 9000 })
      this.$router.replace({ query: rest })
    },

    checkMobile() {
      this.isMobile = window.innerWidth <= 768
    },

    async fetchMyInvitationsRealtime() {
      try {
        const invRes = await getMyInvitations()
        this.myInvitations = (invRes.data?.data || []).map(toInvitation)
      } catch (error) {
        console.error('❌ Failed to fetch invitations via socket:', error)
      }
    },

    async loadCardExtras() {
      const [sum, pref] = await Promise.allSettled([getProjectSummaries(), axiosClient.get('/api/users/me/preferences')])
      if (sum.status === 'fulfilled') this.summaries = sum.value.data?.data || {}
      if (pref.status === 'fulfilled') this.pinnedIds = pref.value.data?.data?.pinnedProjects || []
    },
    async togglePin(projectId) {
      const before = this.pinnedIds
      const pinned = before.includes(projectId)
      if (!pinned && before.length >= 20) return this.toast.info('Chỉ ghim được tối đa 20 dự án.')
      this.pinnedIds = pinned ? before.filter((id) => id !== projectId) : [projectId, ...before]
      try {
        await axiosClient.put('/api/users/me/preferences', { pinnedProjects: this.pinnedIds })
      } catch (err) {
        this.pinnedIds = before
        this.toast.error(err.response?.data?.message || 'Không lưu được dự án ghim.')
      }
    },
    async fetchInitialData() {
      this.loadQuota()
      this.loadCardExtras()
      try {
        const [userRes, myRes, sharedRes, recentRes, trashedRes, invRes] = await Promise.all([
          getCurrentUser(),
          getMyProjects(),
          getSharedProjects(),
          getRecentProjects(),
          getTrashedProjects(),
          getMyInvitations(),
        ])

        this.user = userRes.data.data
        this.myProjects = myRes.data?.data || []
        this.sharedProjects = sharedRes.data?.data || []
        this.recentProjects = recentRes.data?.data || []
        this.trashedProjects = trashedRes.data?.data || []

        this.myInvitations = (invRes.data?.data || []).map(toInvitation)


        this.loadSentInvitations()

        // Force update để đảm bảo UI được render lại
        this.$forceUpdate()
      } catch (err) {
        console.error('Failed to fetch initial data:', err)
        if (err.response?.status === 401 || err.response?.status === 400) {
          this.logout()
        }
      }
    },

    async handleLeaveProject(projectId) {
      try {
        await leaveProject(projectId)
        this.toast.success('Bạn đã rời dự án.')
        this.fetchInitialData()
      } catch (err) {
        console.error('Leave project error:', err)
        if (err.response?.status === 403) {
          this.toast.error('Bạn không thể rời dự án do mình sở hữu. Hãy chuyển quyền sở hữu trước.')
        } else if (err.response?.status === 404) {
          this.toast.error('Không tìm thấy dự án hoặc bạn không phải thành viên.')
          this.fetchInitialData()
        } else {
          this.toast.error('Rời dự án thất bại. Vui lòng thử lại.')
        }
      }
    },

    async handleAcceptInvitation(inv) {
      try {

        if (!inv.project_id || !inv.invitee?._id) {
          console.error('❌ Missing required data for acceptance:', inv)
          this.toast.error('Dữ liệu lời mời không hợp lệ - thiếu mã dự án hoặc thành viên')
          return
        }

        await acceptInvite(inv.project_id, inv.invitee._id, inv.invite_token)

        this.myInvitations = this.myInvitations.filter((i) => i.id !== inv.id)
        this.toast.success(`Bạn đã tham gia dự án: ${inv.projectName}`)

        this.fetchInitialData()
      } catch (err) {
        console.error('❌ Accept invitation error:', {
          status: err.response?.status,
          data: err.response?.data,
          message: err.message,
        })

        if (err.response?.data?.data?.status === 'PROJECT_LIMIT') {
          // Đủ số dự án được phép: giữ lời mời để nhận lại sau khi rời bớt dự án
          this.toast.error(err.response.data.message, { timeout: 9000 })
        } else if (err.response?.status === 400) {
          const errorMsg = err.response?.data?.message || 'Yêu cầu không hợp lệ'
          this.toast.error(`Chấp nhận thất bại: ${errorMsg}`)
        } else if (err.response?.status === 404) {
          this.toast.error('Không tìm thấy lời mời hoặc đã được xử lý.')
          this.myInvitations = this.myInvitations.filter((i) => i.id !== inv.id)
        } else if (err.response?.status === 403) {
          this.toast.error('Mã không hợp lệ hoặc đã hết hạn.')
          this.myInvitations = this.myInvitations.filter((i) => i.id !== inv.id)
        } else {
          this.toast.error('Chấp nhận lời mời thất bại. Vui lòng thử lại.')
        }
      }
    },

    async handleRejectInvitation(inv) {
      try {

        if (!inv.project_id || !inv.invitee?._id) {
          console.error('❌ Missing required data for rejection:', inv)
          this.toast.error('Dữ liệu lời mời không hợp lệ - thiếu mã dự án hoặc thành viên')
          return
        }

        await rejectInvite(inv.project_id, inv.invitee._id, inv.invite_token)

        this.myInvitations = this.myInvitations.filter((i) => i.id !== inv.id)
        this.toast.info('Bạn đã từ chối lời mời.')
      } catch (err) {
        console.error('❌ Reject invitation error:', {
          status: err.response?.status,
          data: err.response?.data,
          message: err.message,
        })

        if (err.response?.status === 400) {
          const errorMsg = err.response?.data?.message || 'Yêu cầu không hợp lệ'
          this.toast.error(`Từ chối thất bại: ${errorMsg}`)
        } else if (err.response?.status === 404) {
          this.toast.error('Không tìm thấy lời mời hoặc đã được xử lý.')
          this.myInvitations = this.myInvitations.filter((i) => i.id !== inv.id)
        } else if (err.response?.status === 403) {
          this.toast.error('Mã không hợp lệ hoặc đã hết hạn.')
          this.myInvitations = this.myInvitations.filter((i) => i.id !== inv.id)
        } else {
          this.toast.error('Từ chối lời mời thất bại. Vui lòng thử lại.')
        }
      }
    },

    openPersonalInfo() {
      this.showPersonalInfo = true
    },

    openShareModal(project) {
      this.selectedProject = project
      this.isShareModalVisible = true
    },

    closeShareModal() {
      this.isShareModalVisible = false
      this.fetchInitialData()
    },

    showNotification(title, message) {
      this.modalContent = {
        title,
        message,
        isConfirmation: false,
      }
      this.isAppModalVisible = true
    },

    showConfirmation(title, message, onConfirm) {
      this.modalContent = {
        title,
        message,
        isConfirmation: true,
        onConfirm,
      }
      this.isAppModalVisible = true
    },

    async loadQuota() {
      try {
        const { data } = await axiosClient.get('/api/users/me/project-quota')
        this.quota = data.data
      } catch {
        this.quota = null
      }
    },

    askMoreProjects() {
      const q = this.quota
      openSupport('admin', `Chào quản trị viên, tài khoản của tôi đang dùng ${q.used}/${q.limit} dự án. Nhờ anh/chị nâng giới hạn số dự án giúp tôi. Cảm ơn!`)
    },

    async openNewProjectModal() {
      await this.loadQuota()
      if (this.quotaFull) {
        this.toast.error(`Bạn đã dùng đủ ${this.quota.limit} dự án được phép (tính cả dự án được mời vào). Rời hoặc xoá bớt một dự án, hoặc bấm "Xin nâng giới hạn" để nhắn quản trị viên.`, { timeout: 8000 })
        return
      }
      this.isNewProjectModalVisible = true
    },

    closeNewProjectModal() {
      this.isNewProjectModalVisible = false
      if (this.creationSuccess) {
        this.navigateTo('my-projects')
        this.creationSuccess = false
      }
    },

    handleProjectCreated(newProject) {
      if (newProject) {
        this.myProjects.unshift(newProject)
        this.recentProjects.unshift(newProject)
      }
      this.creationSuccess = true
    },

    navigateTo(view) {
      this.currentView = view
      this.clearSelection()
    },

    async handleEditProject({ projectId, data }) {
      try {
        await updateProject(projectId, data)
        this.toast.success(`Đã cập nhật dự án!`)
        this.updateProjectInLists(projectId, data)
      } catch (err) {
        console.error('Update project error', err)
        this.toast.error(`Cập nhật dự án thất bại!`)
      }
    },

    updateProjectInLists(projectId, newData) {
      const updateProjectInArray = (array) => {
        const index = array.findIndex((p) => (p._id || p.id) === projectId)
        if (index !== -1) {
          array[index] = { ...array[index], ...newData }
        }
      }

      updateProjectInArray(this.recentProjects)
      updateProjectInArray(this.myProjects)
      updateProjectInArray(this.sharedProjects)
    },

    openProject(project) {
      if (this.isMultiSelectMode) return

      const id = project._id || project.id
      if (id) this.$router.push({ name: 'Editor', params: { id } })
    },

    /** Lý do server từ chối xoá (vd: Claude hoặc lượt AI đang làm trong dự án), hoặc câu mặc định. */
    deleteError(err, fallback) {
      return err?.response?.data?.message && err.response.status === 409 ? err.response.data.message : `${fallback}!`
    },

    /** Xoá nhiều dự án: dự án nào bị chặn (đang có AI làm) thì báo riêng, các dự án khác vẫn xoá. */
    async bulkDelete(doneMsg) {
      const ids = [...this.selectedProjects]
      const results = await Promise.allSettled(ids.map((id) => deleteProject(id)))
      const done = results.filter((r) => r.status === 'fulfilled').length
      const failed = results.filter((r) => r.status === 'rejected')
      if (done) this.toast.success(doneMsg.replace('{n}', done))
      if (failed.length) this.toast.error(`${failed.length} dự án chưa xoá được: ${this.deleteError(failed[0].reason, 'lỗi không rõ')}`, { timeout: 9000 })
      this.clearSelection()
      this.fetchInitialData()
    },

    confirmMoveToTrash(projectId) {
      this.showConfirmation(
        'Chuyển vào thùng rác',
        'Chuyển dự án này vào thùng rác? Có thể khôi phục lại từ mục Thùng rác.',
        () => this.moveToTrash(projectId)
      )
    },

    async moveToTrash(projectId) {
      try {
        await deleteProject(projectId)
        this.toast.success(`Đã chuyển dự án vào thùng rác!`)
        this.fetchInitialData()
      } catch (err) {
        console.error('Move to trash error', err)
        this.toast.error(this.deleteError(err, 'Chuyển dự án vào thùng rác thất bại'), { timeout: 8000 })
      }
    },

    async restoreProject(projectId) {
      try {
        await apiRestoreProject(projectId)
        this.toast.success(`Đã khôi phục dự án!`)
        this.fetchInitialData()
      } catch (err) {
        console.error('Restore error', err)
        this.toast.error(`Khôi phục dự án thất bại!`)
      }
    },

    confirmDeletePermanently(projectId) {
      this.showConfirmation(
        'Xoá vĩnh viễn',
        'Xoá vĩnh viễn dự án cùng mọi use case, test case, sơ đồ và CSDL của nó? Không thể hoàn tác.',
        () => this.deleteProjectPermanently(projectId)
      )
    },

    async deleteProjectPermanently(projectId) {
      try {
        await deleteProject(projectId)
        this.toast.success(`Đã xoá dự án!`)
        this.fetchInitialData()
      } catch (err) {
        console.error('Permanent delete error', err)
        this.toast.error(this.deleteError(err, 'Xoá vĩnh viễn dự án thất bại'), { timeout: 8000 })
      }
    },

    async logout() {
      if (socket && socket.connected) {
        socket.disconnect()
      }
      await authLogout()
      this.$router.push('/login')
    },

    handleAvatarUpdated(avatarData) {

      if (this.user && avatarData.avatar_url) {
        this.user.avatar_url = avatarData.avatar_url
        this.$forceUpdate()
        this.fetchUserData()
      }
    },

    async fetchUserData() {
      try {
        const userRes = await getCurrentUser()
        this.user = userRes.data.data
      } catch (error) {
        console.error('❌ Failed to refresh user data:', error)
      }
    },

    // INVITATION MODAL METHODS
    openInvitationsModal() {
      this.isInvitationsModalVisible = true
      this.loadSentInvitations()
    },

    closeInvitationsModal() {
      this.isInvitationsModalVisible = false
    },

    async loadSentInvitations() {
      try {
        const myProjects = await getMyProjects()
        let allSentInvites = []

        for (const project of myProjects.data.data) {
          try {
            const response = await getProjectInvites(project._id)
            if (response.data && response.data.data) {
              const projectInvites = response.data.data.map((invite) => ({
                ...invite,
                projectName: project.name,
                projectId: project._id,
              }))
              allSentInvites = [...allSentInvites, ...projectInvites]
            }
          } catch (error) {
            console.warn(`Cannot get invites for project ${project._id}:`, error.message)
            const pendingMembers = project.members?.filter((m) => m.status === 'pending') || []
            const projectInvites = pendingMembers.map((member) => ({
              invite_id: member._id || `temp-${Date.now()}`,
              project_id: project._id,
              projectName: project.name,
              role: member.role,
              status: member.status,
              created_at: member.invited_at,
              invitee: {
                _id: member.user_id?._id || member.user_id,
                name: member.user_id?.name || 'Không rõ',
                email: member.user_id?.email || 'Không có email',
              },
              inviter: {
                _id: member.invited_by?._id || member.invited_by,
                name: member.invited_by?.name || 'Không rõ',
                email: member.invited_by?.email || 'Không có email',
              },
            }))
            allSentInvites = [...allSentInvites, ...projectInvites]
          }
        }

        this.sentInvitations = allSentInvites
      } catch (error) {
        console.error('Error loading sent invitations:', error)
        this.toast.error('Không tải được các lời mời đã gửi')
      }
    },

    async handleCancelInvite(invitation) {
      try {
        await cancelInvite(invitation.project_id, invitation.invitee._id)
        this.toast.success('Đã huỷ lời mời')

        this.sentInvitations = this.sentInvitations.filter(
          (inv) => inv.invite_id !== invitation.invite_id
        )

        this.fetchInitialData()
      } catch (error) {
        console.error('Error canceling invitation:', error)
        this.toast.error('Huỷ lời mời thất bại')
      }
    },
  },
}
</script>

<style scoped>
.quick-filters { display: flex; gap: 6px; flex-wrap: wrap; margin: 8px 0 4px; }
.quick-chip { display: inline-flex; align-items: center; gap: 4px; height: 28px; padding: 0 12px; border: 1px solid var(--border); border-radius: 999px; background: var(--surface); color: var(--text); font: inherit; font-size: 12.5px; cursor: pointer; }
.quick-chip .material-symbols-outlined { font-size: 15px; }
.quick-chip.on { background: var(--ink); color: var(--ink-text); border-color: var(--ink); }
.quick-empty { display: flex; align-items: center; gap: 12px; padding: 32px 0; color: var(--muted); font-size: 14px; }
.empty-actions { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; }
.empty-actions > .btn-primary { margin: 0; } /* margin auto (căn giữa khi đứng một mình) đẩy nút bên cạnh ra mép */
.btn-guide { display: inline-flex; align-items: center; gap: 6px; padding: 7px 14px; border-radius: 999px; border: 1px solid var(--border); background: var(--surface); color: var(--text); font-size: 13px; text-decoration: none; }
.btn-guide:hover { background: var(--sunken); }
.btn-guide .material-symbols-outlined { font-size: 17px; }
.quick-count { margin-left: 2px; font-variant-numeric: tabular-nums; opacity: 0.75; }
.homepage {
  font-family: var(--font-body);
  background: var(--bg);
  min-height: 100vh;
  overflow: hidden;
}

@keyframes gradientShift {
  0%,
100% {
    background-position: 0% 50%;
  }
  50% {
    background-position: 100% 50%;
  }
}

.app-container {
  display: flex;
  min-height: 100vh;
  overflow: hidden;
}

.main-content {
  flex: 1;
  /* trong suốt để thấy nền logo (PageBackdrop) như trang đăng nhập */
  background-color: transparent;
  position: relative;
  z-index: 1;
  margin-left: 250px;
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  overflow-x: hidden;
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.main-content::-webkit-scrollbar {
  display: none;
}

.page-header {
  padding: 18px var(--gutter);
  border-bottom: 1px solid var(--border);
  background: color-mix(in srgb, var(--surface) 72%, transparent);
  backdrop-filter: blur(8px);
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-shrink: 0;
  min-height: 72px;
  box-shadow: none;
  position: relative;
}

@keyframes slideDown {
  from {
    transform: translateY(-20px);
    opacity: 0;
  }
  to {
    transform: translateY(0);
    opacity: 1;
  }
}

.page-header::after {
  display: none;
}

.page-header h1 {
  font-family: var(--font-display);
  font-size: 1.75rem;
  font-weight: 500;
  color: var(--ink);
  margin: 0;
  letter-spacing: -0.01em;
}

/* Bulk Actions */
.bulk-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  flex: 1;
  justify-content: flex-end;
}

.selected-count {
  font-size: 0.875rem;
  color: var(--muted);
  font-weight: 500;
  margin-right: 8px;
}

.btn-bulk {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 16px;
  border: none;
  border-radius: 999px;
  font-size: 0.875rem;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s ease;
}

.btn-bulk-delete {
  background: var(--sunken);
  color: var(--danger);
}

.btn-bulk-delete:hover {
  background: var(--danger-soft);
}

.btn-bulk-restore {
  background: var(--sunken);
  color: var(--success);
}

.btn-bulk-restore:hover {
  background: var(--success-soft);
}

.btn-bulk-cancel {
  background: var(--sunken);
  color: var(--text);
}

.btn-bulk-cancel:hover {
  background: var(--sunken);
}

.header-actions {
  display: flex;
  gap: 12px;
  align-items: center;
}

.invitations-btn {
  position: relative;
  background: none;
  border: none;
  cursor: pointer;
  padding: 8px;
  border-radius: 999px;
  transition: background-color 0.3s;
  display: flex;
  align-items: center;
  justify-content: center;
}

.invitations-btn:hover {
  background-color: var(--sunken);
}

.invitation-badge {
  position: absolute;
  top: -5px;
  right: -8px;
  background-color: var(--danger);
  color: var(--ink-text);
  border-radius: 50%;
  width: 20px;
  height: 20px;
  font-size: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: bold;
}

.invitation-badge {
  background-color: var(--ink);
}

.btn-sm {
  padding: 4px 10px;
  font-size: 0.8rem;
}

.content-area {
  padding: 24px var(--gutter) 40px;
  flex: 1;
  overflow-y: auto;
  overflow-x: hidden;
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.content-area::-webkit-scrollbar {
  display: none;
}

/* Filter Section */
.filter-section {
  background: var(--surface);
  padding: 12px 16px;
  border-radius: var(--radius);
  margin-bottom: 20px;
  box-shadow: 0 0 0 1px var(--border);
  display: flex;
  justify-content: space-between;
  align-items: center;
  max-width: 100%;
  box-sizing: border-box;
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  animation: fadeInUp 0.5s ease-out;
}

.filter-section:hover {
  box-shadow: 0 6px 28px rgba(10, 10, 10, 0.15), 0 0 0 1px rgba(10, 10, 10, 0.1);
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

.filter-controls {
  display: flex;
  gap: 12px;
  align-items: center;
  /* flex-wrap: wrap; */
}

.search-input-container {
  position: relative;
  display: flex;
  align-items: center;
}

.search-icon {
  position: absolute;
  left: 12px;
  color: var(--muted);
  font-size: 20px;
}

.search-input {
  padding: 12px 16px 12px 44px;
  border: 2px solid var(--border);
  border-radius: var(--radius-field);
  font-size: 0.875rem;
  width: 300px;
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  box-sizing: border-box;
  background: var(--surface);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.05);
}

.search-input:hover {
  border-color: var(--border-strong);
  box-shadow: 0 4px 12px rgba(10, 10, 10, 0.1);
}

.search-input:focus {
  outline: none;
  border-color: var(--ink);
  box-shadow: 0 0 0 4px rgba(10, 10, 10, 0.15), 0 4px 16px rgba(10, 10, 10, 0.2);
  background: var(--surface);
  transform: translateY(-1px);
}

.filter-select {
  padding: 10px 12px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  font-size: 0.875rem;
  background: var(--surface);
  cursor: pointer;
  transition: border-color 0.3s ease;
  box-sizing: border-box;
}

.filter-select:focus {
  outline: none;
  border-color: var(--ink);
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
  padding: 10px;
  border: 1px solid var(--border-strong);
  border-radius: 999px;
  background: var(--surface);
  color: var(--muted);
  cursor: pointer;
  transition: all 0.2s ease;
  width: 40px;
  height: 40px;
}

.filter-icon-btn:hover {
  background: var(--bg);
  border-color: var(--ink);
  color: var(--ink);
}

.filter-icon-btn .material-symbols-outlined {
  font-size: 20px;
}

.filter-dropdown-menu {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
  min-width: 180px;
  z-index: 100;
  overflow: hidden;
}

.filter-option {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 10px 16px;
  border: none;
  background: var(--surface);
  color: var(--text);
  font-size: 0.875rem;
  text-align: left;
  cursor: pointer;
  transition: all 0.2s ease;
}

.filter-option:hover {
  background: var(--bg);
}

.filter-option.active {
  background: var(--sunken);
  color: var(--ink);
  font-weight: 500;
}

.filter-option .material-symbols-outlined {
  font-size: 18px;
  color: var(--muted);
}

.filter-option.active .material-symbols-outlined {
  color: var(--ink);
}

/* Multi-select Button */
.btn-multi-select {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 10px 16px;
  border: 1px solid var(--border-strong);
  border-radius: 999px;
  background: var(--surface);
  color: var(--text);
  font-size: 0.875rem;
  cursor: pointer;
  transition: all 0.2s ease;
  min-width: 150px;
}

.btn-multi-select:hover {
  background: var(--bg);
  border-color: var(--border-strong);
}

.btn-multi-select.active {
  background: var(--ink);
  color: var(--ink-text);
  border-color: var(--ink);
}

.filter-stats {
  display: flex;
  align-items: center;
  gap: 12px;
}

/* số dự án nằm ngay trong thanh lọc, bên phải (trước đây đẩy lệch 100px xuống cạnh tiêu đề, vỡ khi đổi cỡ thanh lọc) */
.stat-text {
  font-size: 0.875rem;
  color: var(--muted);
  font-weight: 500;
}

.language-badge {
  padding: 4px 8px;
  border-radius: var(--radius-sm);
  font-size: 0.75rem;
  font-weight: 600;
  text-transform: uppercase;
}

.language-badge.vi-VN {
  background: var(--sunken);
  color: var(--ink);
  border: 1px solid var(--ink);
}

.language-badge.en-US {
  background: var(--sunken);
  color: var(--success);
  border: 1px solid var(--success-soft);
}

/* Section Headers */
.section-header {
  margin-bottom: 30px;
  text-align: left;
  max-width: 100%;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.section-header h2 {
  font-size: 1.5rem;
  font-weight: 700;
  color: var(--ink);
  margin-bottom: 8px;
}

.section-header p {
  font-size: 0.875rem;
  color: var(--muted);
  margin: 0;
}

.trash-actions {
  display: flex;
  gap: 12px;
}

/* Projects Grid */
.projects-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: 20px;
  max-width: 100%;
  box-sizing: border-box;
  animation: fadeIn 0.6s ease-out;
}

@keyframes fadeIn {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

/* Empty State */
.empty-state {
  text-align: center;
  padding: 60px 20px;
  background: var(--surface);
  border-radius: var(--radius-field);
  margin-top: 20px;
  max-width: 100%;
  box-sizing: border-box;
}

.empty-icon {
  width: 80px;
  height: 80px;
  margin: 0 auto 20px;
  background: var(--sunken);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
}

.empty-icon .material-symbols-outlined {
  font-size: 40px;
  color: var(--muted);
}

.empty-state h3 {
  margin: 0 0 8px 0;
  color: var(--text);
  font-size: 1.25rem;
  font-weight: 600;
}

.empty-state p {
  margin: 0 0 24px 0;
  color: var(--muted);
  font-size: 0.875rem;
}

.btn-primary {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 20px;
  background: var(--ink);
  color: var(--ink-text);
  border: none;
  border-radius: 999px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.3s ease;
  margin: 0 auto;
}

.btn-primary:hover {
  background: var(--ink);
}

/* ===== RESPONSIVE STYLES ===== */
@media (max-width: 768px) {
  .app-container {
    flex-direction: column;
  }

  .main-content {
    margin-left: 0;
    margin-top: 60px;
  }

  .page-header {
    padding: 16px 20px;
    flex-direction: column;
    gap: 16px;
    align-items: flex-start;
    min-height: auto;
  }

  .page-header h1 {
    font-size: 1.25rem;
  }

  .bulk-actions {
    width: 100%;
    justify-content: flex-start;
    flex-wrap: wrap;
    gap: 8px;
  }

  .btn-bulk {
    padding: 6px 12px;
    font-size: 0.8rem;
  }

  .header-actions {
    width: 100%;
    justify-content: flex-end;
  }

  .content-area {
    padding: 0 16px 16px;
  }

  .filter-section {
    flex-direction: column;
    gap: 16px;
    align-items: stretch;
    padding: 16px;
  }

  .filter-controls {
    flex-direction: column;
    width: 100%;
    gap: 12px;
  }

  .stat-text {
    font-size: 12px;
  }

  .search-input-container {
    width: 100%;
  }

  .search-input {
    width: 100%;
  }

  .filter-select {
    width: 100%;
  }

  .btn-multi-select {
    width: 100%;
    justify-content: center;
  }

  .filter-stats {
    justify-content: space-between;
    width: 100%;
  }

  .section-header {
    flex-direction: column;
    align-items: flex-start;
    gap: 16px;
  }

  .trash-actions {
    width: 100%;
  }

  .projects-grid {
    grid-template-columns: 1fr;
    gap: 16px;
  }

  .section-header {
    margin-bottom: 20px;
  }

  .section-header h2 {
    font-size: 1.25rem;
  }

  .empty-state {
    padding: 40px 16px;
    margin-top: 0;
  }

  .empty-icon {
    width: 60px;
    height: 60px;
  }

  .empty-icon .material-symbols-outlined {
    font-size: 32px;
  }

  .empty-state h3 {
    font-size: 1.1rem;
  }


  .btn-sm {
    flex: 1;
    padding: 8px 12px;
  }
}

@media (max-width: 480px) {
  .page-header {
    padding: 12px 16px;
  }

  .content-area {
    padding: 0 12px 12px;
  }

  .filter-section {
    padding: 12px;
  }

  .section-header h2 {
    font-size: 1.1rem;
  }

  .section-header p {
    font-size: 0.8rem;
  }

  .empty-state {
    padding: 30px 12px;
  }

  .empty-icon {
    width: 50px;
    height: 50px;
  }

  .empty-icon .material-symbols-outlined {
    font-size: 28px;
  }

  .btn-primary {
    width: 100%;
    justify-content: center;
  }

  .invitations-btn {
    padding: 6px;
  }

  .invitation-badge {
    width: 18px;
    height: 18px;
    font-size: 10px;
  }
}

@media (max-width: 360px) {
  .stat-text {
    top: 240px;
    left: 70%;
    font-size: 12px;
  }
  .filter-stats {
    flex-direction: column;
    gap: 8px;
    align-items: flex-start;
  }
}
.quota-pill { margin-left: 10px; padding: 2px 10px; border-radius: 999px; font-size: 12px; background: var(--sunken); color: var(--muted); border: 1px solid var(--border); }
.quota-pill.full { color: var(--danger); border-color: var(--danger); }
.quota-pill.near { color: var(--warning); border-color: var(--warning); }
.quota-ask { margin-left: 8px; display: inline-flex; align-items: center; gap: 4px; padding: 2px 10px; border-radius: 999px; font-size: 12px; border: 1px solid var(--border); background: var(--surface); color: var(--text); cursor: pointer; }
.quota-ask:hover { background: var(--sunken); }
.quota-ask .material-symbols-outlined { font-size: 15px; }
</style>