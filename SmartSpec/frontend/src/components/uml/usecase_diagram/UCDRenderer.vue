<template>
  <div
    class="ucd-renderer-final"
    :class="{
      'preview-mode': previewMode,
      'editable-mode': editable,
      'fullscreen-mode': isFullscreen,
      'hidden-renderer': optimizeForPreview,
    }"
  >
    <!-- Toolbar - Ẩn trong preview mode và optimize mode -->
    <div v-if="!previewMode && editable && !optimizeForPreview" class="toolbar-final">
      <div class="toolbar-left">
        <!-- View Controls -->
        <div class="toolbar-group">
          <button class="toolbar-btn" @click="zoomOut" title="Thu nhỏ (Ctrl + -)">
            <span class="material-symbols-outlined">zoom_out</span>
          </button>
          <div class="zoom-display">{{ Math.round(internalZoom * 100) }}%</div>
          <button class="toolbar-btn" @click="zoomIn" title="Phóng to (Ctrl + +)">
            <span class="material-symbols-outlined">zoom_in</span>
          </button>
          <button
            class="toolbar-btn"
            @click="toggleFullscreen"
            :title="isFullscreen ? 'Thoát toàn màn hình (F11)' : 'Vào toàn màn hình (F11)'"
          >
            <span class="material-symbols-outlined">{{
              isFullscreen ? 'fullscreen_exit' : 'fullscreen'
            }}</span>
          </button>
          <button class="toolbar-btn" @click="resetZoom" title="Đặt lại thu phóng">
            <span class="material-symbols-outlined">refresh</span>
          </button>
          <button class="toolbar-btn" @click="fitToViewport" title="Vừa khung nhìn">
            <span class="material-symbols-outlined">fit_screen</span>
          </button>
        </div>

        <!-- Undo/Redo Controls -->
        <div class="toolbar-group">
          <button class="toolbar-btn" @click="undo" :disabled="!canUndo" title="Hoàn tác (Ctrl+Z)">
            <span class="material-symbols-outlined">undo</span>
            Hoàn tác
          </button>
          <button class="toolbar-btn" @click="redo" :disabled="!canRedo" title="Làm lại (Ctrl+Y)">
            <span class="material-symbols-outlined">redo</span>
            Làm lại
          </button>
        </div>

        <!-- CRUD Controls -->
        <div class="toolbar-group">
          <button class="toolbar-btn btn-manage" @click="showManagementModal" title="Quản lý sơ đồ">
            <span class="material-symbols-outlined">settings</span>
            Quản lý
          </button>
        </div>

        <!-- Export Controls -->
        <div class="toolbar-group">
          <button class="toolbar-btn" @click="exportAsSVG" title="Xuất SVG">
            <span class="material-symbols-outlined">download</span>
            SVG
          </button>
          <button class="toolbar-btn" @click="exportAsPNG" title="Xuất PNG">
            <span class="material-symbols-outlined">image</span>
            PNG
          </button>
        </div>

        <!-- Auto Save Status -->
        <div class="toolbar-group auto-save-status">
          <div class="save-indicator" :class="{ saving: isSaving, saved: lastSaved && !isSaving }">
            <span class="material-symbols-outlined icon">
              {{ isSaving ? 'sync' : lastSaved ? 'check_circle' : 'circle' }}
            </span>
            <span class="save-text">
              {{ getSaveStatusText() }}
            </span>
            <span v-if="lastSaved && !isSaving" class="save-time">
              {{ formatLastSaved() }}
            </span>
          </div>
        </div>
      </div>
    </div>

    <!-- Main Container -->
    <div
      class="ucd-container-final"
      ref="container"
      @mousedown="startPan"
      @mousemove="handlePan"
      @mouseup="endPan"
      @mouseleave="endPan"
      @wheel="handleWheel"
    >
      <!-- SVG Container -->
      <svg
        :width="containerWidth"
        :height="containerHeight"
        class="ucd-svg-final"
        :style="svgStyle"
        :viewBox="viewBox"
        @click="handleSvgClick"
        @mousemove="handleMouseMove"
        @mouseup="handleMouseUp"
        @mouseleave="handleMouseLeave"
      >
        <!-- Definitions -->
        <defs>
          <!-- Grid pattern -->
          <pattern
            id="grid-pattern-final"
            x="0"
            y="0"
            width="50"
            height="50"
            patternUnits="userSpaceOnUse"
          >
            <path d="M 50 0 L 0 0 0 50" fill="none" stroke="#e5e7eb" stroke-width="1" />
          </pattern>

          <!-- Arrow markers -->
          <marker
            id="association-arrow-final"
            viewBox="0 0 10 10"
            refX="10"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto"
          >
            <path d="M 0 0 L 10 5 L 0 10 z" fill="#374151" />
          </marker>

          <marker
            id="include-arrow-final"
            viewBox="0 0 10 10"
            refX="10"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto"
          >
            <path d="M 0 0 L 10 5 L 0 10 z" fill="#3b82f6" />
          </marker>

          <marker
            id="extend-arrow-final"
            viewBox="0 0 10 10"
            refX="10"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto"
          >
            <path d="M 0 0 L 10 5 L 0 10 z" fill="#8b5cf6" />
          </marker>

          <marker
            id="generalization-arrow-final"
            viewBox="0 0 10 10"
            refX="10"
            refY="5"
            markerWidth="8"
            markerHeight="8"
            orient="auto"
          >
            <path
              d="M 0 0 L 10 5 L 0 10 L 2.5 5 z"
              fill="#10b981"
              stroke="#10b981"
              stroke-width="1"
            />
          </marker>

          <!-- Drop shadow filter -->
          <filter id="drop-shadow-final" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur in="SourceAlpha" stdDeviation="2" />
            <feOffset dx="1" dy="1" result="offsetblur" />
            <feFlood flood-color="#000000" flood-opacity="0.2" />
            <feComposite in2="offsetblur" operator="in" />
            <feMerge>
              <feMergeNode />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <!-- Background Grid -->
        <g class="grid-layer">
          <rect
            :x="virtualSpace.minX"
            :y="virtualSpace.minY"
            :width="virtualSpace.width"
            :height="virtualSpace.height"
            fill="url(#grid-pattern-final)"
          />
          <!-- Canvas Boundary -->
          <rect
            v-if="!previewMode && editable"
            :x="virtualSpace.minX"
            :y="virtualSpace.minY"
            :width="virtualSpace.width"
            :height="virtualSpace.height"
            class="canvas-boundary"
            fill="none"
            stroke="#e5e7eb"
            stroke-width="1"
            stroke-dasharray="5,5"
          />
        </g>

        <!-- Render Associations -->
        <g class="associations-layer">
          <g
            v-for="assoc in computedAssociations"
            :key="`assoc-${assoc.id}`"
            class="association-group"
          >
            <path
              :d="calculateAssociationPath(assoc)"
              class="association-line"
              marker-end="url(#association-arrow-final)"
            />
          </g>
        </g>

        <!-- Render Relationships với labels -->
        <g class="relationships-layer">
          <g v-for="rel in computedRelationships" :key="`rel-${rel.id}`" class="relationship-group">
            <!-- Đường relationship -->
            <path
              :d="calculateRelationshipPath(rel)"
              :class="`relationship-line relationship-${rel.type}`"
              :marker-end="getRelationshipMarker(rel.type)"
            />

            <!-- Label -->
            <g v-if="rel.type !== 'association'" class="relationship-label-container">
              <rect
                :x="getRelationshipLabelPosition(rel).x - 20"
                :y="getRelationshipLabelPosition(rel).y - 8"
                width="40"
                height="16"
                rx="3"
                fill="white"
                stroke="#e5e7eb"
                stroke-width="1"
                class="label-background"
              />
              <text
                :x="getRelationshipLabelPosition(rel).x"
                :y="getRelationshipLabelPosition(rel).y"
                class="relationship-label"
                text-anchor="middle"
                dominant-baseline="middle"
              >
                {{ getRelationshipLabel(rel.type) }}
              </text>
            </g>
          </g>
        </g>

        <!-- Render Use Cases -->
        <g class="usecases-layer">
          <g
            v-for="uc in computedUsecases"
            :key="`uc-${uc.id}`"
            :class="{
              'usecase-group': true,
              selected: selectedElement && selectedElement.id === uc.id,
              draggable: editable,
            }"
            @mousedown="startDrag(uc, 'usecase', $event)"
            @contextmenu.prevent="showContextMenu($event, uc, 'usecase')"
          >
            <ellipse
              :cx="uc.x"
              :cy="uc.y"
              :rx="uc.width / 2"
              :ry="uc.height / 2"
              class="usecase-node"
              filter="url(#drop-shadow-final)"
            />
            <foreignObject
              :x="uc.x - uc.width / 2"
              :y="uc.y - uc.height / 2"
              :width="uc.width"
              :height="uc.height"
              class="usecase-content"
            >
              <div class="usecase-title">
                {{ uc.title }}
              </div>
            </foreignObject>
          </g>
        </g>

        <!-- Render Actors -->
        <g class="actors-layer">
          <g
            v-for="actor in computedActors"
            :key="`actor-${actor.id}`"
            :class="{
              'actor-group': true,
              selected: selectedElement && selectedElement.id === actor.id,
              draggable: editable,
            }"
            @mousedown="startDrag(actor, 'actor', $event)"
            @contextmenu.prevent="showContextMenu($event, actor, 'actor')"
          >
            <!-- Actor stick figure -->
            <circle
              :cx="actor.x"
              :cy="actor.y - 20"
              r="12"
              class="actor-head"
              filter="url(#drop-shadow-final)"
            />
            <line
              :x1="actor.x"
              :y1="actor.y - 8"
              :x2="actor.x"
              :y2="actor.y + 15"
              class="actor-body"
            />
            <line
              :x1="actor.x - 12"
              :y1="actor.y + 5"
              :x2="actor.x + 12"
              :y2="actor.y + 5"
              class="actor-arms"
            />
            <line
              :x1="actor.x"
              :y1="actor.y + 15"
              :x2="actor.x - 10"
              :y2="actor.y + 30"
              class="actor-legs"
            />
            <line
              :x1="actor.x"
              :y1="actor.y + 15"
              :x2="actor.x + 10"
              :y2="actor.y + 30"
              class="actor-legs"
            />

            <!-- Actor name -->
            <foreignObject
              :x="actor.x - 40"
              :y="actor.y + 40"
              :width="80"
              :height="30"
              class="actor-content"
            >
              <div class="actor-name">
                {{ actor.name }}
              </div>
            </foreignObject>
          </g>
        </g>

        <!-- Selection highlight -->
        <rect
          v-if="selectedElement && !previewMode"
          :x="selectedElement.x - selectedElement.width / 2 - 8"
          :y="selectedElement.y - selectedElement.height / 2 - 8"
          :width="selectedElement.width + 16"
          :height="selectedElement.height + 16"
          class="selection-highlight-final"
          :rx="selectedElementType === 'usecase' ? (selectedElement.height + 16) / 2 : 8"
        />

        <!-- Drag preview -->
        <g v-if="draggingElement" class="drag-preview">
          <ellipse
            v-if="draggingType === 'usecase'"
            :cx="dragPosition.x"
            :cy="dragPosition.y"
            :rx="draggingElement.width / 2"
            :ry="draggingElement.height / 2"
            class="usecase-node drag-preview-element"
          />
          <g v-else-if="draggingType === 'actor'">
            <circle
              :cx="dragPosition.x"
              :cy="dragPosition.y - 20"
              r="12"
              class="actor-head drag-preview-element"
            />
            <line
              :x1="dragPosition.x"
              :y1="dragPosition.y - 8"
              :x2="dragPosition.x"
              :y2="dragPosition.y + 15"
              class="actor-body drag-preview-element"
            />
            <line
              :x1="dragPosition.x - 12"
              :y1="dragPosition.y + 5"
              :x2="dragPosition.x + 12"
              :y2="dragPosition.y + 5"
              class="actor-arms drag-preview-element"
            />
            <line
              :x1="dragPosition.x"
              :y1="dragPosition.y + 15"
              :x2="dragPosition.x - 10"
              :y2="dragPosition.y + 30"
              class="actor-legs drag-preview-element"
            />
            <line
              :x1="dragPosition.x"
              :y1="dragPosition.y + 15"
              :x2="dragPosition.x + 10"
              :y2="dragPosition.y + 30"
              class="actor-legs drag-preview-element"
            />
          </g>
        </g>
      </svg>
    </div>

    <!-- Status Bar - Ẩn trong preview mode và optimize mode -->
    <div v-if="!previewMode && !optimizeForPreview" class="status-bar-final">
      <div class="status-item">
        <span class="material-symbols-outlined">person</span>
        {{ computedActors.length }} Tác nhân
      </div>
      <div class="status-item">
        <span class="material-symbols-outlined">cases</span>
        {{ computedUsecases.length }} Use case
      </div>
      <div class="status-item">
        <span class="material-symbols-outlined">link</span>
        {{ computedAssociations.length + computedRelationships.length }} Quan hệ
      </div>

      <div class="status-item" v-if="selectedElement">
        Đã chọn: {{ selectedElement.name || selectedElement.title }}
      </div>

      <div class="status-item spacer"></div>

      <div class="status-item">
        Chế độ xem: ({{ Math.round(viewport.x) }}, {{ Math.round(viewport.y) }})
      </div>
      <div class="status-item">
        Khung vẽ: {{ Math.round(virtualSpace.width) }} × {{ Math.round(virtualSpace.height) }}
      </div>
      <div class="status-item">Thu phóng: {{ Math.round(internalZoom * 100) }}%</div>
    </div>

    <!-- Management Modal -->
    <div v-if="managementModal.visible" class="management-modal-overlay" @click="closeManagementModal">
      <div class="management-modal-content" @click.stop>
        <div class="management-modal-header">
          <h2>Quản lý sơ đồ use case</h2>
          <button class="modal-close-btn" @click="closeManagementModal">
            <span class="material-symbols-outlined">close</span>
          </button>
        </div>

        <!-- Tabs -->
        <div class="management-tabs">
          <button
            v-for="tab in managementTabs"
            :key="tab.id"
            class="tab-btn"
            :class="{ active: managementModal.activeTab === tab.id }"
            @click="managementModal.activeTab = tab.id"
          >
            <span class="material-symbols-outlined">{{ tab.icon }}</span>
            {{ tab.label }}
            <span class="tab-count">({{ getTabCount(tab.id) }})</span>
          </button>
        </div>

        <!-- Tab Content -->
        <div class="management-tab-content">
          <!-- Actors Tab -->
          <div v-if="managementModal.activeTab === 'actors'" class="tab-panel">
            <div class="panel-header">
              <h3>Tác nhân</h3>
              <button class="btn-add-item" @click="openCreateForm('actor')">
                <span class="material-symbols-outlined">add</span>
                Thêm tác nhân
              </button>
            </div>
            <div class="items-list">
              <div
                v-for="actor in computedActors"
                :key="actor.id"
                class="item-card"
              >
                <div class="item-info">
                  <div class="item-name">{{ actor.name }}</div>
                  <div v-if="actor.description" class="item-description">{{ actor.description }}</div>
                </div>
                <div class="item-actions">
                  <button class="btn-edit" @click="openEditForm('actor', actor)" title="Sửa">
                    <span class="material-symbols-outlined">edit</span>
                  </button>
                  <button 
                    class="btn-delete" 
                    @click="confirmDelete('actor', actor)" 
                    title="Xoá"
                    :disabled="isCrudLoading || deletingElementId === actor.id"
                  >
                    <span 
                      class="material-symbols-outlined"
                      :class="{ 'spinning': deletingElementId === actor.id }"
                    >
                      {{ deletingElementId === actor.id ? 'sync' : 'delete' }}
                    </span>
                  </button>
                </div>
              </div>
              <div v-if="computedActors.length === 0" class="empty-state">
                <span class="material-symbols-outlined">person_off</span>
                <p>Chưa có tác nhân</p>
              </div>
            </div>
          </div>

          <!-- Usecases Tab -->
          <div v-if="managementModal.activeTab === 'usecases'" class="tab-panel">
            <div class="panel-header">
              <h3>Use case</h3>
              <button 
                class="btn-add-item" 
                @click="openCreateForm('usecase')"
                :disabled="isCrudLoading"
              >
                <span class="material-symbols-outlined">add</span>
                Thêm use case
              </button>
            </div>
            <div class="items-list">
              <div
                v-for="uc in computedUsecases"
                :key="uc.id"
                class="item-card"
              >
                <div class="item-info">
                  <div class="item-name">{{ uc.title }}</div>
                  <div v-if="uc.description" class="item-description">{{ uc.description }}</div>
                </div>
                <div class="item-actions">
                  <button class="btn-edit" @click="openEditForm('usecase', uc)" title="Sửa">
                    <span class="material-symbols-outlined">edit</span>
                  </button>
                  <button 
                    class="btn-delete" 
                    @click="confirmDelete('usecase', uc)" 
                    title="Xoá"
                    :disabled="isCrudLoading || deletingElementId === uc.id"
                  >
                    <span 
                      class="material-symbols-outlined"
                      :class="{ 'spinning': deletingElementId === uc.id }"
                    >
                      {{ deletingElementId === uc.id ? 'sync' : 'delete' }}
                    </span>
                  </button>
                </div>
              </div>
              <div v-if="computedUsecases.length === 0" class="empty-state">
                <span class="material-symbols-outlined">cases</span>
                <p>Chưa có use case</p>
              </div>
            </div>
          </div>

          <!-- Associations Tab -->
          <div v-if="managementModal.activeTab === 'associations'" class="tab-panel">
            <div class="panel-header">
              <h3>Liên kết</h3>
              <button 
                class="btn-add-item" 
                @click="openCreateForm('association')"
                :disabled="isCrudLoading"
              >
                <span class="material-symbols-outlined">add</span>
                Thêm liên kết
              </button>
            </div>
            <div class="items-list">
              <div
                v-for="assoc in computedAssociations"
                :key="assoc.id"
                class="item-card"
              >
                <div class="item-info">
                  <div class="item-name">
                    {{ assoc.actor?.name || 'Tác nhân không rõ' }} → {{ assoc.usecase?.title || 'Use case không rõ' }}
                  </div>
                </div>
                <div class="item-actions">
                  <button class="btn-edit" @click="openEditForm('association', assoc)" title="Sửa">
                    <span class="material-symbols-outlined">edit</span>
                  </button>
                  <button 
                    class="btn-delete" 
                    @click="confirmDelete('association', assoc)" 
                    title="Xoá"
                    :disabled="isCrudLoading || deletingElementId === assoc.id"
                  >
                    <span 
                      class="material-symbols-outlined"
                      :class="{ 'spinning': deletingElementId === assoc.id }"
                    >
                      {{ deletingElementId === assoc.id ? 'sync' : 'delete' }}
                    </span>
                  </button>
                </div>
              </div>
              <div v-if="computedAssociations.length === 0" class="empty-state">
                <span class="material-symbols-outlined">link_off</span>
                <p>Chưa có liên kết</p>
              </div>
            </div>
          </div>

          <!-- Relationships Tab -->
          <div v-if="managementModal.activeTab === 'relationships'" class="tab-panel">
            <div class="panel-header">
              <h3>Quan hệ</h3>
              <button 
                class="btn-add-item" 
                @click="openCreateForm('relationship')"
                :disabled="isCrudLoading"
              >
                <span class="material-symbols-outlined">add</span>
                Thêm quan hệ
              </button>
            </div>
            <div class="items-list">
              <div
                v-for="rel in computedRelationships"
                :key="rel.id"
                class="item-card"
              >
                <div class="item-info">
                  <div class="item-name">
                    {{ rel.source?.name || rel.source?.title || 'Không rõ' }} 
                    <span class="relationship-type">{{ rel.type }}</span>
                    {{ rel.target?.name || rel.target?.title || 'Không rõ' }}
                  </div>
                </div>
                <div class="item-actions">
                  <button class="btn-edit" @click="openEditForm('relationship', rel)" title="Sửa">
                    <span class="material-symbols-outlined">edit</span>
                  </button>
                  <button 
                    class="btn-delete" 
                    @click="confirmDelete('relationship', rel)" 
                    title="Xoá"
                    :disabled="isCrudLoading || deletingElementId === rel.id"
                  >
                    <span 
                      class="material-symbols-outlined"
                      :class="{ 'spinning': deletingElementId === rel.id }"
                    >
                      {{ deletingElementId === rel.id ? 'sync' : 'delete' }}
                    </span>
                  </button>
                </div>
              </div>
              <div v-if="computedRelationships.length === 0" class="empty-state">
                <span class="material-symbols-outlined">link_off</span>
                <p>Chưa có quan hệ</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Create/Edit Form Modal -->
    <div v-if="formModal.visible" class="form-modal-overlay" @click="closeFormModal">
      <div class="form-modal-content" @click.stop>
        <div class="form-modal-header">
          <h3>{{ formModal.isEdit ? 'Sửa' : 'Create' }} {{ formModal.type }}</h3>
          <button class="modal-close-btn" @click="closeFormModal">
            <span class="material-symbols-outlined">close</span>
          </button>
        </div>
        <div class="form-modal-body">
          <!-- Actor Form -->
          <div v-if="formModal.type === 'actor'">
            <div class="form-group">
              <label>Tên tác nhân *</label>
              <input
                v-model="formModal.data.name"
                type="text"
                placeholder="Nhập tên tác nhân"
                class="form-input"
              />
            </div>
            <div class="form-group">
              <label>Mô tả</label>
              <textarea
                v-model="formModal.data.description"
                placeholder="Nhập mô tả (không bắt buộc)"
                class="form-textarea"
                rows="3"
              ></textarea>
            </div>
          </div>

          <!-- Usecase Form -->
          <div v-if="formModal.type === 'usecase'">
            <div class="form-group">
              <label>Tên use case *</label>
              <input
                v-model="formModal.data.title"
                type="text"
                placeholder="Nhập tên use case"
                class="form-input"
              />
            </div>
            <div class="form-group">
              <label>Mô tả</label>
              <textarea
                v-model="formModal.data.description"
                placeholder="Nhập mô tả (không bắt buộc)"
                class="form-textarea"
                rows="3"
              ></textarea>
            </div>
          </div>

          <!-- Association Form -->
          <div v-if="formModal.type === 'association'">
            <div class="form-group">
              <label>Tác nhân *</label>
              <select v-model="formModal.data.actor_id" class="form-input">
                <option value="">Chọn tác nhân</option>
                <option
                  v-for="actor in computedActors"
                  :key="actor.id"
                  :value="actor.id"
                >
                  {{ actor.name }}
                </option>
              </select>
            </div>
            <div class="form-group">
              <label>Use case *</label>
              <select v-model="formModal.data.usecase_id" class="form-input">
                <option value="">Chọn use case</option>
                <option
                  v-for="uc in computedUsecases"
                  :key="uc.id"
                  :value="uc.id"
                >
                  {{ uc.title }}
                </option>
              </select>
            </div>
          </div>

          <!-- Relationship Form -->
          <div v-if="formModal.type === 'relationship'">
            <div class="form-group">
              <label>Nguồn *</label>
              <select v-model="formModal.data.source" class="form-input">
                <option value="">Chọn nguồn</option>
                <optgroup label="Tác nhân">
                  <option
                    v-for="actor in computedActors"
                    :key="actor.id"
                    :value="actor.id"
                  >
                    {{ actor.name }}
                  </option>
                </optgroup>
                <optgroup label="Use case">
                  <option
                    v-for="uc in computedUsecases"
                    :key="uc.id"
                    :value="uc.id"
                  >
                    {{ uc.title }}
                  </option>
                </optgroup>
              </select>
            </div>
            <div class="form-group">
              <label>Đích *</label>
              <select v-model="formModal.data.target" class="form-input">
                <option value="">Chọn đích</option>
                <optgroup label="Tác nhân">
                  <option
                    v-for="actor in computedActors"
                    :key="actor.id"
                    :value="actor.id"
                  >
                    {{ actor.name }}
                  </option>
                </optgroup>
                <optgroup label="Use case">
                  <option
                    v-for="uc in computedUsecases"
                    :key="uc.id"
                    :value="uc.id"
                  >
                    {{ uc.title }}
                  </option>
                </optgroup>
              </select>
            </div>
            <div class="form-group">
              <label>Loại *</label>
              <select v-model="formModal.data.type" class="form-input">
                <option value="include">Bao gồm (include)</option>
                <option value="extend">Mở rộng (extend)</option>
                <option value="generalization">Tổng quát hoá</option>
              </select>
            </div>
          </div>
        </div>
        <div class="form-modal-footer">
          <button class="btn-secondary" @click="closeFormModal">Huỷ</button>
          <button class="btn-primary" @click="saveForm">{{ formModal.isEdit ? 'Update' : 'Create' }}</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { appAlert, appConfirm } from '@/utils/dialog'
