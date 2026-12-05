<template>
  <div class="project-layout">
    <ProjectHeader
      v-if="project"
      ref="headerEl"
      class="pl-sticky-head"
      :project="project"
      :versions="versions"
      :selected-version-id="selectedVersionId"
      :is-retrying="isRetrying"
      :active-users="activeUsers"
      @version-selected="handleVersionSelect"
      @version-rollback-completed="handleVersionRollbackCompleted"
      @retry-analysis="handleRetry"
      @go-back="goBack"
      @show-sharing="handleShowSharing"
    />

    <!-- Floating indicators for out-of-view loading items - mỗi process một indicator -->
    <div
      v-for="item in floatingIndicators"
      :key="item.key"
      class="floating-loading-indicator"
      :class="{
        'status-loading':
          item.process.status === 'processing' ||
          !item.process.status ||
          item.process.status === 'processing',
        'status-success': item.process.status === 'success',
        'status-failed': item.process.status === 'failed',
      }"
      :style="{ left: item.position + 'px' }"
      @click="scrollToTop"
    >
      <div class="indicator-arrow"></div>
      <div class="indicator-content">
        <span
          class="material-symbols-outlined indicator-icon"
          :class="{
            'success-icon': item.process.status === 'success',
            'failed-icon': item.process.status === 'failed',
          }"
        >
          <template v-if="item.process.status === 'success'">check_circle</template>
          <template v-else-if="item.process.status === 'failed'">error</template>
          <template v-else>{{ getProcessIcon(item.process.type) }}</template>
        </span>
        <span class="indicator-type">{{ getProcessName(item.process.type) }}</span>
      </div>
    </div>

    <!-- LLM Process Progress Indicator -->
    <div
      v-if="groupedProcessesByUser.length > 0"
      ref="progressSectionRef"
      class="llm-progress-section"
    >
      <div
        v-for="userGroup in groupedProcessesByUser"
        :key="userGroup.userId"
        class="user-process-group"
      >
        <!-- User Avatar -->
        <div class="user-avatar-container">
          <div class="user-avatar">
            <img
              v-if="userGroup.userInfo?.avatar"
              :src="getFullAvatarUrl(userGroup.userInfo.avatar)"
              :alt="userGroup.userInfo.name || 'User'"
              @error="handleAvatarError"
            />
            <div v-else class="avatar-placeholder">
              {{ getUserInitials(userGroup.userInfo?.name || 'U') }}
            </div>
          </div>
        </div>

        <!-- Processes for this user -->
        <div class="user-processes-row">
          <div
            v-for="process in userGroup.processes"
            :key="`${userGroup.userId}-${process.type}`"
            :ref="(el) => setProgressItemRef(`${userGroup.userId}-${process.type}`, el)"
            class="llm-progress-item"
            :class="{
              'status-success': process.status === 'success',
              'status-failed': process.status === 'failed',
            }"
          >
            <div class="progress-header">
              <div class="progress-title">
                <span class="material-symbols-outlined process-icon">{{
                  getProcessIcon(process.type)
                }}</span>
                <span class="process-name">{{ getProcessName(process.type) }}</span>
              </div>
              <div class="progress-header-right">
                <!-- Hiển thị số lượng usecase/testcase đã gen / ước tính ở góc trên bên phải -->
                <div
                  v-if="
                    (process.type === 'usecase' || process.type === 'testcase') &&
                    (process.batchProgress?.savedCount > 0 ||
                      process.batchProgress?.totalCount > 0 ||
                      process.estimateInfo?.estimated_count > 0)
                  "
                  class="usecase-count-display-header"
                >
                  <span class="usecase-count-number">{{
                    process.batchProgress?.savedCount || 0
                  }}</span>
                  <span class="usecase-count-separator">/</span>
                  <span class="usecase-count-total">{{
                    process.batchProgress?.totalCount || process.estimateInfo?.estimated_count || 0
                  }}</span>
                </div>
                <!-- Close button for success/failed states -->
                <button
                  v-if="process.status === 'success' || process.status === 'failed'"
                  class="close-process-btn"
                  @click="removeProcess(process)"
                  title="Đóng"
                >
                  <span class="material-symbols-outlined">close</span>
                </button>
              </div>
            </div>

            <!-- Success State -->
            <div v-if="process.status === 'success'" class="progress-stages">
              <div class="progress-stage success-stage">
                <div class="stage-content">
                  <span class="material-symbols-outlined stage-icon success-icon"
                    >check_circle</span
                  >
                  <span class="stage-text">Hoàn tất thành công!</span>
                </div>
              </div>
            </div>

            <!-- Failed State -->
            <div v-else-if="process.status === 'failed'" class="progress-stages">
              <div class="progress-stage failed-stage">
                <div class="stage-content">
                  <span class="material-symbols-outlined stage-icon failed-icon">error</span>
                  <span class="stage-text">{{ process.errorMessage || 'Sinh thất bại' }}</span>
                </div>
              </div>
            </div>

            <!-- Processing States -->
            <div v-else class="progress-stages">
              <!-- Agent State và Message (ưu tiên hiển thị) -->
              <div v-if="process.agentState || process.agentMessage" class="progress-stage">
                <div class="stage-content">
                  <span
                    class="material-symbols-outlined stage-icon"
                    :class="getAgentStateIconClass(process.agentState)"
                    >{{ getAgentStateIcon(process.agentState) }}</span
                  >
                  <div class="stage-text-container">
                    <span class="stage-text stage-title">{{
                      getAgentStateTitle(process.agentState)
                    }}</span>
                    <span v-if="process.agentMessage" class="stage-text stage-message">{{
                      process.agentMessage
                    }}</span>
                  </div>
                </div>
              </div>

              <!-- Estimate Phase -->
              <div v-else-if="process.stage === 'estimating'" class="progress-stage">
                <div class="stage-content">
                  <span class="material-symbols-outlined stage-icon spinning">calculate</span>
                  <span class="stage-text">Đang ước tính...</span>
                </div>
              </div>

              <!-- Estimate Received - Only show for usecase and testcase -->
              <div
                v-else-if="
                  (process.type === 'usecase' || process.type === 'testcase') &&
                  process.estimateInfo?.estimated_count > 0 &&
                  (!process.batchProgress || process.batchProgress.currentBatch === 0)
                "
                class="progress-stage"
              >
                <div class="stage-content">
                  <span class="material-symbols-outlined stage-icon success pulse"
                    >check_circle</span
                  >
                  <div class="stage-text-container">
                    <span class="stage-text stage-title"
                      >Ước tính {{ process.estimateInfo.estimated_count }} items</span
                    >
                  </div>
                </div>
              </div>

              <!-- Generating Phase với Batch Info -->
              <div v-else-if="process.batchProgress?.currentBatch > 0" class="progress-stage">
                <div class="stage-content">
                  <span class="material-symbols-outlined stage-icon pulsing">auto_awesome</span>
                  <div class="stage-text-container">
                    <span class="stage-text stage-title">
                      Đang sinh lô {{ process.batchProgress.currentBatch }}/{{
                        process.batchProgress.totalBatches
                      }}
                    </span>
                  </div>
                </div>
              </div>

              <!-- Saving Phase -->
              <div
                v-else-if="
                  process.batchProgress?.savedCount > 0 &&
                  process.batchProgress.savedCount <
                    (process.batchProgress.totalCount || process.estimateInfo?.estimated_count || 0)
                "
                class="progress-stage"
              >
                <div class="stage-content">
                  <span class="material-symbols-outlined stage-icon spinning">save</span>
                  <div class="stage-text-container">
                    <span class="stage-text stage-title">Đang lưu...</span>
                  </div>
                </div>
              </div>

              <!-- Default Stage -->
              <div v-else class="progress-stage">
                <div class="stage-content">
                  <span class="material-symbols-outlined stage-icon spinning">sync</span>
                  <span class="stage-text">{{ process.stage || 'Đang xử lý...' }}</span>
                </div>
              </div>
            </div>

            <!-- ✅ MỚI: Hiển thị committed testcases list (chỉ cho testcase type) -->
            <div
              v-if="
                process.type === 'testcase' &&
                process.committedTestcases &&
                process.committedTestcases.length > 0
              "
              class="committed-testcases-list"
            >
              <div
                class="committed-testcases-header"
                @click="toggleCommittedTestcases(`${process.userId}_${process.type}`)"
              >
                <span class="material-symbols-outlined" style="font-size: 16px; color: var(--muted)"
                  >list</span
                >
                <span class="committed-testcases-title"
                  >Danh sách testcases ({{ process.committedTestcases.length }})</span
                >
                <span
                  class="material-symbols-outlined toggle-icon"
                  :class="{ expanded: showCommittedTestcases[`${process.userId}_${process.type}`] }"
                >
                  {{
                    showCommittedTestcases[`${process.userId}_${process.type}`]
                      ? 'expand_less'
                      : 'expand_more'
                  }}
                </span>
              </div>
              <div
                v-show="showCommittedTestcases[`${process.userId}_${process.type}`]"
                class="committed-testcases-items"
              >
                <div
                  v-for="tc in getSortedCommittedTestcases(process.committedTestcases)"
                  :key="tc.index"
                  class="committed-testcase-item"
                  :class="{
                    'status-pending': tc.status === 'pending',
                    'status-generating': tc.status === 'generating',
                    'status-completed': tc.status === 'completed',
                    'status-error': tc.status === 'error',
                  }"
                >
                  <span class="testcase-status-icon">
                    <span
                      v-if="tc.status === 'completed'"
                      class="material-symbols-outlined"
                      style="font-size: 14px; color: #10b981"
                      >check_circle</span
                    >
                    <span
                      v-else-if="tc.status === 'error'"
                      class="material-symbols-outlined"
                      style="font-size: 14px; color: #ef4444"
                      >error</span
                    >
                    <span
                      v-else-if="tc.status === 'generating'"
                      class="material-symbols-outlined spinning"
                      style="font-size: 14px; color: var(--muted)"
                      >sync</span
                    >
                    <span
                      v-else
                      class="material-symbols-outlined"
                      style="font-size: 14px; color: var(--muted)"
                      >radio_button_unchecked</span
                    >
                  </span>
                  <span
                    class="testcase-title"
                    :class="{
                      'text-completed': tc.status === 'completed',
                      'text-error': tc.status === 'error',
                      'text-generating': tc.status === 'generating',
                      'text-pending': tc.status === 'pending',
                    }"
                    >{{ tc.title }}</span
                  >
                </div>
              </div>
            </div>

            <!-- ✅ MỚI: Hiển thị committed usecases list (chỉ cho usecase type) -->
            <div
              v-if="
                process.type === 'usecase' &&
                process.committedUsecases &&
                process.committedUsecases.length > 0
              "
              class="committed-testcases-list"
            >
              <div
                class="committed-testcases-header"
                @click="toggleCommittedTestcases(`${process.userId}_${process.type}`)"
              >
                <span class="material-symbols-outlined" style="font-size: 16px; color: var(--muted)"
                  >list</span
                >
                <span class="committed-testcases-title"
                  >Danh sách usecases ({{ process.committedUsecases.length }})</span
                >
                <span
                  class="material-symbols-outlined toggle-icon"
                  :class="{ expanded: showCommittedTestcases[`${process.userId}_${process.type}`] }"
                >
                  {{
                    showCommittedTestcases[`${process.userId}_${process.type}`]
                      ? 'expand_less'
                      : 'expand_more'
                  }}
                </span>
              </div>
              <div
                v-show="showCommittedTestcases[`${process.userId}_${process.type}`]"
                class="committed-testcases-items"
              >
                <div
                  v-for="uc in getSortedCommittedUsecases(process.committedUsecases)"
                  :key="uc.index"
                  class="committed-testcase-item"
                  :class="{
                    'status-pending': uc.status === 'pending',
                    'status-generating': uc.status === 'generating',
                    'status-completed': uc.status === 'completed',
                    'status-error': uc.status === 'error',
                  }"
                >
                  <span class="testcase-status-icon">
                    <span
                      v-if="uc.status === 'completed'"
                      class="material-symbols-outlined"
                      style="font-size: 14px; color: #10b981"
                      >check_circle</span
                    >
                    <span
                      v-else-if="uc.status === 'error'"
                      class="material-symbols-outlined"
                      style="font-size: 14px; color: #ef4444"
                      >error</span
                    >
                    <span
                      v-else-if="uc.status === 'generating'"
                      class="material-symbols-outlined spinning"
                      style="font-size: 14px; color: var(--muted)"
                      >sync</span
                    >
                    <span
                      v-else
                      class="material-symbols-outlined"
                      style="font-size: 14px; color: var(--muted)"
                      >radio_button_unchecked</span
                    >
                  </span>
                  <span
                    class="testcase-title"
                    :class="{
                      'text-completed': uc.status === 'completed',
                      'text-error': uc.status === 'error',
                      'text-generating': uc.status === 'generating',
                      'text-pending': uc.status === 'pending',
                    }"
                    >{{ uc.name }}</span
                  >
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Navigation Tabs -->
    <div ref="tabsEl" class="navigation-tabs">
      <button
        class="tab-button"
        :class="{ active: isActiveTab('usecase') }"
        @click="navigateToTab('usecase')"
        :title="`${altKey}+1`"
      >
        <span class="material-symbols-outlined">list_alt</span>
        Use case
      </button>

      <button
        class="tab-button"
        :class="{ active: isActiveTab('testcases') }"
        @click="navigateToTab('testcases')"
        :title="`${altKey}+2`"
      >
        <span class="material-symbols-outlined">play_arrow</span>
        Test case
      </button>
      <button
        class="tab-button"
        :class="{ active: isActiveTab('database') }"
        @click="navigateToTab('database')"
        :title="`${altKey}+3`"
      >
        <span class="material-symbols-outlined">storage</span>
        Cơ sở dữ liệu
      </button>
      <button
        class="tab-button"
        :class="{ active: isActiveTab('uml') }"
        @click="navigateToTab('uml')"
        :title="`${altKey}+4`"
      >
        <span class="material-symbols-outlined">account_tree</span>
        UML
      </button>
      <button
        class="tab-button"
        :class="{ active: isActiveTab('tasks') }"
        @click="navigateToTab('tasks')"
        :title="`${altKey}+5`"
      >
        <span class="material-symbols-outlined">view_kanban</span>
        Công việc
      </button>
      <button
        class="tab-button"
        :class="{ active: isActiveTab('copilot') }"
        @click="navigateToTab('copilot')"
        :title="`${altKey}+6`"
      >
        <span class="material-symbols-outlined">smart_toy</span>
        Trợ lý AI
      </button>
      <button
        class="tab-button"
        :class="{ active: isActiveTab('output') }"
        @click="navigateToTab('output')"
        :title="`${altKey}+7`"
      >
        <span class="material-symbols-outlined">output</span>
        Nhật ký
      </button>
    </div>

    <!-- Router View với keep-alive để giữ state -->
    <div ref="viewEl" class="router-view-container">
      <!-- người khác vừa lưu (B3): báo và để người dùng tự tải lại, không làm mất chỗ đang xem/đang lọc -->
      <div v-if="othersChanged" class="pl-others-changed" role="status">
        <span class="material-symbols-outlined">sync_problem</span>
        <span>{{ othersChangedText }}</span>
        <button type="button" class="pl-oc-btn" @click="reloadOthersChange">Tải lại</button>
        <button type="button" class="pl-oc-close" aria-label="Đóng" @click="othersChanged = null">
          <span class="material-symbols-outlined">close</span>
        </button>
      </div>
      <!-- keep-alive bọc trực tiếp router-view không có tác dụng ở vue-router 4 (chỉ cảnh báo): mỗi tab tải lại dữ liệu khi mở -->
      <router-view :key="`${projectId}-${selectedVersionId}-${refreshKey}`" />
    </div>

    <!-- Sharing Modal -->
    <ProjectSharingModal
      v-if="showSharingModal && project"
      :project-id="project._id"
      @close="showSharingModal = false"
    />
  </div>
