<template>
  <div class="handle-conflict-view">
    <!-- Conflict Resolution Section -->
    <!-- Header removed - button moved to UseCaseMainContent -->

    <!-- Statistics Cards -->
    <div class="stats-grid" v-if="hasConflicts">
      <div class="stat-card total">
        <div class="stat-icon">
          <span class="material-symbols-outlined">warning</span>
        </div>
        <div class="stat-info">
          <h3>{{ pendingConflicts.length }}</h3>
          <p>Tổng số xung đột</p>
        </div>
      </div>
      <div class="stat-card resolved">
        <div class="stat-icon">
          <span class="material-symbols-outlined">check_circle</span>
        </div>
        <div class="stat-info">
          <h3>{{ resolvedConflictsCount }}</h3>
          <p>Đã xử lý</p>
        </div>
      </div>
      <div class="stat-card pending">
        <div class="stat-icon">
          <span class="material-symbols-outlined">schedule</span>
        </div>
        <div class="stat-info">
          <h3>{{ pendingConflicts.length - resolvedConflictsCount }}</h3>
          <p>Đang chờ</p>
        </div>
      </div>
      <div class="stat-card progress">
        <div class="stat-icon">
          <span class="material-symbols-outlined">trending_up</span>
        </div>
        <div class="stat-info">
          <h3>{{ Math.round((resolvedConflictsCount / pendingConflicts.length) * 100) || 0 }}%</h3>
          <p>Hoàn thành</p>
        </div>
      </div>
    </div>

    <div v-if="hasConflicts" class="conflicts-section">
      <div class="section-header">
        <div class="header-content">
          <h3>Phát hiện use case trùng lặp</h3>
          <p>
            Phát hiện {{ pendingConflicts.length }} nhóm use case trùng lặp. Hãy chọn một phiên bản giữ lại ở mỗi nhóm, hoặc bỏ qua xung đột muốn xử lý sau.
          </p>
        </div>
        <button
          class="section-collapse-toggle"
          @click="toggleConflictsSection"
          :title="isConflictsSectionCollapsed ? 'Mở rộng mục xung đột' : 'Thu gọn mục xung đột'"
        >
          <span class="material-symbols-outlined">
            {{ isConflictsSectionCollapsed ? 'expand_more' : 'expand_less' }}
          </span>
        </button>
      </div>

      <transition name="slide-fade">
        <div v-show="!isConflictsSectionCollapsed" class="conflicts-list">
          <div
            v-for="(conflict, index) in pendingConflicts"
            :key="conflict.conflict_id"
            class="conflict-item"
          >
          <div class="conflict-header">
            <div class="conflict-title">
              <button
                class="collapse-toggle"
                @click.stop="toggleConflict(conflict.conflict_id)"
                :title="isCollapsed(conflict.conflict_id) ? 'Expand' : 'Collapse'"
              >
                <span class="material-symbols-outlined">
                  {{ isCollapsed(conflict.conflict_id) ? 'expand_more' : 'expand_less' }}
                </span>
              </button>
              <div class="title-content">
                <h4>Nhóm xung đột {{ index + 1 }}</h4>
                <span class="conflict-id">Tham chiếu: {{ formatConflictId(conflict.conflict_id) }}</span>
              </div>
            </div>
            <div class="conflict-actions">
              <button
                class="btn-secondary"
                @click="$emit('skip-conflict', conflict.conflict_id)"
                :disabled="isSkippingConflict"
                title="Tạm bỏ qua xung đột này"
              >
                <span class="material-symbols-outlined">close</span>
                Bỏ qua
              </button>
            </div>
          </div>

          <div v-show="!isCollapsed(conflict.conflict_id)" class="conflict-options-grid">
            <div
              v-for="useCase in conflict.items"
              :key="getUsecaseId(useCase)"
              class="conflict-option"
              :class="{ selected: selectedResolutions[conflict.conflict_id] === getUsecaseId(useCase) }"
              @click="handleSelectResolution(conflict.conflict_id, getUsecaseId(useCase))"
            >
              <div class="option-header">
                <span class="option-badge">{{ formatUsecaseId(useCase) }}</span>
                <button
                  class="select-btn"
                  :class="{ selected: selectedResolutions[conflict.conflict_id] === getUsecaseId(useCase) }"
                  @click.stop="handleSelectResolution(conflict.conflict_id, getUsecaseId(useCase))"
                >
                  <span
                    v-if="selectedResolutions[conflict.conflict_id] === getUsecaseId(useCase)"
                    class="material-symbols-outlined"
                    >check_circle</span
                  >
                  <span v-else class="material-symbols-outlined">radio_button_unchecked</span>
                  {{
                    selectedResolutions[conflict.conflict_id] === getUsecaseId(useCase) ? 'Deselect' : 'Chọn'
                  }}
                </button>
              </div>
              <div class="use-case-preview">
                <h5>{{ getUsecaseDisplayName(useCase) }}</h5>
                <p class="use-case-description">
                  {{ getUsecaseDescription(useCase) }}
                </p>
                <div class="use-case-actions">
                  <button class="btn-outline" @click.stop="$emit('show-detail', useCase)">
                    <span class="material-symbols-outlined">visibility</span>
                    Xem chi tiết
                  </button>
                </div>
              </div>
            </div>
          </div>
          </div>
        </div>
      </transition>

      <transition name="slide-fade">
        <div v-show="!isConflictsSectionCollapsed" class="conflicts-footer">
        <div class="footer-info">
          <span class="resolved-count">
            Đã xử lý: <strong>{{ resolvedConflictsCount }}/{{ pendingConflicts.length }}</strong>
          </span>
          <span class="completion-text">
            {{ completionStatus }}
          </span>
        </div>
        <div class="footer-actions">
          <button
            class="btn-resolve"
            @click="$emit('resolve-all')"
            :disabled="!canResolveAllConflicts || isResolvingConflicts"
          >
            <span v-if="isResolvingConflicts" class="button-spinner-small"></span>
            <span v-else class="material-symbols-outlined">checklist</span>
            {{ isResolvingConflicts ? 'Đang xử lý…' : `Resolve All (${resolvedConflictsCount})` }}
          </button>
        </div>
        </div>
      </transition>
    </div>

    <!-- Empty State - Hidden when no conflicts -->
  </div>
