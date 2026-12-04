<template>
  <div class="schema-diagram">
    <!-- Enhanced Controls Panel -->
    <DiagramControls
      :showSortOptions="showSortOptions"
      :currentSort="currentSort"
      :showRelationships="showRelationships"
      :showGrid="showGrid"
      :showMiniMap="showMiniMap"
      :showRelationshipColors="showRelationshipColors"
      :relationshipOnTop="relationshipOnTop"
      :zoomLevel="zoomLevel"
      :isFullscreen="isFullscreen"
      :historyEnabled="historyEnabled"
      :canUndo="canUndo"
      :canRedo="canRedo"
      :historyIndex="historyIndex"
      :history="history"
      :autoSaveEnabled="autoSaveEnabled"
      :isSaving="isSaving"
      :searchQuery="searchQuery"
      :enableTableDimming="enableTableDimming"
      @toggle-sort="showSortOptions = !showSortOptions"
      @sort="sortTables"
      @auto-layout="autoLayout"
      @toggle-relationships="toggleRelationships"
      @toggle-grid="toggleGrid"
      @toggle-relationship-colors="toggleRelationshipColors"
      @zoom-out="zoomOut"
      @zoom-in="zoomIn"
      @reset-zoom="resetZoom"
      @toggle-fullscreen="toggleFullscreen"
      @fit-to-screen="fitToScreen"
      @export-as-image="exportAsImage"
      @toggle-mini-map="toggleMiniMap"
      @toggle-relationship-layer="toggleRelationshipLayer"
      @show-relationship-manager="showRelationshipManager"
      @undo="undo"
      @redo="redo"
      @search-change="searchQuery = $event"
      @search-enter="focusFirstMatch"
      @toggle-table-dimming="enableTableDimming = !enableTableDimming"
    />

    <!-- Main Diagram Container -->
    <DiagramContainer
      ref="diagramContainer"
      :width="diagramWidth"
      :height="diagramHeight"
      :showGrid="showGrid"
      :gridStyle="gridStyle"
      :zoomLevel="zoomLevel"
      :diagramOffset="diagramOffset"
      @wheel="handleWheel"
      @mousedown="handleContainerMouseDown"
      @mousemove="handlePan"
      @mouseup="stopPan"
      @mouseleave="stopPan"
      @contextmenu="showContextMenu"
    >
      <!-- Relationships Layer UNDER Tables -->
      <RelationshipLayer
        v-if="showRelationships && !relationshipOnTop"
        :relationships="visibleRelationships"
        :tables="localTables"
        :zoomLevel="zoomLevel"
        :diagramOffset="diagramOffset"
        :diagramWidth="diagramWidth"
        :diagramHeight="diagramHeight"
        :highlightedColumn="highlightedColumn"
        :box-of-table="tableBox"
        :column-y="columnY"
        :layout-tick="layoutTick"
        layer="under"
        @relationship-click="selectRelationship"
        @relationship-enter="highlightRelationship"
        @relationship-leave="clearRelationshipHighlight"
      />

      <!-- Tables Container -->
      <div class="tables-container" :style="diagramContainerStyle">
        <TableCard
          v-for="table in filteredTables"
          :key="table._id || table.name"
          :table="table"
          :isHighlighted="isTableHighlighted(table) || table.isHighlighted"
          :isSelected="selectedTable === table.name"
          :isDragging="dragData?.table?.name === table.name"
          :isDimmed="table.isDimmed"
          :isUnrelated="enableTableDimming && showOnlyRelatedRelationships && !table.isRelated"
          :isHovered="hoveredTable === table.name"
          :zIndex="getTableZIndex(table)"
          @mouseenter="handleTableHover(table, true)"
          @mouseleave="handleTableHover(table, false)"
          @mousedown="startDrag(table, $event)"
          @click="selectTable(table)"
          @dblclick="$emit('table-view', table)"
          @view="$emit('table-view', table)"
          @edit="$emit('table-edit', table)"
          @delete="handleDeleteTable(table)"
          @column-hover="handleColumnHover"
          @column-leave="clearColumnHighlights"
        />
      </div>

      <!-- Relationships Layer ON TOP of Tables -->
      <RelationshipLayer
        v-if="showRelationships && relationshipOnTop"
        :relationships="visibleRelationships"
        :tables="localTables"
        :zoomLevel="zoomLevel"
        :diagramOffset="diagramOffset"
        :diagramWidth="diagramWidth"
        :diagramHeight="diagramHeight"
        :highlightedColumn="highlightedColumn"
        :box-of-table="tableBox"
        :column-y="columnY"
        :layout-tick="layoutTick"
        layer="over"
        @relationship-click="selectRelationship"
        @relationship-enter="highlightRelationship"
        @relationship-leave="clearRelationshipHighlight"
      />

      <!-- Connection Line khi đang kéo -->
      <svg
        v-if="isConnecting"
        class="connection-line-layer"
        :style="{ width: diagramWidth + 'px', height: diagramHeight + 'px' }"
      >
        <path :d="connectionLinePath" class="connection-line" marker-end="url(#arrowhead-over)" />
      </svg>
    </DiagramContainer>

    <!-- Mini Map -->
    <MiniMap
      v-if="showMiniMap"
      :tables="tables"
      :viewportPosition="viewportPosition"
      :miniMapWidth="miniMapWidth"
      :miniMapHeight="miniMapHeight"
      :miniMapScale="miniMapScale"
      :selectedTable="selectedTable"
    />

    <!-- Relationship Manager Modal -->
    <RelationshipManager
      v-if="showRelationshipModal"
      :editingRelationship="editingRelationship"
      :newRelationship="newRelationship"
      :localTables="localTables"
      :fromTableColumns="fromTableColumns"
      :toTableColumns="toTableColumns"
      :manualRelationships="manualRelationships"
      :isRelationshipValid="isRelationshipValid"
      @close="closeRelationshipManager"
      @update-from-table="handleUpdateFromTable"
      @update-to-table="handleUpdateToTable"
      @update-from-column="newRelationship.from_column = $event"
      @update-to-column="newRelationship.to_column = $event"
      @update-type="newRelationship.type = $event"
      @update-layer="newRelationship.layer = $event"
      @save="saveRelationship"
      @cancel-edit="cancelEditRelationship"
      @edit="editRelationship"
      @delete="deleteRelationship"
    />

    <!-- Context Menu -->
    <ContextMenu
      v-if="contextMenu.visible"
      :x="contextMenu.x"
      :y="contextMenu.y"
      @add-new-table="addNewTable"
      @auto-layout="autoLayout"
      @clear-selection="clearSelection"
      @export-as-image="exportAsImage"
      @close="hideContextMenu"
    />

    <!-- Debug Info -->
    <div v-if="showDebug" class="debug-info">
      Bảng: {{ tables.length }} | Quan hệ: {{ allRelationships.length }} | Thu phóng:
      {{ Math.round(zoomLevel * 100) }}% | Lịch sử: {{ historyIndex + 1 }}/{{ history.length }}
    </div>
  </div>
</template>

<script>
import { appAlert, appConfirm } from '@/utils/dialog'
import { debounce } from 'lodash'
import html2canvas from 'html2canvas'
import DiagramControls from './components/DiagramControls.vue'
import DiagramContainer from './components/DiagramContainer.vue'
import TableCard from './components/TableCard.vue'
import RelationshipLayer from './components/RelationshipLayer.vue'
import MiniMap from './components/MiniMap.vue'
import RelationshipManager from './components/RelationshipManager.vue'
import ContextMenu from './components/ContextMenu.vue'