</template>

<script>
import {
  ref,
  computed,
  onMounted,
  onUnmounted,
  watch,
  provide,
  nextTick,
} from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useToast } from 'vue-toastification'
import ProjectHeader from '@/components/ProjectHeader.vue'
import { useStickyChain, useStickyHeight } from '@/utils/stickyStack'
import ProjectSharingModal from '@/components/ProjectSharingModal.vue'
import { getProjectDetail } from '@/api/project'
import { getVersionsByProject } from '@/api/version'
import { useActiveMembers } from '@/utils/useActiveMembers'
import { socket } from '@/utils/socket'
import { translateErrorMessage } from '@/utils/errorMessages'
import eventBus from '@/utils/eventBus'

export default {
  name: 'ProjectLayout',
  components: {
    ProjectHeader,
    ProjectSharingModal,
  },
  setup() {
    const route = useRoute()
    const router = useRouter()
    const toast = useToast()
    const { activeUsers, initSocketConnection, cleanupSocketConnection } = useActiveMembers()
    // header dự án + thanh tab đứng yên khi cuộn; trang con dính tiêu đề/bộ lọc ngay dưới (`--pl-top`)
    const headerEl = ref(null)
    const tabsEl = ref(null)
    const altKey = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌥' : 'Alt'
    useStickyHeight(headerEl, '--ph-h')
    useStickyHeight(tabsEl, '--tabs-h')
    // trong tab Đặc tả: thanh lọc rồi dòng tiêu đề cột của bảng dính nối tiếp nhau dưới thanh tab
    const viewEl = ref(null)
    useStickyChain(viewEl, '.usecase-content > .toolbar, .usecase-content .table-container thead, .testcase-content > .tc-sticky, .testcase-content .table-container thead', { base: 'var(--pl-top)', subtree: true })

    // State
    const project = ref(null)
    const versions = ref([])
    const selectedVersionId = ref(null)
    const isRetrying = ref(false)
    const showSharingModal = ref(false)
    const projectId = computed(() => route.params.id)

    // LLM Process tracking - Store by userId and processType
    const llmProcesses = ref({}) // Format: { 'userId_processType': { userId, type, ...process } }

    // ✅ Track show/hide state cho committed testcases của mỗi process
    const showCommittedTestcases = ref({}) // Format: { 'userId_processType': boolean }

    // ✅ Track refs và visibility của progress items
    const progressItemRefs = ref({}) // Format: { 'userId_type': HTMLElement }
    const visibleProgressItems = ref(new Set()) // Set of 'userId_type' that are visible
    const progressSectionRef = ref(null) // Ref cho progress section
    const isProgressSectionVisible = ref(true) // Track xem progress section có trong viewport không
    const scrollUpdateTrigger = ref(0) // Trigger để force update position khi scroll/resize
    const itemPositions = ref({}) // Format: { 'userId_type': centerX } - Lưu position center X của mỗi item

    // Storage key for this project
    const getStorageKey = () => {
      return `llmProcesses_${projectId.value}`
    }

    // Save processes to localStorage
    const saveProcessesToStorage = () => {
      try {
        if (!projectId.value) return

        const processesToSave = {}
        const now = Date.now()
        const MAX_AGE = 2 * 60 * 60 * 1000 // 2 hours

        // Only save active processes and check age
        Object.entries(llmProcesses.value).forEach(([key, process]) => {
          if (process && process.isProcessing) {
            // Check if process is not too old
            const processAge = now - (process.timestamp || now)
            if (processAge < MAX_AGE) {
              processesToSave[key] = {
                ...process,
                savedAt: now,
              }
            }
          }
        })

        localStorage.setItem(getStorageKey(), JSON.stringify(processesToSave))
      } catch (error) {
        console.error('❌ Error saving processes to storage:', error)
      }
    }

    // Restore processes from localStorage
    const restoreProcessesFromStorage = () => {
      try {
        if (!projectId.value) return

        const saved = localStorage.getItem(getStorageKey())
        if (!saved) return

        const savedProcesses = JSON.parse(saved)
        const now = Date.now()
        const MAX_AGE = 2 * 60 * 60 * 1000 // 2 hours

        // Restore only valid processes (processing, success, or failed)
        Object.entries(savedProcesses).forEach(([key, process]) => {
          if (process) {
            const processAge = now - (process.savedAt || now)
            if (processAge < MAX_AGE) {
              // Restore process but update timestamp
              // Ensure status field exists (for old saved processes)
              const restoredProcess = {
                ...process,
                timestamp: process.savedAt || now,
                status: process.status || (process.isProcessing ? 'processing' : 'success'),
              }

              // ✅ Không tự động xóa success states - giữ lại để user đóng thủ công
              llmProcesses.value[key] = restoredProcess
            }
          }
        })
      } catch (error) {
        console.error('❌ Error restoring processes from storage:', error)
        // Clear corrupted data
        localStorage.removeItem(getStorageKey())
      }
    }

    // ---------------------------------------------------------------- realtime khi Claude ghi (sự kiện spec_changed)
    const refreshKey = ref(0)
    const SPEC_LABELS = { usecase: 'use case', testcase: 'test case', database: 'thiết kế CSDL', uml: 'sơ đồ', version: 'phiên bản', spec: 'đặc tả', work: 'công việc/sprint' }
    let specTimer = null
    const pendingEntities = new Set()
    // Đang mở hộp thoại/biểu mẫu (người dùng đang sửa): hoãn tải lại để không mất phần đang nhập
    const editingOpen = () =>
      [...document.querySelectorAll('[role="dialog"], .modal-overlay, .modal-backdrop, .am-backdrop, .gd-backdrop')].some((el) => el.offsetParent !== null || getComputedStyle(el).position === 'fixed' && getComputedStyle(el).display !== 'none')
    const currentId = () => project.value?.current_version?._id || project.value?.current_version || null

    const applySpecChange = async () => {
      if (editingOpen()) {
        specTimer = setTimeout(applySpecChange, 1500)
        return
      }
      const entities = [...pendingEntities]
      pendingEntities.clear()
      const before = currentId()
      await Promise.all([fetchProjectData(), fetchVersions()])
      const after = currentId()
      // Claude ghi vào bản đã chốt → hệ thống tạo bản nháp mới: đang xem bản hiện tại thì chuyển sang bản nháp đó
      if (before && after && before !== after && String(selectedVersionId.value) === String(before)) {
        selectedVersionId.value = after
      } else {
        refreshKey.value++
      }
      toast.info(`Claude vừa cập nhật ${entities.map((e) => SPEC_LABELS[e] ?? e).join(', ')}`, { timeout: 2500 })
    }

    // Thành viên khác (web) vừa lưu: gom theo người + loại, hiện thanh "… · Tải lại"
    const othersChanged = ref(null) // { names: Set, entities: Set }
    const othersChangedText = computed(() => {
      const c = othersChanged.value
      if (!c) return ''
      const who = [...c.names].join(', ')
      return `${who} vừa cập nhật ${[...c.entities].map((e) => SPEC_LABELS[e] ?? e).join(', ')}.`
    })
    const reloadOthersChange = async () => {
      othersChanged.value = null
      const before = currentId()
      await Promise.all([fetchProjectData(), fetchVersions()])
      const after = currentId()
      if (before && after && before !== after && String(selectedVersionId.value) === String(before)) selectedVersionId.value = after
      else refreshKey.value++
    }

    function onSpecChanged(event) {
      if (!event || String(event.projectId) !== String(projectId.value)) return
      if (event.by && event.by !== 'claude') {
        if (String(event.by) === String(localStorage.getItem('userId'))) return // chính mình
        const c = othersChanged.value ?? { names: new Set(), entities: new Set() }
        c.names.add(event.byName || 'Một thành viên')
        c.entities.add(event.entity || 'spec')
        othersChanged.value = { names: c.names, entities: c.entities }
        return
      }
      pendingEntities.add(event.entity || 'spec')
      clearTimeout(specTimer)
      specTimer = setTimeout(applySpecChange, 700) // gom các lần ghi liên tiếp thành một lần tải lại
    }

    // Fetch project data
    const fetchProjectData = async () => {
      if (!projectId.value) return

      try {
        const { data } = await getProjectDetail(projectId.value)
        const result = data.data || data
        project.value = result.project || {}
        versions.value = Array.isArray(result.versions) ? result.versions : []

        // Set selected version
        if (!selectedVersionId.value && project.value.current_version) {
          selectedVersionId.value =
            project.value.current_version._id || project.value.current_version
        }

        // Initialize socket for active users
        if (project.value._id) {
          initSocketConnection(project.value._id)
        }
      } catch (error) {
        console.error('Error fetching project:', error)
        toast.error('Không tải được dữ liệu dự án')
      }
    }

    // Fetch versions
    const fetchVersions = async () => {
      if (!projectId.value) return

      try {
        const response = await getVersionsByProject(projectId.value)
        versions.value = Array.isArray(response.data) ? response.data : []
      } catch (error) {
        console.error('Error fetching versions:', error)
        versions.value = [] // Đảm bảo luôn là array
      }
    }

    // Navigation
    const navigateToTab = (tab) => {
      const tabRoutes = {
        usecase: `/project/${projectId.value}/editor`,
        output: `/project/${projectId.value}/output`,
        testcases: `/project/${projectId.value}/testcases`,
        database: `/project/${projectId.value}/database`,
        uml: `/project/${projectId.value}/uml`,
        tasks: `/project/${projectId.value}/work`,
        copilot: `/project/${projectId.value}/ai-copilot`,
      }

      if (tab === 'tasks' && route.path.includes('/work')) return
      if (tabRoutes[tab] && route.path !== tabRoutes[tab]) {
        router.push(tabRoutes[tab])
      }
    }

    const isActiveTab = (tab) => {
      return currentTab.value === tab
    }

    const currentTab = computed(() => {
      const path = route.path
      if (path.includes('/testcases')) return 'testcases'
      if (path.includes('/database')) return 'database'
      if (path.includes('/uml')) return 'uml'
      if (path.includes('/tasks') || path.includes('/work')) return 'tasks'
      if (path.includes('/output')) return 'output'
      if (path.includes('/ai-copilot')) return 'copilot'
      if (path.includes('/editor')) return 'usecase'
      return 'usecase' // default
    })

    // Remove process manually
    const removeProcess = (process) => {
      const processKey = `${process.userId}_${process.type}`
      delete llmProcesses.value[processKey]
      delete showCommittedTestcases.value[processKey] // ✅ Xóa state show/hide khi remove process
      delete progressItemRefs.value[processKey] // ✅ Xóa ref khi remove process
      delete itemPositions.value[processKey] // ✅ Xóa position đã lưu
      visibleProgressItems.value.delete(processKey) // ✅ Xóa visibility tracking
      saveProcessesToStorage()
    }

    // ✅ Set ref cho progress item
    const setProgressItemRef = (key, el) => {
      if (el) {
        progressItemRefs.value[key] = el
      } else {
        delete progressItemRefs.value[key]
      }
    }

    // ✅ Scroll lên trên cùng khi click vào floating indicator
    const scrollToTop = () => {
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }

    // ✅ Setup IntersectionObserver để track visibility của progress items và progress section
    let intersectionObserver = null
    let sectionObserver = null
    const setupVisibilityObserver = () => {
      // Cleanup existing observers
      if (intersectionObserver) {
        intersectionObserver.disconnect()
      }
      if (sectionObserver) {
        sectionObserver.disconnect()
      }

      // Observer cho progress section - để biết khi nào section không còn trong viewport
      if (progressSectionRef.value) {
        sectionObserver = new IntersectionObserver(
          (entries) => {
            entries.forEach((entry) => {
              isProgressSectionVisible.value = entry.isIntersecting
            })
          },
          {
            root: null,
            rootMargin: '0px',
            threshold: 0, // Chỉ cần biết có intersect hay không
          }
        )
        sectionObserver.observe(progressSectionRef.value)
        // Set initial value ngay lập tức
        const rect = progressSectionRef.value.getBoundingClientRect()
        const isVisible = rect.top < window.innerHeight && rect.bottom > 0
        isProgressSectionVisible.value = isVisible
      } else {
        // Nếu không có progress section, set visible = false
        isProgressSectionVisible.value = false
      }

      // Observer cho từng progress item
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            const key = entry.target.dataset.progressKey
            if (!key) return

            if (entry.isIntersecting) {
              visibleProgressItems.value.add(key)
              // ✅ Khi item visible, lưu position center X để dùng khi bị khuất
              try {
                const rect = entry.target.getBoundingClientRect()
                const centerX = rect.left + rect.width / 2
                itemPositions.value[key] = centerX
              } catch {
                // Ignore errors
              }
            } else {
              visibleProgressItems.value.delete(key)
              // ✅ Giữ lại position đã lưu khi item bị khuất
              // Không xóa itemPositions để indicator vẫn biết vị trí
            }
          })
        },
        {
          root: null, // viewport
          rootMargin: '0px',
          threshold: 0.1, // 10% visible
        }
      )

      // Observe all progress item elements
      Object.entries(progressItemRefs.value).forEach(([key, element]) => {
        if (element && element.dataset) {
          element.dataset.progressKey = key
          intersectionObserver.observe(element)

          // ✅ Lưu position ban đầu khi setup observer
          try {
            const rect = element.getBoundingClientRect()
            const centerX = rect.left + rect.width / 2
            // Chỉ lưu nếu hợp lệ
            if (!isNaN(centerX) && isFinite(centerX) && rect.width > 0) {
              itemPositions.value[key] = centerX
            }
          } catch {
            // Ignore errors
          }
        }
      })
    }

    // ✅ Toggle show/hide committed testcases
    const toggleCommittedTestcases = (processKey) => {
      if (!showCommittedTestcases.value[processKey]) {
        showCommittedTestcases.value[processKey] = true
      } else {
        showCommittedTestcases.value[processKey] = false
      }
    }

    // ✅ Sắp xếp committedTestcases: các testcase đang gen (generating) luôn ở đầu
    const getSortedCommittedTestcases = (committedTestcases) => {
      if (!committedTestcases || !Array.isArray(committedTestcases)) {
        return []
      }

      // Tách thành 2 nhóm: đang gen và các trạng thái khác
      const generating = committedTestcases.filter((tc) => tc.status === 'generating')
      const others = committedTestcases.filter((tc) => tc.status !== 'generating')

      // Sắp xếp mỗi nhóm theo index để giữ thứ tự
      generating.sort((a, b) => a.index - b.index)
      others.sort((a, b) => a.index - b.index)

      // Trả về: đang gen trước, sau đó là các trạng thái khác
      return [...generating, ...others]
    }

    // ✅ Sắp xếp committedUsecases: các usecase đang gen (generating) luôn ở đầu
    const getSortedCommittedUsecases = (committedUsecases) => {
      if (!committedUsecases || !Array.isArray(committedUsecases)) {
        return []
      }

      // Tách thành 2 nhóm: đang gen và các trạng thái khác
      const generating = committedUsecases.filter((uc) => uc.status === 'generating')
      const others = committedUsecases.filter((uc) => uc.status !== 'generating')

      // Sắp xếp mỗi nhóm theo index để giữ thứ tự
      generating.sort((a, b) => a.index - b.index)
      others.sort((a, b) => a.index - b.index)

      // Trả về: đang gen trước, sau đó là các trạng thái khác
      return [...generating, ...others]
    }

    // ✅ Force reactivity để cập nhật vị trí indicators khi scroll/resize
    const handleScroll = () => {
      // Trigger reactivity để computed tính lại positions
      scrollUpdateTrigger.value++
    }

    // ✅ Computed: Lấy danh sách floating indicators - mỗi process out of view một indicator
    // Sử dụng scrollUpdateTrigger để force update khi scroll/resize
    const floatingIndicators = computed(() => {
      // Trigger reactivity
      scrollUpdateTrigger.value

      // Chỉ hiển thị khi progress section không còn visible (đã scroll xuống)
      if (isProgressSectionVisible.value) {
        return []
      }

      // Lấy tất cả items out of view (loading, success, failed) và tính vị trí center X (trục Y của item)
      const indicators = []
      Object.entries(llmProcesses.value).forEach(([key, process]) => {
        if (process && !visibleProgressItems.value.has(key)) {
          const element = progressItemRefs.value[key]

          // ✅ Ưu tiên dùng position đã lưu
          let centerX = itemPositions.value[key]

          // Nếu chưa có position đã lưu, tính từ element
          if (centerX === undefined || centerX === null || isNaN(centerX)) {
            if (element) {
              try {
                const rect = element.getBoundingClientRect()
                // getBoundingClientRect() vẫn hoạt động ngay cả khi element bị khuất
                centerX = rect.left + rect.width / 2

                // Lưu lại nếu hợp lệ, nếu không thì dùng center màn hình
                if (isNaN(centerX) || !isFinite(centerX) || rect.width <= 0) {
                  centerX = window.innerWidth / 2
                } else {
                  // Lưu position hợp lệ
                  itemPositions.value[key] = centerX
                }
              } catch {
                centerX = window.innerWidth / 2
              }
            } else {
              centerX = window.innerWidth / 2
            }
          }

          // Đảm bảo centerX hợp lệ
          if (!centerX || isNaN(centerX) || !isFinite(centerX)) {
            centerX = window.innerWidth / 2
          }

          // Clamp về trong viewport (tránh indicator ở ngoài màn hình)
          if (centerX < 50) centerX = 50
          if (centerX > window.innerWidth - 50) centerX = window.innerWidth - 50

          indicators.push({
            key,
            process,
            position: centerX,
          })
        }
      })

      // ✅ Sắp xếp indicators theo position để xử lý chồng lấn
      indicators.sort((a, b) => a.position - b.position)

      // ✅ Tránh indicators chồng lên nhau - nếu quá gần nhau (< 150px) thì điều chỉnh
      const MIN_SPACING = 150
      for (let i = 1; i < indicators.length; i++) {
        const prevPosition = indicators[i - 1].position
        const currentPosition = indicators[i].position

        if (currentPosition - prevPosition < MIN_SPACING) {
          // Điều chỉnh position của indicator hiện tại để cách indicator trước ít nhất MIN_SPACING
          indicators[i].position = prevPosition + MIN_SPACING

          // Đảm bảo không ra ngoài viewport
          if (indicators[i].position > window.innerWidth - 50) {
            indicators[i].position = window.innerWidth - 50
          }
        }
      }

      return indicators
    })

    const groupedProcessesByUser = computed(() => {
      const groups = {}

      // Group processes by userId - include all processes (processing, success, failed)
      Object.values(llmProcesses.value).forEach((process) => {
        if (!process) return

        const userId = process.userId || 'unknown'
        if (!groups[userId]) {
          groups[userId] = {
            userId,
            processes: [],
            userInfo: null,
          }
        }
        groups[userId].processes.push(process)
      })

      // Get user info from activeUsers
      Object.keys(groups).forEach((userId) => {
        const user = activeUsers.value.find((u) => u.userId === userId)
        if (user) {
          groups[userId].userInfo = {
            name: user.name,
            email: user.email,
            avatar: user.avatar,
          }
        } else {
          // Fallback if user not in activeUsers
          groups[userId].userInfo = {
            name: 'User',
            email: '',
            avatar: null,
          }
        }
      })

      // Convert to array and sort by userId (current user first)
      const currentUserId = localStorage.getItem('userId')
      return Object.values(groups).sort((a, b) => {
        if (a.userId === currentUserId) return -1
        if (b.userId === currentUserId) return 1
        return a.userId.localeCompare(b.userId)
      })
    })

    // Process icon and name helpers
    const getProcessIcon = (type) => {
      const icons = {
        usecase: 'description',
        database: 'storage',
        testcase: 'bug_report',
        uml: 'account_tree',
      }
      return icons[type] || 'sync'
    }

    const getProcessName = (type) => {
      const names = {
        usecase: 'Use case',
        database: 'Cơ sở dữ liệu',
        testcase: 'Test case',
        uml: 'Sơ đồ UML',
      }
      return names[type] || 'Processing'
    }

    // ✅ Helper: Get agent state title (V1 + V2)
    const getAgentStateTitle = (state) => {
      const titles = {
        // V1 States
        ESTIMATE_USECASE_COUNT: 'Đang ước tính usecases',
        ESTIMATE_TESTCASE_COUNT: 'Đang ước tính testcases',
        BATCH_PLANNING: 'Đang lập kế hoạch batches',
        GENERATE_BATCH: 'Đang generate',
        VERIFY_RESULTS: 'Đang kiểm tra kết quả',
        REPLAN_MISSING: 'Đang lập kế hoạch retry',
        GENERATE_RETRY: 'Đang retry',
        DONE: 'Hoàn thành',
        // V2 States (Testcase Generation - Orchestrator Style)
        ESTIMATE_WITH_COMMITMENT: 'Đang ước tính',
        RETRY_MISSING: 'Đang retry usecases thiếu',
        FINAL_VALIDATION: 'Đang validate toàn bộ testcases',
        ATOMIC_SAVE: 'Đang lưu tất cả testcases vào database',
      }
      return titles[state] || 'Đang xử lý...'
    }

    // ✅ Helper: Get agent state icon (V1 + V2)
    const getAgentStateIcon = (state) => {
      const icons = {
        // V1 States
        ESTIMATE_USECASE_COUNT: 'calculate',
        ESTIMATE_TESTCASE_COUNT: 'calculate',
        BATCH_PLANNING: 'list_alt',
        GENERATE_BATCH: 'auto_awesome',
        VERIFY_RESULTS: 'verified',
        REPLAN_MISSING: 'refresh',
        GENERATE_RETRY: 'sync',
        DONE: 'check_circle',
        // V2 States
        ESTIMATE_WITH_COMMITMENT: 'fact_check',
        RETRY_MISSING: 'replay',
        FINAL_VALIDATION: 'verified_user',
        ATOMIC_SAVE: 'save',
      }
      return icons[state] || 'sync'
    }

    // ✅ Helper: Get agent state icon class (V1 + V2)
    const getAgentStateIconClass = (state) => {
      if (state === 'DONE') return 'success'
      if (state === 'GENERATE_RETRY' || state === 'REPLAN_MISSING' || state === 'RETRY_MISSING')
        return 'pulsing'
      if (state === 'GENERATE_BATCH') return 'pulsing'
      if (state === 'VERIFY_RESULTS' || state === 'FINAL_VALIDATION') return 'spinning'
      if (state === 'ATOMIC_SAVE') return 'spinning' // Spinning icon for atomic save
      return 'spinning'
    }

    // User avatar helpers
    const getFullAvatarUrl = (avatarUrl) => {
      if (!avatarUrl) return ''
      if (avatarUrl.startsWith('http') || avatarUrl.startsWith('blob:')) {
        return avatarUrl
      }
      const cleanUrl = avatarUrl.startsWith('/') ? avatarUrl : `/${avatarUrl}`
      const baseUrl = 'http://localhost:8000'
      return `${baseUrl}${cleanUrl}`
    }

    const getUserInitials = (name) => {
      if (!name) return 'U'
      const names = name.split(' ')
      if (names.length > 1) {
        return `${names[0][0]}${names[names.length - 1][0]}`.toUpperCase()
      }
      return name.substring(0, 2).toUpperCase()
    }

    const handleAvatarError = (event) => {
      const img = event.target
      img.style.display = 'none'
      const placeholder = img.nextElementSibling
      if (placeholder && placeholder.classList.contains('avatar-placeholder')) {
        placeholder.style.display = 'flex'
      }
    }

    // Handle progress events from socket
    const handleLLMProgressEvent = (event) => {
      // Debug log để kiểm tra event structure

      // Determine process type from event
      let processType = null
      if (event.type === 'INCREMENTAL_PROGRESS' || event.type === 'ESTIMATE_RECEIVED') {
        // Usecase generation
        processType = 'usecase'
      } else if (event.type === 'DATABASE_PROGRESS') {
        processType = 'database'
      } else if (event.type === 'TESTCASE_PROGRESS') {
        processType = 'testcase'
      } else if (event.type === 'UML_PROGRESS') {
        processType = 'uml'
      }

      if (!processType) return

      // Only handle if same version
      const currentVersionId = selectedVersionId.value
      if (event.versionId && event.versionId !== currentVersionId) {
        return
      }

      // Get userId from event
      const userId = event.userId || localStorage.getItem('userId') || 'unknown'
      const processKey = `${userId}_${processType}`

      // Update process state
      if (event.type === 'ESTIMATE_RECEIVED') {
        llmProcesses.value[processKey] = {
          userId,
          type: processType,
          isProcessing: true,
          status: 'processing',
          progress: 10,
          stage: 'estimate_received',
          agentState:
            processType === 'testcase' ? 'ESTIMATE_TESTCASE_COUNT' : 'ESTIMATE_USECASE_COUNT', // ✅ Thêm agentState
          agentMessage: `Đã ước tính: ${event.estimate.estimated_count} ${
            processType === 'testcase' ? 'testcases' : 'usecases'
          }, ${event.estimate.estimated_batches} batches`, // ✅ Thêm agentMessage
          estimateInfo: event.estimate,
          committedTestcases: event.committedTestcases || [], // ✅ Thêm committedTestcases (cho testcase)
          committedUsecases: event.committedUsecases || [], // ✅ Thêm committedUsecases (cho usecase)
          batchProgress: {
            currentBatch: 0,
            totalBatches: event.estimate.estimated_batches,
            savedCount: 0,
            totalCount: event.estimate.estimated_count,
          },
          timestamp: Date.now(),
        }
        // Save to storage
        saveProcessesToStorage()
      } else if (event.type === 'INCREMENTAL_PROGRESS' || event.type?.includes('PROGRESS')) {
        const progress = event.progress || 0
        const stage = event.stage || 'processing'
        const existingProcess = llmProcesses.value[processKey]

        // ✅ QUAN TRỌNG: Nếu process cũ đã hoàn thành (success) và event mới là process mới đang xử lý
        // thì cần reset lại hoàn toàn để tránh hiển thị trạng thái "Hoàn thành" khi đang gen mới
        const isNewProcessStarting =
          existingProcess?.status === 'success' &&
          (event.isProcessing === true ||
            (stage !== 'completed' && stage !== 'failed' && stage !== 'error'))

        if (isNewProcessStarting) {
          // Reset process về trạng thái ban đầu - xóa hoàn toàn process cũ
          delete llmProcesses.value[processKey]
          saveProcessesToStorage()
        }

        // Lấy lại existingProcess sau khi có thể đã reset
        const currentProcess = llmProcesses.value[processKey]

        // ✅ QUAN TRỌNG: Kiểm tra failed TRƯỚC khi kiểm tra success
        // Backend có thể gửi stage: "completed" nhưng vẫn có errors (partial success)
        const hasErrors = Array.isArray(event.errors) && event.errors.length > 0
        const hasErrorMessage = event.error || event.errorMessage || event.message

        // ✅ Kiểm tra failed: stage === 'failed' HOẶC có errors
        if (
          stage === 'failed' ||
          stage === 'error' ||
          event.error ||
          event.status === 'failed' ||
          event.status === 'error' ||
          hasErrors
        ) {
          // Format error message thân thiện với người dùng
          const rawErrorMsg = hasErrors
            ? event.errors.join('; ')
            : event.error || event.errorMessage || event.message || 'Sinh thất bại'

          // Format error message để thân thiện hơn
          const friendlyErrorMsg = translateErrorMessage(rawErrorMsg)

          llmProcesses.value[processKey] = {
            userId,
            type: processType,
            isProcessing: false,
            status: 'failed',
            progress: existingProcess?.progress || progress,
            stage: 'failed',
            errorMessage: friendlyErrorMsg,
            agentState: existingProcess?.agentState || null, // ✅ Giữ agentState
            agentMessage: existingProcess?.agentMessage || null, // ✅ Giữ agentMessage
            estimateInfo: existingProcess?.estimateInfo || null,
            batchProgress: existingProcess?.batchProgress || null,
            timestamp: existingProcess?.timestamp || Date.now(),
          }
          saveProcessesToStorage()
          return
        }

        // Check if process completed successfully (chỉ khi không phải failed và không có errors)
        // ✅ QUAN TRỌNG: Kiểm tra hasErrors và hasErrorMessage TRƯỚC khi set success
        // ✅ Cũng kiểm tra agentState === 'DONE' hoặc stage === 'completed'
        // ✅ Ưu tiên kiểm tra stage === 'completed' trước (backend đang emit đúng)
        const isCompleted =
          (stage === 'completed' && !hasErrors && !hasErrorMessage) ||
          (!event.isProcessing &&
            progress >= 100 &&
            stage !== 'failed' &&
            stage !== 'error' &&
            !hasErrors &&
            !hasErrorMessage) ||
          event.agentState === 'DONE'

        if (isCompleted) {
          llmProcesses.value[processKey] = {
            userId,
            type: processType,
            isProcessing: false,
            status: 'success',
            progress: 100,
            stage: 'completed',
            agentState: 'DONE', // ✅ Set agentState khi hoàn thành
            agentMessage: event.message || currentProcess?.agentMessage || 'Hoàn thành', // ✅ Giữ agentMessage
            estimateInfo: currentProcess?.estimateInfo || null,
            committedTestcases:
              event.committedTestcases || currentProcess?.committedTestcases || [], // ✅ Giữ committedTestcases
            committedUsecases: event.committedUsecases || currentProcess?.committedUsecases || [], // ✅ Giữ committedUsecases
            batchProgress: currentProcess?.batchProgress || null,
            timestamp: currentProcess?.timestamp || Date.now(),
          }
          saveProcessesToStorage()

          // ✅ Emit event khi database generation hoàn thành để tự động refresh data
          if (processType === 'database') {
            eventBus.emit('database-generation-completed', {
              projectId: projectId.value,
              versionId: event.versionId || selectedVersionId.value,
              userId,
            })
          }

          // ✅ Không tự động xóa - chỉ xóa khi user đóng thủ công
          return
        }

        // ✅ Cập nhật savedCount: ưu tiên từ batchInfo.savedCount (từ backend)
        // Nếu không có, tính từ usecasesInBatch + previous savedCount
        let savedCount = event.batchInfo?.savedCount

        if (savedCount === undefined || savedCount === null) {
          // Fallback: tính từ previous + usecasesInBatch
          const previousSavedCount = currentProcess?.batchProgress?.savedCount || 0
          const currentBatchUsecases = event.batchInfo?.usecasesInBatch || 0

          // Nếu có usecasesInBatch > 0, có thể là batch mới đã save
          if (currentBatchUsecases > 0) {
            savedCount = previousSavedCount + currentBatchUsecases
          } else {
            savedCount = previousSavedCount
          }
        }

        // ✅ Merge committedTestcases: cập nhật từng item thay vì replace toàn bộ
        let mergedCommittedTestcases = currentProcess?.committedTestcases || []
        if (event.committedTestcases && event.committedTestcases.length > 0) {
          // Tạo map từ committedTestcases hiện tại
          const testcaseMap = new Map(mergedCommittedTestcases.map((tc) => [tc.index, tc]))
          // Merge với committedTestcases từ event (ưu tiên event)
          event.committedTestcases.forEach((eventTc) => {
            testcaseMap.set(eventTc.index, eventTc)
          })
          mergedCommittedTestcases = Array.from(testcaseMap.values()).sort(
            (a, b) => a.index - b.index
          )
        }

        // ✅ Merge committedUsecases: cập nhật từng item thay vì replace toàn bộ
        let mergedCommittedUsecases = currentProcess?.committedUsecases || []
        if (event.committedUsecases && event.committedUsecases.length > 0) {
          // Tạo map từ committedUsecases hiện tại
          const usecaseMap = new Map(mergedCommittedUsecases.map((uc) => [uc.index, uc]))
          // Merge với committedUsecases từ event (ưu tiên event)
          event.committedUsecases.forEach((eventUc) => {
            usecaseMap.set(eventUc.index, eventUc)
          })
          mergedCommittedUsecases = Array.from(usecaseMap.values()).sort(
            (a, b) => a.index - b.index
          )
        }

        // Update processing state
        llmProcesses.value[processKey] = {
          userId,
          type: processType,
          isProcessing: event.isProcessing !== false,
          status: 'processing',
          progress: Math.min(progress, 100),
          stage,
          agentState: event.agentState || currentProcess?.agentState || null, // ✅ Thêm agentState
          agentMessage: event.message || currentProcess?.agentMessage || null, // ✅ Thêm agentMessage
          estimateInfo: currentProcess?.estimateInfo || null,
          committedTestcases: mergedCommittedTestcases, // ✅ Sử dụng merged committedTestcases (cho testcase)
          committedUsecases: mergedCommittedUsecases, // ✅ Sử dụng merged committedUsecases (cho usecase)
          batchProgress: {
            currentBatch:
              event.batchInfo?.currentBatch || currentProcess?.batchProgress?.currentBatch || 0,
            totalBatches:
              event.batchInfo?.totalBatches ||
              currentProcess?.batchProgress?.totalBatches ||
              currentProcess?.estimateInfo?.estimated_batches ||
              0,
            savedCount: savedCount, // ✅ Sử dụng savedCount đã tính
            totalCount:
              event.batchInfo?.totalCount ||
              currentProcess?.batchProgress?.totalCount ||
              currentProcess?.estimateInfo?.estimated_count ||
              0,
            // ✅ Thêm testcasesInBatch cho testcase type
            testcasesInBatch: event.batchInfo?.testcasesInBatch || 0,
            usecasesInBatch: event.batchInfo?.usecasesInBatch || 0,
          },
          timestamp: currentProcess?.timestamp || Date.now(),
        }

        // Save to storage
        saveProcessesToStorage()
      }
    }

    // Initialize socket listeners for LLM progress
    const initLLMProgressListeners = () => {
      if (!socket) {
        console.warn('⚠️ Socket not available for LLM progress tracking')
        return
      }

      // Listen to input events (usecase generation)
      socket.on('input_event', (event) => {
        if (event.type === 'INCREMENTAL_PROGRESS' || event.type === 'ESTIMATE_RECEIVED') {
          handleLLMProgressEvent(event)
        }
      })

      // Listen to other process events (database, testcase, uml)
      socket.on('testcase_event', (event) => {
        // ✅ Đảm bảo giữ nguyên tất cả fields từ event, đặc biệt là errors
        handleLLMProgressEvent({
          ...event,
          type: 'TESTCASE_PROGRESS',
          // Đảm bảo errors và errorMessage được giữ lại
          errors: event.errors,
          errorMessage: event.errorMessage,
          error: event.error,
        })
      })

      socket.on('uml_event', (event) => {
        // ✅ Đảm bảo giữ nguyên tất cả fields từ event, đặc biệt là errors
        handleLLMProgressEvent({
          ...event,
          type: 'UML_PROGRESS',
          // Đảm bảo errors và errorMessage được giữ lại
          errors: event.errors,
          errorMessage: event.errorMessage,
          error: event.error,
        })
      })

      socket.on('database_event', (event) => {
        // ✅ Đảm bảo giữ nguyên tất cả fields từ event, đặc biệt là errors
        handleLLMProgressEvent({
          ...event,
          type: 'DATABASE_PROGRESS',
          // Đảm bảo errors và errorMessage được giữ lại
          errors: event.errors,
          errorMessage: event.errorMessage,
          error: event.error,
        })
      })

      // Claude (MCP) vừa ghi vào dự án → tải lại tab đang mở ngay, không cần F5
      socket.on('spec_changed', onSpecChanged)

      // 🔥 REALTIME: Listen for project events (e.g., member accepted invitation)
      socket.on('project_event', (event) => {
        if (event.type === 'MEMBER_ACCEPTED' && event.projectId === projectId.value) {
          // Refetch project data để cập nhật members count
          fetchProjectData()
        }
      })
    }

    // Cleanup socket listeners
    const cleanupLLMProgressListeners = () => {
      if (!socket) return

      socket.off('input_event')
      socket.off('database_event')
      socket.off('testcase_event')
      socket.off('uml_event')
      socket.off('project_event')
      socket.off('spec_changed', onSpecChanged)
      clearTimeout(specTimer)
    }

    // Event handlers
    const handleVersionSelect = (versionId) => {
      selectedVersionId.value = versionId
      // Emit to child components
      window.dispatchEvent(new CustomEvent('version-selected', { detail: { versionId } }))
    }

    const handleVersionRollbackCompleted = () => {
      fetchVersions()
      fetchProjectData()
      window.dispatchEvent(new CustomEvent('version-rollback-completed'))
    }

    const handleRetry = (userId) => {
      isRetrying.value = true
      window.dispatchEvent(new CustomEvent('retry-analysis', { detail: { userId } }))
    }

    const goBack = () => {
      router.push('/dashboard')
    }

    const handleShowSharing = () => {
      showSharingModal.value = true
    }

    // Child component update handlers
    const handleProjectUpdate = (updatedProject) => {
      if (updatedProject) {
        project.value = updatedProject
      }
    }

    const handleVersionsUpdate = (updatedVersions) => {
      if (updatedVersions) {
        versions.value = Array.isArray(updatedVersions) ? updatedVersions : []
      }
    }

    const handleSelectedVersionUpdate = (versionId) => {
      if (versionId) {
        selectedVersionId.value = versionId
      }
    }

    const handleActiveUsersUpdate = () => {
      // activeUsers is managed by useActiveMembers hook
      // This can be used if views need to update active users
    }

    const handleRetryingUpdate = (retrying) => {
      isRetrying.value = retrying
    }

    // Watch route changes
    watch(
      () => route.params.id,
      (newId, oldId) => {
        if (newId !== oldId) {
          fetchProjectData()
          fetchVersions()
          if (newId) localStorage.setItem('forge.lastProject', String(newId)) // trang Trợ giúp, bot: "mở trong dự án gần nhất"
        }
      },
      { immediate: true }
    )

    // Provide data cho child components (phải gọi trước return)
    provide('projectLayout', {
      project,
      versions,
      selectedVersionId,
      activeUsers,
      handleVersionSelect,
      handleVersionRollbackCompleted,
      handleRetry,
      handleShowSharing,
      updateProject: handleProjectUpdate,
      updateVersions: handleVersionsUpdate,
      updateSelectedVersion: handleSelectedVersionUpdate,
      updateRetrying: handleRetryingUpdate,
    })

    // Watch llmProcesses to auto-save to storage
    watch(
      () => llmProcesses.value,
      () => {
        saveProcessesToStorage()
      },
      { deep: true }
    )

    // Watch projectId to restore processes when project changes
    watch(
      () => projectId.value,
      (newProjectId, oldProjectId) => {
        if (newProjectId && newProjectId !== oldProjectId) {
          // Clear old processes
          llmProcesses.value = {}
          // Restore processes for new project
          restoreProcessesFromStorage()
        }
      }
    )

    // ✅ Watch progressItemRefs để setup observer khi refs thay đổi
    watch(
      () => progressItemRefs.value,
      () => {
        // Delay để đảm bảo DOM đã render
        nextTick(() => {
          setupVisibilityObserver()
        })
      },
      { deep: true }
    )

    // Lifecycle
    onMounted(() => {
      fetchProjectData()
      fetchVersions()

      // Restore processes from storage
      restoreProcessesFromStorage()

      // Initialize LLM progress listeners
      initLLMProgressListeners()

      // Setup visibility observer
      nextTick(() => {
        setupVisibilityObserver()
      })

      // Setup scroll/resize listeners để cập nhật vị trí indicators
      window.addEventListener('scroll', handleScroll, { passive: true })
      window.addEventListener('resize', handleScroll, { passive: true })
    })

    onUnmounted(() => {
      if (project.value?._id) {
        cleanupSocketConnection()
      }

      // Cleanup LLM progress listeners
      cleanupLLMProgressListeners()

      // Cleanup intersection observers
      if (intersectionObserver) {
        intersectionObserver.disconnect()
        intersectionObserver = null
      }
      if (sectionObserver) {
        sectionObserver.disconnect()
        sectionObserver = null
      }

      // Cleanup scroll/resize listeners
      window.removeEventListener('scroll', handleScroll)
      window.removeEventListener('resize', handleScroll)
    })

    return {
      othersChanged,
      othersChangedText,
      reloadOthersChange,
      headerEl,
      tabsEl,
      altKey,
      viewEl,
      project,
      versions,
      selectedVersionId,
      refreshKey,
      isRetrying,
      activeUsers,
      showSharingModal,
      projectId,
      currentTab,
      navigateToTab,
      isActiveTab,
      handleVersionSelect,
      handleVersionRollbackCompleted,
      handleRetry,
      goBack,
      handleShowSharing,
      handleProjectUpdate,
      handleVersionsUpdate,
      handleSelectedVersionUpdate,
      handleActiveUsersUpdate,
      handleRetryingUpdate,
      groupedProcessesByUser,
      getProcessIcon,
      getProcessName,
      getFullAvatarUrl,
      getUserInitials,
      handleAvatarError,
      removeProcess,
      getAgentStateTitle,
      getAgentStateIcon,
      getAgentStateIconClass,
      toggleCommittedTestcases, // ✅ Export toggle function
      showCommittedTestcases, // ✅ Export state
      getSortedCommittedTestcases, // ✅ Export sort function (cho testcase)
      getSortedCommittedUsecases, // ✅ Export sort function (cho usecase)
      setProgressItemRef, // ✅ Export ref setter
      progressSectionRef, // ✅ Export progress section ref
      floatingIndicators, // ✅ Export computed
      scrollToTop, // ✅ Export scroll function
    }
  },
}
</script>