</template>

<script>
export default {
  name: 'HandleConflict',
  props: {
    hasConflicts: {
      type: Boolean,
      default: false,
    },
    pendingConflicts: {
      type: Array,
      default: () => [],
    },
    selectedResolutions: {
      type: Object,
      default: () => ({}),
    },
    isFindingConflicts: {
      type: Boolean,
      default: false,
    },
    isResolvingConflicts: {
      type: Boolean,
      default: false,
    },
    isSkippingConflict: {
      type: Boolean,
      default: false,
    },
    canResolveAllConflicts: {
      type: Boolean,
      default: false,
    },
    resolvedConflictsCount: {
      type: Number,
      default: 0,
    },
  },
  emits: ['find-conflicts', 'select-resolution', 'resolve-all', 'show-detail', 'skip-conflict'],
  data() {
    return {
      collapsedConflicts: new Set(), // Track which conflicts are collapsed
      isConflictsSectionCollapsed: false, // Track if conflicts section is collapsed
    }
  },
  computed: {
    completionStatus() {
      const percentage = Math.round(
        (this.resolvedConflictsCount / this.pendingConflicts.length) * 100
      )
      if (percentage === 0) return 'Chưa xử lý xung đột nào'
      if (percentage === 100) return 'Đã xử lý hết xung đột!'
      return `${percentage}% complete`
    },
  },
  methods: {
    // Toggle collapse/expand for conflicts section
    toggleConflictsSection() {
      this.isConflictsSectionCollapsed = !this.isConflictsSectionCollapsed
    },
    // Toggle collapse/expand for a conflict
    toggleConflict(conflictId) {
      if (this.collapsedConflicts.has(conflictId)) {
        this.collapsedConflicts.delete(conflictId)
      } else {
        this.collapsedConflicts.add(conflictId)
      }
    },
    // Check if a conflict is collapsed
    isCollapsed(conflictId) {
      return this.collapsedConflicts.has(conflictId)
    },
    // Handle select/deselect resolution
    handleSelectResolution(conflictId, useCaseId) {
      const currentSelection = this.selectedResolutions[conflictId]
      // If clicking on already selected item, deselect it
      if (currentSelection === useCaseId) {
        this.$emit('select-resolution', conflictId, null)
      } else {
        this.$emit('select-resolution', conflictId, useCaseId)
      }
    },
    // Helper: Get usecase ID (support both _id and id for backward compatibility)
    getUsecaseId(uc) {
      if (!uc) return ''
      // Handle ObjectId from backend (conflict.items are ObjectIds)
      if (typeof uc === 'string') return uc
      if (uc._id) return String(uc._id)
      if (uc.id) return String(uc.id)
      return ''
    },
    // Helper: Format usecase ID to short readable format
    formatUsecaseId(uc) {
      if (!uc) return 'UC-???'
      const id = this.getUsecaseId(uc)
      if (id.length > 8) {
        return `UC-${id.substring(0, 8)}...`
      }
      return `UC-${id}`
    },
    // Helper: Get usecase display name
    getUsecaseDisplayName(uc) {
      if (!uc) {
        console.warn('⚠️ getUsecaseDisplayName: uc is null/undefined')
        return 'Use case không rõ'
      }
      
      // Check if uc is a populated usecase object
      const hasName = uc && (uc.name || uc.goal)
      const isString = typeof uc === 'string'
      const isObjectId = uc && typeof uc === 'object' && !hasName
      
      if (isString || isObjectId) {
        console.warn('⚠️ getUsecaseDisplayName: uc is not populated:', {
          uc,
          type: typeof uc,
          isString,
          isObjectId,
          hasName
        })
        return `Mã use case: ${this.getUsecaseId(uc)}`
      }
      
      return uc.name || uc.goal || 'Use case chưa đặt tên'
    },
    // Helper: Get usecase description
    getUsecaseDescription(uc) {
      if (!uc) {
        console.warn('⚠️ getUsecaseDescription: uc is null/undefined')
        return 'No description provided.'
      }
      
      // Check if uc is a populated usecase object
      const hasDescription = uc && (uc.description || uc.business_reason || uc.reason)
      const isString = typeof uc === 'string'
      const isObjectId = uc && typeof uc === 'object' && !hasDescription
      
      if (isString || isObjectId) {
        console.warn('⚠️ getUsecaseDescription: uc is not populated:', {
          uc,
          type: typeof uc,
          isString,
          isObjectId,
          hasDescription
        })
        return 'Đang tải chi tiết use case…'
      }
      
      return uc.description || uc.business_reason || uc.reason || 'No description provided.'
    },
    // Helper: Format conflict ID to short readable format
    formatConflictId(conflictId) {
      if (!conflictId) return 'CONF-???'
      const id = String(conflictId)
      if (id.length > 8) {
        return `CONF-${id.substring(0, 8)}...`
      }
      return `CONF-${id}`
    },
  },
}
</script>