import {
  createActor,
  updateActor,
  deleteActor,
  createUsecase,
  updateUsecase,
  deleteUsecase,
  createAssociation,
  updateAssociation,
  deleteAssociation,
  createRelationship,
  updateRelationship,
  deleteRelationship,
  getUsecaseDiagramById,
} from '@/api/ucd';

export default {
  name: 'UCDRendererFinal',
  props: {
    diagramData: {
      type: Object,
      required: true,
      default: () => ({
        actors: [],
        usecases: [],
        associations: [],
        relationships: [],
      }),
    },
    onPositionChange: {
      type: Function,
      default: null,
    },
    previewMode: {
      type: Boolean,
      default: false,
    },
    editable: {
      type: Boolean,
      default: false,
    },
    zoomLevel: {
      type: Number,
      default: 1,
    },
    containerWidth: {
      type: Number,
      default: 1200,
    },
    containerHeight: {
      type: Number,
      default: 800,
    },
    autoGeneratePreview: {
      type: Boolean,
      default: false,
    },
    optimizeForPreview: {
      type: Boolean,
      default: false,
    },
  },
  data() {
    return {
      selectedElement: null,
      selectedElementType: null,
      draggingElement: null,
      draggingType: null,
      dragPosition: { x: 0, y: 0 },
      dragOffset: { x: 0, y: 0 },
      isDragging: false,
      internalZoom: 1,
      viewport: { x: 0, y: 0 },
      isPanning: false,
      panStart: { x: 0, y: 0 },
      isFullscreen: false,
      isExporting: false,
      isSaving: false,
      lastSaved: null,
      saveChangesCount: 0,

      virtualSpace: {
        minX: -1000,
        maxX: 2200,
        minY: -1000,
        maxY: 1800,
        get width() {
          return this.maxX - this.minX
        },
        get height() {
          return this.maxY - this.minY
        },
        get centerX() {
          return (this.minX + this.maxX) / 2
        },
        get centerY() {
          return (this.minY + this.maxY) / 2
        },
      },

      // History
      history: [],
      currentHistoryIndex: -1,
      maxHistoryLength: 50,
      isRestoringFromHistory: false,

      // Preview generation
      previewGenerated: false,

      // Management Modal state
      managementModal: {
        visible: false,
        activeTab: 'actors',
        hasChanges: false, // Track if there were changes in the modal
      },
      managementTabs: [
        { id: 'actors', label: 'Tác nhân', icon: 'person' },
        { id: 'usecases', label: 'Use case', icon: 'cases' },
        { id: 'associations', label: 'Liên kết', icon: 'link' },
        { id: 'relationships', label: 'Quan hệ', icon: 'account_tree' },
      ],
      formModal: {
        visible: false,
        type: null, // 'actor', 'usecase', 'association', 'relationship'
        isEdit: false,
        hasChanges: false, // Track if there were changes in the form
        data: {
          name: '',
          title: '',
          description: '',
          actor_id: '',
          usecase_id: '',
          source: '',
          target: '',
          type: 'include',
        },
        element: null,
      },
      diagramId: null, // Will be set from props or diagramData
      isCrudLoading: false,
      deletingElementId: null,
    }
  },
  computed: {
    viewBox() {
      return `${this.virtualSpace.minX} ${this.virtualSpace.minY} ${this.virtualSpace.width} ${this.virtualSpace.height}`
    },
    svgStyle() {
      return {
        transform: `translate(${this.viewport.x}px, ${this.viewport.y}px) scale(${this.internalZoom})`,
        transformOrigin: '0 0',
      }
    },
    canUndo() {
      return this.history.length > 1 && this.currentHistoryIndex > 0
    },
    canRedo() {
      return this.history.length > 0 && this.currentHistoryIndex < this.history.length - 1
    },

    safeDiagramData() {
      return {
        actors: Array.isArray(this.diagramData?.actors) ? this.diagramData.actors : [],
        usecases: Array.isArray(this.diagramData?.usecases) ? this.diagramData.usecases : [],
        associations: Array.isArray(this.diagramData?.associations)
          ? this.diagramData.associations
          : [],
        relationships: Array.isArray(this.diagramData?.relationships)
          ? this.diagramData.relationships
          : [],
      }
    },

    computedActors() {
      const actors = this.safeDiagramData.actors
      if (!actors || actors.length === 0) return []

      return actors.map((actor, index) => {
        const position = actor.position || { x: 0, y: 0 }

        return {
          id: this.normalizeId(actor._id) || this.normalizeId(actor.id) || `actor-${index}`,
          name: actor.name || 'Tác nhân chưa đặt tên',
          description: actor.description || '',
          x: position.x || this.virtualSpace.centerX - 200 + (index % 2) * 200,
          y: position.y || this.virtualSpace.centerY - 100 + Math.floor(index / 2) * 120,
          width: 80,
          height: 80,
          _originalData: actor,
        }
      })
    },

    computedUsecases() {
      const usecases = this.safeDiagramData.usecases
      if (!usecases || usecases.length === 0) return []

      return usecases.map((uc, index) => {
        const position = uc.position || { x: 0, y: 0 }

        return {
          id: this.normalizeId(uc._id) || this.normalizeId(uc.id) || `uc-${index}`,
          title: uc.title || 'Use case chưa đặt tên',
          description: uc.description || '',
          x: position.x || this.virtualSpace.centerX + (index % 4) * 150,
          y: position.y || this.virtualSpace.centerY - 150 + Math.floor(index / 4) * 100,
          width: 120,
          height: 40,
          _originalData: uc,
        }
      })
    },

    computedAssociations() {
      const associations = this.safeDiagramData.associations
      const actors = this.computedActors
      const usecases = this.computedUsecases

      if (
        !associations ||
        associations.length === 0 ||
        actors.length === 0 ||
        usecases.length === 0
      ) {
        return []
      }

      return associations
        .map((assoc) => {
          try {
            const actorId = this.normalizeId(assoc.actor_id)
            const usecaseId = this.normalizeId(assoc.usecase_id)
            if (!actorId || !usecaseId) return null

            const actor = actors.find((a) => a.id === actorId)
            const usecase = usecases.find((uc) => uc.id === usecaseId)
            if (!actor || !usecase) return null

            return {
              id:
                this.normalizeId(assoc._id) ||
                this.normalizeId(assoc.id) ||
                `assoc-${actorId}-${usecaseId}`,
              actor,
              usecase,
            }
          } catch (error) {
            console.warn('Error processing association:', error)
            return null
          }
        })
        .filter(Boolean)
    },

    computedRelationships() {
      const relationships = this.safeDiagramData.relationships
      const actors = this.computedActors
      const usecases = this.computedUsecases

      if (!relationships || relationships.length === 0) return []

      return relationships
        .map((rel) => {
          try {
            const sourceId = this.normalizeId(rel.source)
            const targetId = this.normalizeId(rel.target)
            if (!sourceId || !targetId) return null

            let source =
              usecases.find((uc) => uc.id === sourceId) ||
              actors.find((actor) => actor.id === sourceId)
            let target =
              usecases.find((uc) => uc.id === targetId) ||
              actors.find((actor) => actor.id === targetId)
            if (!source || !target) return null

            return {
              id:
                this.normalizeId(rel._id) ||
                this.normalizeId(rel.id) ||
                `rel-${sourceId}-${targetId}`,
              source,
              target,
              type: rel.type || 'association',
            }
          } catch (error) {
            console.warn('Error processing relationship:', error)
            return null
          }
        })
        .filter(Boolean)
    },
  },
  watch: {
    diagramData: {
      handler() {
        this.updateVirtualSpace()

        if (this.autoGeneratePreview && !this.previewGenerated) {
          this.$nextTick(() => {
            setTimeout(() => {
              this.generatePreviewImage().then((previewData) => {
                if (previewData) {
                  this.$emit('preview-generated', previewData)
                  this.previewGenerated = true
                }
              })
            }, 300)
          })
        }
      },
      deep: true,
      immediate: true,
    },
    zoomLevel: {
      handler(newZoom) {
        this.internalZoom = newZoom
      },
      immediate: true,
    },
  },
  mounted() {
    this.updateVirtualSpace()
    this.setupEventListeners()
    this.setupKeyboardShortcuts()
    this.setupFullscreenListener()
    this.centerViewport()
    // Mở sơ đồ là thấy vừa khung (trước đây hình rất nhỏ giữa khung vẽ 3200×2800)
    this.$nextTick(() => this.fitToViewport())

    if (this.editable) {
      this.$nextTick(() => {
        this.saveToHistory('Initial state')
      })
    }

    // Auto generate preview nếu được yêu cầu
    if (this.autoGeneratePreview) {
      this.$nextTick(() => {
        setTimeout(() => {
          this.generatePreviewImage().then((previewData) => {
            if (previewData) {
              this.$emit('preview-generated', previewData)
              this.previewGenerated = true
            }
          })
        }, 500)
      })
    }
  },
  beforeUnmount() {
    this.removeEventListeners()
    this.cleanupFullscreenListener()
  },
  methods: {
    // Virtual Space Management
    updateVirtualSpace() {
      const allElements = [...this.computedActors, ...this.computedUsecases]
      if (allElements.length === 0) return

      const bounds = allElements.reduce(
        (acc, element) => ({
          minX: Math.min(acc.minX, element.x - (element.width || 60)),
          maxX: Math.max(acc.maxX, element.x + (element.width || 60)),
          minY: Math.min(acc.minY, element.y - (element.height || 60)),
          maxY: Math.max(acc.maxY, element.y + (element.height || 60)),
        }),
        { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity }
      )

      const padding = 200
      this.virtualSpace.minX = Math.min(this.virtualSpace.minX, bounds.minX - padding)
      this.virtualSpace.maxX = Math.max(this.virtualSpace.maxX, bounds.maxX + padding)
      this.virtualSpace.minY = Math.min(this.virtualSpace.minY, bounds.minY - padding)
      this.virtualSpace.maxY = Math.max(this.virtualSpace.maxY, bounds.maxY + padding)
    },

    centerViewport() {
      const centerX = this.containerWidth / 2 - this.virtualSpace.centerX * this.internalZoom
      const centerY = this.containerHeight / 2 - this.virtualSpace.centerY * this.internalZoom
      this.viewport.x = centerX
      this.viewport.y = centerY
    },

    // Drag and Drop
    startDrag(element, type, event) {
      if (!this.editable || this.previewMode) return

      event.preventDefault()
      event.stopPropagation()

      this.draggingElement = element
      this.draggingType = type

      const rect = this.$refs.container.getBoundingClientRect()
      const point = this.$el.querySelector('.ucd-svg-final').createSVGPoint()
      point.x = event.clientX - rect.left
      point.y = event.clientY - rect.top

      const svgPoint = point.matrixTransform(
        this.$el.querySelector('.ucd-svg-final').getScreenCTM().inverse()
      )

      this.dragOffset = { x: svgPoint.x - element.x, y: svgPoint.y - element.y }
      this.dragPosition = { x: element.x, y: element.y }
      this.isDragging = true

      this.selectElement(element, type)
      this.initialDragPosition = { x: element.x, y: element.y }

      this.$refs.container.style.cursor = 'grabbing'
      document.body.style.userSelect = 'none'
    },

    handleMouseMove(event) {
      if (!this.isDragging || !this.draggingElement) return

      const rect = this.$refs.container.getBoundingClientRect()
      const point = this.$el.querySelector('.ucd-svg-final').createSVGPoint()
      point.x = event.clientX - rect.left
      point.y = event.clientY - rect.top

      const svgPoint = point.matrixTransform(
        this.$el.querySelector('.ucd-svg-final').getScreenCTM().inverse()
      )

      let newX = svgPoint.x - this.dragOffset.x
      let newY = svgPoint.y - this.dragOffset.y

      // Giới hạn trong virtual space
      const safePadding = 20
      newX = Math.max(
        this.virtualSpace.minX + safePadding,
        Math.min(this.virtualSpace.maxX - safePadding, newX)
      )
      newY = Math.max(
        this.virtualSpace.minY + safePadding,
        Math.min(this.virtualSpace.maxY - safePadding, newY)
      )

      this.dragPosition = { x: newX, y: newY }

      if (this.draggingElement) {
        this.draggingElement.x = newX
        this.draggingElement.y = newY

        // Hiển thị saving indicator ngay lập tức khi đang kéo
        this.showSavingIndicator()

        this.$emit('position-updated', {
          element: this.draggingElement,
          type: this.draggingType,
          position: this.dragPosition,
        })

        this.$emit('element-dragged', {
          element: this.draggingElement,
          type: this.draggingType,
          newPosition: this.dragPosition,
        })
      }
    },

    showSavingIndicator() {
      this.isSaving = true
      this.lastSaved = null
    },

    hideSavingIndicator() {
      this.isSaving = false
      this.lastSaved = new Date()
    },

    getSaveStatusText() {
      if (this.isSaving) {
        return 'Đang lưu...'
      } else if (this.lastSaved) {
        return 'Đã lưu'
      } else {
        return 'Không có thay đổi'
      }
    },

    formatLastSaved() {
      if (!this.lastSaved) return ''

      const now = new Date()
      const diffMs = now - this.lastSaved
      const diffSec = Math.floor(diffMs / 1000)
      const diffMin = Math.floor(diffSec / 60)

      if (diffSec < 5) return 'just now'
      if (diffSec < 60) return `${diffSec}s ago`
      if (diffMin < 60) return `${diffMin}m ago`

      return this.lastSaved.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    },

    // Method để parent component gọi khi save hoàn thành
    onSaveComplete(success = true) {
      if (success) {
        this.hideSavingIndicator()
      } else {
        // Hiển thị lỗi nếu save thất bại
        this.isSaving = false
        this.lastSaved = null
      }
    },

    // Method để parent component gọi khi bắt đầu save
    onSaveStart() {
      this.showSavingIndicator()
    },

    handleMouseUp() {
      if (!this.isDragging || !this.draggingElement) return

      const hasMoved =
        this.initialDragPosition &&
        (Math.abs(this.initialDragPosition.x - this.dragPosition.x) > 1 ||
          Math.abs(this.initialDragPosition.y - this.dragPosition.y) > 1)

      if (hasMoved && this.editable) {
        // Tăng counter để hiển thị có thay đổi
        this.saveChangesCount++

        // Gọi callback để parent xử lý save
        if (this.onPositionChange) {
          this.onPositionChange({
            element: this.draggingElement,
            type: this.draggingType,
            position: this.dragPosition,
          })
        }

        this.saveToHistory(`Moved ${this.draggingType}`)
      }

      this.endDrag()
    },

    handleMouseLeave() {
      this.endDrag()
    },

    endDrag() {
      this.isDragging = false
      this.draggingElement = null
      this.draggingType = null
      this.initialDragPosition = null

      this.$refs.container.style.cursor = 'grab'
      document.body.style.userSelect = ''
    },

    // Relationship Methods
    getRelationshipMarker(type) {
      const markers = {
        include: 'url(#include-arrow-final)',
        extend: 'url(#extend-arrow-final)',
        generalization: 'url(#generalization-arrow-final)',
      }
      return markers[type] || 'url(#association-arrow-final)'
    },

    getRelationshipLabel(type) {
      const labels = { include: '«include»', extend: '«extend»', generalization: '«inherits»' }
      return labels[type] || ''
    },

    getRelationshipLabelPosition(relationship) {
      const { source, target } = relationship
      const midX = (source.x + target.x) / 2
      const midY = (source.y + target.y) / 2

      const dx = target.x - source.x
      const dy = target.y - source.y
      const length = Math.sqrt(dx * dx + dy * dy)
      const offset = Math.min(30, length * 0.2)

      const perpendicularX = (-dy / length) * offset
      const perpendicularY = (dx / length) * offset

      return { x: midX + perpendicularX, y: midY + perpendicularY }
    },

    calculateAssociationPath(association) {
      const { actor, usecase } = association
      const dx = usecase.x - actor.x
      const dy = usecase.y - actor.y
      const length = Math.sqrt(dx * dx + dy * dy)
      if (length === 0) return ''

      const nx = dx / length
      const ny = dy / length
      const actorOffset = this.calculateActorOffset(actor, nx, ny)
      const usecaseOffset = this.calculateUsecaseOffset(usecase, -nx, -ny)

      const startX = actor.x + nx * actorOffset
      const startY = actor.y + ny * actorOffset
      const endX = usecase.x - nx * usecaseOffset
      const endY = usecase.y - ny * usecaseOffset

      return `M ${startX} ${startY} L ${endX} ${endY}`
    },

    calculateRelationshipPath(relationship) {
      const { source, target } = relationship
      if (source.id === target.id) {
        return `M ${source.x} ${source.y} C ${source.x + 50} ${source.y - 50} ${source.x + 50} ${
          source.y - 50
        } ${source.x} ${source.y}`
      }

      const dx = target.x - source.x
      const dy = target.y - source.y
      const length = Math.sqrt(dx * dx + dy * dy)
      if (length === 0) return ''

      const nx = dx / length
      const ny = dy / length
      const sourceOffset = this.getElementOffset(source, nx, ny)
      const targetOffset = this.getElementOffset(target, -nx, -ny)

      const startX = source.x + nx * sourceOffset
      const startY = source.y + ny * sourceOffset
      const endX = target.x - nx * targetOffset
      const endY = target.y - ny * targetOffset

      return `M ${startX} ${startY} L ${endX} ${endY}`
    },

    calculateActorOffset() {
      return 25
    },

    calculateUsecaseOffset(usecase, nx, ny) {
      const rx = usecase.width / 2
      const ry = usecase.height / 2
      if (nx === 0) return ry
      if (ny === 0) return rx

      const angle = Math.atan2(ny, nx)
      const cosAngle = Math.cos(angle)
      const sinAngle = Math.sin(angle)
      return Math.sqrt((rx * cosAngle) ** 2 + (ry * sinAngle) ** 2)
    },

    getElementOffset(element, nx, ny) {
      if (element.width && element.height) return this.calculateUsecaseOffset(element, nx, ny)
      else return this.calculateActorOffset(element, nx, ny)
    },

    // Viewport Methods
    startPan(event) {
      if (this.previewMode || !this.editable || this.isDragging) return
      this.isPanning = true
      this.panStart = { x: event.clientX - this.viewport.x, y: event.clientY - this.viewport.y }
      this.$refs.container.style.cursor = 'grabbing'
    },

    handlePan(event) {
      if (!this.isPanning) return
      this.viewport.x = event.clientX - this.panStart.x
      this.viewport.y = event.clientY - this.panStart.y
    },

    endPan() {
      this.isPanning = false
      this.$refs.container.style.cursor = 'grab'
    },

    handleWheel(event) {
      event.preventDefault()
      if (event.ctrlKey) {
        const zoomIntensity = 0.1
        const wheel = event.deltaY < 0 ? 1 : -1
        const zoom = Math.exp(wheel * zoomIntensity)

        const rect = this.$refs.container.getBoundingClientRect()
        const mouseX = event.clientX - rect.left
        const mouseY = event.clientY - rect.top

        const worldX = (mouseX - this.viewport.x) / this.internalZoom
        const worldY = (mouseY - this.viewport.y) / this.internalZoom

        this.internalZoom = Math.max(0.1, Math.min(5, this.internalZoom * zoom))
        this.$emit('zoom-changed', this.internalZoom)

        this.viewport.x = mouseX - worldX * this.internalZoom
        this.viewport.y = mouseY - worldY * this.internalZoom
      } else {
        this.viewport.x -= event.deltaX * 0.5
        this.viewport.y -= event.deltaY * 0.5
      }
    },

    // Zoom and View Methods
    zoomIn() {
      this.internalZoom = Math.min(5, this.internalZoom + 0.1)
      this.$emit('zoom-changed', this.internalZoom)
    },

    zoomOut() {
      this.internalZoom = Math.max(0.1, this.internalZoom - 0.1)
      this.$emit('zoom-changed', this.internalZoom)
    },

    resetZoom() {
      this.internalZoom = 1
      this.centerViewport()
      this.$emit('zoom-changed', this.internalZoom)
    },

    fitToViewport() {
      const allElements = [...this.computedActors, ...this.computedUsecases]
      if (allElements.length === 0) return

      const bounds = allElements.reduce(
        (acc, element) => ({
          minX: Math.min(acc.minX, element.x - (element.width || 60)),
          maxX: Math.max(acc.maxX, element.x + (element.width || 60)),
          minY: Math.min(acc.minY, element.y - (element.height || 60)),
          maxY: Math.max(acc.maxY, element.y + (element.height || 60)),
        }),
        { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity }
      )
      const pad = 60
      const vs = this.virtualSpace
      // SVG rộng containerWidth×containerHeight điểm ảnh nhưng viewBox là cả không gian ảo (co kiểu "meet"):
      // đổi đơn vị sơ đồ → điểm ảnh trước, rồi mới tính zoom/dời của transform CSS.
      const k = Math.min(this.containerWidth / vs.width, this.containerHeight / vs.height)
      const offX = (this.containerWidth - vs.width * k) / 2
      const offY = (this.containerHeight - vs.height * k) / 2
      const px0 = offX + (bounds.minX - pad - vs.minX) * k
      const py0 = offY + (bounds.minY - pad - vs.minY) * k
      const w = (bounds.maxX - bounds.minX + 2 * pad) * k
      const h = (bounds.maxY - bounds.minY + 2 * pad) * k

      this.internalZoom = Math.max(0.1, Math.min(this.containerWidth / w, this.containerHeight / h, 4))
      this.viewport.x = (this.containerWidth - w * this.internalZoom) / 2 - px0 * this.internalZoom
      this.viewport.y = (this.containerHeight - h * this.internalZoom) / 2 - py0 * this.internalZoom
      this.$emit('zoom-changed', this.internalZoom)
    },

    // Selection Methods
    selectElement(element, type) {
      if (this.isDragging) return
      this.selectedElement = element
      this.selectedElementType = type
      this.$emit('element-selected', { element, type })
    },

    handleSvgClick(event) {
      if (event.target.tagName === 'svg') {
        this.selectedElement = null
        this.selectedElementType = null
        this.$emit('element-selected', null)
      }
    },

    clearSelection() {
      this.selectedElement = null
      this.selectedElementType = null
    },

    // History Methods
    saveToHistory(action = 'Position change') {
      const currentData = JSON.parse(
        JSON.stringify({
          actors: this.safeDiagramData.actors.map((actor) => {
            const computedActor = this.computedActors.find(
              (a) => a.id === this.normalizeId(actor._id) || a.id === this.normalizeId(actor.id)
            )
            return {
              ...actor,
              position: {
                x: computedActor?.x || actor.position?.x || 0,
                y: computedActor?.y || actor.position?.y || 0,
              },
            }
          }),
          usecases: this.safeDiagramData.usecases.map((uc) => {
            const computedUc = this.computedUsecases.find(
              (u) => u.id === this.normalizeId(uc._id) || u.id === this.normalizeId(uc.id)
            )
            return {
              ...uc,
              position: {
                x: computedUc?.x || uc.position?.x || 0,
                y: computedUc?.y || uc.position?.y || 0,
              },
            }
          }),
        })
      )

      const snapshot = {
        timestamp: Date.now(),
        action,
        data: currentData,
      }

      if (this.history.length === 0) {
        this.history.push(snapshot)
        this.currentHistoryIndex = 0
      } else {
        if (this.currentHistoryIndex < this.history.length - 1) {
          this.history = this.history.slice(0, this.currentHistoryIndex + 1)
        }

        this.history.push(snapshot)

        if (this.history.length > this.maxHistoryLength) {
          this.history.shift()
        } else {
          this.currentHistoryIndex = this.history.length - 1
        }
      }
    },

    undo() {
      if (this.canUndo && this.currentHistoryIndex > 0) {
        this.currentHistoryIndex--
        const snapshot = this.history[this.currentHistoryIndex]
        this.restoreFromSnapshot(snapshot)

        // Kích hoạt auto save
        this.showSavingIndicator()
        this.$emit('position-updated', {
          action: 'undo',
          snapshot: snapshot,
        })
      }
    },

    redo() {
      if (this.canRedo && this.currentHistoryIndex < this.history.length - 1) {
        this.currentHistoryIndex++
        const snapshot = this.history[this.currentHistoryIndex]
        this.restoreFromSnapshot(snapshot)

        // Kích hoạt auto save
        this.showSavingIndicator()
        this.$emit('position-updated', {
          action: 'redo',
          snapshot: snapshot,
        })
      }
    },

    restoreFromSnapshot(snapshot) {
      this.isRestoringFromHistory = true

      if (snapshot.data && snapshot.data.actors) {
        snapshot.data.actors.forEach((actor) => {
          const existingActor = this.computedActors.find(
            (a) =>
              a.id === this.normalizeId(actor._id) ||
              a.id === this.normalizeId(actor.id) ||
              a.id === actor.id
          )
          if (existingActor && actor.position) {
            existingActor.x = actor.position.x
            existingActor.y = actor.position.y

            if (existingActor._originalData) {
              existingActor._originalData.position = { ...actor.position }
            }
          }
        })
      }

      if (snapshot.data && snapshot.data.usecases) {
        snapshot.data.usecases.forEach((uc) => {
          const existingUc = this.computedUsecases.find(
            (u) =>
              u.id === this.normalizeId(uc._id) ||
              u.id === this.normalizeId(uc.id) ||
              u.id === uc.id
          )
          if (existingUc && uc.position) {
            existingUc.x = uc.position.x
            existingUc.y = uc.position.y

            if (existingUc._originalData) {
              existingUc._originalData.position = { ...uc.position }
            }
          }
        })
      }

      this.clearSelection()
      this.endDrag()
    },

    // Preview Generation Methods
    async generatePreviewImage() {
      return new Promise((resolve) => {
        setTimeout(async () => {
          try {
            const allElements = [...this.computedActors, ...this.computedUsecases]
            if (allElements.length === 0) {
              resolve(null)
              return
            }

            const bounds = allElements.reduce(
              (acc, element) => ({
                minX: Math.min(acc.minX, element.x - (element.width || 60)),
                maxX: Math.max(acc.maxX, element.x + (element.width || 60)),
                minY: Math.min(acc.minY, element.y - (element.height || 60)),
                maxY: Math.max(acc.maxY, element.y + (element.height || 60)),
              }),
              { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity }
            )

            const padding = 80
            const contentWidth = Math.max(bounds.maxX - bounds.minX + padding * 2, 400)
            const contentHeight = Math.max(bounds.maxY - bounds.minY + padding * 2, 300)

            const svgString = this.generateExportSVG(bounds, padding, contentWidth, contentHeight)
            const svgData = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgString)}`

            const img = new Image()
            img.onload = () => {
              const canvas = document.createElement('canvas')
              const ctx = canvas.getContext('2d')
              const scale = 1

              canvas.width = contentWidth * scale
              canvas.height = contentHeight * scale
              ctx.scale(scale, scale)

              ctx.fillStyle = 'white'
              ctx.fillRect(0, 0, contentWidth, contentHeight)

              ctx.drawImage(img, 0, 0, contentWidth, contentHeight)

              const base64 = canvas.toDataURL('image/png', 0.8)
              resolve(base64)
            }
            img.onerror = () => resolve(null)
            img.src = svgData
          } catch (error) {
            console.error('Error generating preview image:', error)
            resolve(null)
          }
        }, 100)
      })
    },

    regeneratePreview() {
      this.previewGenerated = false
      if (this.autoGeneratePreview) {
        this.generatePreviewImage().then((previewData) => {
          if (previewData) {
            this.$emit('preview-generated', previewData)
            this.previewGenerated = true
          }
        })
      }
    },

    generateExportSVG(bounds, padding, contentWidth, contentHeight) {
      const viewBox = `${bounds.minX - padding} ${
        bounds.minY - padding
      } ${contentWidth} ${contentHeight}`

      return `
<svg xmlns="http://www.w3.org/2000/svg" width="${contentWidth}" height="${contentHeight}" viewBox="${viewBox}">
  <defs>
    <marker id="association-arrow-preview" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="6" markerHeight="6" orient="auto">
      <path d="M 0 0 L 10 5 L 0 10 z" fill="#374151" />
    </marker>
    <marker id="include-arrow-preview" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="6" markerHeight="6" orient="auto">
      <path d="M 0 0 L 10 5 L 0 10 z" fill="#3b82f6" />
    </marker>
    <marker id="extend-arrow-preview" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="6" markerHeight="6" orient="auto">
      <path d="M 0 0 L 10 5 L 0 10 z" fill="#8b5cf6" />
    </marker>
    <marker id="generalization-arrow-preview" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="8" markerHeight="8" orient="auto">
      <path d="M 0 0 L 10 5 L 0 10 L 2.5 5 z" fill="#10b981" stroke="#10b981" stroke-width="1" />
    </marker>
  </defs>

  <!-- Background trắng -->
  <rect x="${bounds.minX - padding}" y="${bounds.minY - padding}" 
        width="${contentWidth}" height="${contentHeight}" fill="white" />

  <!-- Render Associations -->
  ${this.computedAssociations
    .map((assoc) => {
      const path = this.calculateAssociationPath(assoc)
      return `<path d="${path}" stroke="#374151" stroke-width="1.5" fill="none" marker-end="url(#association-arrow-preview)" />`
    })
    .join('')}

  <!-- Render Relationships -->
  ${this.computedRelationships
    .map((rel) => {
      const path = this.calculateRelationshipPath(rel)
      const marker = this.getRelationshipMarker(rel.type).replace('final', 'preview')
      const dashArray = rel.type === 'extend' ? 'stroke-dasharray="5,3"' : ''
      const label = this.getRelationshipLabel(rel.type)
      const labelPos = this.getRelationshipLabelPosition(rel)

      const labelContent =
        rel.type !== 'association'
          ? `
      <g>
        <rect x="${labelPos.x - 20}" y="${
              labelPos.y - 8
            }" width="40" height="16" rx="3" fill="white" stroke="#e5e7eb" stroke-width="1" />
        <text x="${labelPos.x}" y="${
              labelPos.y
            }" font-size="9" fill="#374151" text-anchor="middle" dominant-baseline="middle">${label}</text>
      </g>
    `
          : ''

      return `
      <path d="${path}" stroke="${this.getRelationshipColor(
        rel.type
      )}" stroke-width="1.5" fill="none" ${dashArray} marker-end="${marker}" />
      ${labelContent}
    `
    })
    .join('')}

  <!-- Render Use Cases -->
  ${this.computedUsecases
    .map(
      (uc) => `
    <g>
      <ellipse cx="${uc.x}" cy="${uc.y}" rx="${uc.width / 2}" ry="${
        uc.height / 2
      }" fill="white" stroke="#3b82f6" stroke-width="2" />
      <text x="${uc.x}" y="${
        uc.y
      }" font-size="10" fill="#1e40af" text-anchor="middle" dominant-baseline="middle">${
        uc.title
      }</text>
    </g>
  `
    )
    .join('')}

  <!-- Render Actors -->
  ${this.computedActors
    .map(
      (actor) => `
    <g>
      <circle cx="${actor.x}" cy="${
        actor.y - 20
      }" r="12" fill="white" stroke="#1f2937" stroke-width="2" />
      <line x1="${actor.x}" y1="${actor.y - 8}" x2="${actor.x}" y2="${
        actor.y + 15
      }" stroke="#1f2937" stroke-width="2" />
      <line x1="${actor.x - 12}" y1="${actor.y + 5}" x2="${actor.x + 12}" y2="${
        actor.y + 5
      }" stroke="#1f2937" stroke-width="2" />
      <line x1="${actor.x}" y1="${actor.y + 15}" x2="${actor.x - 10}" y2="${
        actor.y + 30
      }" stroke="#1f2937" stroke-width="2" />
      <line x1="${actor.x}" y1="${actor.y + 15}" x2="${actor.x + 10}" y2="${
        actor.y + 30
      }" stroke="#1f2937" stroke-width="2" />
      <text x="${actor.x}" y="${
        actor.y + 50
      }" font-size="11" fill="#374151" text-anchor="middle" dominant-baseline="middle">${
        actor.name
      }</text>
    </g>
  `
    )
    .join('')}
</svg>`
    },

    getRelationshipColor(type) {
      const colors = {
        include: '#3b82f6',
        extend: '#8b5cf6',
        generalization: '#10b981',
        association: '#374151',
      }
      return colors[type] || '#374151'
    },

    // Export Methods
    async exportAsPNG() {
      try {
        this.isExporting = true

        const allElements = [...this.computedActors, ...this.computedUsecases]
        if (allElements.length === 0) {
          appAlert('Không có nội dung để xuất!')
          return
        }

        const bounds = allElements.reduce(
          (acc, element) => ({
            minX: Math.min(acc.minX, element.x - (element.width || 60)),
            maxX: Math.max(acc.maxX, element.x + (element.width || 60)),
            minY: Math.min(acc.minY, element.y - (element.height || 60)),
            maxY: Math.max(acc.maxY, element.y + (element.height || 60)),
          }),
          { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity }
        )

        const padding = 100
        const contentWidth = Math.max(bounds.maxX - bounds.minX + padding * 2, 800)
        const contentHeight = Math.max(bounds.maxY - bounds.minY + padding * 2, 600)

        const svgString = this.generateExportSVG(bounds, padding, contentWidth, contentHeight)
        const svgData = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgString)}`
        const img = new Image()
        const canvas = document.createElement('canvas')
        const ctx = canvas.getContext('2d')

        canvas.width = contentWidth
        canvas.height = contentHeight
        ctx.fillStyle = 'white'
        ctx.fillRect(0, 0, contentWidth, contentHeight)

        return new Promise((resolve, reject) => {
          img.onload = () => {
            try {
              ctx.drawImage(img, 0, 0, contentWidth, contentHeight)

              canvas.toBlob(
                (blob) => {
                  if (!blob) {
                    reject(new Error('Could not create blob from canvas'))
                    return
                  }

                  const url = URL.createObjectURL(blob)
                  const a = document.createElement('a')
                  a.href = url
                  a.download = `use-case-diagram-${new Date().getTime()}.png`
                  document.body.appendChild(a)
                  a.click()
                  document.body.removeChild(a)
                  URL.revokeObjectURL(url)
                  resolve()
                },
                'image/png',
                1.0
              )
            } catch (error) {
              console.error('Error drawing image:', error)
              reject(error)
            }
          }
          img.onerror = (error) => {
            console.error('Error loading SVG:', error)
            reject(new Error('Could not load SVG for export.'))
          }
          img.src = svgData
        })
      } catch (err) {
        console.error('Error exporting PNG:', err)
        appAlert('Lỗi khi xuất PNG:' + err.message)
      } finally {
        this.isExporting = false
      }
    },

    exportAsSVG() {
      const allElements = [...this.computedActors, ...this.computedUsecases]
      if (allElements.length === 0) {
        appAlert('Không có nội dung để xuất!')
        return
      }

      const bounds = allElements.reduce(
        (acc, element) => ({
          minX: Math.min(acc.minX, element.x - (element.width || 60)),
          maxX: Math.max(acc.maxX, element.x + (element.width || 60)),
          minY: Math.min(acc.minY, element.y - (element.height || 60)),
          maxY: Math.max(acc.maxY, element.y + (element.height || 60)),
        }),
        { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity }
      )

      const padding = 100
      const contentWidth = Math.max(bounds.maxX - bounds.minX + padding * 2, 800)
      const contentHeight = Math.max(bounds.maxY - bounds.minY + padding * 2, 600)

      const svgContent = this.generateExportSVG(bounds, padding, contentWidth, contentHeight)
      const blob = new Blob([svgContent], { type: 'image/svg+xml' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `use-case-diagram-${new Date().getTime()}.svg`
      a.click()
      URL.revokeObjectURL(url)
    },

    // Fullscreen Methods
    toggleFullscreen() {
      if (!this.isFullscreen) this.enterFullscreen()
      else this.exitFullscreen()
    },

    enterFullscreen() {
      const element = this.$el
      if (element.requestFullscreen) element.requestFullscreen()
      else if (element.webkitRequestFullscreen) element.webkitRequestFullscreen()
      else if (element.msRequestFullscreen) element.msRequestFullscreen()
    },

    exitFullscreen() {
      if (document.exitFullscreen) document.exitFullscreen()
      else if (document.webkitExitFullscreen) document.webkitExitFullscreen()
      else if (document.msExitFullscreen) document.msExitFullscreen()
    },

    setupFullscreenListener() {
      document.addEventListener('fullscreenchange', this.handleFullscreenChange)
      document.addEventListener('webkitfullscreenchange', this.handleFullscreenChange)
      document.addEventListener('msfullscreenchange', this.handleFullscreenChange)
    },

    cleanupFullscreenListener() {
      document.removeEventListener('fullscreenchange', this.handleFullscreenChange)
      document.removeEventListener('webkitfullscreenchange', this.handleFullscreenChange)
      document.removeEventListener('msfullscreenchange', this.handleFullscreenChange)
    },

    handleFullscreenChange() {
      this.isFullscreen = !!(
        document.fullscreenElement ||
        document.webkitFullscreenElement ||
        document.msFullscreenElement
      )
    },

    // Utility Methods
    normalizeId(id) {
      if (!id) return null
      if (typeof id === 'object' && id.$oid) return id.$oid
      if (typeof id === 'string') return id
      if (typeof id === 'object') return String(id)
      return String(id)
    },

    setupEventListeners() {
      document.addEventListener('mousemove', this.handleMouseMove)
      document.addEventListener('mouseup', this.handleMouseUp)
    },

    removeEventListeners() {
      document.removeEventListener('mousemove', this.handleMouseMove)
      document.removeEventListener('mouseup', this.handleMouseUp)
    },

    // Management Modal Methods
    showManagementModal() {
      this.managementModal.visible = true;
      this.managementModal.activeTab = 'actors';
      this.managementModal.hasChanges = false; // Reset changes tracking
    },
    closeManagementModal() {
      // If there were changes, emit event to refresh diagram
      if (this.managementModal.hasChanges) {
        this.$emit('diagram-updated');
      }
      this.managementModal.visible = false;
      this.managementModal.hasChanges = false;
    },
    getTabCount(tabId) {
      switch (tabId) {
        case 'actors':
          return this.computedActors.length;
        case 'usecases':
          return this.computedUsecases.length;
        case 'associations':
          return this.computedAssociations.length;
        case 'relationships':
          return this.computedRelationships.length;
        default:
          return 0;
      }
    },
    openCreateForm(type) {
      this.formModal.visible = true;
      this.formModal.type = type;
      this.formModal.isEdit = false;
      this.formModal.element = null;
      this.formModal.hasChanges = false; // Reset changes tracking
      this.formModal.data = {
        name: '',
        title: '',
        description: '',
        actor_id: '',
        usecase_id: '',
        source: '',
        target: '',
        type: 'include',
      };
    },
    openEditForm(type, element) {
      this.formModal.visible = true;
      this.formModal.type = type;
      this.formModal.isEdit = true;
      this.formModal.element = element;
      this.formModal.hasChanges = false; // Reset changes tracking
      
      if (type === 'actor') {
        this.formModal.data = {
          name: element.name || '',
          description: element.description || '',
        };
      } else if (type === 'usecase') {
        this.formModal.data = {
          title: element.title || '',
          description: element.description || '',
        };
      } else if (type === 'association') {
        const actorId = element.actor?._id || element.actor?.id || element.actor_id;
        const usecaseId = element.usecase?._id || element.usecase?.id || element.usecase_id;
        this.formModal.data = {
          actor_id: this.normalizeId(actorId) || '',
          usecase_id: this.normalizeId(usecaseId) || '',
        };
      } else if (type === 'relationship') {
        const sourceId = element.source?._id || element.source?.id || element.source;
        const targetId = element.target?._id || element.target?.id || element.target;
        this.formModal.data = {
          source: this.normalizeId(sourceId) || '',
          target: this.normalizeId(targetId) || '',
          type: element.type || 'include',
        };
      }
    },
    closeFormModal() {
      // If there were changes, emit event to refresh diagram
      if (this.formModal.hasChanges) {
        this.$emit('diagram-updated');
        this.managementModal.hasChanges = true; // Also mark management modal as changed
      }
      this.formModal.visible = false;
      this.formModal.element = null;
      this.formModal.hasChanges = false;
    },
    async saveForm() {
      const diagramId = this.diagramId || this.diagramData?.id || this.diagramData?._id;
      if (!diagramId) {
        appAlert('Không tìm thấy mã sơ đồ');
        return;
      }

      if (this.isCrudLoading) return

      try {
        this.isCrudLoading = true
        this.showSavingIndicator();

        if (this.formModal.type === 'actor') {
          if (!this.formModal.data.name.trim()) {
            appAlert('Cần nhập tên tác nhân');
            this.isCrudLoading = false
            this.hideSavingIndicator();
            return;
          }
          if (this.formModal.isEdit) {
            await updateActor(String(diagramId), String(this.formModal.element.id), {
              name: this.formModal.data.name,
              description: this.formModal.data.description || '',
            });
          } else {
            const position = {
              x: this.virtualSpace.centerX - 200 + (this.computedActors.length % 3) * 200,
              y: this.virtualSpace.centerY - 100 + Math.floor(this.computedActors.length / 3) * 150,
            };
            await createActor(String(diagramId), {
              name: this.formModal.data.name,
              description: this.formModal.data.description || '',
              position,
            });
          }
        } else if (this.formModal.type === 'usecase') {
          if (!this.formModal.data.title.trim()) {
            appAlert('Cần nhập tên use case');
            this.isCrudLoading = false
            this.hideSavingIndicator();
            return;
          }
          if (this.formModal.isEdit) {
            await updateUsecase(String(diagramId), String(this.formModal.element.id), {
              title: this.formModal.data.title,
              description: this.formModal.data.description || '',
            });
          } else {
            const position = {
              x: this.virtualSpace.centerX + 200 + (this.computedUsecases.length % 4) * 150,
              y: this.virtualSpace.centerY - 100 + Math.floor(this.computedUsecases.length / 4) * 100,
            };
            await createUsecase(String(diagramId), {
              title: this.formModal.data.title,
              description: this.formModal.data.description || '',
              position,
            });
          }
        } else if (this.formModal.type === 'association') {
          if (!this.formModal.data.actor_id || !this.formModal.data.usecase_id) {
            appAlert('Cần có tác nhân và use case');
            this.isCrudLoading = false
            this.hideSavingIndicator();
            return;
          }
          if (this.formModal.isEdit) {
            await updateAssociation(String(diagramId), String(this.formModal.element.id), {
              actor_id: this.formModal.data.actor_id,
              usecase_id: this.formModal.data.usecase_id,
            });
          } else {
            await createAssociation(String(diagramId), {
              actor_id: this.formModal.data.actor_id,
              usecase_id: this.formModal.data.usecase_id,
            });
          }
        } else if (this.formModal.type === 'relationship') {
          if (!this.formModal.data.source || !this.formModal.data.target || !this.formModal.data.type) {
            appAlert('Cần có nguồn, đích và loại');
            this.isCrudLoading = false
            this.hideSavingIndicator();
            return;
          }
          if (this.formModal.isEdit) {
            await updateRelationship(String(diagramId), String(this.formModal.element.id), {
              source: this.formModal.data.source,
              target: this.formModal.data.target,
              type: this.formModal.data.type,
            });
          } else {
            await createRelationship(String(diagramId), {
              source: this.formModal.data.source,
              target: this.formModal.data.target,
              type: this.formModal.data.type,
            });
          }
        }

        // Fetch updated diagram data
        const response = await getUsecaseDiagramById(String(diagramId));
        const updatedDiagram = response?.data?.data || response?.data;
        
        // Mark form as having changes
        this.formModal.hasChanges = true;
        this.managementModal.hasChanges = true;

        if (updatedDiagram) {
          // Emit updated data to parent
          this.$emit('diagram-updated', updatedDiagram);
        } else {
          // Fallback: just emit event without data
          this.$emit('diagram-updated');
        }

        this.closeFormModal();
        this.hideSavingIndicator();
        this.isCrudLoading = false
      } catch (error) {
        console.error('Error saving:', error);
        appAlert('Lưu thất bại:' + (error.response?.data?.message || error.message));
        this.hideSavingIndicator();
        this.isCrudLoading = false
      }
    },
    async confirmDelete(type, element) {
      if (!await appConfirm(`Bạn có chắc muốn xoá ${type} này?`)) {
        return;
      }

      const diagramId = this.diagramId || this.diagramData?.id || this.diagramData?._id;
      if (!diagramId) {
        appAlert('Không tìm thấy mã sơ đồ');
        return;
      }

      if (this.isCrudLoading || this.deletingElementId) return

      try {
        this.deletingElementId = element.id
        this.isCrudLoading = true
        this.showSavingIndicator();

        if (type === 'actor') {
          await deleteActor(String(diagramId), String(element.id));
        } else if (type === 'usecase') {
          await deleteUsecase(String(diagramId), String(element.id));
        } else if (type === 'association') {
          await deleteAssociation(String(diagramId), String(element.id));
        } else if (type === 'relationship') {
          await deleteRelationship(String(diagramId), String(element.id));
        }

        // Fetch updated diagram data
        const response = await getUsecaseDiagramById(String(diagramId));
        const updatedDiagram = response?.data?.data || response?.data;
        
        // Mark management modal as having changes
        this.managementModal.hasChanges = true;

        if (updatedDiagram) {
          // Emit updated data to parent
          this.$emit('diagram-updated', updatedDiagram);
        } else {
          // Fallback: just emit event without data
          this.$emit('diagram-updated');
        }

        this.hideSavingIndicator();
      } catch (error) {
        console.error('Error deleting:', error);
        appAlert('Xoá thất bại:' + (error.response?.data?.message || error.message));
        this.hideSavingIndicator();
      }
    },
    // Context Menu Methods (kept for right-click)
    showContextMenu(event, element, type) {
      if (!this.editable || this.previewMode) return;
      
      // For now, just open management modal and select the item
      this.showManagementModal();
      if (type === 'actor') {
        this.managementModal.activeTab = 'actors';
      } else if (type === 'usecase') {
        this.managementModal.activeTab = 'usecases';
      }
    },
    setupKeyboardShortcuts() {
      document.addEventListener('keydown', (event) => {
        if (event.ctrlKey || event.metaKey) {
          switch (event.key) {
            case '=':
            case '+':
              event.preventDefault()
              this.zoomIn()
              break
            case '-':
              event.preventDefault()
              this.zoomOut()
              break
            case '0':
              event.preventDefault()
              this.resetZoom()
              break
            case 'f':
              event.preventDefault()
              this.fitToViewport()
              break
            case 'z':
              event.preventDefault()
              if (!event.shiftKey) this.undo()
              break
            case 'y':
              event.preventDefault()
              this.redo()
              break
          }
        }
        if (event.key === 'F11') {
          event.preventDefault()
          this.toggleFullscreen()
        }
        switch (event.key) {
          case 'Escape':
            this.clearSelection()
            if (this.managementModal.visible) {
              this.closeManagementModal()
            } else if (this.formModal.visible) {
              this.closeFormModal()
            } else if (this.isFullscreen) {
              this.exitFullscreen()
            }
            break
        }
      })
    },
  },
}
</script>

<style scoped>
.ucd-renderer-final {
  display: flex;
  height: 100%;
  background: var(--surface);
  border-radius: var(--radius);
  overflow: hidden;
  position: relative;
  transition: all 0.3s ease;
  user-select: none;
  -webkit-user-select: none;
  -moz-user-select: none;
  -ms-user-select: none;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.08);
  border: 1px solid rgba(226, 232, 240, 0.8);
}

.ucd-renderer-final.preview-mode {
  border: 1px solid var(--border);
}

.ucd-renderer-final.editable-mode {
  border: 2px dashed var(--border-strong);
}

.ucd-renderer-final.fullscreen-mode {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 9999;
  border-radius: 0;
}

.ucd-renderer-final.hidden-renderer {
  opacity: 0;
  pointer-events: none;
  position: absolute;
  width: 100%;
  height: 100%;
}

/* Toolbar */
.toolbar-final {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 14px 20px;
  background: var(--surface);
  backdrop-filter: blur(12px);
  border-bottom: 2px solid rgba(226, 232, 240, 0.8);
  z-index: 100;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.05);
}

.toolbar-left {
  display: flex;
  align-items: center;
  gap: 12px;
}

.toolbar-group {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px;
  background: var(--surface);
  border-radius: var(--radius-field);
  border: 1.5px solid var(--border);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.05);
}

.toolbar-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  border: none;
  background: transparent;
  border-radius: 999px;
  cursor: pointer;
  color: var(--muted);
  font-size: 12px;
  font-weight: 600;
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  position: relative;
  overflow: hidden;
}