<style scoped>
.project-layout {
  min-height: 100vh;
  background: var(--bg);
  position: relative;
}

/* Floating Loading Indicator - Tooltip style với mũi tên ở trên */
.floating-loading-indicator {
  position: fixed;
  top: 8px;
  z-index: 1000;
  cursor: pointer;
  transition: left 0.1s ease-out;
  display: flex;
  flex-direction: column;
  align-items: center;
  animation: slideDown 0.3s ease-out;
  transform: translateX(-50%); /* Center theo position */
}

/* Nhấp nháy chậm cho indicator đang loading */
.floating-loading-indicator.status-loading .indicator-content {
  animation: pulse 2s ease-in-out infinite;
}

/* Mũi tên chỉ lên trên */
.indicator-arrow {
  width: 0;
  height: 0;
  border-left: 6px solid transparent;
  border-right: 6px solid transparent;
  border-bottom: 6px solid var(--ink);
  margin-bottom: -1px;
  transition: border-bottom-color 0.2s ease;
}

.floating-loading-indicator.status-success .indicator-arrow {
  border-bottom-color: var(--success);
}

.floating-loading-indicator.status-failed .indicator-arrow {
  border-bottom-color: var(--danger);
}

/* Content container */
.indicator-content {
  background: var(--ink);
  color: var(--ink-text);
  padding: 6px 12px;
  border-radius: var(--radius-sm);
  display: flex;
  align-items: center;
  gap: 8px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
  transition: box-shadow 0.2s ease;
  white-space: nowrap;
}

