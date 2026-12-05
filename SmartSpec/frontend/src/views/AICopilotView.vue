<template>
  <div class="ai-copilot-container">
    <!-- 3-Lane Layout -->
    <div class="ai-copilot-layout">
      <!-- Lane 1: Project Data Tree -->
      <div class="lane-left" :class="{ 'collapsed': leftCollapsed }">
        <div class="lane-header">
          <h3>
            <span class="material-symbols-outlined">folder</span>
            Dữ liệu dự án
          </h3>
          <button @click="leftCollapsed = !leftCollapsed" class="collapse-btn">
            <span class="material-symbols-outlined">{{ leftCollapsed ? 'chevron_right' : 'chevron_left' }}</span>
          </button>
        </div>
        <ProjectDataTree
          v-if="!leftCollapsed"
          :project-id="projectId"
          :version-id="versionId"
          @item-selected="handleItemSelected"
          @item-dragged="handleItemDragged"
          @project-changed="handleProjectChanged"
        />
      </div>

      <!-- Resizer -->
      <div class="resizer" @mousedown="startResize('left')"></div>

      <!-- Lane 2: Visualization -->
      <div class="lane-center" :class="{ 'collapsed': centerCollapsed }">
        <div class="lane-header">
          <h3>
            <span class="material-symbols-outlined">dashboard</span>
            Trực quan hoá
          </h3>
          <div class="header-actions">
            <button @click="centerCollapsed = !centerCollapsed" class="collapse-btn">
              <span class="material-symbols-outlined">{{ centerCollapsed ? 'chevron_right' : 'chevron_left' }}</span>
            </button>
          </div>
        </div>
        <VisualizationView
          v-if="!centerCollapsed"
          :item="selectedItem"
          :item-type="selectedItemType"
          :project-id="projectId"
          :version-id="versionId"
          @item-updated="handleItemUpdated"
          @refresh-requested="handleRefreshRequested"
        />
      </div>

      <!-- Resizer -->
      <div class="resizer" @mousedown="startResize('right')"></div>

      <!-- Lane 3: Chat Panel -->
      <div class="lane-right">
        <ChatPanel
          :project-id="projectId"
          :version-id="versionId"
          :context-items="contextItems"
          @context-removed="removeContext"
          @action-requested="handleActionRequest"
        />
      </div>
    </div>
  </div>
</template>

<script setup>
import { appAlert } from '@/utils/dialog'
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ProjectDataTree from '@/components/ai-copilot/ProjectDataTree.vue'
import VisualizationView from '@/components/ai-copilot/VisualizationView.vue'
import ChatPanel from '@/components/ai-copilot/ChatPanel.vue'

const route = useRoute()
const router = useRouter()
const projectId = computed(() => route.params.id)
const versionId = ref(null)
const projectDataTreeRef = ref(null)

// UI State
const leftCollapsed = ref(false)
const centerCollapsed = ref(false)
const selectedItem = ref(null)
const selectedItemType = ref(null)
const contextItems = ref([])

// Editor content
const editorContent = ref('')

// Resize functionality
let isResizing = false
let resizeType = null

const startResize = (type) => {
  isResizing = true
  resizeType = type
  document.addEventListener('mousemove', handleResize)
  document.addEventListener('mouseup', stopResize)
}

const handleResize = (e) => {
  if (!isResizing) return
  
  const container = document.querySelector('.ai-copilot-layout')
  if (!container) return

  const rect = container.getBoundingClientRect()
  const x = e.clientX - rect.left
  const percentage = (x / rect.width) * 100

  if (resizeType === 'left') {
    document.documentElement.style.setProperty('--left-width', `${Math.max(20, Math.min(40, percentage))}%`)
  } else if (resizeType === 'right') {
    const leftWidth = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--left-width')) || 25
    const centerWidth = Math.max(30, Math.min(50, percentage - leftWidth))
    document.documentElement.style.setProperty('--center-width', `${centerWidth}%`)
  }
}

const stopResize = () => {
  isResizing = false
  resizeType = null
  document.removeEventListener('mousemove', handleResize)
  document.removeEventListener('mouseup', stopResize)
}

// Item selection
const handleItemSelected = (item, type) => {
  selectedItem.value = item
  selectedItemType.value = type
  editorContent.value = JSON.stringify(item, null, 2)
}