.toolbar-btn::before {
  content: '';
  position: absolute;
  top: 0;
  left: -100%;
  width: 100%;
  height: 100%;
  background: linear-gradient(90deg, transparent, rgba(10, 10, 10, 0.1), transparent);
  transition: left 0.5s;
}

.toolbar-btn:hover:not(:disabled)::before {
  left: 100%;
}

.toolbar-btn:hover:not(:disabled) {
  background: var(--ink);
  color: var(--ink-text);
  transform: translateY(-1px);
  box-shadow: 0 4px 12px rgba(10, 10, 10, 0.2);
}

.toolbar-btn:active:not(:disabled) {
  transform: translateY(0);
}

.toolbar-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.zoom-display {
  min-width: 56px;
  text-align: center;
  font-size: 12px;
  font-weight: 700;
  color: var(--ink);
  padding: 4px 8px;
  background: var(--sunken);
  border-radius: var(--radius-sm);
  border: 1px solid rgba(10, 10, 10, 0.1);
}

/* Main Container */
.ucd-container-final {
  flex: 1;
  overflow: hidden;
  background: var(--bg);
  position: relative;
  cursor: grab;
}

.ucd-container-final:active {
  cursor: grabbing;
}

.ucd-svg-final {
  display: block;
  transition: transform 0.1s ease;
}