.floating-loading-indicator.status-success .indicator-content {
  background: var(--success);
}

.floating-loading-indicator.status-failed .indicator-content {
  background: var(--danger);
}

.floating-loading-indicator:hover .indicator-content {
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
}

.floating-loading-indicator:hover {
  transform: translateX(-50%) translateY(-2px);
}

/* Icon */
.indicator-icon {
  font-size: 16px;
  line-height: 1;
  flex-shrink: 0;
}

.indicator-icon.success-icon {
  color: white;
}

.indicator-icon.failed-icon {
  color: white;
}

/* Type text */
.indicator-type {
  font-size: 11px;
  font-weight: 600;
  line-height: 1.2;
}

@keyframes slideDown {
  from {
    opacity: 0;
    transform: translateX(-50%) translateY(-10px);
  }
  to {
    opacity: 1;
    transform: translateX(-50%) translateY(0);
  }
}

@keyframes pulse {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.4;
  }
}

@keyframes spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

/* LLM Process Progress Section */
.llm-progress-section {
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  padding: 12px 24px;
  display: flex;
  flex-direction: column;
  gap: 16px;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.05);
}

/* User Process Group - Each user gets a row */
.user-process-group {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  animation: fadeInUp 0.3s ease-out;
}

/* User Avatar Container */
.user-avatar-container {
  flex-shrink: 0;
  padding-top: 8px;
}