<style scoped>
.handle-conflict-view {
  padding: 0;
  margin-bottom: 32px;
  animation: fadeIn 0.5s ease;
}

@keyframes fadeIn {
  from {
    opacity: 0;
    transform: translateY(-10px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

/* Content Header */
.content-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 30px;
  margin-top: 20px;
  padding: 0;
}

.header-info h2 {
  font-size: 2rem;
  font-weight: 700;
  color: var(--ink);
  margin: 0 0 8px 0;
}

.header-info p {
  color: var(--muted);
  margin: 0;
  font-size: 1rem;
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
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  box-shadow: 0 4px 12px rgba(10, 10, 10, 0.25);
}

.btn-primary:hover:not(:disabled) {
  background: var(--ink);
  transform: translateY(-2px);
  box-shadow: var(--shadow);
}

.btn-primary:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

/* Stats Grid */
.stats-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 20px;
  margin-bottom: 30px;
}

.stat-card {
  background: var(--surface);
  padding: 24px;
  border-radius: var(--radius);
  display: flex;
  align-items: center;
  gap: 16px;
  box-shadow: 0 2px 8px rgba(10, 10, 10, 0.1);
  border: 2px solid transparent;
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  position: relative;
  overflow: hidden;
}

.stat-card::before {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 4px;
  background: linear-gradient(90deg, transparent, rgba(10, 10, 10, 0.3), transparent);
  transform: translateX(-100%);
  transition: transform 0.5s ease;
}

.stat-card:hover::before {
  transform: translateX(100%);
}

.stat-card:hover {
  transform: translateY(-4px);
  box-shadow: var(--shadow);
  border-color: rgba(10, 10, 10, 0.2);
}

.stat-card.total {
  border-left: 4px solid var(--warning);
  background: var(--surface);
}

.stat-card.resolved {
  border-left: 4px solid var(--success);
  background: var(--surface);
}

.stat-card.pending {
  border-left: 4px solid var(--muted);
  background: var(--surface);
}

.stat-card.progress {
  border-left: 4px solid var(--ink);
  background: var(--surface);
}

.stat-icon {
  width: 56px;
  height: 56px;
  border-radius: var(--radius);
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.12);
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  position: relative;
  overflow: hidden;
  flex-shrink: 0;
}

.stat-icon::before {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(135deg, rgba(255, 255, 255, 0.3) 0%, transparent 100%);
  opacity: 0;
  transition: opacity 0.3s ease;
}