/* Status Bar */
.status-bar-final {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 10px 20px;
  background: var(--surface);
  backdrop-filter: blur(12px);
  border-top: 2px solid rgba(226, 232, 240, 0.8);
  font-size: 12px;
  color: var(--muted);
  font-weight: 500;
  box-shadow: 0 -2px 12px rgba(0, 0, 0, 0.05);
}

.status-item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  background: color-mix(in srgb, var(--surface) 60%, transparent);
  border-radius: var(--radius-sm);
  transition: all 0.3s ease;
}

.status-item:hover {
  background: color-mix(in srgb, var(--surface) 90%, transparent);
  transform: translateY(-1px);
}

.status-item.spacer {
  flex: 1;
  background: transparent;
}

.status-item.spacer:hover {
  transform: none;
}

/* SVG Element Styles */
.actor-group,
.usecase-group {
  cursor: pointer;
  transition: all 0.2s ease;
}

.actor-group.draggable,
.usecase-group.draggable {
  cursor: grab;
}

.actor-group.draggable:active,
.usecase-group.draggable:active {
  cursor: grabbing;
}

.actor-head {
  fill: var(--surface);
  stroke: var(--text);
  stroke-width: 2;
}

.actor-body,
.actor-arms,
.actor-legs {
  stroke: var(--text);
  stroke-width: 2;
}