.user-avatar {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  overflow: hidden;
  border: 2px solid var(--border);
  position: relative;
}

.user-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.avatar-placeholder {
  width: 100%;
  height: 100%;
  background: var(--ink);
  color: var(--ink-text);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 14px;
  font-weight: 600;
}

/* User Processes Row - All processes for this user on one row */
.user-processes-row {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  flex: 1;
}

.llm-progress-item {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  background: var(--bg);
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  min-width: 200px;
  flex: 1;
  transition: all 0.3s ease;
  position: relative;
  overflow: hidden;
}

/* Hiệu ứng shimmer lướt qua toàn bộ thẻ khi đang loading */
.llm-progress-item:not(.status-success):not(.status-failed)::before {
  content: '';
  position: absolute;
  top: 0;
  left: -100%;
  width: 100%;
  height: 100%;
  background: linear-gradient(90deg, transparent, rgba(10, 10, 10, 0.1), transparent);
  animation: shimmerSweep 2.5s infinite;
  pointer-events: none;
  z-index: 1;
}

.llm-progress-item.status-success {
  background: var(--bg);
  border-color: var(--success);
}

.llm-progress-item.status-failed {
  background: var(--sunken);
  border-color: var(--danger);
}

@keyframes fadeInUp {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.progress-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
  position: relative;
}