.stat-card:hover .stat-icon {
  transform: scale(1.1) rotate(5deg);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.2);
}

.stat-card:hover .stat-icon::before {
  opacity: 1;
}

.stat-card.total .stat-icon {
  background: var(--warning);
  color: white;
}

.stat-card.resolved .stat-icon {
  background: var(--success);
  color: white;
}

.stat-card.pending .stat-icon {
  background: var(--muted);
  color: var(--ink-text);
}

.stat-card.progress .stat-icon {
  background: var(--ink);
  color: var(--ink-text);
}

.stat-info h3 {
  font-size: 1.75rem;
  font-weight: 700;
  margin-bottom: 4px;
  background: var(--ink);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
  line-height: 1;
}

.stat-info p {
  color: var(--muted);
  font-size: 0.875rem;
  margin: 0;
  font-weight: 500;
}

/* Conflicts Section */
.conflicts-section {
  background: var(--surface);
  border-radius: var(--radius);
  padding: 30px;
  box-shadow: var(--shadow);
  transition: box-shadow 0.3s ease;
}

.conflicts-section:hover {
  box-shadow: var(--shadow);
}

.section-header {
  margin-bottom: 30px;
  text-align: left;
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
}

.header-content {
  flex: 1;
}

.section-header h3 {
  font-size: 1.5rem;
  font-weight: 700;
  background: var(--ink);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
  margin: 0 0 8px 0;
  letter-spacing: -0.01em;
}

.section-header p {
  color: var(--muted);
  margin: 0;
  font-size: 0.875rem;
  line-height: 1.5;
}

.section-collapse-toggle {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  min-width: 40px;
  min-height: 40px;
  border: 2px solid var(--border);
  background: var(--surface);
  color: var(--muted);
  cursor: pointer;
  border-radius: var(--radius-field);
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  padding: 0;
  flex-shrink: 0;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.05);
}

.section-collapse-toggle:hover {
  background: var(--bg);
  border-color: var(--ink);
  color: var(--ink);
  transform: scale(1.05);
  box-shadow: 0 4px 12px rgba(10, 10, 10, 0.15);
}

.section-collapse-toggle:active {
  transform: scale(0.95);
}

.section-collapse-toggle .material-symbols-outlined {
  font-size: 24px;
  transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  user-select: none;
}

.conflicts-list {
  margin: 0;
}

.conflict-item {
  border: 2px solid var(--border);
  border-radius: var(--radius);
  padding: 24px;
  margin-bottom: 20px;
  background: var(--surface);
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  box-shadow: 0 2px 8px rgba(10, 10, 10, 0.1);
  position: relative;
  overflow: hidden;
}

.conflict-item::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 0;
  background: rgba(245, 158, 11, 0.1);
  transition: width 0.3s ease;
}

.conflict-item:hover::before {
  width: 4px;
}

.conflict-item:hover {
  border-color: var(--warning);
  box-shadow: 0 4px 16px rgba(245, 158, 11, 0.2);
  transform: translateX(2px);
}

.conflict-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--border);
}

.conflict-title {
  display: flex;
  align-items: center;
  gap: 12px;
  flex: 1;
}

.collapse-toggle {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  min-width: 36px;
  min-height: 36px;
  border: none;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
  border-radius: var(--radius-sm);
  transition: all 0.2s ease;
  padding: 0;
  flex-shrink: 0;
}

.collapse-toggle:hover {
  background: var(--sunken);
  color: var(--text);
}

.collapse-toggle:active {
  transform: scale(0.95);
}

.collapse-toggle .material-symbols-outlined {
  font-size: 24px;
  transition: transform 0.2s ease;
  user-select: none;
}

.title-content {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.conflict-title h4 {
  margin: 0;
  color: var(--text);
  font-size: 1.125rem;
  font-weight: 600;
}

.conflict-id {
  font-size: 0.75rem;
  color: var(--muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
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
  font-size: 0.875rem;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.3s ease;
}

.btn-secondary:hover:not(:disabled) {
  background: var(--sunken);
  border-color: var(--border-strong);
}

.btn-secondary:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.conflict-options-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: 20px;
}

.conflict-option {
  background: var(--surface);
  border-radius: var(--radius-field);
  padding: 20px;
  border: 2px solid var(--border);
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  cursor: pointer;
  position: relative;
  overflow: hidden;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
}

.conflict-option::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 0;
  background: rgba(10, 10, 10, 0.06);
  transition: width 0.3s ease;
}

.conflict-option:hover::before {
  width: 4px;
}