.actor-name {
  font-size: 11px;
  font-weight: 500;
  color: var(--text);
  text-align: center;
  pointer-events: none;
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
}

.usecase-node {
  fill: var(--surface);
  stroke: var(--ink);
  stroke-width: 2;
}

.usecase-title {
  font-size: 10px;
  font-weight: 500;
  color: var(--ink);
  text-align: center;
  pointer-events: none;
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  line-height: 1.2;
}

/* Relationship Styles */
.association-line {
  stroke: var(--text);
  stroke-width: 1.5;
  fill: none;
}

.relationship-line {
  stroke-width: 1.5;
  fill: none;
}

.relationship-include {
  stroke: var(--ink);
}

.relationship-extend {
  stroke: var(--ink);
  stroke-dasharray: 5, 3;
}

.relationship-generalization {
  stroke: var(--success);
}

.relationship-label-container {
  pointer-events: none;
}

.label-background {
  fill: var(--surface);
  stroke: var(--muted);
  stroke-width: 1;
}

.relationship-label {
  font-size: 9px;
  font-weight: 500;
  fill: var(--text);
  stroke: none;
  pointer-events: none;
}

/* Canvas Boundary */
.canvas-boundary {
  pointer-events: none;
}

/* Selection and Drag Styles */
.selection-highlight-final {
  fill: none;
  stroke: var(--warning);
  stroke-width: 2;
  stroke-dasharray: 4, 4;
  pointer-events: none;
  animation: pulse 2s infinite;
}