.progress-header-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.progress-title {
  display: flex;
  align-items: center;
  gap: 8px;
}

.process-icon {
  font-size: 18px;
  color: var(--ink);
}

.process-name {
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--ink);
}

.progress-percentage {
  font-size: 0.875rem;
  font-weight: 700;
  color: var(--ink);
}

.progress-stages {
  margin-bottom: 8px;
}

.progress-stage {
  display: flex;
  align-items: center;
  gap: 8px;
}

.stage-content {
  display: flex;
  align-items: center;
  gap: 6px;
}

.stage-icon {
  font-size: 16px;
  color: var(--ink);
  transition: all 0.3s ease;
}

.stage-icon.success {
  color: var(--success);
}

.stage-icon.success-icon {
  color: var(--success);
  font-size: 18px;
}

.stage-icon.failed-icon {
  color: var(--danger);
  font-size: 18px;
}

.stage-icon.spinning {
  color: var(--ink);
  animation: spin 1.5s linear infinite;
}

.stage-icon.pulsing {
  color: var(--ink);
  animation: pulseBlink 1.2s ease-in-out infinite;
}

.stage-icon.pulse {
  animation: pulse 2s ease-in-out infinite;
}

@keyframes spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

@keyframes pulse {
  0%,
  100% {
    opacity: 1;
    transform: scale(1);
  }
  50% {
    opacity: 0.7;
    transform: scale(1.1);
  }
}