export default {
  name: 'DatabaseDiagram',
  components: {
    DiagramControls,
    DiagramContainer,
    TableCard,
    RelationshipLayer,
    MiniMap,
    RelationshipManager,
    ContextMenu,
  },
  props: {
    tables: {
      type: Array,
      default: () => [],
    },
    relationships: {
      type: Array,
      default: () => [],
    },
    databaseId: {
      type: String,
      default: null,
    },
    autoSaveEnabled: {
      type: Boolean,
      default: true,
    },
    historyEnabled: {
      type: Boolean,
      default: true,
    },
  },
  data() {
    return {
      layoutTick: 0,
      zoomLevel: 0.5,
      diagramWidth: 2000,
      diagramHeight: 2000,
      dragData: null,
      showDebug: false,
      showSortOptions: false,
      currentSort: null,
      originalTableOrder: [],
      panning: false,
      lastPanPoint: { x: 0, y: 0 },
      diagramOffset: { x: 0, y: 0 },
      showRelationshipColors: true,
      isFullscreen: false,
      showRelationships: true,
      showGrid: true,
      showMiniMap: false,
      relationshipOnTop: true,
      searchQuery: '',
      selectedTable: null,
      selectedRelationship: null,
      highlightedColumn: null,
      highlightedTable: null,
      highlightedRelationship: null,
      selectionRect: null,
      selectionStart: null,
      isConnecting: false,
      connectionStart: null,
      contextMenu: {
        visible: false,
        x: 0,
        y: 0,
      },
      localTables: [],
      miniMapWidth: 200,
      miniMapHeight: 150,
      miniMapScale: 0.05,
      isSaving: false,
      lastSaveTime: null,
      saveQueue: [],
      history: [],
      historyIndex: -1,
      maxHistorySize: 50,
      showRelationshipModal: false,
      editingRelationship: null,
      newRelationship: {
        from_table: '',
        from_column: '',
        to_table: '',
        to_column: '',
        type: 'one-to-many',
        layer: 'over',
      },
      manualRelationships: [],
      focusedTable: null,
      showOnlyRelatedRelationships: false,
      hoveredTable: null,
      enableTableDimming: true, // Toggle để bật/tắt chế độ làm mờ bảng khi hover
    }
  },
  computed: {
    tableClasses() {
      const classes = {}
      this.filteredTables.forEach((table) => {
        classes[table.name] = {
          'column-highlighted':
            this.highlightedColumn && this.highlightedColumn.table.name === table.name,
        }
      })
      return classes
    },
    tableFkCounts() {
      const counts = {}
      this.localTables.forEach((table) => {
        counts[table.name] = (table.columns || []).filter((col) => col.is_foreign_key).length
      })
      return counts
    },
    diagramContainerStyle() {
      return {
        transform: `translate(${this.diagramOffset.x}px, ${this.diagramOffset.y}px) scale(${this.zoomLevel})`,
        transformOrigin: '0 0',
      }
    },
    visibleRelationships() {
      if (!this.showOnlyRelatedRelationships || !this.focusedTable) {
        return this.allRelationships
      }

      return this.allRelationships.filter(
        (relationship) =>
          relationship.from_table === this.focusedTable.name ||
          relationship.to_table === this.focusedTable.name
      )
    },
    gridStyle() {
      const size = 20 * this.zoomLevel
      return {
        backgroundSize: `${size}px ${size}px`,
        backgroundImage: `linear-gradient(to right, var(--border) 1px, transparent 1px),
                         linear-gradient(to bottom, var(--border) 1px, transparent 1px)`,
      }
    },
    autoGeneratedRelationships() {
      const relationships = []

      this.localTables.forEach((table) => {
        const foreignKeys = (table.columns || []).filter((col) => col.is_foreign_key)

        foreignKeys.forEach((fkColumn) => {
          const targetTable = this.findTargetTableForForeignKey(fkColumn, table.name)

          if (targetTable) {
            relationships.push({
              from_table: table.name,
              to_table: targetTable.name,
              from_column: fkColumn.name,
              to_column: this.findPrimaryKeyColumn(targetTable),
              type: 'many-to-one',
              auto_generated: true,
              layer: 'under',
            })
          }
        })
      })

      return relationships
    },
    allRelationships() {
      const overRelationships = this.manualRelationships.filter((rel) => rel.layer === 'over')
      const underRelationships = [
        ...this.manualRelationships.filter((rel) => rel.layer === 'under'),
        ...this.autoGeneratedRelationships,
      ]

      const relationships = this.relationshipOnTop
        ? [...underRelationships, ...overRelationships]
        : [...overRelationships, ...underRelationships]

      return relationships.map((rel) => ({
        ...rel,
        isColored: this.showRelationshipColors,
      }))
    },
    filteredTables() {
      if (!this.searchQuery) return this.localTables

      const query = this.searchQuery.toLowerCase()
      return this.localTables.filter(
        (table) =>
          table.name.toLowerCase().includes(query) ||
          table.description?.toLowerCase().includes(query) ||
          table.columns?.some((col) => col.name.toLowerCase().includes(query))
      )
    },
    connectionLinePath() {
      if (!this.connectionStart) return ''

      const endX = this.connectionStart.endX
      const endY = this.connectionStart.endY

      return `M ${this.connectionStart.x} ${this.connectionStart.y} L ${endX} ${endY}`
    },
    viewportPosition() {
      const container = this.$refs.diagramContainer?.$el
      if (!container) return { x: 0, y: 0, width: 0, height: 0 }

      const rect = container.getBoundingClientRect()
      return {
        x: (rect.left / this.zoomLevel) * this.miniMapScale,
        y: (rect.top / this.zoomLevel) * this.miniMapScale,
        width: (rect.width / this.zoomLevel) * this.miniMapScale,
        height: (rect.height / this.zoomLevel) * this.miniMapScale,
      }
    },
    canUndo() {
      return this.historyIndex > 0
    },
    canRedo() {
      return this.historyIndex < this.history.length - 1
    },
    fromTableColumns() {
      if (!this.newRelationship.from_table) return []
      const table = this.localTables.find((t) => t.name === this.newRelationship.from_table)
      return table?.columns || []
    },
    toTableColumns() {
      if (!this.newRelationship.to_table) return []
      const table = this.localTables.find((t) => t.name === this.newRelationship.to_table)
      return table?.columns || []
    },
    isRelationshipValid() {
      return (
        this.newRelationship.from_table &&
        this.newRelationship.from_column &&
        this.newRelationship.to_table &&
        this.newRelationship.to_column &&
        this.newRelationship.from_table !== this.newRelationship.to_table
      )
    },
  },
  watch: {
    tables: {
      handler(newTables) {
        this.localTables = JSON.parse(JSON.stringify(newTables))
        // thẻ vẽ lại (thêm/xoá cột) thì đo lại vị trí dòng cột cho đường quan hệ
        this.$nextTick(() => this.layoutTick++)
        if (this.originalTableOrder.length === 0) {
          this.originalTableOrder = [...this.localTables.map((t) => t.name)]
        }
      },
      deep: true,
      immediate: true,
    },
    relationships: {
      handler(newRelationships) {
        this.manualRelationships = newRelationships.filter((rel) => !rel.auto_generated)
      },
      deep: true,
      immediate: true,
    },
  },
  methods: {
    handleClickOutside(event) {
      if (this.showSortOptions && !this.$el.contains(event.target)) {
        this.showSortOptions = false
      }

      if (this.selectedTable || this.selectedRelationship) {
        const isClickOnTable = event.target.closest('.table-card')
        const isClickOnRelationship = event.target.closest('.relationship-path')
        const isClickOnControls = event.target.closest('.diagram-controls')
        const isClickOnModal = event.target.closest('.modal-content')
        const isClickOnContextMenu = event.target.closest('.context-menu')

        if (
          !isClickOnTable &&
          !isClickOnRelationship &&
          !isClickOnControls &&
          !isClickOnModal &&
          !isClickOnContextMenu
        ) {
          this.clearSelection()
        }
      }
    },
    toggleFullscreen() {
      if (!this.isFullscreen) {
        this.enterFullscreen()
      } else {
        this.exitFullscreen()
      }
    },
    enterFullscreen() {
      const element = this.$refs.diagramContainer?.$el || this.$el

      if (element.requestFullscreen) {
        element.requestFullscreen()
      } else if (element.webkitRequestFullscreen) {
        element.webkitRequestFullscreen()
      } else if (element.msRequestFullscreen) {
        element.msRequestFullscreen()
      }
    },
    exitFullscreen() {
      if (document.exitFullscreen) {
        document.exitFullscreen()
      } else if (document.webkitExitFullscreen) {
        document.webkitExitFullscreen()
      } else if (document.msExitFullscreen) {
        document.msExitFullscreen()
      }
    },
    handleFullscreenChange() {
      this.isFullscreen = !!(
        document.fullscreenElement ||
        document.webkitFullscreenElement ||
        document.msFullscreenElement
      )

      if (this.isFullscreen) {
        this.fitToScreen()
      }
    },
    showRelationshipManager() {
      this.showRelationshipModal = true
      this.editingRelationship = null
      this.resetNewRelationship()
    },
    closeRelationshipManager() {
      this.showRelationshipModal = false
      this.editingRelationship = null
      this.resetNewRelationship()
    },
    resetNewRelationship() {
      this.newRelationship = {
        from_table: '',
        from_column: '',
        to_table: '',
        to_column: '',
        type: 'one-to-many',
        layer: 'over',
      }
    },
    updateFromColumns() {
      this.newRelationship.from_column = ''
    },
    updateToColumns() {
      this.newRelationship.to_column = ''
    },
    saveRelationship() {
      if (!this.isRelationshipValid) return

      const relationship = {
        ...this.newRelationship,
        _id: this.editingRelationship?._id || `rel_${Date.now()}`,
      }

      if (this.editingRelationship) {
        const index = this.manualRelationships.findIndex(
          (rel) => rel._id === this.editingRelationship._id
        )
        if (index !== -1) {
          this.manualRelationships.splice(index, 1, relationship)
        }
      } else {
        this.manualRelationships.push(relationship)
      }

      this.$emit('relationships-updated', this.manualRelationships)
      this.saveToHistory(this.editingRelationship ? 'Đã cập nhật quan hệ' : 'Đã thêm quan hệ')
      this.closeRelationshipManager()
    },
    editRelationship(relationship) {
      this.editingRelationship = relationship
      this.newRelationship = { ...relationship }
    },
    async deleteRelationship(relationship) {
      if (await appConfirm('Bạn có chắc muốn xoá quan hệ này?')) {
        this.manualRelationships = this.manualRelationships.filter(
          (rel) => rel._id !== relationship._id
        )

        this.$emit('relationships-updated', this.manualRelationships)
        this.saveToHistory('Relationship deleted')

        if (this.selectedRelationship === relationship) {
          this.selectedRelationship = null
        }
      }
    },
    cancelEditRelationship() {
      this.editingRelationship = null
      this.resetNewRelationship()
    },
    formatRelationshipType(type) {
      const typeMap = {
        'one-to-one': '1:1',
        'one-to-many': '1:N',
        'many-to-one': 'N:1',
        'many-to-many': 'N:N',
      }
      return typeMap[type] || type
    },
    toggleRelationshipLayer() {
      this.relationshipOnTop = !this.relationshipOnTop
    },
    saveToHistory(description = 'Đổi') {
      if (!this.historyEnabled) return

      if (this.historyIndex < this.history.length - 1) {
        this.history = this.history.slice(0, this.historyIndex + 1)
      }

      const snapshot = {
        description,
        timestamp: new Date(),
        tables: JSON.parse(JSON.stringify(this.localTables)),
        relationships: JSON.parse(JSON.stringify(this.manualRelationships)),
        zoomLevel: this.zoomLevel,
      }

      this.history.push(snapshot)

      if (this.history.length > this.maxHistorySize) {
        this.history.shift()
      }

      this.historyIndex = this.history.length - 1
    },
    undo() {
      if (!this.canUndo) return

      this.historyIndex--
      const snapshot = this.history[this.historyIndex]
      this.applyHistorySnapshot(snapshot)
      // Có thể thêm dòng này nếu muốn lưu undo operation vào history
      // this.saveToHistory('Undo')
    },

    redo() {
      if (!this.canRedo) return

      this.historyIndex++
      const snapshot = this.history[this.historyIndex]
      this.applyHistorySnapshot(snapshot)
      // Có thể thêm dòng này nếu muốn lưu redo operation vào history
      // this.saveToHistory('Redo')
    },
    applyHistorySnapshot(snapshot) {
      this.localTables.forEach((table, index) => {
        if (snapshot.tables[index]) {
          Object.assign(table, snapshot.tables[index])
        }
      })

      this.manualRelationships = snapshot.relationships || []
      this.zoomLevel = snapshot.zoomLevel

      this.$emit('tables-updated', this.localTables)
      this.$emit('relationships-updated', this.manualRelationships)

      // THÊM DÒNG NÀY để kích hoạt auto save
      this.scheduleAutoSave()
    },
    scheduleAutoSave: debounce(function () {
      if (!this.autoSaveEnabled || !this.databaseId) return
      this.savePositionsToServer()
    }, 1000),
    async savePositionsToServer() {
      if (!this.databaseId) return

      this.isSaving = true
      try {
        const positionUpdates = this.localTables.map((table) => ({
          tableName: table.name,
          position: table.position || { x: 0, y: 0 },
        }))

        await new Promise((resolve, reject) => {
          this.$emit(
            'save-positions',
            {
              databaseId: this.databaseId,
              positionUpdates,
            },
            (success) => {
              if (success) {
                resolve()
              } else {
                reject(new Error('Lưu vị trí thất bại'))
              }
            }
          )
        })

        this.lastSaveTime = new Date()
      } catch (error) {
        console.error('Failed to save positions:', error)
      } finally {
        this.isSaving = false
      }
    },
    startDrag(table, event) {
      if (event.button !== 0) return

      const container = this.$refs.diagramContainer ? this.$refs.diagramContainer.$el : null
      if (!container) return

      const rect = container.getBoundingClientRect()
      const scale = this.zoomLevel

      this.dragData = {
        table,
        startX: table.position?.x || 0,
        startY: table.position?.y || 0,
        offsetX: (event.clientX - rect.left) / scale - (table.position?.x || 0),
        offsetY: (event.clientY - rect.top) / scale - (table.position?.y || 0),
        containerRect: rect,
        scale: scale,
      }

      document.addEventListener('mousemove', this.handleDrag)
      document.addEventListener('mouseup', this.stopDrag)

      event.preventDefault()
      event.stopPropagation()
    },
    handleDrag(event) {
      if (this.dragData) {
        if (!this.dragData.table.position) {
          this.dragData.table.position = ({ x: 0, y: 0 })
        }

        const scale = this.zoomLevel
        const rect = this.dragData.containerRect

        this.dragData.table.position.x = (event.clientX - rect.left) / scale - this.dragData.offsetX
        this.dragData.table.position.y = (event.clientY - rect.top) / scale - this.dragData.offsetY

        this.updateContainerSize()
      }
    },
    stopDrag() {
      if (this.dragData) {
        const finalX = this.dragData.table.position?.x || 0
        const finalY = this.dragData.table.position?.y || 0

        if (finalX !== this.dragData.startX || finalY !== this.dragData.startY) {
          this.saveToHistory(`Moved ${this.dragData.table.name}`)
          this.scheduleAutoSave()
        }

        this.dragData = null
      }

      document.removeEventListener('mousemove', this.handleDrag)
      document.removeEventListener('mouseup', this.stopDrag)
    },
    autoLayout() {
      this.saveToHistory('Auto layout applied')

      let layoutGroups = this.groupTablesByRelationships()
      if (layoutGroups.length === 0 && this.localTables.length > 0) {
        layoutGroups = [this.localTables]
      }
      this.placeTables(layoutGroups)

      this.updateContainerSize()
      this.scheduleAutoSave()
    },
    /** Kích thước thật của thẻ bảng (đo DOM nếu đã vẽ, không thì ước theo số cột); thẻ bị chặn cao tối đa 500px. */
    tableSize(table) {
      const el = this.$el?.querySelector?.(`.table-card[data-table="${CSS.escape(table.name || '')}"]`)
      const estimate = 64 + (table.description ? 40 : 0) + (table.columns?.length || 0) * 34
      const h = el?.offsetHeight || estimate
      return { w: el?.offsetWidth || 320, h: Math.min(500, Math.max(200, h)) }
    },
    tableBox(name) {
      const t = this.localTables.find((x) => x.name === name)
      if (!t) return null
      const p = t.position || { x: 0, y: 0 }
      return { x: p.x, y: p.y, ...this.tableSize(t) }
    },
    /** Toạ độ y (trên sơ đồ) của tâm dòng cột trong thẻ bảng; null nếu chưa vẽ. Trừ phần thẻ đã cuộn bên trong. */
    columnY(name, col) {
      if (!col) return null
      const card = this.$el?.querySelector?.(`.table-card[data-table="${CSS.escape(name)}"]`)
      const row = card?.querySelector(`[data-col="${CSS.escape(col)}"]`)
      const t = this.localTables.find((x) => x.name === name)
      if (!row || !t) return null
      let y = row.offsetHeight / 2
      for (let el = row; el && el !== card; el = el.offsetParent) y += el.offsetTop
      for (let el = row.parentElement; el && el !== card; el = el.parentElement) y -= el.scrollTop
      return (t.position?.y || 0) + y
    },
    hasOverlap() {
      const boxes = this.localTables.map((t) => ({ ...(t.position || { x: 0, y: 0 }), ...this.tableSize(t) }))
      return boxes.some((a, i) =>
        boxes.some((b, j) => j > i && a.x < b.x + b.w + 8 && b.x < a.x + a.w + 8 && a.y < b.y + b.h + 8 && b.y < a.y + a.h + 8),
      )
    },
    /** Xếp lưới theo kích thước thật: mỗi hàng cao bằng thẻ cao nhất của hàng, các nhóm bảng liên quan cách nhau rộng hơn. */
    placeTables(groups) {
      const PAD = 100
      const GAP_X = 64
      const GAP_Y = 56
      const GROUP_GAP = 120
      // bảng đứng riêng (không quan hệ) gom chung một nhóm cuối, thay vì mỗi bảng chiếm một hàng
      const loners = groups.filter((g) => g.length === 1).flat()
      groups = groups.filter((g) => g.length > 1)
      if (loners.length) groups.push(loners)
      const total = groups.reduce((n, g) => n + g.length, 0)
      const cols = Math.max(2, Math.min(6, Math.ceil(Math.sqrt(total * 1.5))))
      let y = PAD
      groups.forEach((group, gi) => {
        if (gi > 0) y += GROUP_GAP - GAP_Y
        for (let i = 0; i < group.length; i += cols) {
          let x = PAD
          let rowH = 0
          group.slice(i, i + cols).forEach((table) => {
            const { w, h } = this.tableSize(table)
            table.position = { x, y }
            x += w + GAP_X
            rowH = Math.max(rowH, h)
          })
          y += rowH + GAP_Y
        }
      })
    },
    handleKeydown(event) {
      if (event.target.tagName === 'INPUT' || event.target.tagName === 'TEXTAREA') return

      const ctrlKey = event.ctrlKey || event.metaKey

      if (ctrlKey) {
        switch (event.key) {
          case 'z':
            event.preventDefault()
            if (event.shiftKey) {
              this.redo()
            } else {
              this.undo()
            }
            break
          case 'y':
            event.preventDefault()
            this.redo()
            break
          case 'f':
            event.preventDefault()
            this.searchQuery = ''
            setTimeout(() => {
              const searchInput = this.$el.querySelector('.search-input')
              if (searchInput) searchInput.focus()
            }, 100)
            break
          case 'g':
            event.preventDefault()
            this.toggleGrid()
            break
          case 'r':
            event.preventDefault()
            this.toggleRelationships()
            break
          case 'm':
            event.preventDefault()
            this.toggleMiniMap()
            break
          case 'l':
            event.preventDefault()
            this.autoLayout()
            break
          case 'd':
            event.preventDefault()
            this.showDebug = !this.showDebug
            break
        }
      }

      switch (event.key) {
        case 'F11':
          event.preventDefault()
          this.toggleFullscreen()
          break
        case 'Escape':
          if (this.isFullscreen) {
            this.exitFullscreen()
          } else {
            this.clearSelection()
          }
          break
        case 'Delete':
        case 'Backspace':
          if (this.selectedTable) {
            this.$emit('table-delete', this.selectedTable)
            this.selectedTable = null
          }
          break
      }
    },
    handleWheel(event) {
      if (event.ctrlKey) {
        event.preventDefault()

        const container = this.$refs.diagramContainer ? this.$refs.diagramContainer.$el : null
        if (!container) return

        const rect = container.getBoundingClientRect()
        const mouseX = event.clientX - rect.left
        const mouseY = event.clientY - rect.top

        const diagramX = (mouseX - this.diagramOffset.x) / this.zoomLevel
        const diagramY = (mouseY - this.diagramOffset.y) / this.zoomLevel

        // Rất chậm - chỉ 2% mỗi lần scroll (giảm từ 0.1 xuống 0.02)
        const zoomFactor = 0.02
        const zoomDirection = event.deltaY > 0 ? -1 : 1

        const newZoom = this.zoomLevel + zoomDirection * zoomFactor

        this.zoomLevel = Math.max(0.1, Math.min(3, newZoom))

        this.diagramOffset.x = mouseX - diagramX * this.zoomLevel
        this.diagramOffset.y = mouseY - diagramY * this.zoomLevel

        this.updateDiagramTransform()
      }
    },
    updateDiagramTransform() {
      const transform = `translate(${this.diagramOffset.x}px, ${this.diagramOffset.y}px) scale(${this.zoomLevel})`

      // Áp dụng transform cho tables-container
      const tablesContainer = this.$el.querySelector('.tables-container')
      if (tablesContainer) {
        tablesContainer.style.transform = transform
        tablesContainer.style.transformOrigin = '0 0'
      }

      // Áp dụng transform cho relationships layers
      const relationshipLayers = this.$el.querySelectorAll('.relationships-layer')
      relationshipLayers.forEach((layer) => {
        layer.style.transform = transform
        layer.style.transformOrigin = '0 0'
      })
    },
    handleContainerMouseDown(event) {
      if (event.button === 1 || (event.button === 0 && event.ctrlKey)) {
        this.startPan(event)
      }
    },
    zoomIn() {
      const container = this.$refs.diagramContainer ? this.$refs.diagramContainer.$el : null
      if (!container) return

      const rect = container.getBoundingClientRect()
      const centerX = rect.width / 2
      const centerY = rect.height / 2

      const diagramX = (centerX - this.diagramOffset.x) / this.zoomLevel
      const diagramY = (centerY - this.diagramOffset.y) / this.zoomLevel

      // Giảm từ 0.1 xuống 0.05 cho nút zoom
      this.zoomLevel = Math.min(3, this.zoomLevel + 0.05)

      this.diagramOffset.x = centerX - diagramX * this.zoomLevel
      this.diagramOffset.y = centerY - diagramY * this.zoomLevel

      this.updateDiagramTransform()
    },

    zoomOut() {
      const container = this.$refs.diagramContainer ? this.$refs.diagramContainer.$el : null
      if (!container) return

      const rect = container.getBoundingClientRect()
      const centerX = rect.width / 2
      const centerY = rect.height / 2

      const diagramX = (centerX - this.diagramOffset.x) / this.zoomLevel
      const diagramY = (centerY - this.diagramOffset.y) / this.zoomLevel

      // Giảm từ 0.1 xuống 0.05 cho nút zoom
      this.zoomLevel = Math.max(0.1, this.zoomLevel - 0.05)

      this.diagramOffset.x = centerX - diagramX * this.zoomLevel
      this.diagramOffset.y = centerY - diagramY * this.zoomLevel

      this.updateDiagramTransform()
    },

    resetZoom() {
      this.zoomLevel = 0.5
      this.diagramOffset.x = 0
      this.diagramOffset.y = 0
      this.updateDiagramTransform()
    },
    /** Kích thước phần khung vẽ thật sự nhìn thấy (khung vẽ rộng theo sơ đồ, bị khung cha cắt bớt). */
    viewportRect() {
      const container = this.$refs.diagramContainer ? this.$refs.diagramContainer.$el : null
      if (!container) return null
      const r = container.getBoundingClientRect()
      const p = container.parentElement?.getBoundingClientRect() || r
      return { width: Math.min(r.right, p.right) - r.left, height: Math.min(r.bottom, p.bottom) - r.top }
    },
    /** Vừa màn hình: thu phóng + căn giữa theo khung bao các bảng (không theo khung vẽ 2000px). */
    fitToScreen() {
      const rect = this.viewportRect()
      if (!rect || !this.localTables.length) return
      const boxes = this.localTables.map((t) => this.tableBox(t.name)).filter(Boolean)
      const minX = Math.min(...boxes.map((b) => b.x))
      const minY = Math.min(...boxes.map((b) => b.y))
      const maxX = Math.max(...boxes.map((b) => b.x + b.w))
      const maxY = Math.max(...boxes.map((b) => b.y + b.h))
      const PAD = 40
      this.zoomLevel = Math.max(0.1, Math.min((rect.width - 2 * PAD) / (maxX - minX), (rect.height - 2 * PAD) / (maxY - minY), 1))
      this.diagramOffset.x = (rect.width - (maxX - minX) * this.zoomLevel) / 2 - minX * this.zoomLevel
      this.diagramOffset.y = (rect.height - (maxY - minY) * this.zoomLevel) / 2 - minY * this.zoomLevel
      this.updateDiagramTransform()
    },
    /** Đưa một bảng vào giữa khung nhìn (giữ mức thu phóng, tối thiểu 60% để đọc được) và chọn nó. */
    centerOnTable(name) {
      const rect = this.viewportRect()
      const b = this.tableBox(name)
      if (!rect || !b) return
      this.zoomLevel = Math.max(this.zoomLevel, 0.6)
      this.diagramOffset.x = rect.width / 2 - (b.x + b.w / 2) * this.zoomLevel
      this.diagramOffset.y = Math.min(rect.height / 2 - (b.y + b.h / 2) * this.zoomLevel, 40 - b.y * this.zoomLevel)
      this.updateDiagramTransform()
      this.selectedTable = name
    },
    focusFirstMatch() {
      const t = this.filteredTables[0]
      if (t) this.centerOnTable(t.name)
    },
    selectTable(table) {
      this.selectedTable = table.name
      this.selectedRelationship = null
    },
    selectRelationship(relationship) {
      this.selectedRelationship = relationship
      this.selectedTable = null
    },
    clearSelection() {
      this.selectedTable = null
      this.selectedRelationship = null
      this.clearRelationshipHighlight()
      this.clearColumnHighlights()
      this.focusedTable = null
      this.showOnlyRelatedRelationships = false

      this.localTables.forEach((table) => {
        table.isRelated = true
      })
    },
    highlightTables() {
      if (!this.searchQuery) {
        this.highlightedTable = null
        return
      }

      const query = this.searchQuery.toLowerCase()
      const table = this.localTables.find(
        (t) =>
          t.name.toLowerCase().includes(query) ||
          t.description?.toLowerCase().includes(query) ||
          t.columns?.some((col) => col.name.toLowerCase().includes(query))
      )

      this.highlightedTable = table || null
    },
    highlightColumnRelationships(column, table) {
      if (!column.is_primary_key && !column.is_foreign_key) {
        return
      }

      this.highlightedColumn = { column, table }
      this.highlightRelatedTables(column, table)
    },
    highlightRelatedTables(column, table) {
      console.log('Highlighting related tables for column:', table.name, column.name)

      this.localTables.forEach((t) => {
        t.isHighlighted = false
      })

      table.isHighlighted = true
      console.log('Highlighted current table:', table.name)

      this.allRelationships.forEach((relationship) => {
        const isFromColumn =
          relationship.from_table === table.name && relationship.from_column === column.name
        const isToColumn =
          relationship.to_table === table.name && relationship.to_column === column.name

        if (isFromColumn || isToColumn) {
          const targetTableName = isFromColumn ? relationship.to_table : relationship.from_table
          const targetTable = this.localTables.find((t) => t.name === targetTableName)

          if (targetTable) {
            console.log('Highlighting related table:', targetTable.name)
            targetTable.isHighlighted = true
          }
        }
      })
    },
    highlightRelationship(relationship) {
      this.highlightedRelationship = relationship
    },
    clearRelationshipHighlight() {
      this.highlightedRelationship = null
    },
    clearColumnHighlights() {
      this.highlightedColumn = null
      this.localTables.forEach((table) => {
        table.isHighlighted = false
      })
      console.log('Cleared all highlights')

      if (this.focusedTable) {
        this.localTables.forEach((t) => {
          const isRelated = this.isTableRelatedToFocused(t)
          t.isRelated = isRelated
        })
      } else {
        this.localTables.forEach((t) => {
          t.isRelated = true
        })
      }
    },
    isTableHighlighted(table) {
      return this.highlightedTable === table || table.name === this.selectedTable
    },
    isColumnHighlighted(column, table) {
      if (!this.highlightedColumn) return false

      return this.highlightedColumn.column === column && this.highlightedColumn.table === table
    },
    isRelationshipHighlighted(relationship) {
      if (!this.highlightedRelationship && !this.highlightedColumn) return false

      if (this.highlightedRelationship === relationship) return true

      if (this.highlightedColumn) {
        const { column, table } = this.highlightedColumn

        return (
          (relationship.from_table === table.name && relationship.from_column === column.name) ||
          (relationship.to_table === table.name && relationship.to_column === column.name)
        )
      }

      return false
    },
    calculateRelationshipPath(relationship) {
      const fromTable = this.localTables.find((t) => t.name === relationship.from_table)
      const toTable = this.localTables.find((t) => t.name === relationship.to_table)

      if (!fromTable || !toTable) return ''

      const fromPos = fromTable.position || { x: 0, y: 0 }
      const toPos = toTable.position || { x: 0, y: 0 }

      const startPoint = this.calculateConnectionPoint(fromPos, toPos, true)
      const endPoint = this.calculateConnectionPoint(toPos, fromPos, false)

      return this.drawOrthogonalPath(startPoint, endPoint)
    },
    calculateConnectionPoint(tablePos, targetPos) {
      const tableCenter = {
        x: tablePos.x + 150,
        y: tablePos.y + 100,
      }

      const targetCenter = {
        x: targetPos.x + 150,
        y: targetPos.y + 100,
      }

      const dx = targetCenter.x - tableCenter.x
      const dy = targetCenter.y - tableCenter.y

      let side = 'right'

      if (Math.abs(dx) > Math.abs(dy)) {
        side = dx > 0 ? 'right' : 'left'
      } else {
        side = dy > 0 ? 'bottom' : 'top'
      }

      let x, y

      switch (side) {
        case 'top':
          x = tableCenter.x
          y = tablePos.y
          break
        case 'right':
          x = tablePos.x + 300
          y = tableCenter.y
          break
        case 'bottom':
          x = tableCenter.x
          y = tablePos.y + 200
          break
        case 'left':
          x = tablePos.x
          y = tableCenter.y
          break
      }

      return { x, y, side }
    },
    drawOrthogonalPath(startPoint, endPoint) {
      const start = startPoint
      const end = endPoint

      if (start.side === 'right' && end.side === 'left' && Math.abs(start.y - end.y) < 50) {
        return `M ${start.x} ${start.y} L ${end.x} ${end.y}`
      }

      if (start.side === 'left' && end.side === 'right' && Math.abs(start.y - end.y) < 50) {
        return `M ${start.x} ${start.y} L ${end.x} ${end.y}`
      }

      if (start.side === 'top' && end.side === 'bottom' && Math.abs(start.x - end.x) < 50) {
        return `M ${start.x} ${start.y} L ${end.x} ${end.y}`
      }

      if (start.side === 'bottom' && end.side === 'top' && Math.abs(start.x - end.x) < 50) {
        return `M ${start.x} ${start.y} L ${end.x} ${end.y}`
      }

      let path = `M ${start.x} ${start.y}`

      const firstMid = this.getFirstIntermediatePoint(start, end)
      path += ` L ${firstMid.x} ${firstMid.y}`

      const secondMid = this.getSecondIntermediatePoint(firstMid, end, start)
      path += ` L ${secondMid.x} ${secondMid.y}`

      path += ` L ${end.x} ${end.y}`

      return path
    },
    getFirstIntermediatePoint(start) {
      const offset = 50

      switch (start.side) {
        case 'top':
          return { x: start.x, y: start.y - offset }
        case 'right':
          return { x: start.x + offset, y: start.y }
        case 'bottom':
          return { x: start.x, y: start.y + offset }
        case 'left':
          return { x: start.x - offset, y: start.y }
        default:
          return { x: start.x, y: start.y }
      }
    },
    getSecondIntermediatePoint(firstMid, end, start) {
      const offset = 50

      let approachPoint = { ...end }

      switch (end.side) {
        case 'top':
          approachPoint.y = end.y - offset
          break
        case 'right':
          approachPoint.x = end.x + offset
          break
        case 'bottom':
          approachPoint.y = end.y + offset
          break
        case 'left':
          approachPoint.x = end.x - offset
          break
      }

      if (start.side === 'top' || start.side === 'bottom') {
        return { x: approachPoint.x, y: firstMid.y }
      } else {
        return { x: firstMid.x, y: approachPoint.y }
      }
    },
    findTargetTableForForeignKey(fkColumn, sourceTableName) {
      const columnName = fkColumn.name.toLowerCase()

      if (fkColumn.references) {
        const targetTable = this.localTables.find((t) => t.name === fkColumn.references)
        if (targetTable) return targetTable
      }

      const baseName = columnName.replace(/_id$/, '').replace(/_fk$/, '').replace(/id$/, '')
      const possibleTargetNames = this.generatePossibleTableNames(baseName)

      return this.localTables.find((table) => {
        if (table.name === sourceTableName) return false

        const tableName = table.name.toLowerCase()

        if (tableName === baseName) return true

        return possibleTargetNames.some(
          (targetName) =>
            tableName === targetName ||
            tableName.includes(targetName) ||
            targetName.includes(tableName)
        )
      })
    },
    generatePossibleTableNames(baseName) {
      const names = new Set()

      names.add(baseName)

      if (baseName.endsWith('y')) {
        names.add(baseName.slice(0, -1) + 'ies')
      } else if (
        baseName.endsWith('s') ||
        baseName.endsWith('x') ||
        baseName.endsWith('z') ||
        baseName.endsWith('ch') ||
        baseName.endsWith('sh')
      ) {
        names.add(baseName + 'es')
      } else {
        names.add(baseName + 's')
      }

      if (baseName.endsWith('man')) {
        names.add(baseName.slice(0, -2) + 'en')
      }

      if (baseName.endsWith('us')) {
        names.add(baseName.slice(0, -2) + 'i')
      }

      if (baseName.endsWith('is')) {
        names.add(baseName.slice(0, -2) + 'es')
      }

      if (baseName.endsWith('on')) {
        names.add(baseName.slice(0, -2) + 'a')
      }

      names.add('tbl_' + baseName)
      names.add('tbl_' + Array.from(names)[1])

      return Array.from(names)
    },
    findPrimaryKeyColumn(table) {
      const pkColumn = (table.columns || []).find((col) => col.is_primary_key)
      return pkColumn ? pkColumn.name : 'id'
    },
    groupTablesByRelationships() {
      const visited = new Set()
      const groups = []

      this.localTables.forEach((table) => {
        if (!visited.has(table.name)) {
          const group = this.getConnectedTables(table, visited)
          groups.push(group)
        }
      })

      return groups
    },
    getConnectedTables(table, visited) {
      const queue = [table]
      const connected = []

      while (queue.length > 0) {
        const current = queue.shift()

        if (visited.has(current.name)) continue
        visited.add(current.name)
        connected.push(current)

        const relatedTables = this.findRelatedTables(current)
        relatedTables.forEach((relatedTable) => {
          if (!visited.has(relatedTable.name)) {
            queue.push(relatedTable)
          }
        })
      }

      return connected
    },
    findRelatedTables(table) {
      const related = new Set()

      this.allRelationships.forEach((relationship) => {
        if (relationship.from_table === table.name) {
          const targetTable = this.localTables.find((t) => t.name === relationship.to_table)
          if (targetTable) related.add(targetTable)
        } else if (relationship.to_table === table.name) {
          const sourceTable = this.localTables.find((t) => t.name === relationship.from_table)
          if (sourceTable) related.add(sourceTable)
        }
      })

      return Array.from(related)
    },
    updateContainerSize() {
      let maxX = 0
      let maxY = 0

      this.localTables.forEach((table) => {
        const pos = table.position || { x: 0, y: 0 }
        const { w, h } = this.tableSize(table)
        maxX = Math.max(maxX, pos.x + w)
        maxY = Math.max(maxY, pos.y + h)
      })

      this.diagramWidth = Math.max(2000, maxX + 200)
      this.diagramHeight = Math.max(2000, maxY + 200)
    },
    toggleRelationships() {
      this.showRelationships = !this.showRelationships
    },
    toggleGrid() {
      this.showGrid = !this.showGrid
    },
    toggleMiniMap() {
      this.showMiniMap = !this.showMiniMap
    },
    async exportAsImage() {
      const container = this.$refs.diagramContainer ? this.$refs.diagramContainer.$el : null
      if (!container) {
        console.error('Container not found')
        return
      }

      // Lưu trạng thái ban đầu
      const originalShowRelationships = this.showRelationships
      
      try {
        // Đảm bảo relationships được hiển thị
        if (!this.showRelationships) {
          this.showRelationships = true
          await this.$nextTick()
          // Đợi SVG render
          await new Promise(resolve => setTimeout(resolve, 100))
        }

        // Tìm tất cả SVG elements (relationship layers)
        const svgElements = container.querySelectorAll('svg.relationships-layer')
        
        // Đảm bảo SVG có kích thước đúng
        svgElements.forEach(svg => {
          if (!svg.getAttribute('width') || !svg.getAttribute('height')) {
            svg.setAttribute('width', container.scrollWidth || container.offsetWidth)
            svg.setAttribute('height', container.scrollHeight || container.offsetHeight)
          }
        })

        // Lưu dimensions và transform để dùng trong onclone
        const diagramWidth = this.diagramWidth
        const diagramHeight = this.diagramHeight
        const offsetX = this.diagramOffset.x
        const offsetY = this.diagramOffset.y
        const zoom = this.zoomLevel

        // Đợi một chút để đảm bảo SVG đã render hoàn toàn
        await new Promise(resolve => setTimeout(resolve, 300))

        // Capture toàn bộ diagram container với html2canvas
        const canvas = await html2canvas(container, {
          backgroundColor: '#f1f5f9',
          scale: 2,
          useCORS: true,
          allowTaint: true,
          logging: false,
          removeContainer: false,
          width: container.scrollWidth || container.offsetWidth || diagramWidth,
          height: container.scrollHeight || container.offsetHeight || diagramHeight,
          onclone: (clonedDoc) => {
            // Đảm bảo SVG trong cloned document có đầy đủ styles và attributes
            const clonedSvgs = clonedDoc.querySelectorAll('svg.relationships-layer')
            console.log('Found SVG elements:', clonedSvgs.length)
            
            clonedSvgs.forEach((svg, index) => {
              console.log(`Processing SVG ${index + 1}`)
              
              // Remove CSS transform và apply trực tiếp vào SVG
              svg.style.transform = 'none'
              svg.style.position = 'absolute'
              svg.style.top = '0'
              svg.style.left = '0'
              svg.style.width = `${diagramWidth}px`
              svg.style.height = `${diagramHeight}px`
              svg.style.pointerEvents = 'none'
              svg.style.overflow = 'visible'
              
              // Set explicit dimensions và viewBox
              svg.setAttribute('width', diagramWidth)
              svg.setAttribute('height', diagramHeight)
              svg.setAttribute('viewBox', `0 0 ${diagramWidth} ${diagramHeight}`)
              
              // Tạo một group để chứa tất cả paths với transform
              const existingG = svg.querySelector('g.transform-group')
              if (existingG) {
                existingG.remove()
              }
              
              const transformGroup = clonedDoc.createElementNS('http://www.w3.org/2000/svg', 'g')
              transformGroup.setAttribute('transform', `translate(${offsetX}, ${offsetY}) scale(${zoom})`)
              
              // Move tất cả paths vào transform group
              const paths = Array.from(svg.querySelectorAll('path'))
              console.log(`Found ${paths.length} paths in SVG ${index + 1}`)
              
              // Lưu marker-end trước khi remove
              const pathMarkers = paths.map(p => ({
                markerEnd: p.getAttribute('marker-end'),
                classes: p.getAttribute('class') || ''
              }))
              
              paths.forEach((path, pathIndex) => {
                // Clone path vào transform group
                const clonedPath = path.cloneNode(true)
                
                // Đảm bảo path có đầy đủ attributes
                if (!clonedPath.getAttribute('stroke')) {
                  // Lấy màu từ class hoặc default
                  const classes = clonedPath.getAttribute('class') || ''
                  let strokeColor = '#64748b' // default gray
                  
                  if (classes.includes('relationship-colored')) {
                    if (classes.includes('one-to-one')) {
                      strokeColor = '#10b981'
                    } else if (classes.includes('one-to-many')) {
                      strokeColor = '#3b82f6'
                    } else if (classes.includes('many-to-one')) {
                      strokeColor = '#8b5cf6'
                    } else if (classes.includes('many-to-many')) {
                      strokeColor = '#f59e0b'
                    }
                  }
                  
                  clonedPath.setAttribute('stroke', strokeColor)
                }
                
                if (!clonedPath.getAttribute('stroke-width')) {
                  clonedPath.setAttribute('stroke-width', '2.5')
                }
                
                if (!clonedPath.getAttribute('fill')) {
                  clonedPath.setAttribute('fill', 'none')
                }
                
                // Re-apply marker-end
                if (pathMarkers[pathIndex]?.markerEnd) {
                  clonedPath.setAttribute('marker-end', pathMarkers[pathIndex].markerEnd)
                }
                
                transformGroup.appendChild(clonedPath)
              })
              
              // Remove paths gốc và thêm transform group
              paths.forEach(p => p.remove())
              svg.appendChild(transformGroup)
              
              // Đảm bảo markers được copy và visible
              const markers = svg.querySelectorAll('marker')
              markers.forEach(marker => {
                marker.setAttribute('overflow', 'visible')
                const polygons = marker.querySelectorAll('polygon')
                polygons.forEach(poly => {
                  if (!poly.getAttribute('fill')) {
                    // Lấy màu từ class của marker
                    const markerId = marker.getAttribute('id') || ''
                    let fillColor = '#64748b'
                    if (markerId.includes('highlighted')) {
                      fillColor = '#475569'
                    }
                    poly.setAttribute('fill', fillColor)
                  }
                })
              })
            })
          },
        })

        // Tạo download link
        const link = document.createElement('a')
        link.download = `database-diagram-${new Date().getTime()}.png`
        link.href = canvas.toDataURL('image/png', 1.0)
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)
      } catch (error) {
        console.error('Failed to export image:', error)
        appAlert('Xuất ảnh thất bại. Vui lòng thử lại.')
      } finally {
        // Restore original state
        if (this.showRelationships !== originalShowRelationships) {
          this.showRelationships = originalShowRelationships
        }
      }
    },
    showContextMenu(event) {
      event.preventDefault()

      this.contextMenu = {
        visible: true,
        x: event.clientX,
        y: event.clientY,
      }

      document.addEventListener('click', this.hideContextMenu)
    },
    hideContextMenu() {
      this.contextMenu.visible = false
      document.removeEventListener('click', this.hideContextMenu)
    },
    addNewTable() {
      const newTable = {
        name: `table_${Date.now()}`,
        description: 'Mô tả bảng mới',
        columns: [
          {
            name: 'id',
            type: 'int',
            is_primary_key: true,
            nullable: false,
          },
        ],
        position: {
          x: this.contextMenu.x / this.zoomLevel - 120,
          y: this.contextMenu.y / this.zoomLevel - 100,
        },
      }

      this.localTables.push(newTable)
      this.$emit('table-add', newTable)
      this.saveToHistory('Table added')
      this.hideContextMenu()
    },
    handleContainerMouseMove() {
      // Handle panning and other mouse interactions
    },
    handleContainerMouseUp() {
      // Handle mouse up events
    },
    handleDeleteTable(table) {
      this.$emit('table-delete', table.name)
    },
    handleTableHover(table, isHovering) {
      if (isHovering) {
        this.hoveredTable = table.name
        this.focusedTable = table
        
        // Chỉ làm mờ bảng khác nếu chế độ dimming được bật
        if (this.enableTableDimming) {
          this.showOnlyRelatedRelationships = true

          this.localTables.forEach((t) => {
            const isRelated = this.isTableRelatedToFocused(t)
            t.isRelated = isRelated
          })
        }
      } else {
        this.hoveredTable = null
        if (!this.highlightedColumn) {
          this.focusedTable = null
          this.showOnlyRelatedRelationships = false
          this.localTables.forEach((t) => {
            t.isRelated = true
          })
        }
      }
    },
    isTableRelatedToFocused(table) {
      if (!this.focusedTable) return true

      return this.allRelationships.some(
        (relationship) =>
          (relationship.from_table === this.focusedTable.name &&
            relationship.to_table === table.name) ||
          (relationship.to_table === this.focusedTable.name &&
            relationship.from_table === table.name)
      )
    },
    isRelationshipRelated(relationship) {
      if (!this.focusedTable) return true
      return (
        relationship.from_table === this.focusedTable.name ||
        relationship.to_table === this.focusedTable.name
      )
    },
    getTableZIndex(table) {
      if (this.dragData?.table?.name === table.name) return 1000
      if (this.focusedTable === table) return 999
      if (this.selectedTable === table.name) return 998
      if (this.showOnlyRelatedRelationships && !table.isRelated) return 1
      return 10
    },
    sortTables(sortType) {
      this.currentSort = sortType
      this.showSortOptions = false

      this.saveSortPreference(sortType)

      switch (sortType) {
        case 'name-asc':
          this.localTables.sort((a, b) => a.name.localeCompare(b.name))
          break
        case 'name-desc':
          this.localTables.sort((a, b) => b.name.localeCompare(a.name))
          break
        case 'columns-asc':
          this.localTables.sort((a, b) => (a.columns?.length || 0) - (b.columns?.length || 0))
          break
        case 'columns-desc':
          this.localTables.sort((a, b) => (b.columns?.length || 0) - (a.columns?.length || 0))
          break
        case 'fk-asc':
          this.localTables.sort((a, b) => this.tableFkCounts[a.name] - this.tableFkCounts[b.name])
          break
        case 'fk-desc':
          this.localTables.sort((a, b) => this.tableFkCounts[b.name] - this.tableFkCounts[a.name])
          break
        case 'original':
          this.localTables.sort((a, b) => {
            const indexA = this.originalTableOrder.indexOf(a.name)
            const indexB = this.originalTableOrder.indexOf(b.name)
            return indexA - indexB
          })
          break
      }

      this.applySortLayout()
      this.saveToHistory(`Sắp xếp bảng theo ${this.getSortDisplayName(sortType)}`)
    },
    saveSortPreference(sortType) {
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.setItem('db-diagram-sort-preference', sortType)
      }
    },
    loadSortPreference() {
      if (typeof window !== 'undefined' && window.localStorage) {
        const savedSort = localStorage.getItem('db-diagram-sort-preference')
        if (savedSort) {
          this.currentSort = savedSort
        }
      }
    },
    applySortLayout() {
      const LAYOUT_CONFIG = {
        TABLE_WIDTH: 240,
        TABLE_HEIGHT: 200,
        MARGIN_X: 100,
        MARGIN_Y: 120,
        PADDING: 200,
        COLUMNS: 7,
      }

      let currentX = LAYOUT_CONFIG.PADDING
      let currentY = LAYOUT_CONFIG.PADDING
      let maxHeightInRow = 0

      this.localTables.forEach((table, index) => {
        if (index > 0 && index % LAYOUT_CONFIG.COLUMNS === 0) {
          currentX = LAYOUT_CONFIG.PADDING
          currentY += maxHeightInRow + LAYOUT_CONFIG.MARGIN_Y
          maxHeightInRow = 0
        }

        if (!table.position) {
          table.position = ({ x: 0, y: 0 })
        }

        table.position.x = currentX
        table.position.y = currentY

        maxHeightInRow = Math.max(maxHeightInRow, LAYOUT_CONFIG.TABLE_HEIGHT)
        currentX += LAYOUT_CONFIG.TABLE_WIDTH + LAYOUT_CONFIG.MARGIN_X
      })

      this.updateContainerSize()
      this.scheduleAutoSave()
    },
    handleColumnHover(column, table) {
      if (column.is_primary_key || column.is_foreign_key) {
        this.highlightColumnRelationships(column, table)
      }
    },
    getSortDisplayName(sortType) {
      const sortNames = {
        'name-asc': 'A-Z',
        'name-desc': 'Z-A',
        'columns-asc': 'Số cột ↑',
        'columns-desc': 'Số cột ↓',
        'fk-asc': 'FK ↑',
        'fk-desc': 'FK ↓',
        original: 'Original',
      }
      return sortNames[sortType] || 'Custom'
    },
    startPan(event) {
      this.panning = true
      this.lastPanPoint = { x: event.clientX, y: event.clientY }
      if (this.$refs.diagramContainer && this.$refs.diagramContainer.$el) {
        this.$refs.diagramContainer.$el.style.cursor = 'grabbing'
      }
      event.preventDefault()
    },
    handlePan(event) {
      if (this.panning) {
        const deltaX = event.clientX - this.lastPanPoint.x
        const deltaY = event.clientY - this.lastPanPoint.y

        this.diagramOffset.x += deltaX
        this.diagramOffset.y += deltaY

        this.lastPanPoint = { x: event.clientX, y: event.clientY }
        this.updateDiagramTransform()
      }
    },
    stopPan() {
      this.panning = false
      if (this.$refs.diagramContainer && this.$refs.diagramContainer.$el) {
        this.$refs.diagramContainer.$el.style.cursor = 'grab'
      }
    },
    toggleRelationshipColors() {
      this.showRelationshipColors = !this.showRelationshipColors
    },
    handleUpdateFromTable(value) {
      this.newRelationship.from_table = value
      this.updateFromColumns()
    },
    handleUpdateToTable(value) {
      this.newRelationship.to_table = value
      this.updateToColumns()
    },
  },
  mounted() {
    document.addEventListener('keydown', this.handleKeydown)
    document.addEventListener('click', this.handleClickOutside)
    document.addEventListener('fullscreenchange', this.handleFullscreenChange)
    document.addEventListener('webkitfullscreenchange', this.handleFullscreenChange)
    document.addEventListener('msfullscreenchange', this.handleFullscreenChange)

    this.localTables.forEach((table) => {
      if (!table.position) table.position = { x: 0, y: 0 }
    })
    // Vị trí lưu sẵn (AI sinh, nhập từ Claude) không biết chiều cao thật của thẻ nên hay đè nhau: vẽ xong thì đo,
    // nếu có bảng chồng lên nhau thì xếp lại lưới (chỉ trên màn hình; kéo thả hoặc "Tự sắp xếp" mới lưu).
    this.$nextTick(() => {
      this.layoutTick++
      if (this.hasOverlap()) {
        const groups = this.groupTablesByRelationships()
        this.placeTables(groups.length ? groups : [this.localTables])
        this.updateContainerSize()
      }
      // vừa khung ngay khi mở nếu chữ vẫn đọc được; sơ đồ quá lớn thì giữ mức mặc định, dùng nút "Vừa màn hình"
      const zoom = this.zoomLevel
      const offset = { ...this.diagramOffset }
      this.fitToScreen()
      if (this.zoomLevel < 0.35) {
        this.zoomLevel = zoom
        Object.assign(this.diagramOffset, offset)
        this.updateDiagramTransform()
      }
    })

    this.originalTableOrder = [...this.localTables.map((t) => t.name)]
    this.updateContainerSize()

    this.updateDiagramTransform()

    this.loadSortPreference()

    if (this.historyEnabled) {
      this.saveToHistory('Initial state')
    }
  },
  beforeUnmount() {
    document.removeEventListener('keydown', this.handleKeydown)
    document.removeEventListener('mousemove', this.handleDrag)
    document.removeEventListener('mouseup', this.stopDrag)
    document.removeEventListener('click', this.hideContextMenu)
    document.removeEventListener('click', this.handleClickOutside)
    document.removeEventListener('fullscreenchange', this.handleFullscreenChange)
    document.removeEventListener('webkitfullscreenchange', this.handleFullscreenChange)
    document.removeEventListener('msfullscreenchange', this.handleFullscreenChange)
  },
}
</script>