@keyframes pulse {
  0%,
  100% {
    opacity: 0.7;
  }
  50% {
    opacity: 1;
  }
}

.actor-group.selected .actor-head,
.actor-group.selected .actor-body,
.actor-group.selected .actor-arms,
.actor-group.selected .actor-legs {
  stroke: var(--warning);
  stroke-width: 2.5;
}

.usecase-group.selected .usecase-node {
  stroke: var(--warning);
  stroke-width: 3;
}

.drag-preview-element {
  opacity: 0.7;
  stroke: var(--muted);
  stroke-dasharray: 4, 4;
  fill: none;
}

.drag-preview .actor-head {
  fill: color-mix(in srgb, var(--surface) 70%, transparent);
}

/* Responsive adjustments */
@media (max-width: 768px) {
  .toolbar-final {
    flex-direction: column;
    gap: 8px;
    padding: 8px;
  }

  .toolbar-left {
    width: 100%;
    justify-content: center;
  }

  .status-bar-final {
    flex-wrap: wrap;
    gap: 8px;
  }

  .toolbar-btn {
    font-size: 11px;
    padding: 4px 8px;
  }
}

/* Fullscreen specific styles */
:fullscreen .ucd-renderer-final,
:-webkit-full-screen .ucd-renderer-final,
:-moz-full-screen .ucd-renderer-final,
:-ms-fullscreen .ucd-renderer-final {
  border-radius: 0;
}
/* Auto Save Status Styles */
.auto-save-status {
  margin-left: auto;
  border: none !important;
  background: transparent !important;
}