@keyframes pulseBlink {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.3;
  }
}

@keyframes shimmerSweep {
  0% {
    left: -100%;
  }
  100% {
    left: 100%;
  }
}

.stage-text {
  font-size: 0.75rem;
  color: var(--muted);
  font-weight: 500;
}

.stage-text-container {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
}

.stage-text.stage-title {
  font-weight: 600;
  color: var(--ink);
}

.stage-text.stage-message {
  font-size: 0.7rem;
  color: var(--muted);
  opacity: 0.9;
}

/* Usecase Count Display - Thu gọn, bỏ animation */
.usecase-count-display {
  display: flex;
  align-items: baseline;
  gap: 4px;
  margin-top: 4px;
  padding: 4px 8px;
  background: rgba(10, 10, 10, 0.05);
  border-radius: var(--radius-sm);
  border: 1px solid rgba(10, 10, 10, 0.1);
}

/* Usecase Count Display ở header (góc trên bên phải) */
.usecase-count-display-header {
  display: flex;
  align-items: baseline;
  gap: 2px;
  padding: 2px 6px;
  background: rgba(10, 10, 10, 0.08);
  border-radius: var(--radius-sm);
  border: 1px solid rgba(10, 10, 10, 0.15);
  font-size: 0.75rem;
}

.usecase-count-number {
  font-size: 0.875rem;
  font-weight: 700;
  color: var(--ink);
  min-width: 24px;
  text-align: right;
}