// Drag & Drop context
const handleItemDragged = (item, type) => {
  const contextId = `${type}-${item._id || item.id || item.name}`
  if (!contextItems.value.find(c => c.id === contextId)) {
    contextItems.value.push({
      id: contextId,
      type,
      item,
      label: item.name || item.title || `${type}-${item._id || item.id || item.name}`
    })
  }
}

const removeContext = (contextId) => {
  contextItems.value = contextItems.value.filter(c => c.id !== contextId)
}

// AI Action handling
// Đề xuất của AI vừa được áp dụng: phiên bản đã chốt thì thay đổi nằm ở bản nháp mới → chuyển sang bản đó, rồi tải lại cây
const handleActionRequest = async (result) => {
  if (result?.versionId && result.versionId !== versionId.value) {
    versionId.value = result.versionId
    router.replace({ query: { ...route.query, versionId: result.versionId } })
  }
  handleRefreshRequested()
}

// Handle item updated from visualization
const handleItemUpdated = async () => {
  try {
    // Item is already saved in VisualizationView
    // Just refresh the tree
    handleRefreshRequested()
  } catch (error) {
    console.error('Error updating item:', error)
    appAlert('Cập nhật mục thất bại')
  }
}

// Handle refresh request
const handleRefreshRequested = () => {
  // Reload tree data
  if (projectDataTreeRef.value && projectDataTreeRef.value.reloadData) {
    projectDataTreeRef.value.reloadData()
  }
}

// Handle project change from tree
const handleProjectChanged = (newProjectId) => {
  // Navigate to new project's AI Copilot
  // Không mang phiên bản của dự án cũ sang: dự án mới tự lấy phiên bản hiện hành.
  router.push({ name: 'AICopilot', params: { id: newProjectId } })
}

// Phiên bản đang xem: ?versionId=… nếu có, không thì phiên bản hiện hành của dự án. Tải lại khi đổi dự án (cùng component).
const loadVersion = async () => {
  try {
    if (route.query.versionId) {
      versionId.value = route.query.versionId
    } else {
      const { getProjectDetail } = await import('@/api/project')
      const response = await getProjectDetail(projectId.value)
      const projectData = response.data?.data || response.data
      versionId.value = projectData?.project?.current_version || projectData?.current_version?._id || null
    }
  } catch (error) {
    console.error('Error loading version ID:', error)
    versionId.value = null
  }
}
onMounted(loadVersion)
watch(projectId, (id, old) => { if (id && id !== old) { selectedItem.value = null; loadVersion() } })

onUnmounted(() => {
  stopResize()
})
</script>

<style scoped>
.ai-copilot-container {
  /* vừa khung nhìn dưới thanh đầu trang + tab dự án, để ô chat luôn thấy được */
  height: calc(100vh - 176px);
  min-height: 520px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  background: var(--surface);
  color: var(--muted);
}

.ai-copilot-layout {
  display: flex;
  height: 100%;
  overflow: hidden;
}

/* Lane Styles */
.lane-left,
.lane-center,
.lane-right {
  display: flex;
  flex-direction: column;
  background: var(--surface);
  border-right: 1px solid var(--border);
  overflow: hidden;
  transition: width 0.2s;
}

.lane-left {
  width: var(--left-width, 25%);
  min-width: 200px;
}

.lane-center {
  width: var(--center-width, 35%);
  min-width: 300px;
}

.lane-right {
  flex: 1;
  min-width: 400px;
}

.lane-left.collapsed,
.lane-center.collapsed {
  width: 0;
  min-width: 0;
  border: none;
}

.lane-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 16px;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
}

.lane-header h3 {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--muted);
  display: flex;
  align-items: center;
  gap: 8px;
}

.lane-header h3 .material-symbols-outlined {
  font-size: 18px;
}

.header-actions {
  display: flex;
  gap: 8px;
}

.collapse-btn {
  background: transparent;
  border: 1px solid var(--border);
  color: var(--muted);
  padding: 4px 8px;
  border-radius: 999px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}

.collapse-btn .material-symbols-outlined {
  font-size: 18px;
}

.collapse-btn:hover,
.save-btn:hover {
  background: var(--sunken);
}

.save-btn {
  background: var(--surface);
  border-color: var(--border);
}

.save-btn:hover {
  background: var(--sunken);
}

/* Resizer */
.resizer {
  width: 4px;
  background: var(--surface);
  cursor: col-resize;
  position: relative;
}

.resizer:hover {
  background: var(--sunken);
}

.resizer::after {
  content: '';
  position: absolute;
  left: -2px;
  right: -2px;
  top: 0;
  bottom: 0;
}
</style>