.save-indicator {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  border-radius: var(--radius-field);
  font-size: 12px;
  font-weight: 600;
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  min-width: 140px;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.08);
}

.save-indicator .icon {
  font-size: 16px;
  transition: all 0.3s ease;
}

/* Saving State */
.save-indicator.saving {
  color: var(--warning);
  background: rgba(245, 158, 11, 0.15);
  border: 1px solid rgba(245, 158, 11, 0.2);
}

.save-indicator.saving .icon {
  animation: spin 1s linear infinite;
  color: var(--warning);
}

/* Saved State */
.save-indicator.saved {
  color: var(--success);
  background: rgba(16, 185, 129, 0.15);
  border: 1px solid rgba(16, 185, 129, 0.2);
}

.save-indicator.saved .icon {
  color: var(--success);
}

/* Default State */
.save-indicator:not(.saving):not(.saved) {
  color: var(--muted);
  background: rgba(100, 116, 139, 0.1);
  border: 1px solid rgba(100, 116, 139, 0.15);
}

.save-text {
  font-weight: 600;
}

.save-time {
  font-size: 11px;
  opacity: 0.8;
  margin-left: 4px;
}

/* Spin Animation */
@keyframes spin {
  0% {
    transform: rotate(0deg);
  }
  100% {
    transform: rotate(360deg);
  }
}