.usecase-count-display-header .usecase-count-number {
  font-size: 0.75rem;
  min-width: 20px;
}

.usecase-count-separator {
  font-size: 0.875rem;
  font-weight: 500;
  color: var(--muted);
  margin: 0 2px;
}

.usecase-count-display-header .usecase-count-separator {
  font-size: 0.75rem;
  margin: 0 1px;
}

.usecase-count-total {
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--muted);
  min-width: 24px;
  text-align: left;
}

.usecase-count-display-header .usecase-count-total {
  font-size: 0.75rem;
  min-width: 20px;
}

.usecase-count-label {
  font-size: 0.7rem;
  color: var(--muted);
  font-weight: 500;
  margin-left: 2px;
}

.success-stage .stage-text {
  color: var(--success);
  font-weight: 600;
}

.failed-stage .stage-text {
  color: var(--danger);
  font-weight: 500;
}

.close-process-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: none;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
  border-radius: 999px;
  transition: all 0.2s ease;
  padding: 0;
}

.close-process-btn:hover {
  background: rgba(0, 0, 0, 0.05);
  color: var(--ink);
}

.close-process-btn .material-symbols-outlined {
  font-size: 18px;
}

.progress-bar {
  width: 100%;
  height: 8px;
  background: var(--sunken);
  border-radius: var(--radius-sm);
  overflow: hidden;
  position: relative;
  box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.1);
}

.progress-fill {
  height: 100%;
  background: var(--ink);
  border-radius: var(--radius-sm);
  transition: width 0.5s ease-in-out;
  position: relative;
  overflow: hidden;
  box-shadow: 0 2px 4px rgba(10, 10, 10, 0.3);
}

/* Shimmer effect for progress bar */
.progress-fill::after {
  content: '';
  position: absolute;
  top: 0;
  left: -100%;
  width: 100%;
  height: 100%;
  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.4), transparent);
  animation: shimmer 2s infinite;
}

@keyframes shimmer {
  0% {
    left: -100%;
  }
  100% {
    left: 100%;
  }
}

.navigation-tabs {
  display: flex;
  gap: 4px;
  padding: 10px var(--gutter);
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  overflow-x: auto;
  position: sticky;
  top: var(--ph-h, 0px);
  z-index: 29;
}
/* header phải nằm trên thanh tab (polish.css: tab z 55) để dropdown phiên bản/mô tả/thành viên không bị tab đè */
.pl-sticky-head { position: sticky; top: 0; z-index: 60; }

/* Một lề thống nhất cho mọi tab: các view tự đặt padding/max-width khác nhau (0–60px) nên trang nhìn lệch. */
.pl-others-changed {
  position: sticky;
  top: calc(var(--pl-top, 0px) + 8px);
  z-index: 40;
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0 0 12px;
  padding: 8px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-field);
  background: var(--warning-soft);
  color: var(--text);
  font-size: 13px;
}
.pl-others-changed > span:nth-child(2) { flex: 1; }
.pl-oc-btn { padding: 4px 12px; border-radius: var(--radius-field); border: 1px solid var(--border); background: var(--surface); color: var(--text); cursor: pointer; font-weight: 600; }
.pl-oc-close { border: 0; background: none; color: var(--muted); cursor: pointer; display: inline-flex; }

.router-view-container {
  flex: 1;
  min-height: 0;
  width: 100%;
  max-width: 1760px;
  margin: 0 auto;
  padding: 24px var(--gutter) 48px;
}
.router-view-container :deep(.project-detail-view),
.router-view-container :deep(.testcase-management-view),
.router-view-container :deep(.testcase-content),
.router-view-container :deep(.database-management-view),
.router-view-container :deep(.database-content),
.router-view-container :deep(.uml-management-view),
.router-view-container :deep(.uml-content),
.router-view-container :deep(.log-management-view),
.router-view-container :deep(.log-content),
.router-view-container :deep(.tasks) {
  padding: 0 !important;
  max-width: none !important;
  margin: 0 !important;
  min-height: 0 !important;
  background: transparent !important;
}

.tab-button {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 20px;
  background: transparent;
  border: none;
  border-radius: 999px;
  color: var(--muted);
  font-weight: 500;
  cursor: pointer;
  transition: all 0.3s ease;
  white-space: nowrap;
}

.tab-button:hover {
  background: var(--sunken);
  color: var(--ink);
}

.tab-button.active {
  background: var(--ink);
  color: var(--ink-text);
}

.tab-button .material-symbols-outlined {
  font-size: 20px;
}

/* ✅ Committed Testcases List */
.committed-testcases-list {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--border);
}

.committed-testcases-header {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 8px;
  cursor: pointer;
  user-select: none;
  padding: 4px 8px;
  border-radius: var(--radius-sm);
  transition: background-color 0.2s ease;
}

.committed-testcases-header:hover {
  background: rgba(10, 10, 10, 0.05);
}

.committed-testcases-header .toggle-icon {
  margin-left: auto;
  font-size: 18px;
  color: var(--muted);
  transition: transform 0.2s ease;
}

.committed-testcases-header .toggle-icon.expanded {
  transform: rotate(0deg);
}

.committed-testcases-title {
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--muted);
}

.committed-testcases-items {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 200px;
  overflow-y: auto;
  padding-right: 4px;
}

.committed-testcase-item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  border-radius: var(--radius-sm);
  transition: all 0.2s ease;
}

.testcase-status-icon {
  display: flex;
  align-items: center;
  flex-shrink: 0;
}

.testcase-title {
  font-size: 0.7rem;
  font-weight: 500;
  flex: 1;
  transition: all 0.2s ease;
}

/* Trạng thái: Chưa gen (đen) */
.committed-testcase-item.status-pending .testcase-title {
  color: var(--text);
}

/* Trạng thái: Đang gen (hiệu ứng loading đơn giản) */
.committed-testcase-item.status-generating .testcase-title {
  color: var(--text);
  font-weight: 500;
}

.committed-testcase-item.status-generating .testcase-status-icon .spinning {
  animation: spin 1.5s linear infinite;
}

/* Trạng thái: Xong (gạch ngang) */
.committed-testcase-item.status-completed .testcase-title {
  color: var(--success);
  text-decoration: line-through;
  opacity: 0.8;
}

/* Trạng thái: Lỗi (đỏ) */
.committed-testcase-item.status-error .testcase-title {
  color: var(--danger);
  font-weight: 600;
}

.committed-testcase-item:hover {
  background: rgba(10, 10, 10, 0.05);
}

/* Scrollbar cho committed testcases list */
.committed-testcases-items::-webkit-scrollbar {
  width: 4px;
}

.committed-testcases-items::-webkit-scrollbar-track {
  background: var(--sunken);
  border-radius: var(--radius-sm);
}

.committed-testcases-items::-webkit-scrollbar-thumb {
  background: var(--border);
  border-radius: var(--radius-sm);
}

.committed-testcases-items::-webkit-scrollbar-thumb:hover {
  background: var(--muted);
}

@media (max-width: 768px) {
  .llm-progress-section {
    padding: 12px 16px;
  }

  .navigation-tabs {
    padding: 12px 16px;
    gap: 4px;
  }

  .tab-button {
    padding: 8px 12px;
    font-size: 0.875rem;
  }

  .tab-button .material-symbols-outlined {
    font-size: 18px;
  }

  .committed-testcases-items {
    max-height: 150px;
  }
}
</style>