<style scoped>
.schema-diagram {
  position: relative;
  width: 100%;
  height: clamp(520px, 74vh, 880px);
  display: flex;
  flex-direction: column;
  background: var(--sunken);
  overflow: hidden;
  font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
}

/* Thanh công cụ nằm trên đầu (không đè lên bảng), khung vẽ chiếm phần còn lại và tự cuộn/kéo */
.schema-diagram :deep(.diagram-controls) {
  position: relative;
  top: auto;
  left: auto;
  right: auto;
  margin: 12px;
  box-shadow: none;
  flex-shrink: 0;
}
.schema-diagram :deep(.diagram-container) {
  flex: 1;
  min-height: 0;
  height: auto !important;
}

.tables-container {
  position: relative;
  min-width: 2000px;
  min-height: 2000px;
}

.connection-line-layer {
  position: absolute;
  top: 0;
  left: 0;
  pointer-events: none;
  z-index: 20;
}

.debug-info {
  position: absolute;
  bottom: 8px;
  left: 8px;
  background: rgba(0, 0, 0, 0.8);
  color: white;
  padding: 8px 12px;
  border-radius: var(--radius-sm);
  font-size: 12px;
  font-family: monospace;
  z-index: 100;
}

/* Fullscreen styles */
.schema-diagram:fullscreen {
  background: var(--bg);
  padding: 20px;
}

.schema-diagram:-webkit-full-screen {
  background: var(--bg);
  padding: 20px;
}

.schema-diagram:-ms-fullscreen {
  background: var(--bg);
  padding: 20px;
}

.schema-diagram:fullscreen .diagram-controls {
  top: 20px;
  left: 20px;
  right: 20px;
  background: var(--surface);
  border: 2px solid var(--border);
}

.schema-diagram:-webkit-full-screen .diagram-controls {
  top: 20px;
  left: 20px;
  right: 20px;
  background: var(--surface);
  border: 2px solid var(--border);
}

.schema-diagram:-ms-fullscreen .diagram-controls {
  top: 20px;
  left: 20px;
  right: 20px;
  background: var(--surface);
  border: 2px solid var(--border);
}

.schema-diagram:fullscreen .diagram-container {
  background: var(--bg);
}

.schema-diagram:-webkit-full-screen .diagram-container {
  background: var(--bg);
}

.schema-diagram:-ms-fullscreen .diagram-container {
  background: var(--bg);
}
</style>