/* Pulse Animation for New Changes */
@keyframes pulse {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.7;
  }
}

.save-indicator.saving {
  animation: pulse 1.5s ease-in-out infinite;
}

/* Responsive Adjustments */
@media (max-width: 768px) {
  .auto-save-status {
    display: none; /* Ẩn trên mobile để tiết kiệm không gian */
  }
}

/* CRUD Styles */
.btn-add {
  background: var(--success);
  color: white;
  border: none;
}

.btn-add:hover {
  background: var(--success);
}

/* Context Menu */
.context-menu {
  position: fixed;
  background: var(--surface);
  border-radius: var(--radius-sm);
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.15);
  z-index: 10000;
  min-width: 160px;
  overflow: hidden;
  border: 1px solid var(--border);
}

.context-menu-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 16px;
  cursor: pointer;
  transition: all 0.2s ease;
  color: var(--text);
  font-size: 14px;
  font-weight: 500;
}

.context-menu-item:hover {
  background: var(--sunken);
}

.context-menu-item.danger {
  color: var(--danger);
}

.context-menu-item.danger:hover {
  background: var(--sunken);
  color: var(--danger);
}

.context-menu-item .material-symbols-outlined {
  font-size: 18px;
}

/* Modal Styles */
.modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 10000;
  backdrop-filter: blur(4px);
}

.modal-content {
  background: var(--surface);
  border-radius: var(--radius);
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
  width: 90%;
  max-width: 500px;
  max-height: 90vh;
  overflow-y: auto;
  animation: modalSlideIn 0.3s ease;
}

@keyframes modalSlideIn {
  from {
    opacity: 0;
    transform: translateY(-20px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 20px 24px;
  border-bottom: 1px solid var(--border);
}

.modal-header h3 {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
  color: var(--text);
}

.modal-close {
  background: transparent;
  border: none;
  cursor: pointer;
  padding: 4px;
  border-radius: var(--radius-sm);
  color: var(--muted);
  transition: all 0.2s ease;
  display: flex;
  align-items: center;
  justify-content: center;
}

.modal-close:hover {
  background: var(--sunken);
  color: var(--text);
}

.modal-body {
  padding: 24px;
}

.form-group {
  margin-bottom: 20px;
}

.form-group label {
  display: block;
  margin-bottom: 8px;
  font-size: 14px;
  font-weight: 500;
  color: var(--text);
}

.form-input,
.form-textarea {
  width: 100%;
  padding: 10px 14px;
  border: 1.5px solid var(--border);
  border-radius: var(--radius-sm);
  font-size: 14px;
  transition: all 0.2s ease;
  font-family: inherit;
}

.form-input:focus,
.form-textarea:focus {
  outline: none;
  border-color: var(--ink);
  box-shadow: 0 0 0 3px rgba(10, 10, 10, 0.1);
}

.form-textarea {
  resize: vertical;
  min-height: 80px;
}

.modal-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  padding: 20px 24px;
  border-top: 1px solid var(--border);
}

.btn-secondary {
  padding: 10px 20px;
  border: 1.5px solid var(--border);
  border-radius: 999px;
  background: var(--surface);
  color: var(--text);
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s ease;
}

.btn-secondary:hover {
  background: var(--bg);
  border-color: var(--border-strong);
}

.btn-primary {
  padding: 10px 20px;
  border: none;
  border-radius: 999px;
  background: var(--ink);
  color: var(--ink-text);
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s ease;
}

.btn-primary:hover {
  background: var(--ink);
  transform: translateY(-1px);
  box-shadow: 0 4px 12px rgba(10, 10, 10, 0.2);
}

/* Management Modal Styles */
.management-modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.6);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 10000;
  backdrop-filter: blur(4px);
}

.management-modal-content {
  background: var(--surface);
  border-radius: var(--radius);
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
  width: 90%;
  max-width: 900px;
  max-height: 90vh;
  display: flex;
  flex-direction: column;
  animation: modalSlideIn 0.3s ease;
}

.management-modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 24px;
  border-bottom: 2px solid var(--border);
}

.management-modal-header h2 {
  margin: 0;
  font-size: 24px;
  font-weight: 600;
  color: var(--text);
}

.modal-close-btn {
  background: transparent;
  border: none;
  cursor: pointer;
  padding: 8px;
  border-radius: 999px;
  color: var(--muted);
  transition: all 0.2s ease;
  display: flex;
  align-items: center;
  justify-content: center;
}

.modal-close-btn:hover {
  background: var(--sunken);
  color: var(--text);
}

.management-tabs {
  display: flex;
  gap: 4px;
  padding: 16px 24px;
  border-bottom: 1px solid var(--border);
  background: var(--bg);
}

.tab-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
  border: none;
  background: transparent;
  border-radius: 999px;
  cursor: pointer;
  font-size: 14px;
  font-weight: 500;
  color: var(--muted);
  transition: all 0.2s ease;
}

.tab-btn:hover {
  background: var(--sunken);
  color: var(--text);
}

.tab-btn.active {
  background: var(--surface);
  color: var(--ink);
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
}

.tab-count {
  font-size: 12px;
  opacity: 0.7;
}

.management-tab-content {
  flex: 1;
  overflow-y: auto;
  padding: 24px;
}

.tab-panel {
  animation: fadeIn 0.2s ease;
}

.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20px;
}

.panel-header h3 {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--text);
}

.btn-add-item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 16px;
  border: none;
  border-radius: 999px;
  background: var(--success);
  color: white;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s ease;
}

.btn-add-item:hover {
  background: var(--success);
  transform: translateY(-1px);
  box-shadow: 0 4px 12px rgba(16, 185, 129, 0.3);
}

.items-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.item-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: var(--radius-field);
  transition: all 0.2s ease;
}

.item-card:hover {
  background: var(--surface);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
  border-color: var(--border-strong);
}

.item-info {
  flex: 1;
}

.item-name {
  font-size: 15px;
  font-weight: 600;
  color: var(--text);
  margin-bottom: 4px;
}

.item-description {
  font-size: 13px;
  color: var(--muted);
  line-height: 1.4;
}

.relationship-type {
  padding: 2px 8px;
  background: var(--sunken);
  color: var(--ink);
  border-radius: var(--radius-sm);
  font-size: 12px;
  font-weight: 500;
  margin: 0 8px;
}

.item-actions {
  display: flex;
  gap: 8px;
}

.btn-edit,
.btn-delete {
  padding: 8px;
  border: none;
  border-radius: 999px;
  cursor: pointer;
  transition: all 0.2s ease;
  display: flex;
  align-items: center;
  justify-content: center;
}

.btn-edit {
  background: var(--sunken);
  color: var(--ink);
}

.btn-edit:hover {
  background: var(--sunken);
}

.btn-delete {
  background: var(--sunken);
  color: var(--danger);
}

.btn-delete:hover {
  background: var(--sunken);
}

.empty-state {
  text-align: center;
  padding: 60px 20px;
  color: var(--muted);
}

.empty-state .material-symbols-outlined {
  font-size: 48px;
  margin-bottom: 12px;
  opacity: 0.5;
}

.empty-state p {
  margin: 0;
  font-size: 14px;
}

/* Form Modal Styles */
.form-modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 10001;
  backdrop-filter: blur(4px);
}

.form-modal-content {
  background: var(--surface);
  border-radius: var(--radius);
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
  width: 90%;
  max-width: 500px;
  max-height: 90vh;
  overflow-y: auto;
  animation: modalSlideIn 0.3s ease;
}

.form-modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 20px 24px;
  border-bottom: 1px solid var(--border);
}

.form-modal-header h3 {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
  color: var(--text);
}

.form-modal-body {
  padding: 24px;
}

.form-modal-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  padding: 20px 24px;
  border-top: 1px solid var(--border);
}

.btn-manage {
  background: var(--ink);
  color: var(--ink-text);
  border: none;
}

.btn-manage:hover {
  background: var(--ink);
}

@keyframes fadeIn {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

/* Nền tối: màu vẽ cố định trong SVG (kể cả màu gắn từ script) đổi theo theme. Ảnh xem trước và tệp PNG/SVG xuất ra
   dựng chuỗi SVG riêng với màu sáng nên không bị ảnh hưởng. */
:global(:root[data-theme='dark'] .ucd-renderer-final [stroke='#e5e7eb']),
:global(:root[data-theme='dark'] .ucd-renderer-final [stroke='#d1d5db']) { stroke: var(--border); }
:global(:root[data-theme='dark'] .ucd-renderer-final [fill='#374151']),
:global(:root[data-theme='dark'] .ucd-renderer-final [fill='#1f2937']),
:global(:root[data-theme='dark'] .ucd-renderer-final [fill='#1e40af']) { fill: var(--muted); }
:global(:root[data-theme='dark'] .ucd-renderer-final [stroke='#374151']),
:global(:root[data-theme='dark'] .ucd-renderer-final [stroke='#1f2937']) { stroke: var(--muted); }
:global(:root[data-theme='dark'] .ucd-renderer-final [fill='white']),
:global(:root[data-theme='dark'] .ucd-renderer-final [fill='#ffffff']),
:global(:root[data-theme='dark'] .ucd-renderer-final [fill='#fff']) { fill: var(--surface); }
</style>