.conflict-option:hover {
  border-color: var(--ink);
  box-shadow: var(--shadow);
  transform: translateX(4px) translateY(-2px);
}

.conflict-option.selected {
  border-color: var(--ink);
  background: var(--sunken);
  transform: translateX(4px) translateY(-2px);
  box-shadow: var(--shadow);
}

.conflict-option.selected::before {
  width: 4px;
}

.option-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
}

.option-badge {
  padding: 4px 8px;
  border-radius: var(--radius-sm);
  font-size: 0.75rem;
  font-weight: 600;
  background: var(--sunken);
  color: var(--text);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.select-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border: 1px solid var(--border-strong);
  border-radius: 999px;
  background: var(--surface);
  color: var(--text);
  font-size: 0.75rem;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.3s ease;
}

.select-btn:hover {
  background: var(--bg);
}

.select-btn.selected {
  background: var(--ink);
  color: var(--ink-text);
  border-color: var(--ink);
}

.use-case-preview h5 {
  margin: 0 0 12px 0;
  color: var(--text);
  font-size: 1rem;
  font-weight: 600;
  line-height: 1.4;
}

.use-case-description {
  margin: 0 0 16px 0;
  color: var(--muted);
  font-size: 0.875rem;
  line-height: 1.5;
}

.use-case-actions {
  display: flex;
  gap: 8px;
}

.btn-outline {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  background: transparent;
  color: var(--ink);
  border: 1px solid var(--ink);
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.3s ease;
}

.btn-outline:hover {
  background: var(--ink);
  color: var(--ink-text);
}

/* Conflicts Footer */
.conflicts-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 30px;
  padding-top: 20px;
  border-top: 1px solid var(--border);
}

.footer-info {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.resolved-count {
  color: var(--text);
  font-size: 0.875rem;
}

.completion-text {
  color: var(--muted);
  font-size: 0.75rem;
}

.btn-resolve {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 24px;
  background: var(--success);
  color: white;
  border: none;
  border-radius: 999px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  box-shadow: 0 4px 12px rgba(16, 185, 129, 0.25);
}

.btn-resolve:hover:not(:disabled) {
  background: var(--success);
  transform: translateY(-2px);
  box-shadow: 0 6px 20px rgba(16, 185, 129, 0.35);
}

.btn-resolve:disabled {
  background: var(--muted);
  cursor: not-allowed;
  transform: none;
  box-shadow: none;
}

/* Empty State */
.empty-state {
  text-align: center;
  padding: 60px 20px;
  background: var(--surface);
  border-radius: var(--radius-field);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
}

.empty-icon {
  width: 80px;
  height: 80px;
  margin: 0 auto 20px;
  background: var(--success-soft);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
}

.empty-icon .material-symbols-outlined {
  font-size: 40px;
  color: var(--success);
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

/* Spinner */
.button-spinner-small {
  width: 16px;
  height: 16px;
  border: 2px solid transparent;
  border-top: 2px solid currentColor;
  border-radius: 50%;
  animation: spin 1s linear infinite;
}

@keyframes spin {
  0% {
    transform: rotate(0deg);
  }
  100% {
    transform: rotate(360deg);
  }
}

/* Slide-fade transition for conflicts section */
.slide-fade-enter-active {
  transition: all 0.4s cubic-bezier(0.4, 0, 0.2, 1);
}

.slide-fade-leave-active {
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

.slide-fade-enter-from {
  opacity: 0;
  transform: translateY(-20px);
  max-height: 0;
}

.slide-fade-enter-to {
  opacity: 1;
  transform: translateY(0);
  max-height: 5000px;
}

.slide-fade-leave-from {
  opacity: 1;
  transform: translateY(0);
  max-height: 5000px;
}

.slide-fade-leave-to {
  opacity: 0;
  transform: translateY(-20px);
  max-height: 0;
}

/* Responsive Design */
@media (max-width: 768px) {
  .content-header {
    flex-direction: column;
    gap: 16px;
    align-items: flex-start;
  }

  .stats-grid {
    grid-template-columns: repeat(2, 1fr);
  }

  .conflict-options-grid {
    grid-template-columns: 1fr;
  }

  .conflict-header {
    flex-direction: column;
    align-items: flex-start;
    gap: 12px;
  }

  .conflicts-footer {
    flex-direction: column;
    gap: 16px;
    align-items: stretch;
  }

  .footer-info {
    text-align: center;
  }
}

@media (max-width: 480px) {
  .stats-grid {
    grid-template-columns: 1fr;
  }

  .conflicts-section {
    padding: 20px;
  }

  .conflict-item {
    padding: 16px;
  }
}
</style>